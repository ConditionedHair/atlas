// @vitest-environment happy-dom
import { expect, it } from 'vitest'
import { boardingMarker } from '../../src/phone/boarding-marker'

it('shows the vehicle and the line', () => {
  const element = boardingMarker({ mode: 'light-rail', line: 'L2' })
  expect(element.className).toBe('map-ride mode-light-rail')
  expect(element.querySelector('svg')).not.toBeNull()
  expect(element.textContent).toBe('L2')
  expect(element.getAttribute('aria-label')).toBe('Light rail L2')
})
it('is only the icon when the line has no name', () => {
  const element = boardingMarker({ mode: 'ferry', line: '' })
  expect(element.querySelector('span')).toBeNull()
  expect(element.getAttribute('aria-label')).toBe('Ferry')
})
