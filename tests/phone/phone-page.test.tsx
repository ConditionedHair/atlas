// @vitest-environment happy-dom
import { render } from 'preact'
import { act } from 'preact/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SearchResult } from '../../src/nav/places'
import { PhonePage } from '../../src/phone/phone-page'
import type { PhoneActions, PhoneView } from '../../src/phone/types'

const view: PhoneView = {
  mode: 'browse', speed: '30', unit: 'mph', limit: '25', over: false, units: 'mph', banner: null,
  profile: 'driving-traffic', places: [], points: [], routes: [], transit: null, chosen: 0,
  plan: { state: 'idle', error: '' },
  trip: { arrived: false, eta: '9:08', duration: '3 min', distance: '1.5 mi', error: '' },
  map: { token: undefined, mode: 'browse', position: null, live: false, pose: () => null, routes: [], journeys: [], chosen: 0, points: [] },
  debug: '',
}
const cafe: SearchResult = { name: 'Cafe', address: '1 Main St', lat: 1, lon: 2 }
const work: SearchResult = { name: 'Work', address: '2 Elm St', lat: 3, lon: 4 }
const home = { id: 'a', name: 'Home', query: '1 Main St', role: 'home' as const }
const gym = { id: 'b', name: 'Gym', at: { lat: 1.5, lon: 2 } }
const routes = [{ duration: '4 min', distance: '1 mi', via: 'Elm St' }, { duration: '6 min', distance: '2 mi', via: '' }]

let root: HTMLElement
let undo: ReturnType<typeof vi.fn<() => void>>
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
/** Enter on the keyboard. */
const submit = (label: string) => act(async () => {
  find<HTMLInputElement>(label).form?.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  await new Promise(resolve => setTimeout(resolve))
})
const type = (label: string, text: string) => act(() => {
  const input = find<HTMLInputElement>(label)
  input.value = text
  input.dispatchEvent(new Event('input', { bubbles: true }))
})

beforeEach(() => {
  undo = vi.fn<() => void>()
  root = document.body.appendChild(document.createElement('div'))
  actions = {
    toggleUnits: vi.fn(),
    setProfile: vi.fn(),
    search: vi.fn(async () => [cafe]),
    resolve: vi.fn(async place => ({ ...cafe, name: place.name })),
    plan: vi.fn(),
    retryPlan: vi.fn(),
    cancelPlan: vi.fn(),
    chooseRoute: vi.fn(),
    startTrip: vi.fn(),
    endTrip: vi.fn(() => undo),
    nextStep: vi.fn(),
    previousStep: vi.fn(),
    newOptions: vi.fn(),
    addStop: vi.fn(),
    movePoint: vi.fn(),
    removePoint: vi.fn(),
    addPlace: vi.fn(async () => '1 Main St'),
    setRolePlace: vi.fn(async () => '1 Main St, Boston'),
    removePlace: vi.fn(() => undo),
  }
})
afterEach(() => {
  vi.useRealTimers()
  render(null, root)
  root.remove()
})

describe('search', () => {
  it('lists results and plans a trip to one', async () => {
    await show()
    await type('Where to?', ' cafe ')
    await submit('Where to?')
    expect(actions.search).toHaveBeenCalledWith('cafe')
    expect(root.textContent).toContain('1 Main St')
    await click('Cafe')
    expect(actions.plan).toHaveBeenCalledWith(cafe)
    expect(actions.startTrip).not.toHaveBeenCalled()
  })
  it('reports no results and errors', async () => {
    await show()
    await type('Where to?', 'x')
    actions.search.mockResolvedValueOnce([])
    await submit('Where to?')
    expect(root.textContent).toContain('Nothing found.')
    actions.search.mockRejectedValueOnce(new Error('Offline'))
    await submit('Where to?')
    expect(root.textContent).toContain('Offline')
  })
  it('ignores a slow search once a newer one started', async () => {
    await show()
    await type('Where to?', 'x')
    let finishSlow: (results: SearchResult[]) => void = () => {}
    actions.search.mockReturnValueOnce(new Promise(resolve => { finishSlow = resolve }))
    await submit('Where to?')
    await submit('Where to?')
    await act(async () => finishSlow([{ ...cafe, name: 'Old result' }]))
    expect(root.textContent).toContain('Cafe')
    expect(root.textContent).not.toContain('Old result')
  })
  it('suggests while typing, after a pause', async () => {
    await show({ places: [home, gym] })
    vi.useFakeTimers()
    await type('Where to?', 'ca')
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
    expect(actions.search).not.toHaveBeenCalled()
    await type('Where to?', 'caf')
    await act(async () => { await vi.advanceTimersByTimeAsync(100) })
    await type('Where to?', 'cafe')
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000) })
    expect(actions.search).toHaveBeenCalledOnce()
    expect(find('Cafe')).toBeTruthy()
    await type('Where to?', '')
    expect(() => find('Cafe')).toThrow()
    expect(root.querySelector('.shortcuts')).not.toBeNull()
  })
  it('finds saved places by name', async () => {
    await show({ places: [home, gym] })
    await type('Where to?', 'gy')
    await click('Gym')
    expect(actions.resolve).toHaveBeenCalledWith(gym)
  })
  it('keeps typed text when the readout updates', async () => {
    await show()
    await type('Where to?', 'half typed')
    const input = find<HTMLInputElement>('Where to?')
    await show({ speed: '31' })
    expect(find('Where to?')).toBe(input)
    expect(input.value).toBe('half typed')
  })
})

