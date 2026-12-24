// GPS reports about once a second. This works out where we are in between, so
// the map moves smoothly and turns with the road instead of jumping.

import { METRES_PER_DEGREE, angleDiff, bearing, toRadians, type LatLon } from '../location/geo'
import type { Route } from '../nav/directions'

export interface Pose {
  position: LatLon
  /** degrees, or null until we have moved */
  heading: number | null
  /** metres along the route */
  along: number
}

export interface LastFix extends Pose {
  /** m/s */
  speed: number
  /** the route being followed, or null */
  route: Route | null
  /** metres from the route */
  offset: number
  /** in a vehicle: point along the road instead of the measured direction */
  alignToRoad: boolean
}

/** Without a new fix we stop guessing after this long. */
const MAX_AHEAD_MS = 1_500
/** Slower than this counts as standing still. */
const MIN_SPEED = 1
/** Close enough to the route, and pointing the right way, to follow its line. */
const MAX_ROUTE_OFFSET = 20
const MAX_HEADING_ERROR = 100
/** The heading is taken over this stretch of route, so corners turn the map gradually. */
const LOOK_BEHIND_METRES = 8
const LOOK_AHEAD_METRES = 12

/** The point a distance along the route, kept within its ends. */
export function pointAlong({ coords, cumDistance }: Route, metres: number): LatLon {
  const next = cumDistance.findIndex(distance => distance > metres)
  if (next === -1) return coords[coords.length - 1]
  if (next === 0) return coords[0]
  const [from, to] = [coords[next - 1], coords[next]]
  const share = (metres - cumDistance[next - 1]) / (cumDistance[next] - cumDistance[next - 1])
  return { lat: from.lat + (to.lat - from.lat) * share, lon: from.lon + (to.lon - from.lon) * share }
}

function routeHeading(route: Route, along: number): number {
  const from = Math.max(0, Math.min(along - LOOK_BEHIND_METRES, route.distance - LOOK_AHEAD_METRES))
  return bearing(pointAlong(route, from), pointAlong(route, along + LOOK_AHEAD_METRES))
}

export function predictPose(fix: LastFix, elapsedMs: number): Pose {
  const { position, heading, along, speed, route, offset, alignToRoad } = fix
  const seconds = Math.max(0, Math.min(MAX_AHEAD_MS, elapsedMs)) / 1000
  const moved = speed >= MIN_SPEED ? speed * seconds : 0
  if (heading === null) return { position, heading, along }

  if (route && offset <= MAX_ROUTE_OFFSET) {
    const ahead = Math.min(route.distance, along + moved)
    if (Math.abs(angleDiff(heading, routeHeading(route, along))) <= MAX_HEADING_ERROR) {
      return { position: pointAlong(route, ahead), heading: alignToRoad ? routeHeading(route, ahead) : heading, along: ahead }
    }
  }

  const angle = toRadians(heading)
  return {
    position: {
      lat: position.lat + (moved * Math.cos(angle)) / METRES_PER_DEGREE,
      lon: position.lon + (moved * Math.sin(angle)) / (METRES_PER_DEGREE * Math.cos(toRadians(position.lat))),
    },
    heading,
    along,
  }
}
