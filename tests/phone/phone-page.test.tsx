// @vitest-environment happy-dom
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchResult } from '../../src/nav/places'
import { PhonePage } from '../../src/phone/phone-page'
import type { PhoneActions, PhoneView } from '../../src/phone/types'

const view: PhoneView = {
  speed: '30', unit: 'mph', limit: '25', over: false, trip: '', road: 'Elm St', debug: '', active: false,
  profile: 'driving-traffic', places: [],
}
const cafe: SearchResult = { name: 'Cafe', address: '1 Main St', lat: 1, lon: 2 }
const home = { id: 'a', name: 'Home', query: '1 Main St' }

let root: HTMLElement
let actions: { [K in keyof PhoneActions]: ReturnType<typeof vi.fn<PhoneActions[K]>> }

const show = (over: Partial<PhoneView> = {}) =>
  act(() => render(<PhonePage view={{ ...view, ...over }} actions={actions} />, root))

function find<T extends HTMLElement = HTMLElement>(label: string): T {
  const match = [...root.querySelectorAll<T>('button, input, select')]
    .find(element => (element.getAttribute('aria-label') ?? element.textContent) === label)
  if (!match) throw new Error(`Nothing labelled "${label}"`)
  return match
}
/** Clicks, then lets the async handlers finish. */
const click = (label: string) => act(async () => {
  find(label).click()
  await new Promise(resolve => setTimeout(resolve))
})
const type = (label: string, text: string) => act(() => {
  const input = find<HTMLInputElement>(label)
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

beforeEach(() => {
  root = document.body.appendChild(document.createElement('div'))
  actions = {
    toggleUnits: vi.fn(),
    setProfile: vi.fn(),
    search: vi.fn(async () => [cafe]),
    go: vi.fn(),
    goPlace: vi.fn(async () => {}),
    endTrip: vi.fn(),
    addPlace: vi.fn(async () => 'Saved.'),
    removePlace: vi.fn(),
  }
})
afterEach(() => {
  render(null, root)
  root.remove()
})

describe('PhonePage', () => {
  it('shows the readout, and End route only during a trip', async () => {
    await show({ over: true })
    expect(root.textContent).toContain('30 mph · limit 25')
    expect(root.querySelector('.speed')?.className).toBe('speed over')
    expect(root.textContent).not.toContain('End route')
    await show({ active: true })
    await click('End route')
    expect(actions.endTrip).toHaveBeenCalledOnce()
  })

  it('switches units and travel mode', async () => {
    await show({ profile: 'cycling' })
    await click('Switch units')
    expect(actions.toggleUnits).toHaveBeenCalledOnce()
    const select = root.querySelector('select')
    if (!select) throw new Error('No travel mode select')
    expect(select.value).toBe('cycling')
    await act(() => {
      select.value = 'walking'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(actions.setProfile).toHaveBeenCalledWith('walking')
  })
})

describe('destination search', () => {
  it('lists results and starts a trip to one', async () => {
    await show()
    await type('Destination', ' cafe ')
    await click('Search')
    expect(actions.search).toHaveBeenCalledWith('cafe')
    expect(root.textContent).toContain('1 Main St')
    await click('Go to Cafe')
    expect(actions.go).toHaveBeenCalledWith(cafe)
    expect(root.textContent).not.toContain('1 Main St')
  })

  it('reports no results and errors', async () => {
    await show()
    await type('Destination', 'x')
    actions.search.mockResolvedValueOnce([])
    await click('Search')
    expect(root.textContent).toContain('Nothing found.')
    actions.search.mockRejectedValueOnce(new Error('Offline'))
    await click('Search')
    expect(root.textContent).toContain('Offline')
  })

  it('ignores a slow search once a newer one started', async () => {
    await show()
    await type('Destination', 'x')
    let finishSlow: (results: SearchResult[]) => void = () => {}
    actions.search.mockReturnValueOnce(new Promise(resolve => { finishSlow = resolve }))
    await click('Search')
    await click('Search')
    await act(async () => finishSlow([{ ...cafe, name: 'Old result' }]))
    expect(root.textContent).toContain('Cafe')
    expect(root.textContent).not.toContain('Old result')
  })

  it('keeps typed text when the readout updates', async () => {
    await show()
    await type('Destination', 'half typed')
    const input = find<HTMLInputElement>('Destination')
    await show({ speed: '31' })
    expect(find('Destination')).toBe(input)
    expect(input.value).toBe('half typed')
  })
})

describe('saved places', () => {
  it('starts a trip to a place and removes it', async () => {
    await show({ places: [home, { id: 'b', name: 'Pin', at: { lat: 1.5, lon: 2 } }] })
    expect(root.textContent).toContain('1.50000, 2.00000')
    await click('Go to Home')
    expect(actions.goPlace).toHaveBeenCalledWith(home)
    await click('Remove Home')
    expect(actions.removePlace).toHaveBeenCalledWith(home)
  })

  it('saves a place and clears the form', async () => {
    await show()
    await type('Place name', 'Home')
    await type('Place address', '1 Main St')
    await click('Save')
    expect(actions.addPlace).toHaveBeenCalledWith('Home', '1 Main St')
    expect(root.textContent).toContain('Saved.')
    expect(find<HTMLInputElement>('Place name').value).toBe('')
  })

  it('needs a name, and keeps the form after an error', async () => {
    await show()
    await click('Save')
    expect(actions.addPlace).not.toHaveBeenCalled()
    expect(root.textContent).toContain('Give the place a name.')
    actions.addPlace.mockRejectedValueOnce(new Error("Can't find it"))
    await type('Place name', 'Home')
    await click('Save')
    expect(root.textContent).toContain("Can't find it")
    expect(find<HTMLInputElement>('Place name').value).toBe('Home')
  })

  it('credits the map data', () => {
    show()
    const links = [...root.querySelectorAll('a')].map(link => link.textContent)
    expect(links).toEqual(['© Mapbox', '© OpenStreetMap', 'Improve this map'])
  })
})
