import { describe, expect, it } from 'vitest'
import { TurnApproach, closeFollowing, isNow } from '../../src/nav/approach'
import type { Step } from '../../src/nav/directions'

const step = (at: number, type = 'turn'): Step => ({
	type,
	name: '',
	instruction: '',
	at
})

describe('TurnApproach', () => {
	it('is near 10 seconds ahead, and never under 30 m', () => {
		expect(new TurnApproach().isNear(step(500), 139, 14)).toBe(true)
		expect(new TurnApproach().isNear(step(500), 141, 14)).toBe(false)
		expect(new TurnApproach().isNear(step(500), 30, 1)).toBe(true)
		expect(new TurnApproach().isNear(null, 0, 14)).toBe(false)
	})
	it('stays near when stopping, until the step changes', () => {
		const approach = new TurnApproach()
		const turn = step(500)
		approach.isNear(turn, 100, 14)
		expect(approach.isNear(turn, 80, 0)).toBe(true)
		expect(approach.isNear(step(900), 400, 14)).toBe(false)
	})
})

describe('isNow', () => {
	it('starts 2 seconds ahead, and never under 15 m', () => {
		expect(isNow(27, 14)).toBe(true)
		expect(isNow(29, 14)).toBe(false)
		expect(isNow(14, 0)).toBe(true)
		expect(isNow(15, 0)).toBe(false)
	})
})

describe('closeFollowing', () => {
	it('gives the following step only when it comes soon', () => {
		const next = step(500)
		expect(closeFollowing(next, step(650), 'driving-traffic')?.at).toBe(650)
		expect(closeFollowing(next, step(651), 'driving-traffic')).toBeNull()
		expect(closeFollowing(next, step(580), 'cycling')?.at).toBe(580)
		expect(closeFollowing(next, step(581), 'cycling')).toBeNull()
		expect(closeFollowing(next, step(540), 'walking')?.at).toBe(540)
		expect(closeFollowing(next, step(541), 'walking')).toBeNull()
	})
	it('gives nothing after a stop or the destination', () => {
		expect(
			closeFollowing(step(500, 'arrive'), step(520), 'walking')
		).toBeNull()
	})
})
