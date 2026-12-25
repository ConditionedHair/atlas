export const SCALES = [
	{ metresPerPixel: 1.5, upTo: 4 },
	{ metresPerPixel: 2, upTo: 19 },
	{ metresPerPixel: 4, upTo: Infinity }
] as const

export const ZOOM_IN_DELAY_MS = 45_000

export class ScalePicker {
	private index: number | null = null
	private slowSince: number | null = null

	update(speed: number, now: number): number {
		const wanted = SCALES.findIndex((scale) => speed <= scale.upTo)
		if (this.index === null || wanted >= this.index) {
			this.index = wanted
			this.slowSince = null
		} else {
			this.slowSince ??= now
			if (now - this.slowSince >= ZOOM_IN_DELAY_MS) {
				this.index = wanted
				this.slowSince = null
			}
		}
		return SCALES[this.index].metresPerPixel
	}
}
