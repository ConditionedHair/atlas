// Turns the app's state into what the phone page shows.

import { formatClock, formatDistance, formatDuration } from '../format'
import type { HudModel } from '../glasses/hud'
import type { TurnModel } from '../glasses/turn'
import type { LatLon } from '../location/geo'
import type { Navigator } from '../nav/navigator'
import type { Place } from '../nav/places'
import type { TripPlanner } from '../nav/planner'
import type { Units } from '../units'
import type { MapPose } from './glide'
import type { Banner, Mode, PhoneView } from './types'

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
}

/** The same text as on the glasses, so both always say the same thing. */
function bannerFor({ turn, road, notice, live }: PhoneState, mode: Mode): Banner | null {
  if (mode !== 'trip' && !notice && live) return null
  const [first = '', second = ''] = road.split('\n')
  if (!notice && turn.arrow.kind !== 'none') return { arrow: turn.arrow, title: turn.distance, detail: first }
  return { arrow: null, title: first, detail: second }
}

export function phoneView(state: PhoneState, now = Date.now()): PhoneView {
  const { hud, units, navigator, planner } = state
  const mode: Mode = navigator.active ? 'trip' : planner.state === 'idle' ? 'browse' : 'plan'
  const { routes, chosen, points } = mode === 'trip' ? navigator : planner
  const progress = navigator.state === 'arrived' ? null : navigator.progress
  return {
    mode,
    ...hud,
    units,
    banner: bannerFor(state, mode),
    profile: navigator.profile,
    places: state.places,
    points,
    routes: routes.map(route => ({
      duration: formatDuration(route.duration),
      distance: formatDistance(route.distance, units),
      via: route.summary,
    })),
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
      routes, chosen, points,
    },
    debug: state.debug,
  }
}
