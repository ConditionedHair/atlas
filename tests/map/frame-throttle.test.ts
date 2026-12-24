import { describe, expect, it } from 'vitest'
import type { MapView } from '../../src/map/geometry'
import type { MapFrame } from '../../src/map/map-image'
import { FrameThrottle } from '../../src/map/frame-throttle'
import { M, route } from '../nav/fixtures'

const TIMING = { minIntervalMs: 900, maxLinkShare: 0.5 }

const frame = (view: Partial<MapView> = {}, over: Partial<MapFrame> = {}): MapFrame => ({
  view: { centre: { lat: 0, lon: 0 }, heading: 0, metresPerPixel: 2, ...view },
  tiles: [], route: null, along: 0, notice: '', ...over,
})
const north = (metres: number) => frame({ centre: { lat: metres * M, lon: 0 } })

/** a throttle whose first frame went out at 0 and took `linkMs` */
function sent(linkMs = 200, first = frame()): FrameThrottle {
  const throttle = new FrameThrottle(TIMING)
  throttle.start(first, 0)
  throttle.finish(linkMs)
  return throttle
}

describe('FrameThrottle', () => {
  it('sends the first frame at once', () => {
    expect(new FrameThrottle(TIMING).isDue(frame(), 0)).toBe(true)
  })

  it('skips frames that would look the same', () => {
    expect(sent().isDue(frame(), 60_000)).toBe(false)
    expect(sent().isDue(north(1), 60_000)).toBe(false) // half a pixel
    expect(sent().isDue(frame({ heading: 359 }), 60_000)).toBe(false) // 1° the short way round
  })

  it('sends after a visible move, turn or zoom', () => {
    expect(sent().isDue(north(10), 1_000)).toBe(true)
    expect(sent().isDue(frame({ heading: 5 }), 1_000)).toBe(true)
    expect(sent().isDue(frame({ metresPerPixel: 4 }), 1_000)).toBe(true)
    expect(sent().isDue(frame({ heading: null }), 1_000)).toBe(true)
  })

  it('sends when the content changes', () => {
    expect(sent().isDue(frame({}, { tiles: [{ key: '14/1/1', roads: [] }] }), 1_000)).toBe(true)
    expect(sent().isDue(frame({}, { route: route() }), 1_000)).toBe(true)
    expect(sent().isDue(frame({}, { notice: 'Map offline' }), 1_000)).toBe(true)
  })

  it('keeps the minimum interval', () => {
    expect(sent().isDue(north(100), 899)).toBe(false)
    expect(sent().isDue(north(100), 900)).toBe(true)
  })

  it('slows down on a slow link, so the panels keep their share', () => {
    expect(sent(1_500).isDue(north(100), 2_999)).toBe(false)
    expect(sent(1_500).isDue(north(100), 3_000)).toBe(true)
  })

  it('never overlaps frames', () => {
    const throttle = new FrameThrottle(TIMING)
    throttle.start(frame(), 0)
    expect(throttle.isDue(north(100), 60_000)).toBe(false)
  })

  it('redraws right away after a page rebuild blanked the images', () => {
    const throttle = sent()
    throttle.invalidate()
    expect(throttle.isDue(frame(), 10)).toBe(true)
  })

  it('redraws when the rebuild came in the middle of a frame', () => {
    const throttle = new FrameThrottle(TIMING)
    throttle.start(frame(), 0)
    throttle.invalidate()
    throttle.finish(200)
    expect(throttle.isDue(frame(), 210)).toBe(true)
  })

  it('tries a failed frame again, but not before the interval', () => {
    const throttle = new FrameThrottle(TIMING)
    throttle.start(frame(), 0)
    throttle.finish(null)
    expect(throttle.isDue(frame(), 100)).toBe(false)
    expect(throttle.isDue(frame(), 2_000)).toBe(true) // counts as a slow link
  })
})
