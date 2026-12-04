/**
 * Visual regression (§11): the main surfaces, light and dark, desktop and phone. Running tiles are
 * their authors' pixels, so their frames are hidden. Regenerate with `npx playwright test visual --update-snapshots`.
 */
import type { Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { expect, test } from './support/fixtures';
import { ALICE, BOB, type MockAtNetwork } from './support/network';
import { useTestSession } from './support/test-session';
import { COUNTER, PLAIN, WIDE, publishTile, seedGallery, serveDirectory } from './support/tiles';

const shot = {
	maxDiffPixelRatio: 0.01,
	animations: 'disabled',
	caret: 'hide',
	stylePath: fileURLToPath(new URL('./support/screenshot.css', import.meta.url))
} as const;

async function seed(net: MockAtNetwork) {
	const counter = await publishTile(net, BOB, COUNTER);
	const plain = await publishTile(net, BOB, PLAIN);
	const wide = await publishTile(net, BOB, WIDE);
	seedGallery(net, ALICE, [
		{ rkey: '3home00000001', name: 'Home', tiles: [counter, plain, wide] },
		{ rkey: '3games0000001', name: 'Games', tiles: [] },
		{ rkey: '3work00000001', name: 'Work', tiles: [] }
	]);
	serveDirectory(net, [
		{ actor: BOB, tile: COUNTER, categories: ['games'], likeCount: 12, createdAt: '2026-11-03T00:00:00.000Z' },
		{ actor: BOB, tile: PLAIN, categories: ['tools'], likeCount: 4, createdAt: '2026-11-02T00:00:00.000Z' },
		{ actor: BOB, tile: WIDE, categories: ['news'], likeCount: 1, createdAt: '2026-11-01T00:00:00.000Z' }
	]);
}

async function gallery(page: Page, net: MockAtNetwork) {
	await seed(net);
	await useTestSession(page, ALICE);
	await page.goto('/');
	await expect(page.locator('[data-testid="slot"][data-slot="0"]')).toHaveAttribute('data-state', 'live', { timeout: 20_000 });
}

for (const scheme of ['light', 'dark'] as const) {
	test.describe(`${scheme}`, () => {
		test.use({ colorScheme: scheme });

		test('landing', async ({ page }) => {
			await page.goto('/');
			await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			await expect(page).toHaveScreenshot(`landing-${scheme}.png`, shot);
		});

		test('gallery', async ({ page, net }) => {
			await gallery(page, net);
			await page.evaluate(() => document.fonts.ready);
			await expect(page).toHaveScreenshot(`gallery-${scheme}.png`, shot);
		});

		test('directory', async ({ page, net }) => {
			await seed(net);
			await useTestSession(page, ALICE);
			await page.goto('/directory');
			const sheet = page.getByRole('dialog', { name: 'Add tiles' });
			await expect(sheet.getByRole('article')).toHaveCount(3);
			await page.evaluate(() => document.fonts.ready);
			await expect(page).toHaveScreenshot(`directory-${scheme}.png`, shot);
		});

		test('organise', async ({ page, net }) => {
			await gallery(page, net);
			await page.getByRole('button', { name: 'Organise' }).click();
			const sheet = page.getByRole('dialog', { name: 'Organise' });
			await sheet.getByRole('button', { name: 'Tiles on Home' }).click();
			await expect(sheet.getByRole('button', { name: 'Remove Plain' })).toBeVisible();
			await page.evaluate(() => document.fonts.ready);
			await expect(page).toHaveScreenshot(`organise-${scheme}.png`, shot);
		});
	});
}
