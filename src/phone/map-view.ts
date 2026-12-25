// The Mapbox map: draws the model and moves the camera. Loaded on demand.

import mapboxgl, {
	type FilterSpecification,
	type GeoJSONSource,
	type Map as MapboxMap,
	type Marker
} from 'mapbox-gl'
import 'mapbox-gl/dist/mapbox-gl.css'
import { angleDiff, haversine, type LatLon } from '../location/geo'
import { glide, type MapPose } from './glide'
import { isRide, type Journey } from '../transit/journey'
import { boardingMarker } from './boarding-marker'
import { createLensLayer } from './lens'
import type { MapModel } from './types'

const STYLE = 'mapbox://styles/mapbox/navigation-night-v1'
const ROUTE_COLOR = '#30d158'
const OTHER_ROUTE_COLOR = '#8e8e93'
/** space for the banner and the speed */
const TOP_INSET = 150
const EDGE = 48
/** from the left end of a boarding marker to the middle of its icon, which lies on the stop */
const BOARDING_ICON_MIDDLE = 14
const APPROACH_MS = 700
/** From further away the camera jumps instead of racing across the map. */
const MAX_SWING_METRES = 20_000

export interface MapEvents {
	/** the user moved the map */
	onMove(): void
	onFail(): void
}

interface Camera extends LatLon {
	zoom: number
	bearing: number
	pitch: number
	top: number
	bottom: number
	left: number
}

const sameItems = <T>(a: T[], b: T[]): boolean =>
	a.length === b.length && a.every((item, index) => item === b[index])

/** The lines of a journey's rides or of its walks. */
const legLines = ({ legs }: Journey, kind: 'ride' | 'walk'): LatLon[][] =>
	legs
		.filter((leg) => leg.kind === kind)
		.map((leg) =>
			leg.coords.length || !isRide(leg) ? leg.coords : leg.stops
		)
		.filter((line) => line.length > 1)

const lngLat = ({ lon, lat }: LatLon): [number, number] => [lon, lat]

export class MapView {
	private readonly map: MapboxMap
	private readonly puck: Marker
	private pins: Marker[] = []
	private boardings: Marker[] = []
	private loaded = false
	private drawnRoutes: MapModel['routes'] | null = null
	private drawnJourneys: MapModel['journeys'] = []
	private drawnChosen = -1
	private drawnPoints = ''
	private drawnPuck = ''
	private drawnCamera = ''
	private framedPlan = ''
	private model: MapModel | null = null
	private follow = true
	/** what the page last asked for */
	private followAsked = true
	private bottomInset = 0
	/** a finger is on the map: moving the camera now would cancel the gesture */
	private touching = false
	/** what is on screen, a little behind where we are */
	private shown: MapPose | null = null
	private approachNext = true
	private approachFrom: { camera: Camera; at: number } | null = null
	private frame = 0
	private tickedAt = 0
	/** the map has shown a real place, so camera moves can be animated */
	private placed: boolean

	constructor(
		container: HTMLElement,
		token: string,
		start: LatLon | null,
		events: MapEvents
	) {
		this.placed = start !== null
		this.map = new mapboxgl.Map({
			accessToken: token,
			container,
			style: STYLE,
			center: start ? lngLat(start) : [0, 20],
			zoom: start ? 14 : 1,
			attributionControl: false
		})
		this.map.addControl(
			new mapboxgl.AttributionControl({ compact: true }),
			'bottom-right'
		)
		const puck = document.createElement('div')
		puck.className = 'puck'
		this.puck = new mapboxgl.Marker({
			element: puck,
			rotationAlignment: 'map',
			pitchAlignment: 'map'
		})
		this.map.on('error', () => {
			if (!this.loaded) events.onFail()
		})
		// Only the user's own gestures carry an original event.
		const onGesture = (event: { originalEvent?: unknown }) => {
			if (!event.originalEvent) return
			this.follow = false // at once: the page only answers after the next frame
			events.onMove()
		}
		this.map.on('dragstart', onGesture)
		this.map.on('zoomstart', onGesture)
		this.map.on('rotatestart', onGesture)
		container.addEventListener('pointerdown', () => {
			this.touching = true
		})
		for (const type of ['pointerup', 'pointercancel'] as const)
			window.addEventListener(type, this.release)
		this.frame = requestAnimationFrame(this.tick)
	}

	/** Runs once the style is there; `update` does nothing before. */
	onLoad(callback: () => void): void {
		this.map.once('load', () => {
			this.addRouteLayers()
			this.map.addLayer(createLensLayer())
			this.loaded = true
			callback()
		})
	}

	private readonly release = (): void => {
		if (!this.touching) return
		this.touching = false
		this.approachNext = true
	}

	destroy(): void {
		cancelAnimationFrame(this.frame)
		for (const type of ['pointerup', 'pointercancel'] as const)
			window.removeEventListener(type, this.release)
		this.map.remove()
	}

