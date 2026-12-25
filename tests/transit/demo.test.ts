import { describe, expect, it } from 'vitest'
import { MotionTracker } from '../../src/location/motion'
import { DEMO_RELAY, demoPosition, demoReply } from '../../src/transit/demo'
import { parseJourneys } from '../../src/transit/journey'
import { TransitTrip } from '../../src/transit/trip'
import { okResponse } from '../nav/fixtures'

describe('?fake=transit', () => {
	it('goes from the door to the destination, through a tunnel and a change', async () => {
		const start = Date.parse('2026-12-24T23:45:00Z')
		const [journey] = parseJourneys(demoReply(start), start)
		const fetchFn: typeof fetch = async (url) =>
			new Response(
				JSON.stringify(
					String(url).startsWith(DEMO_RELAY.url)
						? demoReply(start)
						: okResponse
				)
			)
		const trip = new TransitTrip(DEMO_RELAY, 'pk.x', () => {}, fetchFn)
		const motion = new MotionTracker()
		await trip.start({ lat: 0, lon: 0, name: 'End' }, journey, start)
		const seen: string[] = []
		const warnings = new Set<string>()
		let gap = 0
		for (
			let second = 0;
			second < 700 && trip.state !== 'arrived';
			second++
		) {
			const now = start + second * 1000
			const position = demoPosition(journey, now)
			if (position) {
				const fix = { ...position, t: now, accuracy: 5 }
				await trip.onFix(fix, motion.update(fix), now)
			} else gap++
			await trip.tick(now)
			const { phase, legIndex, stopsLeft, warning } = trip.status!
			const step = `${legIndex} ${phase}${phase === 'ride' ? ` ${stopsLeft}` : ''}`
			if (seen.at(-1) !== step) seen.push(step)
			warnings.add(warning)
		}
		expect(gap).toBe(70)
		expect(seen).toEqual([
			'0 walk',
			'1 wait',
			'1 ride 4',
			'1 ride 3',
			'1 ride 2',
			'1 ride 1',
			'3 wait',
			'3 ride 2',
			'3 ride 1',
			'4 walk',
			'4 arrived'
		])
		expect([...warnings]).toEqual([''])
	})

	// A locked phone may get few fixes. Over 15 s apart, the shared speed no longer changes.
	it.each([8, 16, 20])(
		'gets there with a GPS fix only every %i seconds',
		async (seconds) => {
			const start = Date.parse('2026-12-24T23:45:00Z')
			const [journey] = parseJourneys(demoReply(start), start)
			const fetchFn: typeof fetch = async (url) =>
				new Response(
					JSON.stringify(
						String(url).startsWith(DEMO_RELAY.url)
							? demoReply(start)
							: okResponse
					)
				)
			const trip = new TransitTrip(DEMO_RELAY, 'pk.x', () => {}, fetchFn)
			const motion = new MotionTracker()
			await trip.start({ lat: 0, lon: 0, name: 'End' }, journey, start)
			const legs = new Set<string>()
			const warnings = new Set<string>()
			for (
				let second = 0;
				second < 700 && trip.state !== 'arrived';
				second++
			) {
				const now = start + second * 1000
				const position =
					second % seconds === 0 ? demoPosition(journey, now) : null
				if (position) {
					const fix = { ...position, t: now, accuracy: 5 }
					await trip.onFix(fix, motion.update(fix), now)
				}
				await trip.tick(now)
				legs.add(`${trip.status!.legIndex} ${trip.status!.phase}`)
				warnings.add(trip.status!.warning)
			}
			expect([...legs]).toEqual([
				'0 walk',
				'1 wait',
				'1 ride',
				'3 wait',
				'3 ride',
				'4 walk',
				'4 arrived'
			])
			expect([...warnings]).toEqual([''])
		}
	)
})
