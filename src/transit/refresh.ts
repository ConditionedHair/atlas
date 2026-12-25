import type { LatLon } from '../location/geo'
import type { TripRequest } from './client'
import {
	arrival,
	departure,
	isRide,
	journeyTimes,
	type Journey,
	type Leg,
	type RideLeg,
	type ServiceTime,
	type TransitStop
} from './journey'

export const LIVE_FOR_MS = 3 * 60_000
const LEAD_MS = 60_000

export function refreshRequest(
	journey: Journey,
	legIndex: number,
	to: LatLon
): TripRequest | null {
	const ride = journey.legs.slice(legIndex).find(isRide)
	const start = ride?.stops[0]
	return start?.stationId
		? {
				from: { stop: start.stationId },
				to,
				at: start.depart!.planned - LEAD_MS
			}
		: null
}

export const isLive = (
	time: ServiceTime | null,
	ride: RideLeg,
	now: number
): boolean =>
	time !== null && time.live !== null && now - ride.updatedAt < LIVE_FOR_MS

function sameRide(ride: RideLeg, other: RideLeg): boolean {
	const [a, b] = [ride.stops[0], other.stops[0]]
	const sameStart =
		a.stationId === b.stationId && a.depart?.planned === b.depart?.planned
	return (
		sameStart &&
		(ride.tripId && other.tripId
			? ride.tripId === other.tripId
			: ride.line === other.line)
	)
}

const samePlannedStop = (a: TransitStop, b: TransitStop): boolean =>
	a.stationId === b.stationId &&
	(a.arrive?.planned === b.arrive?.planned ||
		a.depart?.planned === b.depart?.planned)

function updateRide(ride: RideLeg, fresh: RideLeg): RideLeg {
	const stops = ride.stops.map((stop) => {
		const update = fresh.stops.find((other) => samePlannedStop(stop, other))
		if (!update) return stop
		return {
			...stop,
			platform: update.platform || stop.platform,
			arrive: update.arrive ?? stop.arrive,
			depart: update.depart ?? stop.depart
		}
	})
	return {
		...ride,
		stops,
		cancelled: fresh.cancelled,
		updatedAt: fresh.updatedAt
	}
}

export function mergeTimes(journey: Journey, fresh: Journey[]): Journey {
	const rides = fresh.flatMap((other) => other.legs.filter(isRide))
	const legs = journey.legs.map((leg): Leg => {
		if (!isRide(leg)) return leg
		const update = rides.find((ride) => sameRide(leg, ride))
		return update ? updateRide(leg, update) : leg
	})
	return { legs, ...journeyTimes(legs, journey.depart) }
}

export function changeAtRisk(
	journey: Journey,
	legIndex: number,
	aboard = false
): RideLeg | null {
	let ready = -Infinity
	for (const [index, leg] of journey.legs.entries()) {
		if (index < legIndex) continue
		if (!isRide(leg)) {
			ready += leg.seconds * 1000
			continue
		}
		if (
			!(aboard && index === legIndex) &&
			(leg.cancelled || departure(leg) < ready)
		)
			return leg
		ready = arrival(leg)
	}
	return null
}
