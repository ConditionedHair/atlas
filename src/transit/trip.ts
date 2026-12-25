// A running public transport trip: finds a journey, follows it, keeps its times
// up to date, and offers others. It never switches by itself. Outdoor walks are
// guided by a walking Navigator, like any other walk.

import type { LatLon } from '../location/geo'
import type { Fix, Motion } from '../location/motion'
import type { Destination } from '../nav/directions'
import { Navigator } from '../nav/navigator'
import { TRANSIT_ERROR_TEXT, fetchJourneys, type RelayConfig, type TransitError, type TripRequest } from './client'
import { TransitFollower, type TransitStatus } from './follower'
import { best, earliestArrival, isRide, type Journey } from './journey'
import { mergeTimes, refreshRequest } from './refresh'

/** `waiting` = needs a first GPS fix or a retry; `failed` = won't retry by itself. */
export type TripState = 'idle' | 'waiting' | 'loading' | 'running' | 'arrived' | 'failed'

export const TRANSIT_TIMING = {
  refreshMs: 60_000,
  retryMs: 15_000,
  /** shorter walks get no turns */
  guidedWalkMetres: 100,
  arrivedShowMs: 20_000,
}

/** Worth trying again without the user doing anything. */
const RETRY: TransitError[] = ['offline', 'relay', 'limit']

export class TransitTrip {
  state: TripState = 'idle'
  destination: Destination | null = null
  status: TransitStatus | null = null
  /** other journeys the user asked for */
  options: Journey[] = []
  /** why the last request failed, for display */
  error = ''
  readonly walk: Navigator
  private follower: TransitFollower | null = null
  private fix: Fix | null = null
  private fixAt = 0
  private motion: Motion = { speed: 0, heading: null }
  /** bumped whenever a reply still on its way must be ignored */
  private trip = 0
  private refreshing = false
  private nextRequestAt = 0
  private arrivedAt = 0
  /** the leg the walking Navigator guides */
  private guidedLeg = -1

