// A short message over the sheet, with one thing to do about it.

import { useEffect } from 'preact/hooks'
import { Glass } from './glass'

export interface ToastMessage {
	text: string
	action?: { label: string; run: () => void }
}

const SHOW_MS = 7_000

export function Toast({
	message,
	onClose
}: {
	message: ToastMessage
	onClose: () => void
}) {
	useEffect(() => {
		const timer = setTimeout(onClose, SHOW_MS)
		return () => clearTimeout(timer)
	}, [message])
	const { text, action } = message
	return (
		<Glass size="bar" class="toast" role="status">
			<span>{text}</span>
			{action && (
				<button
					type="button"
					onClick={() => {
						onClose()
						action.run()
					}}
				>
					{action.label}
				</button>
			)}
		</Glass>
	)
}
