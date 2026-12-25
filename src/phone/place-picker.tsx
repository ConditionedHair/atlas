// Search, Home, Office and saved places: picks a trip's destination or a stop.

import type { SubmitEventHandler } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import type { Destination } from '../nav/directions'
import {
	ROLE_NAMES,
	placeFor,
	type Place,
	type PlaceRole,
	type SearchResult
} from '../nav/places'
import { Icon } from './icons'
import { messageOf, type PhoneActions } from './types'

interface PlacePickerProps {
	placeholder: string
	places: Place[]
	actions: PhoneActions
	/** may throw to show a message */
	onPick: (destination: Destination) => void
	onSetRole: (role: PlaceRole) => void
}

const HOLD_MS = 500
/** Each lookup is a request to Mapbox: wait for a pause in the typing. */
const TYPING_PAUSE_MS = 300
const MIN_LETTERS = 3

export const describePlace = (place: Place): string =>
	place.query ?? `${place.at.lat.toFixed(5)}, ${place.at.lon.toFixed(5)}`

export function PlacePicker({
	placeholder,
	places,
	actions,
	onPick,
	onSetRole
}: PlacePickerProps) {
	const [query, setQuery] = useState('')
	const [message, setMessage] = useState('')
	const [results, setResults] = useState<SearchResult[] | null>(null)
	const input = useRef<HTMLInputElement>(null)
	/** bumped by every lookup, so a slow one can't replace a newer one */
	const lookup = useRef(0)

	const typing = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
	useEffect(
		() => () => {
			clearTimeout(typing.current)
			lookup.current++
		},
		[]
	)

	const run = async <T,>(
		waiting: string,
		work: () => Promise<T>,
		done: (value: T) => void
	): Promise<void> => {
		const id = ++lookup.current
		setMessage(waiting)
		try {
			const value = await work()
			if (id !== lookup.current) return
			setMessage('')
			done(value)
		} catch (error) {
			if (id === lookup.current) setMessage(messageOf(error))
		}
	}

	/** Forgets the results, and any lookup on its way. */
	const clearResults = () => {
		clearTimeout(typing.current)
		lookup.current++
		setResults(null)
		setMessage('')
	}
	const reset = () => {
		clearResults()
		setQuery('')
	}

	const find = (text: string) => {
		clearTimeout(typing.current)
		setResults((old) => old ?? [])
		void run(
			'Searching…',
			() => actions.search(text),
			(found) => {
				setResults(found)
				if (!found.length)
					setMessage('Nothing found. Try adding the city.')
			}
		)
	}
	const onType = (text: string) => {
		const wanted = text.trim()
		setQuery(text)
		if (wanted.length < MIN_LETTERS) return clearResults()
		clearTimeout(typing.current)
		typing.current = setTimeout(() => find(wanted), TYPING_PAUSE_MS)
	}
	const onSubmit: SubmitEventHandler<HTMLFormElement> = (event) => {
		event.preventDefault()
		const text = query.trim()
		if (!text) return
		input.current?.blur() // puts the keyboard away, so all results show
		find(text)
	}
	const wanted = query.trim().toLowerCase()
	const matches = wanted
		? places.filter((place) => place.name.toLowerCase().includes(wanted))
		: []

	const saved = places.filter((place) => !place.role)

	const pickPlace = (place: Place) =>
		void run(`Finding ${place.name}…`, () => actions.resolve(place), onPick)

	const pickResult = (result: SearchResult) => {
		try {
			onPick(result)
			reset()
		} catch (error) {
			setMessage(messageOf(error))
		}
	}

	return (
		<>
			<form class="search" onSubmit={onSubmit}>
				<Icon name="search" />
				<input
					ref={input}
					aria-label={placeholder}
					placeholder={placeholder}
					autocomplete="off"
					enterkeyhint="search"
					value={query}
					onInput={(event) => onType(event.currentTarget.value)}
				/>
				{query && (
					<button
						type="button"
						class="round"
						aria-label="Clear search"
						onClick={reset}
					>
						<Icon name="close" />
					</button>
				)}
			</form>
			<div class="picker-body">
				{results || matches.length ? (
					<ul class="list">
						{matches.map((place) => (
							<PlaceRow
								key={place.id}
								place={place}
								onPick={pickPlace}
							/>
						))}
						{results?.map((result, index) => (
							<li key={index}>
								<button
									type="button"
									class="list-item"
									aria-label={result.name}
									onClick={() => pickResult(result)}
								>
									<span class="badge">
										<Icon name="pin" />
									</span>
									<span class="label">
										{result.name}
										<small>{result.address}</small>
									</span>
								</button>
							</li>
						))}
					</ul>
				) : (
					<>
						<div class="shortcuts">
							{(['home', 'office'] as const).map((role) => (
								<Shortcut
									key={role}
									role={role}
									place={placeFor(places, role)}
									onPick={pickPlace}
									onSet={() => onSetRole(role)}
								/>
							))}
						</div>
						{saved.length > 0 && (
							<>
								<h3>Places</h3>
								<ul class="list">
									{saved.map((place) => (
										<PlaceRow
											key={place.id}
											place={place}
											onPick={pickPlace}
										/>
									))}
								</ul>
							</>
						)}
					</>
				)}
				{message && (
					<p class="note" role="status">
						{message}
					</p>
				)}
			</div>
		</>
	)
}

function PlaceRow({
	place,
	onPick
}: {
	place: Place
	onPick: (place: Place) => void
}) {
	return (
		<li>
			<button
				type="button"
				class="list-item"
				aria-label={place.name}
				onClick={() => onPick(place)}
			>
				<span class={`badge ${place.role ?? 'star'}`}>
					<Icon name={place.role ?? 'star'} />
				</span>
				<span class="label">
					{place.name}
					<small>{describePlace(place)}</small>
				</span>
			</button>
		</li>
	)
}

interface ShortcutProps {
	role: PlaceRole
	place: Place | undefined
	onPick: (place: Place) => void
	onSet: () => void
}

/** Tap goes there, or sets it the first time. Holding changes it. */
function Shortcut({ role, place, onPick, onSet }: ShortcutProps) {
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
	const held = useRef(false)
	const press = () => {
		held.current = false
		clearTimeout(timer.current)
		timer.current = setTimeout(() => {
			held.current = true
			onSet()
		}, HOLD_MS)
	}
	const release = () => clearTimeout(timer.current)
	const click = () => {
		release()
		if (held.current) return
		if (place) onPick(place)
		else onSet()
	}
	return (
		<div class="shortcut-tile">
			<button
				type="button"
				class="shortcut"
				onPointerDown={press}
				onPointerUp={release}
				onPointerLeave={release}
				onPointerCancel={release}
				onContextMenu={(event) => event.preventDefault()}
				onClick={click}
			>
				<span class={place ? `badge ${role}` : 'badge'}>
					<Icon name={role} />
				</span>
				<span class="label">
					{ROLE_NAMES[role]}
					<small>
						{place ? describePlace(place) : 'Set address'}
					</small>
				</span>
			</button>
			{place && (
				<button
					type="button"
					class="edit"
					aria-label={`Edit ${ROLE_NAMES[role]}`}
					onClick={onSet}
				>
					<Icon name="edit" />
				</button>
			)}
		</div>
	)
}
