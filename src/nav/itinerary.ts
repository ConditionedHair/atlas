import type { Destination } from './directions'

export const MAX_POINTS = 10

export function addStop(
	points: Destination[],
	stop: Destination
): Destination[] {
	if (points.length >= MAX_POINTS)
		throw new Error(`A trip can have ${MAX_POINTS} places at most.`)
	return [...points.slice(0, -1), { ...stop }, ...points.slice(-1)]
}

export function movePoint(
	points: Destination[],
	point: Destination,
	by: number
): Destination[] {
	const from = points.indexOf(point)
	const to = from + by
	if (from < 0 || to < 0 || to >= points.length) return points
	const moved = points.filter((other) => other !== point)
	moved.splice(to, 0, point)
	return moved
}

export function removePoint(
	points: Destination[],
	point: Destination
): Destination[] {
	return points.length > 1 && points.includes(point)
		? points.filter((other) => other !== point)
		: points
}
