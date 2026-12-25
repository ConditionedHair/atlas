import { describe, expect, it, vi } from 'vitest'
import {
	SpeedLimitService,
	pickTrace,
	shouldQuery
} from '../../src/limit/service'

const north = (m: number) => m / 111195

describe('shouldQuery', () => {
	const base = {
		lastQueryAt: 0,
		lastQueryPos: { lat: 0, lon: 0 },
		retryAt: 0
	}
	it('queries the first time', () => {
		expect(
			shouldQuery(
				{ lastQueryAt: null, lastQueryPos: null, retryAt: 0 },
				0,
				{ lat: 0, lon: 0 }
			)
		).toBe(true)
	})
	it('waits 10 s, and needs some movement', () => {
		expect(shouldQuery(base, 9_000, { lat: north(50), lon: 0 })).toBe(false)
		expect(shouldQuery(base, 10_000, { lat: north(50), lon: 0 })).toBe(true)
		expect(shouldQuery(base, 60_000, { lat: north(5), lon: 0 })).toBe(false)
	})
	it('queries early after a 100 m move, but not within 3 s', () => {
		expect(shouldQuery(base, 2_000, { lat: north(150), lon: 0 })).toBe(
			false
		)
		expect(shouldQuery(base, 4_000, { lat: north(150), lon: 0 })).toBe(true)
	})
	it('respects backoff', () => {
		expect(
			shouldQuery({ ...base, retryAt: 30_000 }, 20_000, {
				lat: north(500),
				lon: 0
			})
		).toBe(false)
	})
})

describe('pickTrace', () => {
	it('spaces points, drops same-second and stale ones, keeps order', () => {
		const pts = [
			{ lat: 0, lon: 0, t: 0 }, // stale
			{ lat: north(100), lon: 0, t: 70_000 }, // 1 m from the 71 s point: skipped
			{ lat: north(101), lon: 0, t: 71_000 },
			{ lat: north(110), lon: 0, t: 72_000 }, // same second as the newest: skipped
			{ lat: north(120), lon: 0, t: 72_400 }
		]
		const out = pickTrace(pts, 80_000)
		expect(out.map((p) => p.t)).toEqual([71_000, 72_400])
	})
})

describe('SpeedLimitService', () => {
	const okResponse = {
		code: 'Ok',
		matchings: [
			{
				legs: [
					{ annotation: { maxspeed: [{ speed: 25, unit: 'mph' }] } }
				]
			}
		],
		tracepoints: [
			{ matchings_index: 0, name: 'Elm St' },
			{ matchings_index: 0, name: 'Elm St' }
		]
	}
	const res = (status: number, body: unknown) =>
		({
			ok: status >= 200 && status < 300,
			status,
			json: async () => body
		}) as unknown as Response

	it('does nothing without a token', async () => {
		const f = vi.fn()
		const s = new SpeedLimitService(undefined, f)
		await s.onFix({ lat: 0, lon: 0, t: 0 })
		await s.onFix({ lat: north(20), lon: 0, t: 2000 })
		expect(f).not.toHaveBeenCalled()
		expect(s.snapshot).toMatchObject({
			status: 'no-token',
			limit: { kind: 'unknown' }
		})
	})

	it('fetches and reports a limit', async () => {
		const f = vi.fn(async () => res(200, okResponse))
		const s = new SpeedLimitService('pk.x', f as unknown as typeof fetch)
		await s.onFix({ lat: 0, lon: 0, t: 0 }, 0)
		await s.onFix({ lat: north(20), lon: 0, t: 2000 }, 2000)
		expect(f).toHaveBeenCalledTimes(1)
		expect(s.snapshot).toMatchObject({
			status: 'ok',
			road: 'Elm St',
			limit: { kind: 'limit', value: 25, unit: 'mph' }
		})
		// throttled: next fix 1 s later does not query
		await s.onFix({ lat: north(30), lon: 0, t: 3000 }, 3000)
		expect(f).toHaveBeenCalledTimes(1)
	})

	it('goes offline quietly and backs off', async () => {
		const f = vi.fn(async () => {
			throw new TypeError('Failed to fetch')
		})
		const s = new SpeedLimitService('pk.x', f as unknown as typeof fetch)
		await s.onFix({ lat: 0, lon: 0, t: 0 }, 0)
		await s.onFix({ lat: north(20), lon: 0, t: 2000 }, 2000)
		expect(s.snapshot.status).toBe('offline')
		await s.onFix({ lat: north(200), lon: 0, t: 5000 }, 5000) // still inside 5 s backoff
		expect(f).toHaveBeenCalledTimes(1)
	})

	it('stops after the token is rejected', async () => {
		const f = vi.fn(async () =>
			res(401, { message: 'Not Authorized - Invalid Token' })
		)
		const s = new SpeedLimitService('pk.bad', f as unknown as typeof fetch)
		await s.onFix({ lat: 0, lon: 0, t: 0 }, 0)
		await s.onFix({ lat: north(20), lon: 0, t: 2000 }, 2000)
		await s.onFix({ lat: north(500), lon: 0, t: 60_000 }, 60_000)
		expect(f).toHaveBeenCalledTimes(1)
		expect(s.snapshot.status).toBe('auth')
	})

	it('forgets a limit after moving far away', async () => {
		const f = vi.fn(async () => res(200, okResponse))
		const s = new SpeedLimitService(
			'pk.x',
			f as unknown as typeof fetch,
			400
		)
		await s.onFix({ lat: 0, lon: 0, t: 0 }, 0)
		await s.onFix({ lat: north(20), lon: 0, t: 2000 }, 2000)
		f.mockImplementation(
			async () => res(200, { code: 'NoMatch', matchings: [] }) as never
		)
		await s.onFix({ lat: north(600), lon: 0, t: 2500 }, 2500) // within min gap: no query, but stale
		expect(s.snapshot.limit.kind).toBe('unknown')
	})
})
