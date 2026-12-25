import {
	OsEventTypeList,
	Sys_ItemEvent,
	type EvenHubEvent
} from '@evenrealities/even_hub_sdk'
import { describe, expect, it } from 'vitest'
import { gestureOf, isExit } from '../../src/glasses/input'

const systemEvent = (eventType: OsEventTypeList): EvenHubEvent => ({
	sysEvent: new Sys_ItemEvent({ eventType })
})

describe('glasses input', () => {
	it('knows when the glasses closed Atlas', () => {
		expect(isExit(systemEvent(OsEventTypeList.SYSTEM_EXIT_EVENT))).toBe(
			true
		)
	})
	it.each([
		OsEventTypeList.ABNORMAL_EXIT_EVENT,
		OsEventTypeList.FOREGROUND_EXIT_EVENT,
		OsEventTypeList.DOUBLE_CLICK_EVENT
	])('keeps running on event %s', (eventType) => {
		expect(isExit(systemEvent(eventType))).toBe(false)
	})
	it('reads a double-tap as a gesture, not an exit', () => {
		expect(gestureOf(systemEvent(OsEventTypeList.DOUBLE_CLICK_EVENT))).toBe(
			'double-tap'
		)
	})
})
