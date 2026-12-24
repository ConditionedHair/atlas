// Atlas — Phase 0 probe.
//
// Answers the two questions the navigation app depends on, on real hardware:
//   1. Do GPS updates keep arriving while the iPhone is locked / the Even app
//      is in the background?  (gaps are logged and persisted)
//   2. How fast can we push a 576-wide map strip (two 288×144 images)?
//
// Glasses layout: status text on top, the "strip" (two image containers)
// below. Tap = reset stats, long press = show gap log, double tap = exit.
// Open with ?probe=1. Add &fake=1 to drive it from a simulated walk (the
// simulator has no GPS).

import {
  AppLocationAccuracy,
  CreateStartUpPageContainer,
  ImageContainerProperty,
  OsEventTypeList,
  TextContainerProperty,
  waitForEvenAppBridge,
  type AppLocation,
} from '@evenrealities/even_hub_sdk'
import { DisplayQueue, canvasToPng, sliceCanvas } from './glasses/render'
import { MotionTracker, toKmh, type Fix } from './location'

const W = 576
const STRIP_H = 144
const HALF = 288
const GAP_THRESHOLD_MS = 5000
const GAP_LOG_KEY = 'atlas.probe.gaps'

const bridge = await waitForEvenAppBridge()
const display = new DisplayQueue(bridge)
const fake = new URLSearchParams(location.search).has('fake')

// ── page ─────────────────────────────────────────────────────────────
const eventLayer = new TextContainerProperty({
  xPosition: 0, yPosition: 0, width: W, height: 288,
  borderWidth: 0, borderColor: 0, paddingLength: 0,
  containerID: 1, containerName: 'events', content: ' ', isEventCapture: 1,
})
const status = new TextContainerProperty({
  xPosition: 0, yPosition: 0, width: W, height: 140,
  borderWidth: 0, borderColor: 0, paddingLength: 6,
  containerID: 2, containerName: 'status', content: 'Atlas probe: waiting for GPS…', isEventCapture: 0,
})
const stripL = new ImageContainerProperty({
  xPosition: 0, yPosition: 288 - STRIP_H, width: HALF, height: STRIP_H, containerID: 3, containerName: 'stripL',
})
const stripR = new ImageContainerProperty({
  xPosition: HALF, yPosition: 288 - STRIP_H, width: HALF, height: STRIP_H, containerID: 4, containerName: 'stripR',
})
const created = await bridge.createStartUpPageContainer(
  new CreateStartUpPageContainer({ containerTotalNum: 4, textObject: [eventLayer, status], imageObject: [stripL, stripR] }),
)
if (created !== 0) console.error('createStartUpPageContainer failed:', created)

// ── probe state ──────────────────────────────────────────────────────
const motion = new MotionTracker()
const startedAt = Date.now()
let fixes = 0
let lastFix: (Omit<Fix, "heading"> & { kmh: number; heading: number | null }) | null = null
let maxGapMs = 0
let gaps: { at: string; seconds: number; hidden: boolean }[] = []
let showGaps = false
let tick = 0

try {
  gaps = JSON.parse((await bridge.getLocalStorage(GAP_LOG_KEY)) || '[]')
} catch {
  gaps = []
}

function onLocation(loc: AppLocation) {
  const t = loc.timestamp ?? Date.now()
  if (lastFix) {
    const gap = t - lastFix.t
    maxGapMs = Math.max(maxGapMs, gap)
    if (gap > GAP_THRESHOLD_MS) {
      gaps.push({ at: new Date(lastFix.t).toLocaleTimeString(), seconds: Math.round(gap / 1000), hidden: document.hidden })
      gaps = gaps.slice(-20)
      void bridge.setLocalStorage(GAP_LOG_KEY, JSON.stringify(gaps))
    }
  }
  const fix: Fix = { lat: loc.latitude, lon: loc.longitude, t, speed: loc.speed, heading: loc.heading, accuracy: loc.accuracy }
  const m = motion.update(fix)
  fixes++
  lastFix = { ...fix, kmh: toKmh(m.speed), heading: m.heading }
}

// ── location source ──────────────────────────────────────────────────
if (fake) {
  // A 200 m-radius loop at walking-ish speed.
  let a = 0
  setInterval(() => {
    a += 0.01
    onLocation({ latitude: 40.7128 + 0.0018 * Math.cos(a), longitude: -74.006 + 0.0024 * Math.sin(a), timestamp: Date.now() })
  }, 1000)
} else {
  bridge.onAppLocationChanged(onLocation)
  const ok = await bridge.startAppLocationUpdates({ accuracy: AppLocationAccuracy.High, intervalMs: 1000, distanceFilter: 0 })
  if (!ok) await display.text(2, 'status', 'Location updates refused. Check the location permission.')
}

