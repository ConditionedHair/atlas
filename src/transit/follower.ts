// Works out where we are in a journey: walking to a stop, waiting, riding, or
// getting off. With GPS it goes by position; in a tunnel by the times.

import { haversine, type LatLon } from '../location/geo'
import type { Fix } from '../location/motion'
import { TRACKING, RouteTracker } from '../nav/progress'
import type { Route } from '../nav/directions'
import { UNKNOWN_LIMIT } from '../limit/maxspeed'
import { arrival, best, departure, isRide, type Journey, type RideLeg } from './journey'
import { changeAtRisk } from './refresh'

/** Starting values, to be tuned on real trips. */
export const FOLLOWING = {
  /** this close to a stop, we are waiting at it */
  atStopMetres: 60,
  /** without GPS this long … */
  lostMs: 30_000,
  /** … after being this close, we went into the station */
  nearStationMetres: 150,
  /** this far along the ride and this fast, we are on board */
  boardedMetres: 150,
  vehicleSpeed: 5,
  /** still at the stop this long after departure */
  missedMs: 2 * 60_000,
  stillAtStopMetres: 100,
  /** slower than this where the ride ends, we got off; long trains stop further from the middle */
  slowSpeed: 2.5,
  gotOffMetres: { bus: 60, coach: 60, 'light-rail': 80, ferry: 80, train: 120, metro: 120 },
  /** a stop counts as passed from this far before it */
  stopMetres: 50,
  /** this far from where we should have got off, still moving */
  overshotMetres: 300,
  /** with fixes further apart than this, the smoothed speed is out of date */
  sparseMs: 5_000,
  /** fixes in a row, so a single stray one changes nothing */
  fixes: 2,
  /** after stepping by hand, leave it alone for a while */
  manualMs: 60_000,
}

/** `alight` = no GPS, but by the times we are there */
export type Phase = 'walk' | 'wait' | 'ride' | 'alight' | 'arrived'
export type Warning = '' | 'missed-departure' | 'missed-stop' | 'change-at-risk'

export interface TransitStatus {
  phase: Phase
  legIndex: number
  /** including the one to get off at; only while riding */
  stopsLeft: number
  warning: Warning
}

export interface FollowInput {
  /** the last fix */
  fix: Fix | null
  fixAgeMs: number
  /** m/s */
  speed: number
  heading: number | null
  now: number
}

/** Lets the map and the tracker treat the path of a ride like a route. */
export function lineRoute(coords: LatLon[]): Route {
  const cumDistance = [0]
  for (let i = 1; i < coords.length; i++) cumDistance.push(cumDistance[i - 1] + haversine(coords[i - 1], coords[i]))
  return {
    coords, cumDistance,
    cumTime: coords.map(() => 0), limits: coords.slice(1).map(() => UNKNOWN_LIMIT),
    steps: [], stops: [], distance: cumDistance.at(-1) ?? 0, duration: 0, summary: '',
  }
}

/** A ride's path with its stops on it. */
class RidePath {
  readonly route: Route
  readonly tracker: RouteTracker
  /** metres along the path of each stop */
  readonly stopsAt: number[] = []

  constructor(ride: RideLeg) {
    this.route = lineRoute(ride.coords.length > 1 ? ride.coords : ride.stops)
    this.tracker = new RouteTracker(this.route)
    let from = 0
    for (const stop of ride.stops) {
      let nearest = from
      // In order, because a loop passes the same place twice.
      for (let i = from; i < this.route.coords.length; i++) {
        const distance = haversine(stop, this.route.coords[i])
        if (distance < haversine(stop, this.route.coords[nearest])) nearest = i
        else if (haversine(stop, this.route.coords[nearest]) < FOLLOWING.atStopMetres && distance > 500) break
      }
      this.stopsAt.push(this.route.cumDistance[nearest])
      from = nearest
    }
  }
}

export class TransitFollower {
  private legIndex = 0
  private phase: Phase = 'walk'
  private stopsLeft = 0
  private warning: Warning = ''
  private path: RidePath | null = null
  private lastGood: { at: number; position: LatLon } | null = null
  private lastFix: Fix | null = null
  /** when the current phase began or GPS was last good, whichever is later */
  private lostFrom: number
  private boardingFixes = 0
  private endingFixes = 0
  private overshotFixes = 0
  private manualUntil = -Infinity

  constructor(public journey: Journey, now: number) {
    this.lostFrom = now
    this.enterLeg(0)
  }

