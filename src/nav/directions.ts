// Mapbox Directions v5: request URL and parsing into a flat, trackable route.
// Annotations need overview=full; maxspeed exists only on driving profiles.

import { haversine } from '../location'
import { UNKNOWN, parseMaxspeed, type SpeedLimit } from '../limit/maxspeed'

export type Profile = 'driving-traffic' | 'cycling' | 'walking'
export interface LatLon { lat: number; lon: number }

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
  cum: number[]
  /** seconds from the start to each coordinate */
  cumTime: number[]
  /** limit per segment (coords.length - 1) */
  limits: SpeedLimit[]
  steps: Step[]
  distance: number
  duration: number
  summary: string
}

export function buildDirectionsUrl(
  o: { from: LatLon; to: LatLon; profile: Profile; heading?: number | null; alternatives?: boolean },
  token: string,
): string {
  const c = (p: LatLon) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`
  const driving = o.profile === 'driving-traffic'
  const q = new URLSearchParams({
    geometries: 'geojson',
    overview: 'full',
    steps: 'true',
    annotations: driving ? 'distance,duration,maxspeed' : 'distance,duration',
    access_token: token,
  })
  if (o.alternatives) q.set('alternatives', 'true')
  // Start in the direction we're travelling; the destination entry is skipped.
  if (o.heading !== undefined && o.heading !== null) q.set('bearings', `${Math.round(o.heading) % 360},60;`)
  return `https://api.mapbox.com/directions/v5/mapbox/${o.profile}/${c(o.from)};${c(o.to)}?${q}`
}

/** Routes from a Directions response; [] when there is none (NoRoute, NoSegment, junk). */
export function parseDirections(json: unknown): Route[] {
  const j = json as { code?: string; routes?: any[] } | null
  if (!j || j.code !== 'Ok' || !Array.isArray(j.routes)) return []
  return j.routes.map(parseRoute).filter((r): r is Route => r !== null)
}

function parseRoute(r: any): Route | null {
  const leg = r?.legs?.[0]
  const raw: unknown = r?.geometry?.coordinates
  if (!leg || !Array.isArray(raw) || raw.length < 2 || !Array.isArray(leg.steps)) return null
  const coords: LatLon[] = raw.map((c: any) => ({ lon: c[0], lat: c[1] }))
  const ann = leg.annotation ?? {}
  const cum = [0]
  const cumTime = [0]
  const limits: SpeedLimit[] = []
  for (let i = 0; i < coords.length - 1; i++) {
    cum.push(cum[i] + haversine(coords[i].lat, coords[i].lon, coords[i + 1].lat, coords[i + 1].lon))
    cumTime.push(cumTime[i] + (Number(ann.duration?.[i]) || 0))
    limits.push(ann.maxspeed ? parseMaxspeed(ann.maxspeed[i]) : UNKNOWN)
  }
  // Consecutive steps share their joining coordinate, so step starts are indexes into coords.
  let idx = 0
  const steps: Step[] = leg.steps.map((s: any): Step => {
    const at = cum[Math.min(idx, cum.length - 1)]
    idx += Math.max(0, (s.geometry?.coordinates?.length ?? 1) - 1)
    const m = s.maneuver ?? {}
    return {
      type: m.type ?? 'turn', modifier: m.modifier, exit: m.exit, at,
      name: s.name || s.ref || (s.destinations ? `Toward ${s.destinations}` : ''),
      instruction: m.instruction ?? '',
    }
  })
  const last = steps[steps.length - 1]
  if (last?.type === 'arrive') last.at = cum[cum.length - 1]
  return {
    coords, cum, cumTime, limits, steps,
    distance: cum[cum.length - 1], duration: Number(r.duration) || 0, summary: leg.summary ?? '',
  }
}
