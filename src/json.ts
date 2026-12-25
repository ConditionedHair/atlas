// Narrowing helpers for JSON we don't control (Mapbox responses, stored data).

export type JsonObject = Record<string, unknown>

/** The value as an object; {} when it is anything else. */
export function asObject(value: unknown): JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as JsonObject)
		: {}
}

/** The value as an array; [] when it is anything else. */
export function asArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : []
}

/** The value as a string; '' when it is anything else. */
export function asString(value: unknown): string {
	return typeof value === 'string' ? value : ''
}

export function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value)
}
