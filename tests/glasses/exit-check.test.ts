import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	ExitCheck,
	pageState,
	type PageState
} from '../../src/glasses/exit-check'

const SECOND = 1000
const setup = (stateAt: (seconds: number) => PageState) => {
	const closed = vi.fn()
	const probed: number[] = []
	let seconds = 0
	const check = new ExitCheck(async () => {
		probed.push(seconds)
		return stateAt(seconds)
	}, closed)
	const run = async (from: number, to: number) => {
		for (seconds = from; seconds <= to; seconds++)
			await check.tick(seconds * SECOND)
	}
	return { check, closed, probed, run }
}

describe('ExitCheck', () => {
	it('checks only after an exit was asked for, from 30 seconds later', async () => {
		const { check, probed, run } = setup(() => 'open')
		await run(0, 60)
		expect(probed).toEqual([])
		check.request(100 * SECOND)
		await run(100, 150)
		expect(probed).toEqual([130, 140, 150])
	})
	it('calls the page closed after 30 seconds of failures', async () => {
		const { check, closed, run } = setup(() => 'gone')
		check.request(0)
		await run(0, 59)
		expect(closed).not.toHaveBeenCalled()
		await run(60, 90)
		expect(closed).toHaveBeenCalledTimes(1)
	})
	it('forgets a short failure', async () => {
		const { check, closed, run } = setup((seconds) =>
			seconds < 60 ? 'gone' : 'open'
		)
		check.request(0)
		await run(0, 400)
		expect(closed).not.toHaveBeenCalled()
	})
	it('keeps running while the glasses are disconnected', async () => {
		const { check, closed, run } = setup(() => 'unreachable')
		check.request(0)
		await run(0, 400)
		expect(closed).not.toHaveBeenCalled()
	})
	it('notices an exit that is confirmed late', async () => {
		const { check, closed, run } = setup((seconds) =>
			seconds < 100 ? 'open' : 'gone'
		)
		check.request(0)
		await run(0, 140)
		expect(closed).toHaveBeenCalledTimes(1)
	})
	it('stops checking after 5 minutes on an open page', async () => {
		const { check, probed, run } = setup(() => 'open')
		check.request(0)
		await run(0, 600)
		expect(probed.at(-1)).toBe(300)
	})
	it('runs one check at a time, so a slow one counts once', async () => {
		const answers: ((state: PageState) => void)[] = []
		const closed = vi.fn()
		const check = new ExitCheck(
			() => new Promise((resolve) => answers.push(resolve)),
			closed
		)
		check.request(0)
		const ticks = [30, 45, 61, 75].map((seconds) =>
			check.tick(seconds * SECOND)
		)
		expect(answers).toHaveLength(1)
		answers[0]('gone')
		await Promise.all(ticks)
		expect(closed).not.toHaveBeenCalled()
	})
	it('ignores an answer from before a new request', async () => {
		let answer: (state: PageState) => void = () => {}
		const closed = vi.fn()
		const states: Promise<PageState>[] = [
			Promise.resolve('gone'),
			new Promise((resolve) => (answer = resolve))
		]
		const check = new ExitCheck(
			() => states.shift() ?? Promise.resolve('open'),
			closed
		)
		check.request(0)
		await check.tick(30 * SECOND)
		const late = check.tick(70 * SECOND)
		check.request(71 * SECOND)
		answer('gone')
		await late
		expect(closed).not.toHaveBeenCalled()
	})
})

describe('pageState', () => {
	afterEach(() => vi.useRealTimers())
	const yes = async () => true
	const no = async () => false
	const never = () => new Promise<boolean>(() => {})

	it('tells a closed page from a lost connection', async () => {
		expect(await pageState(yes, no)).toBe('open')
		expect(await pageState(no, yes)).toBe('gone')
		expect(await pageState(no, no)).toBe('unreachable')
	})
	it('does not wait forever for an answer', async () => {
		vi.useFakeTimers()
		const state = pageState(never, yes)
		await vi.advanceTimersByTimeAsync(8 * SECOND)
		expect(await state).toBe('gone')
	})
	it('treats an error as no answer', async () => {
		const fail = async () => Promise.reject(new Error('bridge'))
		expect(await pageState(fail, yes)).toBe('gone')
		expect(await pageState(fail, fail)).toBe('unreachable')
	})
})
