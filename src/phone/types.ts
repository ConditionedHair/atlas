import type { Arrow } from '../glasses/turn'
import type { LatLon } from '../location/geo'
import type { Destination, Route } from '../nav/directions'
import type { Place, PlaceRole, SearchResult } from '../nav/places'
import type { MapPose } from './glide'
import type { PlanState } from '../nav/planner'
import type { Journey } from '../transit/journey'
import type { TravelMode } from '../transit/mode'
import type { JourneyOption, JourneyPart } from '../transit/text'
import type { Units } from '../units'

export type Mode = 'browse' | 'plan' | 'trip'

export interface Banner {
	arrow: Arrow | null
	title: string
	detail: string
}

export interface RouteOption {
	duration: string
	distance: string
	via: string
}

export interface MapModel {
	token: string | undefined
	mode: Mode
	position: LatLon | null
	live: boolean
	pose: () => MapPose | null
	routes: Route[]
	journeys: Journey[]
	chosen: number
	points: Destination[]
}

export interface TransitView {
	options: JourneyOption[]
	parts: JourneyPart[]
	ridesLeft: number
	running: boolean
}

export interface PhoneView {
	mode: Mode
	speed: string
	unit: string
	limit: string
	over: boolean
	units: Units
	banner: Banner | null
	profile: TravelMode
	places: Place[]
	points: Destination[]
	routes: RouteOption[]
	transit: TransitView | null
	chosen: number
	plan: { state: PlanState; error: string }
	trip: {
		arrived: boolean
		eta: string
		duration: string
		distance: string
		error: string
	}
	map: MapModel
	debug: string
}

export interface PhoneActions {
	toggleUnits(): void
	setProfile(profile: TravelMode): void
	search(query: string): Promise<SearchResult[]>
	resolve(place: Place): Promise<Destination>
	plan(destination: Destination): void
	retryPlan(): void
	cancelPlan(): void
	chooseRoute(index: number): void
	startTrip(): void
	nextStep(): void
	previousStep(): void
	newOptions(): void
	endTrip(): () => void
	addStop(stop: Destination): void
	movePoint(point: Destination, by: number): void
	removePoint(point: Destination): void
	addPlace(name: string, where: string): Promise<string>
	setRolePlace(role: PlaceRole, where: string): Promise<string>
	removePlace(place: Place): () => void
}

export const messageOf = (error: unknown): string =>
	error instanceof Error ? error.message : String(error)
