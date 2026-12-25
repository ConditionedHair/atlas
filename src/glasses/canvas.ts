export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
	const context = canvas.getContext('2d')
	if (!context) throw new Error('2D canvas is not available')
	return context
}

export const boldFont = (px: number): string =>
	`bold ${px}px "Helvetica Neue", Arial, sans-serif`

export async function canvasToPng(
	canvas: HTMLCanvasElement
): Promise<Uint8Array> {
	const blob = await new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(result) =>
				result ? resolve(result) : reject(new Error('toBlob failed')),
			'image/png'
		)
	})
	return new Uint8Array(await blob.arrayBuffer())
}

export function sliceCanvas(
	source: HTMLCanvasElement,
	x: number,
	width: number
): HTMLCanvasElement {
	const slice = document.createElement('canvas')
	slice.width = width
	slice.height = source.height
	context2d(slice).drawImage(
		source,
		x,
		0,
		width,
		source.height,
		0,
		0,
		width,
		source.height
	)
	return slice
}
