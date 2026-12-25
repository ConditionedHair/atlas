// Destinations: saved places and Mapbox Search Box lookup.
//
// Mapbox allows Search Box results for temporary use only, so a saved place
// keeps what the user gave us (typed text, pasted coordinates or a GPS spot)
// and typed addresses are looked up again when a trip starts.

import { asArray, asObject, asString, isFiniteNumber } from '../json'
import type { LatLon } from '../location/geo'
import type { Destination } from './directions'

export type PlaceRole = 'home' | 'office'

interface PlaceBase {
	id: string
	name: string
	/** set for the Home and Office shortcuts */
	role?: PlaceRole
}

/** Kept as the address the user typed. */
interface AddressPlace extends PlaceBase {
	query: string
	at?: undefined
}

/** Kept as the user's own coordinates (GPS spot or pasted). */
interface PinnedPlace extends PlaceBase {
	at: LatLon
	query?: undefined
}

export type Place = AddressPlace | PinnedPlace

export interface SearchResult extends Destination {
	address: string
}

/** "40.758, -73.985" → coordinates; null if it isn't a coordinate pair. */
export function parseLatLon(text: string): LatLon | null {
	const match = text
		.trim()
		.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/)
	if (!match) return null
	const lat = Number(match[1])
	const lon = Number(match[2])
	return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null
}

export function makePlace(
	name: string,
	where: string | LatLon,
	id = String(Date.now())
): Place | null {
	const trimmedName = name.trim()
	if (!trimmedName) return null
	const at = typeof where === 'string' ? parseLatLon(where) : where
	if (at) return { id, name: trimmedName, at }
	const query = String(where).trim()
	return query ? { id, name: trimmedName, query } : null
}

function isPlace(value: unknown): value is Place {
	const { id, name, query, at } = asObject(value)
	if (typeof id !== 'string' || typeof name !== 'string') return false
	const { lat, lon } = asObject(at)
	return (
		typeof query === 'string' ||
		(isFiniteNumber(lat) && isFiniteNumber(lon))
	)
}

export function parsePlaces(json: string | null | undefined): Place[] {
	try {
		return adoptRoles(asArray(JSON.parse(json || '[]')).filter(isPlace))
	} catch {
		return []
	}
}

export const ROLE_NAMES: Record<PlaceRole, string> = {
	home: 'Home',
	office: 'Office'
}
const ROLES: PlaceRole[] = ['home', 'office']

export const placeFor = (places: Place[], role: PlaceRole): Place | undefined =>
	places.find((place) => place.role === role)

/** Places saved as "Home" or "Office" before those were shortcuts become them. */
function adoptRoles(places: Place[]): Place[] {
	return ROLES.reduce((list, role) => {
		if (placeFor(list, role)) return list
		const named = list.find(
			(place) => !place.role && place.name.trim().toLowerCase() === role
		)
		return list.map((place) =>
			place === named ? { ...place, role } : place
		)
	}, places)
}

/** Adds a Home or Office, replacing the one there was. */
export const withRole = (
	places: Place[],
	role: PlaceRole,
	place: Place
): Place[] => [
	...places.filter((other) => other.role !== role),
	{ ...place, role }
]

/** Home, Office, then the rest as saved. */
export const sortPlaces = (places: Place[]): Place[] => [
	...ROLES.flatMap((role) => placeFor(places, role) ?? []),
	...places.filter((place) => !place.role)
]

export function buildSearchUrl(
	query: string,
	near: LatLon | null,
	token: string,
	limit = 5
): string {
	const params = new URLSearchParams({
		q: query.slice(0, 256),
		limit: String(limit),
		access_token: token
	})
	if (near)
		params.set('proximity', `${near.lon.toFixed(4)},${near.lat.toFixed(4)}`)
	return `https://api.mapbox.com/search/searchbox/v1/forward?${params}`
}

export function parseSearch(json: unknown): SearchResult[] {
	return asArray(asObject(json).features).flatMap((item) => {
		const feature = asObject(item)
		const properties = asObject(feature.properties)
		const coordinates = asObject(properties.coordinates)
		const [geometryLon, geometryLat] = asArray(
			asObject(feature.geometry).coordinates
		)
		const lat = coordinates.latitude ?? geometryLat
		const lon = coordinates.longitude ?? geometryLon
		if (!isFiniteNumber(lat) || !isFiniteNumber(lon)) return []
		const address =
			asString(properties.full_address) ||
			asString(properties.place_formatted)
		return [
			{ name: asString(properties.name) || 'Unnamed', address, lat, lon }
		]
	})
}

/** Throws with a readable message when the lookup can't be done. */
export async function search(
	query: string,
	near: LatLon | null,
	token: string | undefined,
	fetchFn: typeof fetch = (...args) => fetch(...args)
): Promise<SearchResult[]> {
	const at = parseLatLon(query)
	if (at) return [{ ...at, name: 'Dropped pin', address: query.trim() }]
	if (!token) throw new Error('No Mapbox token')
	let res: Response
	try {
		res = await fetchFn(buildSearchUrl(query, near, token))
	} catch {
		throw new Error('Offline')
	}
	if (!res.ok) throw new Error(`Search failed (${res.status})`)
	return parseSearch(await res.json())
}

export async function resolvePlace(
	place: Place,
	near: LatLon | null,
	token: string | undefined,
	fetchFn?: typeof fetch
): Promise<SearchResult> {
	if (place.at) return { ...place.at, name: place.name, address: '' }
	const [hit] = await search(place.query, near, token, fetchFn)
	if (!hit) throw new Error(`Can't find "${place.query}"`)
	return { ...hit, name: place.name, address: hit.address || hit.name }
}
