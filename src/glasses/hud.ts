// What the HUD shows, as plain data (testable without a canvas).

import type { SpeedLimit } from '../limit/maxspeed'
import { limitIn, speedIn, unitLabel, type Units } from '../units'

export interface HudModel {
  speed: string
  unit: string
  /** limit in display units, '--' when unknown, 'NL' (no limit) when none */
  limit: string
  over: boolean
}

/** Over the limit by more than this (display units) lights the indicator. */
export const OVER_TOLERANCE = 2

export function hudModel(speedMs: number | null, limit: SpeedLimit, units: Units): HudModel {
  const speed = speedMs === null ? null : speedIn(speedMs, units)
  let limitText = '--'
  let over = false
  if (limit.kind === 'limit') {
    const l = limitIn(limit.value, limit.unit, units)
    limitText = String(l)
    over = speed !== null && speed > l + OVER_TOLERANCE
  } else if (limit.kind === 'none') {
    limitText = 'NL'
  }
  return { speed: speed === null ? '--' : String(speed), unit: unitLabel(units), limit: limitText, over }
}

export const hudKey = (m: HudModel) => `${m.speed}|${m.unit}|${m.limit}|${m.over ? 1 : 0}`

const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
export function compass(deg: number | null): string {
  if (deg === null) return '--'
  return COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8]
}
