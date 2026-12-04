import { expect, test } from '@playwright/test';

test('home page loads with title Tessera', async ({ page }) => {
	await page.goto('/');
	await expect(page).toHaveTitle(/Tessera/);
});
