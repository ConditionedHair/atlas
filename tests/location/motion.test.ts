import { describe, expect, it } from 'vitest'
import { MotionTracker } from '../../src/location/motion'

describe('MotionTracker', () => {
  // ~0.0001 deg lat ≈ 11.1 m
  const step = 0.0001

  it('derives speed and heading from movement when host gives none', () => {
    const m = new MotionTracker({ alpha: 1 }) // alpha 1 = no smoothing
    m.update({ lat: 0, lon: 0, t: 0 })
    const r = m.update({ lat: step, lon: 0, t: 1000 })
    expect(r.speed).toBeCloseTo(11.1, 0)
    expect(r.heading).toBeCloseTo(0, 3)
  })

  it('prefers host speed and heading when valid', () => {
    const m = new MotionTracker({ alpha: 1 })
    const r = m.update({ lat: 0, lon: 0, t: 0, speed: 5, heading: 90 })
    expect(r).toEqual({ speed: 5, heading: 90 })
  })

  it('ignores invalid host values (-1) and freezes heading when stopped', () => {
    const m = new MotionTracker({ alpha: 1 })
    m.update({ lat: 0, lon: 0, t: 0, speed: 10, heading: 45 })
    const r = m.update({ lat: 0, lon: 0, t: 1000, speed: 0, heading: -1 })
    expect(r.speed).toBe(0)
    expect(r.heading).toBe(45)
  })

  it('does not take a course from GPS jitter smaller than accuracy', () => {
    const m = new MotionTracker({ alpha: 1, minSpeed: 0 })
    m.update({ lat: 0, lon: 0, t: 0, accuracy: 20 })
    const r = m.update({ lat: step, lon: 0, t: 1000, accuracy: 20 })
    expect(r.heading).toBeNull()
  })

  it('smooths heading the short way across north', () => {
    const m = new MotionTracker({ alpha: 0.5 })
    m.update({ lat: 0, lon: 0, t: 0, speed: 10, heading: 350 })
    const r = m.update({ lat: 0, lon: 0, t: 1000, speed: 10, heading: 10 })
    expect(r.heading).toBeCloseTo(0, 5)
  })
})

describe('MotionTracker course window', () => {
  // Walking north at 1.4 m/s with 1 Hz fixes: each step is ~1.4 m, below GPS noise.
  const mPerDegLat = 111195
  const walk = (m: MotionTracker, seconds: number, mps = 1.4, startT = 0, bearingDeg = 0) => {
    let r = m.update({ lat: 0, lon: 0, t: startT, accuracy: 5 })
    const out = [r]
    for (let s = 1; s <= seconds; s++) {
      const d = mps * s
      const lat = (d * Math.cos((bearingDeg * Math.PI) / 180)) / mPerDegLat
      const lon = (d * Math.sin((bearingDeg * Math.PI) / 180)) / mPerDegLat
      r = m.update({ lat, lon, t: startT + s * 1000, accuracy: 5 })
      out.push(r)
    }
    return out
  }

  it('finds a heading at walking pace once the window spans more than the noise', () => {
    const rs = walk(new MotionTracker(), 10)
    expect(rs[2].heading).toBeNull() // only 2.8 m moved
    const firstHeading = rs.findIndex(r => r.heading !== null)
    expect(firstHeading).toBeGreaterThan(0)
    expect(firstHeading).toBeLessThanOrEqual(7) // 8 m threshold at 1.4 m/s
    expect(rs[10].heading).toBeCloseTo(0, 0)
    expect(rs[10].speed).toBeCloseTo(1.4, 1)
  })

  it('follows an easterly walk', () => {
    const rs = walk(new MotionTracker(), 12, 1.4, 0, 90)
    expect(rs[12].heading).toBeCloseTo(90, 0)
  })

  it('on foot, goes by the movement and not by the way the phone points', () => {
    const m = new MotionTracker()
    const step = (metres: number, s: number, heading: number) =>
      m.update({ lat: metres / mPerDegLat, lon: 0, t: s * 1000, accuracy: 5, speed: 1.4, heading }, true)
    expect(step(0, 0, 10).heading).toBe(10) // nothing better yet
    let r = step(1.4, 1, 180)
    expect(r.heading).toBe(10) // not enough movement to say otherwise
    for (let s = 2; s <= 20; s++) r = step(1.4 * s, s, 180)
    expect(Math.min(r.heading!, 360 - r.heading!)).toBeLessThan(1)
  })

  it('ignores anchors older than the window', () => {
    const m = new MotionTracker({ alpha: 1, minSpeed: 0, courseWindowMs: 5000 })
    m.update({ lat: 0, lon: 0, t: 0 })
    // 20 s later, 3 m away: the old fix is outside the window, so no course
    const r = m.update({ lat: 3 / mPerDegLat, lon: 0, t: 20_000 })
    expect(r.heading).toBeNull()
  })

  it('uses the larger accuracy of either endpoint as the noise floor', () => {
    const m = new MotionTracker({ alpha: 1, minSpeed: 0 })
    m.update({ lat: 0, lon: 0, t: 0, accuracy: 30 })
    const r = m.update({ lat: 15 / mPerDegLat, lon: 0, t: 5000, accuracy: 5 })
    expect(r.heading).toBeNull()
  })

  it('does not derive a heading while standing still with jitter', () => {
    const m = new MotionTracker()
    let r = m.update({ lat: 0, lon: 0, t: 0, accuracy: 5 })
    for (let s = 1; s <= 15; s++) {
      const j = ((s % 3) - 1) * 2 // ±2 m wobble
      r = m.update({ lat: j / mPerDegLat, lon: -j / mPerDegLat, t: s * 1000, accuracy: 5 })
    }
    expect(r.heading).toBeNull()
  })

  it('skips duplicate or out-of-order fixes', () => {
    const m = new MotionTracker({ alpha: 1 })
    m.update({ lat: 0, lon: 0, t: 1000, speed: 3 })
    const r = m.update({ lat: 1, lon: 1, t: 1000 })
    expect(r.speed).toBe(3)
  })
})

describe('MotionTracker with sparse fixes', () => {
  // Fixes further apart than the 15 s course window, as from a locked phone.
  const mPerDegLat = 111195
  const north = (metres: number, seconds: number) => ({ lat: metres / mPerDegLat, lon: 0, t: seconds * 1000 })

  it('keeps deriving speed when every fix is outside the course window', () => {
    const m = new MotionTracker()
    m.update(north(0, 0))
    expect(m.update(north(200, 20)).speed).toBeCloseTo(10, 1)
    expect(m.update(north(300, 40)).speed).toBeCloseTo(5, 1)
  })

  it('drops a stale speed on the first fix after a single long gap', () => {
    const m = new MotionTracker()
    for (let s = 0; s <= 10; s++) m.update(north(20 * s, s))
    expect(m.update(north(200, 70)).speed).toBeCloseTo(0, 5) // has not moved for 60 s
  })

  it('does not blend a host speed with one from before a long gap', () => {
    const m = new MotionTracker()
    m.update({ ...north(0, 0), speed: 20 })
    expect(m.update({ ...north(200, 60), speed: 2 }).speed).toBe(2)
  })
})
