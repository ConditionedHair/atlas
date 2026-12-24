// The trip being looked at on the phone, before Go. The glasses don't see it.

import type { LatLon } from '../location/geo'
import { fetchRoutes, type Destination, type Profile, type Route, type RouteError } from './directions'

/** `waiting` = no position to start from yet */
export type PlanState = 'idle' | 'waiting' | 'loading' | 'ready' | 'failed'

const ERROR_TEXT: Record<RouteError, string> = {
  offline: "You're offline.",
  auth: 'Mapbox rejected the token.',
  'no-route': 'No route found.',
  server: "Couldn't get a route. Try again.",
}

export class TripPlanner {
  state: PlanState = 'idle'
  points: Destination[] = []
  routes: Route[] = []
  chosen = 0
  error = ''
  /** bumped by every change, so a slow reply can't replace a newer plan */
  private version = 0

  constructor(
    private readonly token: string | undefined,
    private readonly onChange: () => void = () => {},
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  get route(): Route | null {
    return this.routes[this.chosen] ?? null
  }

  async set(points: Destination[], from: LatLon | null, profile: Profile): Promise<void> {
    const version = ++this.version
    this.points = points
    this.routes = []
    this.chosen = 0
    this.error = ''
    if (!this.token) return this.finish('failed', 'No Mapbox token.')
    if (!from) return this.finish('waiting', 'Waiting for GPS…')
    this.finish('loading')
    const reply = await fetchRoutes({ from, points, profile, alternatives: true }, this.token, this.fetchFn)
    if (version !== this.version) return
    this.routes = reply.routes
    this.finish(reply.error ? 'failed' : 'ready', reply.error ? ERROR_TEXT[reply.error] : '')
  }

  choose(index: number): void {
    if (!this.routes[index]) return
    this.chosen = index
    this.onChange()
  }

  clear(): void {
    this.version++
    this.points = []
    this.routes = []
    this.chosen = 0
    this.finish('idle')
  }

  private finish(state: PlanState, error = ''): void {
    this.state = state
    this.error = error
    this.onChange()
  }
}
