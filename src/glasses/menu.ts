// The glasses' context menu: at most 10 items of at most 32 UTF-8 bytes.

import { formatDuration } from './turn'
import type { Route } from '../nav/directions'
import type { Place } from '../nav/places'

export type MenuAction =
  | { do: 'go'; place: Place }
  | { do: 'route'; index: number }
  | { do: 'end' }
  | { do: 'save' }

export interface MenuEntry { id: number; label: string; action: MenuAction }

export const MAX_ITEMS = 10
const MAX_BYTES = 32

/** Cut to `max` UTF-8 bytes without splitting a character. */
export function clipBytes(s: string, max = MAX_BYTES): string {
  const enc = new TextEncoder()
  if (enc.encode(s).length <= max) return s
  let out = ''
  let n = 3 // the ellipsis
  for (const ch of s) {
    n += enc.encode(ch).length
    if (n > max) break
    out += ch
  }
  return `${out.trimEnd()}…`
}

export function buildMenu(s: { active: boolean; places: Place[]; routes: Route[]; chosen: number }): MenuEntry[] {
  const items: { label: string; action: MenuAction }[] = []
  if (s.active) {
    items.push({ label: 'End route', action: { do: 'end' } })
    s.routes.forEach((r, index) => {
      if (index === s.chosen) return
      const via = r.summary ? ` via ${r.summary}` : ''
      items.push({ label: `${formatDuration(r.duration)}${via}`, action: { do: 'route', index } })
    })
  } else {
    for (const place of s.places.slice(0, MAX_ITEMS - 1)) items.push({ label: `Go: ${place.name}`, action: { do: 'go', place } })
  }
  if (items.length < MAX_ITEMS) items.push({ label: 'Save this spot', action: { do: 'save' } })
  return items.map((x, i) => ({ id: i + 1, label: clipBytes(x.label), action: x.action }))
}
