// The phone page: a map with one sheet over it. Browse, plan and trip follow
// the app's state; adding a stop, Home/Office and settings open on top, and
// closing one goes back to where it was opened.
// Text from Mapbox and from storage is rendered as text, never as HTML.

import { render } from 'preact'
import { useEffect, useRef, useState } from 'preact/hooks'
import { ROLE_NAMES, placeFor, type PlaceRole } from '../nav/places'
import { Glass } from './glass'
import { Grabber } from './grabber'
import { Icon, TurnArrow, type IconName } from './icons'
import { isKeyboard, useKeyboard } from './keyboard'
import { MapPane } from './map-pane'
import './phone-page.css'
import { PlacePicker } from './place-picker'
import { PlanSheet } from './plan-sheet'
import { RoleSheet } from './role-sheet'
import { SettingsSheet } from './settings-sheet'
import { SheetHeader } from './sheet-header'
import { Toast, type ToastMessage } from './toast'
import { TripSheet } from './trip-sheet'
import type { PhoneActions, PhoneView } from './types'

interface PhonePageProps {
	view: PhoneView
	actions: PhoneActions
}

type Panel = 'stop' | 'settings' | PlaceRole

/** px between the sheet and the edge of the screen, as in the CSS */
const SHEET_MARGIN = 8

export function PhonePage({ view, actions }: PhonePageProps) {
	const { mode, banner } = view
	/** what is open over the mode's own sheet, the top one last */
	const [panels, setPanels] = useState<Panel[]>([])
	const [toast, setToast] = useState<ToastMessage | null>(null)
	const [follow, setFollow] = useState(true)
	/** the sheet shows only its first row */
	const [collapsed, setCollapsed] = useState(false)
	const [sheetHeight, setSheetHeight] = useState(0)
	const page = useRef<HTMLElement>(null)
	const sheet = useRef<HTMLElement>(null)
	const hidden = useKeyboard(page)

	// A new plan, trip or the end of one brings the camera back.
	useEffect(() => setFollow(true), [mode])
	useEffect(() => {
		if (mode === 'browse')
			setPanels((open) => open.filter((panel) => panel !== 'stop'))
		else setToast(null)
	}, [mode])

	useEffect(() => {
		const element = sheet.current
		if (!element) return
		const observer = new ResizeObserver(() =>
			setSheetHeight(element.offsetHeight)
		)
		observer.observe(element)
		return () => observer.disconnect()
	}, [])

	const panel = panels.at(-1)
	useEffect(() => setCollapsed(false), [mode, panel])
	/** the other sheets have a single part, so nothing to hide */
	const collapsible =
		panel !== 'home' &&
		panel !== 'office' &&
		!(mode === 'trip' && view.trip.arrived && !panel)
	const open = (next: Panel) =>
		setPanels((list) => (list.includes(next) ? list : [...list, next]))
	const close = () => setPanels((list) => list.slice(0, -1))

	const endTrip = () => {
		const undo = actions.endTrip()
		if (!view.trip.arrived)
			setToast({
				text: 'Trip ended',
				action: { label: 'Undo', run: undo }
			})
	}

	const content = () => {
		if (panel === 'settings')
			return (
				<SettingsSheet
					view={view}
					actions={actions}
					onSetRole={open}
					onToast={setToast}
					onClose={close}
				/>
			)
		if (panel === 'home' || panel === 'office') {
			const onSaved = (address: string) => {
				close()
				setToast({
					text: `${ROLE_NAMES[panel]} saved: ${address || 'your current location'}`,
					action: { label: 'Change', run: () => open(panel) }
				})
			}
			return (
				<RoleSheet
					key={panel}
					role={panel}
					place={placeFor(view.places, panel)}
					actions={actions}
					onSaved={onSaved}
					onClose={close}
				/>
			)
		}
		if (panel === 'stop' && mode !== 'browse') {
			return (
				<>
					<SheetHeader
						title="Add stop"
						closeLabel="Cancel adding a stop"
						onClose={close}
					/>
					<PlacePicker
						key="stop"
						placeholder="Search for a stop"
						places={view.places}
						actions={actions}
						onSetRole={open}
						onPick={(stop) => {
							actions.addStop(stop)
							setToast(null)
							close()
						}}
					/>
				</>
			)
		}
		if (mode === 'trip')
			return (
				<TripSheet
					view={view}
					actions={actions}
					onAddStop={() => open('stop')}
					onEnd={endTrip}
				/>
			)
		if (mode === 'plan')
			return (
				<PlanSheet
					view={view}
					actions={actions}
					onAddStop={() => open('stop')}
				/>
			)
		return (
			<PlacePicker
				key="go"
				placeholder="Where to?"
				places={view.places}
				actions={actions}
				onPick={actions.plan}
				onSetRole={open}
			/>
		)
	}

	const covered = sheetHeight + SHEET_MARGIN
	return (
		<main
			ref={page}
			class={isKeyboard(hidden) ? 'typing' : ''}
			style={{
				'--sheet-height': `${covered}px`,
				'--keyboard': `${hidden.bottom}px`,
				'--hidden-top': `${hidden.top}px`
			}}
		>
			<MapPane
				model={view.map}
				follow={follow}
				bottomInset={covered + hidden.bottom}
				onMove={() => setFollow(false)}
			/>

			<div class="top">
				{banner && (
					<Glass size="bar" class="banner" role="status">
						{banner.arrow && <TurnArrow arrow={banner.arrow} />}
						<div>
							<strong>{banner.title}</strong>
							<span>{banner.detail}</span>
						</div>
					</Glass>
				)}
				<div class="controls">
					<Glass
						size="button"
						class={view.over ? 'speed over' : 'speed'}
					>
						<strong>{view.speed}</strong> <span>{view.unit}</span>
						{view.limit !== '--' && (
							<b
								class="limit"
								aria-label={`Speed limit ${view.limit}`}
							>
								{view.limit}
							</b>
						)}
					</Glass>
					<div class="map-buttons">
						<RoundButton
							icon="settings"
							label="Settings"
							onClick={() => open('settings')}
						/>
						{!follow && (
							<RoundButton
								icon="locate"
								label="Recenter"
								onClick={() => setFollow(true)}
							/>
						)}
					</div>
				</div>
			</div>

			{toast && <Toast message={toast} onClose={() => setToast(null)} />}
			<section
				class={collapsible && collapsed ? 'sheet collapsed' : 'sheet'}
				ref={sheet}
				onFocusIn={(event) => {
					if (event.target instanceof HTMLInputElement)
						setCollapsed(false)
				}}
			>
				<Glass size="sheet" class="sheet-glass">
					{collapsible && (
						<Grabber
							collapsed={collapsed}
							onCollapse={setCollapsed}
						/>
					)}
					<div class="sheet-content" key={panel ?? mode}>
						{content()}
					</div>
				</Glass>
			</section>
		</main>
	)
}

function RoundButton({
	icon,
	label,
	onClick
}: {
	icon: IconName
	label: string
	onClick: () => void
}) {
	return (
		<button type="button" aria-label={label} onClick={onClick}>
			<Glass size="button" class="round-glass">
				<Icon name={icon} />
			</Glass>
		</button>
	)
}

/** Draws the page, or updates it in place when it is already there. */
export function renderPhonePage(
	root: HTMLElement,
	view: PhoneView,
	actions: PhoneActions
): void {
	render(<PhonePage view={view} actions={actions} />, root)
}
