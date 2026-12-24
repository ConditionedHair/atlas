import { describe, expect, it, vi } from 'vitest'
import { buildDirectionsUrl, parseDirections } from './directions'
import { Navigator } from './navigator'
import { buildSearchUrl, makePlace, parseLatLon, parsePlaces, parseSearch, resolvePlace, search } from './places'
import { RouteTracker, isTrivial } from './progress'

// 1 km north, then 1 km east, near the equator; a vertex every 100 m.
const M = 1 / 111195
const line = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => f(i))
const northLeg = line(11, i => [0, i * 100 * M]) // [lon, lat]
const eastLeg = line(11, i => [i * 100 * M, 1000 * M])
const coords = [...northLeg, ...eastLeg.slice(1)]
const rawRoute = (over: object = {}) => ({
  duration: 240, distance: 2000, geometry: { coordinates: coords },
  legs: [{
    summary: 'First St, Second Ave',
    annotation: {
      duration: Array(20).fill(10),
      maxspeed: [...Array(10).fill({ speed: 40, unit: 'km/h' }), ...Array(10).fill({ unknown: true })],
    },
    steps: [
      { name: 'First St', geometry: { coordinates: northLeg }, maneuver: { type: 'depart', instruction: 'Drive north.' } },
      { name: 'Second Ave', geometry: { coordinates: eastLeg }, maneuver: { type: 'turn', modifier: 'right', instruction: 'Turn right.' } },
      { name: 'Second Ave', geometry: { coordinates: [coords[20], coords[20]] }, maneuver: { type: 'arrive', instruction: 'Arrived.' } },
    ],
  }],
  ...over,
})
const ok = { code: 'Ok', routes: [rawRoute(), rawRoute({ duration: 300 })] }
const route = () => parseDirections(ok)[0]
const at = (e: number, n: number, t = 0, accuracy = 5) => ({ lat: n * M, lon: e * M, t, accuracy })

describe('directions', () => {
  it('builds a driving URL with a start bearing', () => {
    const u = new URL(buildDirectionsUrl({ from: { lat: 1, lon: 2 }, to: { lat: 3, lon: 4 }, profile: 'driving-traffic', heading: 359.7, alternatives: true }, 'pk.x'))
    expect(decodeURIComponent(u.pathname)).toBe('/directions/v5/mapbox/driving-traffic/2.000000,1.000000;4.000000,3.000000')
    expect(u.searchParams.get('bearings')).toBe('0,60;')
    expect(u.searchParams.get('annotations')).toContain('maxspeed')
    expect(u.searchParams.get('overview')).toBe('full')
  })
  it('leaves maxspeed and bearings out for walking without a heading', () => {
    const u = new URL(buildDirectionsUrl({ from: { lat: 1, lon: 2 }, to: { lat: 3, lon: 4 }, profile: 'walking', heading: null }, 'pk.x'))
    expect(u.searchParams.get('annotations')).toBe('distance,duration')
    expect(u.searchParams.has('bearings')).toBe(false)
  })
  it('places each step along the route', () => {
    const r = route()
    expect(r.steps.map(s => Math.round(s.at))).toEqual([0, 1000, 2000])
    expect(r.distance).toBeCloseTo(2000, 0)
    expect(r.limits).toHaveLength(20)
  })
  it('returns no routes for errors and junk', () => {
    expect(parseDirections({ code: 'NoRoute', routes: [] })).toEqual([])
    expect(parseDirections(null)).toEqual([])
    expect(parseDirections({ code: 'Ok', routes: [{}] })).toEqual([])
  })
})

