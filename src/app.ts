import {
	DeviceConnectType,
	waitForEvenAppBridge,
	type AppLocation,
	type EvenAppBridge,
	type EvenHubEvent
} from '@evenrealities/even_hub_sdk'
import { parseConfig, type AppConfig } from './config'
import { arrivalTime, clipLine, formatClock } from './format'
import { hudModel, type HudModel } from './glasses/hud'
import { ExitCheck, pageState } from './glasses/exit-check'
import { gestureOf, isExit } from './glasses/input'
import { buildMenu, type MenuEntry } from './glasses/menu'
import { GlassesScreen } from './glasses/screen'
import {
	debugText,
	messageText,
	roadText,
	type CruiseState
} from './glasses/status-text'
import {
	nextReadout,
	tripLine,
	type Readout,
	type TripLeft
} from './glasses/trip-line'
import { NO_TURN, turnModel, type TurnModel } from './glasses/turn'
import { UNKNOWN_LIMIT, type SpeedLimit } from './limit/maxspeed'
import { SpeedLimitService } from './limit/service'
import { startFakeLocation, startFakeRoute } from './location/fake'
import { DrivingDetector } from './location/driving'
import type { LatLon } from './location/geo'
import { MotionTracker, toFix, type Fix, type Motion } from './location/motion'
import {
	FakeLocationSource,
	PhoneLocationSource,
	type LocationSource
} from './location/source'
import { MapPanel } from './map/map-panel'
import { predictPose, type Pose } from './map/predict'
import { TurnApproach, closeFollowing } from './nav/approach'
import type { Destination, Route } from './nav/directions'
import { addStop, movePoint, removePoint } from './nav/itinerary'
import { Navigator } from './nav/navigator'
import {
	ROLE_NAMES,
	makePlace,
	placeFor,
	resolvePlace,
	search,
	withRole,
	type Place,
	type PlaceRole
} from './nav/places'
import { TripPlanner } from './nav/planner'
import { renderPhonePage } from './phone/phone-page'
import type { PhoneActions } from './phone/types'
import { phoneView } from './phone/view'
import { DEMO_RELAY, demoFetch, startFakeTransit } from './transit/demo'
import type { TravelMode } from './transit/mode'
import { TransitPlanner } from './transit/planner'
import {
	journeyLeft,
	transitMessage,
	transitPanel,
	transitStateText
} from './transit/text'
import { TransitTrip } from './transit/trip'
import {
	createLastPositionSaver,
	loadLastPosition,
	loadPlaces,
	loadProfile,
	loadUnits,
	savePlaces,
	saveProfile,
	saveUnits,
	type LastPosition
} from './storage'
import { otherUnits, type Units } from './units'

const RENDER_INTERVAL_MS = 1_000
const MAP_INTERVAL_MS = 100
const NOTICE_MS = 4_000
const STOP_NOTICE_MS = 8_000
const LOOKUP_NOTICE_MS = 15_000
const LOOKUP_ERROR_MS = 6_000
const LOCATION_REFUSED_MS = 60_000

interface SavedState {
	units: Units
	places: Place[]
	profile: TravelMode
	lastPosition: LastPosition | null
}

async function loadSavedState(bridge: EvenAppBridge): Promise<SavedState> {
	return {
		units: await loadUnits(bridge),
		places: await loadPlaces(bridge),
		lastPosition: await loadLastPosition(bridge),
		profile: await loadProfile(bridge)
	}
}

const errorMessage = (error: unknown, fallback: string): string =>
	error instanceof Error ? error.message : fallback

class AtlasApp {
	private units: Units
	private places: Place[]
	private showDebug = false
	private readout: Readout = 'arrival'
	private lastFix: Fix | null = null
	private lastFixAt = 0
	private motion: Motion = { speed: 0, heading: null }
	private heading: number | null = null
	private notice = { text: '', until: 0 }
	private lookupId = 0
	private ready = false
	private rendering = false
	private exiting = false
	private ticker: ReturnType<typeof setInterval> | undefined
	private mapTicker: ReturnType<typeof setInterval> | undefined

