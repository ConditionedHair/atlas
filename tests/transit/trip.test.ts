import { describe, expect, it, vi } from 'vitest'
import { best, isRide, parseJourneys } from '../../src/transit/journey'
import { TransitPlanner } from '../../src/transit/planner'
import { TransitTrip } from '../../src/transit/trip'
import { M, okResponse } from '../nav/fixtures'
import change from './fixtures/change.json'
import train from './fixtures/train.json'

const NOW = Date.parse('2026-12-24T23:45:00Z')
const relay = { url: 'https://relay.test', code: 'code' }
const home = { lat: -33.817, lon: 151.0045, name: 'Home' }
const fix = { lat: -33.8832, lon: 151.207, t: NOW, accuracy: 5 }
const still = { speed: 0, heading: null }
const journeys = parseJourneys(train, NOW)
const flush = () => new Promise(resolve => setTimeout(resolve, 0))

/** Answers the relay with `transit` and Mapbox with a route. */
const network = (transit: () => unknown) => vi.fn<typeof fetch>(async url => {
  if (!String(url).startsWith(relay.url)) return new Response(JSON.stringify(okResponse))
  return new Response(JSON.stringify(await transit()))
})
const relayCalls = (fetchFn: ReturnType<typeof network>) => fetchFn.mock.calls.filter(([url]) => String(url).startsWith(relay.url))
const make = (transit: () => unknown = () => train) => {
  const fetchFn = network(transit)
  return { fetchFn, trip: new TransitTrip(relay, 'pk.x', () => {}, fetchFn) }
}

