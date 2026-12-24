import { describe, expect, it } from 'vitest'
import { glide, type MapPose } from '../../src/phone/glide'
import { M } from '../nav/fixtures'

const pose = (north: number, heading: number | null = 0): MapPose => ({ position: { lat: north * M, lon: 0 }, heading })

describe('glide', () => {
  it('moves evenly at a steady speed, without steps', () => {
    let shown = pose(0)
    const steps: number[] = []
    for (let ms = 16; ms <= 3_200; ms += 16) {
      const next = glide(shown, pose(0.014 * ms), 16)
      steps.push((next.position.lat - shown.position.lat) / M)
      shown = next
    }
    for (const step of steps.slice(100)) expect(step).toBeCloseTo(0.224, 2)
  })
  it('spreads a correction over many frames', () => {
    const next = glide(pose(0), pose(10), 16)
    expect(next.position.lat / M).toBeGreaterThan(0)
    expect(next.position.lat / M).toBeLessThan(1)
  })
  it('turns the short way round', () => {
    const { heading } = glide(pose(0, 350), pose(0, 10), 100)
    expect(heading! > 350 || heading! < 10).toBe(true)
  })
  it('jumps to a first or far away place', () => {
    expect(glide(null, pose(5), 16)).toEqual(pose(5))
    const fix = { ...pose(5).position, t: 1, speed: undefined }
    expect(Object.keys(glide(null, { position: fix, heading: null }, 16).position)).toEqual(['lat', 'lon'])
    expect(glide(pose(0), pose(1_000), 16)).toEqual(pose(1_000))
  })
})