  get status(): TransitStatus {
    const { phase, legIndex, stopsLeft, warning } = this
    return { phase, legIndex, stopsLeft, warning }
  }

  /** The path of the ride we wait for or are on, for the map. */
  get ridePath(): { route: Route; along: number; offset: number } | null {
    if (!this.path) return null
    const { progress } = this.path.tracker
    return { route: this.path.route, along: progress?.along ?? 0, offset: progress?.offset ?? Infinity }
  }

  update(input: FollowInput): TransitStatus {
    const { fix, fixAgeMs, now } = input
    const good = fix !== null && fixAgeMs < 10_000 && (fix.accuracy ?? 0) <= TRACKING.maxAccuracy
    if (good) {
      this.lastGood = { at: now, position: fix }
      this.lostFrom = now
    }
    // The clock asks every second; each fix may count only once.
    const isNew = good && fix.t !== this.lastFix?.t
    const speed = isNew ? this.speedAt(fix, input.speed) : input.speed
    if (isNew) this.lastFix = fix
    const lost = now - this.lostFrom >= FOLLOWING.lostMs
    if (now >= this.manualUntil && this.phase !== 'arrived') {
      if (isNew) this.followPosition(fix, { ...input, speed })
      else if (lost) this.followTimes(now)
    }
    if (this.phase === 'ride' && lost) this.countStopsByTime(now)
    this.warning = this.findWarning(good ? fix : null, now)
    return this.status
  }

  next(now: number): void {
    this.manualUntil = now + FOLLOWING.manualMs
    if (this.phase === 'wait') this.board()
    else if (this.phase !== 'arrived') this.enterLeg(this.legIndex + 1)
  }

  previous(now: number): void {
    const { legs } = this.journey
    this.manualUntil = now + FOLLOWING.manualMs
    if (this.phase === 'ride' || this.phase === 'alight') return this.enterLeg(this.legIndex)
    let index = this.phase === 'arrived' ? legs.length - 1 : this.legIndex - 1
    // Changes within a station aren't a step of their own.
    while (index > 0 && this.isSkipped(index)) index--
    if (index < 0) return
    this.enterLeg(index)
    if (isRide(legs[index])) this.board()
  }

  // ── moving through the journey ─────────────────────────────────────

  private isSkipped(index: number): boolean {
    const leg = this.journey.legs[index]
    return !isRide(leg) && leg.inStation && index < this.journey.legs.length - 1
  }

  /** A change within a station shows the next ride straight away. */
  private enterLeg(index: number): void {
    const { legs } = this.journey
    while (index < legs.length && this.isSkipped(index)) index++
    this.boardingFixes = this.endingFixes = this.overshotFixes = 0
    this.stopsLeft = 0
    if (index >= legs.length) {
      this.legIndex = legs.length - 1
      this.phase = 'arrived'
      this.path = null
      return
    }
    const leg = legs[index]
    this.legIndex = index
    this.phase = isRide(leg) ? 'wait' : 'walk'
    const ride = legs.slice(index).find(isRide)
    this.path = ride && index >= legs.indexOf(ride) - 1 ? new RidePath(ride) : null
  }

  private board(): void {
    const leg = this.journey.legs[this.legIndex]
    if (!isRide(leg)) return
    this.phase = 'ride'
    this.endingFixes = this.overshotFixes = 0
    this.stopsLeft = leg.stops.length - 1
  }

  private get ride(): RideLeg | null {
    return this.journey.legs.slice(this.legIndex).find(isRide) ?? null
  }

  /** A locked phone may get few fixes; then go by the distance since the last one. */
  private speedAt(fix: Fix, smoothed: number): number {
    const elapsed = this.lastFix ? fix.t - this.lastFix.t : 0
    if (!this.lastFix || elapsed <= FOLLOWING.sparseMs) return smoothed
    if (fix.speed !== undefined && fix.speed >= 0) return fix.speed
    return haversine(this.lastFix, fix) / (elapsed / 1000)
  }

  // ── with GPS ───────────────────────────────────────────────────────