	update(model: MapModel, follow: boolean, bottomInset: number): void {
		if (!this.loaded) return
		const before = this.model
		this.model = model
		if (bottomInset !== this.bottomInset) this.approachNext = true // glide to the new middle
		this.bottomInset = bottomInset
		if (follow !== this.followAsked || before?.mode !== model.mode) {
			this.followAsked = follow
			this.follow = follow
			this.framedPlan = ''
			this.drawnCamera = ''
			this.approachNext = true
		}
		this.puck.getElement().classList.toggle('stale', !model.live)
		this.drawRoutes(model)
		this.drawPoints(model.points)
		if (this.follow && model.mode === 'plan') this.frameTrip(model)
	}

	private addRouteLayers(): void {
		const layers = this.map.getStyle()?.layers ?? []
		// Free-flowing traffic is drawn in green too: keep only the jams.
		for (const layer of layers) {
			if (
				layer.type !== 'line' ||
				!layer.id.startsWith('traffic-') ||
				!layer.filter
			)
				continue
			const jam = [
				'match',
				['get', 'congestion'],
				['heavy', 'severe'],
				true,
				false
			]
			this.map.setFilter(layer.id, [
				'all',
				layer.filter,
				jam
			] as FilterSpecification)
		}
		// Over the roads but under the labels, so street names stay readable.
		const lastLine = layers.findLastIndex((layer) => layer.type === 'line')
		const labels = layers
			.slice(lastLine + 1)
			.find((layer) => layer.type === 'symbol')?.id
		for (const [id, color, width, dashes] of [
			['others', OTHER_ROUTE_COLOR, 5, null],
			['route', ROUTE_COLOR, 7, null],
			['walks', ROUTE_COLOR, 6, [0, 2]]
		] as const) {
			this.map.addSource(id, {
				type: 'geojson',
				data: { type: 'FeatureCollection', features: [] }
			})
			this.map.addLayer(
				{
					id,
					type: 'line',
					source: id,
					layout: { 'line-cap': 'round', 'line-join': 'round' },
					paint: {
						'line-color': color,
						'line-width': width,
						'line-emissive-strength': 1,
						...(dashes && { 'line-dasharray': [...dashes] })
					}
				},
				labels
			)
		}
	}

	private drawRoutes({ routes, journeys, chosen }: MapModel): void {
		const same = journeys.length
			? sameItems(journeys, this.drawnJourneys)
			: !this.drawnJourneys.length && routes === this.drawnRoutes
		if (same && chosen === this.drawnChosen) return
		this.drawnRoutes = routes
		this.drawnJourneys = journeys
		this.drawnChosen = chosen
		const setLines = (id: string, lines: LatLon[][]) =>
			this.map.getSource<GeoJSONSource>(id)?.setData({
				type: 'Feature',
				properties: {},
				geometry: {
					type: 'MultiLineString',
					coordinates: lines.map((line) => line.map(lngLat))
				}
			})
		const isChosen = (_: unknown, index: number) => index === chosen
		const isOther = (_: unknown, index: number) => index !== chosen
		const lines = (items: MapModel['routes'], trips: Journey[]) => [
			...items.map((route) => route.coords),
			...trips.flatMap((trip) => legLines(trip, 'ride'))
		]
		setLines(
			'others',
			lines(routes.filter(isOther), journeys.filter(isOther))
		)
		setLines(
			'route',
			lines(routes.filter(isChosen), journeys.filter(isChosen))
		)
		setLines(
			'walks',
			journeys.filter(isChosen).flatMap((trip) => legLines(trip, 'walk'))
		)
		this.drawBoardings(journeys[chosen])
	}

	private drawBoardings(journey: Journey | undefined): void {
		for (const marker of this.boardings) marker.remove()
		this.boardings = (journey?.legs ?? [])
			.filter(isRide)
			.map((ride) =>
				new mapboxgl.Marker({
					element: boardingMarker(ride),
					anchor: 'left',
					offset: [-BOARDING_ICON_MIDDLE, 0]
				})
					.setLngLat(lngLat(ride.stops[0]))
					.addTo(this.map)
			)
	}

	private drawPoints(points: MapModel['points']): void {
		const key = points.map((point) => `${point.lat},${point.lon}`).join(';')
		if (key === this.drawnPoints) return
		this.drawnPoints = key
		for (const pin of this.pins) pin.remove()
		this.pins = points.map((point, index) => {
			const element = document.createElement('div')
			const last = index === points.length - 1
			element.className = last ? 'map-pin end' : 'map-pin'
			element.textContent = last ? '' : String(index + 1)
			return new mapboxgl.Marker({ element })
				.setLngLat(lngLat(point))
				.addTo(this.map)
		})
	}

