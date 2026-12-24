import type { ComponentChildren } from 'preact'

interface RowProps {
  title: string
  subtitle: string
  /** buttons on the right */
  children: ComponentChildren
}

export function Row({ title, subtitle, children }: RowProps) {
  return (
    <div class="row">
      <div class="row-text">
        {title}
        <div class="dim">{subtitle}</div>
      </div>
      {children}
    </div>
  )
}
