import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Vercel can't detect SvelteKit 3 (its config lives in vite.config.ts), falls back to "Other" and
 * looks for public/. The build settings travel with the code so dashboard detection doesn't matter.
 */
describe('vercel.json', () => {
	const vercel = JSON.parse(readFileSync(resolve(process.cwd(), 'vercel.json'), 'utf8'));

	it('builds with the npm script and serves adapter-static’s output folder', () => {
		expect(vercel.framework).toBeNull();
		expect(vercel.buildCommand).toBe('npm run build');
		expect(vercel.outputDirectory).toBe('build');
	});

	/**
	 * Every route (/oauth/callback, /directory, /@handle) is the one fallback page. Vercel only
	 * rewrites to a path its file system serves, and cleanUrls serves index.html as "index", not
	 * "index.html": with both, every route but / was a 404.
	 */
	it('sends every route to the fallback page under a path Vercel actually serves', () => {
		const served = (file: string) => '/' + (vercel.cleanUrls ? file.replace(/\.html$/, '') : file);
		const fallback = vercel.rewrites.find((r: { source: string }) => r.source === '/(.*)');
		expect(fallback).toBeDefined();
		expect(fallback.destination).toBe(served('index.html'));
	});
});
