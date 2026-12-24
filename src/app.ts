// Atlas — Phase 3: speed + limit HUD, turn-by-turn navigation and a map.
//
// Glasses input: tap = mph/km·h, long-press = debug line, double-tap = exit,
// context menu = start a saved trip, end it, or switch route.
// URL flags for testing are described in config.ts.

import { waitForEvenAppBridge, type AppLocation, type EvenAppBridge, type EvenHubEvent } from '@evenrealities/even_hub_sdk'
import { parseConfig, type AppConfig } from './config'
import { arrivalTime, clipLine, formatClock } from './format'
import { hudModel, type HudModel } from './glasses/hud'
import { gestureOf } from './glasses/input'
import { buildMenu, type MenuEntry } from './glasses/menu'
import { GlassesScreen } from './glasses/screen'
import { debugText, messageText, roadText, type CruiseState } from './glasses/status-text'
import { NO_TURN, turnModel, type TurnModel } from './glasses/turn'
import { UNKNOWN_LIMIT, type SpeedLimit } from './limit/maxspeed'
import { SpeedLimitService } from './limit/service'
import { startFakeLocation, startFakeRoute } from './location/fake'
import type { LatLon } from './location/geo'
import { MotionTracker, toFix, type Fix, type Motion } from './location/motion'
import { FakeLocationSource, PhoneLocationSource, type LocationSource } from './location/source'
import { MapPanel } from './map/map-panel'
import { predictPose } from './map/predict'
import type { Destination, Profile } from './nav/directions'
import { Navigator } from './nav/navigator'
import { makePlace, resolvePlace, search, type Place } from './nav/places'
import { renderPhonePage } from './phone/phone-page'
import type { PhoneActions } from './phone/types'
import {
  createLastPositionSaver, loadLastPosition, loadPlaces, loadProfile, loadUnits, savePlaces, saveProfile, saveUnits,
  type LastPosition,
} from './storage'
import { otherUnits, unitLabel, type Units } from './units'

const RENDER_INTERVAL_MS = 1_000
/** How often the map may move on; the frame throttle decides what is really sent. */
const MAP_INTERVAL_MS = 100
const NOTICE_MS = 4_000
const LOOKUP_NOTICE_MS = 15_000
const LOOKUP_ERROR_MS = 6_000
const LOCATION_REFUSED_MS = 60_000

interface SavedState {
  units: Units
  places: Place[]
  profile: Profile
  lastPosition: LastPosition | null
}

async function loadSavedState(bridge: EvenAppBridge): Promise<SavedState> {
  return {
    units: await loadUnits(bridge),
    places: await loadPlaces(bridge),
    lastPosition: await loadLastPosition(bridge),
    profile: await loadProfile(bridge),
  }
}

const errorMessage = (error: unknown, fallback: string): string => (error instanceof Error ? error.message : fallback)

class AtlasApp {
  private units: Units
  private places: Place[]
  private showDebug = false
  private lastFix: Fix | null = null
  /** when `lastFix` arrived, by our own clock */
  private lastFixAt = 0
  private motion: Motion = { speed: 0, heading: null }
  /** short-lived message shown on the glasses, e.g. "Saved" */
  private notice = { text: '', until: 0 }
  /** bumped by every trip start or end, so a slow lookup can't override a newer choice */
  private lookupId = 0
  private ready = false
  private rendering = false
  private exiting = false
  private ticker: ReturnType<typeof setInterval> | undefined
  private mapTicker: ReturnType<typeof setInterval> | undefined

  private readonly token: string | undefined
  private readonly lastPosition: LastPosition | null
  private readonly motionTracker = new MotionTracker()
  private readonly limits: SpeedLimitService
  private readonly navigator: Navigator
  private readonly map: MapPanel
  private readonly screen: GlassesScreen
  private readonly phoneActions: PhoneActions
  private readonly location: LocationSource
  private readonly saveLastPosition: (position: LastPosition) => void

