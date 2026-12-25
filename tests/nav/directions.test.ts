import { describe, expect, it } from 'vitest'
import { buildDirectionsUrl, parseDirections } from '../../src/nav/directions'
import { route, stopResponse } from './fixtures'

describe('directions', () => {
	it('builds a driving URL with a start bearing', () => {
		const u = new URL(
			buildDirectionsUrl(
				{
					from: { lat: 1, lon: 2 },
					points: [{ lat: 3, lon: 4 }],
					profile: 'driving-traffic',
					heading: 359.7,
					alternatives: true
				},
				'pk.x'
			)
		)
		expect(decodeURIComponent(u.pathname)).toBe(
			'/directions/v5/mapbox/driving-traffic/2.000000,1.000000;4.000000,3.000000'
		)
		expect(u.searchParams.get('bearings')).toBe('0,60;')
		expect(u.searchParams.get('annotations')).toContain('maxspeed')
		expect(u.searchParams.get('overview')).toBe('full')
	})
	it('leaves maxspeed and bearings out for walking without a heading', () => {
		const u = new URL(
			buildDirectionsUrl(
				{
					from: { lat: 1, lon: 2 },
					points: [{ lat: 3, lon: 4 }],
					profile: 'walking',
					heading: null
				},
				'pk.x'
			)
		)
		expect(u.searchParams.get('annotations')).toBe('distance,duration')
		expect(u.searchParams.has('bearings')).toBe(false)
	})
	it('places each step along the route', () => {
		const r = route()
		expect(r.steps.map((s) => Math.round(s.at))).toEqual([0, 1000, 2000])
		expect(r.distance).toBeCloseTo(2000, 0)
		expect(r.limits).toHaveLength(20)
	})
	it('puts stops between start and destination, with a bearing entry for each', () => {
		const points = [
			{ lat: 3, lon: 4 },
			{ lat: 5, lon: 6 }
		]
		const u = new URL(
			buildDirectionsUrl(
				{
					from: { lat: 1, lon: 2 },
					points,
					profile: 'cycling',
					heading: 90
				},
				'pk.x'
			)
		)
		expect(decodeURIComponent(u.pathname)).toMatch(
			/2\.0+,1\.0+;4\.0+,3\.0+;6\.0+,5\.0+$/
		)
		expect(u.searchParams.get('bearings')).toBe('90,60;;')
	})
	it('joins the legs of a route with stops', () => {
		const [r] = parseDirections(stopResponse)
		expect(r.stops.map(Math.round)).toEqual([1000])
		expect(r.steps.map((s) => [s.type, Math.round(s.at)])).toEqual([
			['depart', 0],
			['arrive', 1000],
			['depart', 1000],
			['arrive', 2000]
		])
		expect(r.limits).toHaveLength(20)
		expect(r.limits[15]).toEqual({ kind: 'limit', value: 50, unit: 'km/h' })
		expect(r.cumTime.at(-1)).toBe(200)
	})
	it('returns no routes for errors and junk', () => {
		expect(parseDirections({ code: 'NoRoute', routes: [] })).toEqual([])
		expect(parseDirections(null)).toEqual([])
		expect(parseDirections({ code: 'Ok', routes: [{}] })).toEqual([])
	})
})
