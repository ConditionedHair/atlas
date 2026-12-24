// The trip state machine: get a route, follow it past its stops, reroute, arrive.

import { haversine, type LatLon } from '../location/geo'
import type { Fix, Motion } from '../location/motion'
import { fetchRoutes, type Destination, type Profile, type Route } from './directions'
import { RouteTracker, type Progress } from './progress'

/** `waiting` = needs a first GPS fix or a retry; `failed` = won't retry by itself. */
export type NavState = 'idle' | 'waiting' | 'routing' | 'navigating' | 'rerouting' | 'arrived' | 'failed'

export const NAV_TIMING = {
  minRerouteGapMs: 5_000,
  /** a reroute from the same place would return the same route */
  minRerouteMove: 30,
  maxBackoffMs: 60_000,
  arrivedShowMs: 20_000,
}

export class Navigator {
  state: NavState = 'idle'
  /** intermediate stops still ahead */
  stops: Destination[] = []
  destination: Destination | null = null
  routes: Route[] = []
  chosen = 0
  /** why the last request failed, for display */
  error = ''
  profile: Profile = 'driving-traffic'
  /** called at each intermediate stop, e.g. ("Cafe", 1, 2) for the first of two */
  onStop: (name: string, number: number, total: number) => void = () => {}
  /** called when edited points can't be routed and the old ones are back */
  onEditRejected: () => void = () => {}
  private stopsDone = 0
  private tracker: RouteTracker | null = null
  /** the points `routes` were requested for */
  private routePoints: Destination[] = []
  /** the points changed and the route doesn't match them yet */
  private stale = false
  private pointsBeforeEdit: Destination[] | null = null
  private fix: Fix | null = null
  private motion: Motion = { speed: 0, heading: null }
  /** bumped whenever a response still on its way must be ignored */
  private trip = 0
  private inFlight = false
  private failures = 0
  private retryAt = 0
  private lastRequest: (LatLon & { t: number }) | null = null
  private arrivedAt = 0

