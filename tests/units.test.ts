import { describe, expect, it } from 'vitest'
import { defaultUnits, limitIn, otherUnits, parseUnits, speedIn, toKmh, toMph } from '../src/units'

describe('units', () => {
  it('speedIn rounds m/s to display units', () => {
    expect(speedIn(13.4112, 'mph')).toBe(30)
    expect(speedIn(13.8889, 'kmh')).toBe(50)
    expect(speedIn(0, 'mph')).toBe(0)
  })
  it('limitIn keeps native units and snaps converted ones to 5s', () => {
    expect(limitIn(25, 'mph', 'mph')).toBe(25)
    expect(limitIn(50, 'km/h', 'kmh')).toBe(50)
    expect(limitIn(50, 'km/h', 'mph')).toBe(30)
    expect(limitIn(30, 'mph', 'kmh')).toBe(50)
    expect(limitIn(70, 'mph', 'kmh')).toBe(115)
  })
  it('defaults and parsing', () => {
    expect(defaultUnits('en-US')).toBe('mph')
    expect(defaultUnits('en-GB')).toBe('mph')
    expect(defaultUnits('de-DE')).toBe('kmh')
    expect(defaultUnits('en')).toBe('kmh')
    expect(parseUnits('mph')).toBe('mph')
    expect(parseUnits('')).toBeNull()
    expect(otherUnits('mph')).toBe('kmh')
  })
})

describe('unit conversion', () => {
  it('converts m/s to km/h and mph', () => {
    expect(toKmh(10)).toBeCloseTo(36, 5)
    expect(toMph(10)).toBeCloseTo(22.369, 3)
  })
})
