import { describe, expect, it } from 'vitest'
import { buildMenu, clipBytes } from '../../src/glasses/menu'

describe('glasses menu', () => {
	const place = (i: number) => ({
		id: String(i),
		name: `Place ${i}`,
		query: 'x'
	})
	it('stays within 10 items with unique non-zero ids', () => {
		const m = buildMenu({
			active: false,
			places: Array.from({ length: 15 }, (_, i) => place(i)),
			routes: [],
			chosen: 0,
			stopsLeft: 0
		})
		expect(m).toHaveLength(10)
		expect(new Set(m.map((x) => x.id)).size).toBe(10)
		expect(m.every((x) => x.id > 0)).toBe(true)
		expect(m[9].action.type).toBe('save')
	})
	it('clips labels to 32 bytes without splitting characters', () => {
		const s = clipBytes('Go: Straße des 17. Juni, Charlottenburg')
		expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(32)
		expect(s.endsWith('…')).toBe(true)
		expect(clipBytes('Go: Home')).toBe('Go: Home')
	})
	it('puts Home and Office first, and offers to skip a stop', () => {
		const places = [
			place(1),
			{ ...place(2), name: 'Office', role: 'office' as const },
			{ ...place(3), name: 'Home', role: 'home' as const }
		]
		expect(
			buildMenu({
				active: false,
				places,
				routes: [],
				chosen: 0,
				stopsLeft: 0
			}).map((entry) => entry.label)
		).toEqual(['Go: Home', 'Go: Office', 'Go: Place 1', 'Save this spot'])
		expect(
			buildMenu({
				active: true,
				places,
				routes: [],
				chosen: 0,
				stopsLeft: 2
			}).map((entry) => entry.label)
		).toEqual(['Save this spot', 'Skip stop', 'End route'])
	})
	it('has steps and at most 3 other journeys on a transit trip', () => {
		const transit = {
			options: Array.from({ length: 4 }, () => ({
				legs: [],
				depart: 0,
				arrive: 0
			}))
		}
		const menu = buildMenu({
			active: true,
			places: [],
			routes: [],
			chosen: 0,
			stopsLeft: 0,
			transit
		})
		expect(menu.map((entry) => entry.action.type)).toEqual([
			'next-step',
			'previous-step',
			'new-options',
			'journey',
			'journey',
			'journey',
			'save',
			'end'
		])
		expect(menu.slice(0, 3).map((entry) => entry.label)).toEqual([
			'Next step',
			'Previous step',
			'New options'
		])
	})
	it('offers the other routes and an end item during a trip', () => {
		const route = (summary: string, duration: number) => ({
			summary,
			duration,
			distance: 0,
			coords: [],
			cumDistance: [],
			cumTime: [],
			limits: [],
			steps: [],
			stops: []
		})
		const menu = buildMenu({
			active: true,
			places: [place(1)],
			routes: [route('A', 60), route('B', 600)],
			chosen: 0,
			stopsLeft: 0
		})
		expect(menu.map((entry) => entry.label)).toEqual([
			'10 min via B',
			'Save this spot',
			'End route'
		])
		expect(menu[0].action).toEqual({ type: 'route', index: 1 })
	})
})
