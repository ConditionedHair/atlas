// Decides when the map strip is worth sending to the glasses again.

import { angleDiff, haversine } from '../location/geo'
import type { MapView } from './geometry'
import type { StripFrame } from './strip'

/** Tune these once the frame time on real glasses is known (the debug line shows it as "map …ms"). */
export const STRIP_TIMING = {
  /** Never send more often than this. Fixes come about once a second. ?stripms= overrides it. */
  minIntervalMs: 900,
  /** Largest share of the link's time the strip may use; a slow link gets fewer frames. */
  maxLinkShare: 0.5,
}
export type StripTiming = typeof STRIP_TIMING

/** Smaller changes than these are not worth a frame. */
const MIN_MOVE_PX = 3
const MIN_TURN_DEGREES = 3

function viewChanged(a: MapView, b: MapView): boolean {
  if (a.metresPerPixel !== b.metresPerPixel) return true
  if (haversine(a.centre, b.centre) / b.metresPerPixel >= MIN_MOVE_PX) return true
  if (a.heading === null || b.heading === null) return a.heading !== b.heading
  return Math.abs(angleDiff(a.heading, b.heading)) >= MIN_TURN_DEGREES
}

const tileKeys = (frame: StripFrame): string => frame.tiles.map(tile => tile.key).sort().join()

/** `along` is left out: it only changes with the position. */
const looksDifferent = (a: StripFrame, b: StripFrame): boolean =>
  a.route !== b.route || a.notice !== b.notice || tileKeys(a) !== tileKeys(b) || viewChanged(a.view, b.view)

export class StripThrottle {
  private last: StripFrame | null = null
  private startedAt = -Infinity
  private linkMs = 0
  private sending = false
  /** the glasses show no strip at all: send one without waiting for the interval */
  private blank = true

  constructor(private readonly timing: StripTiming = STRIP_TIMING) {}

  isDue(frame: StripFrame, now: number): boolean {
    if (this.sending) return false
    if (this.blank) return true
    const interval = Math.max(this.timing.minIntervalMs, this.linkMs / this.timing.maxLinkShare)
    return now - this.startedAt >= interval && (this.last === null || looksDifferent(this.last, frame))
  }

  start(frame: StripFrame, now: number): void {
    this.sending = true
    this.blank = false
    this.last = frame
    this.startedAt = now
  }

  /** `linkMs` is the time the frame took on the link, or null when it failed. */
  finish(linkMs: number | null): void {
    this.sending = false
    if (linkMs === null) this.last = null
    else this.linkMs = linkMs
  }

  /** A page rebuild has emptied the images. */
  invalidate(): void {
    this.blank = true
  }
}
