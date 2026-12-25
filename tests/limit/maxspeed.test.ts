import { describe, expect, it } from 'vitest'
import {
	buildMatchUrl,
	limitFromMatching,
	parseMaxspeed
} from '../../src/limit/maxspeed'

describe('parseMaxspeed', () => {
	it('reads km/h and mph limits', () => {
		expect(parseMaxspeed({ speed: 48, unit: 'km/h' })).toEqual({
			kind: 'limit',
			value: 48,
			unit: 'km/h'
		})
		expect(parseMaxspeed({ speed: 25, unit: 'mph' })).toEqual({
			kind: 'limit',
			value: 25,
			unit: 'mph'
		})
	})
	it('handles unknown, none and junk', () => {
		expect(parseMaxspeed({ unknown: true })).toEqual({ kind: 'unknown' })
		expect(parseMaxspeed({ none: true })).toEqual({ kind: 'none' })
		expect(parseMaxspeed(null)).toEqual({ kind: 'unknown' })
		expect(parseMaxspeed({ speed: 'fast' })).toEqual({ kind: 'unknown' })
		expect(parseMaxspeed({ speed: 0, unit: 'km/h' })).toEqual({
			kind: 'unknown'
		})
		expect(parseMaxspeed({ speed: 50, unit: 'knots' })).toEqual({
			kind: 'unknown'
		})
	})
})

describe('limitFromMatching', () => {
	const response = (maxspeed: unknown[], extra: object = {}) => ({
		code: 'Ok',
		matchings: [
			{
				confidence: 0.9,
				legs: [
					{ annotation: { maxspeed: [{ speed: 30, unit: 'km/h' }] } },
					{ annotation: { maxspeed } }
				]
			}
		],
		tracepoints: [
			null,
			{ matchings_index: 0, waypoint_index: 0, name: 'Main St' },
			{ matchings_index: 0, waypoint_index: 1, name: 'Main St' }
		],
		...extra
	})

	it('takes the last segment of the last leg', () => {
		const r = limitFromMatching(
			response([
				{ speed: 40, unit: 'km/h' },
				{ speed: 25, unit: 'mph' }
			])
		)
		expect(r).toEqual({
			limit: { kind: 'limit', value: 25, unit: 'mph' },
			road: 'Main St'
		})
	})
	it('reports unknown and none', () => {
		expect(limitFromMatching(response([{ unknown: true }]))?.limit).toEqual(
			{ kind: 'unknown' }
		)
		expect(limitFromMatching(response([{ none: true }]))?.limit).toEqual({
			kind: 'none'
		})
	})
	it('returns null on NoMatch / NoSegment / garbage', () => {
		expect(limitFromMatching({ code: 'NoMatch', matchings: [] })).toBeNull()
		expect(limitFromMatching({ code: 'NoSegment' })).toBeNull()
		expect(limitFromMatching('nope')).toBeNull()
	})
	it('falls back to tracepoint maxspeed without annotations', () => {
		const r = limitFromMatching({
			code: 'Ok',
			matchings: [{ legs: [{}] }],
			tracepoints: [
				{
					matchings_index: 0,
					name: '',
					maxspeed: { speed: 60, unit: 'km/h' }
				}
			]
		})
		expect(r).toEqual({
			limit: { kind: 'limit', value: 60, unit: 'km/h' },
			road: null
		})
	})
})

describe('buildMatchUrl', () => {
	it('encodes coords lon,lat with radiuses and second timestamps', () => {
		const url = new URL(
			buildMatchUrl(
				[
					{
						lat: 40.1,
						lon: -74.2,
						t: 1_700_000_000_000,
						accuracy: 3
					},
					{
						lat: 40.2,
						lon: -74.3,
						t: 1_700_000_005_500,
						accuracy: 80
					}
				],
				'pk.test'
			)
		)
		expect(url.origin).toBe('https://api.mapbox.com')
		expect(decodeURIComponent(url.pathname)).toBe(
			'/matching/v5/mapbox/driving/-74.200000,40.100000;-74.300000,40.200000.json'
		)
		expect(url.searchParams.get('annotations')).toBe('maxspeed')
		expect(url.searchParams.get('overview')).toBe('full')
		expect(url.searchParams.get('radiuses')).toBe('5;50')
		expect(url.searchParams.get('timestamps')).toBe('1700000000;1700000005')
		expect(url.searchParams.get('access_token')).toBe('pk.test')
	})
})
