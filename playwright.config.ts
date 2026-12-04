import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
	testDir: 'tests/e2e',
	fullyParallel: true,
	retries: 0,
	reporter: [['list']],
	use: {
		baseURL: `http://127.0.0.1:${PORT}`,
		trace: 'off',
		// The app's service worker would answer requests the mock network should see; the offline suite allows it.
		serviceWorkers: 'block'
	},
	projects: [
		{ name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } },
		{ name: 'iphone', use: { ...devices['iPhone 15'], browserName: 'chromium' } }
	],
	webServer: [
		{
			command: `npm run build && npm run preview -- --port ${PORT} --strictPort`,
			url: `http://127.0.0.1:${PORT}`,
			reuseExistingServer: !process.env.CI,
			timeout: 180_000,
			env: {
				PUBLIC_E2E: '1',
				PUBLIC_LOAD_DOMAIN: 'http://load.localhost:1503',
				PUBLIC_SITE_URL: `http://127.0.0.1:${PORT}`
			}
		},
		{
			command: 'node tests/e2e/support/tile-server.mjs',
			port: 1503,
			reuseExistingServer: !process.env.CI,
			timeout: 30_000
		}
	]
});
