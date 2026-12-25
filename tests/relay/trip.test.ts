import { describe, expect, it, vi } from 'vitest'
import { buildTripUrl, handleTrip, type RelayEnv } from '../../relay/lib/trip'

const central = { lat: -33.8832, lon: 151.207 }
const parramatta = { lat: -33.817, lon: 151.0045 }
const env: RelayEnv = { TFNSW_API_KEY: 'secret-key', ATLAS_CODE: 'code' }

const post = (body: unknown, code = 'code') =>
	new Request('https://relay.test/api/trip', {
		method: 'POST',
		headers: { 'x-atlas-code': code },
		body: JSON.stringify(body)
	})
const answer = (body: unknown, status = 200) =>
	vi.fn<typeof fetch>(
		async () => new Response(JSON.stringify(body), { status })
	)
const errorOf = async (response: Response) => [
	response.status,
	((await response.json()) as { error: string }).error
]

describe('buildTripUrl', () => {
	const query = (iso: string) =>
		new URL(
			buildTripUrl({ from: central, to: parramatta, at: Date.parse(iso) })
		).searchParams

	it('uses Sydney time, in summer, in winter and just after midnight', () => {
		const when = (iso: string) => [
			query(iso).get('itdDate'),
			query(iso).get('itdTime')
		]
		expect(when('2026-12-25T00:05:00Z')).toEqual(['20261225', '1105'])
		expect(when('2026-07-01T00:05:00Z')).toEqual(['20260701', '1005'])
		expect(when('2026-12-24T13:02:00Z')).toEqual(['20261225', '0002'])
	})
	it('follows the change to and from daylight saving', () => {
		expect(query('2026-10-03T15:59:00Z').get('itdTime')).toBe('0159')
		expect(query('2026-10-03T16:00:00Z').get('itdTime')).toBe('0300')
	})
	it('sends places as lon:lat, asks for live data and leaves out school buses', () => {
		const params = query('2026-12-25T00:05:00Z')
		expect(params.get('type_origin')).toBe('coord')
		expect(params.get('name_origin')).toBe(
			'151.207000:-33.883200:EPSG:4326'
		)
		expect(params.get('name_destination')).toBe(
			'151.004500:-33.817000:EPSG:4326'
		)
		expect(params.get('TfNSWTR')).toBe('true')
		expect(params.get('exclMOT_11')).toBe('1')
	})
	it('can start at a stop', () => {
		const params = new URL(
			buildTripUrl({ from: { stop: '10101100' }, to: parramatta })
		).searchParams
		expect([params.get('type_origin'), params.get('name_origin')]).toEqual([
			'stop',
			'10101100'
		])
	})
})

describe('handleTrip', () => {
	it('passes the reply on, with the key only in the request to TfNSW', async () => {
		const fetchFn = answer({ journeys: [] })
		const response = await handleTrip(
			post({ from: central, to: parramatta }),
			env,
			fetchFn
		)
		expect(response.status).toBe(200)
		expect(response.headers.get('access-control-allow-origin')).toBe('*')
		expect(await response.text()).toBe('{"journeys":[]}')
		const [url, init] = fetchFn.mock.calls[0]
		expect(String(url)).not.toContain('secret-key')
		expect(new Headers(init?.headers).get('authorization')).toBe(
			'apikey secret-key'
		)
	})
	it('answers the browser check before the real request', async () => {
		const response = await handleTrip(
			new Request('https://relay.test/api/trip', { method: 'OPTIONS' }),
			env,
			answer({})
		)
		expect(response.status).toBe(204)
		expect(response.headers.get('access-control-allow-headers')).toContain(
			'x-atlas-code'
		)
	})
	it('refuses a wrong code, also when none is set up', async () => {
		const fetchFn = answer({})
		const body = { from: central, to: parramatta }
		expect(
			await errorOf(await handleTrip(post(body, 'wrong'), env, fetchFn))
		).toEqual([401, 'code'])
		expect(
			await errorOf(
				await handleTrip(
					post(body, ''),
					{ ...env, ATLAS_CODE: '' },
					fetchFn
				)
			)
		).toEqual([401, 'code'])
		expect(fetchFn).not.toHaveBeenCalled()
	})
	it('refuses bad requests and places outside NSW', async () => {
		const fetchFn = answer({})
		const send = async (body: unknown) =>
			errorOf(await handleTrip(post(body), env, fetchFn))
		for (const body of [
			null,
			{},
			{ from: central },
			{ from: { stop: 'a&b=c' }, to: parramatta },
			{ from: { lat: '1', lon: 2 }, to: parramatta },
			{ from: central, to: parramatta, at: 'now' },
			{ from: central, to: parramatta, at: 1e300 }
		]) {
			expect(await send(body)).toEqual([400, 'bad-request'])
		}
		expect(
			await send({ from: central, to: { lat: 40.7, lon: -74 } })
		).toEqual([422, 'outside-nsw'])
		expect(fetchFn).not.toHaveBeenCalled()
	})
	it('says what went wrong at TfNSW', async () => {
		const send = async (fetchFn: typeof fetch) =>
			errorOf(
				await handleTrip(
					post({ from: central, to: parramatta }),
					env,
					fetchFn
				)
			)
		expect(await send(answer({}, 401))).toEqual([502, 'tfnsw-key'])
		expect(
			await send(
				vi.fn(
					async () =>
						new Response('Account Over Rate Limit', { status: 403 })
				)
			)
		).toEqual([503, 'tfnsw-limit'])
		expect(await send(answer({}, 500))).toEqual([502, 'tfnsw'])
		expect(
			await send(
				vi.fn(async () => {
					throw new TypeError('down')
				})
			)
		).toEqual([502, 'tfnsw'])
	})
})
