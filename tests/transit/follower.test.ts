import { beforeEach, describe, expect, it } from 'vitest'
import { METRES_PER_DEGREE } from '../../src/location/geo'
import { TransitFollower } from '../../src/transit/follower'
import type {
	Journey,
	RideLeg,
	TransitStop,
	WalkLeg
} from '../../src/transit/journey'

// Everything lies on one line going north from the equator; places are metres along it.
const MINUTE = 60_000
const place = (north: number, east = 0) => ({
	lat: north / METRES_PER_DEGREE,
	lon: east / METRES_PER_DEGREE
})
const time = (minutes: number) => ({ planned: minutes * MINUTE, live: null })
const stop = (
	north: number,
	minutes: number,
	stationId = `s${north}`
): TransitStop => ({
	...place(north),
	name: `Stop ${north}`,
	platform: '',
	stationId,
	arrive: time(minutes),
	depart: time(minutes)
})
const walk = (
	from: TransitStop,
	to: TransitStop,
	inStation = false
): WalkLeg => ({
	kind: 'walk',
	from,
	to,
	coords: [],
	seconds: 120,
	metres: 400,
	inStation
})
const ride = (stops: TransitStop[], line: string): RideLeg => ({
	kind: 'ride',
	line,
	mode: 'train',
	headsign: 'North',
	tripId: line,
	stops,
	cancelled: false,
	updatedAt: 0,
	coords: Array.from(
		{
			length:
				((stops.at(-1)!.lat - stops[0].lat) * METRES_PER_DEGREE) / 100 +
				1
		},
		(_, i) => place(stops[0].lat * METRES_PER_DEGREE + i * 100)
	)
})
/** walk 500 m, ride 3 stops, change in the station, ride 2 stops, walk 400 m */
const makeJourney = (): Journey => {
	const first = ride(
		[stop(500, 10), stop(2000, 12), stop(4000, 14), stop(6000, 16)],
		'A'
	)
	const second = ride([stop(6000, 20), stop(8000, 22), stop(10_000, 24)], 'B')
	const home = stop(10_400, 28)
	return {
		legs: [
			walk(stop(0, 5), first.stops[0]),
			first,
			walk(first.stops[3], second.stops[0], true),
			second,
			walk(second.stops[2], home)
		],
		depart: 0,
		arrive: 28 * MINUTE
	}
}

