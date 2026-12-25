import { describe, expect, it } from 'vitest'
import { parseConfig, parseFakeLimit } from '../src/config'

describe('config', () => {
  it('defaults to the real GPS and no overrides', () => {
    expect(parseConfig('', ' ')).toEqual({
      fakeMode: null, detour: false, fakeStart: null, destination: null, forcedLimit: null, mapIntervalMs: null, mapboxToken: undefined, relay: null,
    })
  })
  it('reads the testing flags', () => {
    expect(parseConfig('?fake=route&go=40.7850,-73.9680&detour=1&from=1.5,-2&fakelimit=25mph&mapms=2000', ' pk.x ')).toEqual({
      fakeMode: 'route',
      detour: true,
      fakeStart: { lat: 1.5, lon: -2 },
      destination: '40.7850,-73.9680',
      forcedLimit: { kind: 'limit', value: 25, unit: 'mph' },
      mapIntervalMs: 2000,
      mapboxToken: 'pk.x',
      relay: null,
    })
  })
  it('needs both the address and the code of the relay', () => {
    expect(parseConfig('', '', ' https://relay.test/ ', 'code').relay).toEqual({ url: 'https://relay.test', code: 'code' })
    expect(parseConfig('', '', 'https://relay.test', '').relay).toBeNull()
  })
  it('ignores a map interval that makes no sense', () => {
    expect(parseConfig('?mapms=fast').mapIntervalMs).toBeNull()
    expect(parseConfig('?mapms=-5').mapIntervalMs).toBeNull()
  })
  it('reads forced limits as km/h unless they say mph', () => {
    expect(parseFakeLimit('50')).toEqual({ kind: 'limit', value: 50, unit: 'km/h' })
    expect(parseFakeLimit('fast')).toBeNull()
    expect(parseFakeLimit('0')).toBeNull()
  })
})
