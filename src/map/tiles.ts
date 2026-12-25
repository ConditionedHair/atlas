import { VectorTile } from '@mapbox/vector-tile'
import { PbfReader } from 'pbf'
import { tileKey, type TileId, type WorldPoint } from './geometry'

export const TILE_ZOOM = 14

export const TILE_LIMITS = {
	cached: 32,
	parallel: 4,
	timeoutMs: 15_000,
	firstRetryMs: 5_000,
	maxRetryMs: 120_000
}

const ROAD_KINDS = ['path', 'minor', 'main', 'highway'] as const
export type RoadKind = (typeof ROAD_KINDS)[number]

const KIND_OF_CLASS: ReadonlyMap<unknown, RoadKind> = new Map([
	['motorway', 'highway'],
	['trunk', 'highway'],
	['motorway_link', 'main'],
	['trunk_link', 'main'],
	['primary', 'main'],
	['secondary', 'main'],
	['primary_link', 'minor'],
	['secondary_link', 'minor'],
	['tertiary', 'minor'],
	['tertiary_link', 'minor'],
	['street', 'minor'],
	['street_limited', 'minor'],
	['pedestrian', 'path'],
	['service', 'path'],
	['track', 'path'],
	['path', 'path']
])
const SKIPPED_TYPES: ReadonlySet<unknown> = new Set(['sidewalk', 'crossing'])
const LINE_STRING = 2

export interface Road {
	kind: RoadKind
	points: WorldPoint[]
}

export interface RoadTile {
	key: string
	roads: Road[]
}

export type TileStatus =
	'no-token' | 'idle' | 'ok' | 'offline' | 'error' | 'auth'

export function buildTileUrl({ z, x, y }: TileId, token: string): string {
	const query = new URLSearchParams({ access_token: token })
	return `https://api.mapbox.com/v4/mapbox.mapbox-streets-v8/${z}/${x}/${y}.mvt?${query}`
}

export function decodeRoads(bytes: Uint8Array, { z, x, y }: TileId): Road[] {
	const layer = new VectorTile(new PbfReader(bytes)).layers.road
	if (!layer) return []
	const count = 2 ** z
	const roads: Road[] = []
	for (let i = 0; i < layer.length; i++) {
		const feature = layer.feature(i)
		const kind = KIND_OF_CLASS.get(feature.properties.class)
		if (
			!kind ||
			feature.type !== LINE_STRING ||
			SKIPPED_TYPES.has(feature.properties.type)
		)
			continue
		if (kind === 'path' && feature.properties.structure === 'tunnel')
			continue
		for (const line of feature.loadGeometry()) {
			const points = line.map((point) => ({
				x: (x + point.x / feature.extent) / count,
				y: (y + point.y / feature.extent) / count
			}))
			roads.push({ kind, points })
		}
	}
	return roads.sort(
		(a, b) => ROAD_KINDS.indexOf(a.kind) - ROAD_KINDS.indexOf(b.kind)
	)
}

export class TileStore {
	status: TileStatus
	private readonly cache = new Map<string, RoadTile>()
	private readonly loading = new Set<string>()
	private failures = 0
	private retryAt = 0

	constructor(
		private readonly token: string | undefined,
		private readonly onLoad: () => void,
		private readonly fetchFn: typeof fetch = (...args) => fetch(...args)
	) {
		this.status = token ? 'idle' : 'no-token'
	}

	load(ids: TileId[], now = Date.now()): RoadTile[] {
		const ready: RoadTile[] = []
		for (const id of ids) {
			const key = tileKey(id)
			const tile = this.cache.get(key)
			if (tile) {
				this.keep(tile)
				ready.push(tile)
			} else if (this.token && this.mayFetch(key, now)) {
				void this.fetchTile(id, key, this.token, now)
			}
		}
		return ready
	}

	private mayFetch(key: string, now: number): boolean {
		return (
			this.status !== 'auth' &&
			now >= this.retryAt &&
			this.loading.size < TILE_LIMITS.parallel &&
			!this.loading.has(key)
		)
	}

	private async fetchTile(
		id: TileId,
		key: string,
		token: string,
		now: number
	): Promise<void> {
		this.loading.add(key)
		await this.request(id, key, token, now)
		this.loading.delete(key)
		this.onLoad()
	}

	private async request(
		id: TileId,
		key: string,
		token: string,
		now: number
	): Promise<void> {
		try {
			const response = await this.fetchFn(buildTileUrl(id, token), {
				signal: AbortSignal.timeout(TILE_LIMITS.timeoutMs)
			})
			if (response.status === 401 || response.status === 403)
				return this.reject(response.status)
			if (response.status === 404) return this.store({ key, roads: [] })
			if (!response.ok) return this.fail('error', now)
			const bytes = new Uint8Array(await response.arrayBuffer())
			this.store({ key, roads: this.decode(bytes, id) })
		} catch (error) {
			this.fail(
				error instanceof MalformedTileError ? 'error' : 'offline',
				now
			)
		}
	}

	private decode(bytes: Uint8Array, id: TileId): Road[] {
		try {
			return decodeRoads(bytes, id)
		} catch {
			throw new MalformedTileError()
		}
	}

	private store(tile: RoadTile): void {
		this.status = 'ok'
		this.failures = 0
		this.keep(tile)
		for (const oldest of this.cache.keys()) {
			if (this.cache.size <= TILE_LIMITS.cached) break
			this.cache.delete(oldest)
		}
	}

	private keep(tile: RoadTile): void {
		this.cache.delete(tile.key)
		this.cache.set(tile.key, tile)
	}

	private fail(status: 'offline' | 'error', startedAt: number): void {
		if (this.status === 'auth') return
		this.status = status
		if (startedAt < this.retryAt) return
		this.failures++
		this.retryAt =
			startedAt +
			Math.min(
				TILE_LIMITS.maxRetryMs,
				TILE_LIMITS.firstRetryMs * 2 ** (this.failures - 1)
			)
	}

	private reject(httpStatus: number): void {
		if (this.status !== 'auth')
			console.warn(
				'Mapbox rejected the token (HTTP %d); the map is off.',
				httpStatus
			)
		this.status = 'auth'
	}
}

class MalformedTileError extends Error {}
