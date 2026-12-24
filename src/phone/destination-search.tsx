import type { SubmitEventHandler } from 'preact'
import { useRef, useState } from 'preact/hooks'
import type { Profile } from '../nav/directions'
import type { SearchResult } from '../nav/places'
import { Row } from './row'
import { messageOf, type PhoneActions } from './types'

interface DestinationSearchProps {
  profile: Profile
  actions: PhoneActions
}

export function DestinationSearch({ profile, actions }: DestinationSearchProps) {
  const [query, setQuery] = useState('')
  const [message, setMessage] = useState('')
  const [results, setResults] = useState<SearchResult[]>([])
  /** bumped by every search, so a slow one can't replace newer results */
  const searchId = useRef(0)

  const runSearch = async (text: string): Promise<void> => {
    const id = ++searchId.current
    setMessage('Searching…')
    setResults([])
    try {
      const found = await actions.search(text)
      if (id !== searchId.current) return
      setMessage(found.length ? '' : 'Nothing found.')
      setResults(found)
    } catch (error) {
      if (id === searchId.current) setMessage(messageOf(error))
    }
  }

  const onSubmit: SubmitEventHandler<HTMLFormElement> = event => {
    event.preventDefault()
    const text = query.trim()
    if (text) void runSearch(text)
  }

  const go = (result: SearchResult): void => {
    setResults([])
    actions.go(result)
  }

  return (
    <section>
      <h2>Where to?</h2>
      <form onSubmit={onSubmit}>
        <input
          aria-label="Destination"
          placeholder="Address, place or lat, lon"
          autocomplete="off"
          value={query}
          onInput={event => setQuery(event.currentTarget.value)}
        />
        <button>Search</button>
      </form>
      <div class="row">
        <label for="profile">Travel by</label>
        <select id="profile" value={profile} onChange={event => actions.setProfile(event.currentTarget.value as Profile)}>
          <option value="driving-traffic">Car</option>
          <option value="cycling">Bike</option>
          <option value="walking">Walking</option>
        </select>
      </div>
      <p class="dim" role="status">{message}</p>
      {results.map((result, index) => (
        <Row key={index} title={result.name} subtitle={result.address}>
          <button type="button" aria-label={`Go to ${result.name}`} onClick={() => go(result)}>Go</button>
        </Row>
      ))}
    </section>
  )
}