describe('TransitTrip', () => {
  it('waits for a fix, then takes the journey that arrives first', async () => {
    const { trip } = make()
    await trip.start(home, undefined, NOW)
    expect(trip.state).toBe('waiting')
    await trip.onFix(fix, still, NOW)
    expect(trip.state).toBe('running')
    expect(trip.journey?.arrive).toBe(Math.min(...journeys.map(journey => journey.arrive)))
  })
  it('asks for new times once a minute', async () => {
    const { trip, fetchFn } = make()
    await trip.start(home, journeys[0], NOW)
    for (let second = 1; second <= 125; second++) await trip.tick(NOW + second * 1000)
    expect(relayCalls(fetchFn)).toHaveLength(2)
    expect(trip.journey?.legs.find(isRide)?.updatedAt).toBe(NOW + 120_000)
  })
  it('goes on with the last times when offline', async () => {
    const { trip } = make(() => { throw new TypeError('x') })
    await trip.start(home, journeys[0], NOW)
    await trip.tick(NOW + 61_000)
    expect([trip.state, trip.error]).toEqual(['running', 'Transit is offline.'])
    expect(trip.journey).toEqual(journeys[0])
  })
  it('tries again to find a journey, but not after a final answer', async () => {
    let online = false
    const { trip } = make(() => { if (!online) throw new TypeError('x'); return train })
    await trip.onFix(fix, still, NOW)
    await trip.start(home, undefined, NOW)
    expect([trip.state, trip.error]).toEqual(['waiting', 'Transit is offline.'])
    online = true
    await trip.tick(NOW + 5_000)
    expect(trip.state).toBe('waiting')
    await trip.tick(NOW + 16_000)
    expect(trip.state).toBe('running')
    const none = make(() => ({ journeys: [] })).trip
    await none.onFix(fix, still, NOW)
    await none.start(home, undefined, NOW)
    expect(none.state).toBe('failed')
  })
  it('ignores replies that come after the trip ended or changed', async () => {
    const waiting: ((value: unknown) => void)[] = []
    const { trip } = make(() => new Promise(resolve => waiting.push(resolve)))
    await trip.start(home, journeys[0], NOW)
    const refresh = trip.tick(NOW + 61_000)
    await flush()
    trip.stop()
    waiting[0](train)
    await refresh
    expect([trip.state, trip.journey]).toEqual(['idle', null])
  })
  it('offers other journeys without switching to one', async () => {
    const { trip } = make(() => change)
    await trip.onFix(fix, still, NOW)
    await trip.start(home, journeys[0], NOW)
    await trip.newOptions(NOW)
    expect(trip.options).toHaveLength(1)
    expect(trip.journey).toEqual(journeys[0])
    trip.choose(0, NOW)
    expect(trip.journey?.legs.filter(isRide).map(ride => ride.line)).toEqual(['T2', 'L2'])
    expect(trip.options).toEqual([])
  })
  it('looks for options from the next stop while on a train', async () => {
    const { trip, fetchFn } = make()
    await trip.start(home, journeys[0], NOW)
    trip.next(NOW)
    trip.next(NOW)
    expect(trip.status?.phase).toBe('ride')
    await trip.newOptions(NOW)
    const ride = journeys[0].legs.find(isRide)!
    const body = JSON.parse(String(relayCalls(fetchFn)[0][1]?.body))
    expect(body).toMatchObject({ from: { stop: ride.stops[1].stationId }, at: best(ride.stops[1].arrive!) })
  })
  it('guides walks over 100 m, and nothing else', async () => {
    const { trip } = make()
    await trip.onFix(fix, still, NOW)
    await trip.start(home, journeys[0], NOW)
    expect([trip.walk.active, trip.walk.profile, trip.walk.destination?.name]).toEqual([true, 'walking', 'Central Station'])
    trip.next(NOW)
    expect([trip.walk.active, trip.riding]).toEqual([false, true])
    const short = structuredClone(journeys[0])
    if (short.legs[0].kind === 'walk') short.legs[0].metres = 80
    await trip.start(home, short, NOW)
    expect(trip.walk.active).toBe(false)
  })
  it('arrives where the walking directions end, even if TfNSW put the address elsewhere', async () => {
    const { trip } = make()
    const end = { lat: 1000 * M, lon: 1000 * M } // where the Mapbox route in the fixtures ends
    await trip.start({ ...end, name: 'Home' }, journeys[0], NOW)
    for (let step = 0; step < 3; step++) trip.next(NOW)
    await trip.onFix({ lat: 0, lon: 0, t: NOW, accuracy: 5 }, still, NOW)
    await flush()
    await trip.onFix({ ...end, lon: 500 * M, t: NOW + 1000, accuracy: 5 }, still, NOW + 1000)
    expect(trip.state).toBe('running')
    await trip.onFix({ ...end, t: NOW + 2000, accuracy: 5 }, still, NOW + 2000)
    expect(trip.state).toBe('arrived')
  })
  it('ends by itself after arriving', async () => {
    const { trip } = make()
    await trip.start(home, journeys[0], NOW)
    for (let step = 0; step < 4; step++) trip.next(NOW)
    expect(trip.state).toBe('arrived')
    await trip.tick(NOW + 21_000)
    expect(trip.state).toBe('idle')
  })
})

describe('TransitPlanner', () => {
  it('loads journeys and suggests the first to arrive', async () => {
    const planner = new TransitPlanner(relay, () => {}, network(() => train))
    await planner.set([home], null)
    expect(planner.state).toBe('waiting')
    await planner.set([home], fix)
    expect([planner.state, planner.journeys.length]).toEqual(['ready', 2])
    planner.choose(1)
    expect(planner.chosen).toBe(1)
    planner.clear()
    expect([planner.state, planner.journeys]).toEqual(['idle', []])
  })
  it('says why there is none, and ignores a slow reply', async () => {
    const unset = new TransitPlanner(null)
    await unset.set([home], fix)
    expect([unset.state, unset.error]).toEqual(['failed', 'Transit isn’t set up.'])
    const waiting: ((value: unknown) => void)[] = []
    const planner = new TransitPlanner(relay, () => {}, network(() => new Promise(resolve => waiting.push(resolve))))
    const slow = planner.set([home], fix)
    const fast = planner.set([home], fix)
    await flush()
    waiting[1](change)
    await fast
    waiting[0](train)
    await slow
    expect(planner.journeys).toHaveLength(1)
  })
})