describe('TransitFollower', () => {
	let follower: TransitFollower
	let journey: Journey
	let tick = 0
	beforeEach(() => {
		journey = makeJourney()
		follower = new TransitFollower(journey, 0)
		tick = 0
	})

	const see = (minutes: number, north: number, speed: number, east = 0) =>
		follower.update({
			fix: { ...place(north, east), t: ++tick, accuracy: 5 },
			fixAgeMs: 0,
			speed,
			heading: 0,
			now: minutes * MINUTE
		})
	const seeTwice = (
		minutes: number,
		north: number,
		speed: number,
		east = 0
	) => {
		see(minutes, north, speed, east)
		return see(minutes, north + 20, speed, east)
	}
	const blind = (minutes: number) =>
		follower.update({
			fix: null,
			fixAgeMs: Infinity,
			speed: 0,
			heading: null,
			now: minutes * MINUTE
		})

	it('follows the whole trip by GPS', () => {
		expect(see(5, 100, 1.4)).toMatchObject({ phase: 'walk', legIndex: 0 })
		expect(see(9, 450, 1.4)).toMatchObject({ phase: 'wait', legIndex: 1 })
		expect(seeTwice(10.5, 700, 15)).toMatchObject({
			phase: 'ride',
			stopsLeft: 3
		})
		expect(see(11, 1500, 20).stopsLeft).toBe(3)
		expect(see(12.5, 2500, 20).stopsLeft).toBe(2)
		expect(see(14.5, 4500, 20)).toMatchObject({
			phase: 'ride',
			stopsLeft: 1
		})
		expect(seeTwice(16, 5960, 0.5)).toMatchObject({
			phase: 'wait',
			legIndex: 3
		})
		expect(seeTwice(20.5, 6300, 15)).toMatchObject({
			phase: 'ride',
			legIndex: 3,
			stopsLeft: 2
		})
		expect(seeTwice(24, 9960, 1)).toMatchObject({
			phase: 'walk',
			legIndex: 4
		})
		expect(seeTwice(28, 10_380, 1).phase).toBe('arrived')
	})
	it('goes by the times without GPS', () => {
		see(9, 380, 1.4)
		expect(blind(9.2).phase).toBe('walk')
		expect(blind(9.6)).toMatchObject({ phase: 'wait', legIndex: 1 })
		expect(blind(9.9).phase).toBe('wait')
		expect(blind(10.1)).toMatchObject({ phase: 'ride', stopsLeft: 3 })
		expect(blind(12.1).stopsLeft).toBe(2)
		expect(blind(14.1).stopsLeft).toBe(1)
		expect(blind(16.1)).toMatchObject({ phase: 'alight', legIndex: 1 })
		expect(blind(19).phase).toBe('alight')
		expect(blind(20.1)).toMatchObject({
			phase: 'ride',
			legIndex: 3,
			stopsLeft: 2
		})
	})
	it('waits for a late train by its live time', () => {
		see(9, 480, 0)
		for (const each of (journey.legs[1] as RideLeg).stops) {
			each.arrive!.live = each.arrive!.planned + 5 * MINUTE
			each.depart!.live = each.depart!.planned + 5 * MINUTE
		}
		expect(blind(12).phase).toBe('wait')
		expect(blind(15.1).phase).toBe('ride')
	})
	it('does not take GPS lost far from the stop for being at it', () => {
		see(6, 100, 1.4)
		expect(blind(9).phase).toBe('walk')
	})
	it('ignores a single stray fix', () => {
		see(9, 480, 0)
		see(9.1, 3000, 20)
		expect(see(9.2, 490, 0).phase).toBe('wait')
		seeTwice(10.5, 700, 15)
		see(11, 5990, 0)
		expect(see(11.1, 1300, 20)).toMatchObject({
			phase: 'ride',
			legIndex: 1,
			stopsLeft: 3
		})
	})
	it('counts a fix once, however often the clock asks', () => {
		see(9, 480, 0)
		const input = {
			fix: { ...place(3000), t: 99, accuracy: 5 },
			fixAgeMs: 0,
			speed: 20,
			heading: 0
		}
		follower.update({ ...input, now: 9.1 * MINUTE })
		expect(follower.update({ ...input, now: 9.12 * MINUTE }).phase).toBe(
			'wait'
		)
	})
	it('notices boarding without having been seen at the stop', () => {
		see(9.5, 300, 3)
		expect(seeTwice(10.5, 900, 15)).toMatchObject({
			phase: 'ride',
			legIndex: 1
		})
	})
	it('does not leave the train at a red signal before the station', () => {
		seeTwice(10.5, 700, 15)
		expect(seeTwice(15, 5700, 0)).toMatchObject({
			phase: 'ride',
			stopsLeft: 1
		})
	})
	it('warns about a missed departure and a missed stop', () => {
		expect(see(9, 480, 0).warning).toBe('')
		expect(see(11.5, 480, 0).warning).toBe('')
		expect(see(12.1, 480, 0).warning).toBe('missed-departure')
		seeTwice(12.5, 700, 15)
		expect(see(14, 5950, 20).warning).toBe('')
		expect(seeTwice(16, 6500, 20).warning).toBe('missed-stop')
	})
	it('warns when a change no longer works, but not about the train we are on', () => {
		seeTwice(10.5, 700, 15)
		const [first, second] = [journey.legs[1], journey.legs[3]] as RideLeg[]
		first.cancelled = true
		expect(see(11, 1500, 20).warning).toBe('')
		first.stops[3].arrive!.live = 19 * MINUTE
		expect(see(11, 1520, 20).warning).toBe('change-at-risk')
		first.stops[3].arrive!.live = null
		second.cancelled = true
		expect(see(11, 1540, 20).warning).toBe('change-at-risk')
	})
	it('steps by hand and goes on by itself from there', () => {
		const phases = () => [follower.status.legIndex, follower.status.phase]
		follower.next(0)
		expect(phases()).toEqual([1, 'wait'])
		follower.next(0)
		expect(phases()).toEqual([1, 'ride'])
		follower.next(0)
		expect(phases()).toEqual([3, 'wait'])
		follower.previous(0)
		expect(phases()).toEqual([1, 'ride'])
		follower.previous(0)
		expect(phases()).toEqual([1, 'wait'])
		follower.previous(0)
		expect(phases()).toEqual([0, 'walk'])
		follower.previous(0)
		expect(phases()).toEqual([0, 'walk'])
		expect(see(0.5, 480, 0).phase).toBe('walk') // left alone at first
		expect(see(1.1, 480, 0).phase).toBe('wait')
		for (let i = 0; i < 9; i++) follower.next(0)
		expect(follower.status.phase).toBe('arrived')
	})
})
