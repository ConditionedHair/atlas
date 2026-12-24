// Draws the map: roads, the route ahead and the position marker.
// Black is "off" on the glasses, so everything is light on black, and the
// route is the brightest line.

import { boldFont, context2d } from '../glasses/canvas'
import type { Route } from '../nav/directions'
import { createProjection, routeAhead, toWorld, type MapView, type ScreenPoint } from './geometry'
import { SCALES } from './scale'
import type { RoadKind, RoadTile } from './tiles'

export const MAP_WIDTH = 144
export const MAP_HEIGHT = 144
/** Low on the map, so most of it shows what is ahead. */
export const MARKER: ScreenPoint = { x: MAP_WIDTH / 2, y: 108 }

export interface MapFrame {
  view: MapView
  tiles: RoadTile[]
  route: Route | null
  /** metres along the route */
  along: number
  /** why there is no map, or '' */
  notice: string
}

// Thin lines, so little light is in view and the images stay small. The
// simulator shows grey #999 and up at full brightness, so roads stay below
// that and only the route is white. Real glasses may need other values.
const ROAD_STYLES: Record<RoadKind, { width: number; colour: string }> = {
  path: { width: 1, colour: '#444' },
  minor: { width: 1.5, colour: '#555' },
  main: { width: 2, colour: '#777' },
  highway: { width: 3, colour: '#888' },
}
const ROUTE_WIDTH = 5
/** black edge that separates the route and the marker from what is below them */
const EDGE = 2
/** Beyond the map at every scale. A route that comes back later isn't drawn yet. */
const ROUTE_AHEAD_METRES = 3_000

function strokeLines(ctx: CanvasRenderingContext2D, lines: ScreenPoint[][], width: number, colour: string): void {
  ctx.lineWidth = width
  ctx.strokeStyle = colour
  ctx.beginPath()
  for (const line of lines) {
    line.forEach(({ x, y }, i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)))
  }
  ctx.stroke()
}

/** False when the line is certainly outside the map. */
export function mayBeVisible(line: ScreenPoint[], margin = ROUTE_WIDTH): boolean {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, y } of line) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return right >= -margin && left <= MAP_WIDTH + margin && bottom >= -margin && top <= MAP_HEIGHT + margin
}

function drawRoads(ctx: CanvasRenderingContext2D, { tiles, view }: MapFrame): void {
  const project = createProjection(view, MARKER)
  const lines: Record<RoadKind, ScreenPoint[][]> = { path: [], minor: [], main: [], highway: [] }
  // Driveways and paths only make a wider map harder to read.
  const showPaths = view.metresPerPixel <= SCALES[0].metresPerPixel
  for (const { roads } of tiles) {
    for (const { kind, points } of roads) {
      if (kind === 'path' && !showPaths) continue
      const line = points.map(project)
      if (mayBeVisible(line)) lines[kind].push(line)
    }
  }
  for (const kind of ['path', 'minor', 'main', 'highway'] as const) {
    strokeLines(ctx, lines[kind], ROAD_STYLES[kind].width, ROAD_STYLES[kind].colour)
  }
}

function drawRoute(ctx: CanvasRenderingContext2D, { view, along }: MapFrame, route: Route): void {
  const project = createProjection(view, MARKER)
  const line = routeAhead(route, along, ROUTE_AHEAD_METRES).map(point => project(toWorld(point)))
  strokeLines(ctx, [line], ROUTE_WIDTH + 2 * EDGE, '#000')
  strokeLines(ctx, [line], ROUTE_WIDTH, '#fff')
}

/** An arrow, or a dot while the heading isn't known. */
function drawMarker(ctx: CanvasRenderingContext2D, hasHeading: boolean): void {
  const { x, y } = MARKER
  ctx.beginPath()
  if (hasHeading) {
    ctx.moveTo(x, y - 12)
    ctx.lineTo(x + 9, y + 9)
    ctx.lineTo(x, y + 5)
    ctx.lineTo(x - 9, y + 9)
    ctx.closePath()
  } else {
    ctx.arc(x, y, 6, 0, Math.PI * 2)
  }
  ctx.lineWidth = 2 * EDGE + 2
  ctx.strokeStyle = '#000'
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.fill()
}

const LABEL_SIZE = 14

/** Text with a black edge, so it stays readable over roads. */
function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.font = boldFont(LABEL_SIZE)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 2 * EDGE
  ctx.strokeStyle = '#000'
  ctx.fillStyle = '#fff'
  text.split('\n').forEach((line, i) => {
    ctx.strokeText(line, x, y + i * (LABEL_SIZE + 4))
    ctx.fillText(line, x, y + i * (LABEL_SIZE + 4))
  })
}

export function drawMap(canvas: HTMLCanvasElement, frame: MapFrame): void {
  canvas.width = MAP_WIDTH
  canvas.height = MAP_HEIGHT
  const ctx = context2d(canvas)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, MAP_WIDTH, MAP_HEIGHT)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  drawRoads(ctx, frame)
  if (frame.route) drawRoute(ctx, frame, frame.route)
  drawMarker(ctx, frame.view.heading !== null)
  if (frame.view.heading === null) drawLabel(ctx, 'N ↑', 18, 12) // the map isn't heading-up yet
  if (frame.notice) drawLabel(ctx, frame.notice, MAP_WIDTH / 2, 40)
}
