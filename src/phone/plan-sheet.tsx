import type { TravelMode } from '../transit/mode'
import { JourneyList, JourneyParts, TransitCredit } from './journey-parts'
import { SheetHeader } from './sheet-header'
import { Itinerary, RouteList } from './trip-parts'
import type { PhoneActions, PhoneView } from './types'

const PROFILES: [TravelMode, string][] = [
	['driving-traffic', 'Car'],
	['cycling', 'Bike'],
	['walking', 'Walk'],
	['transit', 'Transit']
]

interface PlanSheetProps {
	view: PhoneView
	actions: PhoneActions
	onAddStop: () => void
}

export function PlanSheet({ view, actions, onAddStop }: PlanSheetProps) {
	const { points, plan, routes, chosen, profile, transit } = view
	const hasStops = points.length > 1
	return (
		<>
			<SheetHeader
				title={points.at(-1)?.name ?? ''}
				closeLabel="Cancel"
				onClose={actions.cancelPlan}
			/>
			<div class="segments" role="group" aria-label="Travel by">
				{PROFILES.map(([value, label]) => (
					<button
						key={value}
						type="button"
						aria-pressed={value === profile}
						disabled={value === 'transit' && hasStops}
						onClick={() => actions.setProfile(value)}
					>
						{label}
					</button>
				))}
			</div>
			{hasStops && (
				<p class="note">Transit goes to one place at a time.</p>
			)}
			<Itinerary points={points} actions={actions} />
			{plan.state === 'loading' && (
				<p class="note" role="status">
					{transit ? 'Finding journeys…' : 'Finding routes…'}
				</p>
			)}
			{plan.error && (
				<p class="note" role="status">
					{plan.error}
				</p>
			)}
			<RouteList
				routes={routes}
				chosen={chosen}
				onChoose={actions.chooseRoute}
			/>
			{transit && (
				<JourneyList
					options={transit.options}
					chosen={chosen}
					onChoose={actions.chooseRoute}
				/>
			)}
			<div class="buttons">
				{!transit && (
					<button type="button" class="secondary" onClick={onAddStop}>
						Add stop
					</button>
				)}
				{plan.state === 'failed' ? (
					<button
						type="button"
						class="primary"
						onClick={actions.retryPlan}
					>
						Try again
					</button>
				) : (
					<button
						type="button"
						class="primary"
						disabled={plan.state !== 'ready'}
						onClick={actions.startTrip}
					>
						Go
					</button>
				)}
			</div>
			{/* Below Go, so a long journey doesn't push it off the screen. */}
			{transit && <JourneyParts parts={transit.parts} />}
			{transit && <TransitCredit />}
		</>
	)
}
