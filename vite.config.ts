import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

/** Origin of the tile loading server, for the CSP's frame-src. */
function loadOrigin(domain: string | undefined): string {
	const value = domain || 'load.webtil.es';
	return new URL(/^https?:\/\//.test(value) ? value : `https://${value}`).origin;
}

export default defineConfig(({ mode }) => {
	const env = loadEnv(mode, process.cwd(), 'PUBLIC_');
	const frameOrigin = loadOrigin(process.env.PUBLIC_LOAD_DOMAIN ?? env.PUBLIC_LOAD_DOMAIN);

	return {
		envPrefix: ['VITE_', 'PUBLIC_'],
		plugins: [
			sveltekit({
				compilerOptions: {
					runes: ({ filename }) =>
						filename.split(/[/\\]/).includes('node_modules') ? undefined : true
				},
				adapter: adapter({ fallback: 'index.html', strict: false }),
				// Spec §13. Delivered as a <meta> tag so SvelteKit can hash its inline bootstrap.
				csp: {
					mode: 'hash',
					directives: {
						'default-src': ['self'],
						'script-src': ['self'],
						'style-src': ['self', 'unsafe-inline'],
						'frame-src': [frameOrigin as 'self'],
						'connect-src': ['self', 'https:', 'blob:'],
						'img-src': ['self', 'https:', 'blob:', 'data:'],
						'font-src': ['self'],
						'worker-src': ['self'],
						'manifest-src': ['self'],
						'base-uri': ['self'],
						'form-action': ['self'],
						'object-src': ['none']
					}
				}
			})
		],
		test: {
			environment: 'jsdom',
			include: ['src/**/*.test.ts'],
			restoreMocks: true
		}
	};
});
