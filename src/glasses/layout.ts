// Atlas glasses layout (576×288). The middle stays empty, so the road is clear.
//
//   ┌ 144 ┐                              ┌───── 220 ─────┐ 0
//   │     │                              │ turn  ↱ 0.2 mi│
//   ┌─────┐ 72                           │ street        │
//   │ map │      message (only when      └───────────────┘ 72
//   │ 144 │      there is one)                            76
//   │  ▲  │      debug (long-press)                       136
//   └─────┘ 216                          ┌───── 220 ─────┐ 192
//                                        │  ETA   23:02  │
//                                        │ (35)  [ 31 ]  │
//                                        └───────────────┘ 288
//
// The map is one image on purpose. An image can be at most 288×144, and two
// images arrive one after the other, which tears the map when it turns.
// A full-screen text container underneath captures input.

import {
	ImageContainerProperty,
	MenuContainerProperty,
	MenuItemProperty,
	TextContainerProperty
} from '@evenrealities/even_hub_sdk'
import { MAP_HEIGHT, MAP_WIDTH } from '../map/map-image'
import { boldFont, context2d } from './canvas'
import type { HudModel } from './hud'
import type { MenuEntry } from './menu'
import { drawSegments, segmentWidth } from './segments'
import { TURN_HEIGHT, TURN_WIDTH } from './turn'

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288
export const HUD_WIDTH = 220
export const HUD_HEIGHT = 96
const RIGHT_COLUMN = SCREEN_WIDTH - HUD_WIDTH
const MAP_TOP = (SCREEN_HEIGHT - MAP_HEIGHT) / 2

export interface Container {
	readonly id: number
	readonly name: string
}

export const CONTAINERS = {
	events: { id: 1, name: 'events' },
	hud: { id: 2, name: 'hud' },
	turn: { id: 3, name: 'turn' },
	message: { id: 4, name: 'message' },
	debug: { id: 5, name: 'debug' },
	map: { id: 6, name: 'map' }
} as const satisfies Record<string, Container>

interface Box {
	x: number
	y: number
	width: number
	height: number
}

function textContainer(
	container: Container,
	box: Box,
	content: string,
	capturesInput = false
): TextContainerProperty {
	return new TextContainerProperty({
		xPosition: box.x,
		yPosition: box.y,
		width: box.width,
		height: box.height,
		// No padding: a line is ~27 px, so any padding overflows the two-line boxes
		// and the firmware draws a scrollbar.
		borderWidth: 0,
		borderColor: 0,
		paddingLength: 0,
		containerID: container.id,
		containerName: container.name,
		content,
		isEventCapture: capturesInput ? 1 : 0
	})
}

function imageContainer(
	container: Container,
	box: Box
): ImageContainerProperty {
	return new ImageContainerProperty({
		xPosition: box.x,
		yPosition: box.y,
		width: box.width,
		height: box.height,
		containerID: container.id,
		containerName: container.name
	})
}

export interface PageLayout {
	containerTotalNum: number
	textObject: TextContainerProperty[]
	imageObject: ImageContainerProperty[]
	menuObject: MenuContainerProperty
}

/** The page, for both createStartUpPageContainer and rebuildPageContainer. */
export function buildPage(
	menu: MenuEntry[],
	message: string,
	debug: string
): PageLayout {
	const textObject = [
		textContainer(
			CONTAINERS.events,
			{ x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT },
			' ',
			true
		),
		textContainer(
			CONTAINERS.message,
			{ x: 292, y: 76, width: 284, height: 56 },
			message
		),
		textContainer(
			CONTAINERS.debug,
			{ x: 152, y: 136, width: 424, height: 56 },
			debug
		)
	]
	const imageObject = [
		imageContainer(CONTAINERS.hud, {
			x: RIGHT_COLUMN,
			y: SCREEN_HEIGHT - HUD_HEIGHT,
			width: HUD_WIDTH,
			height: HUD_HEIGHT
		}),
		imageContainer(CONTAINERS.turn, {
			x: SCREEN_WIDTH - TURN_WIDTH,
			y: 0,
			width: TURN_WIDTH,
			height: TURN_HEIGHT
		}),
		imageContainer(CONTAINERS.map, {
			x: 0,
			y: MAP_TOP,
			width: MAP_WIDTH,
			height: MAP_HEIGHT
		})
	]
	const menuObject = new MenuContainerProperty({
		menuItems: menu.map(
			(entry) =>
				new MenuItemProperty({
					itemID: entry.id,
					itemName: entry.label
				})
		)
	})
	return {
		containerTotalNum: textObject.length + imageObject.length,
		textObject,
		imageObject,
		menuObject
	}
}

const SPEED_BOX = { x: 106, y: 27, width: 112, height: 67 }
const DIGIT_HEIGHT = 36

/** Speed in a thin box. Over the limit the box gets heavier; nothing flashes or fills. */
function drawSpeed(
	ctx: CanvasRenderingContext2D,
	{ speed, unit, over }: HudModel
): void {
	const { x, y, width, height } = SPEED_BOX
	ctx.strokeStyle = over ? '#fff' : '#555'
	ctx.lineWidth = over ? 4 : 1.5
	ctx.beginPath()
	ctx.roundRect(x, y, width, height, 10)
	ctx.stroke()
	const centre = x + width / 2
	ctx.strokeStyle = '#fff'
	ctx.fillStyle = '#fff'
	drawSegments(
		ctx,
		speed,
		centre - segmentWidth(speed, DIGIT_HEIGHT) / 2,
		y + 8,
		DIGIT_HEIGHT
	)
	ctx.font = boldFont(13)
	ctx.textAlign = 'center'
	ctx.textBaseline = 'middle'
	ctx.fillText(unit.toUpperCase(), centre, y + 56)
}

/** A small ring with the limit. An unknown limit shows nothing. */
function drawLimitSign(
	ctx: CanvasRenderingContext2D,
	{ limit, over }: HudModel
): void {
	if (limit === '--') return
	const x = 72
	const y = SPEED_BOX.y + SPEED_BOX.height / 2
	ctx.strokeStyle = over ? '#fff' : '#777'
	ctx.lineWidth = over ? 4 : 2
	ctx.beginPath()
	ctx.arc(x, y, 22, 0, Math.PI * 2)
	ctx.stroke()
	ctx.fillStyle = '#fff'
	ctx.font = boldFont(limit.length >= 3 ? 17 : 20)
	ctx.textAlign = 'center'
	ctx.textBaseline = 'middle'
	ctx.fillText(limit, x, y + 1)
}

/** Draw the speed, limit and arrival time. Black is "off" on the glasses. */
export function drawHud(canvas: HTMLCanvasElement, model: HudModel): void {
	canvas.width = HUD_WIDTH
	canvas.height = HUD_HEIGHT
	const ctx = context2d(canvas)
	ctx.fillStyle = '#000'
	ctx.fillRect(0, 0, HUD_WIDTH, HUD_HEIGHT)
	drawSpeed(ctx, model)
	drawLimitSign(ctx, model)
	if (!model.arrival) return
	ctx.fillStyle = '#fff'
	ctx.font = boldFont(18)
	ctx.textAlign = 'right'
	ctx.textBaseline = 'middle'
	ctx.fillText(`ETA ${model.arrival}`, HUD_WIDTH - 2, 11)
}
