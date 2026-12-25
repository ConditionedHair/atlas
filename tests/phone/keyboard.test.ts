import { expect, it } from 'vitest'
import { hiddenPart, isKeyboard } from '../../src/phone/keyboard'

const page = { top: 0, bottom: 812 }

it('measures what the keyboard covers, also when iOS scrolled the page', () => {
	expect(hiddenPart(page, { top: 0, bottom: 476 })).toEqual({
		bottom: 336,
		top: 0
	})
	expect(hiddenPart(page, { top: 120, bottom: 596 })).toEqual({
		bottom: 216,
		top: 120
	})
	expect(
		hiddenPart({ top: -120, bottom: 692 }, { top: 0, bottom: 476 })
	).toEqual({ bottom: 216, top: 120 })
})
it('is zero without a keyboard, or when the app shrinks the page itself', () => {
	expect(hiddenPart(page, page)).toEqual({ bottom: 0, top: 0 })
	expect(isKeyboard({ bottom: 50, top: 0 })).toBe(false)
	expect(isKeyboard({ bottom: 336, top: 0 })).toBe(true)
})
