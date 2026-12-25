import {
	asArray,
	asObject,
	asString,
	isFiniteNumber,
	type JsonObject
} from '../json'
import { haversine, type LatLon } from '../location/geo'

export interface ServiceTime {
	planned: number
	live: number | null
}

export interface TransitStop extends LatLon {
	name: string
	platform: string
	stationId: string
	arrive: ServiceTime | null
	depart: ServiceTime | null
}

export type RideMode =
	'train' | 'metro' | 'light-rail' | 'bus' | 'coach' | 'ferry'

export interface WalkLeg {
	kind: 'walk'
	from: TransitStop
	to: TransitStop
	coords: LatLon[]
	seconds: number
	metres: number
	inStation: boolean
}

export interface RideLeg {
	kind: 'ride'
	line: string
	mode: RideMode
	headsign: string
	tripId: string
	stops: TransitStop[]
	coords: LatLon[]
	cancelled: boolean
	updatedAt: number
}

export type Leg = WalkLeg | RideLeg

export interface Journey {
	legs: Leg[]
	depart: number
	arrive: number
}

export const MAX_JOURNEYS = 4
const WALK_CLASSES = [99, 100]
const MODES: Record<number, RideMode> = {
	1: 'train',
	2: 'metro',
	4: 'light-rail',
	5: 'bus',
	7: 'coach',
	9: 'ferry'
}
const WALK_SPEED = 1.2

export const isRide = (leg: Leg): leg is RideLeg => leg.kind === 'ride'
export const best = (time: ServiceTime): number => time.live ?? time.planned
export const departure = (ride: RideLeg): number => best(ride.stops[0].depart!)
export const arrival = (ride: RideLeg): number =>
	best(ride.stops.at(-1)!.arrive!)

export function journeyTimes(
	legs: Leg[],
	fallback = 0
): { depart: number; arrive: number } {
	const seconds = (part: Leg[]) =>
		part.reduce((sum, leg) => sum + (isRide(leg) ? 0 : leg.seconds), 0)
	const first = legs.findIndex(isRide)
	if (first < 0)
		return { depart: fallback, arrive: fallback + seconds(legs) * 1000 }
	const last = legs.findLastIndex(isRide)
	return {
		depart:
			departure(legs[first] as RideLeg) -
			seconds(legs.slice(0, first)) * 1000,
		arrive:
			arrival(legs[last] as RideLeg) +
			seconds(legs.slice(last + 1)) * 1000
	}
}

export function parseJourneys(json: unknown, now: number): Journey[] {
	return asArray(asObject(json).journeys)
		.map((journey) => parseJourney(journey, now))
		.filter((journey) => journey !== null)
		.slice(0, MAX_JOURNEYS)
}

function parseJourney(json: unknown, now: number): Journey | null {
	const legs: Leg[] = []
	let changeSeconds = 0
	for (const raw of asArray(asObject(json).legs).map(asObject)) {
		const walking = WALK_CLASSES.includes(
			Number(asObject(asObject(raw.transportation).product).class)
		)
		const leg = walking ? parseWalk(raw) : parseRide(raw, now)
		if (!leg) return null
		const previous = legs.at(-1)
		if (isRide(leg) && previous && isRide(previous))
			legs.push(changeBetween(previous, leg, changeSeconds))
		legs.push(leg)
		const after = asArray(raw.footPathInfo)
			.map(asObject)
			.find((path) => path.position === 'AFTER')
		changeSeconds = Number(after?.duration) || 0
	}
	if (!legs.length) return null
	const start = Date.parse(
		asString(
			asObject(asObject(asArray(asObject(json).legs)[0]).origin)
				.departureTimePlanned
		)
	)
	return { legs, ...journeyTimes(legs, Number.isFinite(start) ? start : now) }
}

function parseWalk(raw: JsonObject): WalkLeg | null {
	const from = parseStop(raw.origin, false)
	const to = parseStop(raw.destination, false)
	if (!from || !to) return null
	return {
		kind: 'walk',
		from,
		to,
		coords: asArray(raw.coords)
			.map(parseCoord)
			.filter((coord) => coord !== null),
		seconds: Number(raw.duration) || 0,
		metres: Number(raw.distance) || haversine(from, to),
		inStation: sameStation(from, to)
	}
}

