import type { SubmitEventHandler } from 'preact'
import { useState } from 'preact/hooks'
import { ROLE_NAMES, placeFor, type Place, type PlaceRole } from '../nav/places'
import { describePlace } from './place-picker'
import { SheetHeader } from './sheet-header'
import type { ToastMessage } from './toast'
import { messageOf, type PhoneActions, type PhoneView } from './types'

interface SettingsSheetProps {
	view: PhoneView
	actions: PhoneActions
	onSetRole: (role: PlaceRole) => void
	onToast: (message: ToastMessage) => void
	onClose: () => void
}

export function SettingsSheet({
	view,
	actions,
	onSetRole,
	onToast,
	onClose
}: SettingsSheetProps) {
	const { places, units } = view
	const setUnits = (wanted: typeof units) => {
		if (wanted !== units) actions.toggleUnits()
	}
	const remove = (place: Place) => {
		const undo = actions.removePlace(place)
		onToast({
			text: `${place.name} removed`,
			action: { label: 'Undo', run: undo }
		})
	}
	const placeRow = (place: Place) => (
		<li key={place.id} class="setting">
			<span class="label">
				{place.name}
				<small>{describePlace(place)}</small>
			</span>
			{place.role && (
				<button
					type="button"
					class="text"
					aria-label={`Change ${place.name}`}
					onClick={() => place.role && onSetRole(place.role)}
				>
					Change
				</button>
			)}
			<button
				type="button"
				class="text remove"
				aria-label={`Remove ${place.name}`}
				onClick={() => remove(place)}
			>
				Remove
			</button>
		</li>
	)
	return (
		<>
			<SheetHeader
				title="Settings"
				closeLabel="Close settings"
				onClose={onClose}
			/>
			<div class="segments" role="group" aria-label="Units">
				<button
					type="button"
					aria-pressed={units === 'mph'}
					onClick={() => setUnits('mph')}
				>
					Miles
				</button>
				<button
					type="button"
					aria-pressed={units === 'kmh'}
					onClick={() => setUnits('kmh')}
				>
					Kilometres
				</button>
			</div>
			<h3>Places</h3>
			<ul class="list">
				{(['home', 'office'] as const).map((role) => {
					const place = placeFor(places, role)
					return place ? (
						placeRow(place)
					) : (
						<li key={role} class="setting">
							<span class="label">
								{ROLE_NAMES[role]}
								<small>Not set</small>
							</span>
							<button
								type="button"
								class="text"
								aria-label={`Set ${ROLE_NAMES[role]}`}
								onClick={() => onSetRole(role)}
							>
								Set
							</button>
						</li>
					)
				})}
				{places.filter((place) => !place.role).map(placeRow)}
			</ul>
			<h3>Add a place</h3>
			<AddPlaceForm addPlace={actions.addPlace} onToast={onToast} />
			<h3>On the glasses</h3>
			<p class="note">
				Tap during a trip switches between arrival time, time left and
				distance left. Double-tap asks to exit. Long-press shows the
				status line below. The menu starts and ends trips.
			</p>
			<p class="note">{view.debug}</p>
			<p class="note credits">
				<a
					href="https://www.mapbox.com/about/maps"
					target="_blank"
					rel="noopener"
				>
					© Mapbox
				</a>{' '}
				<a
					href="https://www.openstreetmap.org/copyright"
					target="_blank"
					rel="noopener"
				>
					© OpenStreetMap
				</a>{' '}
				<a
					href="https://apps.mapbox.com/feedback/"
					target="_blank"
					rel="noopener"
				>
					Improve this map
				</a>
			</p>
		</>
	)
}

type AddPlaceFormProps = Pick<PhoneActions, 'addPlace'> &
	Pick<SettingsSheetProps, 'onToast'>

function AddPlaceForm({ addPlace, onToast }: AddPlaceFormProps) {
	const [name, setName] = useState('')
	const [address, setAddress] = useState('')
	const [message, setMessage] = useState('')
	const [busy, setBusy] = useState(false)

	const save = async (where: string): Promise<void> => {
		if (!name.trim()) return setMessage('Give the place a name.')
		setBusy(true)
		setMessage('Checking…')
		try {
			const found = await addPlace(name, where)
			onToast({
				text: `${name.trim()} saved: ${found || where.trim() || 'your current location'}`
			})
			setName('')
			setAddress('')
			setMessage('')
		} catch (error) {
			setMessage(messageOf(error))
		} finally {
			setBusy(false)
		}
	}
	const onSubmit: SubmitEventHandler<HTMLFormElement> = (event) => {
		event.preventDefault()
		if (name.trim() && !address.trim())
			setMessage('Type an address, or use your current location.')
		else void save(address)
	}

	return (
		<form class="add-place" onSubmit={onSubmit}>
			<div class="group">
				<input
					class="field"
					aria-label="Place name"
					placeholder="Name"
					autocomplete="off"
					value={name}
					onInput={(event) => setName(event.currentTarget.value)}
				/>
				<input
					class="field"
					aria-label="Place address"
					placeholder="Street, number and city"
					autocomplete="off"
					enterkeyhint="done"
					value={address}
					onInput={(event) => setAddress(event.currentTarget.value)}
				/>
			</div>
			{message && (
				<p class="note" role="status">
					{message}
				</p>
			)}
			<div class="buttons">
				<button
					type="button"
					class="secondary"
					disabled={busy}
					onClick={() => void save('')}
				>
					Use current location
				</button>
				<button class="secondary" disabled={busy}>
					Add place
				</button>
			</div>
		</form>
	)
}
