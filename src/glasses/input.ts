import { OsEventTypeList, type EvenHubEvent } from '@evenrealities/even_hub_sdk'

export type Gesture = 'tap' | 'double-tap' | 'long-press'

function eventTypeOf(envelope?: {
	eventType?: OsEventTypeList
}): OsEventTypeList | null {
	if (!envelope) return null
	return envelope.eventType ?? OsEventTypeList.CLICK_EVENT
}

export const isExit = (event: EvenHubEvent): boolean =>
	event.sysEvent?.eventType === OsEventTypeList.SYSTEM_EXIT_EVENT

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
