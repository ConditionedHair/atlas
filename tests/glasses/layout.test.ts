import { describe, expect, it } from 'vitest'
import { CONTAINERS, SCREEN_HEIGHT, SCREEN_WIDTH, buildPage } from '../../src/glasses/layout'

describe('buildPage', () => {
  const page = buildPage([], 'Hello', ' ')
  const boxes = [...page.textObject, ...page.imageObject].map(item => ({
    name: item.containerName ?? '',
    left: item.xPosition ?? 0,
    top: item.yPosition ?? 0,
    right: (item.xPosition ?? 0) + (item.width ?? 0),
    bottom: (item.yPosition ?? 0) + (item.height ?? 0),
  }))

  it('fits the screen and the SDK image limits', () => {
    for (const box of boxes) {
      expect(Math.min(box.left, box.top)).toBeGreaterThanOrEqual(0)
      expect(box.right).toBeLessThanOrEqual(SCREEN_WIDTH)
      expect(box.bottom).toBeLessThanOrEqual(SCREEN_HEIGHT)
    }
    expect(page.imageObject.length).toBeLessThanOrEqual(4)
    for (const { width = 0, height = 0 } of page.imageObject) {
      expect(width).toBeLessThanOrEqual(288)
      expect(height).toBeLessThanOrEqual(144)
    }
  })

  it('draws the map as one image, so it cannot tear', () => {
    expect(page.imageObject.filter(image => image.containerName?.startsWith('map'))).toHaveLength(1)
  })

  it('overlaps nothing except the input layer', () => {
    const visible = boxes.filter(box => box.name !== CONTAINERS.events.name)
    for (const a of visible) {
      for (const b of visible) {
        if (a === b) continue
        const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top
        expect(apart, `${a.name} and ${b.name}`).toBe(true)
      }
    }
  })

  it('captures input in the full-screen layer only', () => {
    expect(page.textObject.filter(text => text.isEventCapture === 1).map(text => text.containerName)).toEqual(['events'])
  })
})
