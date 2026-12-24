import { describe, expect, it } from 'vitest'
import { hudModel } from '../../src/glasses/hud'
import { NO_TURN } from '../../src/glasses/turn'
import { UNKNOWN_LIMIT } from '../../src/limit/maxspeed'
import { Navigator } from '../../src/nav/navigator'
import { TripPlanner } from '../../src/nav/planner'
import { phoneView, type PhoneState } from '../../src/phone/view'
import { at, okResponse } from '../nav/fixtures'
import { parseDirections } from '../../src/nav/directions'

const state = (over: Partial<PhoneState> = {}): PhoneState => ({
  hud: hudModel(0, UNKNOWN_LIMIT, 'kmh'), turn: NO_TURN, road: 'Elm St\nE 100°', notice: false, debug: '', units: 'kmh',
  places: [], position: null, live: true, pose: () => null, navigator: new Navigator('pk.x'), planner: new TripPlanner('pk.x'),
  token: undefined, ...over,
})

describe('phoneView', () => {
  it('keeps the map clear while browsing, except for messages', () => {
    expect(phoneView(state())).toMatchObject({ mode: 'browse', banner: null })
    expect(phoneView(state({ notice: true, road: 'Saved\nSpot' })).banner).toEqual({ arrow: null, title: 'Saved', detail: 'Spot' })
    expect(phoneView(state({ live: false, road: 'Waiting for GPS…' })).banner?.title).toBe('Waiting for GPS…')
  })
  it('shows the next turn during a trip, or the message the glasses show', async () => {
    const navigator = new Navigator('pk.x')
    await navigator.onFix(at(0, 500), { speed: 0, heading: null })
    await navigator.start([{ lat: 0, lon: 0, name: 'Home' }], { routes: parseDirections(okResponse), chosen: 0 })
    const turn = { arrow: { kind: 'turn' as const, angle: 90 }, distance: '500 m', street: 'Second Ave' }
    const now = new Date(2026, 0, 1, 9, 5).getTime() // 3 min left
    const view = phoneView(state({ navigator, turn, road: 'Second Ave\n3 min' }), now)
    expect(view).toMatchObject({
      mode: 'trip', banner: { title: '500 m', detail: 'Second Ave' }, trip: { eta: '9:08', duration: '3 min', distance: '1.5 km' },
    })
    expect(phoneView(state({ navigator, turn, notice: true, road: 'Stop 1 of 2\nCafe' })).banner)
      .toEqual({ arrow: null, title: 'Stop 1 of 2', detail: 'Cafe' })
  })
})
