import { PbfWriter } from 'pbf'

const EXTENT = 4096

export interface RoadFixture {
	class: string
	type?: string
	structure?: string
	/** 1 = point, 2 = line, 3 = polygon */
	geometryType?: number
	/** tile units, 0..4096 */
	points: [number, number][]
}

const zigzag = (value: number): number => (value << 1) ^ (value >> 31)

/** MVT line geometry: MoveTo the first point, then LineTo the rest, as deltas. */
function encodeLine(points: [number, number][]): number[] {
	const out: number[] = []
	let [x, y] = [0, 0]
	points.forEach(([px, py], i) => {
		if (i === 0) out.push((1 << 3) | 1)
		if (i === 1) out.push(((points.length - 1) << 3) | 2)
		out.push(zigzag(px - x), zigzag(py - y))
		x = px
		y = py
	})
	return out
}

/** A real vector tile with one layer, encoded the way Mapbox sends it. */
export function encodeTile(
	roads: RoadFixture[],
	layerName = 'road'
): Uint8Array<ArrayBuffer> {
	const keys = ['class', 'type', 'structure']
	const values: string[] = []
	const valueIndex = (value: string): number => {
		if (!values.includes(value)) values.push(value)
		return values.indexOf(value)
	}
	const tile = new PbfWriter()
	tile.writeMessage(
		3,
		(_, layer) => {
			layer.writeStringField(1, layerName)
			for (const road of roads) {
				const properties = [
					road.class,
					road.type ?? '',
					road.structure ?? 'none'
				]
				const tags = properties.flatMap((value, key) => [
					key,
					valueIndex(value)
				])
				layer.writeMessage(
					2,
					(__, feature) => {
						feature.writePackedVarint(2, tags)
						feature.writeVarintField(3, road.geometryType ?? 2)
						feature.writePackedVarint(4, encodeLine(road.points))
					},
					null
				)
			}
			for (const key of keys) layer.writeStringField(3, key)
			for (const value of values)
				layer.writeMessage(
					4,
					(__, writer) => writer.writeStringField(1, value),
					null
				)
			layer.writeVarintField(5, EXTENT)
			layer.writeVarintField(15, 2)
		},
		null
	)
	return new Uint8Array(tile.finish())
}