	private readonly token: string | undefined
	private readonly lastPosition: LastPosition | null
	private readonly motionTracker = new MotionTracker()
	private readonly exitCheck = new ExitCheck(
		() =>
			pageState(
				() => this.screen.isOpen(),
				() => this.glassesConnected()
			),
		() => void this.shutDown()
	)
	private readonly turnApproach = new TurnApproach()
	private readonly drivingDetector = new DrivingDetector()
	private readonly limits: SpeedLimitService
	private readonly navigator: Navigator
	private readonly map: MapPanel
	private readonly planner: TripPlanner
	private travelMode: TravelMode
	private readonly transit: TransitTrip
	private readonly transitPlanner: TransitPlanner
	private readonly screen: GlassesScreen
	private readonly phoneActions: PhoneActions
	private readonly location: LocationSource
	private readonly saveLastPosition: (position: LastPosition) => void

	constructor(
		private readonly bridge: EvenAppBridge,
		private readonly config: AppConfig,
		saved: SavedState,
		private readonly root: HTMLElement
	) {
		this.token = config.mapboxToken
		this.units = saved.units
		this.places = saved.places
		this.lastPosition = saved.lastPosition
		this.saveLastPosition = createLastPositionSaver(bridge)
		this.limits = new SpeedLimitService(
			config.forcedLimit ? undefined : this.token
		)
		this.navigator = new Navigator(this.token, () => void this.render())
		this.travelMode =
			config.fakeMode === 'transit' ? 'transit' : saved.profile
		if (this.travelMode !== 'transit')
			this.navigator.profile = this.travelMode
		this.map = new MapPanel(this.token, () => this.updateMap())
		this.screen = new GlassesScreen(
			bridge,
			config.mapIntervalMs ?? undefined
		)
		this.navigator.onStop = (name, number, total) =>
			this.tell(
				`Stop ${number} of ${total}\n${clipLine(name)}`,
				STOP_NOTICE_MS
			)
		this.navigator.onEditRejected = () =>
			this.tell('No route that way.\nStops not changed.')
		this.planner = new TripPlanner(this.token, () => this.renderPhone())
		const demo = config.fakeMode === 'transit'
		const relay = demo ? DEMO_RELAY : config.relay
		const fetchFn = demo ? demoFetch() : undefined
		this.transit = new TransitTrip(
			relay,
			this.token,
			() => void this.render(),
			fetchFn
		)
		this.transitPlanner = new TransitPlanner(
			relay,
			() => this.renderPhone(),
			fetchFn
		)
		this.location = this.createLocationSource()
		this.phoneActions = {
			toggleUnits: () => void this.toggleUnits(),
			setProfile: (profile) => this.setProfile(profile),
			search: (query) => search(query, this.near(), this.token),
			resolve: (place) => resolvePlace(place, this.near(), this.token),
			plan: (destination) => this.setPlan([destination]),
			retryPlan: () => this.setPlan(this.plannedPoints),
			cancelPlan: () => this.clearPlan(),
			chooseRoute: (index) => this.chooseRoute(index),
			startTrip: () => this.startPlannedTrip(),
			endTrip: () => this.endTrip(),
			nextStep: () => this.transit.next(),
			previousStep: () => this.transit.previous(),
			newOptions: () => void this.askForOptions(),
			addStop: (stop) =>
				this.editPoints((points) => addStop(points, stop)),
			movePoint: (point, by) =>
				this.editPoints((points) => movePoint(points, point, by)),
			removePoint: (point) =>
				this.editPoints((points) => removePoint(points, point)),
			addPlace: (name, where) => this.addPlace(name, where),
			setRolePlace: (role, where) =>
				this.addPlace(ROLE_NAMES[role], where, role),
			removePlace: (place) => this.removePlace(place)
		}
		this.renderPhone()
	}

	async start(): Promise<void> {
		await this.screen.create(this.menu(), {
			message: this.messageText(),
			debug: ''
		})
		this.ready = true
		this.ticker = setInterval(() => {
			void this.transit.tick()
			void this.render()
			void this.exitCheck.tick()
		}, RENDER_INTERVAL_MS)
		this.mapTicker = setInterval(() => this.updateMap(), MAP_INTERVAL_MS)
		void this.render()

		if (!(await this.location.start()))
			this.tell(
				'Location refused.\nCheck the permission.',
				LOCATION_REFUSED_MS
			)
		this.bridge.onEvenHubEvent((event) => this.onGlassesEvent(event))
		if (this.config.destination) this.goOnFirstFix(this.config.destination)
	}