describe('Home and Office', () => {
  const button = (name: string) => {
    const match = [...root.querySelectorAll<HTMLElement>('.shortcut')].find(element => element.textContent?.startsWith(name))
    if (!match) throw new Error(`No ${name} shortcut`)
    return match
  }
  const tap = (name: string) => act(async () => {
    button(name).click()
    await new Promise(resolve => setTimeout(resolve))
  })

  it('goes Home, and asks for an address where none is set', async () => {
    await show({ places: [home, gym] })
    await tap('Home')
    expect(actions.resolve).toHaveBeenCalledWith(home)
    expect(actions.plan).toHaveBeenCalledWith({ ...cafe, name: 'Home' })
    await tap('Office')
    await type('Address', '5 Work Ave, Boston')
    await click('Save')
    expect(actions.setRolePlace).toHaveBeenCalledWith('office', '5 Work Ave, Boston')
    // Saved: the sheet is gone, and says what was found.
    expect(root.querySelector('.toast')?.textContent).toContain('Office saved: 1 Main St, Boston')
    expect(find('Where to?')).toBeTruthy()
    await click('Change')
    expect(find('Address')).toBeTruthy()
  })
  it('changes the address after holding, without going there', async () => {
    await show({ places: [home] })
    vi.useFakeTimers()
    await act(() => { button('Home').dispatchEvent(new Event('pointerdown', { bubbles: true })) })
    const held = button('Home')
    await act(() => { vi.advanceTimersByTime(600) })
    held.click()
    vi.useRealTimers()
    expect(find<HTMLInputElement>('Address').value).toBe('1 Main St')
    expect(actions.resolve).not.toHaveBeenCalled()
  })
  it('stays open and says why when the address is not found', async () => {
    actions.setRolePlace.mockRejectedValueOnce(new Error('Can\'t find "x"'))
    await show()
    await tap('Home')
    await type('Address', 'x')
    await click('Save')
    expect(root.textContent).toContain('Can\'t find "x"')
    expect(find<HTMLInputElement>('Address').value).toBe('x')
    expect(find<HTMLButtonElement>('Save').disabled).toBe(false)
  })
  it('has a visible edit button', async () => {
    await show({ places: [home] })
    await click('Edit Home')
    expect(find<HTMLInputElement>('Address').value).toBe('1 Main St')
    expect(() => find('Edit Office')).toThrow()
  })
  it('does not save an empty address by accident', async () => {
    await show()
    await tap('Home')
    await click('Save')
    expect(actions.setRolePlace).not.toHaveBeenCalled()
    await click('Use current location')
    expect(actions.setRolePlace).toHaveBeenCalledWith('home', '')
  })
})

describe('planning', () => {
  const plan = { mode: 'plan' as const, points: [cafe], routes, plan: { state: 'ready' as const, error: '' } }

  it('chooses a route and travel mode, then goes', async () => {
    await show(plan)
    await click('Walk')
    expect(actions.setProfile).toHaveBeenCalledWith('walking')
    await click('6 min2 mi')
    expect(actions.chooseRoute).toHaveBeenCalledWith(1)
    await click('Go')
    expect(actions.startTrip).toHaveBeenCalledOnce()
    await click('Cancel')
    expect(actions.cancelPlan).toHaveBeenCalledOnce()
  })
  it('waits for a route before Go, and offers to try again', async () => {
    await show({ ...plan, routes: [], plan: { state: 'loading', error: '' } })
    expect(find<HTMLButtonElement>('Go').disabled).toBe(true)
    await show({ ...plan, routes: [], plan: { state: 'failed', error: "You're offline." } })
    expect(root.textContent).toContain("You're offline.")
    await click('Try again')
    expect(actions.retryPlan).toHaveBeenCalledOnce()
  })
  it('adds, moves and removes stops', async () => {
    await show({ ...plan, points: [cafe, work], places: [gym] })
    await click('Move Cafe later')
    expect(actions.movePoint).toHaveBeenCalledWith(cafe, 1)
    await click('Remove Work')
    expect(actions.removePoint).toHaveBeenCalledWith(work)
    await click('Add stop')
    actions.addStop.mockImplementationOnce(() => { throw new Error('10 places at most') })
    await click('Gym')
    expect(root.textContent).toContain('10 places at most')
    await click('Gym')
    expect(actions.addStop).toHaveBeenLastCalledWith({ ...cafe, name: 'Gym' })
    expect(root.textContent).toContain('Go')
  })
})

