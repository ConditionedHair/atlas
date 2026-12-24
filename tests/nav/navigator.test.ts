import { describe, expect, it, vi } from 'vitest'
import { parseDirections } from '../../src/nav/directions'
import { Navigator } from '../../src/nav/navigator'
import { M, at, okResponse, stopResponse } from './fixtures'

describe('Navigator', () => {
  const dest = { lat: 1000 * M, lon: 1000 * M, name: 'Home' }
  const go = { speed: 12, heading: 0 }
  const reply = (body: unknown, status = 200) => ({ ok: status < 300, status, json: async () => body }) as unknown as Response
  const make = (f: () => Promise<Response>) => {
    const fetchFn = vi.fn(f)
    return { fetchFn, nav: new Navigator('pk.x', () => {}, fetchFn as unknown as typeof fetch) }
  }

  it('waits for a fix, routes, then arrives and clears', async () => {
    const { nav, fetchFn } = make(async () => reply(okResponse))
    await nav.start([dest], undefined, 0)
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
    const { nav, fetchFn } = make(async () => reply(okResponse))
    await nav.onFix(at(0, 0), go, 0)
    await nav.start([dest], undefined, 0)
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
    const { nav, fetchFn } = make(async () => reply(okResponse))
    await nav.onFix(at(-80, 0), go, 0)
    await nav.start([dest], undefined, 0)
    for (let i = 1; i <= 30; i++) await nav.onFix(at(-80, 0), { speed: 0, heading: null }, i * 1000)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
  it('backs off when offline and recovers', async () => {
    let online = false
    const { nav, fetchFn } = make(async () => { if (!online) throw new TypeError('x'); return reply(okResponse) })
    await nav.onFix(at(0, 0), go, 0)
    await nav.start([dest], undefined, 0)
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
    await a.start([dest], undefined, 0)
    expect([a.state, a.error]).toEqual(['failed', 'No route found'])
    const b = make(async () => reply({}, 401)).nav
    await b.onFix(at(0, 0), go, 0)
    await b.start([dest], undefined, 0)
    expect(b.state).toBe('failed')
    const c = new Navigator(undefined)
    await c.start([dest])
    expect(c.error).toBe('No Mapbox token')
  })
  it('ignores a response that arrives after the trip ended', async () => {
    let done!: (r: Response) => void
    const { nav } = make(() => new Promise<Response>(r => (done = r)))
    await nav.onFix(at(0, 0), go, 0)
    const started = nav.start([dest], undefined, 0)
    nav.stop()
    done(reply(okResponse))
    await started
    expect(nav.state).toBe('idle')
    expect(nav.route).toBeNull()
  })
  it('switches to an alternative', async () => {
    const { nav } = make(async () => reply(okResponse))
    await nav.onFix(at(0, 0), go, 0)
    await nav.start([dest], undefined, 0)
    nav.choose(1)
    expect(nav.chosen).toBe(1)
    expect(nav.route?.duration).toBe(300)
  })
})

describe('Navigator with stops', () => {
  const cafe = { lat: 1000 * M, lon: 0, name: 'Cafe' }
  const home = { lat: 1000 * M, lon: 1000 * M, name: 'Home' }
  const go = { speed: 12, heading: 0 }
  const reply = (body: unknown) => ({ ok: true, status: 200, json: async () => body }) as unknown as Response
  /** Answers by the number of points; `fail` replaces the answer. */
  const make = () => {
    const net: { fail: (() => Response) | null } = { fail: null }
    const urls: string[] = []
    const nav = new Navigator('pk.x', () => {}, (async (url: string) => {
      urls.push(new URL(url).pathname)
      if (net.fail) return net.fail()
      return reply(decodeURIComponent(url).split('?')[0].split(';').length > 2 ? stopResponse : okResponse)
    }) as unknown as typeof fetch)
    const reached = vi.fn()
    nav.onStop = reached
    return { nav, net, urls, reached }
  }
  const offline = () => { throw new TypeError('offline') }

  it('announces the stop, goes on, and arrives at the end', async () => {
    const { nav, urls, reached } = make()
    await nav.onFix(at(0, 0), go, 0)
    await nav.start([cafe, home], undefined, 0)
    await nav.onFix(at(0, 500), go, 1000)
    expect(reached).not.toHaveBeenCalled()
    await nav.onFix(at(0, 990), go, 2000)
    expect(reached).toHaveBeenCalledExactlyOnceWith('Cafe', 1, 1)
    expect([nav.state, nav.points]).toEqual(['navigating', [home]])
    await nav.onFix(at(700, 1000), { speed: 12, heading: 90 }, 3000)
    await nav.onFix(at(990, 1000), { speed: 12, heading: 90 }, 4000)
    expect(nav.state).toBe('arrived')
    expect(urls).toHaveLength(1)
  })
  it('keeps the old route when stops change offline, then catches up', async () => {
    const { nav, net } = make()
    await nav.onFix(at(0, 0), go, 0)
    await nav.start([home], undefined, 0)
    net.fail = offline
    await nav.setPoints([cafe, home], 1000)
    expect([nav.state, nav.error]).toEqual(['navigating', 'Offline, retrying'])
    expect(nav.route?.stops).toEqual([])
    net.fail = null
    await nav.onFix(at(0, 100), go, 2000)
    expect(nav.route?.stops).toEqual([]) // still backing off
    await nav.onFix(at(0, 200), go, 7000)
    expect(nav.route?.stops).toHaveLength(1)
    expect(nav.error).toBe('')
  })
  it('drops a stop that has no route and keeps going', async () => {
    const { nav, net } = make()
    const rejected = vi.fn()
    nav.onEditRejected = rejected
    await nav.onFix(at(0, 0), go, 0)
    await nav.start([home], undefined, 0)
    net.fail = () => reply({ code: 'NoRoute', routes: [] })
    await nav.setPoints([cafe, home], 1000)
    expect([nav.state, nav.points]).toEqual(['navigating', [home]])
    expect(rejected).toHaveBeenCalledOnce()
  })
  it('skips the next stop', async () => {
    const { nav, urls } = make()
    await nav.onFix(at(0, 0), go, 0)
    await nav.start([cafe, home], undefined, 0)
    await nav.skipStop(1000)
    expect(nav.points).toEqual([home])
    expect(urls).toHaveLength(2)
    await nav.skipStop(2000)
    expect(nav.points).toEqual([home])
  })
  it('does not go back to a stop passed while a new route was loading', async () => {
    const { nav, urls } = make()
    const extra = { lat: 0, lon: 0, name: 'Extra' }
    await nav.onFix(at(0, 900), go, 0)
    await nav.start([cafe, home], undefined, 0)
    const edit = nav.setPoints([cafe, extra, home], 1000)
    await nav.onFix(at(0, 990), go, 1500)
    await edit
    expect(nav.points).not.toContain(cafe)
    expect(decodeURIComponent(urls.at(-1) ?? '').split(';')).toHaveLength(3) // from here, Extra, Home
  })
  it('uses routes that were already fetched', async () => {
    const { nav, urls } = make()
    await nav.onFix(at(0, 0), go, 0)
    await nav.start([home], { routes: parseDirections(okResponse), chosen: 1 }, 0)
    expect([nav.state, nav.chosen, nav.route?.duration]).toEqual(['navigating', 1, 300])
    expect(urls).toHaveLength(0)
  })
})