	private createLocationSource(): LocationSource {
		const { fakeMode, detour, fakeStart } = this.config
		const onLocation = (location: AppLocation) => this.onLocation(location)
		if (fakeMode === null)
			return new PhoneLocationSource(this.bridge, onLocation)
		if (fakeMode === 'transit')
			return new FakeLocationSource(() =>
				startFakeTransit(() => this.transit.journey, onLocation)
			)
		return new FakeLocationSource(() =>
			fakeMode === 'route'
				? startFakeRoute(
						() => this.navigator.route,
						detour,
						onLocation,
						fakeStart ?? undefined
					)
				: startFakeLocation(
						fakeMode,
						onLocation,
						fakeStart ?? undefined
					)
		)
	}

	private onLocation(location: AppLocation): void {
		if (this.exiting) return
		const fix = toFix(location)
		this.motion = this.motionTracker.update(
			fix,
			!this.drivingDetector.driving
		)
		this.lastFix = fix
		this.lastFixAt = Date.now()
		const { speed, heading } = this.motion
		const driving = this.drivingDetector.update(speed, this.lastFixAt)
		this.heading =
			heading !== null && !this.transit.riding
				? this.map.roadHeading(fix, heading, !driving)
				: heading
		this.saveLastPosition(fix)
		void this.navigator.onFix(fix, this.motion)
		void this.transit.onFix(fix, this.motion)
		if (
			this.planner.state === 'waiting' ||
			this.transitPlanner.state === 'waiting'
		)
			this.setPlan(this.plannedPoints)
		if (!this.isOnDrivingRoute() && !this.transit.riding)
			void this.limits.onFix(fix).then(() => this.render())
		void this.render()
	}

	private here(): LatLon | null {
		return this.lastFix
			? { lat: this.lastFix.lat, lon: this.lastFix.lon }
			: null
	}

	private near(): LatLon | null {
		return this.here() ?? this.lastPosition
	}

	private async render(): Promise<void> {
		if (!this.ready || this.exiting || this.rendering) return
		this.rendering = true
		try {
			await this.screen.update(
				this.menu(),
				this.hudModel(),
				this.turnModel(),
				() => ({
					message: this.messageText(),
					debug: this.showDebug ? this.debugText() : ''
				})
			)
			this.renderPhone()
		} finally {
			this.rendering = false
		}
	}

	private updateMap(): void {
		const pose = this.currentPose()
		if (!this.ready || this.exiting || !pose) return
		void this.screen.updateMap(
			this.map.frame({
				...pose,
				speed: this.motion.speed,
				route: this.guide().route
			})
		)
	}

	private guide(): {
		route: Route | null
		along: number
		offset: number
		active: boolean
	} {
		const { ridePath } = this.transit
		if (this.transit.riding && ridePath) {
			return {
				...ridePath,
				active: this.transit.status?.phase === 'ride'
			}
		}
		const { route, progress, state } = this.transit.active
			? this.transit.walk
			: this.navigator
		return {
			route,
			along: progress?.along ?? 0,
			offset: progress?.offset ?? Infinity,
			active: state === 'navigating'
		}
	}

	private currentPose(): Pose | null {
		if (!this.lastFix) return null
		const { route, along, offset, active } = this.guide()
		return predictPose(
			{
				position: this.lastFix,
				speed: this.motion.speed,
				heading: this.heading,
				route: active ? route : null,
				along,
				offset
			},
			Date.now() - this.lastFixAt
		)
	}

	private renderPhone(): void {
		const view = phoneView({
			hud: this.hudModel(),
			turn: this.turnModel(),
			road: this.roadText(),
			notice: this.currentNotice() !== '',
			debug: this.debugText(),
			units: this.units,
			places: this.places,
			position: this.near(),
			live: this.lastFix !== null,
			pose: () => this.currentPose(),
			navigator: this.navigator,
			planner: this.planner,
			travelMode: this.travelMode,
			transit: this.transit,
			transitPlanner: this.transitPlanner,
			token: this.token
		})
		renderPhonePage(this.root, view, this.phoneActions)
	}

	private tell(text: string, durationMs = NOTICE_MS): void {
		this.notice = { text, until: Date.now() + durationMs }
		void this.render()
	}

