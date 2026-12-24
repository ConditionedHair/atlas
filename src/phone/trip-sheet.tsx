import { useState } from 'preact/hooks'
import { Itinerary, RouteList } from './trip-parts'
import type { PhoneActions, PhoneView } from './types'

interface TripSheetProps {
  view: PhoneView
  actions: PhoneActions
  onAddStop: () => void
  onEnd: () => void
}

export function TripSheet({ view, actions, onAddStop, onEnd }: TripSheetProps) {
  const [open, setOpen] = useState(false)
  const { trip, points, routes, chosen } = view
  if (trip.arrived) {
    return <div class="buttons"><button type="button" class="primary" onClick={onEnd}>Done</button></div>
  }
  const stops = points.length - 1
  const hasDetails = stops > 0 || routes.length > 1
  return (
    <>
      <dl class="stats">
        <div><dd>{trip.eta}</dd><dt>arrival</dt></div>
        <div><dd>{trip.duration}</dd><dt>left</dt></div>
        <div><dd>{trip.distance}</dd><dt>to go</dt></div>
      </dl>
      {trip.error && <p class="note" role="status">{trip.error}</p>}
      {open && <Itinerary points={points} actions={actions} />}
      {open && routes.length > 1 && <RouteList routes={routes} chosen={chosen} onChoose={actions.chooseRoute} />}
      <div class="buttons">
        <button type="button" class="secondary" onClick={onAddStop}>Add stop</button>
        {hasDetails && (
          <button type="button" class="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? 'Less' : stops > 0 ? `Stops (${stops})` : 'Routes'}
          </button>
        )}
        <button type="button" class="danger" onClick={onEnd}>End</button>
      </div>
    </>
  )
}
