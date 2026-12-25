// Asks our relay (relay/) for journeys. It holds the TfNSW key.

import { asObject, asString } from '../json'
import type { LatLon } from '../location/geo'
import { parseJourneys, type Journey } from './journey'

export interface RelayConfig {
	/** e.g. https://atlas-relay.vercel.app */
	url: string
	code: string
}

/** The same as in relay/lib/trip.ts. */
export interface TripRequest {
	from: LatLon | { stop: string }
	to: LatLon
	/** leave after this, ms since epoch; now by default */
	at?: number
}

export type TransitError =
	| 'not-set-up'
	| 'offline'
	| 'relay'
	| 'key'
	| 'limit'
	| 'no-journey'
	| 'outside-nsw'
export type JourneyReply =
	{ journeys: Journey[]; error: null } | { journeys: []; error: TransitError }

export const TRANSIT_ERROR_TEXT: Record<TransitError, string> = {
	'not-set-up': 'Transit isn’t set up.',
	offline: 'Transit is offline.',
	relay: 'Transit isn’t answering.',
	key: 'Transit key rejected.',
	limit: 'Transit is busy. Try later.',
	'no-journey': 'No public transport found.',
	'outside-nsw': 'Transit covers NSW only.'
}

const ERRORS: Record<string, TransitError> = {
	code: 'key',
	'tfnsw-key': 'key',
	'tfnsw-limit': 'limit',
	'outside-nsw': 'outside-nsw'
}

const point = ({ lat, lon }: LatLon): LatLon => ({ lat, lon })

/** Never throws; without a journey it says why. */
export async function fetchJourneys(
	{ from, to, at }: TripRequest,
	relay: RelayConfig | null,
	fetchFn: typeof fetch,
	now = Date.now()
): Promise<JourneyReply> {
	const failed = (error: TransitError): JourneyReply => ({
		journeys: [],
		error
	})
	if (!relay) return failed('not-set-up')
	try {
		const response = await fetchFn(`${relay.url}/api/trip`, {
			method: 'POST',
			headers: {
				'content-type': 'application/json',
				'x-atlas-code': relay.code
			},
			body: JSON.stringify({
				from: 'stop' in from ? from : point(from),
				to: point(to),
				at
			})
		})
		const json: unknown = await response.json().catch(() => null)
		if (!response.ok)
			return failed(ERRORS[asString(asObject(json).error)] ?? 'relay')
		const journeys = parseJourneys(json, now)
		return journeys.length
			? { journeys, error: null }
			: failed('no-journey')
	} catch {
		return failed('offline')
	}
}
