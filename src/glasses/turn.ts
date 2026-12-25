import { formatDistance } from '../format'
import { toRadians } from '../location/geo'
import { isNow } from '../nav/approach'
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
	| { kind: 'turn'; angle: number }

export interface TurnModel {
	arrow: Arrow
	distance: string
	street: string
	near: boolean
	then: Arrow
	headline?: string
	vehicle?: RideMode
}

const ANGLES: Record<string, number> = {
	straight: 0,
	'slight right': 45,
	right: 90,
	'sharp right': 135,
	'slight left': -45,
	left: -90,
	'sharp left': -135
}

export function arrowFor(step: Step | null): Arrow {
	if (!step) return { kind: 'none' }
	if (step.type === 'arrive') return { kind: 'arrive' }
	if (step.type === 'roundabout' || step.type === 'rotary')
		return { kind: 'roundabout', exit: step.exit ? String(step.exit) : '' }
	if (step.modifier === 'uturn') return { kind: 'uturn', left: true }
	return { kind: 'turn', angle: ANGLES[step.modifier ?? 'straight'] ?? 0 }
}

export const NO_TURN: TurnModel = {
	arrow: { kind: 'none' },
	distance: '',
	street: '',
	near: false,
	then: { kind: 'none' }
}

export interface Approach {
	speed: number
	near: boolean
	following: Step | null
}

const FAR_AWAY: Approach = { speed: 0, near: false, following: null }

export function turnModel(
	next: Step | null,
	toNext: number,
	units: Units,
	street = '',
	{ speed, near, following }: Approach = FAR_AWAY
): TurnModel {
	if (!next) return NO_TURN
	return {
		arrow: arrowFor(next),
		distance: isNow(toNext, speed) ? 'now' : formatDistance(toNext, units),
		street,
		near,
		then: arrowFor(following)
	}
}

export const turnKey = (model: TurnModel): string => JSON.stringify(model)

const CENTRE_X = 32

function drawArrowHead(
	ctx: CanvasRenderingContext2D,
	x: number,
	y: number,
	angle: number
): void {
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
		case 'none':
			return
		case 'turn':
			return drawTurnArrow(ctx, arrow.angle)
		case 'uturn':
			return drawUturn(ctx, arrow.left)
		case 'roundabout':
			return drawRoundabout(ctx, arrow.exit)
		case 'arrive':
			return drawArrival(ctx)
	}
}

const RIGHT = TURN_WIDTH - 2
const DIGIT_HEIGHT = 28
const DISTANCE_TOP = 8
const ARROW_SIZE = 64
const FAR_SCALE = 0.72
const NEAR_SCALE = 0.85
const TILE = { top: 4, size: 64, radius: 10 }
const THEN = { width: 32, scale: 0.4, textY: 7, arrowTop: 15 }
const COLUMN_GAP = 6

export interface TurnColumns {
	arrowLeft: number
	arrowSize: number
	thenLeft: number
	streetRoom: number
}

export function turnColumns(
	distanceLeft: number,
	near: boolean,
	hasThen: boolean
): TurnColumns {
	const thenLeft = distanceLeft - COLUMN_GAP - THEN.width
	if (near)
		return {
			arrowLeft: 0,
			arrowSize: TILE.size,
			thenLeft,
			streetRoom: RIGHT - TILE.size - COLUMN_GAP
		}
	const arrowSize = ARROW_SIZE * FAR_SCALE
	return {
		arrowLeft: (hasThen ? thenLeft : distanceLeft) - COLUMN_GAP - arrowSize,
		arrowSize,
		thenLeft,
		streetRoom: RIGHT
	}
}

function drawScaledArrow(
	ctx: CanvasRenderingContext2D,
	arrow: Arrow,
	left: number,
	top: number,
	scale: number
): void {
	ctx.save()
	ctx.translate(left, top)
	ctx.scale(scale, scale)
	ctx.lineWidth = 6
	ctx.lineJoin = 'round'
	drawArrow(ctx, arrow)
	ctx.restore()
}

function drawTile(ctx: CanvasRenderingContext2D, arrow: Arrow): void {
	const inset = (TILE.size - ARROW_SIZE * NEAR_SCALE) / 2
	ctx.save()
	ctx.beginPath()
	ctx.roundRect(0, TILE.top, TILE.size, TILE.size, TILE.radius)
	ctx.fill()
	ctx.fillStyle = '#000'
	ctx.strokeStyle = '#000'
	drawScaledArrow(ctx, arrow, inset, TILE.top + inset, NEAR_SCALE)
	ctx.restore()
}

