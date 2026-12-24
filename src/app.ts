// Atlas — Phase 2: speed + limit HUD with turn-by-turn navigation.
//
// Glasses input: tap = mph/km·h, long-press = debug line, double-tap = exit,
// context menu = start a saved trip, end it, or switch route.
// URL flags (testing): ?fake=1 | drive | route (simulated GPS), &detour=1 to
// miss a turn, &go=<address or lat,lon> to start a trip at launch,
// &fakelimit=25mph or 50 (km/h) to force a limit without a token.

import {
  AppLocationAccuracy, CreateStartUpPageContainer, OsEventTypeList, RebuildPageContainer, waitForEvenAppBridge, type AppLocation,
} from '@evenrealities/even_hub_sdk'
import { startFakeLocation, startFakeRoute } from './fake'
import { compass, hudKey, hudModel } from './glasses/hud'
import { C, buildPage, drawHud } from './glasses/layout'
import { buildMenu, type MenuEntry } from './glasses/menu'
import { DisplayQueue, canvasToPng } from './glasses/render'
import { NO_TURN, drawTurn, formatDistance, formatDuration, turnKey, turnModel, type TurnModel } from './glasses/turn'
import { UNKNOWN, type SpeedLimit } from './limit/maxspeed'
import { SpeedLimitService, type LimitStatus } from './limit/service'
import { MotionTracker, type Fix } from './location'
import { Navigator, type Destination } from './nav/navigator'
import { makePlace, resolvePlace, search, type Place } from './nav/places'
import { mountPhone } from './phone'
import { lastPositionSaver, loadLastPosition, loadPlaces, loadProfile, loadUnits, savePlaces, saveProfile, saveUnits } from './storage'
import { otherUnits, unitLabel, type Units } from './units'

const params = new URLSearchParams(location.search)
const fakeMode = params.get('fake')
const fake = fakeMode !== null
const forcedLimit = parseFakeLimit(params.get('fakelimit'))
const token = (import.meta.env.VITE_MAPBOX_TOKEN as string | undefined)?.trim() || undefined

const bridge = await waitForEvenAppBridge()
const display = new DisplayQueue(bridge)

// ── state ────────────────────────────────────────────────────────────
let units: Units = await loadUnits(bridge)
let showDebug = false
let lastFix: Fix | null = null
let speedMs: number | null = null
let heading: number | null = null
let exiting = false
let places: Place[] = await loadPlaces(bridge)
/** short-lived message shown on the glasses, e.g. "Saved" */
let notice = { text: '', until: 0 }
const motion = new MotionTracker()
const limits = new SpeedLimitService(forcedLimit ? undefined : token)
const savePos = lastPositionSaver(bridge)
if (!token && !forcedLimit) console.info('No VITE_MAPBOX_TOKEN: speed limits are off (shown as --).')

const lastPos = await loadLastPosition(bridge)
const nav = new Navigator(token, () => void render())
nav.profile = await loadProfile(bridge)

/** Following a driving route: its limits are used, so no Map Matching calls. */
const onDrivingRoute = () => nav.state === 'navigating' && nav.profile === 'driving-traffic'

function currentLimit(): SpeedLimit {
  if (forcedLimit) return forcedLimit
  return onDrivingRoute() ? (nav.progress?.limit ?? UNKNOWN) : limits.snapshot.limit
}

function onLocation(loc: AppLocation) {
  if (exiting) return
  const fix: Fix = {
    lat: loc.latitude, lon: loc.longitude, t: loc.timestamp ?? Date.now(),
    speed: loc.speed, heading: loc.heading, accuracy: loc.accuracy,
  }
  const m = motion.update(fix)
  lastFix = fix
  speedMs = m.speed
  heading = m.heading
  savePos(fix)
  void nav.onFix(fix, m)
  if (!onDrivingRoute()) void limits.onFix({ lat: fix.lat, lon: fix.lon, t: fix.t, accuracy: fix.accuracy }).then(render)
  render()
}

// ── rendering ────────────────────────────────────────────────────────
const hudCanvas = document.createElement('canvas')
const turnCanvas = document.createElement('canvas')
let sentHud = ''
let sentTurn = ''
const sentText = new Map<number, string>()

function sendText(c: { id: number; name: string }, content: string) {
  const v = content || ' '
  if (sentText.get(c.id) === v) return
  sentText.set(c.id, v)
  void display.text(c.id, c.name, v.slice(0, 1999))
}

function tell(text: string, ms = 4_000) {
  notice = { text, until: Date.now() + ms }
  void render()
}

const STATUS_TEXT: Record<LimitStatus, string> = {
  'no-token': 'no token', idle: 'waiting', ok: 'ok', 'no-match': 'no road', offline: 'offline', error: 'error', auth: 'bad token',
}

/** One line of the 284 px road box holds roughly 28 characters. */
const clip = (s: string) => (s.length > 28 ? `${s.slice(0, 27).trimEnd()}…` : s)

function cruiseLine(): string {
  if (!lastFix) return 'Waiting for GPS…'
  const dir = heading === null ? '' : `${compass(heading)} ${Math.round(heading)}°`
  return [clip(limits.snapshot.road ?? ''), dir].filter(Boolean).join('\n')
}

