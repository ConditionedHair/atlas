// Puts together what the map shows: the view, the tiles for it, and the route.

import type { LatLon } from '../location/geo'
import type { Route } from '../nav/directions'
import { tilesInView, type MapView } from './geometry'
import type { Pose } from './predict'
import { roadHeading } from './road-heading'
import { ScalePicker } from './scale'
import { MARKER, MAP_HEIGHT, MAP_WIDTH, type MapFrame } from './map-image'
import { TILE_ZOOM, TileStore, type RoadTile, type TileStatus } from './tiles'

export interface MapInput extends Pose {
	/** m/s */
	speed: number
	route: Route | null
}

/** Shown on the map when there are no roads to draw. */
const NOTICES: Record<TileStatus, string> = {
	'no-token': 'No map:\nno Mapbox token',
	auth: 'No map:\ntoken rejected',
	offline: 'Map offline',
	error: 'Map error,\nretrying',
	idle: '',
	ok: ''
}
const MAP_SIZE = { width: MAP_WIDTH, height: MAP_HEIGHT }

export class MapPanel {
	private readonly tiles: TileStore
	private readonly scale = new ScalePicker()
	/** the roads of the last frame */
	private nearby: RoadTile[] = []

	/** `onLoad` runs when a frame would now look different because of tiles. */
	constructor(
		token: string | undefined,
		onLoad: () => void,
		fetchFn?: typeof fetch
	) {
		this.tiles = new TileStore(token, onLoad, fetchFn)
	}

	get status(): TileStatus {
		return this.tiles.status
	}

	/** `heading`, lined up with the road there if its tile has loaded. */
	roadHeading(position: LatLon, heading: number, onFoot: boolean): number {
		return roadHeading(this.nearby, position, heading, onFoot)
	}

	/** The map for this moment. Also starts loading the tiles it is missing. */
	frame(
		{ position, speed, heading, route, along }: MapInput,
		now = Date.now()
	): MapFrame {
		const view: MapView = {
			centre: position,
			heading,
			metresPerPixel: this.scale.update(speed, now)
		}
		const tiles = this.tiles.load(
			tilesInView(view, MARKER, MAP_SIZE, TILE_ZOOM),
			now
		)
		this.nearby = tiles
		return {
			view,
			tiles,
			route,
			along,
			notice: tiles.length ? '' : NOTICES[this.tiles.status]
		}
	}
}
