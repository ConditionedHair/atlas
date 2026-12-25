// Lines the direction of travel up with the road we are on, when there is no
// route to follow. GPS courses wander by a few degrees; roads don't.

import { METRES_PER_DEGREE, angleDiff, toRadians, type LatLon } from '../location/geo'
import { toWorld } from './geometry'
import type { RoadTile } from './tiles'

const MAX_OFFSET = 25
/** Any further off and it is a side street, or we are turning. */
const MAX_ANGLE = 40
/** A road this many degrees off the course counts as 1 m further away. */
const DEGREES_PER_METRE = 4

const WORLD_METRES = METRES_PER_DEGREE * 360

/** The direction of the road at `position` that best fits `heading`, or `heading` when none does. Paths only count on foot. */
export function roadHeading(tiles: RoadTile[], position: LatLon, heading: number, onFoot = false): number {
  const at = toWorld(position)
  const metres = WORLD_METRES * Math.cos(toRadians(position.lat))
  let best = heading
  let bestScore = Infinity
  for (const { roads } of tiles) {
    for (const { kind, points } of roads) {
      if (kind === 'path' && !onFoot) continue
      for (let i = 1; i < points.length; i++) {
        const ax = (points[i - 1].x - at.x) * metres
        const ay = (points[i - 1].y - at.y) * metres
        const dx = (points[i].x - points[i - 1].x) * metres
        const dy = (points[i].y - points[i - 1].y) * metres
        const length2 = dx * dx + dy * dy
        if (!length2) continue
        const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / length2))
        const offset = Math.hypot(ax + t * dx, ay + t * dy)
        if (offset > MAX_OFFSET) continue
        const along = (Math.atan2(dx, -dy) * 180) / Math.PI // y points south
        // Roads are drawn in either direction: take the one we travel in.
        const direction = Math.abs(angleDiff(heading, along)) <= 90 ? along : along + 180
        const angle = Math.abs(angleDiff(heading, direction))
        const score = offset + angle / DEGREES_PER_METRE
        if (angle > MAX_ANGLE || score >= bestScore) continue
        bestScore = score
        best = (direction + 360) % 360
      }
    }
  }
  return best
}