function roadLine(): string {
  if (notice.text && Date.now() < notice.until) return notice.text
  const dest = clip(nav.dest?.name ?? '')
  const p = nav.progress
  switch (nav.state) {
    case 'idle': return cruiseLine()
    case 'waiting': return `${dest}\n${nav.error || 'Waiting for GPS…'}`
    case 'routing': return `${dest}\nFinding a route…`
    case 'failed': return `${dest}\n${nav.error}`
    case 'arrived': return `Arrived\n${dest}`
    case 'rerouting': return `Off route\n${nav.error || 'Rerouting…'}`
    case 'navigating': {
      if (!p) return dest
      const eta = new Date(Date.now() + p.remainingS * 1000)
      const clock = `${eta.getHours()}:${String(eta.getMinutes()).padStart(2, '0')}`
      const street = p.next?.type === 'arrive' ? dest : clip(p.next?.name || p.next?.instruction || '')
      return `${street}\n${formatDuration(p.remainingS)}  ${formatDistance(p.remaining, units)}  ${clock}`
    }
  }
}

function currentTurn(): TurnModel {
  const p = nav.progress
  return nav.state === 'navigating' && p ? turnModel(p.next, p.toNext, units) : NO_TURN
}

function debugText(): string {
  const age = lastFix ? ((Date.now() - lastFix.t) / 1000).toFixed(1) : '-'
  const acc = lastFix?.accuracy !== undefined ? `±${Math.round(lastFix.accuracy)}m` : '±?'
  const snap = limits.snapshot
  const limAge = snap.at ? ` ${Math.round((Date.now() - snap.at) / 1000)}s` : ''
  const lim = forcedLimit ? 'forced' : onDrivingRoute() ? 'route' : STATUS_TEXT[snap.status] + limAge
  const off = nav.progress ? `  off ${Math.round(nav.progress.offset)}m` : ''
  return `fix ${age}s ${acc}  limit ${lim}${off}${fake ? '  FAKE' : ''}`
}
const debugLine = () => (showDebug ? debugText() : ' ')

// ── page + menu ──────────────────────────────────────────────────────
let menu: MenuEntry[] = []
let menuKey = ''
const nextMenu = () => buildMenu({ active: nav.active, places, routes: nav.routes, chosen: nav.chosen })
const keyOf = (m: MenuEntry[]) => m.map(e => e.label).join('\n')

/** The menu belongs to the page, so changing it means rebuilding the page. */
function syncMenu() {
  const next = nextMenu()
  if (keyOf(next) === menuKey) return
  menu = next
  menuKey = keyOf(next)
  const road = roadLine() || ' '
  const debug = debugLine()
  sentText.set(C.road.id, road)
  sentText.set(C.debug.id, debug)
  void display.run(async () => {
    if (!(await bridge.rebuildPageContainer(new RebuildPageContainer(buildPage(next, road, debug))))) {
      console.error('rebuildPageContainer failed')
      menuKey = '' // try again on the next render
    }
  })
  // A rebuilt page has empty images.
  sentHud = sentTurn = ''
}

menu = nextMenu()
menuKey = keyOf(menu)
const page = buildPage(menu, roadLine() || ' ', ' ')
const created = await bridge.createStartUpPageContainer(new CreateStartUpPageContainer(page))
// 1 = "invalid", which is also what a WebView reload gets: the page already exists.
if (created !== 0 && !(created === 1 && (await bridge.rebuildPageContainer(new RebuildPageContainer(page))))) {
  console.error('createStartUpPageContainer failed:', created)
}

let ready = false
let rendering = false
async function render() {
  if (!ready || exiting || rendering) return
  rendering = true
  try {
    syncMenu()
    const model = hudModel(lastFix ? speedMs : null, lastFix ? currentLimit() : UNKNOWN, units)
    const key = hudKey(model)
    if (key !== sentHud) {
      sentHud = key
      drawHud(hudCanvas, model)
      void display.image(C.hud.id, C.hud.name, await canvasToPng(hudCanvas))
    }
    const turn = currentTurn()
    if (turnKey(turn) !== sentTurn) {
      sentTurn = turnKey(turn)
      drawTurn(turnCanvas, turn)
      void display.image(C.turn.id, C.turn.name, await canvasToPng(turnCanvas))
    }
    sendText(C.road, roadLine())
    sendText(C.debug, debugLine())
    phone.render({
      speed: model.speed, unit: unitLabel(units), limit: model.limit, over: model.over,
      nav: nav.active ? [turn.dist && `${turn.dist}: ${nav.progress?.next?.instruction ?? ''}`, roadLine()].filter(Boolean).join('\n') : '',
      road: nav.active ? '' : roadLine().replace('\n', ' · '),
      debug: debugText(), active: nav.active,
    })
  } finally {
    rendering = false
  }
}

// ── trips ────────────────────────────────────────────────────────────
const here = () => (lastFix ? { lat: lastFix.lat, lon: lastFix.lon } : null)
/** For ranking lookups: a slightly old position beats none. */
const near = () => here() ?? lastPos
/** bumped by every start or end, so a slow lookup can't override a newer choice */
let lookup = 0

