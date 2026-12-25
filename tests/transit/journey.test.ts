import { describe, expect, it } from 'vitest'
import {
	earliestArrival,
	isRide,
	journeySummary,
	parseJourneys,
	type Journey,
	type RideLeg
} from '../../src/transit/journey'
import bus from './fixtures/bus.json'
import change from './fixtures/change.json'
import ferry from './fixtures/ferry.json'
import threeRides from './fixtures/three-rides.json'
import train from './fixtures/train.json'

const NOW = Date.parse('2026-12-24T23:45:00Z')
const rides = (journey: Journey) => journey.legs.filter(isRide)
const copy = <T>(value: T): T => structuredClone(value)

describe('parseJourneys', () => {
	it('reads a train: line, direction, platforms and times', () => {
		const [journey] = parseJourneys(train, NOW)
		expect(journey.legs.map((leg) => leg.kind)).toEqual([
			'walk',
			'ride',
			'walk'
		])
		const [ride] = rides(journey)
		expect(ride).toMatchObject({
			line: 'T1',
			mode: 'train',
			headsign: 'Penrith via Parramatta',
			cancelled: false
		})
		expect(ride.stops[0]).toMatchObject({
			name: 'Central Station',
			platform: 'Platform 18',
			stationId: '200060'
		})
		expect(ride.stops.at(-1)).toMatchObject({
			name: 'Parramatta Station',
			platform: 'Platform 4'
		})
		expect(ride.stops[0].depart?.planned).toBe(
			Date.parse('2026-12-24T23:56:00Z')
		)
	})
	it('leaves out stations the train passes without stopping', () => {
		const [ride] = rides(parseJourneys(train, NOW)[0])
		expect(train.journeys[0].legs[1].stopSequence).toHaveLength(16)
		expect(ride.stops).toHaveLength(9)
		expect(ride.stops.map((stop) => stop.name)).not.toContain(
			'Stanmore Station'
		)
	})
	it('takes a time for live only when the ride is monitored', () => {
		// TfNSW fills in an estimate for the others too, equal to the timetable.
		expect(
			train.journeys[0].legs[1].origin.departureTimeEstimated
		).toBeTruthy()
		expect(
			rides(parseJourneys(train, NOW)[0])[0].stops[0].depart?.live
		).toBeNull()
		expect(rides(parseJourneys(bus, NOW)[0])[0].stops[0].depart?.live).toBe(
			Date.parse('2026-12-24T23:48:48Z')
		)
	})
	it('separates the stop from its stand or wharf', () => {
		expect(rides(parseJourneys(bus, NOW)[0])[0].stops[0]).toMatchObject({
			name: 'Newtown Station, King St',
			platform: 'Stand C'
		})
		expect(rides(parseJourneys(ferry, NOW)[0])[0].stops[0]).toMatchObject({
			name: 'Circular Quay',
			platform: 'Wharf 2, Side A'
		})
		expect(rides(parseJourneys(bus, NOW)[0])[0].stops.at(-1)).toMatchObject(
			{ name: 'Arden St after Dolphin St', platform: '' }
		)
	})
	it('adds the walk between two rides', () => {
		const [journey] = parseJourneys(change, NOW)
		expect(journey.legs.map((leg) => leg.kind)).toEqual([
			'walk',
			'ride',
			'walk',
			'ride',
			'walk'
		])
		expect(journey.legs[2]).toMatchObject({ inStation: true, seconds: 180 })
		expect(rides(journey).map((ride) => [ride.line, ride.mode])).toEqual([
			['T2', 'train'],
			['L2', 'light-rail']
		])
		expect(rides(parseJourneys(threeRides, NOW)[0])).toHaveLength(3)
	})
	it('gives the times of the whole journey, walks included', () => {
		const [journey] = parseJourneys(bus, NOW)
		expect(journey.depart).toBeLessThan(
			rides(journey)[0].stops[0].depart!.live!
		)
		expect(journey.arrive).toBeGreaterThan(
			rides(journey)[0].stops.at(-1)!.arrive!.live!
		)
	})
	it('keeps a journey that is only a walk', () => {
		const walk = copy(train)
		walk.journeys[0].legs = walk.journeys[0].legs.slice(0, 1)
		const [journey] = parseJourneys(walk, NOW)
		expect(journey.legs).toHaveLength(1)
		expect(journey.arrive - journey.depart).toBe(180_000)
	})
	it('drops school and on-demand buses, and marks cancelled rides', () => {
		for (const productClass of [10, 11]) {
			const reply = copy(train)
			reply.journeys[0].legs[1].transportation.product.class =
				productClass
			expect(parseJourneys(reply, NOW)).toHaveLength(1)
		}
		const reply = copy(bus)
		reply.journeys[0].legs[1].realtimeStatus = ['TRIP_CANCELLED']
		expect(rides(parseJourneys(reply, NOW)[0])[0].cancelled).toBe(true)
	})
	it('never fails on junk', () => {
		for (const junk of [
			null,
			'x',
			{},
			{ journeys: null },
			{
				journeys: [
					null,
					{},
					{ legs: [] },
					{ legs: [{}] },
					{ legs: [{ transportation: { product: { class: 1 } } }] }
				]
			}
		]) {
			expect(parseJourneys(junk, NOW)).toEqual([])
		}
	})
})

describe('choosing', () => {
	it('finds the journey that arrives first, not a cancelled one', () => {
		const journey = (arrive: number, cancelled = false): Journey => ({
			legs: [{ kind: 'ride', cancelled } as RideLeg],
			depart: 0,
			arrive
		})
		expect(earliestArrival([journey(30), journey(20), journey(25)])).toBe(1)
		expect(
			earliestArrival([journey(30), journey(20, true), journey(25)])
		).toBe(2)
	})
	it('sums a journey up', () => {
		expect(journeySummary(parseJourneys(change, NOW)[0])).toBe(
			'walk 4 · T2 · L2 · walk 3'
		)
	})
})
