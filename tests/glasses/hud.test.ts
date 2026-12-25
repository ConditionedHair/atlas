import { describe, expect, it } from 'vitest'
import { compass, hudModel } from '../../src/glasses/hud'

describe('hudModel', () => {
	it('shows -- when the limit is unknown', () => {
		expect(hudModel(13.4112, { kind: 'unknown' }, 'mph')).toEqual({
			speed: '30',
			unit: 'mph',
			limit: '--',
			over: false,
			arrival: ''
		})
	})
	it('converts the limit to the display units and flags over-limit', () => {
		const m = hudModel(
			20,
			{ kind: 'limit', value: 50, unit: 'km/h' },
			'mph'
		) // 45 mph in a 30
		expect(m).toEqual({
			speed: '45',
			unit: 'mph',
			limit: '30',
			over: true,
			arrival: ''
		})
	})
	it('allows a small tolerance', () => {
		expect(
			hudModel(
				32 / 3.6,
				{ kind: 'limit', value: 30, unit: 'km/h' },
				'kmh'
			).over
		).toBe(false)
		expect(
			hudModel(
				33 / 3.6,
				{ kind: 'limit', value: 30, unit: 'km/h' },
				'kmh'
			).over
		).toBe(true)
	})
	it('handles no-limit roads and no fix', () => {
		expect(hudModel(40, { kind: 'none' }, 'kmh')).toMatchObject({
			limit: 'NL',
			over: false
		})
		expect(hudModel(null, { kind: 'unknown' }, 'kmh').speed).toBe('--')
	})
})

describe('compass', () => {
	it('names 8 points and wraps', () => {
		expect(compass(0)).toBe('N')
		expect(compass(44)).toBe('NE')
		expect(compass(350)).toBe('N')
		expect(compass(-90)).toBe('W')
		expect(compass(null)).toBe('--')
	})
})
