// Decides when the map is worth sending to the glasses again.

import { angleDiff, haversine } from '../location/geo'
import type { MapView } from './geometry'
import type { MapFrame } from './map-image'

/** Tune these once the frame time on real glasses is known (the debug line shows it as "map …ms"). */
export const MAP_TIMING = {
  /** Never send more often than this. The map moves between fixes too. ?mapms= overrides it. */
  minIntervalMs: 200,
  /** Largest share of the link's time the map may use; a slow link gets fewer frames. */
  maxLinkShare: 0.8,
}
export type MapTiming = typeof MAP_TIMING

/** Smaller changes than these are not worth a frame. */
const MIN_MOVE_PX = 1
const MIN_TURN_DEGREES = 2
/** A failed frame is tried again after about this long. */
const FAILED_LINK_MS = 1_000

function viewChanged(a: MapView, b: MapView): boolean {
  if (a.metresPerPixel !== b.metresPerPixel) return true
  if (haversine(a.centre, b.centre) / b.metresPerPixel >= MIN_MOVE_PX) return true
  if (a.heading === null || b.heading === null) return a.heading !== b.heading
  return Math.abs(angleDiff(a.heading, b.heading)) >= MIN_TURN_DEGREES
}

const tileKeys = (frame: MapFrame): string => frame.tiles.map(tile => tile.key).sort().join()

/** `along` is left out: it only changes with the position. */
const looksDifferent = (a: MapFrame, b: MapFrame): boolean =>
  a.route !== b.route || a.notice !== b.notice || tileKeys(a) !== tileKeys(b) || viewChanged(a.view, b.view)

export class FrameThrottle {
  private last: MapFrame | null = null
  private startedAt = -Infinity
  private linkMs = 0
  private sending = false
  /** the glasses show no map at all: send one without waiting for the interval */
  private blank = true

  constructor(private readonly timing: MapTiming = MAP_TIMING) {}

  isDue(frame: MapFrame, now: number): boolean {
    if (this.sending) return false
    if (this.blank) return true
    const interval = Math.max(this.timing.minIntervalMs, this.linkMs / this.timing.maxLinkShare)
    return now - this.startedAt >= interval && (this.last === null || looksDifferent(this.last, frame))
  }

  start(frame: MapFrame, now: number): void {
    this.sending = true
    this.blank = false
    this.last = frame
    this.startedAt = now
  }

  /** `linkMs` is the time the frame took on the link, or null when it failed. */
  finish(linkMs: number | null): void {
    this.sending = false
    if (linkMs === null) this.last = null
    this.linkMs = linkMs ?? FAILED_LINK_MS
  }

  /** A page rebuild has emptied the images. */
  invalidate(): void {
    this.blank = true
  }
}
