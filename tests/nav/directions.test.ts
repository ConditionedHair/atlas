import { describe, expect, it } from 'vitest'
import { buildDirectionsUrl, parseDirections } from '../../src/nav/directions'
import { route } from './fixtures'

describe('directions', () => {
  it('builds a driving URL with a start bearing', () => {
    const u = new URL(buildDirectionsUrl({ from: { lat: 1, lon: 2 }, to: { lat: 3, lon: 4 }, profile: 'driving-traffic', heading: 359.7, alternatives: true }, 'pk.x'))
    expect(decodeURIComponent(u.pathname)).toBe('/directions/v5/mapbox/driving-traffic/2.000000,1.000000;4.000000,3.000000')
    expect(u.searchParams.get('bearings')).toBe('0,60;')
    expect(u.searchParams.get('annotations')).toContain('maxspeed')
    expect(u.searchParams.get('overview')).toBe('full')
  })
  it('leaves maxspeed and bearings out for walking without a heading', () => {
    const u = new URL(buildDirectionsUrl({ from: { lat: 1, lon: 2 }, to: { lat: 3, lon: 4 }, profile: 'walking', heading: null }, 'pk.x'))
    expect(u.searchParams.get('annotations')).toBe('distance,duration')
    expect(u.searchParams.has('bearings')).toBe(false)
  })
  it('places each step along the route', () => {
    const r = route()
    expect(r.steps.map(s => Math.round(s.at))).toEqual([0, 1000, 2000])
    expect(r.distance).toBeCloseTo(2000, 0)
    expect(r.limits).toHaveLength(20)
  })
  it('returns no routes for errors and junk', () => {
    expect(parseDirections({ code: 'NoRoute', routes: [] })).toEqual([])
    expect(parseDirections(null)).toEqual([])
    expect(parseDirections({ code: 'Ok', routes: [{}] })).toEqual([])
  })
})
