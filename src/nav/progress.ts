// Snaps GPS fixes to a route: distance along it, next turn, limit, off-route.

import { angleDiff, bearing, type Fix } from '../location'
import type { SpeedLimit } from '../limit/maxspeed'
import type { Route, Step } from './directions'

export const TUNE = {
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
  remainingS: number
  next: Step | null
  toNext: number
  /** street we're on */
  road: string
  limit: SpeedLimit
  offRoute: boolean
  arrived: boolean
}

interface Snap { seg: number; along: number; offset: number }

/** Steps that need no action from the driver. */
export function isTrivial(s: Step): boolean {
  if (s.type === 'notification' || s.type === 'depart') return true
  return (s.type === 'new name' || s.type === 'continue') && (!s.modifier || s.modifier === 'straight')
}

export class RouteTracker {
  private along = 0
  private bad = 0
  private started = false
  private last: Progress | null = null

  constructor(readonly route: Route) {}

  get progress(): Progress | null { return this.last }

  update(fix: Fix, speed: number, heading: number | null): Progress {
    if (this.last && (fix.accuracy ?? 0) > TUNE.maxAccuracy) return this.last
    const limit = Math.max(TUNE.offRouteMetres, fix.accuracy ?? 0)
    // Look near the last position first, so a route that crosses or doubles
    // back on itself doesn't make progress jump.
    let s = this.started ? this.snap(fix, this.along - 60, this.along + Math.max(300, speed * 10)) : this.snap(fix, 0, Infinity)
    if (s.offset > limit) {
      const any = this.snap(fix, 0, Infinity)
      if (any.offset <= limit) s = any
    }
    const onLine = s.offset <= limit
    const { coords } = this.route
    const course = bearing(coords[s.seg].lat, coords[s.seg].lon, coords[s.seg + 1].lat, coords[s.seg + 1].lon)
    const wrongWay = onLine && heading !== null && speed >= TUNE.wrongWaySpeed &&
      Math.abs(angleDiff(course, heading)) > TUNE.wrongWayDegrees
    this.bad = onLine && !wrongWay ? 0 : this.bad + 1
    if (onLine) {
      this.along = s.along
      this.started = true
    }
    this.last = this.describe(this.along, s, this.bad >= TUNE.offRouteFixes)
    return this.last
  }

  private describe(along: number, s: Snap, offRoute: boolean): Progress {
    const r = this.route
    const remaining = Math.max(0, r.distance - along)
    const total = r.cumTime[r.cumTime.length - 1]
    let seg = 0
    while (seg < r.limits.length - 1 && r.cum[seg + 1] <= along) seg++
    const len = r.cum[seg + 1] - r.cum[seg]
    const f = len > 0 ? Math.min(1, (along - r.cum[seg]) / len) : 0
    const doneTime = r.cumTime[seg] + f * (r.cumTime[seg + 1] - r.cumTime[seg])
    // Scaled so the total matches the route duration, which includes turn delays.
    const remainingS = total > 0 ? r.duration * (1 - doneTime / total) : r.duration * (remaining / (r.distance || 1))
    const next = r.steps.find(x => x.at > along && !isTrivial(x)) ?? r.steps[r.steps.length - 1] ?? null
    let road = ''
    for (const x of r.steps) if (x.at <= along && x.type !== 'arrive') road = x.name
    return {
      along, offset: s.offset, remaining, remainingS, next,
      toNext: next ? Math.max(0, next.at - along) : remaining,
      road, limit: r.limits[seg], offRoute,
      arrived: this.started && !offRoute && s.offset <= TUNE.offRouteMetres && remaining <= TUNE.arriveMetres,
    }
  }

  /** Nearest point on the route between two distances along it. */
  private snap(p: { lat: number; lon: number }, from: number, to: number): Snap {
    const { coords, cum } = this.route
    const ky = 111195
    const kx = ky * Math.cos((p.lat * Math.PI) / 180)
    let best: Snap = { seg: 0, along: 0, offset: Infinity }
    for (let i = 0; i < coords.length - 1; i++) {
      if (cum[i + 1] < from) continue
      if (cum[i] > to) break
      const ax = (coords[i].lon - p.lon) * kx
      const ay = (coords[i].lat - p.lat) * ky
      const dx = (coords[i + 1].lon - coords[i].lon) * kx
      const dy = (coords[i + 1].lat - coords[i].lat) * ky
      const l2 = dx * dx + dy * dy
      const t = l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0
      const offset = Math.hypot(ax + t * dx, ay + t * dy)
      if (offset < best.offset) best = { seg: i, along: cum[i] + t * (cum[i + 1] - cum[i]), offset }
    }
    return best
  }
}
