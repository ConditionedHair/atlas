import { describe, expect, it } from 'vitest'
import { hudModel } from '../../src/glasses/hud'
import { NO_TURN } from '../../src/glasses/turn'
import { UNKNOWN_LIMIT } from '../../src/limit/maxspeed'
import { Navigator } from '../../src/nav/navigator'
import { TripPlanner } from '../../src/nav/planner'
import { phoneView, type PhoneState } from '../../src/phone/view'
import { at, okResponse } from '../nav/fixtures'
import { parseJourneys } from '../../src/transit/journey'
import { TransitPlanner } from '../../src/transit/planner'
import { TransitTrip } from '../../src/transit/trip'
import change from '../transit/fixtures/change.json'
import { parseDirections } from '../../src/nav/directions'

const state = (over: Partial<PhoneState> = {}): PhoneState => ({
	hud: hudModel(0, UNKNOWN_LIMIT, 'kmh'),
	turn: NO_TURN,
	road: 'Elm St\nE 100°',
	notice: false,
	debug: '',
	units: 'kmh',
	places: [],
	position: null,
	live: true,
	pose: () => null,
	navigator: new Navigator('pk.x'),
	planner: new TripPlanner('pk.x'),
	token: undefined,
	travelMode: 'driving-traffic',
	transit: new TransitTrip(null, undefined),
	transitPlanner: new TransitPlanner(null),
	...over
})

describe('phoneView', () => {
	it('keeps the map clear while browsing, except for messages', () => {
		expect(phoneView(state())).toMatchObject({
			mode: 'browse',
			banner: null
		})
		expect(
			phoneView(state({ notice: true, road: 'Saved\nSpot' })).banner
		).toEqual({ arrow: null, title: 'Saved', detail: 'Spot' })
		expect(
			phoneView(state({ live: false, road: 'Waiting for GPS…' })).banner
				?.title
		).toBe('Waiting for GPS…')
	})
	it('shows the next turn during a trip, or the message the glasses show', async () => {
		const navigator = new Navigator('pk.x')
		await navigator.onFix(at(0, 500), { speed: 0, heading: null })
		await navigator.start([{ lat: 0, lon: 0, name: 'Home' }], {
			routes: parseDirections(okResponse),
			chosen: 0
		})
		const turn = {
			...NO_TURN,
			arrow: { kind: 'turn' as const, angle: 90 },
			distance: '500 m',
			street: 'Second Ave'
		}
		const now = new Date(2026, 0, 1, 9, 5).getTime()
		const view = phoneView(
			state({ navigator, turn, road: 'Second Ave\n3 min' }),
			now
		)
		expect(view).toMatchObject({
			mode: 'trip',
			banner: { title: '500 m', detail: 'Second Ave' },
			trip: { eta: '9:08', duration: '3 min', distance: '1.5 km' }
		})
		expect(
			phoneView(
				state({
					navigator,
					turn,
					notice: true,
					road: 'Stop 1 of 2\nCafe'
				})
			).banner
		).toEqual({ arrow: null, title: 'Stop 1 of 2', detail: 'Cafe' })
	})
	it('shows a running transit trip: what is left, and the same words as the glasses', async () => {
		const start = Date.parse('2026-12-24T23:45:00Z')
		const [journey] = parseJourneys(change, start)
		const transit = new TransitTrip(null, undefined)
		await transit.start(
			{ lat: -33.9, lon: 151.24, name: 'Home' },
			journey,
			start
		)
		transit.next(start)
		const turn = { ...NO_TURN, headline: 'T2  3 min', street: '10:48' }
		const view = phoneView(
			state({
				transit,
				turn,
				road: 'Leppington\nPlatform 1',
				travelMode: 'transit'
			}),
			start
		)
		expect(view).toMatchObject({
			mode: 'trip',
			profile: 'transit',
			banner: {
				arrow: null,
				title: 'T2  3 min',
				detail: 'Leppington · Platform 1'
			},
			transit: { ridesLeft: 2, running: true, options: [] },
			routes: []
		})
		expect(
			view.transit?.parts.map((part) => part.title.split(' ')[0])
		).toEqual(['T2', 'Change', 'L2', 'Walk'])
		expect(view.map.journeys).toEqual([journey])
	})
})
