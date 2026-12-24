// The turn panel: arrow + distance, as data and as a canvas drawing.

import type { Step } from '../nav/directions'
import type { Units } from '../units'

export const TURN_W = 284
export const TURN_H = 56

export type Arrow =
  | { kind: 'none' }
  | { kind: 'arrive' }
  | { kind: 'uturn'; left: boolean }
  | { kind: 'roundabout'; exit: string }
  /** degrees from straight ahead, right positive */
  | { kind: 'turn'; angle: number }

export interface TurnModel { arrow: Arrow; dist: string }

const ANGLES: Record<string, number> = {
  straight: 0, 'slight right': 45, right: 90, 'sharp right': 135,
  'slight left': -45, left: -90, 'sharp left': -135,
}

export function arrowFor(s: Step | null): Arrow {
  if (!s) return { kind: 'none' }
  if (s.type === 'arrive') return { kind: 'arrive' }
  if (s.type === 'roundabout' || s.type === 'rotary') return { kind: 'roundabout', exit: s.exit ? String(s.exit) : '' }
  // Mapbox has one "uturn"; which side it is on isn't given, so assume left.
  if (s.modifier === 'uturn') return { kind: 'uturn', left: true }
  return { kind: 'turn', angle: ANGLES[s.modifier ?? 'straight'] ?? 0 }
}

const step = (v: number, by: number) => Math.round(v / by) * by

/** Rounded so the number is glanceable and the panel isn't re-sent every second. */
export function formatDistance(m: number, units: Units): string {
  if (units === 'mph') {
    const ft = m * 3.28084
    if (ft < 1000) return `${step(ft, ft < 200 ? 20 : 50)} ft`
    const mi = m / 1609.344
    return `${mi < 9.95 ? mi.toFixed(1) : Math.round(mi)} mi`
  }
  if (m < 975) return `${step(m, m < 100 ? 10 : 50)} m`
  const km = m / 1000
  return `${km < 9.95 ? km.toFixed(1) : Math.round(km)} km`
}

export function formatDuration(s: number): string {
  const min = Math.max(1, Math.round(s / 60))
  return min < 60 ? `${min} min` : `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')}`
}

export function turnModel(next: Step | null, toNext: number, units: Units): TurnModel {
  return { arrow: arrowFor(next), dist: next ? (toNext < 15 ? 'now' : formatDistance(toNext, units)) : '' }
}

export const turnKey = (m: TurnModel) => JSON.stringify(m)
export const NO_TURN: TurnModel = { arrow: { kind: 'none' }, dist: '' }

export function drawTurn(canvas: HTMLCanvasElement, m: TurnModel): void {
  canvas.width = TURN_W
  canvas.height = TURN_H
  const c = canvas.getContext('2d')!
  c.fillStyle = '#000'
  c.fillRect(0, 0, TURN_W, TURN_H)
  c.fillStyle = c.strokeStyle = '#fff'
  c.lineWidth = 7
  c.lineJoin = 'round'
  const font = (px: number) => `bold ${px}px "Helvetica Neue", Arial, sans-serif`
  const head = (x: number, y: number, a: number) => {
    // Arrow head pointing along `a` (0 = up, clockwise).
    c.save()
    c.translate(x, y)
    c.rotate(a)
    c.beginPath()
    c.moveTo(0, -13)
    c.lineTo(12, 5)
    c.lineTo(-12, 5)
    c.closePath()
    c.fill()
    c.restore()
  }
  const a = m.arrow
  const cx = 32
  c.beginPath()
  if (a.kind === 'turn') {
    const r = (a.angle * Math.PI) / 180
    const len = a.angle === 0 ? 14 : 18
    const py = a.angle === 0 ? 30 : Math.abs(a.angle) > 90 ? 20 : 30
    const ex = cx + len * Math.sin(r)
    const ey = py - len * Math.cos(r)
    c.moveTo(cx, 54)
    c.lineTo(cx, py)
    c.lineTo(ex, ey)
    c.stroke()
    head(ex, ey, r)
  } else if (a.kind === 'uturn') {
    const s = a.left ? -1 : 1
    c.moveTo(cx - s * 11, 54)
    c.lineTo(cx - s * 11, 20)
    c.arc(cx, 20, 11, a.left ? 0 : Math.PI, a.left ? Math.PI : 0, a.left)
    c.lineTo(cx + s * 11, 34)
    c.stroke()
    head(cx + s * 11, 36, Math.PI)
  } else if (a.kind === 'roundabout') {
    c.lineWidth = 5
    c.arc(cx, 28, 21, 0, Math.PI * 2)
    c.stroke()
    c.font = font(24)
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(a.exit, cx, 29)
  } else if (a.kind === 'arrive') {
    c.arc(cx, 28, 20, 0, Math.PI * 2)
    c.stroke()
    c.beginPath()
    c.arc(cx, 28, 8, 0, Math.PI * 2)
    c.fill()
  }
  c.font = font(40)
  c.textAlign = 'left'
  c.textBaseline = 'middle'
  c.fillText(m.dist, 72, 30)
}
