import { beforeEach, describe, expect, it } from 'vitest';
import { RETURN_KEY, rememberReturn, safeReturnPath, takeReturn } from './return-to';

describe('safeReturnPath', () => {
	it('keeps same-origin paths', () => {
		expect(safeReturnPath('/spike')).toBe('/spike');
		expect(safeReturnPath('/@alice.test/3abc?x=1')).toBe('/@alice.test/3abc?x=1');
	});
	it('refuses anything that could leave the site', () => {
		for (const bad of ['//evil.example', '/\\evil.example', 'https://evil.example', 'javascript:alert(1)', '', 'spike', null, 42]) {
			expect(safeReturnPath(bad)).toBe('/');
		}
	});
});

describe('rememberReturn / takeReturn', () => {
	beforeEach(() => sessionStorage.clear());
	it('round-trips once, then falls back to /', () => {
		rememberReturn('/spike');
		expect(sessionStorage.getItem(RETURN_KEY)).toBe('/spike');
		expect(takeReturn()).toBe('/spike');
		expect(takeReturn()).toBe('/');
	});
	it('never hands back an unsafe value someone stored', () => {
		sessionStorage.setItem(RETURN_KEY, '//evil.example');
		expect(takeReturn()).toBe('/');
	});
});
