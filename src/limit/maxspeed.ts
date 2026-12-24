// Speed limits from the Mapbox Map Matching API (`annotations=maxspeed`).
// API: GET https://api.mapbox.com/matching/v5/{profile}/{lon,lat;...}.json
//   2–100 coordinates; annotations need overview=full; maxspeed is for the
//   driving profiles only. Entries look like {speed, unit} or {unknown:true};
//   {none:true} (no posted limit) appears in Directions and is handled too.

import type { LimitUnit } from '../units'

export type SpeedLimit =
  | { kind: 'limit'; value: number; unit: LimitUnit }
  | { kind: 'none' } // road has no posted limit
  | { kind: 'unknown' }

export const UNKNOWN: SpeedLimit = { kind: 'unknown' }

/** Parse one maxspeed annotation entry. Anything unexpected is "unknown". */
export function parseMaxspeed(entry: unknown): SpeedLimit {
  if (!entry || typeof entry !== 'object') return UNKNOWN
  const e = entry as Record<string, unknown>
  if (e.none === true) return { kind: 'none' }
  if (e.unknown === true) return UNKNOWN
  const speed = typeof e.speed === 'number' ? e.speed : Number(e.speed)
  if (!Number.isFinite(speed) || speed <= 0) return UNKNOWN
  const unit = String(e.unit ?? 'km/h').toLowerCase()
  if (unit === 'mph') return { kind: 'limit', value: Math.round(speed), unit: 'mph' }
  if (unit === 'km/h' || unit === 'kmh' || unit === 'kph') return { kind: 'limit', value: Math.round(speed), unit: 'km/h' }
  return UNKNOWN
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
  if (!json || typeof json !== 'object') return null
  const r = json as { code?: string; matchings?: any[]; tracepoints?: any[] }
  if (r.code !== 'Ok' || !Array.isArray(r.matchings) || !r.matchings.length) return null
  const tps = Array.isArray(r.tracepoints) ? r.tracepoints : []
  let last: any = null
  for (let i = tps.length - 1; i >= 0; i--) if (tps[i]) { last = tps[i]; break }
  const m = r.matchings[typeof last?.matchings_index === 'number' ? last.matchings_index : r.matchings.length - 1]
  if (!m) return null
  const road = typeof last?.name === 'string' && last.name.trim() ? last.name.trim() : null

  const legs: any[] = Array.isArray(m.legs) ? m.legs : []
  const maxspeeds: unknown[] | undefined = legs.length ? legs[legs.length - 1]?.annotation?.maxspeed : undefined
  if (Array.isArray(maxspeeds) && maxspeeds.length) return { limit: parseMaxspeed(maxspeeds[maxspeeds.length - 1]), road }
  // Fallback: some responses also carry maxspeed on the tracepoint itself.
  return { limit: parseMaxspeed(last?.maxspeed), road }
}

export interface TracePoint {
  lat: number
  lon: number
  /** ms since epoch */
  t: number
  accuracy?: number
}

/** Build the Map Matching request URL. Needs at least 2 points (max 100). */
export function buildMatchUrl(points: TracePoint[], token: string, profile = 'mapbox/driving'): string {
  const pts = points.slice(-100)
  const coords = pts.map(p => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`).join(';')
  const radiuses = pts.map(p => Math.min(50, Math.max(5, Math.round(p.accuracy ?? 10)))).join(';')
  const timestamps = pts.map(p => Math.floor(p.t / 1000)).join(';')
  const q = new URLSearchParams({
    annotations: 'maxspeed',
    overview: 'full',
    geometries: 'geojson',
    radiuses,
    timestamps,
    tidy: 'true',
    access_token: token,
  })
  return `https://api.mapbox.com/matching/v5/${profile}/${coords}.json?${q.toString()}`
}
