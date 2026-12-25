import { angleDiff, haversine } from '../location/geo'
import type { MapView } from './geometry'
import type { MapFrame } from './map-image'

export const MAP_TIMING = {
	minIntervalMs: 200,
	maxLinkShare: 0.8
}
export type MapTiming = typeof MAP_TIMING

const MIN_MOVE_PX = 1
const MIN_TURN_DEGREES = 2
const FAILED_LINK_MS = 1_000

function viewChanged(a: MapView, b: MapView): boolean {
	if (a.metresPerPixel !== b.metresPerPixel) return true
	if (haversine(a.centre, b.centre) / b.metresPerPixel >= MIN_MOVE_PX)
		return true
	if (a.heading === null || b.heading === null) return a.heading !== b.heading
	return Math.abs(angleDiff(a.heading, b.heading)) >= MIN_TURN_DEGREES
}

const tileKeys = (frame: MapFrame): string =>
	frame.tiles
		.map((tile) => tile.key)
		.sort()
		.join()

const looksDifferent = (a: MapFrame, b: MapFrame): boolean =>
	a.route !== b.route ||
	a.notice !== b.notice ||
	tileKeys(a) !== tileKeys(b) ||
	viewChanged(a.view, b.view)

export class FrameThrottle {
	private last: MapFrame | null = null
	private startedAt = -Infinity
	private linkMs = 0
	private sending = false
	private blank = true

	constructor(private readonly timing: MapTiming = MAP_TIMING) {}

	isDue(frame: MapFrame, now: number): boolean {
		if (this.sending) return false
		if (this.blank) return true
		const interval = Math.max(
			this.timing.minIntervalMs,
			this.linkMs / this.timing.maxLinkShare
		)
		return (
			now - this.startedAt >= interval &&
			(this.last === null || looksDifferent(this.last, frame))
		)
	}

	start(frame: MapFrame, now: number): void {
		this.sending = true
		this.blank = false
		this.last = frame
		this.startedAt = now
	}

	finish(linkMs: number | null): void {
		this.sending = false
		if (linkMs === null) this.last = null
		this.linkMs = linkMs ?? FAILED_LINK_MS
	}

	invalidate(): void {
		this.blank = true
	}
}
