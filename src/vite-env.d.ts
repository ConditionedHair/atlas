/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Mapbox public token (pk.…), from .env.local. Optional: without it limits show "--". */
  readonly VITE_MAPBOX_TOKEN?: string
}
interface ImportMeta {
  readonly env: ImportMetaEnv
}