	/** Shows the whole plan. The other modes follow the position, frame by frame. */
	private frameTrip({ position, routes, journeys, points }: MapModel): void {
		const bottom = this.bottomPadding()
		const plan = `${bottom} ${routes.map((route) => route.distance).join()} ${journeys.map((journey) => journey.arrive).join()} ${this.drawnPoints}`
		if (plan === this.framedPlan) return
		this.framedPlan = plan
		const bounds = new mapboxgl.LngLatBounds()
		if (position) bounds.extend(lngLat(position))
		for (const point of points) bounds.extend(lngLat(point))
		for (const route of routes)
			for (const coord of route.coords) bounds.extend(lngLat(coord))
		for (const journey of journeys)
			for (const leg of journey.legs)
				for (const coord of leg.coords) bounds.extend(lngLat(coord))
		if (bounds.isEmpty()) return
		const top = Math.min(
			TOP_INSET,
			this.map.getContainer().clientHeight - bottom - 80
		)
		this.map.fitBounds(bounds, {
			padding: {
				top: Math.max(EDGE, top),
				bottom: bottom + EDGE / 2,
				left: EDGE,
				right: EDGE
			},
			bearing: 0,
			pitch: 0,
			maxZoom: 16,
			duration: 700
		})
	}

	/** The sheet may cover most of a small screen; keep some map to aim at. */
	private bottomPadding(): number {
		return Math.round(
			Math.min(
				this.bottomInset,
				this.map.getContainer().clientHeight * 0.6
			)
		)
	}

	private readonly tick = (now: number): void => {
		this.frame = requestAnimationFrame(this.tick)
		const { model } = this
		if (!this.loaded || !model) return
		const elapsed = now - this.tickedAt
		this.tickedAt = now
		const target =
			model.pose() ??
			(model.position && { position: model.position, heading: null })
		if (!target) return
		this.shown = glide(this.shown, target, elapsed)
		if (this.follow && !this.touching && model.mode !== 'plan')
			this.followPosition(this.shown, model.mode === 'trip', now)
		this.drawPuck(this.shown)
	}

	private drawPuck({ position, heading }: MapPose): void {
		const key = `${position.lat.toFixed(7)} ${position.lon.toFixed(7)} ${heading?.toFixed(1)}`
		if (key === this.drawnPuck) return
		this.drawnPuck = key
		this.puck.getElement().classList.toggle('pointing', heading !== null)
		this.puck
			.setLngLat(lngLat(position))
			.setRotation(heading ?? 0)
			.addTo(this.map)
	}

	private followPosition(
		{ position, heading }: MapPose,
		trip: boolean,
		now: number
	): void {
		const { clientWidth, clientHeight } = this.map.getContainer()
		const top = trip ? TOP_INSET : 0
		const bottom = this.bottomPadding()
		const goal: Camera = {
			lat: position.lat,
			lon: position.lon,
			zoom: trip ? 16.5 : 15,
			bearing: trip ? (heading ?? this.map.getBearing()) : 0,
			pitch: trip ? 45 : 0,
			// Even sizes put the marker on a whole pixel, so it doesn't shiver.
			top: top + ((clientHeight - top - bottom) % 2),
			bottom,
			left: clientWidth % 2
		}
		const camera = this.approach(goal, now)
		const key = Object.values(camera)
			.map((value) => value.toFixed(6))
			.join()
		if (key === this.drawnCamera) return // standing still: let the map rest
		this.drawnCamera = key
		this.map.jumpTo({
			center: lngLat(camera),
			zoom: camera.zoom,
			bearing: camera.bearing,
			pitch: camera.pitch,
			padding: {
				top: camera.top,
				bottom: camera.bottom,
				left: camera.left,
				right: 0
			}
		})
	}

	/** Swings from wherever the camera was onto the moving goal. */
	private approach(goal: Camera, now: number): Camera {
		if (this.approachNext) {
			this.approachNext = false
			const start = this.currentCamera()
			this.approachFrom =
				this.placed && haversine(start, goal) < MAX_SWING_METRES
					? { camera: start, at: now }
					: null
			this.placed = true
		}
		if (!this.approachFrom) return goal
		const time = (now - this.approachFrom.at) / APPROACH_MS
		if (time >= 1) {
			this.approachFrom = null
			return goal
		}
		const { camera } = this.approachFrom
		const share = 1 - (1 - Math.max(0, time)) ** 3
		const mix = (from: number, to: number) => from + (to - from) * share
		return {
			lat: mix(camera.lat, goal.lat),
			lon: mix(camera.lon, goal.lon),
			zoom: mix(camera.zoom, goal.zoom),
			bearing:
				camera.bearing +
				share * angleDiff(camera.bearing, goal.bearing),
			pitch: mix(camera.pitch, goal.pitch),
			top: mix(camera.top, goal.top),
			bottom: mix(camera.bottom, goal.bottom),
			left: mix(camera.left, goal.left)
		}
	}

	private currentCamera(): Camera {
		const { lng, lat } = this.map.getCenter()
		const { top = 0, bottom = 0, left = 0 } = this.map.getPadding()
		return {
			lat,
			lon: lng,
			zoom: this.map.getZoom(),
			bearing: this.map.getBearing(),
			pitch: this.map.getPitch(),
			top,
			bottom,
			left
		}
	}
}