  constructor(
    private readonly bridge: EvenAppBridge,
    private readonly config: AppConfig,
    saved: SavedState,
    private readonly root: HTMLElement,
  ) {
    this.token = config.mapboxToken
    this.units = saved.units
    this.places = saved.places
    this.lastPosition = saved.lastPosition
    this.saveLastPosition = createLastPositionSaver(bridge)
    this.limits = new SpeedLimitService(config.forcedLimit ? undefined : this.token)
    this.navigator = new Navigator(this.token, () => void this.render())
    this.navigator.profile = saved.profile
    this.map = new MapPanel(this.token, () => this.updateMap())
    this.screen = new GlassesScreen(bridge, config.mapIntervalMs ?? undefined)
    this.location = this.createLocationSource()
    this.phoneActions = {
      toggleUnits: () => void this.toggleUnits(),
      setProfile: profile => this.setProfile(profile),
      search: query => search(query, this.near(), this.token),
      go: destination => this.go(destination),
      goPlace: place => this.goPlace(place),
      endTrip: () => this.endTrip(),
      addPlace: (name, where) => this.addPlace(name, where),
      removePlace: place => void this.setPlaces(this.places.filter(other => other !== place)),
    }
    this.renderPhone()
  }

  async start(): Promise<void> {
    await this.screen.create(this.menu(), { message: this.messageText(), debug: '' })
    this.ready = true
    // Keeps fix age and staleness current even if fixes stop arriving.
    this.ticker = setInterval(() => void this.render(), RENDER_INTERVAL_MS)
    this.mapTicker = setInterval(() => this.updateMap(), MAP_INTERVAL_MS)
    void this.render()

    if (!(await this.location.start())) this.tell('Location refused.\nCheck the permission.', LOCATION_REFUSED_MS)
    this.bridge.onEvenHubEvent(event => this.onGlassesEvent(event))
    if (this.config.destination) this.goOnFirstFix(this.config.destination)
  }

  // ── location ───────────────────────────────────────────────────────

  private createLocationSource(): LocationSource {
    const { fakeMode, detour, fakeStart } = this.config
    const onLocation = (location: AppLocation) => this.onLocation(location)
    if (fakeMode === null) return new PhoneLocationSource(this.bridge, onLocation)
    return new FakeLocationSource(() =>
      fakeMode === 'route'
        ? startFakeRoute(() => this.navigator.route, detour, onLocation, fakeStart ?? undefined)
        : startFakeLocation(fakeMode, onLocation, fakeStart ?? undefined),
    )
  }

  private onLocation(location: AppLocation): void {
    if (this.exiting) return
    const fix = toFix(location)
    this.motion = this.motionTracker.update(fix)
    this.lastFix = fix
    this.lastFixAt = Date.now()
    this.saveLastPosition(fix)
    void this.navigator.onFix(fix, this.motion)
    if (!this.isOnDrivingRoute()) void this.limits.onFix(fix).then(() => this.render())
    void this.render()
  }

  private here(): LatLon | null {
    return this.lastFix ? { lat: this.lastFix.lat, lon: this.lastFix.lon } : null
  }

  /** For ranking lookups: a slightly old position beats none. */
  private near(): LatLon | null {
    return this.here() ?? this.lastPosition
  }

  // ── rendering ──────────────────────────────────────────────────────

  private async render(): Promise<void> {
    if (!this.ready || this.exiting || this.rendering) return
    this.rendering = true
    try {
      await this.screen.update(this.menu(), this.hudModel(), this.turnModel(), () => ({
        message: this.messageText(),
        debug: this.showDebug ? this.debugText() : '',
      }))
      this.renderPhone()
    } finally {
      this.rendering = false
    }
  }

  /** Runs apart from `render`: the map must never hold up speed and turns. */
  private updateMap(): void {
    if (!this.ready || this.exiting || !this.lastFix) return
    const { route, progress, state } = this.navigator
    const pose = predictPose(
      {
        position: this.lastFix,
        ...this.motion,
        route: state === 'navigating' ? route : null,
        along: progress?.along ?? 0,
        offset: progress?.offset ?? Infinity,
      },
      Date.now() - this.lastFixAt,
    )
    void this.screen.updateMap(this.map.frame({ ...pose, speed: this.motion.speed, route }))
  }

