// Turns the app's state into what the phone page shows.

import { formatClock, formatDistance, formatDuration } from '../format'
import type { HudModel } from '../glasses/hud'
import type { TurnModel } from '../glasses/turn'
import type { LatLon } from '../location/geo'
import type { Navigator } from '../nav/navigator'
import type { Place } from '../nav/places'
import type { TripPlanner } from '../nav/planner'
import type { Journey } from '../transit/journey'
import type { TravelMode } from '../transit/mode'
import type { TransitPlanner } from '../transit/planner'
import { journeyLeft, journeyOption, journeyParts } from '../transit/text'
import type { TransitTrip } from '../transit/trip'
import type { Units } from '../units'
import type { MapPose } from './glide'
import type { Banner, Mode, PhoneView, TransitView } from './types'

export interface PhoneState {
  hud: HudModel
  turn: TurnModel
  /** the glasses' road box */
  road: string
  /** `road` is a short-lived message */
  notice: boolean
  debug: string
  units: Units
  places: Place[]
  position: LatLon | null
  live: boolean
  pose: () => MapPose | null
  navigator: Navigator
  planner: TripPlanner
  token: string | undefined
  travelMode: TravelMode
  transit: TransitTrip
  transitPlanner: TransitPlanner
}

/** The same text as on the glasses, so both always say the same thing. */
function bannerFor({ turn, road, notice, live, transit }: PhoneState, mode: Mode): Banner | null {
  if (mode !== 'trip' && !notice && live) return null
  const [first = '', second = ''] = road.trim().split('\n')
  if (!notice && turn.headline) return { arrow: null, title: turn.headline, detail: [first, second].filter(Boolean).join(' · ') }
  if (!notice && turn.arrow.kind !== 'none') {
    const detail = transit.active ? [turn.street, first].filter(Boolean).join(' · ') : first
    return { arrow: turn.arrow, title: turn.distance, detail }
  }
  return { arrow: null, title: first, detail: second }
}

export function phoneView(state: PhoneState, now = Date.now()): PhoneView {
  if (state.transit.active || state.transitPlanner.state !== 'idle') return transitPhoneView(state, now)
  const { hud, units, navigator, planner } = state
  const mode: Mode = navigator.active ? 'trip' : planner.state === 'idle' ? 'browse' : 'plan'
  const { routes, chosen, points } = mode === 'trip' ? navigator : planner
  const progress = navigator.state === 'arrived' ? null : navigator.progress
  return {
    mode,
    ...hud,
    units,
    banner: bannerFor(state, mode),
    profile: state.travelMode,
    places: state.places,
    points,
    routes: routes.map(route => ({
      duration: formatDuration(route.duration),
      distance: formatDistance(route.distance, units),
      via: route.summary,
    })),
    transit: null,
    chosen,
    plan: { state: planner.state, error: planner.error },
    trip: {
      arrived: navigator.state === 'arrived',
      eta: progress ? formatClock(new Date(now + progress.remainingSeconds * 1000)) : '--',
      duration: progress ? formatDuration(progress.remainingSeconds) : '--',
      distance: progress ? formatDistance(progress.remaining, units) : '--',
      error: navigator.state === 'navigating' ? navigator.error : '',
    },
    map: {
      token: state.token, mode, position: state.position, live: state.live, pose: state.pose,
      routes, journeys: [], chosen, points,
    },
    debug: state.debug,
  }
}

function transitView(journeys: Journey[], parts: Journey | null, trip: TransitTrip, now: number): TransitView {
  const { status, state } = trip
  return {
    options: journeys.map(journey => journeyOption(journey, now)),
    parts: parts ? journeyParts(parts, now, status?.legIndex) : [],
    ridesLeft: parts && status ? journeyLeft(parts, status, now).rides : 0,
    running: state === 'running',
  }
}

/** A plan or a trip by public transport. */
function transitPhoneView(state: PhoneState, now: number): PhoneView {
  const { transit: trip, transitPlanner: planner } = state
  const mode: Mode = trip.active ? 'trip' : 'plan'
  const journey = mode === 'trip' ? trip.journey : (planner.journeys[planner.chosen] ?? null)
  const journeys = mode === 'trip' ? trip.options : planner.journeys
  const left = trip.journey && trip.status && trip.state === 'running' ? journeyLeft(trip.journey, trip.status, now) : null
  const points = mode === 'trip' ? (trip.destination ? [trip.destination] : []) : planner.points
  return {
    mode,
    ...state.hud,
    units: state.units,
    banner: bannerFor(state, mode),
    profile: 'transit',
    places: state.places,
    points,
    routes: [],
    transit: transitView(journeys, journey, trip, now),
    chosen: mode === 'trip' ? -1 : planner.chosen,
    plan: { state: planner.state, error: planner.error },
    trip: {
      arrived: trip.state === 'arrived',
      eta: left && trip.journey ? formatClock(new Date(trip.journey.arrive)) : '--',
      duration: left ? formatDuration(left.seconds) : '--',
      distance: '',
      error: trip.state === 'running' ? trip.error : '',
    },
    map: {
      token: state.token, mode, position: state.position, live: state.live, pose: state.pose,
      routes: [], journeys: mode === 'trip' ? (journey ? [journey] : []) : planner.journeys,
      chosen: mode === 'trip' ? 0 : planner.chosen, points,
    },
    debug: state.debug,
  }
}
