import { describe, expect, it } from 'vitest'
import { MAP_HEIGHT, MARKER } from '../../src/map/map-image'
import { SCALES, ScalePicker, ZOOM_IN_DELAY_MS } from '../../src/map/scale'

const [near, middle, far] = SCALES.map(scale => scale.metresPerPixel)

describe('ScalePicker', () => {
  it('shows more road the faster you go', () => {
    expect(new ScalePicker().update(1.4, 0)).toBe(near)
    expect(new ScalePicker().update(14, 0)).toBe(middle)
    expect(new ScalePicker().update(30, 0)).toBe(far)
  })
  it('keeps small roads apart, with enough road ahead to react', () => {
    const metresAhead = (speed: number) => new ScalePicker().update(speed, 0) * MARKER.y
    expect(metresAhead(14)).toBe(216) // 50 km/h
    expect(metresAhead(30)).toBe(432) // 108 km/h
    expect(MARKER.y).toBe(MAP_HEIGHT * 0.75)
  })
  it('zooms out at once', () => {
    const picker = new ScalePicker()
    picker.update(1, 0)
    expect(picker.update(14, 1000)).toBe(middle)
  })
  it('does not zoom in for a stop at a light', () => {
    const picker = new ScalePicker()
    picker.update(14, 0)
    expect(picker.update(0, 1_000)).toBe(middle)
    expect(picker.update(0, ZOOM_IN_DELAY_MS)).toBe(middle)
    picker.update(14, ZOOM_IN_DELAY_MS + 500) // moving again restarts the wait
    expect(picker.update(0, ZOOM_IN_DELAY_MS + 2_000)).toBe(middle)
  })
  it('zooms in after staying slow', () => {
    const picker = new ScalePicker()
    picker.update(14, 0)
    picker.update(1, 1_000)
    expect(picker.update(1, 1_000 + ZOOM_IN_DELAY_MS)).toBe(near)
  })
})
