// The trip state machine: get a route, follow it, reroute, arrive.

import { haversine, type Fix, type Motion } from '../location'
import { buildDirectionsUrl, parseDirections, type LatLon, type Profile, type Route } from './directions'
import { RouteTracker, type Progress } from './progress'

export interface Destination extends LatLon { name: string }

/** `waiting` = needs a first GPS fix or a retry; `failed` = won't retry by itself. */
export type NavState = 'idle' | 'waiting' | 'routing' | 'navigating' | 'rerouting' | 'arrived' | 'failed'

export const NAV = {
  minRerouteGapMs: 5_000,
  /** a reroute from the same place would return the same route */
  minRerouteMove: 30,
  maxBackoffMs: 60_000,
  arrivedShowMs: 20_000,
}

export class Navigator {
  state: NavState = 'idle'
  dest: Destination | null = null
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
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
  ) {}

  get progress(): Progress | null { return this.tracker?.progress ?? null }
  get route(): Route | null { return this.tracker?.route ?? null }
  get active(): boolean { return this.state !== 'idle' }

  async start(dest: Destination, now = Date.now()): Promise<void> {
    this.reset()
    this.dest = dest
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
    this.dest = null
    this.routes = []
    this.chosen = 0
    this.tracker = null
    this.inFlight = false
    this.failures = 0
    this.retryAt = 0
    this.lastRequest = null
    this.error = ''
  }

  choose(i: number): void {
    if (!this.routes[i]) return
    this.chosen = i
    this.track(this.routes[i])
    this.onChange()
  }

  async onFix(fix: Fix, motion: Motion, now = Date.now()): Promise<void> {
    this.fix = fix
    this.motion = motion
    if (this.state === 'arrived') {
      if (now - this.arrivedAt > NAV.arrivedShowMs) this.stop()
      return
    }
    if (this.state === 'idle' || this.state === 'failed') return
    if (this.tracker) {
      const p = this.tracker.update(fix, motion.speed, motion.heading)
      if (p.arrived) {
        this.trip++ // a reroute still in flight must not restart the trip
        this.inFlight = false
        this.state = 'arrived'
        this.arrivedAt = now
        return this.onChange()
      }
      if (!p.offRoute) {
        this.state = 'navigating'
        return
      }
      this.state = 'rerouting'
      const l = this.lastRequest
      const soon = l && now - l.t < NAV.minRerouteGapMs
      const still = l && this.failures === 0 && haversine(l.lat, l.lon, fix.lat, fix.lon) < NAV.minRerouteMove
      if (soon || still) return
    }
    await this.request(now)
  }

  private async request(now: number): Promise<void> {
    if (this.inFlight || now < this.retryAt || !this.fix || !this.dest) return
    const trip = this.trip
    const { fix, dest } = this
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
        buildDirectionsUrl({ from: fix, to: dest, profile: this.profile, heading, alternatives: true }, this.token!),
      )
      status = res.status
      const json = await res.json().catch(() => null)
      code = json?.code ?? ''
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
    this.retryAt = now + Math.min(NAV.maxBackoffMs, 5_000 * 2 ** (this.failures - 1))
    this.error = code === 'offline' ? 'Offline, retrying' : 'Route error, retrying'
    if (!this.tracker) this.state = 'waiting'
    this.onChange()
  }

  private track(route: Route): void {
    this.tracker = new RouteTracker(route)
    if (this.fix) this.tracker.update(this.fix, this.motion.speed, this.motion.heading)
    this.state = 'navigating'
  }

  private fail(why: string): void {
    this.state = 'failed'
    this.error = why
    this.onChange()
  }
}
