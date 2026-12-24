// Numbers in the style of a segment display: thin, and easy to read at a glance.

/** Segments: top, top right, bottom right, bottom, bottom left, top left, middle. */
const SEGMENTS: Record<string, string> = {
  '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc',
  '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g',
}

const widthOf = (char: string, height: number): number => height * (char === '.' ? 0.12 : 0.5)
const gapOf = (height: number): number => height * 0.2

export function segmentWidth(text: string, height: number): number {
  const chars = [...text]
  return chars.reduce((sum, char) => sum + widthOf(char, height), 0) + gapOf(height) * Math.max(0, chars.length - 1)
}

/** Draws digits, '.' and '-' in the current stroke and fill colour, with the top left at (x, y). */
export function drawSegments(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, height: number): void {
  const thickness = Math.max(2, height * 0.12)
  const inset = thickness / 2
  let left = x
  ctx.save()
  ctx.lineWidth = thickness
  ctx.lineCap = 'butt'
  for (const char of text) {
    const width = widthOf(char, height)
    if (char === '.') {
      ctx.fillRect(left, y + height - thickness, thickness, thickness)
    } else {
      const [x0, x1] = [left + inset, left + width - inset]
      const [y0, y1, y2] = [y + inset, y + height / 2, y + height - inset]
      const cut = thickness * 0.65 // keeps the segments apart
      const notch = thickness * 0.12
      const lines: Record<string, [number, number, number, number]> = {
        a: [x0 + cut, y0, x1 - cut, y0],
        b: [x1, y0 + notch, x1, y1 - notch],
        c: [x1, y1 + notch, x1, y2 - notch],
        d: [x0 + cut, y2, x1 - cut, y2],
        e: [x0, y1 + notch, x0, y2 - notch],
        f: [x0, y0 + notch, x0, y1 - notch],
        g: [x0 + cut, y1, x1 - cut, y1],
      }
      ctx.beginPath()
      for (const segment of SEGMENTS[char] ?? '') {
        const [fromX, fromY, toX, toY] = lines[segment]
        ctx.moveTo(fromX, fromY)
        ctx.lineTo(toX, toY)
      }
      ctx.stroke()
    }
    left += width + gapOf(height)
  }
  ctx.restore()
}
