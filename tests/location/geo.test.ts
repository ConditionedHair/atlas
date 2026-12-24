import { describe, expect, it } from 'vitest'
import { angleDiff, bearing, haversine } from '../../src/location/geo'

const at = (lat: number, lon: number) => ({ lat, lon })

describe('geo math', () => {
  it('haversine: 1 degree of latitude is ~111 km', () => {
    expect(haversine(at(0, 0), at(1, 0))).toBeCloseTo(111195, -2)
  })
  it('bearing: due north/east/south/west', () => {
    expect(bearing(at(0, 0), at(1, 0))).toBeCloseTo(0, 5)
    expect(bearing(at(0, 0), at(0, 1))).toBeCloseTo(90, 5)
    expect(bearing(at(1, 0), at(0, 0))).toBeCloseTo(180, 5)
    expect(bearing(at(0, 1), at(0, 0))).toBeCloseTo(270, 5)
  })
  it('angleDiff wraps across north', () => {
    expect(angleDiff(350, 10)).toBe(20)
    expect(angleDiff(10, 350)).toBe(-20)
    expect(angleDiff(0, 180)).toBe(180)
  })
})
