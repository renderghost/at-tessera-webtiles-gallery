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
});
