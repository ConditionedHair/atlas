// How much of the page the on-screen keyboard hides. iPhones don't shrink the
// page for it: they lay the keyboard on top and may scroll the page as well.

import type { RefObject } from 'preact'
import { useEffect, useState } from 'preact/hooks'

export interface Hidden {
  /** px at the bottom, under the keyboard */
  bottom: number
  /** px at the top, scrolled out of view */
  top: number
}

interface Span {
  top: number
  bottom: number
}

/** `page` and `visible` in the same coordinates. */
export function hiddenPart(page: Span, visible: Span): Hidden {
  return {
    bottom: Math.max(0, Math.round(page.bottom - visible.bottom)),
    top: Math.max(0, Math.round(visible.top - page.top)),
  }
}

/** Smaller gaps are browser bars, not a keyboard. */
export const isKeyboard = ({ bottom }: Hidden): boolean => bottom > 100

export function useKeyboard(page: RefObject<HTMLElement | null>): Hidden {
  const [hidden, setHidden] = useState<Hidden>({ bottom: 0, top: 0 })
  useEffect(() => {
    const viewport = window.visualViewport
    if (!viewport) return
    const measure = () => {
      if (!page.current) return
      const { offsetTop, height } = viewport
      const next = hiddenPart(page.current.getBoundingClientRect(), { top: offsetTop, bottom: offsetTop + height })
      setHidden(old => (old.bottom === next.bottom && old.top === next.top ? old : next))
    }
    viewport.addEventListener('resize', measure)
    viewport.addEventListener('scroll', measure)
    return () => {
      viewport.removeEventListener('resize', measure)
      viewport.removeEventListener('scroll', measure)
    }
  }, [])

  const open = isKeyboard(hidden)
  useEffect(() => {
    // Forms further down a sheet: bring the field into what is left of it.
    if (open) document.activeElement?.scrollIntoView({ block: 'nearest' })
    // iOS can leave the page scrolled after the keyboard closes.
    else window.scrollTo(0, 0)
  }, [open])
  return hidden
}
