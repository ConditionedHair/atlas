import { describe, expect, it } from 'vitest'
import {
  createProjection, routeAhead, tileKey, tilesInView, toWorld, worldTile, type MapView,
} from '../../src/map/geometry'
import { M, route } from '../nav/fixtures'

const SIZE = { width: 576, height: 144 }
const MARKER = { x: 288, y: 112 }
const view = (over: Partial<MapView> = {}): MapView => ({ centre: { lat: 0, lon: 0 }, heading: 0, metresPerPixel: 2, ...over })

/** where a spot `east` / `north` metres from the origin lands on the strip, to the pixel */
function project(east: number, north: number, over: Partial<MapView> = {}) {
  const { x, y } = createProjection(view(over), MARKER)(toWorld({ lat: north * M, lon: east * M }))
  return { x: Math.round(x), y: Math.round(y) }
}

describe('worldTile', () => {
  it('matches the slippy-map tile numbers', () => {
    expect(worldTile(toWorld({ lat: 40.758, lon: -73.9855 }), 14)).toEqual({ z: 14, x: 4824, y: 6157 })
    expect(worldTile(toWorld({ lat: 0, lon: 0 }), 1)).toEqual({ z: 1, x: 1, y: 1 })
  })
  it('wraps across the date line and stays inside at the poles', () => {
    expect(worldTile({ x: 1.01, y: 0.5 }, 3).x).toBe(0)
    expect(worldTile({ x: -0.01, y: 0.5 }, 3).x).toBe(7)
    expect(worldTile(toWorld({ lat: 90, lon: 0 }), 3).y).toBe(0)
    expect(worldTile(toWorld({ lat: -90, lon: 0 }), 3).y).toBe(7)
  })
})

describe('createProjection', () => {
  it('puts the position on the marker', () => {
    expect(project(0, 0, { heading: 123 })).toEqual(MARKER)
  })
  it('draws north up when heading north or when the heading is unknown', () => {
    for (const heading of [0, null]) {
      expect(project(0, 100, { heading })).toEqual({ x: 288, y: 62 })
      expect(project(100, 0, { heading })).toEqual({ x: 338, y: 112 })
    }
  })
  it('turns the map so the heading points up', () => {
    expect(project(100, 0, { heading: 90 })).toEqual({ x: 288, y: 62 }) // east is ahead
    expect(project(0, 100, { heading: 90 })).toEqual({ x: 238, y: 112 }) // north is on the left
    expect(project(0, -100, { heading: 180 })).toEqual({ x: 288, y: 62 })
  })
  it('keeps metres true away from the equator', () => {
    const centre = { lat: 60, lon: 10 }
    const { y } = createProjection(view({ centre }), MARKER)(toWorld({ lat: 60 + 100 * M, lon: 10 }))
    expect(y).toBeCloseTo(62, 0)
  })
  it('takes the short way round across the date line', () => {
    const { x } = createProjection(view({ centre: { lat: 0, lon: 180 - 50 * M } }), MARKER)(
      toWorld({ lat: 0, lon: -180 + 50 * M }),
    )
    expect(x).toBeCloseTo(338, 0)
  })
})

describe('tilesInView', () => {
  const tileMetres = 40075016 / 2 ** 14
  const middle = { lat: -0.5 * tileMetres * M, lon: 0.5 * tileMetres * M }
  it('needs one tile well inside it', () => {
    expect(tilesInView(view({ centre: middle, metresPerPixel: 1 }), MARKER, SIZE, 14)).toEqual([{ z: 14, x: 8192, y: 8192 }])
  })
  it('adds the neighbours the strip reaches into', () => {
    const keys = tilesInView(view(), MARKER, SIZE, 14).map(tileKey).sort()
    expect(keys).toEqual(['14/8191/8191', '14/8191/8192', '14/8192/8191', '14/8192/8192'])
  })
  it('follows the rotation', () => {
    // 600 m from the east edge: the wide strip reaches it heading north, not heading east.
    const centre = { lat: middle.lat, lon: (tileMetres - 600) * M }
    expect(tilesInView(view({ centre }), MARKER, SIZE, 14)).toHaveLength(2)
    expect(tilesInView(view({ centre, heading: 90 }), MARKER, SIZE, 14)).toHaveLength(1)
  })
})

describe('routeAhead', () => {
  it('starts at the current distance and leaves out what is behind', () => {
    const line = routeAhead(route(), 250, 10_000)
    expect(line[0].lat / M).toBeCloseTo(250, 0)
    expect(line[1].lat / M).toBeCloseTo(300, 0)
    expect(line).toHaveLength(19) // the start plus vertices 3..20
  })
  it('stops after the given distance', () => {
    const line = routeAhead(route(), 250, 300)
    expect(line.at(-1)?.lat).toBeCloseTo(600 * M, 6)
  })
  it('gives nothing to draw at the end', () => {
    const { distance } = route()
    expect(routeAhead(route(), distance, 1000).length).toBeLessThan(2)
  })
})
