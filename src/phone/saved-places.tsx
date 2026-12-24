import type { SubmitEventHandler } from 'preact'
import { useState } from 'preact/hooks'
import type { Place } from '../nav/places'
import { Row } from './row'
import { messageOf, type PhoneActions } from './types'

interface SavedPlacesProps {
  places: Place[]
  actions: PhoneActions
}

const describePlace = (place: Place): string => place.query ?? `${place.at.lat.toFixed(5)}, ${place.at.lon.toFixed(5)}`

export function SavedPlaces({ places, actions }: SavedPlacesProps) {
  return (
    <section>
      <h2>Saved places</h2>
      {places.length === 0 && <p class="dim">None yet. Save one below and it shows up in the glasses menu.</p>}
      {places.map(place => (
        <Row key={place.id} title={place.name} subtitle={describePlace(place)}>
          <button type="button" aria-label={`Go to ${place.name}`} onClick={() => void actions.goPlace(place)}>Go</button>
          <button type="button" aria-label={`Remove ${place.name}`} onClick={() => actions.removePlace(place)}>Remove</button>
        </Row>
      ))}
      <AddPlaceForm addPlace={actions.addPlace} />
    </section>
  )
}

function AddPlaceForm({ addPlace }: Pick<PhoneActions, 'addPlace'>) {
  const [name, setName] = useState('')
  const [address, setAddress] = useState('')
  const [message, setMessage] = useState('')

  const save = async (): Promise<void> => {
    try {
      setMessage(await addPlace(name, address))
      setName('')
      setAddress('')
    } catch (error) {
      setMessage(messageOf(error))
    }
  }

  const onSubmit: SubmitEventHandler<HTMLFormElement> = event => {
    event.preventDefault()
    if (name.trim()) void save()
    else setMessage('Give the place a name.')
  }

  return (
    <>
      <form onSubmit={onSubmit}>
        <input
          aria-label="Place name"
          placeholder="Name, e.g. Home"
          value={name}
          onInput={event => setName(event.currentTarget.value)}
        />
        <input
          aria-label="Place address"
          placeholder="Address (blank = here)"
          autocomplete="off"
          value={address}
          onInput={event => setAddress(event.currentTarget.value)}
        />
        <button>Save</button>
      </form>
      <p class="dim" role="status">{message}</p>
    </>
  )
}
