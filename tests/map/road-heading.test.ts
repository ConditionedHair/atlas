import { describe, expect, it } from 'vitest'
import { toWorld } from '../../src/map/geometry'
import { roadHeading } from '../../src/map/road-heading'
import type { RoadKind, RoadTile } from '../../src/map/tiles'
import { M } from '../nav/fixtures'

const LAT = 40
const spot = (east: number, north: number) => ({
	lat: LAT + north * M,
	lon: (east * M) / Math.cos((LAT * Math.PI) / 180)
})
const road = (
	from: [number, number],
	to: [number, number],
	kind: RoadKind = 'minor'
) => ({ kind, points: [toWorld(spot(...from)), toWorld(spot(...to))] })
const tiles = (...roads: RoadTile['roads']): RoadTile[] => [{ key: 'a', roads }]

describe('roadHeading', () => {
	const northEast = road([-100, -100], [100, 100])

	it('takes the direction of the road, whichever way it was drawn', () => {
		expect(roadHeading(tiles(northEast), spot(3, 0), 55)).toBeCloseTo(45, 0)
		expect(roadHeading(tiles(northEast), spot(3, 0), 235)).toBeCloseTo(
			225,
			0
		)
		expect(
			roadHeading(tiles(road([100, 100], [-100, -100])), spot(3, 0), 55)
		).toBeCloseTo(45, 0)
	})
	it('stays on our road at a crossing', () => {
		const crossing = tiles(
			road([-100, 0], [100, 0]),
			road([4, -100], [4, 100])
		)
		expect(roadHeading(crossing, spot(0, 0), 10)).toBeCloseTo(0, 0)
	})
	it('keeps the heading away from roads and across them, and in a vehicle on paths', () => {
		expect(roadHeading(tiles(northEast), spot(80, 0), 50)).toBe(50)
		expect(roadHeading(tiles(northEast), spot(0, 0), 130)).toBe(130)
		expect(
			roadHeading(
				tiles(road([-100, -100], [100, 100], 'path')),
				spot(0, 0),
				50
			)
		).toBe(50)
		expect(roadHeading([], spot(0, 0), 50)).toBe(50)
	})
	it('follows paths on foot', () => {
		const path = tiles(road([-100, -100], [100, 100], 'path'))
		expect(roadHeading(path, spot(0, 0), 50, true)).toBeCloseTo(45, 0)
		expect(roadHeading(path, spot(0, 0), 230, true)).toBeCloseTo(225, 0)
	})
})
