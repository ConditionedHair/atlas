import { configDefaults, defineConfig } from 'vitest/config'

const domTests = [
	'tests/phone/boarding-marker.test.ts',
	'tests/phone/phone-page.test.tsx'
]

export default defineConfig({
	server: { host: true, port: 5173 },
	build: { target: 'esnext' },
	test: {
		projects: [
			{
				test: {
					name: 'node',
					environment: 'node',
					include: ['tests/**/*.test.{ts,tsx}'],
					exclude: [...configDefaults.exclude, ...domTests]
				}
			},
			{
				test: {
					name: 'happy-dom',
					environment: 'happy-dom',
					include: domTests
				}
			}
		]
	}
})
