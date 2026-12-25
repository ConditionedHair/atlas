import type { Route } from '../nav/directions'
import {
	METRES_PER_DEGREE,
	bearing,
	haversine,
	toRadians,
	type LatLon
} from './geo'
import type { LocationListener } from './source'

const DEFAULT_START: LatLon = { lat: 40.758, lon: -73.9855 }

export function startFakeLocation(
	mode: string,
	onLocation: LocationListener,
	start = DEFAULT_START
): () => void {
	const drive = mode === 'drive'
	const radius = drive ? 600 : 200
	const mps = drive ? 14 : 1.4
	const metresPerDegreeLon =
		METRES_PER_DEGREE * Math.cos(toRadians(start.lat))
	let a = 0
	let seed = 7
	const random = () => {
		seed = (seed * 16807) % 2147483647
		return (seed / 2147483647) * 2 - 1
	}
	let last = Date.now()
	const id = setInterval(() => {
		const now = Date.now()
		a += (mps * (now - last)) / 1000 / radius
		last = now
		const jitter = 2
		onLocation({
			latitude:
				start.lat +
				(radius * Math.cos(a) + jitter * random()) / METRES_PER_DEGREE,
			longitude:
				start.lon +
				(radius * Math.sin(a) + jitter * random()) / metresPerDegreeLon,
			accuracy: 5,
			timestamp: now
		})
	}, 1000)
	return () => clearInterval(id)
}

export function startFakeRoute(
	getRoute: () => Route | null,
	detour: boolean,
	onLocation: LocationListener,
	start = DEFAULT_START,
	mps = 12
): () => void {
	const pos: LatLon = { ...start }
	let route: Route | null = null
	let along = 0
	let detourAt = Infinity
	let detoured = false
	let straight: { left: number; course: number } | null = null
	let last = Date.now()
	const id = setInterval(() => {
		const now = Date.now()
		const d = (mps * (now - last)) / 1000
		last = now
		if (straight) {
			const r = toRadians(straight.course)
			pos.lat += (d * Math.cos(r)) / METRES_PER_DEGREE
			pos.lon +=
				(d * Math.sin(r)) /
				(METRES_PER_DEGREE * Math.cos(toRadians(pos.lat)))
			straight.left -= d
			if (straight.left <= 0) straight = null
		} else {
			const r = getRoute()
			if (r !== route) {
				route = r
				along = r ? nearestAlong(r, pos) : 0
				const turn = r?.steps.find(
					(s) => s.at > along + 60 && s.type === 'turn'
				)
				detourAt = detour && !detoured && turn ? turn.at : Infinity
			}
			if (route) {
				along = Math.min(route.distance, along + d)
				let i = 0
				while (
					i < route.coords.length - 2 &&
					route.cumDistance[i + 1] <= along
				)
					i++
				const [a, b] = [route.coords[i], route.coords[i + 1]]
				if (along >= detourAt) {
					const k = Math.max(
						0,
						route.cumDistance.findIndex((c) => c >= detourAt) - 1
					)
					const [p, q] = [route.coords[k], route.coords[k + 1]]
					straight = { left: 200, course: bearing(p, q) }
					detoured = true
					detourAt = Infinity
					Object.assign(pos, q)
				} else {
					const len = route.cumDistance[i + 1] - route.cumDistance[i]
					const f =
						len > 0
							? Math.min(1, (along - route.cumDistance[i]) / len)
							: 0
					pos.lat = a.lat + (b.lat - a.lat) * f
					pos.lon = a.lon + (b.lon - a.lon) * f
				}
			}
		}
		onLocation({
			latitude: pos.lat,
			longitude: pos.lon,
			accuracy: 5,
			timestamp: now
		})
	}, 1000)
	return () => clearInterval(id)
}

function nearestAlong(route: Route, pos: LatLon): number {
	let along = 0
	let closest = Infinity
	route.coords.forEach((coord, i) => {
		const distance = haversine(coord, pos)
		if (distance < closest) {
			closest = distance
			along = route.cumDistance[i]
		}
	})
	return along
}
