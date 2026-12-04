import { expect, test } from '@playwright/test';

test('home page loads with title Tessera', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveTitle(/Tessera/);
});

test('the app breaks none of its own content security policy', async ({ page }) => {
	const violations: string[] = [];
	page.on('console', (m) => {
		if (m.type() === 'error' && m.text().includes('Content Security Policy')) violations.push(m.text().slice(0, 160));
	});
	await page.goto('/');
	await expect(page.getByRole('heading', { name: 'Your gallery of web tiles' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	await page.goto('/spike');
	await expect(page.getByRole('heading', { name: 'Device spike' })).toBeVisible();
	await page.evaluate(() => document.fonts.ready);
	expect(violations).toEqual([]);
});
