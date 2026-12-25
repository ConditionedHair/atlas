// Checks TfNSW's live data on real trips between public places, before anything
// is built on it. Needs TFNSW_API_KEY in relay/.env.local:
//   npm run check:transit
// Saves the replies in relay/.check/ (git-ignored).

import { mkdir, writeFile } from 'node:fs/promises'
import { handleTrip, type TripRequest } from './lib/trip.ts'

const PLACES = {
	central: { lat: -33.8832, lon: 151.207 },
	parramatta: { lat: -33.817, lon: 151.0045 },
	chatswood: { lat: -33.7975, lon: 151.181 },
	tallawong: { lat: -33.6914, lon: 150.906 },
	newtown: { lat: -33.898, lon: 151.179 },
	coogee: { lat: -33.9205, lon: 151.2575 },
	circularQuay: { lat: -33.8613, lon: 151.2108 },
	randwick: { lat: -33.9172, lon: 151.2415 },
	manly: { lat: -33.7995, lon: 151.284 }
}
const TRIPS: [string, TripRequest][] = [
	['train', { from: PLACES.central, to: PLACES.parramatta }],
	['metro', { from: PLACES.chatswood, to: PLACES.tallawong }],
	['bus', { from: PLACES.newtown, to: PLACES.coogee }],
	['light-rail', { from: PLACES.circularQuay, to: PLACES.randwick }],
	['ferry', { from: PLACES.circularQuay, to: PLACES.manly }]
]

const key = process.env.TFNSW_API_KEY
if (!key) {
	console.error('TFNSW_API_KEY is empty. Put your key in relay/.env.local.')
	process.exit(1)
}
await mkdir('relay/.check', { recursive: true })

async function trip(name: string, request: TripRequest): Promise<any[]> {
	const response = await handleTrip(
		new Request('http://relay.local/api/trip', {
			method: 'POST',
			headers: { 'x-atlas-code': 'check' },
			body: JSON.stringify(request)
		}),
		{ TFNSW_API_KEY: key, ATLAS_CODE: 'check' }
	)
	const reply = (await response.json()) as any
	await writeFile(`relay/.check/${name}.json`, JSON.stringify(reply, null, 1))
	if (!response.ok) console.log(`  FAILED ${response.status} ${reply.error}`)
	return reply.journeys ?? []
}

const time = (iso?: string): string =>
	iso
		? new Date(iso).toLocaleTimeString('en-AU', {
				timeZone: 'Australia/Sydney',
				hour12: false
			})
		: '-'
const isRide = (leg: any): boolean =>
	![99, 100, 107].includes(leg.transportation?.product?.class)

function describe(leg: any): string {
	const {
		origin,
		destination,
		transportation: line,
		stopSequence,
		coords,
		realtimeStatus
	} = leg
	const properties = line?.properties ?? {}
	return [
		`  class ${line?.product?.class} ${line?.disassembledName ?? line?.number ?? ''} to ${line?.destination?.name ?? '?'}`,
		`    ${origin?.name} -> ${destination?.name}`,
		`    planned ${time(origin?.departureTimePlanned)}  live ${time(origin?.departureTimeEstimated)}  status ${JSON.stringify(realtimeStatus ?? leg.isRealtimeControlled ?? null)}`,
		`    trip ${properties.RealtimeTripId ?? '-'}  stops ${stopSequence?.length ?? 0}  path points ${coords?.length ?? 0}`
	].join('\n')
}

for (const [name, request] of TRIPS) {
	console.log(`\n== ${name}`)
	const journeys = await trip(name, request)
	const rides = journeys
		.flatMap((journey) => journey.legs ?? [])
		.filter(isRide)
	const live = rides.filter(
		(ride) => ride.origin?.departureTimeEstimated
	).length
	console.log(
		`  ${journeys.length} journeys, ${rides.length} rides, ${live} with live times`
	)
	rides.slice(0, 3).forEach((ride) => console.log(describe(ride)))

	// Can a ride that has already left still be refreshed?
	const stop = rides[0]?.origin?.id
	if (!stop) continue
	const past = Date.now() - 10 * 60_000
	const earlier = (
		await trip(`${name}-under-way`, {
			from: { stop },
			to: request.to,
			at: past
		})
	)
		.map((journey) => journey.legs?.find(isRide))
		.filter(Boolean)
		.filter(
			(ride) =>
				Date.parse(
					ride.origin.departureTimeEstimated ??
						ride.origin.departureTimePlanned
				) < Date.now()
		)
	const stillLive = earlier.filter(
		(ride) => ride.destination?.arrivalTimeEstimated
	).length
	console.log(
		`  already left: ${earlier.length} found, ${stillLive} with a live arrival`
	)
}
