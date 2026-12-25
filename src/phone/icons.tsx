import type { Arrow } from '../glasses/turn'

// Drawn in the weight and shape of Apple's SF Symbols, which web apps may not use.
const OUTLINES = {
  search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.3 15.3 20.5 20.5',
  close: 'M6 6l12 12M18 6 6 18',
  edit: 'M4.5 19.5l1-4.2L16 4.8a1.6 1.6 0 0 1 2.3 0l.9.9a1.6 1.6 0 0 1 0 2.3L8.7 18.5z',
  up: 'M5 15.5l7-7 7 7',
  down: 'M5 8.5l7 7 7-7',
  settings: 'M10.2 5.2L10.5 2.7L13.5 2.7L13.8 5.2L15.5 5.9L17.5 4.4L19.6 6.5L18.1 8.5L18.8 10.2L21.3 10.5L21.3 13.5L18.8 13.8L18.1 15.5L19.6 17.5L17.5 19.6L15.5 18.1L13.8 18.8L13.5 21.3L10.5 21.3L10.2 18.8L8.5 18.1L6.5 19.6L4.4 17.5L5.9 15.5L5.2 13.8L2.7 13.5L2.7 10.5L5.2 10.2L5.9 8.5L4.4 6.5L6.5 4.4L8.5 5.9zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  walk: 'M13.5 5.1a.9.9 0 1 0 0-1.8.9.9 0 0 0 0 1.8zM12 8.8l-1.5 5.4 3.3 2.6 1 4.4M10.5 14.2l-.8 3.6-2.9 3.4M12 8.8l-3.8 1.8-1 3.2M12 8.8l2.2 3 3.2 1.1',
} as const

const FILLED = {
  home: 'M10.9 3.4 2.7 10.7c-.8.7-.3 2 .7 2H5V19a2 2 0 0 0 2 2h3v-5.5h4V21h3a2 2 0 0 0 2-2v-6.3h1.6c1 0 1.5-1.3.7-2l-8.2-7.3a1.7 1.7 0 0 0-2.2 0z',
  office: 'M8.5 7V5.8A1.8 1.8 0 0 1 10.3 4h3.4a1.8 1.8 0 0 1 1.8 1.8V7H19a2.5 2.5 0 0 1 2.5 2.5V12h-19V9.5A2.5 2.5 0 0 1 5 7zM10.2 7h3.6V5.7h-3.6zM2.5 13.5h19v4A2.5 2.5 0 0 1 19 20H5a2.5 2.5 0 0 1-2.5-2.5z',
  pin: 'M12 2a5.2 5.2 0 0 1 1 10.3V19l-1 3-1-3v-6.7A5.2 5.2 0 0 1 12 2z',
  star: 'M12 2.5l2.8 6 6.6.8-4.9 4.5 1.3 6.5-5.8-3.2-5.8 3.2 1.3-6.5L2.6 9.3l6.6-.8z',
  // Each vehicle has its own outline, so that it can be told without its colour.
  train: 'M8 2.5h8A3.5 3.5 0 0 1 19.5 6v8.5A3.5 3.5 0 0 1 16 18H8a3.5 3.5 0 0 1-3.5-3.5V6A3.5 3.5 0 0 1 8 2.5zM7 6.5v4h4v-4zM13 6.5v4h4v-4zM7 14.2a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 0 0-2.5 0zM14.5 14.2a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 0 0-2.5 0zM8 19h2.2l-1.7 3H6.3zM16 19h-2.2l1.7 3h2.2z',
  metro: 'M12 1.5A9.5 9.5 0 0 0 2.5 11v11h2.3V11a7.2 7.2 0 0 1 14.4 0v11h2.3V11A9.5 9.5 0 0 0 12 1.5zM12 6.5a5 5 0 0 0-5 5V16a2.5 2.5 0 0 0 2.5 2.5h5A2.5 2.5 0 0 0 17 16v-4.5a5 5 0 0 0-5-5zM9 13h6v-1.5a3 3 0 0 0-6 0zM8.8 19.5h1.9l-.8 2.5H8zM15.2 19.5h-1.9l.8 2.5H16z',
  'light-rail': 'M7.5 1.2h9V3h-9zM11 3h2v2.5h-2zM9.5 5.5h5A3.5 3.5 0 0 1 18 9v7a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V9a3.5 3.5 0 0 1 3.5-3.5zM8.2 8.5v5h7.6v-5zM10.9 16.2a1.1 1.1 0 1 0 2.2 0 1.1 1.1 0 0 0-2.2 0zM4.5 20.5h15v2h-15z',
  bus: 'M7 3h10a3 3 0 0 1 3 3v11.5H4V6a3 3 0 0 1 3-3zM6.2 6.5v6h11.6v-6zM6.3 15a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0zM15.3 15a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0zM5.5 18.5h3.2V21H5.5zM15.3 18.5h3.2V21h-3.2zM1.2 8H3v4H1.2zM21 8h1.8v4H21z',
  coach: 'M4 5h14.5a2.5 2.5 0 0 1 2.4 1.8L22.5 12v5h-21V7.5A2.5 2.5 0 0 1 4 5zM4 7.5v4h4v-4zM9.5 7.5v4h4v-4zM15 7.5v4h4.9l-1.2-4zM4.6 19.7a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 0 0-3.8 0zM15.6 19.7a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 0 0-3.8 0z',
  ferry: 'M10.3 2h3.4v3.5h-3.4zM6.5 5.5h11V11h-11zM8.3 7.3v2h2.4v-2zM13.3 7.3v2h2.4v-2zM2.5 11h19l-2.6 6.5H5.1zM2 19q2.5 2 5 0t5 0 5 0 5 0v2.2q-2.5-2-5 0t-5 0-5 0-5 0z',
  locate: 'M20.3 3.7c.4.3.5.8.3 1.3l-6.9 15.4c-.5 1.1-2.1.9-2.3-.3L10.2 13.8 3.9 12.6c-1.2-.2-1.4-1.8-.3-2.3L19 3.4c.5-.2 1-.1 1.3.3z',
} as const

export type IconName = keyof typeof OUTLINES | keyof typeof FILLED

export function Icon({ name }: { name: IconName }) {
  return name in FILLED
    ? <svg class="icon filled" viewBox="0 0 24 24" aria-hidden="true"><path d={FILLED[name as keyof typeof FILLED]} /></svg>
    : <svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d={OUTLINES[name as keyof typeof OUTLINES]} /></svg>
}

export function TurnArrow({ arrow }: { arrow: Arrow }) {
  switch (arrow.kind) {
    case 'none': return null
    case 'arrive': return <svg class="turn-arrow filled" viewBox="0 0 24 24" aria-hidden="true"><path d={FILLED.pin} /></svg>
    case 'uturn': return (
      <svg class="turn-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M17 21V9a5 5 0 0 0-10 0v8M3 13l4 4 4-4" /></svg>
    )
    case 'roundabout': return (
      <svg class="turn-arrow" viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <text x="12" y="16" text-anchor="middle">{arrow.exit}</text>
      </svg>
    )
    case 'turn': return (
      <svg class="turn-arrow" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 21v-9" />
        <path d="M12 12V3M8 7l4-4 4 4" transform={`rotate(${arrow.angle} 12 12)`} />
      </svg>
    )
  }
}
