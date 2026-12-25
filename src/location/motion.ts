import type { AppLocation } from '@evenrealities/even_hub_sdk'
import { angleDiff, bearing, haversine, type LatLon } from './geo'

export interface Fix extends LatLon {
	t: number
	speed?: number
	heading?: number
	accuracy?: number
}

export function toFix(location: AppLocation): Fix {
	return {
		lat: location.latitude,
		lon: location.longitude,
		t: location.timestamp ?? Date.now(),
		speed: location.speed,
		heading: location.heading,
		accuracy: location.accuracy
	}
}

export interface Motion {
	speed: number
	heading: number | null
}

export interface MotionOptions {
	alpha?: number
	minSpeed?: number
	courseWindowMs?: number
	minCourseDist?: number
	speedWindowMs?: number
}

export class MotionTracker {
	private history: Fix[] = []
	private motion: Motion = { speed: 0, heading: null }
	private readonly alpha: number
	private readonly minSpeed: number
	private readonly courseWindowMs: number
	private readonly minCourseDist: number
	private readonly speedWindowMs: number

	constructor(options: MotionOptions = {}) {
		this.alpha = options.alpha ?? 0.4
		this.minSpeed = options.minSpeed ?? 1.0
		this.courseWindowMs = options.courseWindowMs ?? 15_000
		this.minCourseDist = options.minCourseDist ?? 8
		this.speedWindowMs = options.speedWindowMs ?? 3_000
	}

	update(fix: Fix, onFoot = false): Motion {
		const prev = this.history.at(-1)
		if (prev && fix.t <= prev.t) return { ...this.motion }

		this.history = this.history.filter(
			(old) => fix.t - old.t <= this.courseWindowMs
		)
		const isSparse = this.history.length === 0
		const rawSpeed =
			fix.speed !== undefined && fix.speed >= 0
				? fix.speed
				: this.derivedSpeed(fix, prev)
		const hostHeading =
			fix.heading !== undefined && fix.heading >= 0
				? fix.heading % 360
				: undefined
		const rawHeading = onFoot
			? (this.derivedCourse(fix) ??
				(this.motion.heading === null ? hostHeading : undefined))
			: (hostHeading ?? this.derivedCourse(fix))
		this.history.push(fix)

		if (rawSpeed !== undefined) {
			this.motion.speed = isSparse
				? rawSpeed
				: this.motion.speed +
					this.alpha * (rawSpeed - this.motion.speed)
		}
		if (rawHeading !== undefined && this.motion.speed >= this.minSpeed) {
			const { heading } = this.motion
			this.motion.heading =
				heading === null
					? rawHeading
					: (heading +
							this.alpha * angleDiff(heading, rawHeading) +
							360) %
						360
		}
		return { ...this.motion }
	}

	private derivedSpeed(fix: Fix, prev: Fix | undefined): number | undefined {
		let anchor = prev
		if (!anchor) return undefined
		for (let i = this.history.length - 2; i >= 0; i--) {
			if (fix.t - this.history[i].t > this.speedWindowMs) break
			anchor = this.history[i]
		}
		const seconds = (fix.t - anchor.t) / 1000
		return haversine(anchor, fix) / seconds
	}

	private derivedCourse(fix: Fix): number | undefined {
		for (let i = this.history.length - 1; i >= 0; i--) {
			const anchor = this.history[i]
			const noise = Math.max(
				this.minCourseDist,
				fix.accuracy ?? 0,
				anchor.accuracy ?? 0
			)
			if (haversine(anchor, fix) > noise) return bearing(anchor, fix)
		}
		return undefined
	}
}
