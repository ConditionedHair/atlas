// Destinations: saved places and Mapbox Search Box lookup.
//
// Mapbox allows Search Box results for temporary use only, so a saved place
// keeps what the user gave us (typed text, pasted coordinates or a GPS spot)
// and typed addresses are looked up again when a trip starts.

import type { LatLon } from './directions'
import type { Destination } from './navigator'

export interface Place {
  id: string
  name: string
  /** address as typed by the user */
  query?: string
  /** user's own coordinates (GPS spot or pasted) */
  at?: LatLon
}

export interface SearchResult extends Destination { address: string }

/** "40.758, -73.985" → coordinates; null if it isn't a coordinate pair. */
export function parseLatLon(s: string): LatLon | null {
  const m = s.trim().match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/)
  if (!m) return null
  const lat = Number(m[1])
  const lon = Number(m[2])
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
}

export function makePlace(name: string, where: string | LatLon, id = String(Date.now())): Place | null {
  const n = name.trim()
  if (!n) return null
  if (typeof where !== 'string') return { id, name: n, at: where }
  const at = parseLatLon(where)
  if (at) return { id, name: n, at }
  return where.trim() ? { id, name: n, query: where.trim() } : null
}

export function parsePlaces(json: string | null | undefined): Place[] {
  try {
    const v = JSON.parse(json || '[]')
    if (!Array.isArray(v)) return []
    return v.filter(p => p && typeof p.id === 'string' && typeof p.name === 'string' &&
      (typeof p.query === 'string' || (Number.isFinite(p.at?.lat) && Number.isFinite(p.at?.lon))))
  } catch {
    return []
  }
}

export function buildSearchUrl(q: string, near: LatLon | null, token: string, limit = 5): string {
  const p = new URLSearchParams({ q: q.slice(0, 256), limit: String(limit), access_token: token })
  if (near) p.set('proximity', `${near.lon.toFixed(4)},${near.lat.toFixed(4)}`)
  return `https://api.mapbox.com/search/searchbox/v1/forward?${p}`
}

export function parseSearch(json: unknown): SearchResult[] {
  const f = (json as { features?: any[] } | null)?.features
  if (!Array.isArray(f)) return []
  return f.flatMap(x => {
    const p = x?.properties ?? {}
    const lat = p.coordinates?.latitude ?? x?.geometry?.coordinates?.[1]
    const lon = p.coordinates?.longitude ?? x?.geometry?.coordinates?.[0]
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return []
    return [{ name: p.name || 'Unnamed', address: p.full_address || p.place_formatted || '', lat, lon }]
  })
}

/** Throws with a readable message when the lookup can't be done. */
export async function search(
  q: string, near: LatLon | null, token: string | undefined, fetchFn: typeof fetch = (...a) => fetch(...a),
): Promise<SearchResult[]> {
  const at = parseLatLon(q)
  if (at) return [{ ...at, name: 'Dropped pin', address: q.trim() }]
  if (!token) throw new Error('No Mapbox token')
  let res: Response
  try {
    res = await fetchFn(buildSearchUrl(q, near, token))
  } catch {
    throw new Error('Offline')
  }
  if (!res.ok) throw new Error(`Search failed (${res.status})`)
  return parseSearch(await res.json())
}

export async function resolvePlace(
  p: Place, near: LatLon | null, token: string | undefined, fetchFn?: typeof fetch,
): Promise<SearchResult> {
  if (p.at) return { ...p.at, name: p.name, address: '' }
  const [hit] = await search(p.query!, near, token, fetchFn)
  if (!hit) throw new Error(`Can't find "${p.query}"`)
  return { ...hit, name: p.name, address: hit.address || hit.name }
}
