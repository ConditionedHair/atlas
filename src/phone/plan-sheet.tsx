import type { Profile } from '../nav/directions'
import { SheetHeader } from './sheet-header'
import { Itinerary, RouteList } from './trip-parts'
import type { PhoneActions, PhoneView } from './types'

const PROFILES: [Profile, string][] = [['driving-traffic', 'Car'], ['cycling', 'Bike'], ['walking', 'Walk']]

interface PlanSheetProps {
  view: PhoneView
  actions: PhoneActions
  onAddStop: () => void
}

export function PlanSheet({ view, actions, onAddStop }: PlanSheetProps) {
  const { points, plan, routes, chosen, profile } = view
  return (
    <>
      <SheetHeader title={points.at(-1)?.name ?? ''} closeLabel="Cancel" onClose={actions.cancelPlan} />
      <div class="segments" role="group" aria-label="Travel by">
        {PROFILES.map(([value, label]) => (
          <button key={value} type="button" aria-pressed={value === profile} onClick={() => actions.setProfile(value)}>{label}</button>
        ))}
      </div>
      <Itinerary points={points} actions={actions} />
      {plan.state === 'loading' && <p class="note" role="status">Finding routes…</p>}
      {plan.error && <p class="note" role="status">{plan.error}</p>}
      <RouteList routes={routes} chosen={chosen} onChoose={actions.chooseRoute} />
      <div class="buttons">
        <button type="button" class="secondary" onClick={onAddStop}>Add stop</button>
        {plan.state === 'failed'
          ? <button type="button" class="primary" onClick={actions.retryPlan}>Try again</button>
          : <button type="button" class="primary" disabled={plan.state !== 'ready'} onClick={actions.startTrip}>Go</button>}
      </div>
    </>
  )
}
