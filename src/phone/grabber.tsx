import { useRef } from 'preact/hooks'

const DRAG = 16

interface GrabberProps {
	collapsed: boolean
	onCollapse: (collapsed: boolean) => void
}

export function Grabber({ collapsed, onCollapse }: GrabberProps) {
	const start = useRef<number | null>(null)
	const dragged = useRef(false)
	return (
		<button
			type="button"
			class="grabber"
			aria-label={collapsed ? 'Expand' : 'Collapse'}
			onPointerDown={(event) => {
				start.current = event.clientY
				dragged.current = false
				try {
					event.currentTarget.setPointerCapture(event.pointerId)
				} catch {}
			}}
			onPointerUp={(event) => {
				const moved =
					start.current === null ? 0 : event.clientY - start.current
				start.current = null
				if (Math.abs(moved) < DRAG) return
				dragged.current = true
				onCollapse(moved > 0)
			}}
			onPointerCancel={() => {
				start.current = null
			}}
			onClick={() => {
				if (dragged.current) dragged.current = false
				else onCollapse(!collapsed)
			}}
		/>
	)
}
