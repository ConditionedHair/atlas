// The turn panel: arrow + distance, as data and as a canvas drawing.

import { formatDistance } from '../format'
import { toRadians } from '../location/geo'
import type { Step } from '../nav/directions'
import type { RideMode } from '../transit/journey'
import { VEHICLE_PATHS, VEHICLE_SIZE } from '../transit/vehicles'
import type { Units } from '../units'
import { boldFont, context2d } from './canvas'
import { drawSegments, segmentWidth } from './segments'

export const TURN_WIDTH = 220
export const TURN_HEIGHT = 72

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
  /** the street to turn onto, or the current one without a trip */
  street: string
  /** big text instead of an arrow and a distance, e.g. "T1  4 min" */
  headline?: string
  /** drawn before the headline */
  vehicle?: RideMode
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

export const NO_TURN: TurnModel = { arrow: { kind: 'none' }, distance: '', street: '' }
/** closer than this, the panel says "now" */
const NOW_METRES = 15

export function turnModel(next: Step | null, toNext: number, units: Units, street = ''): TurnModel {
  if (!next) return NO_TURN
  return { arrow: arrowFor(next), distance: toNext < NOW_METRES ? 'now' : formatDistance(toNext, units), street }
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

const RIGHT = TURN_WIDTH - 2
const DIGIT_HEIGHT = 28
const DISTANCE_TOP = 8
const ARROW_SCALE = 0.72
/** width of the arrow drawings before scaling */
const ARROW_SIZE = 64

/** Draws the distance against the right edge and returns where it starts. */
function drawDistance(ctx: CanvasRenderingContext2D, distance: string): number {
  const [value, unit = ''] = distance.split(' ')
  const baseline = DISTANCE_TOP + DIGIT_HEIGHT
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'
  if (!unit) { // "now"
    ctx.font = boldFont(28)
    ctx.fillText(value, RIGHT, baseline)
    return RIGHT - ctx.measureText(value).width
  }
  ctx.font = boldFont(14)
  ctx.fillText(unit.toUpperCase(), RIGHT, baseline)
  const left = RIGHT - ctx.measureText(unit.toUpperCase()).width - 6 - segmentWidth(value, DIGIT_HEIGHT)
  drawSegments(ctx, value, left, DISTANCE_TOP, DIGIT_HEIGHT)
  return left
}

const HEADLINE_SIZES = [28, 24, 20]

/** 1.5 times the drawing, so that its edges stay sharp */
const VEHICLE_HEIGHT = 36
const VEHICLE_TOP = 7
const VEHICLE_GAP = 10

/** The largest size that fits, with the vehicle to its left. */
function drawHeadline(ctx: CanvasRenderingContext2D, headline: string, vehicle?: RideMode): void {
  const room = vehicle ? RIGHT - VEHICLE_HEIGHT - VEHICLE_GAP : RIGHT
  for (const size of HEADLINE_SIZES) {
    ctx.font = boldFont(size)
    if (ctx.measureText(headline).width <= room) break
  }
  ctx.textAlign = 'right'
  ctx.textBaseline = 'alphabetic'
  const text = fitText(ctx, headline, room)
  ctx.fillText(text, RIGHT, DISTANCE_TOP + DIGIT_HEIGHT)
  if (vehicle) drawVehicle(ctx, vehicle, Math.floor(RIGHT - ctx.measureText(text).width - VEHICLE_GAP - VEHICLE_HEIGHT))
}

function drawVehicle(ctx: CanvasRenderingContext2D, vehicle: RideMode, left: number): void {
  ctx.save()
  ctx.translate(left, VEHICLE_TOP)
  ctx.scale(VEHICLE_HEIGHT / VEHICLE_SIZE, VEHICLE_HEIGHT / VEHICLE_SIZE)
  ctx.fill(new Path2D(VEHICLE_PATHS[vehicle]), 'evenodd')
  ctx.restore()
}

/** Cuts text to a width, the panel's unless told otherwise. */
function fitText(ctx: CanvasRenderingContext2D, text: string, room = RIGHT): string {
  let fitted = text
  while (fitted && ctx.measureText(fitted).width > room) fitted = `${fitted.replace(/…$/, '').slice(0, -1).trimEnd()}…`
  return fitted
}

export function drawTurn(canvas: HTMLCanvasElement, model: TurnModel): void {
  canvas.width = TURN_WIDTH
  canvas.height = TURN_HEIGHT
  const ctx = context2d(canvas)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, TURN_WIDTH, TURN_HEIGHT)
  ctx.fillStyle = '#fff'
  ctx.strokeStyle = '#fff'
  if (model.distance) {
    const left = drawDistance(ctx, model.distance)
    ctx.save()
    ctx.translate(left - 6 - ARROW_SIZE * ARROW_SCALE, 2)
    ctx.scale(ARROW_SCALE, ARROW_SCALE)
    ctx.lineWidth = 6
    ctx.lineJoin = 'round'
    drawArrow(ctx, model.arrow)
    ctx.restore()
  }
  if (model.headline) drawHeadline(ctx, model.headline, model.vehicle)
  ctx.font = boldFont(18)
  ctx.textAlign = 'right'
  ctx.textBaseline = 'middle'
  // Without a turn the street moves up into the corner.
  ctx.fillText(fitText(ctx, model.street), RIGHT, model.distance || model.headline ? 58 : 14)
}
