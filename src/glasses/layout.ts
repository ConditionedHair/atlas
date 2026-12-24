// Atlas glasses layout (576×288).
//
//   ┌──────────── 288 ────────────┬──────────── 288 ────────────┐
//   │ hud (image 288×112)         │ turn (image 284×56) ↱ 300 ft│
//   │  big speed · unit · limit   ├─────────────────────────────┤ 56
//   │  inverted when over limit   │ road (text) next street, ETA│
//   ├─────────────────────────────┴─────────────────────────────┤ 112
//   │ debug (text 576×32): fix age, accuracy  (long-press)      │ 144
//   ├───────────────────────────────────────────────────────────┤
//   │ map strip: mapLeft + mapRight (2 × image 288×144)         │
//   └───────────────────────────────────────────────────────────┘ 288
//
// Text containers can't change font size, so the large speed is drawn on a
// canvas and pushed as an image. A full-screen text container underneath
// captures input. Budget: 3 text + 4 images, which uses all 4 image slots.

import { ImageContainerProperty, MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk'
import { STRIP_HEIGHT } from '../map/strip'
import { boldFont, context2d } from './canvas'
import type { HudModel } from './hud'
import type { MenuEntry } from './menu'
import { TURN_HEIGHT, TURN_WIDTH } from './turn'

export const SCREEN_WIDTH = 576
export const SCREEN_HEIGHT = 288
export const HUD_WIDTH = 288
export const HUD_HEIGHT = 112
export const STRIP_TOP = 144
/** the widest image container the SDK allows */
export const STRIP_HALF_WIDTH = 288
const GAP = 4
const RIGHT_COLUMN = HUD_WIDTH + GAP

export interface Container {
  readonly id: number
  readonly name: string
}

export const CONTAINERS = {
  events: { id: 1, name: 'events' },
  hud: { id: 2, name: 'hud' },
  turn: { id: 3, name: 'turn' },
  road: { id: 4, name: 'road' },
  debug: { id: 5, name: 'debug' },
  mapLeft: { id: 6, name: 'mapLeft' },
  mapRight: { id: 7, name: 'mapRight' },
} as const satisfies Record<string, Container>

interface Box {
  x: number
  y: number
  width: number
  height: number
}

function textContainer(container: Container, box: Box, content: string, capturesInput = false): TextContainerProperty {
  return new TextContainerProperty({
    xPosition: box.x,
    yPosition: box.y,
    width: box.width,
    height: box.height,
    // No padding: a line is ~27 px, so any padding overflows the 32/56 px boxes
    // and the firmware draws a scrollbar.
    borderWidth: 0,
    borderColor: 0,
    paddingLength: 0,
    containerID: container.id,
    containerName: container.name,
    content,
    isEventCapture: capturesInput ? 1 : 0,
  })
}

function imageContainer(container: Container, box: Box): ImageContainerProperty {
  return new ImageContainerProperty({
    xPosition: box.x,
    yPosition: box.y,
    width: box.width,
    height: box.height,
    containerID: container.id,
    containerName: container.name,
  })
}

export interface PageLayout {
  containerTotalNum: number
  textObject: TextContainerProperty[]
  imageObject: ImageContainerProperty[]
  menuObject: MenuContainerProperty
}

/** The page, for both createStartUpPageContainer and rebuildPageContainer. */
export function buildPage(menu: MenuEntry[], road: string, debug: string): PageLayout {
  const textObject = [
    textContainer(CONTAINERS.events, { x: 0, y: 0, width: SCREEN_WIDTH, height: SCREEN_HEIGHT }, ' ', true),
    textContainer(
      CONTAINERS.road,
      { x: RIGHT_COLUMN, y: TURN_HEIGHT, width: SCREEN_WIDTH - RIGHT_COLUMN, height: HUD_HEIGHT - TURN_HEIGHT },
      road,
    ),
    textContainer(
      CONTAINERS.debug,
      { x: GAP, y: HUD_HEIGHT, width: SCREEN_WIDTH - GAP, height: STRIP_TOP - HUD_HEIGHT },
      debug,
    ),
  ]
  const imageObject = [
    imageContainer(CONTAINERS.hud, { x: 0, y: 0, width: HUD_WIDTH, height: HUD_HEIGHT }),
    imageContainer(CONTAINERS.turn, { x: RIGHT_COLUMN, y: 0, width: TURN_WIDTH, height: TURN_HEIGHT }),
    imageContainer(CONTAINERS.mapLeft, { x: 0, y: STRIP_TOP, width: STRIP_HALF_WIDTH, height: STRIP_HEIGHT }),
    imageContainer(CONTAINERS.mapRight, { x: STRIP_HALF_WIDTH, y: STRIP_TOP, width: STRIP_HALF_WIDTH, height: STRIP_HEIGHT }),
  ]
  const menuObject = new MenuContainerProperty({
    menuItems: menu.map(entry => new MenuItemProperty({ itemID: entry.id, itemName: entry.label })),
  })
  return { containerTotalNum: textObject.length + imageObject.length, textObject, imageObject, menuObject }
}

const SPEED_WIDTH = 176

/** Speed block on the left. Over the limit: solid block, black digits. */
function drawSpeed(ctx: CanvasRenderingContext2D, { speed, unit, over }: HudModel): void {
  if (over) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, SPEED_WIDTH, HUD_HEIGHT)
  }
  ctx.fillStyle = over ? '#000' : '#fff'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.font = boldFont(speed.length >= 3 ? 72 : 88)
  ctx.fillText(speed, SPEED_WIDTH / 2, 80)
  ctx.font = boldFont(20)
  ctx.fillText(over ? `${unit}  SLOW` : unit, SPEED_WIDTH / 2, 104)
}

/** Limit sign on the right: a ring with the number, like a posted limit. */
function drawLimitSign(ctx: CanvasRenderingContext2D, limit: string): void {
  const unknown = limit === '--'
  const x = SPEED_WIDTH + (HUD_WIDTH - SPEED_WIDTH) / 2
  const y = HUD_HEIGHT / 2
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = unknown ? 3 : 7
  ctx.beginPath()
  ctx.arc(x, y, 48, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = unknown ? '#888' : '#fff'
  ctx.font = boldFont(limit.length >= 3 ? 32 : 40)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(limit, x, y + 2)
}

/** Draw the speed / limit panel. Black is "off" on the glasses. */
export function drawHud(canvas: HTMLCanvasElement, model: HudModel): void {
  canvas.width = HUD_WIDTH
  canvas.height = HUD_HEIGHT
  const ctx = context2d(canvas)
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, HUD_WIDTH, HUD_HEIGHT)
  drawSpeed(ctx, model)
  drawLimitSign(ctx, model.limit)
}