	private menu(): MenuEntry[] {
		if (this.transit.active) {
			const transit =
				this.transit.state === 'running'
					? { options: this.transit.options }
					: undefined
			return buildMenu({
				active: true,
				places: this.places,
				routes: [],
				chosen: 0,
				stopsLeft: 0,
				transit
			})
		}
		const { active, routes, chosen, stops } = this.navigator
		return buildMenu({
			active,
			places: this.places,
			routes,
			chosen,
			stopsLeft: stops.length
		})
	}

	private hudModel(): HudModel {
		if (!this.lastFix) return hudModel(null, UNKNOWN_LIMIT, this.units)
		const left = this.tripLeft()
		return hudModel(
			this.motion.speed,
			this.currentLimit(),
			this.units,
			left ? tripLine(this.readout, left, this.units) : ''
		)
	}

	private tripLeft(): TripLeft | null {
		if (this.transit.active) {
			const { state, status, journey } = this.transit
			if (state !== 'running' || !status || !journey) return null
			return {
				arrival: formatClock(new Date(journey.arrive)),
				seconds: journeyLeft(journey, status, Date.now()).seconds,
				metres: null
			}
		}
		const { state, progress } = this.navigator
		if (state !== 'navigating' || !progress) return null
		return {
			arrival: arrivalTime(progress.remainingSeconds),
			seconds: progress.remainingSeconds,
			metres: progress.remaining
		}
	}

	private turnModel(): TurnModel {
		if (!this.transit.active) return this.turnOf(this.navigator)
		const { state, status, journey, walk } = this.transit
		if (state !== 'running' || !status || !journey) return NO_TURN
		if (status.phase === 'walk' && walk.state === 'navigating')
			return this.turnOf(walk)
		const panel = transitPanel(status, journey, Date.now())
		return panel
			? {
					...NO_TURN,
					headline: panel.headline,
					street: panel.detail,
					vehicle: panel.vehicle
				}
			: NO_TURN
	}

	private turnOf({ state, progress, points, profile }: Navigator): TurnModel {
		if (state === 'idle')
			return { ...NO_TURN, street: this.limits.snapshot.road ?? '' }
		if (state !== 'navigating' || !progress) return NO_TURN
		const { next, afterNext, toNext } = progress
		const { speed } = this.motion
		const street = next?.type === 'arrive' ? points[0]?.name : next?.name
		return turnModel(next, toNext, this.units, street, {
			speed,
			near: this.turnApproach.isNear(next, toNext, speed),
			following: closeFollowing(next, afterNext, profile)
		})
	}

	private currentNotice(): string {
		return Date.now() < this.notice.until ? this.notice.text : ''
	}

	private cruiseState(): CruiseState {
		return {
			hasFix: this.lastFix !== null,
			heading: this.motion.heading,
			road: this.limits.snapshot.road
		}
	}

	private transitText(): string {
		const { active, state, status, journey } = this.transit
		if (!active) return ''
		if (state !== 'running' || !status || !journey)
			return transitStateText(this.transit)
		return transitMessage(status, journey, Date.now()) || ' '
	}

	private messageText(): string {
		return (
			this.currentNotice() ||
			this.transitText() ||
			messageText(this.navigator, this.cruiseState(), this.units)
		)
	}

	private roadText(): string {
		return (
			this.currentNotice() ||
			this.transitText() ||
			roadText(this.navigator, this.cruiseState(), this.units)
		)
	}

	private debugText(): string {
		return debugText({
			fix: this.lastFix,
			limitSource: this.config.forcedLimit
				? 'forced'
				: this.isOnDrivingRoute()
					? 'route'
					: 'matching',
			limit: this.limits.snapshot,
			routeOffset: this.navigator.progress?.offset ?? null,
			map: { status: this.map.status, frameMs: this.screen.mapMs },
			fake: this.config.fakeMode !== null
		})
	}

	private isOnDrivingRoute(): boolean {
		return (
			this.navigator.state === 'navigating' &&
			this.navigator.profile === 'driving-traffic'
		)
	}

	private currentLimit(): SpeedLimit {
		if (this.transit.riding) return UNKNOWN_LIMIT
		if (this.config.forcedLimit) return this.config.forcedLimit
		return this.isOnDrivingRoute()
			? (this.navigator.progress?.limit ?? UNKNOWN_LIMIT)
			: this.limits.snapshot.limit
	}