const sameStation = (a: TransitStop, b: TransitStop): boolean =>
	a.stationId !== '' && a.stationId === b.stationId

function changeBetween(
	before: RideLeg,
	after: RideLeg,
	seconds: number
): WalkLeg {
	const from = before.stops.at(-1)!
	const to = after.stops[0]
	const metres = haversine(from, to)
	return {
		kind: 'walk',
		from,
		to,
		coords: [],
		seconds: seconds || Math.round(metres / WALK_SPEED),
		metres,
		inStation: sameStation(from, to)
	}
}

function parseRide(raw: JsonObject, now: number): RideLeg | null {
	const transportation = asObject(raw.transportation)
	const mode = MODES[Number(asObject(transportation.product).class)]
	const status = asArray(raw.realtimeStatus).map(asString)
	const live = status.includes('MONITORED')
	const stops = asArray(raw.stopSequence)
		.map((stop) => parseStop(stop, live))
		.filter(
			(stop) =>
				stop !== null && (stop.arrive !== null || stop.depart !== null)
		) as TransitStop[]
	if (!mode || stops.length < 2 || !stops[0].depart || !stops.at(-1)!.arrive)
		return null
	return {
		kind: 'ride',
		mode,
		stops,
		line:
			asString(transportation.disassembledName) ||
			asString(transportation.number),
		headsign: asString(asObject(transportation.destination).name),
		tripId: asString(asObject(transportation.properties).RealtimeTripId),
		coords: asArray(raw.coords)
			.map(parseCoord)
			.filter((coord) => coord !== null),
		cancelled: status.some((text) => /CANCEL/i.test(text)),
		updatedAt: now
	}
}

function parseCoord(json: unknown): LatLon | null {
	const [lat, lon] = asArray(json)
	return isFiniteNumber(lat) && isFiniteNumber(lon) ? { lat, lon } : null
}

function parseTime(
	planned: unknown,
	estimated: unknown,
	live: boolean
): ServiceTime | null {
	const time = Date.parse(asString(planned))
	if (Number.isNaN(time)) return null
	const estimate = Date.parse(asString(estimated))
	return {
		planned: time,
		live: live && !Number.isNaN(estimate) ? estimate : null
	}
}

const PLATFORM = /,\s*((?:Platform|Stand|Wharf|Side)\b.*)$/

function parseStop(json: unknown, live: boolean): TransitStop | null {
	const raw = asObject(json)
	const coord = parseCoord(raw.coord)
	if (!coord) return null
	const full = asString(raw.disassembledName) || asString(raw.name)
	const platform = PLATFORM.exec(full)?.[1] ?? ''
	const platformName = asString(asObject(raw.properties).platformName)
	return {
		...coord,
		name: full.replace(PLATFORM, ''),
		platform:
			platform ||
			(/^(Platform|Stand|Wharf)\b/.test(platformName)
				? platformName
				: ''),
		stationId:
			asString(asObject(raw.parent).type) === 'locality'
				? asString(raw.id)
				: asString(asObject(raw.parent).id) || asString(raw.id),
		arrive: parseTime(
			raw.arrivalTimePlanned,
			raw.arrivalTimeEstimated,
			live
		),
		depart: parseTime(
			raw.departureTimePlanned,
			raw.departureTimeEstimated,
			live
		)
	}
}

export function earliestArrival(journeys: Journey[]): number {
	let chosen = -1
	journeys.forEach((journey, index) => {
		if (journey.legs.some((leg) => isRide(leg) && leg.cancelled)) return
		if (chosen < 0 || journey.arrive < journeys[chosen].arrive)
			chosen = index
	})
	return Math.max(0, chosen)
}

const minutes = (seconds: number): number =>
	Math.max(1, Math.round(seconds / 60))

export function journeySummary({ legs }: Journey): string {
	return legs
		.filter(
			(leg, index) =>
				isRide(leg) || index === 0 || index === legs.length - 1
		)
		.map((leg) => (isRide(leg) ? leg.line : `walk ${minutes(leg.seconds)}`))
		.join(' · ')
}
