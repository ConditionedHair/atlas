// Geometry on the globe: distances and bearings.

export interface LatLon {
  lat: number
  lon: number
}

const EARTH_RADIUS_METRES = 6371008.8
/** Length of one degree of latitude. A degree of longitude is this times cos(lat). */
export const METRES_PER_DEGREE = 111195

export const toRadians = (degrees: number): number => (degrees * Math.PI) / 180
const toDegrees = (radians: number): number => (radians * 180) / Math.PI

/** Great-circle distance in metres. */
export function haversine(a: LatLon, b: LatLon): number {
  const dLat = toRadians(b.lat - a.lat)
  const dLon = toRadians(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRadians(a.lat)) * Math.cos(toRadians(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_METRES * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Initial bearing from a to b, degrees in [0, 360). */
export function bearing(a: LatLon, b: LatLon): number {
  const aLat = toRadians(a.lat)
  const bLat = toRadians(b.lat)
  const dLon = toRadians(b.lon - a.lon)
  const y = Math.sin(dLon) * Math.cos(bLat)
  const x = Math.cos(aLat) * Math.sin(bLat) - Math.sin(aLat) * Math.cos(bLat) * Math.cos(dLon)
  return (toDegrees(Math.atan2(y, x)) + 360) % 360
}

/** Smallest signed difference b - a in degrees, in (-180, 180]. */
export function angleDiff(a: number, b: number): number {
  let diff = (b - a) % 360
  if (diff > 180) diff -= 360
  if (diff <= -180) diff += 360
  return diff
}