describe('RouteTracker', () => {
  it('reports the next turn, street, limit and time left', () => {
    const p = new RouteTracker(route()).update(at(6, 700), 12, 0)
    expect(p.along).toBeCloseTo(700, 0)
    expect(p.offset).toBeCloseTo(6, 0)
    expect(p.next?.name).toBe('Second Ave')
    expect(p.toNext).toBeCloseTo(300, 0)
    expect(p.road).toBe('First St')
    expect(p.limit).toEqual({ kind: 'limit', value: 40, unit: 'km/h' })
    expect(p.remainingS).toBeCloseTo(240 * 0.65, 0)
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
    for (let i = 0; i < 4; i++) expect(t.update(at(50, 510, 0, 60), 12, 0).offRoute).toBe(false)
    for (let i = 0; i < 4; i++) expect(t.update(at(900, 510, 0, 500), 12, 0).offRoute).toBe(false)
  })
  it('spots driving the wrong way', () => {
    const t = new RouteTracker(route())
    let p = t.update(at(0, 500), 12, 180)
    p = t.update(at(0, 490), 12, 180)
    p = t.update(at(0, 480), 12, 180)
    expect(p.offRoute).toBe(true)
  })
  it('does not jump ahead where the route comes back past itself', () => {
    // Out 1 km north and straight back 10 m to the side.
    const back = line(11, i => [10 * M, (10 - i) * 100 * M] as [number, number])
    const all = [...northLeg, ...back]
    const [r] = parseDirections({ code: 'Ok', routes: [{ duration: 100, geometry: { coordinates: all }, legs: [{ steps: [] }] }] })
    const t = new RouteTracker(r)
    t.update(at(0, 100), 10, 0)
    expect(t.update(at(8, 200), 10, 0).along).toBeCloseTo(200, 0) // nearer the way back
  })
  it('skips steps that need no action', () => {
    const s = { name: '', instruction: '', at: 0 }
    expect(isTrivial({ ...s, type: 'new name', modifier: 'straight' })).toBe(true)
    expect(isTrivial({ ...s, type: 'continue', modifier: 'left' })).toBe(false)
    expect(isTrivial({ ...s, type: 'turn', modifier: 'straight' })).toBe(false)
  })
})

