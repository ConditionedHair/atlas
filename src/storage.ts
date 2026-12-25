// Small helpers over the bridge's key/value storage (strings only).

import { asObject, isFiniteNumber } from './json'
import type { LatLon } from './location/geo'
import type { TravelMode } from './transit/mode'
import { parsePlaces, type Place } from './nav/places'
import { defaultUnits, parseUnits, type Units } from './units'

export interface KeyValueStore {
	getLocalStorage(key: string): Promise<string>
	setLocalStorage(key: string, value: string): Promise<boolean>
}

const KEYS = {
	units: 'atlas.units',
	lastPosition: 'atlas.lastPos',
	places: 'atlas.places',
	profile: 'atlas.profile'
} as const

export interface LastPosition extends LatLon {
	/** ms since epoch */
	t: number
}

export async function loadUnits(store: KeyValueStore): Promise<Units> {
	try {
		return (
			parseUnits(await store.getLocalStorage(KEYS.units)) ??
			defaultUnits()
		)
	} catch {
		return defaultUnits()
	}
}

export async function saveUnits(
	store: KeyValueStore,
	units: Units
): Promise<void> {
	try {
		await store.setLocalStorage(KEYS.units, units)
	} catch (error) {
		console.warn('saveUnits', error)
	}
}

export async function loadLastPosition(
	store: KeyValueStore
): Promise<LastPosition | null> {
	try {
		const { lat, lon, t } = asObject(
			JSON.parse(
				(await store.getLocalStorage(KEYS.lastPosition)) || 'null'
			)
		)
		return isFiniteNumber(lat) && isFiniteNumber(lon) && isFiniteNumber(t)
			? { lat, lon, t }
			: null
	} catch {
		return null
	}
}

/** Saves at most once per `everyMs`, so a 1 Hz GPS stream doesn't hammer storage. */
export function createLastPositionSaver(
	store: KeyValueStore,
	everyMs = 30_000
): (position: LastPosition) => void {
	let savedAt = 0
	return ({ lat, lon, t }) => {
		if (t - savedAt < everyMs) return
		savedAt = t
		void store
			.setLocalStorage(KEYS.lastPosition, JSON.stringify({ lat, lon, t }))
			.catch(() => {})
	}
}

export async function loadPlaces(store: KeyValueStore): Promise<Place[]> {
	try {
		return parsePlaces(await store.getLocalStorage(KEYS.places))
	} catch {
		return []
	}
}

/** False when the place list could not be stored, so the UI can say so. */
export async function savePlaces(
	store: KeyValueStore,
	places: Place[]
): Promise<boolean> {
	try {
		return await store.setLocalStorage(KEYS.places, JSON.stringify(places))
	} catch {
		return false
	}
}

export async function loadProfile(store: KeyValueStore): Promise<TravelMode> {
	try {
		const profile = await store.getLocalStorage(KEYS.profile)
		return profile === 'cycling' ||
			profile === 'walking' ||
			profile === 'transit'
			? profile
			: 'driving-traffic'
	} catch {
		return 'driving-traffic'
	}
}

export async function saveProfile(
	store: KeyValueStore,
	profile: TravelMode
): Promise<void> {
	try {
		await store.setLocalStorage(KEYS.profile, profile)
	} catch (error) {
		console.warn('saveProfile', error)
	}
}
