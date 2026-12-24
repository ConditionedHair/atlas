// The glass panels. The map draws the glass itself (lens.ts); this places it
// and holds what is on it.

import type { ComponentChildren } from 'preact'
import { useEffect, useRef } from 'preact/hooks'
import { removeLens, setLens, type LensShape } from './lens'

const SIZES = {
  sheet: { radius: 40, rim: 14, refraction: 26, tint: 0.6 },
  bar: { radius: 28, rim: 12, refraction: 22, tint: 0.48 },
  button: { radius: 24, rim: 10, refraction: 16, tint: 0.38 },
} satisfies Record<string, LensShape>

interface GlassProps {
  size: keyof typeof SIZES
  class?: string
  role?: 'status'
  children: ComponentChildren
}

export function Glass({ size, class: className = '', role, children }: GlassProps) {
  const shape = SIZES[size]
  const panel = useRef<HTMLDivElement>(null)
  // Every time the page is drawn: the panel may have moved.
  useEffect(() => {
    if (panel.current) setLens(panel.current, shape)
  })
  useEffect(() => {
    const element = panel.current
    return () => { if (element) removeLens(element) }
  }, [])
  return (
    <div class={`glass ${className}`} ref={panel} role={role} style={{ '--radius': `${shape.radius}px` }}>
      {children}
    </div>
  )
}
