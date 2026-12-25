import type { Profile } from '../nav/directions'

/** How to travel: by one of Mapbox's profiles, or by public transport. */
export type TravelMode = Profile | 'transit'
