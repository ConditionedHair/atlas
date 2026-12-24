// Puts together what the map strip shows: the view, the tiles for it, and the route.

import type { LatLon } from '../location/geo'
import type { Route } from '../nav/directions'
import { tilesInView, type MapView } from './geometry'
import { ScalePicker } from './scale'
import { MARKER, STRIP_HEIGHT, STRIP_WIDTH, type StripFrame } from './strip'
import { TILE_ZOOM, TileStore, type TileStatus } from './tiles'

export interface StripInput {
  position: LatLon
  /** m/s */
  speed: number
  /** degrees, or null until we have moved */
  heading: number | null
  route: Route | null
  /** metres along the route */
  along: number
}

/** Shown on the strip when there are no roads to draw. */
const NOTICES: Record<TileStatus, string> = {
  'no-token': 'No map: no Mapbox token',
  auth: 'No map: token rejected',
  offline: 'Map offline',
  error: 'Map error, retrying',
  idle: '',
  ok: '',
}
const STRIP_SIZE = { width: STRIP_WIDTH, height: STRIP_HEIGHT }

export class MapStrip {
  private readonly tiles: TileStore
  private readonly scale = new ScalePicker()

  /** `onLoad` runs when a frame would now look different because of tiles. */
  constructor(token: string | undefined, onLoad: () => void, fetchFn?: typeof fetch) {
    this.tiles = new TileStore(token, onLoad, fetchFn)
  }

  get status(): TileStatus {
    return this.tiles.status
  }

  /** The strip for this moment. Also starts loading the tiles it is missing. */
  frame({ position, speed, heading, route, along }: StripInput, now = Date.now()): StripFrame {
    const view: MapView = { centre: position, heading, metresPerPixel: this.scale.update(speed, now) }
    const tiles = this.tiles.load(tilesInView(view, MARKER, STRIP_SIZE, TILE_ZOOM), now)
    return { view, tiles, route, along, notice: tiles.length ? '' : NOTICES[this.tiles.status] }
  }
}
