import { describe, expect, it } from 'vitest'
import { MAX_POINTS, addStop, movePoint, removePoint } from '../../src/nav/itinerary'

const [a, b, c] = ['A', 'B', 'C'].map(name => ({ name, lat: 1, lon: 2 }))

describe('itinerary', () => {
  it('adds a stop before the destination, up to a limit', () => {
    expect(addStop([a, b], c).map(p => p.name)).toEqual(['A', 'C', 'B'])
    expect(() => addStop(Array(MAX_POINTS).fill(a), b)).toThrow('10 places')
  })
  it('moves points, also to and from the end', () => {
    expect(movePoint([a, b, c], c, -1)).toEqual([a, c, b])
    expect(movePoint([a, b, c], a, 1)).toEqual([b, a, c])
    expect(movePoint([a, b], a, -1)).toEqual([a, b])
  })
  it('keeps the last point and ignores points already passed', () => {
    expect(removePoint([a, b], b)).toEqual([a])
    expect(removePoint([a], a)).toEqual([a])
    expect(removePoint([a, b], c)).toEqual([a, b])
    expect(movePoint([a, b], c, 1)).toEqual([a, b])
  })
})
