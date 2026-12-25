import { describe, expect, it } from 'vitest'
import { ExitCheck } from '../../src/glasses/exit-check'

describe('ExitCheck', () => {
	it('checks only after an exit was asked for, and 30 seconds later', () => {
		const check = new ExitCheck()
		expect(check.isDue(100_000)).toBe(false)
		check.request(100_000)
		expect(check.isDue(129_999)).toBe(false)
		expect(check.isDue(130_000)).toBe(true)
	})
	it('stops checking when the page is still open', () => {
		const check = new ExitCheck()
		check.request(0)
		expect(check.hasClosed(true)).toBe(false)
		expect(check.isDue(60_000)).toBe(false)
	})
	it('needs three failures in a row to call the page closed', () => {
		const check = new ExitCheck()
		check.request(0)
		expect(check.hasClosed(false)).toBe(false)
		expect(check.hasClosed(false)).toBe(false)
		expect(check.isDue(60_000)).toBe(true)
		expect(check.hasClosed(false)).toBe(true)
	})
	it('starts over when an exit is asked for again', () => {
		const check = new ExitCheck()
		check.request(0)
		check.hasClosed(false)
		check.hasClosed(false)
		check.request(40_000)
		expect(check.isDue(60_000)).toBe(false)
		expect(check.hasClosed(false)).toBe(false)
	})
})
