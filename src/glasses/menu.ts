// The glasses' context menu: at most 10 items of at most 32 UTF-8 bytes.

import { formatDuration } from '../format'
import type { Route } from '../nav/directions'
import { sortPlaces, type Place } from '../nav/places'

export type MenuAction =
  | { type: 'go'; place: Place }
  | { type: 'route'; index: number }
  | { type: 'end' }
  | { type: 'skip' }
  | { type: 'save' }

export interface MenuEntry {
  id: number
  label: string
  action: MenuAction
}

export interface MenuState {
  /** a trip is running */
  active: boolean
  places: Place[]
  routes: Route[]
  /** index of the route in use */
  chosen: number
  /** intermediate stops still ahead */
  stopsLeft: number
}

export const MAX_ITEMS = 10
const MAX_BYTES = 32

/** Cut to `max` UTF-8 bytes without splitting a character. */
export function clipBytes(text: string, max = MAX_BYTES): string {
  const encoder = new TextEncoder()
  if (encoder.encode(text).length <= max) return text
  let clipped = ''
  let bytes = encoder.encode('…').length
  for (const char of text) {
    bytes += encoder.encode(char).length
    if (bytes > max) break
    clipped += char
  }
  return `${clipped.trimEnd()}…`
}

export function buildMenu({ active, places, routes, chosen, stopsLeft }: MenuState): MenuEntry[] {
  const items: Omit<MenuEntry, 'id'>[] = []
  if (active) {
    items.push({ label: 'End route', action: { type: 'end' } })
    if (stopsLeft > 0) items.push({ label: 'Skip stop', action: { type: 'skip' } })
    routes.forEach((route, index) => {
      if (index === chosen) return
      const via = route.summary ? ` via ${route.summary}` : ''
      items.push({ label: `${formatDuration(route.duration)}${via}`, action: { type: 'route', index } })
    })
  } else {
    for (const place of sortPlaces(places).slice(0, MAX_ITEMS - 1)) {
      items.push({ label: `Go: ${place.name}`, action: { type: 'go', place } })
    }
  }
  if (items.length < MAX_ITEMS) items.push({ label: 'Save this spot', action: { type: 'save' } })
  return items.map(({ label, action }, index) => ({ id: index + 1, label: clipBytes(label), action }))
}
