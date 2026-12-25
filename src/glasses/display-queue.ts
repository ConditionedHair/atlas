import {
	ImageRawDataUpdate,
	ImageRawDataUpdateResult,
	TextContainerUpgrade,
	type EvenAppBridge
} from '@evenrealities/even_hub_sdk'

export type Priority = 'normal' | 'background'

interface PendingImage {
	bytes: Uint8Array
	sent: Promise<number | null>
}

export class DisplayQueue {
	static readonly MIN_GAP_MS = 100
	private readonly jobs: Record<Priority, (() => Promise<void>)[]> = {
		normal: [],
		background: []
	}
	private working = false
	private lastImageAt = 0
	private readonly pendingImages = new Map<number, PendingImage>()
	readonly stats = { frames: 0, dropped: 0, failed: 0, lastMs: 0, avgMs: 0 }

	constructor(private readonly bridge: EvenAppBridge) {}

	async text(
		containerID: number,
		containerName: string,
		content: string
	): Promise<void> {
		await this.enqueue(async () => {
			await this.bridge.textContainerUpgrade(
				new TextContainerUpgrade({
					containerID,
					containerName,
					content
				})
			)
		})
	}

	image(
		containerID: number,
		containerName: string,
		bytes: Uint8Array,
		priority: Priority = 'normal'
	): Promise<number | null> {
		const waiting = this.pendingImages.get(containerID)
		if (waiting) {
			this.stats.dropped++
			waiting.bytes = bytes
			return waiting.sent
		}
		const sent = this.enqueue(async () => {
			const latest = this.pendingImages.get(containerID)?.bytes ?? bytes
			this.pendingImages.delete(containerID)
			return this.sendImage(containerID, containerName, latest)
		}, priority)
		this.pendingImages.set(containerID, { bytes, sent })
		return sent
	}

	async run(job: () => Promise<void>): Promise<void> {
		await this.enqueue(job)
	}

	private async sendImage(
		containerID: number,
		containerName: string,
		imageData: Uint8Array
	): Promise<number | null> {
		const wait =
			this.lastImageAt + DisplayQueue.MIN_GAP_MS - performance.now()
		if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait))
		const start = performance.now()
		const result = await this.bridge.updateImageRawData(
			new ImageRawDataUpdate({ containerID, containerName, imageData })
		)
		const ms = performance.now() - start
		this.lastImageAt = performance.now()
		this.stats.frames++
		this.stats.lastMs = ms
		this.stats.avgMs =
			this.stats.avgMs === 0 ? ms : this.stats.avgMs * 0.8 + ms * 0.2
		if (
			ImageRawDataUpdateResult.isSuccess(
				ImageRawDataUpdateResult.normalize(result)
			)
		)
			return ms
		this.stats.failed++
		console.error('updateImageRawData', containerName, result)
		return null
	}

	private enqueue<T>(
		job: () => Promise<T>,
		priority: Priority = 'normal'
	): Promise<T | null> {
		return new Promise((resolve) => {
			this.jobs[priority].push(async () => {
				try {
					resolve(await job())
				} catch (error) {
					console.error('display job failed', error)
					resolve(null)
				}
			})
			void this.work()
		})
	}

	private async work(): Promise<void> {
		if (this.working) return
		this.working = true
		await Promise.resolve()
		for (;;) {
			const job = this.jobs.normal.shift() ?? this.jobs.background.shift()
			if (!job) break
			await job()
		}
		this.working = false
	}
}
