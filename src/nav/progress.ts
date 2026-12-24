// Snaps GPS fixes to a route: distance along it, next turn, limit, off-route.

import type { SpeedLimit } from '../limit/maxspeed'
import { METRES_PER_DEGREE, angleDiff, bearing, toRadians, type LatLon } from '../location/geo'
import type { Fix } from '../location/motion'
import type { Route, Step } from './directions'

export const TRACKING = {
  /** further from the route than this (or the fix accuracy) counts as off it */
  offRouteMetres: 35,
  /** consecutive bad fixes before we say so */
  offRouteFixes: 3,
  /** m/s; above this, travelling against the route is wrong-way */
  wrongWaySpeed: 3,
  wrongWayDegrees: 120,
  arriveMetres: 25,
  /** fixes worse than this are ignored */
  maxAccuracy: 100,
}

export interface Progress {
  /** metres along the route */
  along: number
  /** metres from the route */
  offset: number
  remaining: number
  remainingSeconds: number
  next: Step | null
  toNext: number
  /** street we're on */
  road: string
  limit: SpeedLimit
  offRoute: boolean
  /** at the end of the route, past all its stops */
  arrived: boolean
}

interface Snap {
  /** index of the segment's first coordinate */
  seg: number
  along: number
  offset: number
}

/** Steps that need no action from the driver. */
export function isTrivial(step: Step): boolean {
  if (step.type === 'notification' || step.type === 'depart') return true
  return (step.type === 'new name' || step.type === 'continue') && (!step.modifier || step.modifier === 'straight')
}

export class RouteTracker {
  private along = 0
  private bad = 0
  private started = false
  private last: Progress | null = null

  /**
   * `leg` counts the stops already passed. Only the current leg is matched, so
   * a stop at the end of a dead end isn't skipped, and leaving it the same way
   * isn't taken for driving backwards.
   */
  constructor(readonly route: Route, public leg = 0) {
    this.along = this.legStart
  }

  private get legStart(): number {
    return this.route.stops[this.leg - 1] ?? 0
  }

  private get legEnd(): number {
    return this.route.stops[this.leg] ?? this.route.distance
  }

  get progress(): Progress | null {
    return this.last
  }

  update(fix: Fix, speed: number, heading: number | null): Progress {
    if (this.last && (fix.accuracy ?? 0) > TRACKING.maxAccuracy) return this.last
    const limit = Math.max(TRACKING.offRouteMetres, fix.accuracy ?? 0)
    // Look near the last position first, so a route that crosses or doubles
    // back on itself doesn't make progress jump.
    let s = this.started
      ? this.snap(fix, Math.max(this.legStart, this.along - 60), Math.min(this.legEnd, this.along + Math.max(300, speed * 10)))
      : this.snap(fix, this.legStart, this.legEnd)
    if (s.offset > limit) {
      const nearest = this.snap(fix, this.legStart, this.legEnd)
      if (nearest.offset <= limit) s = nearest
    }
    const onLine = s.offset <= limit
    const { coords } = this.route
    const course = bearing(coords[s.seg], coords[s.seg + 1])
    const wrongWay = onLine && heading !== null && speed >= TRACKING.wrongWaySpeed &&
      Math.abs(angleDiff(course, heading)) > TRACKING.wrongWayDegrees
    this.bad = onLine && !wrongWay ? 0 : this.bad + 1
    if (onLine) {
      this.along = s.along
      this.started = true
    }
    const offRoute = this.bad >= TRACKING.offRouteFixes
    if (onLine && !offRoute && s.offset <= TRACKING.offRouteMetres) this.passStops()
    this.last = this.describe(this.along, s, offRoute)
    return this.last
  }

  private passStops(): void {
    const { stops } = this.route
    while (this.leg < stops.length && stops[this.leg] - this.along <= TRACKING.arriveMetres) {
      this.along = stops[this.leg]
      this.leg++
    }
  }

  private describe(along: number, s: Snap, offRoute: boolean): Progress {
    const r = this.route
    const remaining = Math.max(0, r.distance - along)
    const total = r.cumTime[r.cumTime.length - 1]
    let seg = 0
    while (seg < r.limits.length - 1 && r.cumDistance[seg + 1] <= along) seg++
    const len = r.cumDistance[seg + 1] - r.cumDistance[seg]
    const f = len > 0 ? Math.min(1, (along - r.cumDistance[seg]) / len) : 0
    const doneTime = r.cumTime[seg] + f * (r.cumTime[seg + 1] - r.cumTime[seg])
    // Scaled so the total matches the route duration, which includes turn delays.
    const remainingSeconds = total > 0 ? r.duration * (1 - doneTime / total) : r.duration * (remaining / (r.distance || 1))
    const next = r.steps.find(step => step.at > along && !isTrivial(step)) ?? r.steps.at(-1) ?? null
    const road = r.steps.findLast(step => step.at <= along && step.type !== 'arrive')?.name ?? ''
    return {
      along, offset: s.offset, remaining, remainingSeconds, next,
      toNext: next ? Math.max(0, next.at - along) : remaining,
      road, limit: r.limits[seg], offRoute,
      arrived: this.started && !offRoute && this.leg === r.stops.length && s.offset <= TRACKING.offRouteMetres && remaining <= TRACKING.arriveMetres,
    }
  }

  /** Nearest point on the route between two distances along it. */
  private snap(p: LatLon, from: number, to: number): Snap {
    const { coords, cumDistance } = this.route
    const ky = METRES_PER_DEGREE
    const kx = ky * Math.cos(toRadians(p.lat))
    let best: Snap = { seg: 0, along: 0, offset: Infinity }
    for (let i = 0; i < coords.length - 1; i++) {
      if (cumDistance[i + 1] <= from) continue
      if (cumDistance[i] >= to) break
      const ax = (coords[i].lon - p.lon) * kx
      const ay = (coords[i].lat - p.lat) * ky
      const dx = (coords[i + 1].lon - coords[i].lon) * kx
      const dy = (coords[i + 1].lat - coords[i].lat) * ky
      const l2 = dx * dx + dy * dy
      const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0
      const offset = Math.hypot(ax + t * dx, ay + t * dy)
      if (offset < best.offset) best = { seg: i, along: cumDistance[i] + t * (cumDistance[i + 1] - cumDistance[i]), offset }
    }
    // A stop right where the leg starts leaves nothing to match.
    return best.offset === Infinity && (from > 0 || to < Infinity) ? this.snap(p, 0, Infinity) : best
  }
}
