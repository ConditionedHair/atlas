// Simulated location sources for the simulator (it has no GPS).
//   ?fake=1 or ?fake=walk : 1.4 m/s around a 200 m loop, ±2 m jitter, no host speed/heading
//   ?fake=drive           : 14 m/s (~31 mph) around a 600 m loop
//   ?fake=route           : follows the active route (see startFakeRoute)
// Fixes carry no speed/heading so MotionTracker has to derive them, as on
// phones that don't report course.

import type { AppLocation } from '@evenrealities/even_hub_sdk'
import { bearing, haversine } from './location'
import type { LatLon, Route } from './nav/directions'

export function startFakeLocation(mode: string, onFix: (loc: AppLocation) => void): () => void {
  const drive = mode === 'drive'
  const radius = drive ? 600 : 200 // m
  const mps = drive ? 14 : 1.4
  const lat0 = 40.758
  const lon0 = -73.9855
  const mPerDegLat = 111195
  const mPerDegLon = mPerDegLat * Math.cos((lat0 * Math.PI) / 180)
  let a = 0
  let seed = 7
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1
  let last = Date.now()
  const id = setInterval(() => {
    // Move by real elapsed time: a throttled timer must not look like slowing down.
    const now = Date.now()
    a += (mps * (now - last)) / 1000 / radius
    last = now
    const jitter = 2
    onFix({
      latitude: lat0 + (radius * Math.cos(a) + jitter * rand()) / mPerDegLat,
      longitude: lon0 + (radius * Math.sin(a) + jitter * rand()) / mPerDegLon,
      accuracy: 5,
      timestamp: now,
    })
  }, 1000)
  return () => clearInterval(id)
}

/**
 * ?fake=route: sits at a start point until there is a route, then drives along
 * it at 12 m/s. With `detour`, it misses a turn once and goes straight on for
 * 200 m, so rerouting can be tested.
 */
export function startFakeRoute(
  getRoute: () => Route | null, detour: boolean, onFix: (loc: AppLocation) => void, mps = 12,
): () => void {
  const pos: LatLon = { lat: 40.758, lon: -73.9855 }
  let route: Route | null = null
  let along = 0
  let detourAt = Infinity
  let detoured = false
  let straight: { left: number; course: number } | null = null
  let last = Date.now()
  const id = setInterval(() => {
    const now = Date.now()
    const d = (mps * (now - last)) / 1000
    last = now
    if (straight) {
      const r = (straight.course * Math.PI) / 180
      pos.lat += (d * Math.cos(r)) / 111195
      pos.lon += (d * Math.sin(r)) / (111195 * Math.cos((pos.lat * Math.PI) / 180))
      straight.left -= d
      if (straight.left <= 0) straight = null
    } else {
      const r = getRoute()
      if (r !== route) {
        route = r
        along = r ? nearestAlong(r, pos) : 0
        const turn = r?.steps.find(s => s.at > along + 60 && s.type === 'turn')
        detourAt = detour && !detoured && turn ? turn.at : Infinity
      }
      if (route) {
        along = Math.min(route.distance, along + d)
        let i = 0
        while (i < route.coords.length - 2 && route.cum[i + 1] <= along) i++
        const [a, b] = [route.coords[i], route.coords[i + 1]]
        if (along >= detourAt) {
          const k = Math.max(0, route.cum.findIndex(c => c >= detourAt) - 1)
          const [p, q] = [route.coords[k], route.coords[k + 1]]
          straight = { left: 200, course: bearing(p.lat, p.lon, q.lat, q.lon) }
          detoured = true
          detourAt = Infinity
          Object.assign(pos, q)
        } else {
          const len = route.cum[i + 1] - route.cum[i]
          const f = len > 0 ? Math.min(1, (along - route.cum[i]) / len) : 0
          pos.lat = a.lat + (b.lat - a.lat) * f
          pos.lon = a.lon + (b.lon - a.lon) * f
        }
      }
    }
    onFix({ latitude: pos.lat, longitude: pos.lon, accuracy: 5, timestamp: now })
  }, 1000)
  return () => clearInterval(id)
}

function nearestAlong(r: Route, p: LatLon): number {
  let best = 0
  let bestD = Infinity
  r.coords.forEach((c, i) => {
    const d = haversine(c.lat, c.lon, p.lat, p.lon)
    if (d < bestD) { bestD = d; best = r.cum[i] }
  })
  return best
}
