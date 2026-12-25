import { describe, expect, it } from 'vitest'
import {
	debugText,
	messageText,
	roadText,
	type TripState
} from '../../src/glasses/status-text'
import { RouteTracker } from '../../src/nav/progress'
import { at, route } from '../nav/fixtures'

const cruise = { hasFix: true, heading: 100.4, road: 'Elm St' }
const trip = (over: Partial<TripState> = {}): TripState => ({
	state: 'idle',
	destination: { lat: 0, lon: 0, name: 'Home' },
	stops: [],
	progress: null,
	error: '',
	...over
})

describe('roadText', () => {
	it('shows the street and heading without a trip', () => {
		expect(roadText(trip(), cruise, 'mph')).toBe('Elm St\nE 100°')
		expect(roadText(trip(), { ...cruise, road: null }, 'mph')).toBe(
			'E 100°'
		)
		expect(roadText(trip(), { ...cruise, hasFix: false }, 'mph')).toBe(
			'Waiting for GPS…'
		)
	})
	it('describes each trip state', () => {
		expect(roadText(trip({ state: 'waiting' }), cruise, 'mph')).toBe(
			'Home\nWaiting for GPS…'
		)
		expect(
			roadText(
				trip({ state: 'waiting', error: 'Offline, retrying' }),
				cruise,
				'mph'
			)
		).toBe('Home\nOffline, retrying')
		expect(roadText(trip({ state: 'routing' }), cruise, 'mph')).toBe(
			'Home\nFinding a route…'
		)
		expect(
			roadText(
				trip({ state: 'failed', error: 'No route found' }),
				cruise,
				'mph'
			)
		).toBe('Home\nNo route found')
		expect(roadText(trip({ state: 'rerouting' }), cruise, 'mph')).toBe(
			'Off route\nRerouting…'
		)
		expect(roadText(trip({ state: 'arrived' }), cruise, 'mph')).toBe(
			'Arrived\nHome'
		)
	})
	it('shows the next street, time and distance left, and arrival time', () => {
		const progress = new RouteTracker(route()).update(at(0, 500), 12, 0)
		const now = new Date(2026, 0, 1, 9, 5).getTime() // 3 min left
		expect(
			roadText(
				trip({ state: 'navigating', progress }),
				cruise,
				'kmh',
				now
			)
		).toBe('Second Ave\n3 min  1.5 km  9:08')
	})
})

describe('messageText', () => {
	it('stays empty while the panels say it all', () => {
		expect(messageText(trip(), cruise, 'mph')).toBe('')
		expect(messageText(trip({ state: 'navigating' }), cruise, 'mph')).toBe(
			''
		)
	})
	it('speaks up when something needs saying', () => {
		expect(messageText(trip(), { ...cruise, hasFix: false }, 'mph')).toBe(
			'Waiting for GPS…'
		)
		expect(messageText(trip({ state: 'rerouting' }), cruise, 'mph')).toBe(
			'Off route\nRerouting…'
		)
	})
})

describe('debugText', () => {
	const limit = {
		limit: { kind: 'unknown' },
		road: null,
		status: 'no-match',
		at: 1_000
	} as const
	const map = { status: 'ok', frameMs: 412.3 } as const
	it('shows fix age, accuracy, limit status and map frame time', () => {
		const fix = { lat: 0, lon: 0, t: 4_200, accuracy: 5.2 }
		expect(
			debugText(
				{
					fix,
					limitSource: 'matching',
					limit,
					routeOffset: null,
					map,
					fake: false
				},
				5_000
			)
		).toBe('fix 0.8s ±5m  limit no road 4s  map 412ms')
		expect(
			debugText(
				{
					fix,
					limitSource: 'route',
					limit,
					routeOffset: 3.4,
					map,
					fake: true
				},
				5_000
			)
		).toBe('fix 0.8s ±5m  limit route  off 3m  map 412ms  FAKE')
	})
	it('copes without a fix', () => {
		expect(
			debugText({
				fix: null,
				limitSource: 'forced',
				limit,
				routeOffset: null,
				map: { status: 'idle', frameMs: null },
				fake: false
			})
		).toBe('fix -s ±?  limit forced  map waiting')
	})
	it('says why the map is missing', () => {
		expect(
			debugText({
				fix: null,
				limitSource: 'forced',
				limit,
				routeOffset: null,
				map: { status: 'offline', frameMs: 400 },
				fake: false
			})
		).toBe('fix -s ±?  limit forced  map offline')
	})
})
