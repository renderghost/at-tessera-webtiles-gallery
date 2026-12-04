import { test as base } from '@playwright/test';
import { MockAtNetwork } from './network';

export const test = base.extend<{ net: MockAtNetwork }>({
	net: async ({ page }, use) => {
		const net = await new MockAtNetwork(page).install();
		await use(net);
	}
});

export { expect } from '@playwright/test';
