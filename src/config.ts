// Launch settings from the URL and the environment.
//
// URL flags (testing): ?fake=1 | drive | route | transit (simulated GPS), &detour=1 to
// miss a turn, &from=<lat,lon> to start a simulated drive there, &go=<address or lat,lon> to start a trip at launch,
// &fakelimit=25mph or 50 (km/h) to force a limit without a token, &mapms=2000
// to set the shortest time between map frames.

import type { SpeedLimit } from './limit/maxspeed'
import type { LatLon } from './location/geo'
import { parseLatLon } from './nav/places'
import type { RelayConfig } from './transit/client'

export interface AppConfig {
  /** simulated GPS mode, or null for the real one */
  fakeMode: string | null
  detour: boolean
  /** where simulated GPS starts, or null for the default */
  fakeStart: LatLon | null
  /** destination of a trip to start at launch */
  destination: string | null
  forcedLimit: SpeedLimit | null
  /** shortest time between map frames, or null for the default */
  mapIntervalMs: number | null
  mapboxToken: string | undefined
  /** where to ask for public transport, or null when it isn't set up */
  relay: RelayConfig | null
}

export function parseFakeLimit(text: string | null): SpeedLimit | null {
  if (!text) return null
  const value = parseInt(text, 10)
  if (!Number.isFinite(value) || value <= 0) return null
  return { kind: 'limit', value, unit: /mph/i.test(text) ? 'mph' : 'km/h' }
}

function parseInterval(text: string | null): number | null {
  const value = Number(text)
  return Number.isFinite(value) && value > 0 ? value : null
}

function parseRelay(url = '', code = ''): RelayConfig | null {
  return url.trim() && code.trim() ? { url: url.trim().replace(/\/+$/, ''), code: code.trim() } : null
}

export function parseConfig(query: string, mapboxToken?: string, transitUrl?: string, transitCode?: string): AppConfig {
  const params = new URLSearchParams(query)
  return {
    fakeMode: params.get('fake'),
    detour: params.has('detour'),
    fakeStart: parseLatLon(params.get('from') ?? ''),
    destination: params.get('go'),
    forcedLimit: parseFakeLimit(params.get('fakelimit')),
    mapIntervalMs: parseInterval(params.get('mapms')),
    mapboxToken: mapboxToken?.trim() || undefined,
    relay: parseRelay(transitUrl, transitCode),
  }
}
