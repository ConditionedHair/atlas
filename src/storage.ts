// Small helpers over the bridge's key/value storage (strings only).

import type { Profile } from './nav/directions'
import { parsePlaces, type Place } from './nav/places'
import { defaultUnits, parseUnits, type Units } from './units'

export interface KV {
  getLocalStorage(key: string): Promise<string>
  setLocalStorage(key: string, value: string): Promise<boolean>
}

const KEYS = { units: 'atlas.units', lastPos: 'atlas.lastPos', places: 'atlas.places', profile: 'atlas.profile' } as const

export interface LastPosition { lat: number; lon: number; t: number }

export async function loadUnits(kv: KV): Promise<Units> {
  try {
    return parseUnits(await kv.getLocalStorage(KEYS.units)) ?? defaultUnits()
  } catch {
    return defaultUnits()
  }
}

export async function saveUnits(kv: KV, units: Units): Promise<void> {
  try { await kv.setLocalStorage(KEYS.units, units) } catch (e) { console.warn('saveUnits', e) }
}

export async function loadLastPosition(kv: KV): Promise<LastPosition | null> {
  try {
    const v = JSON.parse((await kv.getLocalStorage(KEYS.lastPos)) || 'null')
    return v && Number.isFinite(v.lat) && Number.isFinite(v.lon) && Number.isFinite(v.t) ? v : null
  } catch {
    return null
  }
}

/** Saves at most once per `everyMs`, so a 1 Hz GPS stream doesn't hammer storage. */
export function lastPositionSaver(kv: KV, everyMs = 30_000) {
  let savedAt = 0
  return (p: LastPosition) => {
    if (p.t - savedAt < everyMs) return
    savedAt = p.t
    void kv.setLocalStorage(KEYS.lastPos, JSON.stringify({ lat: p.lat, lon: p.lon, t: p.t })).catch(() => {})
  }
}

export async function loadPlaces(kv: KV): Promise<Place[]> {
  try { return parsePlaces(await kv.getLocalStorage(KEYS.places)) } catch { return [] }
}

/** False when the place list could not be stored, so the UI can say so. */
export async function savePlaces(kv: KV, places: Place[]): Promise<boolean> {
  try { return await kv.setLocalStorage(KEYS.places, JSON.stringify(places)) } catch { return false }
}

export async function loadProfile(kv: KV): Promise<Profile> {
  try {
    const v = await kv.getLocalStorage(KEYS.profile)
    return v === 'cycling' || v === 'walking' ? v : 'driving-traffic'
  } catch {
    return 'driving-traffic'
  }
}

export async function saveProfile(kv: KV, p: Profile): Promise<void> {
  try { await kv.setLocalStorage(KEYS.profile, p) } catch (e) { console.warn('saveProfile', e) }
}
