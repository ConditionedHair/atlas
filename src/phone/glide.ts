import { angleDiff, haversine, type LatLon } from '../location/geo'

export interface MapPose {
	position: LatLon
	heading: number | null
}

const POSITION_MS = 300
const HEADING_MS = 250
const JUMP_METRES = 150

const mix = (from: number, to: number, share: number): number =>
	from + (to - from) * share

export function glide(
	shown: MapPose | null,
	target: MapPose,
	elapsedMs: number
): MapPose {
	if (!shown || haversine(shown.position, target.position) > JUMP_METRES) {
		const {
			position: { lat, lon },
			heading
		} = target
		return { position: { lat, lon }, heading }
	}
	const share = 1 - Math.exp(-elapsedMs / POSITION_MS)
	const turn = 1 - Math.exp(-elapsedMs / HEADING_MS)
	return {
		position: {
			lat: mix(shown.position.lat, target.position.lat, share),
			lon: mix(shown.position.lon, target.position.lon, share)
		},
		heading:
			shown.heading === null || target.heading === null
				? target.heading
				: (shown.heading +
						turn * angleDiff(shown.heading, target.heading) +
						360) %
					360
	}
}
