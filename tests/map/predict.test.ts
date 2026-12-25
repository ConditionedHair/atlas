import { describe, expect, it } from 'vitest'
import { haversine } from '../../src/location/geo'
import { pointAlong, predictPose, type LastFix } from '../../src/map/predict'
import { M, route } from '../nav/fixtures'

// The route runs 1 km north, then 1 km east.
const fix = (over: Partial<LastFix> = {}): LastFix => ({
  position: { lat: 500 * M, lon: 0 }, heading: 0, along: 500, speed: 12, route: route(), offset: 0, ...over,
})

describe('pointAlong', () => {
  it('interpolates, and stays within the route', () => {
    expect(pointAlong(route(), 550).lat / M).toBeCloseTo(550, 0)
    expect(pointAlong(route(), -10).lat).toBeCloseTo(0, 8)
    expect(pointAlong(route(), 9_999).lon / M).toBeCloseTo(1000, 0)
  })
})

describe('predictPose', () => {
  it('moves on along the route between fixes', () => {
    const pose = predictPose(fix(), 500)
    expect(pose.along).toBeCloseTo(506, 0)
    expect(pose.position.lat / M).toBeCloseTo(506, 0)
    expect(pose.heading).toBeCloseTo(0, 0)
  })

  it('turns gradually through a corner', () => {
    const headings = [980, 990, 995, 1000, 1005, 1010].map(along => predictPose(fix({ along, heading: 45 }), 0).heading ?? NaN)
    expect(headings[0]).toBeCloseTo(0, 0)
    expect(headings[5]).toBeCloseTo(90, 0)
    for (let i = 1; i < headings.length; i++) expect(headings[i]).toBeGreaterThanOrEqual(headings[i - 1] - 0.01)
    expect(headings[3]).toBeGreaterThan(30)
    expect(headings[3]).toBeLessThan(80)
  })

  it('points along the route at walking pace too, whatever the measured direction', () => {
    const pose = predictPose(fix({ heading: 60, speed: 1.4 }), 1000)
    expect(pose.along).toBeCloseTo(501.4, 1)
    expect(pose.heading).toBeCloseTo(0, 0)
  })

  it('goes straight on without a route, away from it, or against it', () => {
    for (const over of [{ route: null }, { offset: 40 }, { heading: 180 }]) {
      const start = fix(over)
      const pose = predictPose(start, 1000)
      expect(pose.heading).toBe(start.heading)
      expect(haversine(start.position, pose.position)).toBeCloseTo(12, 0)
    }
  })

  it('stops guessing when fixes stop, and never moves when standing still', () => {
    expect(predictPose(fix(), 60_000).along).toBeCloseTo(518, 0)
    expect(predictPose(fix({ speed: 0.4 }), 1000).along).toBe(500)
  })

  it('stays put without a heading, and at the end of the route', () => {
    expect(predictPose(fix({ heading: null }), 1000)).toMatchObject({ position: { lat: 500 * M, lon: 0 }, heading: null })
    const end = predictPose(fix({ along: 1999, heading: 90 }), 1000)
    expect(end.along).toBeCloseTo(2000, 0)
    expect(end.heading).toBeCloseTo(90, 0)
  })
})
