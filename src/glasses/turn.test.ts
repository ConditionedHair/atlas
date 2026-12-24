import { describe, expect, it } from 'vitest'
import { buildMenu, clipBytes } from './menu'
import { arrowFor, formatDistance, formatDuration, turnModel } from './turn'

const step = (type: string, modifier?: string, exit?: number) => ({ type, modifier, exit, name: '', instruction: '', at: 0 })

describe('turn panel', () => {
  it('picks arrows', () => {
    expect(arrowFor(step('turn', 'left'))).toEqual({ kind: 'turn', angle: -90 })
    expect(arrowFor(step('roundabout', 'right', 3))).toEqual({ kind: 'roundabout', exit: '3' })
    expect(arrowFor(step('turn', 'uturn')).kind).toBe('uturn')
    expect(arrowFor(step('arrive', 'left')).kind).toBe('arrive')
    expect(arrowFor(null).kind).toBe('none')
  })
  it('formats distances in both units', () => {
    expect(formatDistance(30, 'mph')).toBe('100 ft')
    expect(formatDistance(300, 'mph')).toBe('1000 ft')
    expect(formatDistance(1609.344, 'mph')).toBe('1.0 mi')
    expect(formatDistance(32187, 'mph')).toBe('20 mi')
    expect(formatDistance(84, 'kmh')).toBe('80 m')
    expect(formatDistance(980, 'kmh')).toBe('1.0 km')
  })
  it('formats durations and says "now" at the turn', () => {
    expect(formatDuration(10)).toBe('1 min')
    expect(formatDuration(3900)).toBe('1 h 05')
    expect(turnModel(step('turn', 'right'), 8, 'mph').dist).toBe('now')
  })
})

describe('glasses menu', () => {
  const place = (i: number) => ({ id: String(i), name: `Place ${i}`, query: 'x' })
  it('stays within 10 items with unique non-zero ids', () => {
    const m = buildMenu({ active: false, places: Array.from({ length: 15 }, (_, i) => place(i)), routes: [], chosen: 0 })
    expect(m).toHaveLength(10)
    expect(new Set(m.map(x => x.id)).size).toBe(10)
    expect(m.every(x => x.id > 0)).toBe(true)
    expect(m[9].action.do).toBe('save')
  })
  it('clips labels to 32 bytes without splitting characters', () => {
    const s = clipBytes('Go: Straße des 17. Juni, Charlottenburg')
    expect(new TextEncoder().encode(s).length).toBeLessThanOrEqual(32)
    expect(s.endsWith('…')).toBe(true)
    expect(clipBytes('Go: Home')).toBe('Go: Home')
  })
})
