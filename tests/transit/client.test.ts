import { describe, expect, it, vi } from 'vitest'
import { fetchJourneys } from '../../src/transit/client'
import train from './fixtures/train.json'

const relay = { url: 'https://relay.test', code: 'code' }
const request = {
	from: { lat: -33.88, lon: 151.2, t: 5, accuracy: 3 },
	to: { lat: -33.8, lon: 151, name: 'Home' }
}
const answer = (body: unknown, status = 200) =>
	vi.fn<typeof fetch>(
		async () => new Response(JSON.stringify(body), { status })
	)

describe('fetchJourneys', () => {
	it('sends only the coordinates, in the body', async () => {
		const fetchFn = answer(train)
		expect(
			(await fetchJourneys(request, relay, fetchFn)).journeys
		).toHaveLength(2)
		const [url, init] = fetchFn.mock.calls[0]
		expect(url).toBe('https://relay.test/api/trip')
		expect(JSON.parse(String(init?.body))).toEqual({
			from: { lat: -33.88, lon: 151.2 },
			to: { lat: -33.8, lon: 151 }
		})
	})
	it('says why there is no journey', async () => {
		const errorFor = async (fetchFn: typeof fetch) =>
			(await fetchJourneys(request, relay, fetchFn)).error
		expect(await errorFor(answer({ journeys: [] }))).toBe('no-journey')
		expect(await errorFor(answer({ error: 'outside-nsw' }, 422))).toBe(
			'outside-nsw'
		)
		expect(await errorFor(answer({ error: 'tfnsw-key' }, 502))).toBe('key')
		expect(await errorFor(answer({ error: 'tfnsw-limit' }, 503))).toBe(
			'limit'
		)
		expect(await errorFor(answer('oops', 500))).toBe('relay')
		expect(
			await errorFor(
				vi.fn(async () => {
					throw new TypeError('x')
				})
			)
		).toBe('offline')
		expect((await fetchJourneys(request, null, answer(train))).error).toBe(
			'not-set-up'
		)
	})
})
