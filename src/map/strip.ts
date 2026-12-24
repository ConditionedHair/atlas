// Draws the map strip: roads, the route ahead and the position marker.
// Black is "off" on the glasses, so everything is light on black, and the
// route is the brightest line.

import { boldFont, context2d } from '../glasses/canvas'
import type { Route } from '../nav/directions'
import { createProjection, routeAhead, toWorld, type MapView, type ScreenPoint } from './geometry'
import { SCALES } from './scale'
import type { RoadKind, RoadTile } from './tiles'

export const STRIP_WIDTH = 576
export const STRIP_HEIGHT = 144
/** Low on the strip, so most of it shows what is ahead. */
export const MARKER: ScreenPoint = { x: STRIP_WIDTH / 2, y: 114 }

export interface StripFrame {
  view: MapView
  tiles: RoadTile[]
  route: Route | null
  /** metres along the route */
  along: number
  /** why there is no map, or '' */
  notice: string
}

// The simulator shows grey #999 and up at full brightness, so roads stay well
// below that and only the route is white. Real glasses may need other values.
const ROAD_STYLES: Record<RoadKind, { width: number; colour: string }> = {
  path: { width: 2, colour: '#222' },
  minor: { width: 3, colour: '#333' },
  main: { width: 4, colour: '#555' },
  highway: { width: 6, colour: '#666' },
}
const ROUTE_WIDTH = 9
/** black edge that separates the route and the marker from what is below them */
const EDGE = 3
/** Beyond the strip at every scale. A route that comes back later isn't drawn yet. */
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

/** False when the line is certainly outside the strip. */
export function mayBeVisible(line: ScreenPoint[], margin = ROUTE_WIDTH): boolean {
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
  for (const { x, y } of line) {
    left = Math.min(left, x)
    right = Math.max(right, x)
    top = Math.min(top, y)
    bottom = Math.max(bottom, y)
  }
  return right >= -margin && left <= STRIP_WIDTH + margin && bottom >= -margin && top <= STRIP_HEIGHT + margin
}

function drawRoads(ctx: CanvasRenderingContext2D, { tiles, view }: StripFrame): void {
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

function drawRoute(ctx: CanvasRenderingContext2D, { view, along }: StripFrame, route: Route): void {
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
    ctx.moveTo(x, y - 20)
    ctx.lineTo(x + 15, y + 16)
    ctx.lineTo(x, y + 8)
    ctx.lineTo(x - 15, y + 16)
    ctx.closePath()
  } else {
    ctx.arc(x, y, 10, 0, Math.PI * 2)
  }
  ctx.lineWidth = 2 * EDGE + 2
  ctx.strokeStyle = '#000'
  ctx.stroke()
  ctx.fillStyle = '#fff'
  ctx.fill()
}

/** Text with a black edge, so it stays readable over roads. */
function drawLabel(ctx: CanvasRenderingContext2D, text: string, x: number, y: number): void {
  ctx.font = boldFont(22)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 2 * EDGE
  ctx.strokeStyle = '#000'
  ctx.strokeText(text, x, y)
  ctx.fillStyle = '#fff'
  ctx.fillText(text, x, y)
}

export function drawStrip(canvas: HTMLCanvasElement, frame: StripFrame): void {
  canvas.width = STRIP_WIDTH
  canvas.height = STRIP_HEIGHT
  const ctx = context2d(canvas)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, STRIP_WIDTH, STRIP_HEIGHT)
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  drawRoads(ctx, frame)
  if (frame.route) drawRoute(ctx, frame, frame.route)
  drawMarker(ctx, frame.view.heading !== null)
  if (frame.view.heading === null) drawLabel(ctx, 'N ↑', 28, 18) // the map isn't heading-up yet
  if (frame.notice) drawLabel(ctx, frame.notice, STRIP_WIDTH / 2, 40)
}
