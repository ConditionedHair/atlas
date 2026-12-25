import { describe, expect, it } from 'vitest'
import { nextReadout, tripLine } from '../../src/glasses/trip-line'

describe('trip line', () => {
	const drive = { arrival: '12:33', seconds: 720, metres: 2300 }
	const transit = { ...drive, metres: null }

	it('writes each line', () => {
		expect(tripLine('arrival', drive, 'kmh')).toBe('ETA 12:33')
		expect(tripLine('time', drive, 'kmh')).toBe('12 min left')
		expect(tripLine('distance', drive, 'kmh')).toBe('2.3 km left')
		expect(tripLine('distance', transit, 'kmh')).toBe('ETA 12:33')
	})
	it('goes back to the arrival time once no time is left', () => {
		expect(tripLine('time', { ...drive, seconds: 0 }, 'kmh')).toBe(
			'ETA 12:33'
		)
	})
	it('cycles, without distance on transit', () => {
		expect(nextReadout('arrival', drive)).toBe('time')
		expect(nextReadout('time', drive)).toBe('distance')
		expect(nextReadout('distance', drive)).toBe('arrival')
		expect(nextReadout('time', transit)).toBe('arrival')
		expect(nextReadout('distance', transit)).toBe('time')
	})
})
