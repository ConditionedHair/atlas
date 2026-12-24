// Speed limits from the Mapbox Map Matching API (`annotations=maxspeed`).
// API: GET https://api.mapbox.com/matching/v5/{profile}/{lon,lat;...}.json
//   2–100 coordinates; annotations need overview=full; maxspeed is for the
//   driving profiles only. Entries look like {speed, unit} or {unknown:true};
//   {none:true} (no posted limit) appears in Directions and is handled too.

import { asArray, asObject, asString } from '../json'
import type { LatLon } from '../location/geo'
import type { LimitUnit } from '../units'

export type SpeedLimit =
  | { kind: 'limit'; value: number; unit: LimitUnit }
  | { kind: 'none' } // road has no posted limit
  | { kind: 'unknown' }

export const UNKNOWN_LIMIT: SpeedLimit = { kind: 'unknown' }

/** Parse one maxspeed annotation entry. Anything unexpected is "unknown". */
export function parseMaxspeed(entry: unknown): SpeedLimit {
  const { none, unknown, speed, unit } = asObject(entry)
  if (none === true) return { kind: 'none' }
  if (unknown === true) return UNKNOWN_LIMIT
  const value = Math.round(Number(speed))
  if (!Number.isFinite(value) || Number(speed) <= 0) return UNKNOWN_LIMIT
  switch (String(unit ?? 'km/h').toLowerCase()) {
    case 'mph': return { kind: 'limit', value, unit: 'mph' }
    case 'km/h':
    case 'kmh':
    case 'kph': return { kind: 'limit', value, unit: 'km/h' }
    default: return UNKNOWN_LIMIT
  }
}

export interface MatchResult {
  limit: SpeedLimit
  /** street name at the last matched point, if any */
  road: string | null
}

/**
 * Read the limit at the newest matched point of a Map Matching response.
 * Returns null when nothing matched (code NoMatch / NoSegment / empty).
 *
 * The last leg ends at the last tracepoint, so the last entry of that leg's
 * maxspeed array is the segment we are on now.
 */
export function limitFromMatching(json: unknown): MatchResult | null {
  const { code, matchings: rawMatchings, tracepoints } = asObject(json)
  const matchings = asArray(rawMatchings)
  if (code !== 'Ok' || !matchings.length) return null
  // Unmatched points are null.
  const lastPoint = asObject(asArray(tracepoints).findLast(Boolean))
  const index = lastPoint.matchings_index
  const matching = matchings[typeof index === 'number' ? index : matchings.length - 1]
  if (!matching) return null
  const road = asString(lastPoint.name).trim() || null

  const lastLeg = asObject(asArray(asObject(matching).legs).at(-1))
  const maxspeeds = asArray(asObject(lastLeg.annotation).maxspeed)
  // Fallback: some responses also carry maxspeed on the tracepoint itself.
  return { limit: parseMaxspeed(maxspeeds.length ? maxspeeds.at(-1) : lastPoint.maxspeed), road }
}

export interface TracePoint extends LatLon {
  /** ms since epoch */
  t: number
  accuracy?: number
}

/** Build the Map Matching request URL. Needs at least 2 points (max 100). */
export function buildMatchUrl(points: TracePoint[], token: string, profile = 'mapbox/driving'): string {
  const recent = points.slice(-100)
  const coords = recent.map(p => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';')
  const radiuses = recent.map(p => Math.min(50, Math.max(5, Math.round(p.accuracy ?? 10)))).join(';')
  const timestamps = recent.map(p => Math.floor(p.t / 1000)).join(';')
  const query = new URLSearchParams({
    annotations: 'maxspeed',
    overview: 'full',
    geometries: 'geojson',
    radiuses,
    timestamps,
    tidy: 'true',
    access_token: token,
  })
  return `https://api.mapbox.com/matching/v5/${profile}/${coords}.json?${query}`
}
