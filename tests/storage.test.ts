import { describe, expect, it } from 'vitest'
import { createLastPositionSaver, loadLastPosition, loadProfile, loadUnits, saveProfile, saveUnits, type KeyValueStore } from '../src/storage'

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>()
  return {
    data,
    getLocalStorage: async key => data.get(key) ?? '',
    setLocalStorage: async (key, value) => {
      data.set(key, value)
      return true
    },
  }
}

describe('storage', () => {
  it('round-trips units', async () => {
    const store = memoryStore()
    await saveUnits(store, 'kmh')
    expect(await loadUnits(store)).toBe('kmh')
  })
  it('throttles last-position saves', async () => {
    const store = memoryStore()
    const save = createLastPositionSaver(store, 30_000)
    save({ lat: 1, lon: 2, t: 100_000 })
    save({ lat: 3, lon: 4, t: 110_000 })
    await Promise.resolve()
    expect(await loadLastPosition(store)).toEqual({ lat: 1, lon: 2, t: 100_000 })
    save({ lat: 5, lon: 6, t: 131_000 })
    await Promise.resolve()
    expect(await loadLastPosition(store)).toEqual({ lat: 5, lon: 6, t: 131_000 })
  })
  it('survives bad stored data', async () => {
    const store = memoryStore()
    store.data.set('atlas.lastPos', '{oops')
    expect(await loadLastPosition(store)).toBeNull()
  })
})

describe('travel mode', () => {
  it('is remembered, transit included, and falls back to the car', async () => {
    const store = memoryStore()
    expect(await loadProfile(store)).toBe('driving-traffic')
    for (const mode of ['transit', 'walking', 'cycling', 'driving-traffic'] as const) {
      await saveProfile(store, mode)
      expect(await loadProfile(store)).toBe(mode)
    }
  })
})
