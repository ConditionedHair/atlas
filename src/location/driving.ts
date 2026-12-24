// Tells travelling in a vehicle from walking, by speed. Waiting at a light
// still counts as driving; it takes a while at walking pace to end it.

/** m/s; faster than a run */
const DRIVING_SPEED = 5
const WALKING_SPEED = { min: 0.7, max: 2.5 }
const WALKING_MS = 20_000

export class DrivingDetector {
  driving = false
  private walkingSince: number | null = null

  update(speed: number, now: number): boolean {
    if (speed >= DRIVING_SPEED) this.driving = true
    if (speed < WALKING_SPEED.min || speed > WALKING_SPEED.max) {
      this.walkingSince = null
    } else {
      this.walkingSince ??= now
      if (now - this.walkingSince >= WALKING_MS) this.driving = false
    }
    return this.driving
  }
}
