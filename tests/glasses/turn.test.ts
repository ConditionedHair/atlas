import { describe, expect, it } from 'vitest'
import { NO_TURN, arrowFor, turnModel } from '../../src/glasses/turn'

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
})
