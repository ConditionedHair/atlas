// The text lines of the HUD (road box and debug line), as plain functions.

import {
	arrivalTime,
	clipLine,
	formatDistance,
	formatDuration
} from '../format'
import type { LimitSnapshot, LimitStatus } from '../limit/service'
import type { Fix } from '../location/motion'
import type { TileStatus } from '../map/tiles'
import type { Navigator } from '../nav/navigator'
import type { Units } from '../units'
import { compass } from './hud'

export interface CruiseState {
	hasFix: boolean
	heading: number | null
	road: string | null
}

export type TripState = Pick<
	Navigator,
	'state' | 'destination' | 'stops' | 'progress' | 'error'
>

/** Where the current leg ends: the next stop, or the destination. */
const nextPointName = ({ stops, destination }: TripState): string =>
	clipLine(stops[0]?.name ?? destination?.name ?? '')

/** No trip: the current street and compass heading. */
export function cruiseText({ hasFix, heading, road }: CruiseState): string {
	if (!hasFix) return 'Waiting for GPS…'
	const direction =
		heading === null ? '' : `${compass(heading)} ${Math.round(heading)}°`
	return [clipLine(road ?? ''), direction].filter(Boolean).join('\n')
}

/** The trip in words, for the phone page. */
export function roadText(
	trip: TripState,
	cruise: CruiseState,
	units: Units,
	now = Date.now()
): string {
	const destination = clipLine(trip.destination?.name ?? '')
	switch (trip.state) {
		case 'idle':
			return cruiseText(cruise)
		case 'waiting':
			return `${destination}\n${trip.error || 'Waiting for GPS…'}`
		case 'routing':
			return `${destination}\nFinding a route…`
		case 'failed':
			return `${destination}\n${trip.error}`
		case 'arrived':
			return `Arrived\n${destination}`
		case 'rerouting':
			return `Off route\n${trip.error || 'Rerouting…'}`
		case 'navigating': {
			const { progress } = trip
			if (!progress) return destination
			const { next, remaining, remainingSeconds } = progress
			const street =
				next?.type === 'arrive'
					? nextPointName(trip)
					: clipLine(next?.name || next?.instruction || '')
			const eta = arrivalTime(remainingSeconds, now)
			return `${street}\n${formatDuration(remainingSeconds)}  ${formatDistance(remaining, units)}  ${eta}`
		}
	}
}

/** What the glasses add in words: only what the panels can't show. */
export function messageText(
	trip: TripState,
	cruise: CruiseState,
	units: Units
): string {
	if (trip.state === 'navigating' || (trip.state === 'idle' && cruise.hasFix))
		return ''
	return roadText(trip, cruise, units)
}

const STATUS_TEXT: Record<LimitStatus, string> = {
	'no-token': 'no token',
	idle: 'waiting',
	ok: 'ok',
	'no-match': 'no road',
	offline: 'offline',
	error: 'error',
	auth: 'bad token'
}

const MAP_TEXT: Record<TileStatus, string> = {
	'no-token': 'no token',
	idle: 'waiting',
	ok: 'ok',
	offline: 'offline',
	error: 'error',
	auth: 'bad token'
}

export interface MapState {
	status: TileStatus
	/** how long the last map frame took on the link */
	frameMs: number | null
}

export interface DebugState {
	fix: Fix | null
	/** where the shown limit comes from */
	limitSource: 'forced' | 'route' | 'matching'
	limit: LimitSnapshot
	/** metres from the route, or null without one */
	routeOffset: number | null
	map: MapState
	fake: boolean
}

export function debugText(
	{ fix, limitSource, limit, routeOffset, map, fake }: DebugState,
	now = Date.now()
): string {
	const age = fix ? ((now - fix.t) / 1000).toFixed(1) : '-'
	const accuracy =
		fix?.accuracy !== undefined ? `±${Math.round(fix.accuracy)}m` : '±?'
	const limitAge = limit.at ? ` ${Math.round((now - limit.at) / 1000)}s` : ''
	const limitText =
		limitSource === 'matching'
			? STATUS_TEXT[limit.status] + limitAge
			: limitSource
	const offset =
		routeOffset === null ? '' : `  off ${Math.round(routeOffset)}m`
	const mapText =
		map.status === 'ok' && map.frameMs !== null
			? `${Math.round(map.frameMs)}ms`
			: MAP_TEXT[map.status]
	return `fix ${age}s ${accuracy}  limit ${limitText}${offset}  map ${mapText}${fake ? '  FAKE' : ''}`
}