  private renderPhone(): void {
    const { active, progress, profile } = this.navigator
    const hud = this.hudModel()
    const turn = this.turnModel()
    const road = this.roadText()
    const instruction = turn.distance && `${turn.distance}: ${progress?.next?.instruction ?? ''}`
    const view = {
      speed: hud.speed,
      unit: unitLabel(this.units),
      limit: hud.limit,
      over: hud.over,
      trip: active ? [instruction, road].filter(Boolean).join('\n') : '',
      road: active ? '' : road.replace('\n', ' · '),
      debug: this.debugText(),
      active,
      profile,
      places: this.places,
    }
    renderPhonePage(this.root, view, this.phoneActions)
  }

  /** Shows a short-lived message on the glasses. */
  private tell(text: string, durationMs = NOTICE_MS): void {
    this.notice = { text, until: Date.now() + durationMs }
    void this.render()
  }

  private menu(): MenuEntry[] {
    const { active, routes, chosen } = this.navigator
    return buildMenu({ active, places: this.places, routes, chosen })
  }

  private hudModel(): HudModel {
    if (!this.lastFix) return hudModel(null, UNKNOWN_LIMIT, this.units)
    const { state, progress } = this.navigator
    const arrival = state === 'navigating' && progress ? arrivalTime(progress.remainingSeconds) : ''
    return hudModel(this.motion.speed, this.currentLimit(), this.units, arrival)
  }

  private turnModel(): TurnModel {
    const { state, progress, destination } = this.navigator
    if (state === 'idle') return { ...NO_TURN, street: this.limits.snapshot.road ?? '' }
    if (state !== 'navigating' || !progress) return NO_TURN
    const { next, toNext } = progress
    const street = next?.type === 'arrive' ? destination?.name : next?.name
    return turnModel(next, toNext, this.units, street)
  }

  private currentNotice(): string {
    return Date.now() < this.notice.until ? this.notice.text : ''
  }

  private cruiseState(): CruiseState {
    return { hasFix: this.lastFix !== null, heading: this.motion.heading, road: this.limits.snapshot.road }
  }

  /** for the glasses */
  private messageText(): string {
    return this.currentNotice() || messageText(this.navigator, this.cruiseState(), this.units)
  }

  /** for the phone page */
  private roadText(): string {
    return this.currentNotice() || roadText(this.navigator, this.cruiseState(), this.units)
  }

  private debugText(): string {
    return debugText({
      fix: this.lastFix,
      limitSource: this.config.forcedLimit ? 'forced' : this.isOnDrivingRoute() ? 'route' : 'matching',
      limit: this.limits.snapshot,
      routeOffset: this.navigator.progress?.offset ?? null,
      map: { status: this.map.status, frameMs: this.screen.mapMs },
      fake: this.config.fakeMode !== null,
    })
  }

  // ── speed limit ────────────────────────────────────────────────────

  /** Following a driving route: its limits are used, so no Map Matching calls. */
  private isOnDrivingRoute(): boolean {
    return this.navigator.state === 'navigating' && this.navigator.profile === 'driving-traffic'
  }

  private currentLimit(): SpeedLimit {
    if (this.config.forcedLimit) return this.config.forcedLimit
    return this.isOnDrivingRoute() ? (this.navigator.progress?.limit ?? UNKNOWN_LIMIT) : this.limits.snapshot.limit
  }

  // ── trips and places ───────────────────────────────────────────────

  private go(destination: Destination): void {
    this.lookupId++
    void this.navigator.start(destination)
  }

  private endTrip(): void {
    this.lookupId++
    this.navigator.stop()
  }