  private followPosition(fix: Fix, input: FollowInput): void {
    const leg = this.journey.legs[this.legIndex]
    if (this.phase === 'walk' && !isRide(leg)) {
      if (this.legIndex === this.journey.legs.length - 1) {
        this.endingFixes = haversine(fix, leg.to) <= TRACKING.arriveMetres ? this.endingFixes + 1 : 0
        if (this.endingFixes >= FOLLOWING.fixes) this.enterLeg(this.legIndex + 1)
        return
      }
      // Already on the vehicle, although we were never seen at the stop.
      const leaving = this.ride !== null && input.now >= departure(this.ride) - 60_000
      if (leaving && this.checkBoarding(fix, input)) {
        this.legIndex++
        return this.board()
      }
      if (haversine(fix, leg.to) <= FOLLOWING.atStopMetres) this.enterLeg(this.legIndex + 1)
      return
    }
    if (this.phase === 'wait') {
      if (this.checkBoarding(fix, input)) this.board()
      return
    }
    if (isRide(leg)) this.followRide(leg, fix, input)
  }

  private checkBoarding(fix: Fix, { speed, heading }: FollowInput): boolean {
    if (!this.path) return false
    const { along, offset } = this.path.tracker.update(fix, speed, heading)
    const moving = offset <= FOLLOWING.stillAtStopMetres && speed >= FOLLOWING.vehicleSpeed &&
      along >= this.path.stopsAt[0] + FOLLOWING.boardedMetres
    this.boardingFixes = moving ? this.boardingFixes + 1 : 0
    return this.boardingFixes >= FOLLOWING.fixes
  }

  private followRide(ride: RideLeg, fix: Fix, { speed, heading }: FollowInput): void {
    if (!this.path) return
    const { along, offset } = this.path.tracker.update(fix, speed, heading)
    const { stopsAt } = this.path
    if (offset <= FOLLOWING.stillAtStopMetres) {
      const ahead = stopsAt.slice(1).filter(stop => along < stop - FOLLOWING.stopMetres).length
      this.stopsLeft = Math.max(1, ahead)
      this.phase = 'ride'
    }
    const toEnd = haversine(fix, ride.stops.at(-1)!)
    const nearEnd = along >= stopsAt.at(-1)! - FOLLOWING.gotOffMetres[ride.mode]
    this.endingFixes = toEnd <= FOLLOWING.gotOffMetres[ride.mode] && speed < FOLLOWING.slowSpeed && nearEnd ? this.endingFixes + 1 : 0
    const overshot = toEnd > FOLLOWING.overshotMetres && speed >= FOLLOWING.vehicleSpeed && nearEnd
    this.overshotFixes = overshot ? this.overshotFixes + 1 : 0
    if (this.endingFixes >= FOLLOWING.fixes) this.enterLeg(this.legIndex + 1)
  }

  // ── without GPS ────────────────────────────────────────────────────

  private followTimes(now: number): void {
    const leg = this.journey.legs[this.legIndex]
    if (this.phase === 'walk' && !isRide(leg)) {
      const near = this.lastGood && haversine(this.lastGood.position, leg.to) <= FOLLOWING.nearStationMetres
      if (near && this.legIndex < this.journey.legs.length - 1) this.enterLeg(this.legIndex + 1)
      return
    }
    if (!isRide(leg)) return
    if (this.phase === 'wait' && !leg.cancelled && now >= departure(leg)) return this.board()
    if (this.phase === 'ride' && now >= arrival(leg)) {
      this.phase = 'alight'
      return
    }
    // Still underground when the next one leaves: we must be on it.
    const following = this.journey.legs[this.legIndex + 2]
    if (this.phase === 'alight' && this.isSkipped(this.legIndex + 1) && following && isRide(following) &&
      !following.cancelled && now >= departure(following)) {
      this.enterLeg(this.legIndex + 1)
      this.board()
    }
  }

  private countStopsByTime(now: number): void {
    const leg = this.journey.legs[this.legIndex]
    if (!isRide(leg)) return
    const ahead = leg.stops.slice(1).filter(stop => best((stop.arrive ?? stop.depart)!) > now).length
    this.stopsLeft = Math.max(1, Math.min(this.stopsLeft, ahead))
  }

  // ── trouble ────────────────────────────────────────────────────────

  private findWarning(fix: Fix | null, now: number): Warning {
    if (this.phase === 'arrived') return ''
    if (this.overshotFixes >= FOLLOWING.fixes) return 'missed-stop'
    const leg = this.journey.legs[this.legIndex]
    if (this.phase === 'wait' && isRide(leg) && fix && !leg.cancelled &&
      now >= departure(leg) + FOLLOWING.missedMs && haversine(fix, leg.stops[0]) <= FOLLOWING.stillAtStopMetres) return 'missed-departure'
    const aboard = this.phase === 'ride' || this.phase === 'alight'
    return changeAtRisk(this.journey, this.legIndex, aboard) ? 'change-at-risk' : ''
  }
}
