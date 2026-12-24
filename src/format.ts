// Text formatting shared by the glasses and the phone page.

import type { Units } from './units'

const FEET_PER_METRE = 3.28084
const METRES_PER_MILE = 1609.344

const roundTo = (value: number, step: number): number => Math.round(value / step) * step
const twoDigits = (value: number): string => String(value).padStart(2, '0')

/** Rounded so the number is glanceable and the panel isn't re-sent every second. */
export function formatDistance(metres: number, units: Units): string {
  if (units === 'mph') {
    const feet = metres * FEET_PER_METRE
    if (feet < 1000) return `${roundTo(feet, feet < 200 ? 20 : 50)} ft`
    const miles = metres / METRES_PER_MILE
    return `${miles < 9.95 ? miles.toFixed(1) : Math.round(miles)} mi`
  }
  if (metres < 975) return `${roundTo(metres, metres < 100 ? 10 : 50)} m`
  const km = metres / 1000
  return `${km < 9.95 ? km.toFixed(1) : Math.round(km)} km`
}

export function formatDuration(seconds: number): string {
  const minutes = Math.max(1, Math.round(seconds / 60))
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${twoDigits(minutes % 60)}`
}

/** Local time as H:MM. */
export function formatClock(date: Date): string {
  return `${date.getHours()}:${twoDigits(date.getMinutes())}`
}

/** When a trip with this long to go ends, as H:MM. */
export const arrivalTime = (remainingSeconds: number, now = Date.now()): string =>
  formatClock(new Date(now + remainingSeconds * 1000))

/** One line of the 284 px message box holds roughly 28 characters. */
export function clipLine(text: string, max = 28): string {
  return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text
}
