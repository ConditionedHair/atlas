export type Units = 'mph' | 'kmh'
export type LimitUnit = 'km/h' | 'mph'

export const toKmh = (metresPerSecond: number): number => metresPerSecond * 3.6
export const toMph = (metresPerSecond: number): number =>
	metresPerSecond * 2.236936

export const unitLabel = (units: Units): LimitUnit =>
	units === 'mph' ? 'mph' : 'km/h'
export const otherUnits = (units: Units): Units =>
	units === 'mph' ? 'kmh' : 'mph'

export function speedIn(metresPerSecond: number, units: Units): number {
	return Math.round(
		units === 'mph' ? toMph(metresPerSecond) : toKmh(metresPerSecond)
	)
}

const KM_PER_MILE = 1.609344

export function limitIn(value: number, unit: LimitUnit, units: Units): number {
	if (unit === unitLabel(units)) return value
	const converted =
		units === 'mph' ? value / KM_PER_MILE : value * KM_PER_MILE
	return Math.round(converted / 5) * 5
}

export function defaultUnits(
	locale = typeof navigator !== 'undefined' ? navigator.language : 'en-US'
): Units {
	const region = locale.split(/[-_]/)[1]?.toUpperCase()
	return region && ['US', 'GB', 'LR', 'MM'].includes(region) ? 'mph' : 'kmh'
}

export function parseUnits(text: string | null | undefined): Units | null {
	return text === 'mph' || text === 'kmh' ? text : null
}
