// Location helpers: distance, bearing, and a tracker that derives speed and
// heading from recent fixes when the host does not provide them.

export interface Fix {
  lat: number
  lon: number
  /** ms since epoch */
  t: number
  /** m/s, from the host if it provides one */
  speed?: number
  /** degrees from true north, from the host if it provides one */
  heading?: number
  /** horizontal accuracy in metres */
  accuracy?: number
}

const R = 6371008.8 // mean Earth radius, metres
const rad = (d: number) => (d * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

/** Great-circle distance in metres. */
export function haversine(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = rad(bLat - aLat)
  const dLon = rad(bLon - aLon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Initial bearing from a to b, degrees in [0, 360). */
export function bearing(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const y = Math.sin(rad(bLon - aLon)) * Math.cos(rad(bLat))
  const x =
    Math.cos(rad(aLat)) * Math.sin(rad(bLat)) -
    Math.sin(rad(aLat)) * Math.cos(rad(bLat)) * Math.cos(rad(bLon - aLon))
  return (deg(Math.atan2(y, x)) + 360) % 360
}

/** Smallest signed difference b - a in degrees, in (-180, 180]. */
export function angleDiff(a: number, b: number): number {
  let d = (b - a) % 360
  if (d > 180) d -= 360
  if (d <= -180) d += 360
  return d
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

  constructor(alphaOrOpts: number | MotionOptions = {}, minSpeed?: number) {
    const o: MotionOptions = typeof alphaOrOpts === 'number' ? { alpha: alphaOrOpts, minSpeed } : alphaOrOpts
    this.alpha = o.alpha ?? 0.4
    this.minSpeed = o.minSpeed ?? 1.0 // m/s (~3.6 km/h)
    this.courseWindowMs = o.courseWindowMs ?? 15_000
    this.minCourseDist = o.minCourseDist ?? 8
    this.speedWindowMs = o.speedWindowMs ?? 3_000
  }

  update(fix: Fix): Motion {
    const prev = this.history.length ? this.history[this.history.length - 1] : null
    if (prev && fix.t <= prev.t) return { ...this.motion } // out-of-order / duplicate fix

    let rawSpeed: number | undefined = fix.speed !== undefined && fix.speed >= 0 ? fix.speed : undefined
    let rawHeading: number | undefined =
      fix.heading !== undefined && fix.heading >= 0 ? fix.heading % 360 : undefined

    // Drop history outside the course window, then derive what the host didn't give us.
    this.history = this.history.filter(h => fix.t - h.t <= this.courseWindowMs)
    if (rawSpeed === undefined) rawSpeed = this.derivedSpeed(fix)
    if (rawHeading === undefined) rawHeading = this.derivedCourse(fix)
    this.history.push(fix)

    if (rawSpeed !== undefined) {
      this.motion.speed = prev ? this.motion.speed + this.alpha * (rawSpeed - this.motion.speed) : rawSpeed
    }
    if (rawHeading !== undefined && this.motion.speed >= this.minSpeed) {
      const h = this.motion.heading
      this.motion.heading = h === null ? rawHeading : (h + this.alpha * angleDiff(h, rawHeading) + 360) % 360
    }
    return { ...this.motion }
  }

  /** Average speed from the oldest fix within the speed window (or the previous fix). */
  private derivedSpeed(fix: Fix): number | undefined {
    const n = this.history.length
    if (!n) return undefined
    let anchor = this.history[n - 1]
    for (let i = n - 2; i >= 0; i--) {
      if (fix.t - this.history[i].t > this.speedWindowMs) break
      anchor = this.history[i]
    }
    const dt = (fix.t - anchor.t) / 1000
    return haversine(anchor.lat, anchor.lon, fix.lat, fix.lon) / dt
  }

  /** Bearing from the newest fix in the window that is clearly further than the noise. */
  private derivedCourse(fix: Fix): number | undefined {
    for (let i = this.history.length - 1; i >= 0; i--) {
      const a = this.history[i]
      const noise = Math.max(this.minCourseDist, fix.accuracy ?? 0, a.accuracy ?? 0)
      if (haversine(a.lat, a.lon, fix.lat, fix.lon) > noise) return bearing(a.lat, a.lon, fix.lat, fix.lon)
    }
    return undefined
  }
}

export const toKmh = (ms: number) => ms * 3.6
export const toMph = (ms: number) => ms * 2.236936
