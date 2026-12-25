// Marks on the map where a ride is boarded, and what it is.

import { h, render } from 'preact'
import type { RideLeg } from '../transit/journey'
import { MODE_NAMES } from '../transit/text'
import { Icon } from './icons'

export function boardingMarker({
	mode,
	line
}: Pick<RideLeg, 'mode' | 'line'>): HTMLElement {
	const element = document.createElement('div')
	element.className = `map-ride mode-${mode}`
	element.setAttribute('role', 'img')
	element.setAttribute(
		'aria-label',
		[MODE_NAMES[mode], line].filter(Boolean).join(' ')
	)
	render([h(Icon, { name: mode }), line && h('span', null, line)], element)
	return element
}
