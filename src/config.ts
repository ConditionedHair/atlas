import type { SpeedLimit } from './limit/maxspeed'
import type { LatLon } from './location/geo'
import { parseLatLon } from './nav/places'
import type { RelayConfig } from './transit/client'

export interface AppConfig {
	fakeMode: string | null
	detour: boolean
	fakeStart: LatLon | null
	destination: string | null
	forcedLimit: SpeedLimit | null
	mapIntervalMs: number | null
	mapboxToken: string | undefined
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
	return url.trim() && code.trim()
		? { url: url.trim().replace(/\/+$/, ''), code: code.trim() }
		: null
}

export function parseConfig(
	query: string,
	mapboxToken?: string,
	transitUrl?: string,
	transitCode?: string
): AppConfig {
	const params = new URLSearchParams(query)
	return {
		fakeMode: params.get('fake'),
		detour: params.has('detour'),
		fakeStart: parseLatLon(params.get('from') ?? ''),
		destination: params.get('go'),
		forcedLimit: parseFakeLimit(params.get('fakelimit')),
		mapIntervalMs: parseInterval(params.get('mapms')),
		mapboxToken: mapboxToken?.trim() || undefined,
		relay: parseRelay(transitUrl, transitCode)
	}
}
