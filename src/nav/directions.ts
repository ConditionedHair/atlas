// Mapbox Directions v5: request URL and parsing into a flat, trackable route.
// Annotations need overview=full; maxspeed exists only on driving profiles.

import { asArray, asObject, asString, isFiniteNumber } from '../json'
import { parseMaxspeed, type SpeedLimit } from '../limit/maxspeed'
import { haversine, type LatLon } from '../location/geo'

export type Profile = 'driving-traffic' | 'cycling' | 'walking'

export interface Destination extends LatLon {
  name: string
}

export interface Step {
  type: string
  modifier?: string
  /** roundabout exit number */
  exit?: number
  /** street we turn onto (or destination sign) */
  name: string
  instruction: string
  /** metres from the route start to this maneuver */
  at: number
}

export interface Route {
  coords: LatLon[]
  /** metres from the start to each coordinate */
  cumDistance: number[]
  /** seconds from the start to each coordinate */
  cumTime: number[]
  /** limit per segment (coords.length - 1) */
  limits: SpeedLimit[]
  steps: Step[]
  distance: number
  duration: number
  summary: string
}

export interface DirectionsRequest {
  from: LatLon
  to: LatLon
  profile: Profile
  heading?: number | null
  alternatives?: boolean
}

export function buildDirectionsUrl(request: DirectionsRequest, token: string): string {
  const { from, to, profile, heading, alternatives } = request
  const format = (p: LatLon) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`
  const query = new URLSearchParams({
    geometries: 'geojson',
    overview: 'full',
    steps: 'true',
    annotations: profile === 'driving-traffic' ? 'distance,duration,maxspeed' : 'distance,duration',
    access_token: token,
  })
  if (alternatives) query.set('alternatives', 'true')
  // Start in the direction we're travelling; the destination entry is skipped.
  if (heading !== undefined && heading !== null) query.set('bearings', `${Math.round(heading) % 360},60;`)
  return `https://api.mapbox.com/directions/v5/mapbox/${profile}/${format(from)};${format(to)}?${query}`
}

/** Routes from a Directions response; [] when there is none (NoRoute, NoSegment, junk). */
export function parseDirections(json: unknown): Route[] {
  const { code, routes } = asObject(json)
  if (code !== 'Ok') return []
  return asArray(routes).map(parseRoute).filter(route => route !== null)
}

const lineOf = (geometry: unknown): unknown[] => asArray(asObject(geometry).coordinates)

function parseRoute(json: unknown): Route | null {
  const raw = asObject(json)
  const leg = asObject(asArray(raw.legs)[0])
  const coords = lineOf(raw.geometry).map(parseCoordinate)
  if (coords.length < 2 || !Array.isArray(leg.steps)) return null

  const annotation = asObject(leg.annotation)
  const durations = asArray(annotation.duration)
  const maxspeeds = asArray(annotation.maxspeed)
  const cumDistance = [0]
  const cumTime = [0]
  const limits: SpeedLimit[] = []
  for (let i = 0; i < coords.length - 1; i++) {
    cumDistance.push(cumDistance[i] + haversine(coords[i], coords[i + 1]))
    cumTime.push(cumTime[i] + (Number(durations[i]) || 0))
    limits.push(parseMaxspeed(maxspeeds[i]))
  }
  const distance = cumDistance[cumDistance.length - 1]
  return {
    coords,
    cumDistance,
    cumTime,
    limits,
    steps: parseSteps(leg.steps, cumDistance),
    distance,
    duration: Number(raw.duration) || 0,
    summary: asString(leg.summary),
  }
}

/** GeoJSON order is [lon, lat]. */
function parseCoordinate(json: unknown): LatLon {
  const [lon, lat] = asArray(json)
  return { lat: Number(lat), lon: Number(lon) }
}

function parseSteps(json: unknown[], cumDistance: number[]): Step[] {
  const end = cumDistance.length - 1
  // Consecutive steps share their joining coordinate, so step starts are indexes into the route's coords.
  let index = 0
  const steps = json.map((item): Step => {
    const raw = asObject(item)
    const maneuver = asObject(raw.maneuver)
    const at = cumDistance[Math.min(index, end)]
    index += Math.max(0, lineOf(raw.geometry).length - 1)
    const destinations = asString(raw.destinations)
    return {
      type: asString(maneuver.type) || 'turn',
      modifier: asString(maneuver.modifier) || undefined,
      exit: isFiniteNumber(maneuver.exit) ? maneuver.exit : undefined,
      at,
      name: asString(raw.name) || asString(raw.ref) || (destinations ? `Toward ${destinations}` : ''),
      instruction: asString(maneuver.instruction),
    }
  })
  const last = steps.at(-1)
  if (last?.type === 'arrive') last.at = cumDistance[end]
  return steps
}
