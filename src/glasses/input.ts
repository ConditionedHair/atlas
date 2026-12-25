// Turns raw Even Hub events into the gestures the app cares about.

import { OsEventTypeList, type EvenHubEvent } from '@evenrealities/even_hub_sdk'

export type Gesture = 'tap' | 'double-tap' | 'long-press'

function eventTypeOf(envelope?: {
	eventType?: OsEventTypeList
}): OsEventTypeList | null {
	if (!envelope) return null
	return envelope.eventType ?? OsEventTypeList.CLICK_EVENT // CLICK (0) is omitted on the wire
}

/** The gesture in an event, or null for anything else. */
export function gestureOf(event: EvenHubEvent): Gesture | null {
	switch (eventTypeOf(event.sysEvent) ?? eventTypeOf(event.textEvent)) {
		case OsEventTypeList.CLICK_EVENT:
			return 'tap'
		case OsEventTypeList.DOUBLE_CLICK_EVENT:
			return 'double-tap'
		case OsEventTypeList.LONG_PRESS_EVENT:
			return 'long-press'
		default:
			return null
	}
}