  constructor(
    private readonly token: string | undefined,
    private readonly onChange: () => void = () => {},
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  get progress(): Progress | null {
    return this.tracker?.progress ?? null
  }

  get route(): Route | null {
    return this.tracker?.route ?? null
  }

  /** A trip is set, whatever state it is in. */
  get active(): boolean {
    return this.state !== 'idle'
  }

  /** Everything still ahead: the stops, then the destination. */
  get points(): Destination[] {
    return this.destination ? [...this.stops, this.destination] : []
  }

  private set points(points: Destination[]) {
    this.stops = points.slice(0, -1)
    this.destination = points.at(-1) ?? null
  }

  /** `ready` holds routes already fetched from here for these points. */
  async start(points: Destination[], ready?: { routes: Route[]; chosen: number }, now = Date.now()): Promise<void> {
    this.reset()
    this.points = points
    if (!this.token) return this.fail('No Mapbox token')
    const route = ready?.routes[ready.chosen]
    if (ready && route && this.fix) {
      this.routes = ready.routes
      this.chosen = ready.chosen
      this.routePoints = points
      this.lastRequest = { lat: this.fix.lat, lon: this.fix.lon, t: now }
      this.track(route)
      return this.onChange()
    }
    this.state = 'waiting'
    this.onChange()
    if (this.fix) await this.request(now)
  }

  /** Changes the points of a running trip. The old route is followed until the new one is there. */
  async setPoints(points: Destination[], now = Date.now()): Promise<void> {
    if (!this.active || this.state === 'arrived' || !points.length || !this.token) return
    if (this.tracker) this.pointsBeforeEdit ??= this.points
    this.points = points
    this.requestAgain()
    if (!this.tracker) this.state = 'waiting'
    this.onChange()
    await this.request(now)
  }

  async skipStop(now = Date.now()): Promise<void> {
    if (this.stops.length) await this.setPoints(this.points.slice(1), now)
  }

  stop(): void {
    this.reset()
    this.onChange()
  }

  private reset(): void {
    this.trip++
    this.state = 'idle'
    this.points = []
    this.stopsDone = 0
    this.routes = []
    this.chosen = 0
    this.tracker = null
    this.routePoints = []
    this.stale = false
    this.pointsBeforeEdit = null
    this.inFlight = false
    this.failures = 0
    this.retryAt = 0
    this.lastRequest = null
    this.error = ''
  }

  /** Drops a request on its way and marks the route as outdated. */
  private requestAgain(): void {
    this.trip++
    this.inFlight = false
    this.failures = 0
    this.retryAt = 0
    this.error = ''
    this.stale = true
  }

  /** Switch to one of the alternative routes. */
  choose(index: number): void {
    const route = this.routes[index]
    if (!route) return
    this.chosen = index
    this.track(route, this.tracker?.leg)
    this.onChange()
  }

  async onFix(fix: Fix, motion: Motion, now = Date.now()): Promise<void> {
    this.fix = fix
    this.motion = motion
    if (this.state === 'arrived') {
      if (now - this.arrivedAt > NAV_TIMING.arrivedShowMs) this.stop()
      return
    }
    if (this.state === 'idle' || this.state === 'failed') return
    if (this.tracker) {
      const progress = this.updateTracker(this.tracker, fix, motion)
      if (progress.arrived && !this.stops.length && this.routePoints.at(-1) === this.destination) {
        this.trip++ // a reroute still in flight must not restart the trip
        this.inFlight = false
        this.state = 'arrived'
        this.arrivedAt = now
        return this.onChange()
      }
      if (!progress.offRoute) {
        this.state = 'navigating'
        if (this.stale) await this.request(now)
        return
      }
      this.state = 'rerouting'
      const last = this.lastRequest
      const soon = last && now - last.t < NAV_TIMING.minRerouteGapMs
      const still = last && this.failures === 0 && haversine(last, fix) < NAV_TIMING.minRerouteMove
      if (!this.stale && (soon || still)) return
    }
    await this.request(now)
  }

  private updateTracker(tracker: RouteTracker, fix: Fix, motion: Motion): Progress {
    const legBefore = tracker.leg
    const progress = tracker.update(fix, motion.speed, motion.heading)
    for (const reached of this.routePoints.slice(legBefore, tracker.leg)) this.passStop(reached)
    return progress
  }

  private passStop(reached: Destination): void {
    this.pointsBeforeEdit = this.pointsBeforeEdit?.filter(point => point !== reached) ?? null
    if (!this.stops.includes(reached)) return // removed or moved to the end while the old route is followed
    this.stops = this.stops.filter(stop => stop !== reached)
    this.stopsDone++
    // A route requested before this would lead back to the stop.
    if (this.inFlight) this.requestAgain()
    this.onStop(reached.name, this.stopsDone, this.stopsDone + this.stops.length)
  }

  private async request(now: number): Promise<void> {
    if (this.inFlight || now < this.retryAt || !this.fix || !this.destination || !this.token) return
    const trip = this.trip
    const { fix, points, profile, token } = this
    this.inFlight = true
    this.lastRequest = { lat: fix.lat, lon: fix.lon, t: now }
    if (!this.tracker) this.state = 'routing'
    this.onChange()
    // The heading only means something for a vehicle that is really moving.
    const heading = profile !== 'walking' && this.motion.speed > 3 ? this.motion.heading : null
    const { routes, error } = await fetchRoutes({ from: fix, points, profile, heading, alternatives: true }, token, this.fetchFn)
    if (trip !== this.trip) return
    this.inFlight = false
    if (!error) {
      this.failures = 0
      this.error = ''
      this.routes = routes
      this.chosen = 0
      this.routePoints = points
      this.stale = false
      this.pointsBeforeEdit = null
      this.track(routes[0])
      return this.onChange()
    }
    if (error === 'auth') return this.fail('Mapbox rejected the token')
    if (error === 'no-route') {
      if (!this.tracker) return this.fail('No route found')
      if (this.pointsBeforeEdit?.length) {
        this.points = this.pointsBeforeEdit
        this.pointsBeforeEdit = null
        this.stale = false
        this.onEditRejected()
        return this.onChange()
      }
    }
    // Offline, rate limited or server error: keep any old route and try again.
    this.failures++
    this.retryAt = now + Math.min(NAV_TIMING.maxBackoffMs, 5_000 * 2 ** (this.failures - 1))
    this.error = error === 'offline' ? 'Offline, retrying' : 'Route error, retrying'
    if (!this.tracker) this.state = 'waiting'
    this.onChange()
  }

  private track(route: Route, leg = 0): void {
    this.tracker = new RouteTracker(route, leg)
    this.state = 'navigating'
    if (this.fix) this.updateTracker(this.tracker, this.fix, this.motion)
  }

  private fail(reason: string): void {
    this.state = 'failed'
    this.error = reason
    this.onChange()
  }
}
