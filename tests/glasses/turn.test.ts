import { describe, expect, it } from 'vitest'
import {
	NO_TURN,
	TURN_WIDTH,
	arrowFor,
	turnColumns,
	turnModel
} from '../../src/glasses/turn'

const step = (type: string, modifier?: string, exit?: number) => ({
	type,
	modifier,
	exit,
	name: '',
	instruction: '',
	at: 0
})

describe('turn panel', () => {
	it('picks arrows', () => {
		expect(arrowFor(step('turn', 'left'))).toEqual({
			kind: 'turn',
			angle: -90
		})
		expect(arrowFor(step('roundabout', 'right', 3))).toEqual({
			kind: 'roundabout',
			exit: '3'
		})
		expect(arrowFor(step('turn', 'uturn')).kind).toBe('uturn')
		expect(arrowFor(step('arrive', 'left')).kind).toBe('arrive')
		expect(arrowFor(null).kind).toBe('none')
	})
	it('names the street', () => {
		expect(
			turnModel(step('turn', 'right'), 300, 'kmh', 'Elm St').street
		).toBe('Elm St')
	})
	it('says "now" at the turn', () => {
		expect(turnModel(step('turn', 'right'), 8, 'mph').distance).toBe('now')
		expect(turnModel(step('turn', 'right'), 84, 'kmh').distance).toBe(
			'80 m'
		)
		expect(turnModel(null, 8, 'mph')).toEqual(NO_TURN)
	})
	it('marks a near turn and the one after it', () => {
		const model = turnModel(step('turn', 'left'), 120, 'kmh', 'Elm St', {
			speed: 14,
			near: true,
			following: step('turn', 'right')
		})
		expect(model.near).toBe(true)
		expect(model.then).toEqual({ kind: 'turn', angle: 90 })
	})
	it('says "now" earlier at speed', () => {
		const approach = { speed: 14, near: true, following: null }
		expect(
			turnModel(step('turn', 'left'), 27, 'kmh', '', approach).distance
		).toBe('now')
	})
	it.each([true, false])('keeps the columns apart, near: %s', (near) => {
		const { arrowLeft, arrowSize, thenLeft, streetRoom } = turnColumns(
			134,
			near,
			true
		)
		expect(arrowLeft).toBeGreaterThanOrEqual(0)
		expect(arrowLeft + arrowSize).toBeLessThanOrEqual(thenLeft)
		expect(thenLeft + 32).toBeLessThanOrEqual(134)
		if (near)
			expect(TURN_WIDTH - 2 - streetRoom).toBeGreaterThan(
				arrowLeft + arrowSize
			)
	})
})