  constructor(
    private readonly relay: RelayConfig | null,
    token: string | undefined,
    private readonly onChange: () => void = () => {},
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {
    this.walk = new Navigator(token, onChange, fetchFn)
    this.walk.profile = 'walking'
  }

  /** A trip is set, whatever state it is in. */
  get active(): boolean {
    return this.state !== 'idle'
  }

  get journey(): Journey | null {
    return this.follower?.journey ?? null
  }

  get ridePath() {
    return this.follower?.ridePath ?? null
  }

  /** On a vehicle or waiting for one: the road's speed limit means nothing. */
  get riding(): boolean {
    return this.state === 'running' && this.status !== null && this.status.phase !== 'walk'
  }

  /** `ready` is a journey already chosen on the phone. */
  async start(destination: Destination, ready?: Journey, now = Date.now()): Promise<void> {
    this.reset()
    this.destination = destination
    if (ready) return this.follow(ready, now)
    this.state = 'waiting'
    this.onChange()
    if (this.fix) await this.find(now)
  }

  stop(): void {
    this.reset()
    this.onChange()
  }

  private reset(): void {
    this.trip++
    this.state = 'idle'
    this.destination = null
    this.status = null
    this.options = []
    this.error = ''
    this.follower = null
    this.refreshing = false
    this.nextRequestAt = 0
    this.guidedLeg = -1
    if (this.walk.active) this.walk.stop()
  }

  async onFix(fix: Fix, motion: Motion, now = Date.now()): Promise<void> {
    this.fix = fix
    this.fixAt = now
    this.motion = motion
    void this.walk.onFix(fix, motion, now)
    await this.tick(now)
  }

  /** Call this every second: in a tunnel there are no fixes. */
  async tick(now = Date.now()): Promise<void> {
    if (this.state === 'arrived') {
      if (now - this.arrivedAt > TRANSIT_TIMING.arrivedShowMs) this.stop()
      return
    }
    if (this.state === 'waiting' && this.fix && now >= this.nextRequestAt) return this.find(now)
    if (this.state !== 'running' || !this.follower) return
    this.status = this.follower.update({
      fix: this.fix, fixAgeMs: now - this.fixAt, speed: this.motion.speed, heading: this.motion.heading, now,
    })
    // The directions lead to the destination itself, TfNSW only to an address near it.
    if (this.walk.state === 'arrived' && this.guidedLeg === this.follower.journey.legs.length - 1) {
      this.follower.next(now)
      this.status = this.follower.status
    }
    this.afterMove(now)
    if (this.state === 'running' && now >= this.nextRequestAt) await this.refresh(now)
  }

  next(now = Date.now()): void {
    this.step(follower => follower.next(now), now)
  }

  previous(now = Date.now()): void {
    this.step(follower => follower.previous(now), now)
  }

  private step(move: (follower: TransitFollower) => void, now: number): void {
    if (this.state !== 'running' || !this.follower) return
    move(this.follower)
    this.status = { ...this.follower.status, warning: '' }
    this.afterMove(now)
    this.onChange()
  }

  /** Looks for other journeys from here. The running one goes on until the user picks. */
  async newOptions(now = Date.now()): Promise<void> {
    const from = this.optionsFrom(now)
    if (this.state !== 'running' || !from || !this.destination) return
    const trip = this.trip
    const reply = await fetchJourneys({ ...from, to: this.destination }, this.relay, this.fetchFn, now)
    if (trip !== this.trip) return
    this.options = reply.journeys
    this.error = reply.error ? TRANSIT_ERROR_TEXT[reply.error] : ''
    this.onChange()
  }

  /** Switches to one of `options`. */
  choose(index: number, now = Date.now()): void {
    const journey = this.options[index]
    if (!journey) return
    this.trip++
    this.follow(journey, now)
  }

  /** On a vehicle, we can only get off at the next stop. */
  private optionsFrom(now: number): Omit<TripRequest, 'to'> | null {
    const { status, journey, fix } = this
    const leg = status && journey?.legs[status.legIndex]
    if (status?.phase === 'ride' && leg && isRide(leg) && !status.warning.startsWith('missed')) {
      const stop = leg.stops.at(-status.stopsLeft)
      const time = stop && (stop.arrive ?? stop.depart)
      if (stop?.stationId && time) return { from: { stop: stop.stationId }, at: Math.max(now, best(time)) }
    }
    return fix ? { from: fix as LatLon } : null
  }

  // ── requests ───────────────────────────────────────────────────────

  private async find(now: number): Promise<void> {
    if (!this.fix || !this.destination) return
    const trip = this.trip
    this.state = 'loading'
    this.onChange()
    const { journeys, error } = await fetchJourneys({ from: this.fix, to: this.destination }, this.relay, this.fetchFn, now)
    if (trip !== this.trip) return
    if (!error) return this.follow(journeys[earliestArrival(journeys)], now)
    this.error = TRANSIT_ERROR_TEXT[error]
    this.state = RETRY.includes(error) ? 'waiting' : 'failed'
    this.nextRequestAt = now + TRANSIT_TIMING.retryMs
    this.onChange()
  }

  private async refresh(now: number): Promise<void> {
    const { follower, destination, status } = this
    if (this.refreshing || !follower || !destination || !status) return
    this.nextRequestAt = now + TRANSIT_TIMING.refreshMs
    const trip = this.trip
    this.refreshing = true
    let request = refreshRequest(follower.journey, status.legIndex, destination)
    // The reply may continue with another ride than ours; then ask for that one too.
    for (let attempts = 0; request && attempts < 2; attempts++) {
      const { journeys, error } = await fetchJourneys(request, this.relay, this.fetchFn, now)
      if (trip !== this.trip) return
      if (error && error !== 'no-journey') {
        this.error = TRANSIT_ERROR_TEXT[error]
        break
      }
      this.error = ''
      follower.journey = mergeTimes(follower.journey, journeys)
      const missing = follower.journey.legs.findIndex((leg, index) => index >= status.legIndex && isRide(leg) && leg.updatedAt < now)
      request = missing < 0 ? null : refreshRequest(follower.journey, missing, destination)
    }
    this.refreshing = false
    this.onChange()
  }

  // ── following ──────────────────────────────────────────────────────

  private follow(journey: Journey, now: number): void {
    this.follower = new TransitFollower(journey, now)
    this.status = this.follower.status
    this.state = 'running'
    this.options = []
    this.error = ''
    this.refreshing = false
    this.guidedLeg = -1
    this.nextRequestAt = now + TRANSIT_TIMING.refreshMs
    this.afterMove(now)
    this.onChange()
  }

  private afterMove(now: number): void {
    const { status, journey, destination } = this
    if (!status || !journey || !destination) return
    if (status.phase === 'arrived') {
      this.trip++
      this.state = 'arrived'
      this.arrivedAt = now
      if (this.walk.active) this.walk.stop()
      return
    }
    const leg = journey.legs[status.legIndex]
    const guided = status.phase === 'walk' && !isRide(leg) && !leg.inStation && leg.metres > TRANSIT_TIMING.guidedWalkMetres
    const wanted = guided ? status.legIndex : -1
    if (wanted === this.guidedLeg) return
    this.guidedLeg = wanted
    if (!guided || isRide(leg)) {
      if (this.walk.active) this.walk.stop()
      return
    }
    const last = status.legIndex === journey.legs.length - 1
    void this.walk.start([last ? destination : { lat: leg.to.lat, lon: leg.to.lon, name: leg.to.name }], undefined, now)
  }
}
