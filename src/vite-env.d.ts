interface ImportMetaEnv {
	readonly VITE_MAPBOX_TOKEN?: string
	readonly VITE_TRANSIT_URL?: string
	readonly VITE_TRANSIT_CODE?: string
}
interface ImportMeta {
	readonly env: ImportMetaEnv
}