// Re-subscribe when we come back to the foreground: the docs say the stream
// may need it after background/lock.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !fake) {
    void bridge.startAppLocationUpdates({ accuracy: AppLocationAccuracy.High, intervalMs: 1000, distanceFilter: 0 })
  }
})

// ── rendering ────────────────────────────────────────────────────────
const strip = document.createElement('canvas')
strip.width = W
strip.height = STRIP_H

function drawStrip() {
  const ctx = strip.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, W, STRIP_H)
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 2
  ctx.strokeRect(1, 1, W - 2, STRIP_H - 2)
  // A sweeping bar makes dropped/late frames obvious on the glasses.
  const x = (tick * 24) % W
  ctx.fillStyle = '#888'
  ctx.fillRect(x, 8, 12, STRIP_H - 16)
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 40px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(`#${tick}`, W / 2, STRIP_H / 2)
}

function statusText(): string {
  if (showGaps) {
    return gaps.length
      ? 'GPS gaps >5s (time, seconds, bg):\n' + gaps.slice(-6).map(g => `${g.at}  ${g.seconds}s${g.hidden ? ' bg' : ''}`).join('\n')
      : 'No GPS gaps over 5s recorded.'
  }
  const age = lastFix ? Math.round((Date.now() - lastFix.t) / 1000) : null
  const s = display.stats
  return [
    fake ? 'Atlas probe (FAKE GPS)' : 'Atlas probe',
    lastFix
      ? `${lastFix.kmh.toFixed(0)} km/h  hdg ${lastFix.heading === null ? '--' : lastFix.heading.toFixed(0)}  ±${lastFix.accuracy?.toFixed(0) ?? '?'}m`
      : 'No fix yet',
    `fixes ${fixes}  last ${age ?? '-'}s ago  max gap ${(maxGapMs / 1000).toFixed(0)}s`,
    `frame ${s.avgMs.toFixed(0)}ms avg  drop ${s.dropped}  fail ${s.failed}`,
  ].join('\n')
}

async function frame() {
  tick++
  drawStrip()
  const [l, r] = await Promise.all([canvasToPng(sliceCanvas(strip, 0, HALF)), canvasToPng(sliceCanvas(strip, HALF, HALF))])
  void display.image(3, 'stripL', l)
  void display.image(4, 'stripR', r)
  void display.text(2, 'status', statusText())
  renderPhone()
}
setInterval(() => void frame(), 1000)

// ── input ────────────────────────────────────────────────────────────
function eventTypeOf(envelope?: { eventType?: OsEventTypeList }): OsEventTypeList | null {
  if (!envelope) return null
  return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

bridge.onEvenHubEvent(event => {
  const type = eventTypeOf(event.sysEvent) ?? eventTypeOf(event.textEvent)
  if (type === OsEventTypeList.DOUBLE_CLICK_EVENT) {
    void bridge.stopAppLocationUpdates()
    void bridge.shutDownPageContainer(1)
  } else if (type === OsEventTypeList.LONG_PRESS_EVENT) {
    showGaps = !showGaps
  } else if (type === OsEventTypeList.CLICK_EVENT) {
    if (showGaps) {
      gaps = []
      void bridge.setLocalStorage(GAP_LOG_KEY, '[]')
      showGaps = false
    } else {
      maxGapMs = 0
      fixes = 0
    }
  }
})

// ── phone page ───────────────────────────────────────────────────────
const app = document.querySelector<HTMLDivElement>('#app')!
function renderPhone() {
  const mins = Math.round((Date.now() - startedAt) / 60000)
  app.innerHTML = `
    <main style="margin:auto;padding:24px;max-width:640px;">
      <h1 style="font-size:18px;margin:0 0 8px;">Atlas probe · ${mins} min</h1>
      <pre style="white-space:pre-wrap;font-size:13px;">${statusText()}</pre>
      <p style="color:#919191;font-size:13px;">Test: lock the phone for 10 minutes while walking or driving,
      then long-press on the glasses to see the GPS gaps that were logged.
      Tap resets counters; double-tap exits.</p>
    </main>`
}
renderPhone()
