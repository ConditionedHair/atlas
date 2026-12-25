// The relay between Atlas and Transport for NSW (TfNSW): adds the API key and
// the CORS header, and passes on nothing but trip requests. Locations come in
// the request body, so they don't end up in URL logs, and are not logged here.

export interface RelayEnv {
	TFNSW_API_KEY?: string
	/** also built into the app, so it only keeps strangers out */
	ATLAS_CODE?: string
}

interface Point {
	lat: number
	lon: number
}

export interface TripRequest {
	from: Point | { stop: string }
	to: Point
	/** leave after this, ms since epoch; now by default */
	at?: number
}

const TFNSW_URL = 'https://api.transport.nsw.gov.au/v1/tp/trip'
const TIMEOUT_MS = 15_000
const MAX_BODY = 1_000
const NSW = { south: -37.6, north: -28.1, west: 140.9, east: 153.7 }

const CORS = {
	'access-control-allow-origin': '*',
	'access-control-allow-methods': 'POST, OPTIONS',
	'access-control-allow-headers': 'content-type, x-atlas-code',
	'access-control-max-age': '86400'
}

const SYDNEY = new Intl.DateTimeFormat('en-AU', {
	timeZone: 'Australia/Sydney',
	hourCycle: 'h23',
	year: 'numeric',
	month: '2-digit',
	day: '2-digit',
	hour: '2-digit',
	minute: '2-digit'
})

const coordinate = ({ lat, lon }: Point): string =>
	`${lon.toFixed(6)}:${lat.toFixed(6)}:EPSG:4326`

export function buildTripUrl({
	from,
	to,
	at = Date.now()
}: TripRequest): string {
	const parts = Object.fromEntries(
		SYDNEY.formatToParts(at).map(({ type, value }) => [type, value])
	)
	const params = new URLSearchParams({
		outputFormat: 'rapidJSON',
		coordOutputFormat: 'EPSG:4326',
		depArrMacro: 'dep',
		itdDate: `${parts.year}${parts.month}${parts.day}`,
		itdTime: `${parts.hour}${parts.minute}`,
		type_origin: 'stop' in from ? 'stop' : 'coord',
		name_origin: 'stop' in from ? from.stop : coordinate(from),
		type_destination: 'coord',
		name_destination: coordinate(to),
		calcNumberOfTrips: '6',
		TfNSWTR: 'true',
		// School buses only take pupils.
		excludedMeans: 'checkbox',
		exclMOT_11: '1'
	})
	return `${TFNSW_URL}?${params}`
}

const isPoint = (value: unknown): value is Point => {
	const { lat, lon } = (value ?? {}) as Partial<Point>
	return Number.isFinite(lat) && Number.isFinite(lon)
}
const inNsw = ({ lat, lon }: Point): boolean =>
	lat >= NSW.south && lat <= NSW.north && lon >= NSW.west && lon <= NSW.east

function parseRequest(text: string): TripRequest | null {
	if (text.length > MAX_BODY) return null
	let body: Partial<TripRequest> | null
	try {
		body = JSON.parse(text)
	} catch {
		return null
	}
	const { from, to, at } = body ?? {}
	if (!isPoint(to)) return null
	if (
		at !== undefined &&
		(typeof at !== 'number' || Number.isNaN(new Date(at).getTime()))
	)
		return null
	if (isPoint(from)) return { from, to, at }
	const stop = (from as { stop?: unknown } | undefined)?.stop
	return typeof stop === 'string' && /^[\w:.-]{1,64}$/.test(stop)
		? { from: { stop }, to, at }
		: null
}

const reply = (status: number, body: string): Response =>
	new Response(body, {
		status,
		headers: {
			...CORS,
			'content-type': 'application/json',
			'cache-control': 'no-store'
		}
	})
const failure = (status: number, error: string): Response =>
	reply(status, JSON.stringify({ error }))

export async function handleTrip(
	request: Request,
	env: RelayEnv,
	fetchFn: typeof fetch = fetch
): Promise<Response> {
	if (request.method === 'OPTIONS')
		return new Response(null, { status: 204, headers: CORS })
	if (
		!env.ATLAS_CODE ||
		request.headers.get('x-atlas-code') !== env.ATLAS_CODE
	)
		return failure(401, 'code')
	const trip = parseRequest(await request.text())
	if (!trip) return failure(400, 'bad-request')
	if (!inNsw(trip.to) || ('lat' in trip.from && !inNsw(trip.from)))
		return failure(422, 'outside-nsw')
	try {
		const response = await fetchFn(buildTripUrl(trip), {
			headers: {
				authorization: `apikey ${env.TFNSW_API_KEY ?? ''}`,
				accept: 'application/json'
			},
			signal: AbortSignal.timeout(TIMEOUT_MS)
		})
		const text = await response.text()
		if (response.ok) return reply(200, text)
		// Over the limit is a 403 too, told apart only by its text.
		if (
			/over (quota|rate) limit|rate limit/i.test(text) ||
			response.status === 429
		)
			return failure(503, 'tfnsw-limit')
		return failure(
			502,
			response.status === 401 || response.status === 403
				? 'tfnsw-key'
				: 'tfnsw'
		)
	} catch {
		return failure(502, 'tfnsw')
	}
}
