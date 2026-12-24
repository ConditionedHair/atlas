import { expect, it } from 'vitest'
import { DrivingDetector } from '../../src/location/driving'

it('starts at driving speed, lasts through a red light, and ends on foot', () => {
  const detector = new DrivingDetector()
  expect(detector.update(1.4, 0)).toBe(false)
  expect(detector.update(12, 1_000)).toBe(true)
  expect(detector.update(0, 2_000)).toBe(true)
  expect(detector.update(0, 200_000)).toBe(true)
  expect(detector.update(1.4, 201_000)).toBe(true)
  expect(detector.update(1.4, 222_000)).toBe(false)
})
