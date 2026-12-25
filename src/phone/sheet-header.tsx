import { Icon } from './icons'

export function SheetHeader({
	title,
	closeLabel,
	onClose
}: {
	title: string
	closeLabel: string
	onClose: () => void
}) {
	return (
		<header class="sheet-header">
			<h2>{title}</h2>
			<button
				type="button"
				class="round"
				aria-label={closeLabel}
				onClick={onClose}
			>
				<Icon name="close" />
			</button>
		</header>
	)
}
