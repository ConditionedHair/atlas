// Pieces shared by the plan and the running trip.

import type { Destination } from '../nav/directions'
import { Icon } from './icons'
import type { PhoneActions, RouteOption } from './types'

interface ItineraryProps {
	points: Destination[]
	actions: PhoneActions
}

/** The stops and the destination, in order. */
export function Itinerary({ points, actions }: ItineraryProps) {
	if (points.length < 2) return null
	const last = points.length - 1
	return (
		<ol class="itinerary">
			{points.map((point, index) => (
				<li key={index}>
					<span
						class={index === last ? 'map-pin end' : 'map-pin'}
						aria-hidden="true"
					>
						{index === last ? '' : index + 1}
					</span>
					<span class="point-name">{point.name}</span>
					<button
						type="button"
						class="round"
						aria-label={`Move ${point.name} earlier`}
						disabled={index === 0}
						onClick={() => actions.movePoint(point, -1)}
					>
						<Icon name="up" />
					</button>
					<button
						type="button"
						class="round"
						aria-label={`Move ${point.name} later`}
						disabled={index === last}
						onClick={() => actions.movePoint(point, 1)}
					>
						<Icon name="down" />
					</button>
					<button
						type="button"
						class="round"
						aria-label={`Remove ${point.name}`}
						onClick={() => actions.removePoint(point)}
					>
						<Icon name="close" />
					</button>
				</li>
			))}
		</ol>
	)
}

interface RouteListProps {
	routes: RouteOption[]
	chosen: number
	onChoose: (index: number) => void
}

export function RouteList({ routes, chosen, onChoose }: RouteListProps) {
	return (
		<div class="routes" role="group" aria-label="Routes">
			{routes.map((route, index) => (
				<button
					key={index}
					type="button"
					class="route"
					aria-pressed={index === chosen}
					onClick={() => onChoose(index)}
				>
					<strong>{route.duration}</strong>
					<span>{route.distance}</span>
					{route.via && <small>via {route.via}</small>}
				</button>
			))}
		</div>
	)
}
