import { formatDistance, formatDuration } from '../format'
import type { Units } from '../units'

export type Readout = 'arrival' | 'time' | 'distance'

export interface TripLeft {
	arrival: string
	seconds: number
	metres: number | null
}

const shown = (readout: Readout, { metres }: TripLeft): Readout =>
	readout === 'distance' && metres === null ? 'arrival' : readout

export function nextReadout(current: Readout, left: TripLeft): Readout {
	switch (shown(current, left)) {
		case 'arrival':
			return 'time'
		case 'time':
			return shown('distance', left)
		case 'distance':
			return 'arrival'
	}
}

export function tripLine(
	readout: Readout,
	{ arrival, seconds, metres }: TripLeft,
	units: Units
): string {
	if (readout === 'time' && seconds > 0)
		return `${formatDuration(seconds)} left`
	if (readout === 'distance' && metres !== null)
		return `${formatDistance(metres, units)} left`
	return `ETA ${arrival}`
}
