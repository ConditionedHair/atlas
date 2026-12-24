// Display units for speed and speed limits.

import { toKmh, toMph } from './location'

export type Units = 'mph' | 'kmh'
export type LimitUnit = 'km/h' | 'mph'

export const unitLabel = (u: Units) => (u === 'mph' ? 'mph' : 'km/h')
export const otherUnits = (u: Units): Units => (u === 'mph' ? 'kmh' : 'mph')

/** m/s → whole display units. */
export function speedIn(ms: number, units: Units): number {
  return Math.round(units === 'mph' ? toMph(ms) : toKmh(ms))
}

const KM_PER_MILE = 1.609344

/**
 * A posted limit in the display units. A limit already in those units is
 * returned unchanged; otherwise it is converted and rounded to the nearest 5,
 * because posted limits are in steps of 5 (50 km/h shows as 30 mph, not 31).
 */
export function limitIn(value: number, unit: LimitUnit, units: Units): number {
  const same = (unit === 'mph') === (units === 'mph')
  if (same) return value
  const converted = units === 'mph' ? value / KM_PER_MILE : value * KM_PER_MILE
  return Math.round(converted / 5) * 5
}

/** Default units from the phone's locale: mph for the US, UK, Liberia and Myanmar. */
export function defaultUnits(locale = typeof navigator !== 'undefined' ? navigator.language : 'en-US'): Units {
  const region = locale.split(/[-_]/)[1]?.toUpperCase()
  return region && ['US', 'GB', 'LR', 'MM'].includes(region) ? 'mph' : 'kmh'
}

export function parseUnits(s: string | null | undefined): Units | null {
  return s === 'mph' || s === 'kmh' ? s : null
}
