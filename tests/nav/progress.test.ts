import { describe, expect, it } from 'vitest'
import { parseDirections } from '../../src/nav/directions'
import { RouteTracker, isTrivial } from '../../src/nav/progress'
import { M, at, deadEndResponse, line, northLeg, route } from './fixtures'

describe('RouteTracker', () => {
	it('reports the next turn, street, limit and time left', () => {
		const p = new RouteTracker(route()).update(at(6, 700), 12, 0)
		expect(p.along).toBeCloseTo(700, 0)
		expect(p.offset).toBeCloseTo(6, 0)
		expect(p.next?.name).toBe('Second Ave')
		expect(p.toNext).toBeCloseTo(300, 0)
		expect(p.road).toBe('First St')
		expect(p.limit).toEqual({ kind: 'limit', value: 40, unit: 'km/h' })
		expect(p.remainingSeconds).toBeCloseTo(240 * 0.65, 0)
	})
	it('moves on to arrival after the turn', () => {
		const t = new RouteTracker(route())
		t.update(at(0, 950), 12, 0)
		const p = t.update(at(50, 1000), 12, 90)
		expect(p.next?.type).toBe('arrive')
		expect(p.limit.kind).toBe('unknown')
		expect(p.arrived).toBe(false)
		expect(t.update(at(400, 1000), 12, 90).toNext).toBeCloseTo(600, 0)
		t.update(at(700, 1000), 12, 90)
		expect(t.update(at(985, 1000), 12, 90).arrived).toBe(true)
	})
	it('knows the step after the next one', () => {
		const t = new RouteTracker(route())
		expect(t.update(at(0, 700), 12, 0).afterNext?.type).toBe('arrive')
		expect(t.update(at(50, 1000), 12, 90).afterNext).toBeNull()
	})
	it('looks past steps that need no action', () => {
		const turn = { name: '', instruction: '', type: 'turn' }
		const steps = [
			{ ...turn, modifier: 'left', at: 1000 },
			{ ...turn, type: 'new name', modifier: 'straight', at: 1050 },
			{ ...turn, modifier: 'right', at: 1100 }
		]
		const p = new RouteTracker({ ...route(), steps }).update(
			at(0, 700),
			12,
			0
		)
		expect(p.next?.modifier).toBe('left')
		expect(p.afterNext?.modifier).toBe('right')
	})
	it('needs three bad fixes to be off route, and recovers', () => {
		const t = new RouteTracker(route())
		t.update(at(0, 500), 12, 0)
		expect(t.update(at(80, 510), 12, 90).offRoute).toBe(false)
		expect(t.update(at(90, 510), 12, 90).offRoute).toBe(false)
		expect(t.update(at(100, 510), 12, 90).offRoute).toBe(true)
		expect(t.update(at(0, 520), 12, 0).offRoute).toBe(false)
	})
	it('allows for poor accuracy and ignores useless fixes', () => {
		const t = new RouteTracker(route())
		t.update(at(0, 500), 12, 0)
		for (let i = 0; i < 4; i++)
			expect(t.update(at(50, 510, 0, 60), 12, 0).offRoute).toBe(false)
		for (let i = 0; i < 4; i++)
			expect(t.update(at(900, 510, 0, 500), 12, 0).offRoute).toBe(false)
	})
	it('spots driving the wrong way', () => {
		const t = new RouteTracker(route())
		let p = t.update(at(0, 500), 12, 180)
		p = t.update(at(0, 490), 12, 180)
		p = t.update(at(0, 480), 12, 180)
		expect(p.offRoute).toBe(true)
	})
	it('does not jump ahead where the route comes back past itself', () => {
		const back = line(
			11,
			(i) => [10 * M, (10 - i) * 100 * M] as [number, number]
		)
		const all = [...northLeg, ...back]
		const [r] = parseDirections({
			code: 'Ok',
			routes: [
				{
					duration: 100,
					geometry: { coordinates: all },
					legs: [{ steps: [] }]
				}
			]
		})
		const t = new RouteTracker(r)
		t.update(at(0, 100), 10, 0)
		expect(t.update(at(8, 200), 10, 0).along).toBeCloseTo(200, 0)
	})
	it('passes a stop at a dead end and follows the way back', () => {
		const [r] = parseDirections(deadEndResponse)
		const t = new RouteTracker(r)
		t.update(at(0, 900), 10, 0)
		expect(t.leg).toBe(0)
		const p = t.update(at(0, 985), 10, 0)
		expect(t.leg).toBe(1)
		expect(p.arrived).toBe(false)
		for (const n of [900, 800, 700, 600]) t.update(at(0, n), 10, 180)
		expect(t.progress?.along).toBeCloseTo(1400, 0)
		expect(t.progress?.offRoute).toBe(false)
	})
	it('does not count the end of the route as reached before its stop', () => {
		const t = new RouteTracker(parseDirections(deadEndResponse)[0])
		for (let i = 0; i < 4; i++)
			expect(t.update(at(0, 5), 0, null).arrived).toBe(false)
		expect(t.progress?.along).toBeCloseTo(5, 0)
	})
	it('skips steps that need no action', () => {
		const s = { name: '', instruction: '', at: 0 }
		expect(
			isTrivial({ ...s, type: 'new name', modifier: 'straight' })
		).toBe(true)
		expect(isTrivial({ ...s, type: 'continue', modifier: 'left' })).toBe(
			false
		)
		expect(isTrivial({ ...s, type: 'turn', modifier: 'straight' })).toBe(
			false
		)
	})
})
