import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TileId } from '../../src/map/geometry'
import { TILE_LIMITS, TileStore, buildTileUrl, decodeRoads } from '../../src/map/tiles'
import { encodeTile } from './fixtures'

const tile = (x: number): TileId => ({ z: 14, x, y: 5 })
const street = { class: 'street', points: [[0, 0], [4096, 2048]] as [number, number][] }

function response(status: number, body: Uint8Array<ArrayBuffer> = encodeTile([street])): Response {
  return new Response(status === 200 ? body : '{"message":"x"}', { status })
}

/** Lets started requests finish. */
const settle = () => new Promise(resolve => setTimeout(resolve, 5))

describe('buildTileUrl', () => {
  it('uses the whitelisted host and the streets tileset', () => {
    expect(buildTileUrl({ z: 14, x: 1, y: 2 }, 'pk.x')).toBe(
      'https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/14/1/2.mvt?access_token=pk.x',
    )
  })
})

describe('decodeRoads', () => {
  it('places tile coordinates in the world', () => {
    const [road] = decodeRoads(encodeTile([street]), { z: 1, x: 1, y: 0 })
    expect(road.kind).toBe('minor')
    expect(road.points).toEqual([{ x: 0.5, y: 0 }, { x: 1, y: 0.25 }])
  })
  it('sorts classes into kinds, least important first', () => {
    const roads = ['motorway', 'service', 'primary', 'tertiary'].map(name => ({ ...street, class: name }))
    expect(decodeRoads(encodeTile(roads), tile(0)).map(road => road.kind)).toEqual(['path', 'minor', 'main', 'highway'])
  })
  it('leaves out rails, ferries, points, sidewalks and underground passages', () => {
    const skipped = [
      { ...street, class: 'major_rail' },
      { ...street, class: 'ferry' },
      { ...street, class: 'traffic_signals', geometryType: 1, points: [[5, 5]] as [number, number][] },
      { ...street, class: 'path', type: 'sidewalk' },
      { ...street, class: 'path', type: 'crossing' },
      { ...street, class: 'path', type: 'footway', structure: 'tunnel' },
    ]
    expect(decodeRoads(encodeTile(skipped), tile(0))).toEqual([])
  })
  it('gives no roads for a tile without a road layer', () => {
    expect(decodeRoads(encodeTile([street], 'water'), tile(0))).toEqual([])
  })
})

describe('TileStore', () => {
  beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => {}) })
  afterEach(() => { vi.restoreAllMocks() })

  const setup = (reply: () => Response | Promise<Response> = () => response(200)) => {
    const fetchFn = vi.fn<typeof fetch>(async () => reply())
    const onLoad = vi.fn()
    return { fetchFn, onLoad, store: new TileStore('pk.x', onLoad, fetchFn) }
  }

  it('fetches a tile once and then serves it from memory', async () => {
    const { store, fetchFn, onLoad } = setup()
    expect(store.load([tile(1)], 0)).toEqual([])
    store.load([tile(1)], 10) // still in flight
    await settle()
    expect(onLoad).toHaveBeenCalledTimes(1)
    expect(store.load([tile(1)], 1000)).toMatchObject([{ key: '14/1/5' }])
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('never asks without a token', () => {
    const fetchFn = vi.fn<typeof fetch>()
    const store = new TileStore(undefined, () => {}, fetchFn)
    expect(store.load([tile(1)], 0)).toEqual([])
    expect(fetchFn).not.toHaveBeenCalled()
    expect(store.status).toBe('no-token')
  })

  it('drops the least recently used tile when full', async () => {
    const { store, fetchFn } = setup()
    for (let x = 0; x < TILE_LIMITS.cached; x++) {
      store.load([tile(x)], x)
      await settle()
    }
    store.load([tile(0)], 100) // used again, so tile 1 is now the oldest
    store.load([tile(500)], 101)
    await settle()
    fetchFn.mockClear()
    expect(store.load([tile(0)], 102)).toHaveLength(1)
    expect(fetchFn).not.toHaveBeenCalled()
    store.load([tile(1)], 103)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })

  it('limits how many requests run at once', () => {
    const { store, fetchFn } = setup(() => new Promise(() => {}))
    store.load(Array.from({ length: 10 }, (_, x) => tile(x)), 0)
    expect(fetchFn).toHaveBeenCalledTimes(TILE_LIMITS.parallel)
  })

  it.each([
    ['offline', () => { throw new TypeError('Failed to fetch') }],
    ['error', () => response(429)],
    ['error', () => response(503)],
    ['error', () => response(200, new Uint8Array([255, 255, 255, 1, 2]))],
  ])('backs off after a failure (%s) and recovers', async (status, reply) => {
    const { store, fetchFn, onLoad } = setup(reply)
    store.load([tile(1), tile(2)], 0)
    await settle()
    expect(store.status).toBe(status)
    expect(onLoad).toHaveBeenCalledTimes(2) // so the reason can be shown
    fetchFn.mockClear()
    store.load([tile(1)], 4_000)
    expect(fetchFn).not.toHaveBeenCalled() // parallel failures count as one: still the first 5 s
    fetchFn.mockImplementation(async () => response(200))
    store.load([tile(1)], 5_000)
    await settle()
    expect(store.status).toBe('ok')
    expect(store.load([tile(1)], 5_100)).toHaveLength(1)
  })

  it.each([401, 403])('stops for good when the token is rejected (%i)', async code => {
    const { store, fetchFn } = setup(() => response(code))
    store.load([tile(1), tile(2)], 0)
    await settle()
    fetchFn.mockClear()
    store.load([tile(3)], 10_000_000)
    expect(fetchFn).not.toHaveBeenCalled()
    expect(store.status).toBe('auth')
    expect(console.warn).toHaveBeenCalledTimes(1)
  })

  it('remembers a tile that does not exist as empty', async () => {
    const { store, fetchFn, onLoad } = setup(() => response(404))
    store.load([tile(1)], 0)
    await settle()
    expect(store.load([tile(1)], 1)).toMatchObject([{ roads: [] }])
    expect(onLoad).toHaveBeenCalledTimes(1)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
})
