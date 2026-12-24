// Map geometry as pure functions: Web Mercator, tile numbers, the heading-up
// projection onto the strip, and the part of the route that is still ahead.

import { toRadians, type LatLon } from '../location/geo'
import type { Route } from '../nav/directions'

/** Web Mercator position: x and y run 0..1 across the world, y pointing south. */
export interface WorldPoint {
  x: number
  y: number
}

/** Pixels on the strip, y pointing down. */
export interface ScreenPoint {
  x: number
  y: number
}

export interface TileId {
  z: number
  x: number
  y: number
}

export interface MapView {
  centre: LatLon
  /** degrees; null (not known yet) draws north up */
  heading: number | null
  metresPerPixel: number
}

const EQUATOR_METRES = 40_075_016.686
/** Web Mercator ends here, where the world map is square. */
const MAX_LATITUDE = 85.0511287798066
/** Tiles this close outside the strip count as in view, so they load before they are needed. */
const LOAD_MARGIN_PX = 72
/** spacing of the points that are checked when looking for tiles in view */
const SAMPLE_PX = 36

export const tileKey = ({ z, x, y }: TileId): string => `${z}/${x}/${y}`

export function toWorld({ lat, lon }: LatLon): WorldPoint {
  const latitude = toRadians(Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, lat)))
  return { x: (lon + 180) / 360, y: (1 - Math.asinh(Math.tan(latitude)) / Math.PI) / 2 }
}

/** The tile a point is in. */
export function worldTile({ x, y }: WorldPoint, zoom: number): TileId {
  const count = 2 ** zoom
  return {
    z: zoom,
    x: ((Math.floor(x * count) % count) + count) % count,
    y: Math.max(0, Math.min(count - 1, Math.floor(y * count))),
  }
}

/** Strip pixels per world unit at the centre's latitude. */
const pixelsPerWorld = ({ centre, metresPerPixel }: MapView): number =>
  (EQUATOR_METRES * Math.cos(toRadians(centre.lat))) / metresPerPixel

/** Maps world points to the strip: the centre lands on `marker` and the heading points up. */
export function createProjection(view: MapView, marker: ScreenPoint): (point: WorldPoint) => ScreenPoint {
  const centre = toWorld(view.centre)
  const scale = pixelsPerWorld(view)
  const angle = toRadians(view.heading ?? 0)
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  return ({ x, y }) => {
    let dx = x - centre.x
    dx -= Math.round(dx) // the short way round, across the date line
    const east = dx * scale
    const south = (y - centre.y) * scale
    return { x: marker.x + east * cos + south * sin, y: marker.y - east * sin + south * cos }
  }
}

/** Tiles under the strip and just outside it, the one under the marker first. */
export function tilesInView(
  view: MapView,
  marker: ScreenPoint,
  size: { width: number; height: number },
  zoom: number,
): TileId[] {
  const centre = toWorld(view.centre)
  const scale = pixelsPerWorld(view)
  const angle = toRadians(view.heading ?? 0)
  const sin = Math.sin(angle)
  const cos = Math.cos(angle)
  const found = new Map<string, TileId>()
  const add = (right: number, down: number): void => {
    // createProjection, backwards
    const tile = worldTile(
      { x: centre.x + (right * cos - down * sin) / scale, y: centre.y + (right * sin + down * cos) / scale },
      zoom,
    )
    found.set(tileKey(tile), tile)
  }
  add(0, 0)
  for (let x = -LOAD_MARGIN_PX; x <= size.width + LOAD_MARGIN_PX; x += SAMPLE_PX) {
    for (let y = -LOAD_MARGIN_PX; y <= size.height + LOAD_MARGIN_PX; y += SAMPLE_PX) add(x - marker.x, y - marker.y)
  }
  return [...found.values()]
}

/** The route from `along` metres onwards, for at most `maxMetres`. */
export function routeAhead({ coords, cumDistance }: Route, along: number, maxMetres: number): LatLon[] {
  const first = cumDistance.findIndex(distance => distance > along)
  if (first < 1) return []
  const [from, to] = [coords[first - 1], coords[first]]
  const share = (along - cumDistance[first - 1]) / (cumDistance[first] - cumDistance[first - 1])
  const line = [{ lat: from.lat + (to.lat - from.lat) * share, lon: from.lon + (to.lon - from.lon) * share }]
  for (let i = first; i < coords.length; i++) {
    line.push(coords[i])
    if (cumDistance[i] >= along + maxMetres) break
  }
  return line
}
