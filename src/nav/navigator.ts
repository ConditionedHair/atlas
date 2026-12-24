// The trip state machine: get a route, follow it, reroute, arrive.

import { asObject, asString } from '../json'
import { haversine, type LatLon } from '../location/geo'
import type { Fix, Motion } from '../location/motion'
import { buildDirectionsUrl, parseDirections, type Destination, type Profile, type Route } from './directions'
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
  destination: Destination | null = null
  routes: Route[] = []
  chosen = 0
  /** why the last request failed, for display */
  error = ''
  profile: Profile = 'driving-traffic'
  private tracker: RouteTracker | null = null
  private fix: Fix | null = null
  private motion: Motion = { speed: 0, heading: null }
  /** bumped on start/stop so late responses for an old trip are ignored */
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

  async start(destination: Destination, now = Date.now()): Promise<void> {
    this.reset()
    this.destination = destination
    if (!this.token) return this.fail('No Mapbox token')
    this.state = 'waiting'
    this.onChange()
    if (this.fix) await this.request(now)
  }

  stop(): void {
    this.reset()
    this.onChange()
  }

  private reset(): void {
    this.trip++
    this.state = 'idle'
    this.destination = null
    this.routes = []
    this.chosen = 0
    this.tracker = null
    this.inFlight = false
    this.failures = 0
    this.retryAt = 0
    this.lastRequest = null
    this.error = ''
  }

  /** Switch to one of the alternative routes. */
  choose(index: number): void {
    const route = this.routes[index]
    if (!route) return
    this.chosen = index
    this.track(route)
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
      const progress = this.tracker.update(fix, motion.speed, motion.heading)
      if (progress.arrived) {
        this.trip++ // a reroute still in flight must not restart the trip
        this.inFlight = false
        this.state = 'arrived'
        this.arrivedAt = now
        return this.onChange()
      }
      if (!progress.offRoute) {
        this.state = 'navigating'
        return
      }
      this.state = 'rerouting'
      const last = this.lastRequest
      const soon = last && now - last.t < NAV_TIMING.minRerouteGapMs
      const still = last && this.failures === 0 && haversine(last, fix) < NAV_TIMING.minRerouteMove
      if (soon || still) return
    }
    await this.request(now)
  }

  private async request(now: number): Promise<void> {
    if (this.inFlight || now < this.retryAt || !this.fix || !this.destination || !this.token) return
    const trip = this.trip
    const { fix, destination, token } = this
    this.inFlight = true
    this.lastRequest = { lat: fix.lat, lon: fix.lon, t: now }
    if (!this.tracker) this.state = 'routing'
    this.onChange()
    // The heading only means something for a vehicle that is really moving.
    const heading = this.profile !== 'walking' && this.motion.speed > 3 ? this.motion.heading : null
    let routes: Route[] = []
    let code = ''
    let status = 0
    try {
      const res = await this.fetchFn(
        buildDirectionsUrl({ from: fix, to: destination, profile: this.profile, heading, alternatives: true }, token),
      )
      status = res.status
      const json: unknown = await res.json().catch(() => null)
      code = asString(asObject(json).code)
      routes = parseDirections(json)
    } catch {
      code = 'offline'
    }
    if (trip !== this.trip) return
    this.inFlight = false
    if (routes.length) {
      this.failures = 0
      this.error = ''
      this.routes = routes
      this.chosen = 0
      this.track(routes[0])
      return this.onChange()
    }
    if (status === 401 || status === 403) return this.fail('Mapbox rejected the token')
    if ((code === 'NoRoute' || code === 'NoSegment' || status === 422) && !this.tracker) return this.fail('No route found')
    // Offline, rate limited or server error: keep any old route and try again.
    this.failures++
    this.retryAt = now + Math.min(NAV_TIMING.maxBackoffMs, 5_000 * 2 ** (this.failures - 1))
    this.error = code === 'offline' ? 'Offline, retrying' : 'Route error, retrying'
    if (!this.tracker) this.state = 'waiting'
    this.onChange()
  }

  private track(route: Route): void {
    this.tracker = new RouteTracker(route)
    if (this.fix) this.tracker.update(this.fix, this.motion.speed, this.motion.heading)
    this.state = 'navigating'
  }

  private fail(reason: string): void {
    this.state = 'failed'
    this.error = reason
    this.onChange()
  }
}
