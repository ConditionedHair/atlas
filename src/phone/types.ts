// What the phone page shows and what it can ask the app to do.

import type { Arrow } from '../glasses/turn'
import type { LatLon } from '../location/geo'
import type { Destination, Profile, Route } from '../nav/directions'
import type { Place, PlaceRole, SearchResult } from '../nav/places'
import type { MapPose } from './glide'
import type { PlanState } from '../nav/planner'
import type { Units } from '../units'

/** `browse` = nothing chosen, `plan` = looking at a route, `trip` = the glasses are guiding */
export type Mode = 'browse' | 'plan' | 'trip'

export interface Banner {
  arrow: Arrow | null
  title: string
  detail: string
}

export interface RouteOption {
  duration: string
  distance: string
  via: string
}

export interface MapModel {
  token: string | undefined
  mode: Mode
  position: LatLon | null
  /** false while the position is only the last known one */
  live: boolean
  /** where we are at this very moment, or null without a fix; asked on every screen frame */
  pose: () => MapPose | null
  routes: Route[]
  chosen: number
  points: Destination[]
}

export interface PhoneView {
  mode: Mode
  speed: string
  unit: string
  limit: string
  over: boolean
  units: Units
  banner: Banner | null
  profile: Profile
  places: Place[]
  /** stops, then the destination, of the plan or the trip */
  points: Destination[]
  routes: RouteOption[]
  chosen: number
  plan: { state: PlanState; error: string }
  trip: { arrived: boolean; eta: string; duration: string; distance: string; error: string }
  map: MapModel
  debug: string
}

export interface PhoneActions {
  toggleUnits(): void
  setProfile(profile: Profile): void
  search(query: string): Promise<SearchResult[]>
  /** finds where a saved place is now */
  resolve(place: Place): Promise<Destination>
  plan(destination: Destination): void
  retryPlan(): void
  cancelPlan(): void
  chooseRoute(index: number): void
  startTrip(): void
  /** returns what brings the trip back */
  endTrip(): () => void
  /** these three change the plan or the running trip; addStop throws when it is full */
  addStop(stop: Destination): void
  movePoint(point: Destination, by: number): void
  removePoint(point: Destination): void
  /** Empty `where` = current location. Both resolve to the address that was found, or '' for a location. */
  addPlace(name: string, where: string): Promise<string>
  setRolePlace(role: PlaceRole, where: string): Promise<string>
  /** returns what puts it back */
  removePlace(place: Place): () => void
}

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
