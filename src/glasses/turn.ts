// The turn panel: arrow + distance, as data and as a canvas drawing.

import { formatDistance } from '../format'
import { toRadians } from '../location/geo'
import type { Step } from '../nav/directions'
import type { Units } from '../units'
import { boldFont, context2d } from './canvas'

export const TURN_WIDTH = 284
export const TURN_HEIGHT = 56

export type Arrow =
  | { kind: 'none' }
  | { kind: 'arrive' }
  | { kind: 'uturn'; left: boolean }
  | { kind: 'roundabout'; exit: string }
  /** degrees from straight ahead, right positive */
  | { kind: 'turn'; angle: number }

export interface TurnModel {
  arrow: Arrow
  distance: string
}

const ANGLES: Record<string, number> = {
  straight: 0, 'slight right': 45, right: 90, 'sharp right': 135,
  'slight left': -45, left: -90, 'sharp left': -135,
}

export function arrowFor(step: Step | null): Arrow {
  if (!step) return { kind: 'none' }
  if (step.type === 'arrive') return { kind: 'arrive' }
  if (step.type === 'roundabout' || step.type === 'rotary') return { kind: 'roundabout', exit: step.exit ? String(step.exit) : '' }
  // Mapbox has one "uturn"; which side it is on isn't given, so assume left.
  if (step.modifier === 'uturn') return { kind: 'uturn', left: true }
  return { kind: 'turn', angle: ANGLES[step.modifier ?? 'straight'] ?? 0 }
}

export const NO_TURN: TurnModel = { arrow: { kind: 'none' }, distance: '' }
/** closer than this, the panel says "now" */
const NOW_METRES = 15

export function turnModel(next: Step | null, toNext: number, units: Units): TurnModel {
  if (!next) return NO_TURN
  return { arrow: arrowFor(next), distance: toNext < NOW_METRES ? 'now' : formatDistance(toNext, units) }
}

export const turnKey = (model: TurnModel): string => JSON.stringify(model)

const CENTRE_X = 32

/** Arrow head at (x, y) pointing along `angle` (radians, 0 = up, clockwise). */
function drawArrowHead(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate(angle)
  ctx.beginPath()
  ctx.moveTo(0, -13)
  ctx.lineTo(12, 5)
  ctx.lineTo(-12, 5)
  ctx.closePath()
  ctx.fill()
  ctx.restore()
}

function drawTurnArrow(ctx: CanvasRenderingContext2D, degrees: number): void {
  const angle = toRadians(degrees)
  const length = degrees === 0 ? 14 : 18
  const bendY = Math.abs(degrees) > 90 ? 20 : 30
  const endX = CENTRE_X + length * Math.sin(angle)
  const endY = bendY - length * Math.cos(angle)
  ctx.beginPath()
  ctx.moveTo(CENTRE_X, 54)
  ctx.lineTo(CENTRE_X, bendY)
  ctx.lineTo(endX, endY)
  ctx.stroke()
  drawArrowHead(ctx, endX, endY, angle)
}

function drawUturn(ctx: CanvasRenderingContext2D, left: boolean): void {
  const side = left ? -1 : 1
  ctx.beginPath()
  ctx.moveTo(CENTRE_X - side * 11, 54)
  ctx.lineTo(CENTRE_X - side * 11, 20)
  ctx.arc(CENTRE_X, 20, 11, left ? 0 : Math.PI, left ? Math.PI : 0, left)
  ctx.lineTo(CENTRE_X + side * 11, 34)
  ctx.stroke()
  drawArrowHead(ctx, CENTRE_X + side * 11, 36, Math.PI)
}

function drawRoundabout(ctx: CanvasRenderingContext2D, exit: string): void {
  ctx.lineWidth = 5
  ctx.beginPath()
  ctx.arc(CENTRE_X, 28, 21, 0, Math.PI * 2)
  ctx.stroke()
  ctx.font = boldFont(24)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(exit, CENTRE_X, 29)
}

function drawArrival(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath()
  ctx.arc(CENTRE_X, 28, 20, 0, Math.PI * 2)
  ctx.stroke()
  ctx.beginPath()
  ctx.arc(CENTRE_X, 28, 8, 0, Math.PI * 2)
  ctx.fill()
}

function drawArrow(ctx: CanvasRenderingContext2D, arrow: Arrow): void {
  switch (arrow.kind) {
    case 'none': return
    case 'turn': return drawTurnArrow(ctx, arrow.angle)
    case 'uturn': return drawUturn(ctx, arrow.left)
    case 'roundabout': return drawRoundabout(ctx, arrow.exit)
    case 'arrive': return drawArrival(ctx)
  }
}

export function drawTurn(canvas: HTMLCanvasElement, model: TurnModel): void {
  canvas.width = TURN_WIDTH
  canvas.height = TURN_HEIGHT
  const ctx = context2d(canvas)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, TURN_WIDTH, TURN_HEIGHT)
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 7
  ctx.lineJoin = 'round'
  drawArrow(ctx, model.arrow)
  ctx.font = boldFont(40)
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(model.distance, 72, 30)
}
