import { describe, expect, it } from 'vitest'
import { parseConfig, parseFakeLimit } from '../src/config'

describe('config', () => {
  it('defaults to the real GPS and no overrides', () => {
    expect(parseConfig('', ' ')).toEqual({
      fakeMode: null, detour: false, destination: null, forcedLimit: null, stripIntervalMs: null, mapboxToken: undefined,
    })
  })
  it('reads the testing flags', () => {
    expect(parseConfig('?fake=route&go=40.7850,-73.9680&detour=1&fakelimit=25mph&stripms=2000', ' pk.x ')).toEqual({
      fakeMode: 'route',
      detour: true,
      destination: '40.7850,-73.9680',
      forcedLimit: { kind: 'limit', value: 25, unit: 'mph' },
      stripIntervalMs: 2000,
      mapboxToken: 'pk.x',
    })
  })
  it('ignores a map interval that makes no sense', () => {
    expect(parseConfig('?stripms=fast').stripIntervalMs).toBeNull()
    expect(parseConfig('?stripms=-5').stripIntervalMs).toBeNull()
  })
  it('reads forced limits as km/h unless they say mph', () => {
    expect(parseFakeLimit('50')).toEqual({ kind: 'limit', value: 50, unit: 'km/h' })
    expect(parseFakeLimit('fast')).toBeNull()
    expect(parseFakeLimit('0')).toBeNull()
  })
})