describe('Navigator', () => {
  const dest = { lat: 1000 * M, lon: 1000 * M, name: 'Home' }
  const go = { speed: 12, heading: 0 }
  const reply = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body }) as unknown as Response
  const make = (f: () => Promise<Response>) => {
    const fetchFn = vi.fn(f)
    return { fetchFn, nav: new Navigator('pk.x', () => {}, fetchFn as unknown as typeof fetch) }
  }

  it('waits for a fix, routes, then arrives and clears', async () => {
    const { nav, fetchFn } = make(async () => reply(ok))
    await nav.start(dest, 0)
    expect(nav.state).toBe('waiting')
    await nav.onFix(at(0, 0), go, 1000)
    expect(nav.state).toBe('navigating')
    expect(nav.routes).toHaveLength(2)
    await nav.onFix(at(500, 1000), go, 2000)
    await nav.onFix(at(990, 1000), { speed: 5, heading: 90 }, 3000)
    expect(nav.state).toBe('arrived')
    await nav.onFix(at(990, 1000), go, 30_000)
    expect(nav.state).toBe('idle')
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
  it('reroutes when off route, but not repeatedly', async () => {
    const { nav, fetchFn } = make(async () => reply(ok))
    await nav.onFix(at(0, 0), go, 0)
    await nav.start(dest, 0)
    for (let i = 1; i <= 3; i++) await nav.onFix(at(-60 * i, 300), go, 10_000 + i * 1000)
    expect(fetchFn).toHaveBeenCalledTimes(2)
    // The new route still isn't near us: no request until the gap has passed.
    for (let i = 1; i <= 4; i++) await nav.onFix(at(-180 - 10 * i, 300), go, 13_000 + i * 1000)
    expect(nav.state).toBe('rerouting')
    expect(fetchFn).toHaveBeenCalledTimes(2)
    await nav.onFix(at(-260, 300), go, 19_000)
    expect(fetchFn).toHaveBeenCalledTimes(3)
  })
  it('does not reroute in a loop while parked away from the route', async () => {
    const { nav, fetchFn } = make(async () => reply(ok))
    await nav.onFix(at(-80, 0), go, 0)
    await nav.start(dest, 0)
    for (let i = 1; i <= 30; i++) await nav.onFix(at(-80, 0), { speed: 0, heading: null }, i * 1000)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
  it('backs off when offline and recovers', async () => {
    let online = false
    const { nav, fetchFn } = make(async () => { if (!online) throw new TypeError('x'); return reply(ok) })
    await nav.onFix(at(0, 0), go, 0)
    await nav.start(dest, 0)
    expect(nav.error).toContain('Offline')
    await nav.onFix(at(0, 10), go, 1000)
    expect(fetchFn).toHaveBeenCalledTimes(1)
    online = true
    await nav.onFix(at(0, 20), go, 6000)
    expect(nav.state).toBe('navigating')
  })
  it('stops on no route, bad token and missing token', async () => {
    const a = make(async () => reply({ code: 'NoRoute', routes: [] })).nav
    await a.onFix(at(0, 0), go, 0)
    await a.start(dest, 0)
    expect([a.state, a.error]).toEqual(['failed', 'No route found'])
    const b = make(async () => reply({}, 401)).nav
    await b.onFix(at(0, 0), go, 0)
    await b.start(dest, 0)
    expect(b.state).toBe('failed')
    const c = new Navigator(undefined)
    await c.start(dest)
    expect(c.error).toBe('No Mapbox token')
  })
  it('ignores a response that arrives after the trip ended', async () => {
    let done!: (r: Response) => void
    const { nav } = make(() => new Promise<Response>(r => (done = r)))
    await nav.onFix(at(0, 0), go, 0)
    const started = nav.start(dest, 0)
    nav.stop()
    done(reply(ok))
    await started
    expect(nav.state).toBe('idle')
    expect(nav.route).toBeNull()
  })
  it('switches to an alternative', async () => {
    const { nav } = make(async () => reply(ok))
    await nav.onFix(at(0, 0), go, 0)
    await nav.start(dest, 0)
    nav.choose(1)
    expect(nav.chosen).toBe(1)
    expect(nav.route?.duration).toBe(300)
  })
})

describe('places', () => {
  it('reads coordinates but not addresses', () => {
    expect(parseLatLon(' 40.758, -73.985 ')).toEqual({ lat: 40.758, lon: -73.985 })
    expect(parseLatLon('95, 10')).toBeNull()
    expect(parseLatLon('350 5th Ave, 10118')).toBeNull()
  })
  it('stores typed text, never looked-up coordinates', () => {
    expect(makePlace('Home', '1 Main St', 'a')).toEqual({ id: 'a', name: 'Home', query: '1 Main St' })
    expect(makePlace('Pin', '1.5,2', 'b')).toEqual({ id: 'b', name: 'Pin', at: { lat: 1.5, lon: 2 } })
    expect(makePlace(' ', 'x')).toBeNull()
    expect(makePlace('x', ' ')).toBeNull()
  })
  it('drops damaged stored entries', () => {
    expect(parsePlaces('{')).toEqual([])
    expect(parsePlaces('[{"id":"1","name":"A","query":"q"},{"id":"2","name":"B"},null]')).toHaveLength(1)
  })
  it('builds the search URL and reads results', () => {
    const u = new URL(buildSearchUrl('a & b', { lat: 1, lon: 2 }, 'pk.x'))
    expect(u.searchParams.get('q')).toBe('a & b')
    expect(u.searchParams.get('proximity')).toBe('2.0000,1.0000')
    expect(parseSearch({ features: [{ properties: { name: 'Cafe', full_address: '1 St', coordinates: { latitude: 1, longitude: 2 } } }, {}] }))
      .toEqual([{ name: 'Cafe', address: '1 St', lat: 1, lon: 2 }])
  })
  it('fails with readable messages', async () => {
    await expect(search('x', null, undefined)).rejects.toThrow('No Mapbox token')
    const none = (async () => ({ ok: true, json: async () => ({ features: [] }) })) as unknown as typeof fetch
    await expect(resolvePlace({ id: '1', name: 'H', query: 'zzz' }, null, 'pk.x', none)).rejects.toThrow('zzz')
  })
})