function drawThen(
	ctx: CanvasRenderingContext2D,
	arrow: Arrow,
	left: number
): void {
	ctx.save()
	ctx.fillStyle = '#999'
	ctx.font = boldFont(12)
	ctx.textAlign = 'center'
	ctx.textBaseline = 'middle'
	ctx.fillText('then', left + THEN.width / 2, THEN.textY)
	ctx.restore()
	const inset = (THEN.width - ARROW_SIZE * THEN.scale) / 2
	drawScaledArrow(ctx, arrow, left + inset, THEN.arrowTop, THEN.scale)
}

function drawDistance(ctx: CanvasRenderingContext2D, distance: string): number {
	const [value, unit = ''] = distance.split(' ')
	const baseline = DISTANCE_TOP + DIGIT_HEIGHT
	ctx.textAlign = 'right'
	ctx.textBaseline = 'alphabetic'
	if (!unit) {
		ctx.font = boldFont(28)
		ctx.fillText(value, RIGHT, baseline)
		return RIGHT - ctx.measureText(value).width
	}
	ctx.font = boldFont(14)
	ctx.fillText(unit.toUpperCase(), RIGHT, baseline)
	const left =
		RIGHT -
		ctx.measureText(unit.toUpperCase()).width -
		6 -
		segmentWidth(value, DIGIT_HEIGHT)
	drawSegments(ctx, value, left, DISTANCE_TOP, DIGIT_HEIGHT)
	return left
}

const HEADLINE_SIZES = [28, 24, 20]

const VEHICLE_HEIGHT = 36
const VEHICLE_TOP = 7
const VEHICLE_GAP = 10

function drawHeadline(
	ctx: CanvasRenderingContext2D,
	headline: string,
	vehicle?: RideMode
): void {
	const room = vehicle ? RIGHT - VEHICLE_HEIGHT - VEHICLE_GAP : RIGHT
	for (const size of HEADLINE_SIZES) {
		ctx.font = boldFont(size)
		if (ctx.measureText(headline).width <= room) break
	}
	ctx.textAlign = 'right'
	ctx.textBaseline = 'alphabetic'
	const text = fitText(ctx, headline, room)
	ctx.fillText(text, RIGHT, DISTANCE_TOP + DIGIT_HEIGHT)
	if (vehicle)
		drawVehicle(
			ctx,
			vehicle,
			Math.floor(
				RIGHT -
					ctx.measureText(text).width -
					VEHICLE_GAP -
					VEHICLE_HEIGHT
			)
		)
}

function drawVehicle(
	ctx: CanvasRenderingContext2D,
	vehicle: RideMode,
	left: number
): void {
	ctx.save()
	ctx.translate(left, VEHICLE_TOP)
	ctx.scale(VEHICLE_HEIGHT / VEHICLE_SIZE, VEHICLE_HEIGHT / VEHICLE_SIZE)
	ctx.fill(new Path2D(VEHICLE_PATHS[vehicle]), 'evenodd')
	ctx.restore()
}

function fitText(
	ctx: CanvasRenderingContext2D,
	text: string,
	room = RIGHT
): string {
	let fitted = text
	while (fitted && ctx.measureText(fitted).width > room)
		fitted = `${fitted.replace(/…$/, '').slice(0, -1).trimEnd()}…`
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
	let streetRoom = RIGHT
	if (model.distance) {
		const hasThen = model.then.kind !== 'none'
		const columns = turnColumns(
			drawDistance(ctx, model.distance),
			model.near,
			hasThen
		)
		streetRoom = columns.streetRoom
		if (model.near) drawTile(ctx, model.arrow)
		else drawScaledArrow(ctx, model.arrow, columns.arrowLeft, 2, FAR_SCALE)
		if (hasThen) drawThen(ctx, model.then, columns.thenLeft)
	}
	if (model.headline) drawHeadline(ctx, model.headline, model.vehicle)
	ctx.font = boldFont(18)
	ctx.textAlign = 'right'
	ctx.textBaseline = 'middle'
	ctx.fillText(
		fitText(ctx, model.street, streetRoom),
		RIGHT,
		model.distance || model.headline ? 58 : 14
	)
}
