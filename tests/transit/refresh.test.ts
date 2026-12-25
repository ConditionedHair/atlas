import { describe, expect, it } from 'vitest'
import {
	best,
	isRide,
	parseJourneys,
	type Journey,
	type RideLeg
} from '../../src/transit/journey'
import {
	changeAtRisk,
	isLive,
	mergeTimes,
	refreshRequest
} from '../../src/transit/refresh'
import bus from './fixtures/bus.json'
import change from './fixtures/change.json'
import train from './fixtures/train.json'

const NOW = Date.parse('2026-12-24T23:45:00Z')
const MINUTE = 60_000
const rides = (journey: Journey) => journey.legs.filter(isRide)
/** the same journey, every ride `minutes` late and freshly tracked */
const late = (
	journey: Journey,
	minutes: number[],
	now = NOW + MINUTE
): Journey => {
	const fresh = structuredClone(journey)
	rides(fresh).forEach((ride, index) => {
		ride.updatedAt = now
		for (const stop of ride.stops) {
			for (const time of [stop.arrive, stop.depart])
				if (time) time.live = time.planned + minutes[index] * MINUTE
		}
	})
	return fresh
}

describe('refreshing times', () => {
	const journey = parseJourneys(change, NOW)[0]

	it('asks from the station of the ride, just before it was due', () => {
		const to = { lat: 1, lon: 2 }
		const planned = rides(journey)[1].stops[0].depart!.planned
		expect(refreshRequest(journey, 2, to)).toEqual({
			from: { stop: '200060' },
			to,
			at: planned - MINUTE
		})
		expect(refreshRequest(journey, 4, to)).toBeNull()
	})
	it('gives each ride its own times', () => {
		const merged = mergeTimes(journey, [late(journey, [2, 5])])
		const delays = rides(merged).map(
			(ride) =>
				(best(ride.stops[0].depart!) - ride.stops[0].depart!.planned) /
				MINUTE
		)
		expect(delays).toEqual([2, 5])
		expect(merged.arrive - journey.arrive).toBeGreaterThan(0)
	})
	it('tells two rides of one line apart, with and without trip IDs', () => {
		const twice = structuredClone(parseJourneys(train, NOW))
		for (const ids of [
			['a', 'b'],
			['a', 'a'],
			['', '']
		]) {
			twice.forEach((one, index) => {
				rides(one)[0].tripId = ids[index]
			})
			const merged = mergeTimes(twice[1], [
				late(twice[0], [9]),
				late(twice[1], [4])
			])
			expect(
				best(rides(merged)[0].stops[0].depart!) -
					rides(merged)[0].stops[0].depart!.planned
			).toBe(4 * MINUTE)
		}
	})
	it('keeps the times of a ride that is not in the reply', () => {
		expect(mergeTimes(journey, parseJourneys(train, NOW)).legs).toEqual(
			journey.legs
		)
	})
	it('takes over a new platform and a cancellation', () => {
		const fresh = late(journey, [0, 0])
		rides(fresh)[0].stops[0].platform = 'Platform 2'
		rides(fresh)[1].cancelled = true
		const merged = rides(mergeTimes(journey, [fresh]))
		expect(merged[0].stops[0].platform).toBe('Platform 2')
		expect(merged[1].cancelled).toBe(true)
	})
	it('stops calling a time live after 3 minutes', () => {
		const [ride] = rides(parseJourneys(bus, NOW)[0])
		expect(isLive(ride.stops[0].depart, ride, NOW + 2 * MINUTE)).toBe(true)
		expect(isLive(ride.stops[0].depart, ride, NOW + 3 * MINUTE)).toBe(false)
	})
})

describe('changeAtRisk', () => {
	const journey = parseJourneys(change, NOW)[0]
	it('is fine as planned, and at risk when the first ride is late', () => {
		expect(changeAtRisk(journey, 0)).toBeNull()
		const risky = changeAtRisk(late(journey, [15, 0]), 0) as RideLeg
		expect(risky.line).toBe('L2')
	})
	it('sees a cancelled ride', () => {
		const cancelled = structuredClone(journey)
		rides(cancelled)[0].cancelled = true
		expect(changeAtRisk(cancelled, 0)?.line).toBe('T2')
	})
})
