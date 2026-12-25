import { describe, expect, it } from 'vitest'
import type { Phase, Warning } from '../../src/transit/follower'
import { isRide, parseJourneys } from '../../src/transit/journey'
import {
	countdown,
	journeyOption,
	journeyParts,
	optionLabel,
	transitMessage,
	transitPanel,
	transitStateText
} from '../../src/transit/text'
import bus from './fixtures/bus.json'
import change from './fixtures/change.json'
import train from './fixtures/train.json'

const NOW = Date.parse('2026-12-24T23:45:00Z')
/** the clock where the tests run */
const clock = (iso: string) => {
	const date = new Date(iso)
	return `${date.getHours()}:${String(date.getMinutes()).padStart(2, '0')}`
}
const status = (
	phase: Phase,
	legIndex: number,
	stopsLeft = 0,
	warning: Warning = ''
) => ({ phase, legIndex, stopsLeft, warning })
const onTrain = parseJourneys(train, NOW)[0]
const onBus = parseJourneys(bus, NOW)[0]
const changing = parseJourneys(change, NOW)[0]
const shown = (journey: typeof onTrain, ...args: Parameters<typeof status>) => {
	const panel = transitPanel(status(...args), journey, NOW)
	return [
		panel?.headline,
		panel?.detail,
		transitMessage(status(...args), journey, NOW)
	]
}

describe('what the glasses show', () => {
	const [leaves, arrives] = [
		clock('2026-12-24T23:56:00Z'),
		clock('2026-12-25T00:28:00Z')
	]

	it('names the next ride while walking', () => {
		expect(shown(onTrain, 'walk', 0)).toEqual([
			'Walk',
			'Central Station',
			`T1 ${leaves} sched\nPlatform 18`
		])
		expect(shown(onTrain, 'walk', 2)[2]).toBe('')
	})
	it('counts down while waiting, and says when a time is only scheduled', () => {
		expect(shown(onTrain, 'wait', 1)).toEqual([
			'T1  11 min',
			`${leaves} sched`,
			'Penrith via Parramatta\nPlatform 18'
		])
		expect(shown(onBus, 'wait', 1)).toEqual([
			'370  3 min',
			clock('2026-12-24T23:48:48Z'),
			'Coogee Beach\nStand C'
		])
	})
	it('says where to get off, one stop early', () => {
		expect(shown(onTrain, 'ride', 1, 5)).toEqual([
			'5 stops',
			`${arrives} sched`,
			'Get off at\nParramatta Station'
		])
		expect(shown(onTrain, 'ride', 1, 1)[0]).toBe('Next stop')
		expect(shown(changing, 'alight', 1)).toEqual([
			'Get off',
			'',
			'Central Station\nthen L2 Central Chalmers St…'
		])
	})
	it('offers a way out when something goes wrong', () => {
		expect(shown(onTrain, 'wait', 1, 0, 'missed-departure')[2]).toBe(
			'Missed it?\nMenu: New options'
		)
		expect(shown(onTrain, 'ride', 1, 1, 'missed-stop')[2]).toBe(
			'Missed your stop\nMenu: New options'
		)
		// On the way, where to get off matters more.
		expect(shown(changing, 'ride', 1, 2, 'change-at-risk')[2]).toBe(
			'Change at risk\nCentral Station'
		)
		const cancelled = structuredClone(onTrain)
		cancelled.legs.filter(isRide)[0].cancelled = true
		expect(shown(cancelled, 'wait', 1, 0, 'change-at-risk')).toEqual([
			'T1',
			'Cancelled',
			'T1 is cancelled\nMenu: New options'
		])
	})
	it('keeps to two lines that fit the box', () => {
		for (const journey of [onTrain, onBus, changing]) {
			journey.legs.forEach((leg, index) => {
				for (const phase of isRide(leg)
					? (['wait', 'ride', 'alight'] as const)
					: (['walk'] as const)) {
					const lines = transitMessage(
						status(phase, index, 2),
						journey,
						NOW
					).split('\n')
					expect(lines.length).toBeLessThanOrEqual(2)
					expect(
						Math.max(...lines.map((line) => line.length))
					).toBeLessThanOrEqual(28)
				}
			})
		}
	})
	it('explains itself without a journey', () => {
		const destination = { lat: 0, lon: 0, name: 'Home' }
		expect(
			transitStateText({ state: 'loading', destination, error: '' })
		).toBe('Home\nFinding a journey…')
		expect(
			transitStateText({
				state: 'failed',
				destination,
				error: 'Transit covers NSW only.'
			})
		).toBe('Home\nTransit covers NSW only.')
	})
	it('counts whole minutes', () => {
		expect(
			[59_000, 60_000, 119_000, -5].map((ms) => countdown(NOW + ms, NOW))
		).toEqual(['now', '1 min', '1 min', 'now'])
	})
})

describe('the vehicle on the panel', () => {
	const at = (phase: 'walk' | 'wait' | 'ride' | 'alight', legIndex: number) =>
		transitPanel(status(phase, legIndex, 3), onTrain, NOW)?.vehicle
	it('shows while waiting and riding only', () => {
		expect([at('wait', 1), at('ride', 1)]).toEqual(['train', 'train'])
		expect([at('walk', 0), at('alight', 1)]).toEqual([undefined, undefined])
	})
})

describe('what the phone lists', () => {
	it('sums up a journey', () => {
		expect(journeyOption(onTrain, NOW)).toMatchObject({
			summary: 'walk 3 · T1 · walk 7',
			status: 'sched'
		})
		expect(journeyOption(onBus, NOW).status).toBe('live')
		expect(journeyOption(onBus, NOW + 3 * 60_000).status).toBe('sched')
		expect(optionLabel(changing)).toBe(
			`${clock(new Date(changing.arrive).toISOString())} T2, L2`
		)
	})
	it('lists its parts', () => {
		expect(journeyParts(onTrain, NOW).map((part) => part.title)).toEqual([
			'Walk 3 min',
			'T1 to Penrith via Parramatta',
			'Walk 7 min'
		])
		expect(journeyParts(onTrain, NOW, 1)[0].detail).toBe(
			'Central Station, Platform 18 → Parramatta Station, 8 stops'
		)
		expect(journeyParts(changing, NOW)[2]).toMatchObject({
			title: 'Change'
		})
	})
	it('says how each part is travelled', () => {
		expect(journeyParts(onTrain, NOW).map((part) => part.mode)).toEqual([
			'walk',
			'train',
			'walk'
		])
		expect(
			journeyParts(changing, NOW)
				.slice(1, 4)
				.map((part) => part.mode)
		).toEqual(['train', 'walk', 'light-rail'])
	})
})
