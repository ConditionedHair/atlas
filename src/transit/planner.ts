// The transit trip being looked at on the phone, before Go.

import type { LatLon } from '../location/geo'
import type { Destination } from '../nav/directions'
import type { PlanState } from '../nav/planner'
import { TRANSIT_ERROR_TEXT, fetchJourneys, type RelayConfig } from './client'
import { earliestArrival, type Journey } from './journey'

export class TransitPlanner {
  state: PlanState = 'idle'
  points: Destination[] = []
  journeys: Journey[] = []
  chosen = 0
  error = ''
  /** bumped by every change, so a slow reply can't replace a newer plan */
  private version = 0

  constructor(
    private readonly relay: RelayConfig | null,
    private readonly onChange: () => void = () => {},
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  async set(points: Destination[], from: LatLon | null): Promise<void> {
    const version = ++this.version
    this.points = points
    this.journeys = []
    this.chosen = 0
    const to = points.at(-1)
    if (!to) return this.finish('idle')
    if (!from) return this.finish('waiting', 'Waiting for GPS…')
    this.finish('loading')
    const reply = await fetchJourneys({ from, to }, this.relay, this.fetchFn)
    if (version !== this.version) return
    this.journeys = reply.journeys
    this.chosen = earliestArrival(reply.journeys)
    this.finish(reply.error ? 'failed' : 'ready', reply.error ? TRANSIT_ERROR_TEXT[reply.error] : '')
  }

  choose(index: number): void {
    if (!this.journeys[index]) return
    this.chosen = index
    this.onChange()
  }

  clear(): void {
    this.version++
    this.points = []
    this.journeys = []
    this.chosen = 0
    this.finish('idle')
  }

  private finish(state: PlanState, error = ''): void {
    this.state = state
    this.error = error
    this.onChange()
  }
}
