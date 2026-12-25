/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Mapbox public token (pk.…), from .env.local. Optional: without it limits show "--". */
  readonly VITE_MAPBOX_TOKEN?: string
  /** Address of the relay in relay/, and its access code. Optional: without them Transit says it isn't set up. */
  readonly VITE_TRANSIT_URL?: string
  readonly VITE_TRANSIT_CODE?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
