import { asArray, asObject, asString } from '../json'
import type { LatLon } from '../location/geo'
import type { LimitUnit } from '../units'

export type SpeedLimit =
	| { kind: 'limit'; value: number; unit: LimitUnit }
	| { kind: 'none' }
	| { kind: 'unknown' }

export const UNKNOWN_LIMIT: SpeedLimit = { kind: 'unknown' }

export function parseMaxspeed(entry: unknown): SpeedLimit {
	const { none, unknown, speed, unit } = asObject(entry)
	if (none === true) return { kind: 'none' }
	if (unknown === true) return UNKNOWN_LIMIT
	const value = Math.round(Number(speed))
	if (!Number.isFinite(value) || Number(speed) <= 0) return UNKNOWN_LIMIT
	switch (String(unit ?? 'km/h').toLowerCase()) {
		case 'mph':
			return { kind: 'limit', value, unit: 'mph' }
		case 'km/h':
		case 'kmh':
		case 'kph':
			return { kind: 'limit', value, unit: 'km/h' }
		default:
			return UNKNOWN_LIMIT
	}
}

export interface MatchResult {
	limit: SpeedLimit
	road: string | null
}

export function limitFromMatching(json: unknown): MatchResult | null {
	const { code, matchings: rawMatchings, tracepoints } = asObject(json)
	const matchings = asArray(rawMatchings)
	if (code !== 'Ok' || !matchings.length) return null
	const lastPoint = asObject(asArray(tracepoints).findLast(Boolean))
	const index = lastPoint.matchings_index
	const matching =
		matchings[typeof index === 'number' ? index : matchings.length - 1]
	if (!matching) return null
	const road = asString(lastPoint.name).trim() || null

	const lastLeg = asObject(asArray(asObject(matching).legs).at(-1))
	const maxspeeds = asArray(asObject(lastLeg.annotation).maxspeed)
	return {
		limit: parseMaxspeed(
			maxspeeds.length ? maxspeeds.at(-1) : lastPoint.maxspeed
		),
		road
	}
}

export interface TracePoint extends LatLon {
	t: number
	accuracy?: number
}

export function buildMatchUrl(
	points: TracePoint[],
	token: string,
	profile = 'mapbox/driving'
): string {
	const recent = points.slice(-100)
	const coords = recent
		.map((p) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`)
		.join(';')
	const radiuses = recent
		.map((p) => Math.min(50, Math.max(5, Math.round(p.accuracy ?? 10))))
		.join(';')
	const timestamps = recent.map((p) => Math.floor(p.t / 1000)).join(';')
	const query = new URLSearchParams({
		annotations: 'maxspeed',
		overview: 'full',
		geometries: 'geojson',
		radiuses,
		timestamps,
		tidy: 'true',
		access_token: token
	})
	return `https://api.mapbox.com/matching/v5/${profile}/${coords}.json?${query}`
}
