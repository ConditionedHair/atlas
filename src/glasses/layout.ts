// Atlas glasses layout (576×288).
//
//   ┌──────────── 288 ────────────┬──────────── 288 ────────────┐
//   │ hud (image 288×112)         │ turn (image 284×56) ↱ 300 ft│
//   │  big speed · unit · limit   ├─────────────────────────────┤ 56
//   │  inverted when over limit   │ road (text) next street, ETA│
//   ├─────────────────────────────┴─────────────────────────────┤ 112
//   │ debug (text 576×32): fix age, accuracy  (long-press)      │ 144
//   ├───────────────────────────────────────────────────────────┤
//   │ reserved: map strip, 2 × image 288×144 (Phase 3)          │
//   └───────────────────────────────────────────────────────────┘ 288
//
// Text containers can't change font size, so the large speed is drawn on a
// canvas and pushed as an image. A full-screen text container underneath
// captures input. Budget: 3 text + 2 images now; Phase 3 adds 2 images,
// which uses all 4 image slots.

import { ImageContainerProperty, MenuContainerProperty, MenuItemProperty, TextContainerProperty } from '@evenrealities/even_hub_sdk'
import type { HudModel } from './hud'
import type { MenuEntry } from './menu'
import { TURN_H, TURN_W } from './turn'

export const SCREEN_W = 576
export const SCREEN_H = 288
export const HUD_W = 288
export const HUD_H = 112
export const STRIP_TOP = 144

export const C = {
  events: { id: 1, name: 'events' },
  hud: { id: 2, name: 'hud' },
  turn: { id: 3, name: 'turn' },
  road: { id: 4, name: 'road' },
  debug: { id: 5, name: 'debug' },
} as const

const text = (c: { id: number; name: string }, x: number, y: number, w: number, h: number, content: string, capture = 0) =>
  new TextContainerProperty({
    xPosition: x, yPosition: y, width: w, height: h,
    // No padding: a line is ~27 px, so any padding overflows the 32/56 px boxes
    // and the firmware draws a scrollbar.
    borderWidth: 0, borderColor: 0, paddingLength: 0,
    containerID: c.id, containerName: c.name, content, isEventCapture: capture,
  })

/** The page, for both createStartUpPageContainer and rebuildPageContainer. */
export function buildPage(menu: MenuEntry[], road: string, debug: string) {
  const textObject = [
    text(C.events, 0, 0, SCREEN_W, SCREEN_H, ' ', 1),
    text(C.road, HUD_W + 4, 56, SCREEN_W - HUD_W - 4, 56, road),
    text(C.debug, 4, HUD_H, SCREEN_W - 4, STRIP_TOP - HUD_H, debug),
  ]
  const image = (c: { id: number; name: string }, x: number, y: number, w: number, h: number) =>
    new ImageContainerProperty({ xPosition: x, yPosition: y, width: w, height: h, containerID: c.id, containerName: c.name })
  const imageObject = [image(C.hud, 0, 0, HUD_W, HUD_H), image(C.turn, HUD_W + 4, 0, TURN_W, TURN_H)]
  const menuObject = new MenuContainerProperty({
    menuItems: menu.map(m => new MenuItemProperty({ itemID: m.id, itemName: m.label })),
  })
  return { containerTotalNum: textObject.length + imageObject.length, textObject, imageObject, menuObject }
}

/** Draw the speed / limit panel. Black is "off" on the glasses. */
export function drawHud(canvas: HTMLCanvasElement, m: HudModel): void {
  canvas.width = HUD_W
  canvas.height = HUD_H
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = '#000'
  ctx.fillRect(0, 0, HUD_W, HUD_H)

  // Speed block (left 176 px). Over the limit: solid block, black digits.
  const SW = 176
  const fg = m.over ? '#000' : '#fff'
  if (m.over) {
    ctx.fillStyle = '#fff'
    ctx.fillRect(0, 0, SW, HUD_H)
  }
  ctx.fillStyle = fg
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  const size = m.speed.length >= 3 ? 72 : 88
  ctx.font = `bold ${size}px "Helvetica Neue", Arial, sans-serif`
  ctx.fillText(m.speed, SW / 2, 80)
  ctx.font = 'bold 20px "Helvetica Neue", Arial, sans-serif'
  ctx.fillText(m.over ? `${m.unit}  SLOW` : m.unit, SW / 2, 104)

  // Limit sign (right): a ring with the number, like a posted limit.
  const cx = SW + (HUD_W - SW) / 2
  const cy = HUD_H / 2
  const r = 48
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = m.limit === '--' ? 3 : 7
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.stroke()
  ctx.fillStyle = m.limit === '--' ? '#888' : '#fff'
  ctx.font = `bold ${m.limit.length >= 3 ? 32 : 40}px "Helvetica Neue", Arial, sans-serif`
  ctx.textBaseline = 'middle'
  ctx.fillText(m.limit, cx, cy + 2)
}