function go(d: Destination) {
  lookup++
  void nav.start(d)
}

function endTrip() {
  lookup++
  nav.stop()
}

async function goPlace(p: Place) {
  const mine = ++lookup
  tell(`${clip(p.name)}\nLooking it up…`, 15_000)
  try {
    const d = await resolvePlace(p, near(), token)
    if (mine !== lookup) return
    // Show which address was matched, so a wrong match is noticed.
    tell(d.address ? `${clip(p.name)}\n${clip(d.address)}` : '', d.address ? 4_000 : 0)
    go(d)
  } catch (e) {
    if (mine === lookup) tell(`${clip(p.name)}\n${clip(e instanceof Error ? e.message : 'Lookup failed')}`, 6_000)
  }
}

async function setPlaces(next: Place[]): Promise<boolean> {
  places = next
  phone.setPlaces(places)
  const ok = await savePlaces(bridge, places)
  void render()
  return ok
}

async function addPlace(name: string, where: string): Promise<string> {
  const spot = where.trim() || here()
  if (!spot) throw new Error('No GPS fix yet, so there is no spot to save.')
  const p = makePlace(name, spot)
  if (!p) throw new Error('Give the place a name.')
  // Look an address up now, so a typo shows here and not at the start of a trip.
  const found = p.query ? await resolvePlace(p, near(), token) : null
  if (!(await setPlaces([...places, p]))) throw new Error('Could not store it. It will be gone after a restart.')
  return found ? `Saved. It currently finds: ${found.address}` : 'Saved.'
}

const phone = mountPhone(document.querySelector<HTMLElement>('#app')!, {
  toggleUnits: () => void toggleUnits(),
  setProfile(p) {
    nav.profile = p
    void saveProfile(bridge, p)
    if (nav.dest && nav.state !== 'arrived') void nav.start(nav.dest)
  },
  search: q => search(q, near(), token),
  go,
  goPlace,
  end: endTrip,
  addPlace,
  removePlace: p => void setPlaces(places.filter(x => x !== p)),
})
phone.setPlaces(places)
phone.setProfile(nav.profile)

ready = true
// Keeps fix age and staleness current even if fixes stop arriving.
const ticker = setInterval(() => void render(), 1000)
void render()

// ── location ─────────────────────────────────────────────────────────
const LOC_OPTS = { accuracy: AppLocationAccuracy.High, intervalMs: 1000, distanceFilter: 0 }
let stopFake: (() => void) | null = null
if (fake) {
  stopFake = fakeMode === 'route'
    ? startFakeRoute(() => nav.route, params.has('detour'), onLocation)
    : startFakeLocation(fakeMode!, onLocation)
} else {
  bridge.onAppLocationChanged(onLocation)
  const ok = await bridge.startAppLocationUpdates(LOC_OPTS)
  if (!ok) tell('Location refused.\nCheck the permission.', 60_000)
}
// The stream may need a restart after the phone was locked / backgrounded.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !fake && !exiting) void bridge.startAppLocationUpdates(LOC_OPTS)
})

// ── input ────────────────────────────────────────────────────────────
function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT // CLICK (0) is omitted on the wire
}

async function toggleUnits() {
  units = otherUnits(units)
  await saveUnits(bridge, units)
  void render()
}

async function exit() {
  exiting = true
  clearInterval(ticker)
  stopFake?.()
  if (!fake) await bridge.stopAppLocationUpdates().catch(() => {})
  await bridge.shutDownPageContainer(1)
}

function onMenu(id: number | undefined) {
  const a = menu.find(m => m.id === id)?.action
  if (a?.do === 'go') void goPlace(a.place)
  else if (a?.do === 'route') nav.choose(a.index)
  else if (a?.do === 'end') endTrip()
  else if (a?.do === 'save') {
    const t = new Date()
    const name = `Spot ${t.getMonth() + 1}/${t.getDate()} ${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}`
    addPlace(name, '').then(() => tell(`Saved\n${name}`), e => tell(clip(e.message)))
  }
}

bridge.onEvenHubEvent(event => {
  if (event.menuItemClickEvent) return onMenu(event.menuItemClickEvent.itemID)
  const type = eventTypeOf(event.sysEvent) ?? eventTypeOf(event.textEvent)
  if (type === OsEventTypeList.DOUBLE_CLICK_EVENT) void exit()
  else if (type === OsEventTypeList.LONG_PRESS_EVENT) {
    showDebug = !showDebug
    void render()
  } else if (type === OsEventTypeList.CLICK_EVENT) void toggleUnits()
})

const goParam = params.get('go')
if (goParam) {
  const wait = setInterval(() => {
    if (!lastFix) return
    clearInterval(wait)
    void goPlace({ id: 'url', name: goParam, query: goParam })
  }, 200)
}

function parseFakeLimit(v: string | null): SpeedLimit | null {
  if (!v) return null
  const n = parseInt(v, 10)
  if (!Number.isFinite(n) || n <= 0) return null
  return { kind: 'limit', value: n, unit: /mph/i.test(v) ? 'mph' : 'km/h' }
}
