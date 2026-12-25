export type JsonObject = Record<string, unknown>

export function asObject(value: unknown): JsonObject {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as JsonObject)
		: {}
}

export function asArray(value: unknown): unknown[] {
	return Array.isArray(value) ? value : []
}

export function asString(value: unknown): string {
	return typeof value === 'string' ? value : ''
}

export function isFiniteNumber(value: unknown): value is number {
	return typeof value === 'number' && Number.isFinite(value)
}
