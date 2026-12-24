// The handle on top of the sheet: tap or drag it to shrink the sheet to its
// first row, and to bring it back.

import { useRef } from 'preact/hooks'

/** px a finger moves before it is a drag and not a tap */
const DRAG = 16

interface GrabberProps {
  collapsed: boolean
  onCollapse: (collapsed: boolean) => void
}

export function Grabber({ collapsed, onCollapse }: GrabberProps) {
  const start = useRef<number | null>(null)
  /** a click may follow a drag; it is not a tap */
  const dragged = useRef(false)
  return (
    <button
      type="button"
      class="grabber"
      aria-label={collapsed ? 'Expand' : 'Collapse'}
      onPointerDown={event => {
        start.current = event.clientY
        dragged.current = false
        // Keeps the drag when the finger leaves the handle.
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch { /* the pointer is already gone */ }
      }}
      onPointerUp={event => {
        const moved = start.current === null ? 0 : event.clientY - start.current
        start.current = null
        if (Math.abs(moved) < DRAG) return
        dragged.current = true
        onCollapse(moved > 0)
      }}
      onPointerCancel={() => { start.current = null }}
      onClick={() => {
        if (dragged.current) dragged.current = false
        else onCollapse(!collapsed)
      }}
    />
  )
}
