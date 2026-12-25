import type { SpeedLimit } from '../limit/maxspeed'
import {
	METRES_PER_DEGREE,
	angleDiff,
	bearing,
	toRadians,
	type LatLon
} from '../location/geo'
import type { Fix } from '../location/motion'
import type { Route, Step } from './directions'

export const TRACKING = {
	offRouteMetres: 35,
	offRouteFixes: 3,
	wrongWaySpeed: 3,
	wrongWayDegrees: 120,
	arriveMetres: 25,
	maxAccuracy: 100
}

export interface Progress {
	along: number
	offset: number
	remaining: number
	remainingSeconds: number
	next: Step | null
	afterNext: Step | null
	toNext: number
	road: string
	limit: SpeedLimit
	offRoute: boolean
	arrived: boolean
}

interface Snap {
	seg: number
	along: number
	offset: number
}

export function isTrivial(step: Step): boolean {
	if (step.type === 'notification' || step.type === 'depart') return true
	return (
		(step.type === 'new name' || step.type === 'continue') &&
		(!step.modifier || step.modifier === 'straight')
	)
}

export class RouteTracker {
	private along = 0
	private bad = 0
	private started = false
	private last: Progress | null = null

	constructor(
		readonly route: Route,
		public leg = 0
	) {
		this.along = this.legStart
	}

	private get legStart(): number {
		return this.route.stops[this.leg - 1] ?? 0
	}

	private get legEnd(): number {
		return this.route.stops[this.leg] ?? this.route.distance
	}

	get progress(): Progress | null {
		return this.last
	}

	update(fix: Fix, speed: number, heading: number | null): Progress {
		if (this.last && (fix.accuracy ?? 0) > TRACKING.maxAccuracy)
			return this.last
		const limit = Math.max(TRACKING.offRouteMetres, fix.accuracy ?? 0)
		let s = this.started
			? this.snap(
					fix,
					Math.max(this.legStart, this.along - 60),
					Math.min(
						this.legEnd,
						this.along + Math.max(300, speed * 10)
					)
				)
			: this.snap(fix, this.legStart, this.legEnd)
		if (s.offset > limit) {
			const nearest = this.snap(fix, this.legStart, this.legEnd)
			if (nearest.offset <= limit) s = nearest
		}
		const onLine = s.offset <= limit
		const { coords } = this.route
		const course = bearing(coords[s.seg], coords[s.seg + 1])
		const wrongWay =
			onLine &&
			heading !== null &&
			speed >= TRACKING.wrongWaySpeed &&
			Math.abs(angleDiff(course, heading)) > TRACKING.wrongWayDegrees
		this.bad = onLine && !wrongWay ? 0 : this.bad + 1
		if (onLine) {
			this.along = s.along
			this.started = true
		}
		const offRoute = this.bad >= TRACKING.offRouteFixes
		if (onLine && !offRoute && s.offset <= TRACKING.offRouteMetres)
			this.passStops()
		this.last = this.describe(this.along, s, offRoute)
		return this.last
	}

	private passStops(): void {
		const { stops } = this.route
		while (
			this.leg < stops.length &&
			stops[this.leg] - this.along <= TRACKING.arriveMetres
		) {
			this.along = stops[this.leg]
			this.leg++
		}
	}

	private describe(along: number, s: Snap, offRoute: boolean): Progress {
		const r = this.route
		const remaining = Math.max(0, r.distance - along)
		const total = r.cumTime[r.cumTime.length - 1]
		let seg = 0
		while (seg < r.limits.length - 1 && r.cumDistance[seg + 1] <= along)
			seg++
		const len = r.cumDistance[seg + 1] - r.cumDistance[seg]
		const f = len > 0 ? Math.min(1, (along - r.cumDistance[seg]) / len) : 0
		const doneTime =
			r.cumTime[seg] + f * (r.cumTime[seg + 1] - r.cumTime[seg])
		const remainingSeconds =
			total > 0
				? r.duration * (1 - doneTime / total)
				: r.duration * (remaining / (r.distance || 1))
		const next =
			r.steps.find((step) => step.at > along && !isTrivial(step)) ??
			r.steps.at(-1) ??
			null
		const afterNext =
			next && next.type !== 'arrive'
				? (r.steps
						.slice(r.steps.indexOf(next) + 1)
						.find((step) => !isTrivial(step)) ?? null)
				: null
		const road =
			r.steps.findLast(
				(step) => step.at <= along && step.type !== 'arrive'
			)?.name ?? ''
		return {
			along,
			offset: s.offset,
			remaining,
			remainingSeconds,
			next,
			afterNext,
			toNext: next ? Math.max(0, next.at - along) : remaining,
			road,
			limit: r.limits[seg],
			offRoute,
			arrived:
				this.started &&
				!offRoute &&
				this.leg === r.stops.length &&
				s.offset <= TRACKING.offRouteMetres &&
				remaining <= TRACKING.arriveMetres
		}
	}

	private snap(p: LatLon, from: number, to: number): Snap {
		const { coords, cumDistance } = this.route
		const ky = METRES_PER_DEGREE
		const kx = ky * Math.cos(toRadians(p.lat))
		let best: Snap = { seg: 0, along: 0, offset: Infinity }
		for (let i = 0; i < coords.length - 1; i++) {
			if (cumDistance[i + 1] <= from) continue
			if (cumDistance[i] >= to) break
			const ax = (coords[i].lon - p.lon) * kx
			const ay = (coords[i].lat - p.lat) * ky
			const dx = (coords[i + 1].lon - coords[i].lon) * kx
			const dy = (coords[i + 1].lat - coords[i].lat) * ky
			const l2 = dx * dx + dy * dy
			const t =
				l2 > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / l2)) : 0
			const offset = Math.hypot(ax + t * dx, ay + t * dy)
			if (offset < best.offset)
				best = {
					seg: i,
					along:
						cumDistance[i] +
						t * (cumDistance[i + 1] - cumDistance[i]),
					offset
				}
		}
		return best.offset === Infinity && (from > 0 || to < Infinity)
			? this.snap(p, 0, Infinity)
			: best
	}
}
