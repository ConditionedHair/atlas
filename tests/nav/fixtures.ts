import { METRES_PER_DEGREE } from '../../src/location/geo'
import { parseDirections } from '../../src/nav/directions'

// 1 km north, then 1 km east, near the equator; a vertex every 100 m.
/** degrees per metre */
export const M = 1 / METRES_PER_DEGREE
export const line = (n: number, f: (i: number) => [number, number]) =>
	Array.from({ length: n }, (_, i) => f(i))
export const northLeg = line(11, (i) => [0, i * 100 * M]) // [lon, lat]
const eastLeg = line(11, (i) => [i * 100 * M, 1000 * M])
const coords = [...northLeg, ...eastLeg.slice(1)]
const rawRoute = (over: object = {}) => ({
	duration: 240,
	distance: 2000,
	geometry: { coordinates: coords },
	legs: [
		{
			summary: 'First St, Second Ave',
			annotation: {
				duration: Array(20).fill(10),
				maxspeed: [
					...Array(10).fill({ speed: 40, unit: 'km/h' }),
					...Array(10).fill({ unknown: true })
				]
			},
			steps: [
				{
					name: 'First St',
					geometry: { coordinates: northLeg },
					maneuver: { type: 'depart', instruction: 'Drive north.' }
				},
				{
					name: 'Second Ave',
					geometry: { coordinates: eastLeg },
					maneuver: {
						type: 'turn',
						modifier: 'right',
						instruction: 'Turn right.'
					}
				},
				{
					name: 'Second Ave',
					geometry: { coordinates: [coords[20], coords[20]] },
					maneuver: { type: 'arrive', instruction: 'Arrived.' }
				}
			]
		}
	],
	...over
})
export const okResponse = {
	code: 'Ok',
	routes: [rawRoute(), rawRoute({ duration: 300 })]
}
/** One stop at the corner (1 km), then on to the end. */
const twoLegs = (legCoords: [number, number][][]) => ({
	duration: 240,
	geometry: {
		coordinates: [
			...legCoords[0],
			...legCoords.slice(1).flatMap((leg) => leg.slice(1))
		]
	},
	legs: legCoords.map((leg, i) => ({
		summary: `Leg ${i + 1}`,
		annotation: {
			duration: Array(leg.length - 1).fill(10),
			maxspeed: Array(leg.length - 1).fill({
				speed: 40 + 10 * i,
				unit: 'km/h'
			})
		},
		steps: [
			{
				name: `Street ${i + 1}`,
				geometry: { coordinates: leg },
				maneuver: { type: 'depart' }
			},
			{
				name: `Street ${i + 1}`,
				geometry: { coordinates: [leg.at(-1), leg.at(-1)] },
				maneuver: { type: 'arrive' }
			}
		]
	}))
})
export const stopResponse = {
	code: 'Ok',
	routes: [twoLegs([northLeg, eastLeg])]
}
/** The stop is at the end of a dead end: out 1 km and back the same way. */
export const deadEndResponse = {
	code: 'Ok',
	routes: [twoLegs([northLeg, [...northLeg].reverse()])]
}
export const route = () => parseDirections(okResponse)[0]
/** a fix `e` metres east and `n` metres north of the start */
export const at = (e: number, n: number, t = 0, accuracy = 5) => ({
	lat: n * M,
	lon: e * M,
	t,
	accuracy
})