describe('trip', () => {
  it('shows the next turn and arrival, and ends the trip', async () => {
    const banner = { arrow: { kind: 'turn' as const, angle: 90 }, title: '300 ft', detail: '8th Avenue' }
    await show({ mode: 'trip', points: [cafe], banner })
    expect(root.querySelector('.banner')?.textContent).toBe('300 ft8th Avenue')
    expect(root.textContent).toContain('9:08')
    await click('End')
    expect(actions.endTrip).toHaveBeenCalledOnce()
    await show()
    await click('Undo')
    expect(undo).toHaveBeenCalledOnce()
    expect(root.querySelector('.toast')).toBeNull()
  })
  it('has nothing to undo once we arrived', async () => {
    await show({ mode: 'trip', points: [cafe], trip: { ...view.trip, arrived: true } })
    await click('Done')
    expect(root.querySelector('.toast')).toBeNull()
  })
  it('goes back to adding a stop after setting Home on the way', async () => {
    await show({ mode: 'trip', points: [cafe] })
    await click('Add stop')
    await act(() => root.querySelector<HTMLElement>('.shortcut')?.click())
    actions.setRolePlace.mockResolvedValueOnce('')
    await click('Use current location')
    expect(root.querySelector('.toast')?.textContent).toContain('Home saved: your current location')
    expect(find('Search for a stop')).toBeTruthy()
  })
  it('shows the stops on request', async () => {
    await show({ mode: 'trip', points: [cafe, work] })
    expect(root.querySelector('.itinerary')).toBeNull()
    await click('Stops (1)')
    await click('Remove Cafe')
    expect(actions.removePoint).toHaveBeenCalledWith(cafe)
  })
  it('leaves the stop search when the trip ends', async () => {
    await show({ mode: 'trip', points: [cafe] })
    await click('Add stop')
    expect(find('Search for a stop')).toBeTruthy()
    await show()
    expect(find('Where to?')).toBeTruthy()
  })
})

describe('the grabber', () => {
  const sheet = () => root.querySelector('.sheet')!
  const drag = (label: string, from: number, to: number) => act(() => {
    const grabber = find(label)
    grabber.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientY: from }))
    grabber.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientY: to }))
    grabber.click() // browsers send one after a mouse drag
  })

  it('collapses and expands the sheet with a tap or a drag', async () => {
    await show()
    await click('Collapse')
    expect(sheet().classList.contains('collapsed')).toBe(true)
    await click('Expand')
    expect(sheet().classList.contains('collapsed')).toBe(false)
    await drag('Collapse', 500, 560)
    expect(sheet().classList.contains('collapsed')).toBe(true)
    await drag('Expand', 560, 500)
    expect(sheet().classList.contains('collapsed')).toBe(false)
    await drag('Collapse', 560, 500) // already up
    expect(sheet().classList.contains('collapsed')).toBe(false)
  })
  it('expands for typing and for another sheet', async () => {
    await show()
    await click('Collapse')
    await act(() => { find('Where to?').dispatchEvent(new Event('focusin', { bubbles: true })) })
    expect(sheet().classList.contains('collapsed')).toBe(false)
    await click('Collapse')
    await click('Settings')
    expect(sheet().classList.contains('collapsed')).toBe(false)
  })
  it('is missing where there is nothing to hide', async () => {
    await show({ mode: 'trip', points: [cafe], trip: { ...view.trip, arrived: true } })
    expect(() => find('Collapse')).toThrow()
  })
})

