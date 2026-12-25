import { describe, expect, it } from 'vitest'
import {
	buildSearchUrl,
	makePlace,
	parseLatLon,
	parsePlaces,
	parseSearch,
	resolvePlace,
	search,
	placeFor,
	sortPlaces,
	withRole
} from '../../src/nav/places'

describe('places', () => {
	it('reads coordinates but not addresses', () => {
		expect(parseLatLon(' 40.758, -73.985 ')).toEqual({
			lat: 40.758,
			lon: -73.985
		})
		expect(parseLatLon('95, 10')).toBeNull()
		expect(parseLatLon('350 5th Ave, 10118')).toBeNull()
	})
	it('stores typed text, never looked-up coordinates', () => {
		expect(makePlace('Home', '1 Main St', 'a')).toEqual({
			id: 'a',
			name: 'Home',
			query: '1 Main St'
		})
		expect(makePlace('Pin', '1.5,2', 'b')).toEqual({
			id: 'b',
			name: 'Pin',
			at: { lat: 1.5, lon: 2 }
		})
		expect(makePlace(' ', 'x')).toBeNull()
		expect(makePlace('x', ' ')).toBeNull()
	})
	it('drops damaged stored entries', () => {
		expect(parsePlaces('{')).toEqual([])
		expect(
			parsePlaces(
				'[{"id":"1","name":"A","query":"q"},{"id":"2","name":"B"},null]'
			)
		).toHaveLength(1)
	})
	it('builds the search URL and reads results', () => {
		const u = new URL(buildSearchUrl('a & b', { lat: 1, lon: 2 }, 'pk.x'))
		expect(u.searchParams.get('q')).toBe('a & b')
		expect(u.searchParams.get('proximity')).toBe('2.0000,1.0000')
		expect(
			parseSearch({
				features: [
					{
						properties: {
							name: 'Cafe',
							full_address: '1 St',
							coordinates: { latitude: 1, longitude: 2 }
						}
					},
					{}
				]
			})
		).toEqual([{ name: 'Cafe', address: '1 St', lat: 1, lon: 2 }])
	})
	it('fails with readable messages', async () => {
		await expect(search('x', null, undefined)).rejects.toThrow(
			'No Mapbox token'
		)
		const none = (async () => ({
			ok: true,
			json: async () => ({ features: [] })
		})) as unknown as typeof fetch
		await expect(
			resolvePlace(
				{ id: '1', name: 'H', query: 'zzz' },
				null,
				'pk.x',
				none
			)
		).rejects.toThrow('zzz')
	})
})

describe('Home and Office', () => {
	const cafe = { id: '1', name: 'Cafe', query: 'x' }
	const old = { id: '2', name: 'home', query: '1 Main St' }

	it('turns a place already saved as Home into the shortcut', () => {
		const places = parsePlaces(JSON.stringify([cafe, old]))
		expect(placeFor(places, 'home')?.id).toBe('2')
		expect(placeFor(places, 'office')).toBeUndefined()
		expect(sortPlaces(places).map((place) => place.id)).toEqual(['2', '1'])
	})
	it('replaces the previous Home only', () => {
		const places = withRole(
			parsePlaces(JSON.stringify([cafe, old])),
			'home',
			{ id: '3', name: 'Home', query: '2 Elm St' }
		)
		expect(places.map((place) => place.id)).toEqual(['1', '3'])
	})
})
