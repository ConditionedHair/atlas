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
	exit?: number
	name: string
	instruction: string
	at: number
}

export interface Route {
	coords: LatLon[]
	cumDistance: number[]
	cumTime: number[]
	limits: SpeedLimit[]
	steps: Step[]
	stops: number[]
	distance: number
	duration: number
	summary: string
}

export interface DirectionsRequest {
	from: LatLon
	points: LatLon[]
	profile: Profile
	heading?: number | null
	alternatives?: boolean
}

export function buildDirectionsUrl(
	request: DirectionsRequest,
	token: string
): string {
	const { from, points, profile, heading, alternatives } = request
	const format = (p: LatLon) => `${p.lon.toFixed(6)},${p.lat.toFixed(6)}`
	const query = new URLSearchParams({
		geometries: 'geojson',
		overview: 'full',
		steps: 'true',
		annotations:
			profile === 'driving-traffic'
				? 'distance,duration,maxspeed'
				: 'distance,duration',
		access_token: token
	})
	if (alternatives) query.set('alternatives', 'true')
	if (heading !== undefined && heading !== null)
		query.set(
			'bearings',
			`${Math.round(heading) % 360},60${';'.repeat(points.length)}`
		)
	return `https://api.mapbox.com/directions/v5/mapbox/${profile}/${[from, ...points].map(format).join(';')}?${query}`
}

export function parseDirections(json: unknown): Route[] {
	const { code, routes } = asObject(json)
	if (code !== 'Ok') return []
	return asArray(routes)
		.map(parseRoute)
		.filter((route) => route !== null)
}

const lineOf = (geometry: unknown): unknown[] =>
	asArray(asObject(geometry).coordinates)

function parseRoute(json: unknown): Route | null {
	const raw = asObject(json)
	const legs = asArray(raw.legs).map(asObject)
	const coords = lineOf(raw.geometry).map(parseCoordinate)
	if (
		coords.length < 2 ||
		!legs.length ||
		legs.some((leg) => !Array.isArray(leg.steps))
	)
		return null

	const annotations = legs.map((leg) => asObject(leg.annotation))
	const durations = annotations.flatMap((annotation) =>
		asArray(annotation.duration)
	)
	const maxspeeds = annotations.flatMap((annotation) =>
		asArray(annotation.maxspeed)
	)
	const cumDistance = [0]
	const cumTime = [0]
	const limits: SpeedLimit[] = []
	for (let i = 0; i < coords.length - 1; i++) {
		cumDistance.push(cumDistance[i] + haversine(coords[i], coords[i + 1]))
		cumTime.push(cumTime[i] + (Number(durations[i]) || 0))
		limits.push(parseMaxspeed(maxspeeds[i]))
	}
	const distance = cumDistance[cumDistance.length - 1]
	const steps: Step[] = []
	const stops: number[] = []
	let start = 0
	legs.forEach((leg, index) => {
		const end =
			index === legs.length - 1
				? coords.length - 1
				: Math.min(
						start + asArray(annotations[index].duration).length,
						coords.length - 1
					)
		steps.push(...parseSteps(asArray(leg.steps), cumDistance, start, end))
		if (index < legs.length - 1) stops.push(cumDistance[end])
		start = end
	})
	return {
		coords,
		cumDistance,
		cumTime,
		limits,
		steps,
		stops,
		distance,
		duration: Number(raw.duration) || 0,
		summary: asString(legs[0].summary)
	}
}

function parseCoordinate(json: unknown): LatLon {
	const [lon, lat] = asArray(json)
	return { lat: Number(lat), lon: Number(lon) }
}

function parseSteps(
	json: unknown[],
	cumDistance: number[],
	start: number,
	end: number
): Step[] {
	let index = start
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
			name:
				asString(raw.name) ||
				asString(raw.ref) ||
				(destinations ? `Toward ${destinations}` : ''),
			instruction: asString(maneuver.instruction)
		}
	})
	const last = steps.at(-1)
	if (last?.type === 'arrive') last.at = cumDistance[end]
	return steps
}

export type RouteError = 'offline' | 'auth' | 'no-route' | 'server'
export type RouteReply =
	{ routes: Route[]; error: null } | { routes: []; error: RouteError }

export async function fetchRoutes(
	request: DirectionsRequest,
	token: string,
	fetchFn: typeof fetch
): Promise<RouteReply> {
	const failed = (error: RouteError): RouteReply => ({ routes: [], error })
	try {
		const res = await fetchFn(buildDirectionsUrl(request, token))
		const json: unknown = await res.json().catch(() => null)
		const routes = parseDirections(json)
		if (routes.length) return { routes, error: null }
		if (res.status === 401 || res.status === 403) return failed('auth')
		const { code } = asObject(json)
		return failed(
			code === 'NoRoute' || code === 'NoSegment' || res.status === 422
				? 'no-route'
				: 'server'
		)
	} catch {
		return failed('offline')
	}
}
