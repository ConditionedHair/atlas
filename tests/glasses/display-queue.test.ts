import type { EvenAppBridge, ImageRawDataUpdate, TextContainerUpgrade } from '@evenrealities/even_hub_sdk'
import { ImageRawDataUpdateResult } from '@evenrealities/even_hub_sdk'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DisplayQueue } from '../../src/glasses/display-queue'

const IMAGE_MS = 200

/** A bridge that records what reaches the glasses and takes time to send images. */
function fakeBridge(result = ImageRawDataUpdateResult.success) {
  const log: string[] = []
  let sending = 0
  const bridge = {
    updateImageRawData: async (update: ImageRawDataUpdate) => {
      expect(++sending).toBe(1)
      log.push(`${update.containerName}:${String(update.imageData)}`)
      await new Promise(resolve => setTimeout(resolve, IMAGE_MS))
      sending--
      return result
    },
    textContainerUpgrade: async (update: TextContainerUpgrade) => {
      log.push(`text:${update.content}`)
      return true
    },
  }
  return { log, bridge: bridge as unknown as EvenAppBridge }
}

const bytes = (n: number) => new Uint8Array([n])

describe('DisplayQueue', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('lets the panels go ahead of waiting map images', async () => {
    const { bridge, log } = fakeBridge()
    const queue = new DisplayQueue(bridge)
    void queue.image(6, 'left', bytes(1), 'background')
    void queue.image(7, 'right', bytes(1), 'background')
    await vi.advanceTimersByTimeAsync(10) // left is on its way
    void queue.image(2, 'hud', bytes(1))
    void queue.text(4, 'road', 'Elm St')
    await vi.runAllTimersAsync()
    expect(log).toEqual(['left:1', 'hud:1', 'text:Elm St', 'right:1'])
  })

  it('sends only the newest bytes of a waiting image, and both calls resolve then', async () => {
    const { bridge, log } = fakeBridge()
    const queue = new DisplayQueue(bridge)
    void queue.image(2, 'hud', bytes(1))
    await vi.advanceTimersByTimeAsync(10)
    const older = queue.image(3, 'turn', bytes(1))
    const newer = queue.image(3, 'turn', bytes(2))
    await vi.runAllTimersAsync()
    expect(log).toEqual(['hud:1', 'turn:2'])
    expect(await older).toBe(await newer)
    expect(queue.stats.dropped).toBe(1)
  })

  it('reports how long an image took, or null when it failed', async () => {
    const sent = new DisplayQueue(fakeBridge().bridge).image(6, 'left', bytes(1))
    await vi.runAllTimersAsync()
    expect(await sent).toBeGreaterThanOrEqual(IMAGE_MS)

    vi.spyOn(console, 'error').mockImplementation(() => {})
    const failed = new DisplayQueue(fakeBridge(ImageRawDataUpdateResult.sendFailed).bridge).image(6, 'left', bytes(1))
    await vi.runAllTimersAsync()
    expect(await failed).toBeNull()
  })

  it('keeps going after a job throws', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const { bridge, log } = fakeBridge()
    const queue = new DisplayQueue(bridge)
    void queue.run(async () => { throw new Error('lost') })
    void queue.text(4, 'road', 'still here')
    await vi.runAllTimersAsync()
    expect(log).toEqual(['text:still here'])
  })
})
