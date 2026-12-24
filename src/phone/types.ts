// What the phone page shows and what it can ask the app to do.

import type { Destination, Profile } from '../nav/directions'
import type { Place, SearchResult } from '../nav/places'

export interface PhoneView {
  speed: string
  unit: string
  limit: string
  over: boolean
  trip: string
  road: string
  debug: string
  /** a trip is running */
  active: boolean
  profile: Profile
  places: Place[]
}

export interface PhoneActions {
  toggleUnits(): void
  setProfile(profile: Profile): void
  search(query: string): Promise<SearchResult[]>
  go(destination: Destination): void
  goPlace(place: Place): Promise<void>
  endTrip(): void
  /** empty `where` = current location; resolves to a message for the user */
  addPlace(name: string, where: string): Promise<string>
  removePlace(place: Place): void
}

export const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error))
