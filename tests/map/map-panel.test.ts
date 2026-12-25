import { describe, expect, it, vi } from 'vitest'
import { MapPanel, type MapInput } from '../../src/map/map-panel'
import { SCALES } from '../../src/map/scale'
import { route } from '../nav/fixtures'
import { encodeTile } from './fixtures'

const input = (over: Partial<MapInput> = {}): MapInput => ({
	position: { lat: 0.005, lon: 0.005 },
	speed: 0,
	heading: null,
	route: null,
	along: 0,
	...over
})
const settle = () => new Promise((resolve) => setTimeout(resolve, 5))
const street = encodeTile([
	{
		class: 'street',
		points: [
			[0, 0],
			[4096, 4096]
		]
	}
])

describe('MapPanel', () => {
	it('shows the roads around the position once they are loaded', async () => {
		const strip = new MapPanel(
			'pk.x',
			() => {},
			async () => new Response(street)
		)
		expect(strip.frame(input(), 0)).toMatchObject({ tiles: [], notice: '' })
		await settle()
		const { tiles, view } = strip.frame(input(), 1)
		expect(tiles.length).toBeGreaterThan(0)
		expect(view).toEqual({
			centre: { lat: 0.005, lon: 0.005 },
			heading: null,
			metresPerPixel: SCALES[0].metresPerPixel
		})
	})

	it('passes the heading, route and speed on', () => {
		const strip = new MapPanel(
			'pk.x',
			() => {},
			() => new Promise(() => {})
		)
		const active = route()
		expect(
			strip.frame(
				input({ heading: 80, speed: 14, route: active, along: 50 }),
				0
			)
		).toMatchObject({
			view: { heading: 80, metresPerPixel: SCALES[1].metresPerPixel },
			route: active,
			along: 50
		})
	})

	it('says why there is no map', async () => {
		expect(new MapPanel(undefined, () => {}).frame(input(), 0).notice).toBe(
			'No map:\nno Mapbox token'
		)

		vi.spyOn(console, 'warn').mockImplementation(() => {})
		const rejected = new MapPanel(
			'pk.x',
			() => {},
			async () => new Response('', { status: 401 })
		)
		rejected.frame(input(), 0)
		await settle()
		expect(rejected.frame(input(), 1).notice).toBe(
			'No map:\ntoken rejected'
		)
	})

	it('keeps showing cached roads without a notice when the connection drops', async () => {
		const fetchFn = vi.fn<typeof fetch>(async () => new Response(street))
		const strip = new MapPanel('pk.x', () => {}, fetchFn)
		strip.frame(input(), 0)
		await settle()
		fetchFn.mockRejectedValue(new TypeError('Failed to fetch'))
		const edge = { lat: 0.005, lon: 0.0215 } // the next tile east comes into view
		strip.frame(input({ position: edge }), 1)
		await settle()
		expect(strip.status).toBe('offline')
		expect(strip.frame(input({ position: edge }), 2)).toMatchObject({
			notice: '',
			tiles: [{}]
		})
		expect(
			strip.frame(input({ position: { lat: 10, lon: 10 } }), 3).notice
		).toBe('Map offline')
	})
})
