// A transit trip in words, for the glasses and the phone.

import { clipLine, formatClock, formatDuration } from '../format'
import type { TransitTrip } from './trip'
import type { TransitStatus } from './follower'
import {
	best,
	isRide,
	journeySummary,
	type Journey,
	type Leg,
	type RideLeg,
	type RideMode,
	type ServiceTime,
	type TransitStop
} from './journey'
import { isLive } from './refresh'

const clock = (ms: number): string => formatClock(new Date(ms))

/** "10:42", or "10:42 sched" when it only comes from the timetable. */
export const timeText = (
	time: ServiceTime,
	ride: RideLeg,
	now: number
): string => `${clock(best(time))}${isLive(time, ride, now) ? '' : ' sched'}`

/** "now", "4 min", or the time itself when it is far away. */
export function countdown(ms: number, now: number): string {
	const minutes = Math.floor((ms - now) / 60_000)
	if (minutes < 1) return 'now'
	return minutes < 60 ? `${minutes} min` : clock(ms)
}

/** The big and the small line of the panel at the top right of the glasses. */
export interface TransitPanel {
	headline: string
	detail: string
	/** what to look for, or what you are on */
	vehicle?: RideMode
}

const nextRide = ({ legs }: Journey, from: number): RideLeg | null =>
	legs.slice(from).find(isRide) ?? null
const placeText = ({ name, platform }: TransitStop): string => platform || name

/** null while the walking directions have the panel. */
export function transitPanel(
	status: TransitStatus,
	journey: Journey,
	now: number
): TransitPanel | null {
	const leg = journey.legs[status.legIndex]
	if (status.phase === 'walk')
		return isRide(leg) ? null : { headline: 'Walk', detail: leg.to.name }
	if (!isRide(leg)) return null
	const last = leg.stops.at(-1)!
	switch (status.phase) {
		case 'wait': {
			const time = leg.stops[0].depart!
			if (leg.cancelled)
				return {
					headline: leg.line,
					detail: 'Cancelled',
					vehicle: leg.mode
				}
			return {
				headline: `${leg.line}  ${countdown(best(time), now)}`,
				detail: timeText(time, leg, now),
				vehicle: leg.mode
			}
		}
		case 'ride':
			return {
				headline:
					status.stopsLeft === 1
						? 'Next stop'
						: `${status.stopsLeft} stops`,
				detail: timeText(last.arrive!, leg, now),
				vehicle: leg.mode
			}
		case 'alight':
			return { headline: 'Get off', detail: '' }
		case 'arrived':
			return null
	}
}

/** The two lines under the panel. */
export function transitMessage(
	status: TransitStatus,
	journey: Journey,
	now: number
): string {
	const lines = (...parts: string[]) =>
		parts
			.filter(Boolean)
			.map((part) => clipLine(part))
			.join('\n')
	const leg = journey.legs[status.legIndex]
	const ride = nextRide(journey, status.legIndex)
	const offer = 'Menu: New options'
	if (status.warning === 'missed-departure') return lines('Missed it?', offer)
	if (status.warning === 'missed-stop')
		return lines('Missed your stop', offer)
	if (status.phase === 'ride' && isRide(leg)) {
		return lines(
			status.warning ? 'Change at risk' : 'Get off at',
			leg.stops.at(-1)!.name
		)
	}
	if (status.phase === 'alight' && isRide(leg)) {
		const following = nextRide(journey, status.legIndex + 1)
		return lines(
			leg.stops.at(-1)!.name,
			following
				? `then ${following.line} ${placeText(following.stops[0])}`
				: ''
		)
	}
	if (status.warning)
		return lines(
			ride?.cancelled ? `${ride.line} is cancelled` : 'Change at risk',
			offer
		)
	if (status.phase === 'walk')
		return ride
			? lines(
					`${ride.line} ${timeText(ride.stops[0].depart!, ride, now)}`,
					placeText(ride.stops[0])
				)
			: ''
	if (status.phase === 'wait' && ride)
		return lines(ride.headsign, placeText(ride.stops[0]))
	return ''
}

/** What to say while there is no journey to follow. */
export function transitStateText({
	state,
	destination,
	error
}: Pick<TransitTrip, 'state' | 'destination' | 'error'>): string {
	const name = clipLine(destination?.name ?? '')
	switch (state) {
		case 'waiting':
			return `${name}\n${error || 'Waiting for GPS…'}`
		case 'loading':
			return `${name}\nFinding a journey…`
		case 'failed':
			return `${name}\n${error}`
		case 'arrived':
			return `Arrived\n${name}`
		default:
			return ''
	}
}

/** "11:24 423, T1" for the glasses menu. */
export const optionLabel = ({ legs, arrive }: Journey): string =>
	`${clock(arrive)} ${
		legs
			.filter(isRide)
			.map((ride) => ride.line)
			.join(', ') || 'Walk'
	}`

// ── phone ────────────────────────────────────────────────────────────

export type PartMode = RideMode | 'walk'

export const MODE_NAMES: Record<RideMode, string> = {
	train: 'Train',
	metro: 'Metro',
	'light-rail': 'Light rail',
	bus: 'Bus',
	coach: 'Coach',
	ferry: 'Ferry'
}

export interface JourneyPart {
	mode: PartMode
	title: string
	detail: string
	times: string
}

export interface JourneyOption {
	times: string
	duration: string
	summary: string
	/** "live", "sched" or "cancelled" */
	status: string
}

export function journeyOption(journey: Journey, now: number): JourneyOption {
	const { legs, depart, arrive } = journey
	const first = nextRide(journey, 0)
	const status = legs.some((leg) => isRide(leg) && leg.cancelled)
		? 'cancelled'
		: !first
			? ''
			: isLive(first.stops[0].depart, first, now)
				? 'live'
				: 'sched'
	return {
		times: `${clock(depart)} → ${clock(arrive)}`,
		duration: formatDuration((arrive - depart) / 1000),
		summary: journeySummary(journey),
		status
	}
}

/** The parts from `fromLeg` on. */
export function journeyParts(
	journey: Journey,
	now: number,
	fromLeg = 0
): JourneyPart[] {
	return journey.legs.slice(fromLeg).map((leg: Leg): JourneyPart => {
		if (!isRide(leg)) {
			const title = leg.inStation
				? 'Change'
				: `Walk ${formatDuration(leg.seconds)}`
			return {
				mode: 'walk',
				title,
				detail: leg.inStation ? placeText(leg.to) : `to ${leg.to.name}`,
				times: ''
			}
		}
		const [from, to] = [leg.stops[0], leg.stops.at(-1)!]
		const stops = leg.stops.length - 1
		return {
			mode: leg.mode,
			title: `${leg.line} to ${leg.headsign}${leg.cancelled ? ' (cancelled)' : ''}`,
			detail: `${[from.name, from.platform].filter(Boolean).join(', ')} → ${to.name}, ${stops} ${stops === 1 ? 'stop' : 'stops'}`,
			times: `${timeText(from.depart!, leg, now)} → ${clock(best(to.arrive!))}`
		}
	})
}

/** Minutes and rides still ahead. */
export function journeyLeft(
	journey: Journey,
	status: TransitStatus,
	now: number
): { seconds: number; rides: number } {
	const rides = journey.legs.slice(status.legIndex).filter(isRide)
	return {
		seconds: Math.max(0, (journey.arrive - now) / 1000),
		rides: rides.length
	}
}
