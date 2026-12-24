import { describe, expect, it, vi } from 'vitest'
import { Navigator } from '../../src/nav/navigator'
import { M, at, okResponse } from './fixtures'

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
    const { nav, fetchFn } = make(async () => reply(okResponse))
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
    const { nav, fetchFn } = make(async () => reply(okResponse))
    await nav.onFix(at(-80, 0), go, 0)
    await nav.start(dest, 0)
    for (let i = 1; i <= 30; i++) await nav.onFix(at(-80, 0), { speed: 0, heading: null }, i * 1000)
    expect(fetchFn).toHaveBeenCalledTimes(1)
  })
  it('backs off when offline and recovers', async () => {
    let online = false
    const { nav, fetchFn } = make(async () => { if (!online) throw new TypeError('x'); return reply(okResponse) })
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
    done(reply(okResponse))
    await started
    expect(nav.state).toBe('idle')
    expect(nav.route).toBeNull()
  })
  it('switches to an alternative', async () => {
    const { nav } = make(async () => reply(okResponse))
    await nav.onFix(at(0, 0), go, 0)
    await nav.start(dest, 0)
    nav.choose(1)
    expect(nav.chosen).toBe(1)
    expect(nav.route?.duration).toBe(300)
  })
})