  private async goPlace(place: Place): Promise<void> {
    const lookupId = ++this.lookupId
    const name = clipLine(place.name)
    this.tell(`${name}\nLooking it up…`, LOOKUP_NOTICE_MS)
    try {
      const destination = await resolvePlace(place, this.near(), this.token)
      if (lookupId !== this.lookupId) return
      // Show which address was matched, so a wrong match is noticed.
      if (destination.address) this.tell(`${name}\n${clipLine(destination.address)}`)
      else this.tell('', 0)
      this.go(destination)
    } catch (error) {
      if (lookupId === this.lookupId) this.tell(`${name}\n${clipLine(errorMessage(error, 'Lookup failed'))}`, LOOKUP_ERROR_MS)
    }
  }

  private goOnFirstFix(query: string): void {
    const wait = setInterval(() => {
      if (!this.lastFix) return
      clearInterval(wait)
      void this.goPlace({ id: 'url', name: query, query })
    }, 200)
  }

  private setProfile(profile: Profile): void {
    const { navigator } = this
    navigator.profile = profile
    this.renderPhone()
    void saveProfile(this.bridge, profile)
    if (navigator.destination && navigator.state !== 'arrived') void navigator.start(navigator.destination)
  }

  private async setPlaces(places: Place[]): Promise<boolean> {
    this.places = places
    this.renderPhone()
    const stored = await savePlaces(this.bridge, places)
    void this.render()
    return stored
  }

  private async addPlace(name: string, where: string): Promise<string> {
    const spot = where.trim() || this.here()
    if (!spot) throw new Error('No GPS fix yet, so there is no spot to save.')
    const place = makePlace(name, spot)
    if (!place) throw new Error('Give the place a name.')
    // Look an address up now, so a typo shows here and not at the start of a trip.
    const found = place.query ? await resolvePlace(place, this.near(), this.token) : null
    if (!(await this.setPlaces([...this.places, place]))) {
      throw new Error('Could not store it. It will be gone after a restart.')
    }
    return found ? `Saved. It currently finds: ${found.address}` : 'Saved.'
  }

  private async saveSpot(): Promise<void> {
    const now = new Date()
    const name = `Spot ${now.getMonth() + 1}/${now.getDate()} ${formatClock(now)}`
    try {
      await this.addPlace(name, '')
      this.tell(`Saved\n${name}`)
    } catch (error) {
      this.tell(clipLine(errorMessage(error, 'Could not save')))
    }
  }

  // ── input ──────────────────────────────────────────────────────────

  private onGlassesEvent(event: EvenHubEvent): void {
    if (event.menuItemClickEvent) return this.onMenuItem(event.menuItemClickEvent.itemID)
    switch (gestureOf(event)) {
      case 'tap': return void this.toggleUnits()
      case 'double-tap': return void this.exit()
      case 'long-press':
        this.showDebug = !this.showDebug
        return void this.render()
    }
  }

  private onMenuItem(itemId: number | undefined): void {
    const action = this.screen.menuAction(itemId)
    switch (action?.type) {
      case 'go': return void this.goPlace(action.place)
      case 'route': return this.navigator.choose(action.index)
      case 'end': return this.endTrip()
      case 'save': return void this.saveSpot()
    }
  }

  private async toggleUnits(): Promise<void> {
    this.units = otherUnits(this.units)
    await saveUnits(this.bridge, this.units)
    void this.render()
  }

  private async exit(): Promise<void> {
    this.exiting = true
    clearInterval(this.ticker)
    clearInterval(this.mapTicker)
    await this.location.stop()
    await this.bridge.shutDownPageContainer(1)
  }
}

export async function startApp(): Promise<void> {
  const root = document.querySelector<HTMLElement>('#app')
  if (!root) throw new Error('#app is missing from index.html')
  const config = parseConfig(location.search, import.meta.env.VITE_MAPBOX_TOKEN)
  if (!config.mapboxToken && !config.forcedLimit) {
    console.info('No VITE_MAPBOX_TOKEN: speed limits are off (shown as --).')
  }
  const bridge = await waitForEvenAppBridge()
  await new AtlasApp(bridge, config, await loadSavedState(bridge), root).start()
}
