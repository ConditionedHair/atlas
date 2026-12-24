// The phone page: live readout, destination search, saved places.
// Text from Mapbox and from storage is rendered as text, never as HTML.

import { render } from 'preact'
import { DestinationSearch } from './destination-search'
import './phone-page.css'
import { SavedPlaces } from './saved-places'
import type { PhoneActions, PhoneView } from './types'

interface PhonePageProps {
  view: PhoneView
  actions: PhoneActions
}

export function PhonePage({ view, actions }: PhonePageProps) {
  return (
    <main>
      <div>
        <span class={view.over ? 'speed over' : 'speed'}>{view.speed}</span> <span>{view.unit}</span> · limit <b>{view.limit}</b>
      </div>
      <p class="trip">{view.trip}</p>
      <p class="road">{view.road}</p>
      {view.active && <button type="button" onClick={() => actions.endTrip()}>End route</button>}

      <DestinationSearch profile={view.profile} actions={actions} />
      <SavedPlaces places={view.places} actions={actions} />

      <button type="button" onClick={() => actions.toggleUnits()}>Switch units</button>
      <p class="dim">{view.debug}</p>
      <p class="dim">
        Glasses: tap switches units, long-press shows the debug line, double-tap exits. The context menu starts and ends trips.
      </p>
      <p class="dim">
        <a href="https://www.mapbox.com/about/maps" target="_blank" rel="noopener">© Mapbox</a>{' '}
        <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap</a>{' '}
        <a href="https://apps.mapbox.com/feedback/" target="_blank" rel="noopener">Improve this map</a>
      </p>
    </main>
  )
}

/** Draws the page, or updates it in place when it is already there. */
export function renderPhonePage(root: HTMLElement, view: PhoneView, actions: PhoneActions): void {
  render(<PhonePage view={view} actions={actions} />, root)
}
