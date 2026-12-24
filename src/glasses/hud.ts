// What the HUD shows, as plain data (testable without a canvas).

import type { SpeedLimit } from '../limit/maxspeed'
import { limitIn, speedIn, unitLabel, type Units } from '../units'

export interface HudModel {
  speed: string
  unit: string
  /** limit in display units, '--' when unknown, 'NL' (no limit) when none */
  limit: string
  over: boolean
  /** arrival time, or '' without a trip */
  arrival: string
}

/** Over the limit by more than this (display units) lights the indicator. */
export const OVER_TOLERANCE = 2

export function hudModel(metresPerSecond: number | null, limit: SpeedLimit, units: Units, arrival = ''): HudModel {
  const speed = metresPerSecond === null ? null : speedIn(metresPerSecond, units)
  let limitText = '--'
  let over = false
  if (limit.kind === 'limit') {
    const shownLimit = limitIn(limit.value, limit.unit, units)
    limitText = String(shownLimit)
    over = speed !== null && speed > shownLimit + OVER_TOLERANCE
  } else if (limit.kind === 'none') {
    limitText = 'NL'
  }
  return { speed: speed === null ? '--' : String(speed), unit: unitLabel(units), limit: limitText, over, arrival }
}

export const hudKey = (model: HudModel): string => JSON.stringify(model)

const COMPASS_POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
export function compass(degrees: number | null): string {
  if (degrees === null) return '--'
  return COMPASS_POINTS[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]
}
