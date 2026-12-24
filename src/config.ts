// Launch settings from the URL and the environment.
//
// URL flags (testing): ?fake=1 | drive | route (simulated GPS), &detour=1 to
// miss a turn, &go=<address or lat,lon> to start a trip at launch,
// &fakelimit=25mph or 50 (km/h) to force a limit without a token, &stripms=2000
// to set the shortest time between map frames.

import type { SpeedLimit } from './limit/maxspeed'

export interface AppConfig {
  /** simulated GPS mode, or null for the real one */
  fakeMode: string | null
  detour: boolean
  /** destination of a trip to start at launch */
  destination: string | null
  forcedLimit: SpeedLimit | null
  /** shortest time between map frames, or null for the default */
  stripIntervalMs: number | null
  mapboxToken: string | undefined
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

export function parseConfig(query: string, mapboxToken?: string): AppConfig {
  const params = new URLSearchParams(query)
  return {
    fakeMode: params.get('fake'),
    detour: params.has('detour'),
    destination: params.get('go'),
    forcedLimit: parseFakeLimit(params.get('fakelimit')),
    stripIntervalMs: parseInterval(params.get('stripms')),
    mapboxToken: mapboxToken?.trim() || undefined,
  }
}
