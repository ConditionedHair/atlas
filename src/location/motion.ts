// GPS fixes, and a tracker that derives speed and heading from recent fixes
// when the host does not provide them.

import type { AppLocation } from '@evenrealities/even_hub_sdk'
import { angleDiff, bearing, haversine, type LatLon } from './geo'

export interface Fix extends LatLon {
  /** ms since epoch */
  t: number
  /** m/s, from the host if it provides one */
  speed?: number
  /** degrees from true north, from the host if it provides one */
  heading?: number
  /** horizontal accuracy in metres */
  accuracy?: number
}

/** The app's own form of an SDK location update. */
export function toFix(location: AppLocation): Fix {
  return {
    lat: location.latitude,
    lon: location.longitude,
    t: location.timestamp ?? Date.now(),
    speed: location.speed,
    heading: location.heading,
    accuracy: location.accuracy,
  }
}

export interface Motion {
  /** smoothed speed, m/s */
  speed: number
  /** heading in degrees, or null until we are moving */
  heading: number | null
}

export interface MotionOptions {
  /** smoothing factor for speed and heading, 0..1 (1 = no smoothing) */
  alpha?: number
  /** m/s; below this the heading is frozen so the map doesn't spin at a standstill */
  minSpeed?: number
  /** how far back (ms) we may look for a course anchor */
  courseWindowMs?: number
  /** minimum metres between anchor and current fix before we trust a derived course */
  minCourseDist?: number
  /** ms of history used for a derived speed (smooths 1 s jitter) */
  speedWindowMs?: number
}

/**
 * Turns raw fixes into smoothed speed and a stable heading.
 * - Uses host speed/heading when valid (>= 0), else derives them from movement.
 * - A derived course is taken over a sliding window, not just consecutive
 *   fixes: at walking pace a 1 s step (~1.4 m) is below GPS noise, so we look
 *   back (up to `courseWindowMs`) for the newest fix that is at least
 *   max(minCourseDist, accuracy) away and take the bearing from it.
 * - On foot the derived course wins: the host may report the way the phone
 *   points, which says little about where someone is walking.
 * - Freezes heading below `minSpeed`.
 */
export class MotionTracker {
  private history: Fix[] = []
  private motion: Motion = { speed: 0, heading: null }
  private readonly alpha: number
  private readonly minSpeed: number
  private readonly courseWindowMs: number
  private readonly minCourseDist: number
  private readonly speedWindowMs: number

  constructor(options: MotionOptions = {}) {
    this.alpha = options.alpha ?? 0.4
    this.minSpeed = options.minSpeed ?? 1.0 // m/s (~3.6 km/h)
    this.courseWindowMs = options.courseWindowMs ?? 15_000
    this.minCourseDist = options.minCourseDist ?? 8
    this.speedWindowMs = options.speedWindowMs ?? 3_000
  }

  update(fix: Fix, onFoot = false): Motion {
    const prev = this.history.at(-1)
    if (prev && fix.t <= prev.t) return { ...this.motion } // out-of-order / duplicate fix

    // Drop history outside the course window, then derive what the host didn't give us.
    this.history = this.history.filter(old => fix.t - old.t <= this.courseWindowMs)
    // After a longer gap, speed still comes from the previous fix, however old.
    const isSparse = this.history.length === 0
    const rawSpeed = fix.speed !== undefined && fix.speed >= 0 ? fix.speed : this.derivedSpeed(fix, prev)
    const hostHeading = fix.heading !== undefined && fix.heading >= 0 ? fix.heading % 360 : undefined
    const rawHeading = onFoot
      ? (this.derivedCourse(fix) ?? (this.motion.heading === null ? hostHeading : undefined))
      : (hostHeading ?? this.derivedCourse(fix))
    this.history.push(fix)

    if (rawSpeed !== undefined) {
      // A speed from before a gap says nothing about now, so don't smooth with it.
      this.motion.speed = isSparse ? rawSpeed : this.motion.speed + this.alpha * (rawSpeed - this.motion.speed)
    }
    if (rawHeading !== undefined && this.motion.speed >= this.minSpeed) {
      const { heading } = this.motion
      this.motion.heading =
        heading === null ? rawHeading : (heading + this.alpha * angleDiff(heading, rawHeading) + 360) % 360
    }
    return { ...this.motion }
  }

  /** Average speed from the oldest fix within the speed window (or the previous fix). */
  private derivedSpeed(fix: Fix, prev: Fix | undefined): number | undefined {
    let anchor = prev
    if (!anchor) return undefined
    for (let i = this.history.length - 2; i >= 0; i--) {
      if (fix.t - this.history[i].t > this.speedWindowMs) break
      anchor = this.history[i]
    }
    const seconds = (fix.t - anchor.t) / 1000
    return haversine(anchor, fix) / seconds
  }

  /** Bearing from the newest fix in the window that is clearly further than the noise. */
  private derivedCourse(fix: Fix): number | undefined {
    for (let i = this.history.length - 1; i >= 0; i--) {
      const anchor = this.history[i]
      const noise = Math.max(this.minCourseDist, fix.accuracy ?? 0, anchor.accuracy ?? 0)
      if (haversine(anchor, fix) > noise) return bearing(anchor, fix)
    }
    return undefined
  }
}
