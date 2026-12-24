import { describe, expect, it } from 'vitest'
import { clipLine, formatClock, formatDistance, formatDuration } from '../src/format'

describe('format', () => {
  it('formats distances in both units', () => {
    expect(formatDistance(30, 'mph')).toBe('100 ft')
    expect(formatDistance(300, 'mph')).toBe('1000 ft')
    expect(formatDistance(1609.344, 'mph')).toBe('1.0 mi')
    expect(formatDistance(32187, 'mph')).toBe('20 mi')
    expect(formatDistance(84, 'kmh')).toBe('80 m')
    expect(formatDistance(980, 'kmh')).toBe('1.0 km')
  })
  it('formats durations', () => {
    expect(formatDuration(10)).toBe('1 min')
    expect(formatDuration(3900)).toBe('1 h 05')
  })
  it('formats clock times', () => {
    expect(formatClock(new Date(2026, 0, 1, 9, 5))).toBe('9:05')
  })
  it('clips long lines', () => {
    expect(clipLine('Main Street')).toBe('Main Street')
    expect(clipLine('x'.repeat(40))).toBe(`${'x'.repeat(27)}…`)
  })
})
