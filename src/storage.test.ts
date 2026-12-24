import { describe, expect, it } from 'vitest'
import { lastPositionSaver, loadLastPosition, loadUnits, saveUnits, type KV } from './storage'

function memKV(): KV & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getLocalStorage: async k => data.get(k) ?? '',
    setLocalStorage: async (k, v) => (data.set(k, v), true),
  }
}

describe('storage', () => {
  it('round-trips units', async () => {
    const kv = memKV()
    await saveUnits(kv, 'kmh')
    expect(await loadUnits(kv)).toBe('kmh')
  })
  it('throttles last-position saves', async () => {
    const kv = memKV()
    const save = lastPositionSaver(kv, 30_000)
    save({ lat: 1, lon: 2, t: 100_000 })
    save({ lat: 3, lon: 4, t: 110_000 })
    await Promise.resolve()
    expect(await loadLastPosition(kv)).toEqual({ lat: 1, lon: 2, t: 100_000 })
    save({ lat: 5, lon: 6, t: 131_000 })
    await Promise.resolve()
    expect(await loadLastPosition(kv)).toEqual({ lat: 5, lon: 6, t: 131_000 })
  })
  it('survives bad stored data', async () => {
    const kv = memKV()
    kv.data.set('atlas.lastPos', '{oops')
    expect(await loadLastPosition(kv)).toBeNull()
  })
})