	private go(destination: Destination): void {
		this.lookupId++
		this.clearPlan()
		if (this.travelMode === 'transit') void this.transit.start(destination)
		else void this.navigator.start([destination])
	}

	private get plannedPoints(): Destination[] {
		return this.travelMode === 'transit'
			? this.transitPlanner.points
			: this.planner.points
	}

	private clearPlan(): void {
		this.planner.clear()
		this.transitPlanner.clear()
	}

	private chooseRoute(index: number): void {
		if (this.transit.active) this.transit.choose(index)
		else if (this.navigator.active) this.navigator.choose(index)
		else if (this.travelMode === 'transit')
			this.transitPlanner.choose(index)
		else this.planner.choose(index)
	}

	private async askForOptions(): Promise<void> {
		this.tell('Looking for options…', LOOKUP_NOTICE_MS)
		await this.transit.newOptions()
		const { options, error } = this.transit
		this.tell(
			options.length
				? 'Options are in\nthe menu'
				: error || 'No other options'
		)
	}

	private setPlan(points: Destination[]): void {
		if (this.travelMode === 'transit')
			return void this.transitPlanner.set(points, this.near())
		void this.planner.set(points, this.near(), this.navigator.profile)
	}

	private startPlannedTrip(): void {
		if (this.travelMode === 'transit') {
			const {
				points: [destination],
				journeys,
				chosen: index
			} = this.transitPlanner
			if (!destination || !journeys[index]) return
			this.lookupId++
			void this.transit.start(destination, journeys[index])
			this.clearPlan()
			return void this.render()
		}
		const { points, routes, chosen } = this.planner
		if (!points.length) return
		this.lookupId++
		void this.navigator.start(points, { routes, chosen })
		this.planner.clear()
		void this.render()
	}

	private editPoints(edit: (points: Destination[]) => Destination[]): void {
		if (this.travelMode === 'transit') return
		const { navigator, planner } = this
		const points = navigator.active ? navigator.points : planner.points
		const edited = edit(points)
		if (edited === points) return
		if (navigator.active) void navigator.setPoints(edited)
		else this.setPlan(edited)
	}

	private endTrip(): () => void {
		if (this.transit.active) return this.endTransitTrip()
		const { points, profile } = this.navigator
		this.lookupId++
		this.navigator.stop()
		return () => {
			if (this.navigator.active || this.transit.active || !points.length)
				return
			this.clearPlan()
			this.travelMode = profile
			this.navigator.profile = profile
			void this.navigator.start(points)
		}
	}

	private endTransitTrip(): () => void {
		const { destination, journey } = this.transit
		this.lookupId++
		this.transit.stop()
		return () => {
			if (this.navigator.active || this.transit.active || !destination)
				return
			this.clearPlan()
			this.travelMode = 'transit'
			void this.transit.start(destination, journey ?? undefined)
		}
	}

	private async goPlace(place: Place): Promise<void> {
		const lookupId = ++this.lookupId
		const name = clipLine(place.name)
		this.tell(`${name}\nLooking it up…`, LOOKUP_NOTICE_MS)
		try {
			const destination = await resolvePlace(
				place,
				this.near(),
				this.token
			)
			if (lookupId !== this.lookupId) return
			if (destination.address)
				this.tell(`${name}\n${clipLine(destination.address)}`)
			else this.tell('', 0)
			this.go(destination)
		} catch (error) {
			if (lookupId === this.lookupId)
				this.tell(
					`${name}\n${clipLine(errorMessage(error, 'Lookup failed'))}`,
					LOOKUP_ERROR_MS
				)
		}
	}

	private goOnFirstFix(query: string): void {
		const wait = setInterval(() => {
			if (!this.lastFix) return
			clearInterval(wait)
			void this.goPlace({ id: 'url', name: query, query })
		}, 200)
	}

	private setProfile(profile: TravelMode): void {
		const { navigator } = this
		const planned = this.plannedPoints
		this.travelMode = profile
		if (profile !== 'transit') navigator.profile = profile
		void saveProfile(this.bridge, profile)
		if (planned.length) {
			this.clearPlan()
			return this.setPlan(planned)
		}
		this.renderPhone()
		if (
			profile !== 'transit' &&
			navigator.active &&
			navigator.state !== 'arrived'
		)
			void navigator.start(navigator.points)
	}