describe('settings', () => {
  it('switches units, and changes and removes places', async () => {
    await show({ places: [home, gym] })
    await click('Settings')
    await click('Miles')
    expect(actions.toggleUnits).not.toHaveBeenCalled()
    await click('Kilometres')
    expect(actions.toggleUnits).toHaveBeenCalledOnce()
    await click('Remove Gym')
    expect(actions.removePlace).toHaveBeenCalledWith(gym)
    await click('Undo')
    expect(undo).toHaveBeenCalledOnce()
    await click('Change Home')
    expect(find<HTMLInputElement>('Address').value).toBe('1 Main St')
    await click('Close')
    expect(find('Close settings')).toBeTruthy()
  })
  it('credits the map data, which the glasses show too', async () => {
    await show()
    await click('Settings')
    expect([...root.querySelectorAll('.credits a')].map(link => link.textContent))
      .toEqual(['© Mapbox', '© OpenStreetMap', 'Improve this map'])
  })
  it('adds a place, and keeps the form after an error', async () => {
    await show()
    await click('Settings')
    await click('Add place')
    expect(root.textContent).toContain('Give the place a name.')
    actions.addPlace.mockRejectedValueOnce(new Error("Can't find it"))
    await type('Place name', 'Gym')
    await type('Place address', '1 Main St')
    await click('Add place')
    expect(root.textContent).toContain("Can't find it")
    expect(find<HTMLInputElement>('Place name').value).toBe('Gym')
    await click('Add place')
    expect(actions.addPlace).toHaveBeenLastCalledWith('Gym', '1 Main St')
    expect(find<HTMLInputElement>('Place name').value).toBe('')
    expect(root.querySelector('.toast')?.textContent).toBe('Gym saved: 1 Main St')
  })
  it('only saves the current location when asked to', async () => {
    await show()
    await click('Settings')
    await type('Place name', 'Spot')
    await click('Add place')
    expect(actions.addPlace).not.toHaveBeenCalled()
    await click('Use current location')
    expect(actions.addPlace).toHaveBeenCalledWith('Spot', '')
  })
})

it('says so when there is no map', async () => {
  await show()
  expect(root.textContent).toContain('No Mapbox token')
})

describe('public transport', () => {
  const plan = { mode: 'plan' as const, points: [cafe], plan: { state: 'ready' as const, error: '' } }
  const option = { times: '10:42 → 11:15', duration: '33 min', summary: 'walk 5 · T1 · walk 3', status: 'live' }
  const part = { mode: 'train' as const, title: 'T1 to Penrith', detail: 'Central Station, Platform 18 → Parramatta Station, 8 stops', times: '10:47 → 11:12' }
  const transit = { options: [option, { ...option, times: '10:47 → 11:24', status: 'sched' }], parts: [part], ridesLeft: 1, running: false }

  it('can be chosen for one destination, but not with stops', async () => {
    await show(plan)
    await click('Transit')
    expect(actions.setProfile).toHaveBeenCalledWith('transit')
    await show({ ...plan, points: [cafe, work] })
    expect(find<HTMLButtonElement>('Transit').disabled).toBe(true)
    expect(root.textContent).toContain('Transit goes to one place at a time.')
  })
  it('lists journeys with the parts of the chosen one, and no Add stop', async () => {
    await show({ ...plan, profile: 'transit', transit })
    const cards = [...root.querySelectorAll<HTMLElement>('.journey')]
    expect(cards.map(card => card.getAttribute('aria-pressed'))).toEqual(['true', 'false'])
    expect(cards[1].textContent).toContain('sched')
    expect(root.textContent).toContain('Platform 18')
    expect(root.textContent).toContain('Transport for NSW')
    expect(() => find('Add stop')).toThrow()
    await act(() => cards[1].click())
    expect(actions.chooseRoute).toHaveBeenCalledWith(1)
    await click('Go')
    expect(actions.startTrip).toHaveBeenCalled()
  })
  it('starts each step with an icon, named for screen readers unless the title says it', async () => {
    const walk = { mode: 'walk' as const, title: 'Walk 3 min', detail: 'to Home', times: '' }
    await show({ ...plan, profile: 'transit', transit: { ...transit, parts: [part, walk] } })
    const badges = [...root.querySelectorAll('.journey-parts .mode-badge')]
    expect(badges.map(badge => badge.querySelectorAll('svg path').length)).toEqual([1, 1])
    expect(badges.map(badge => badge.getAttribute('aria-label'))).toEqual(['Train', null])
    expect(badges[1].getAttribute('aria-hidden')).toBe('true')
  })
  it('steps through a running trip and asks for other journeys', async () => {
    await show({ mode: 'trip', points: [cafe], profile: 'transit', transit: { ...transit, options: [], running: true } })
    expect(root.textContent).toContain('ride left')
    await click('Next step')
    await click('Previous step')
    await click('New options')
    expect([actions.nextStep, actions.previousStep, actions.newOptions].map(action => action.mock.calls.length)).toEqual([1, 1, 1])
    expect(() => find('Add stop')).toThrow()
  })
})
