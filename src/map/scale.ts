// How much road the map shows: more at higher speed. Close enough that small
// roads can be told apart at a glance; the turn panel covers what is further ahead.

/** From close to wide. `upTo` is the highest speed (m/s) a scale is used for. */
export const SCALES = [
  { metresPerPixel: 1.5, upTo: 4 }, // walking
  { metresPerPixel: 2, upTo: 19 }, // city, up to about 42 mph
  { metresPerPixel: 4, upTo: Infinity },
] as const

/** A stop at a light is usually shorter than this, so it doesn't zoom in. */
export const ZOOM_IN_DELAY_MS = 45_000

/** Zooms out as soon as the speed calls for it, and back in only after staying slow. */
export class ScalePicker {
  private index: number | null = null
  private slowSince: number | null = null

  /** metres per pixel for this speed (m/s) */
  update(speed: number, now: number): number {
    const wanted = SCALES.findIndex(scale => speed <= scale.upTo)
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
