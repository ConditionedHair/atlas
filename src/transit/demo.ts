// ?fake=transit: a made-up journey of about 9 minutes for the simulator, with
// two rides, a change and a stretch without GPS. Needs no relay or key.

import {
	METRES_PER_DEGREE,
	haversine,
	toRadians,
	type LatLon
} from '../location/geo'
import type { LocationListener } from '../location/source'
import { pointAlong } from '../map/predict'
import type { RelayConfig } from './client'
import { lineRoute } from './follower'
import { best, isRide, type Journey } from './journey'

export const DEMO_RELAY: RelayConfig = {
	url: 'https://demo.invalid',
	code: 'demo'
}
export const DEMO_START: LatLon = { lat: -33.8832, lon: 151.207 }
/** seconds after the start without GPS, as in a tunnel */
const TUNNEL = { from: 185, to: 255 }
const METRES_PER_STOP = 600

const offset = ({ lat, lon }: LatLon, north: number, east: number): LatLon => ({
	lat: lat + north / METRES_PER_DEGREE,
	lon: lon + east / (METRES_PER_DEGREE * Math.cos(toRadians(lat)))
})

/** A reply in TfNSW's own form, so it takes the same way through the app. */
export function demoReply(startedAt: number, start = DEMO_START) {
	const iso = (seconds: number) =>
		new Date(startedAt + seconds * 1000).toISOString()
	const point = (metres: number, side = 0) => offset(start, -metres, side)
	const stop = (
		metres: number,
		name: string,
		id: string,
		seconds: number
	) => {
		const { lat, lon } = point(metres)
		return {
			disassembledName: name,
			coord: [lat, lon],
			parent: { id, type: 'stop' },
			arrivalTimePlanned: iso(seconds),
			arrivalTimeEstimated: iso(seconds),
			departureTimePlanned: iso(seconds),
			departureTimeEstimated: iso(seconds)
		}
	}
	const walk = (from: object, to: object, metres: number) => ({
		duration: 90,
		distance: metres,
		origin: from,
		destination: to,
		transportation: { product: { class: 100 } },
		coords: []
	})
	const ride = (
		line: string,
		productClass: number,
		headsign: string,
		stops: ReturnType<typeof stop>[],
		monitored: boolean
	) => ({
		realtimeStatus: monitored ? ['MONITORED'] : [],
		transportation: {
			disassembledName: line,
			product: { class: productClass },
			destination: { name: headsign },
			properties: { RealtimeTripId: line }
		},
		stopSequence: stops,
		coords: stops.map(({ coord }) => coord),
		footPathInfo: [{ position: 'AFTER', duration: 60 }]
	})
	const [a, b] = [130, 390]
	const first = [
		stop(130, 'First Station, Platform 1', 'd1', a),
		stop(130 + METRES_PER_STOP, 'Second Station, Platform 1', 'd2', a + 45),
		stop(
			130 + 2 * METRES_PER_STOP,
			'Third Station, Platform 1',
			'd3',
			a + 90
		),
		stop(
			130 + 3 * METRES_PER_STOP,
			'Fourth Station, Platform 1',
			'd4',
			a + 135
		),
		stop(
			130 + 4 * METRES_PER_STOP,
			'Change Station, Platform 1',
			'd5',
			a + 180
		)
	]
	const second = [
		stop(130 + 4 * METRES_PER_STOP, 'Change Station, Stand A', 'd5', b),
		stop(130 + 5 * METRES_PER_STOP, 'Hill St', 'd6', b + 45),
		stop(130 + 6 * METRES_PER_STOP, 'Park St', 'd7', b + 90)
	]
	const end = point(130 + 6 * METRES_PER_STOP + 130)
	return {
		journeys: [
			{
				legs: [
					walk(
						{
							disassembledName: 'Start',
							coord: [start.lat, start.lon],
							departureTimePlanned: iso(0)
						},
						first[0],
						130
					),
					ride('T1', 1, 'Demo Hills', first, true),
					ride('423', 5, 'Demo Beach', second, false),
					walk(
						second[2],
						{ disassembledName: 'End', coord: [end.lat, end.lon] },
						130
					)
				]
			}
		]
	}
}

/** Answers for the relay with the demo; everything else goes out as usual. */
export function demoFetch(
	fetchFn: typeof fetch = (...args) => fetch(...args)
): typeof fetch {
	let startedAt: number | null = null
	return async (input, init) => {
		if (!String(input).startsWith(DEMO_RELAY.url))
			return fetchFn(input, init)
		startedAt ??= Date.now()
		return new Response(JSON.stringify(demoReply(startedAt)))
	}
}

/** Where someone on time is, or null in the tunnel. */
export function demoPosition(journey: Journey, now: number): LatLon | null {
	const { legs } = journey
	const tunnelStart =
		journey.legs.find(isRide)!.stops[0].depart!.planned - 130_000
	if (
		now >= tunnelStart + TUNNEL.from * 1000 &&
		now < tunnelStart + TUNNEL.to * 1000
	)
		return null
	let position: LatLon = isRide(legs[0]) ? legs[0].stops[0] : legs[0].from
	let time = journey.depart
	for (const leg of legs) {
		if (!isRide(leg)) {
			const share = Math.min(
				1,
				Math.max(0, (now - time) / (leg.seconds * 1000))
			)
			position = {
				lat: leg.from.lat + (leg.to.lat - leg.from.lat) * share,
				lon: leg.from.lon + (leg.to.lon - leg.from.lon) * share
			}
			if (share < 1) return position
			time += leg.seconds * 1000
			continue
		}
		const route = lineRoute(leg.stops)
		for (let i = 1; i < leg.stops.length; i++) {
			const from = best(leg.stops[i - 1].depart!)
			const to = best(leg.stops[i].arrive!)
			if (now < from) return leg.stops[i - 1]
			if (now < to) {
				const metres = haversine(leg.stops[i - 1], leg.stops[i])
				return pointAlong(
					route,
					route.cumDistance[i - 1] +
						metres * ((now - from) / (to - from))
				)
			}
		}
		time = best(leg.stops.at(-1)!.arrive!)
		position = leg.stops.at(-1)!
	}
	return position
}

export function startFakeTransit(
	getJourney: () => Journey | null,
	onLocation: LocationListener
): () => void {
	/** kept after arriving, when the trip is gone */
	let last: LatLon = DEMO_START
	const id = setInterval(() => {
		const now = Date.now()
		const journey = getJourney()
		const position = journey ? demoPosition(journey, now) : last
		if (!position) return
		last = position
		onLocation({
			latitude: position.lat,
			longitude: position.lon,
			accuracy: 5,
			timestamp: now
		})
	}, 1000)
	return () => clearInterval(id)
}
