import {
  ImageRawDataUpdate,
  ImageRawDataUpdateResult,
  TextContainerUpgrade,
  type EvenAppBridge,
} from '@evenrealities/even_hub_sdk'

/**
 * Serialises every display write. The SDK requires image sends to be
 * non-concurrent and at least MIN_GAP_MS apart; text upgrades share the
 * same BLE link, so they go through the same queue.
 *
 * Images are "latest wins": if a frame for a container is still queued when
 * a newer one arrives, the older one is dropped, so a slow link never builds
 * a backlog of stale map frames.
 */
export class DisplayQueue {
  static readonly MIN_GAP_MS = 100
  private chain: Promise<void> = Promise.resolve()
  private lastImageAt = 0
  private pendingImage = new Map<number, Uint8Array>()
  /** rolling stats for the probe / tuning */
  readonly stats = { frames: 0, dropped: 0, failed: 0, lastMs: 0, avgMs: 0 }

  constructor(private readonly bridge: EvenAppBridge) {}

  text(containerID: number, containerName: string, content: string): Promise<void> {
    return this.enqueue(async () => {
      await this.bridge.textContainerUpgrade(new TextContainerUpgrade({ containerID, containerName, content }))
    })
  }

  image(containerID: number, containerName: string, bytes: Uint8Array): Promise<void> {
    if (this.pendingImage.has(containerID)) this.stats.dropped++
    const queued = this.pendingImage.has(containerID)
    this.pendingImage.set(containerID, bytes)
    if (queued) return this.chain // the already-queued job will send the newest bytes
    return this.enqueue(async () => {
      const latest = this.pendingImage.get(containerID)
      this.pendingImage.delete(containerID)
      if (!latest) return
      const wait = this.lastImageAt + DisplayQueue.MIN_GAP_MS - performance.now()
      if (wait > 0) await new Promise(r => setTimeout(r, wait))
      const start = performance.now()
      const result = await this.bridge.updateImageRawData(
        new ImageRawDataUpdate({ containerID, containerName, imageData: latest }),
      )
      const ms = performance.now() - start
      this.lastImageAt = performance.now()
      this.stats.frames++
      this.stats.lastMs = ms
      this.stats.avgMs = this.stats.avgMs === 0 ? ms : this.stats.avgMs * 0.8 + ms * 0.2
      if (!ImageRawDataUpdateResult.isSuccess(ImageRawDataUpdateResult.normalize(result))) {
        this.stats.failed++
        console.error('updateImageRawData', containerName, result)
      }
    })
  }

  /** Run any other display call (e.g. a page rebuild) in order with the rest. */
  run(job: () => Promise<void>): Promise<void> {
    return this.enqueue(job)
  }

  private enqueue(job: () => Promise<void>): Promise<void> {
    this.chain = this.chain.then(job).catch(err => console.error('display job failed', err))
    return this.chain
  }
}

/** Encode a canvas region as PNG bytes; the SDK converts PNG to 4-bit grey itself. */
export async function canvasToPng(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  const blob: Blob = await new Promise((resolve, reject) =>
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
  )
  return new Uint8Array(await blob.arrayBuffer())
}

/** Copy one horizontal slice of a wide canvas into its own canvas (for 288-wide containers). */
export function sliceCanvas(src: HTMLCanvasElement, x: number, width: number): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = width
  out.height = src.height
  out.getContext('2d')!.drawImage(src, x, 0, width, src.height, 0, 0, width, src.height)
  return out
}
