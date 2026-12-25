// Drawings of the vehicles, for the phone and the glasses.

import type { RideMode } from './journey'

/** the square they are drawn in */
export const VEHICLE_SIZE = 24

/** SVG paths, filled by the even-odd rule. Each has its own outline, so that it can be told without its colour. */
export const VEHICLE_PATHS: Record<RideMode, string> = {
  train: 'M8 2.5h8A3.5 3.5 0 0 1 19.5 6v8.5A3.5 3.5 0 0 1 16 18H8a3.5 3.5 0 0 1-3.5-3.5V6A3.5 3.5 0 0 1 8 2.5zM7 6.5v4h4v-4zM13 6.5v4h4v-4zM7 14.2a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 0 0-2.5 0zM14.5 14.2a1.25 1.25 0 1 0 2.5 0 1.25 1.25 0 0 0-2.5 0zM8 19h2.2l-1.7 3H6.3zM16 19h-2.2l1.7 3h2.2z',
  metro: 'M12 1.5A9.5 9.5 0 0 0 2.5 11v11h2.3V11a7.2 7.2 0 0 1 14.4 0v11h2.3V11A9.5 9.5 0 0 0 12 1.5zM12 6.5a5 5 0 0 0-5 5V16a2.5 2.5 0 0 0 2.5 2.5h5A2.5 2.5 0 0 0 17 16v-4.5a5 5 0 0 0-5-5zM9 13h6v-1.5a3 3 0 0 0-6 0zM8.8 19.5h1.9l-.8 2.5H8zM15.2 19.5h-1.9l.8 2.5H16z',
  'light-rail': 'M7.5 1.2h9V3h-9zM11 3h2v2.5h-2zM9.5 5.5h5A3.5 3.5 0 0 1 18 9v7a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V9a3.5 3.5 0 0 1 3.5-3.5zM8.2 8.5v5h7.6v-5zM10.9 16.2a1.1 1.1 0 1 0 2.2 0 1.1 1.1 0 0 0-2.2 0zM4.5 20.5h15v2h-15z',
  bus: 'M7 3h10a3 3 0 0 1 3 3v11.5H4V6a3 3 0 0 1 3-3zM6.2 6.5v6h11.6v-6zM6.3 15a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0zM15.3 15a1.2 1.2 0 1 0 2.4 0 1.2 1.2 0 0 0-2.4 0zM5.5 18.5h3.2V21H5.5zM15.3 18.5h3.2V21h-3.2zM1.2 8H3v4H1.2zM21 8h1.8v4H21z',
  coach: 'M4 5h14.5a2.5 2.5 0 0 1 2.4 1.8L22.5 12v5h-21V7.5A2.5 2.5 0 0 1 4 5zM4 7.5v4h4v-4zM9.5 7.5v4h4v-4zM15 7.5v4h4.9l-1.2-4zM4.6 19.7a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 0 0-3.8 0zM15.6 19.7a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 0 0-3.8 0z',
  ferry: 'M10.3 2h3.4v3.5h-3.4zM6.5 5.5h11V11h-11zM8.3 7.3v2h2.4v-2zM13.3 7.3v2h2.4v-2zM2.5 11h19l-2.6 6.5H5.1zM2 19q2.5 2 5 0t5 0 5 0 5 0v2.2q-2.5-2-5 0t-5 0-5 0-5 0z',
}