	private async setPlaces(places: Place[]): Promise<boolean> {
		this.places = places
		this.renderPhone()
		const stored = await savePlaces(this.bridge, places)
		void this.render()
		return stored
	}

	private removePlace(place: Place): () => void {
		const index = this.places.indexOf(place)
		void this.setPlaces(this.places.filter((other) => other !== place))
		return () => {
			if (
				index < 0 ||
				this.places.includes(place) ||
				(place.role && placeFor(this.places, place.role))
			)
				return
			void this.setPlaces(this.places.toSpliced(index, 0, place))
		}
	}

	private async addPlace(
		name: string,
		where: string,
		role?: PlaceRole
	): Promise<string> {
		const spot = where.trim() || this.here()
		if (!spot)
			throw new Error('No GPS fix yet, so there is no spot to save.')
		const place = makePlace(name, spot)
		if (!place) throw new Error('Give the place a name.')
		const found = place.query
			? await resolvePlace(place, this.near(), this.token)
			: null
		if (
			!(await this.setPlaces(
				role
					? withRole(this.places, role, place)
					: [...this.places, place]
			))
		) {
			throw new Error(
				'Could not store it. It will be gone after a restart.'
			)
		}
		return found?.address ?? ''
	}

	private async saveSpot(): Promise<void> {
		const now = new Date()
		const name = `Spot ${now.getMonth() + 1}/${now.getDate()} ${formatClock(now)}`
		try {
			await this.addPlace(name, '')
			this.tell(`Saved\n${name}`)
		} catch (error) {
			this.tell(clipLine(errorMessage(error, 'Could not save')))
		}
	}

	private onGlassesEvent(event: EvenHubEvent): void {
		if (isExit(event)) return void this.shutDown()
		if (event.menuItemClickEvent)
			return this.onMenuItem(event.menuItemClickEvent.itemID)
		switch (gestureOf(event)) {
			case 'tap':
				return this.switchReadout()
			case 'double-tap':
				return this.askToExit()
			case 'long-press':
				this.showDebug = !this.showDebug
				return void this.render()
		}
	}

	private onMenuItem(itemId: number | undefined): void {
		const action = this.screen.menuAction(itemId)
		switch (action?.type) {
			case 'go':
				return void this.goPlace(action.place)
			case 'route':
				return this.navigator.choose(action.index)
			case 'end':
				return void this.endTrip()
			case 'skip':
				return void this.navigator.skipStop()
			case 'save':
				return void this.saveSpot()
			case 'next-step':
				return this.transit.next()
			case 'previous-step':
				return this.transit.previous()
			case 'new-options':
				return void this.askForOptions()
			case 'journey':
				return this.transit.choose(action.index)
		}
	}

	private switchReadout(): void {
		const left = this.tripLeft()
		if (!left) return
		this.readout = nextReadout(this.readout, left)
		void this.render()
	}

	private async toggleUnits(): Promise<void> {
		this.units = otherUnits(this.units)
		await saveUnits(this.bridge, this.units)
		void this.render()
	}

	private askToExit(): void {
		this.exitCheck.request()
		void this.bridge.shutDownPageContainer(1)
	}

	private async glassesConnected(): Promise<boolean> {
		const device = await this.bridge.getDeviceInfo()
		return device?.status.connectType === DeviceConnectType.Connected
	}

	private async shutDown(): Promise<void> {
		this.exiting = true
		clearInterval(this.ticker)
		clearInterval(this.mapTicker)
		await this.location.stop()
	}
}

export async function startApp(): Promise<void> {
	const root = document.querySelector<HTMLElement>('#app')
	if (!root) throw new Error('#app is missing from index.html')
	const config = parseConfig(
		location.search,
		import.meta.env.VITE_MAPBOX_TOKEN,
		import.meta.env.VITE_TRANSIT_URL,
		import.meta.env.VITE_TRANSIT_CODE
	)
	if (!config.mapboxToken && !config.forcedLimit) {
		console.info(
			'No VITE_MAPBOX_TOKEN: speed limits are off (shown as --).'
		)
	}
	const bridge = await waitForEvenAppBridge()
	await new AtlasApp(
		bridge,
		config,
		await loadSavedState(bridge),
		root
	).start()
}
