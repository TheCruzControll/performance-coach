/**
 * Where a decision on a proposal may move focus (focus-nowhere.ts): only while focus is on no
 * element, the page's body, or in a sheet closing over the page; never from where the owner put
 * it, the desk's panel the card sits in included.
 */
import { describe, expect, it } from 'vitest';
import { focusNowhere, type FocusScope } from './focus-nowhere.ts';

const body = { closest: () => null };
const sheet = { id: 'Not now' } as unknown as Element;
const panel = { id: 'the panel' } as unknown as Element;
/** A document whose focus is on an element inside `dialog` (null: in the page itself). */
const focusedIn = (dialog: Element | null): FocusScope => ({
	activeElement: { closest: () => dialog },
	body
});

describe('focus is nowhere the owner has put it', () => {
	it('on no element, or on the page’s body', () => {
		expect(focusNowhere(null, { activeElement: null, body })).toBe(true);
		expect(focusNowhere(null, { activeElement: body, body })).toBe(true);
	});

	it('inside a sheet closing over the page', () => {
		expect(focusNowhere(null, focusedIn(sheet))).toBe(true);
	});

	it('inside a sheet over the panel the card sits in', () => {
		expect(focusNowhere(panel, focusedIn(sheet))).toBe(true);
	});
});

describe('focus is somewhere the owner has put it', () => {
	it('on an element in the page', () => {
		expect(focusNowhere(null, focusedIn(null))).toBe(false);
		expect(focusNowhere(panel, focusedIn(null))).toBe(false);
	});

	it('inside the panel the card sits in', () => {
		expect(focusNowhere(panel, focusedIn(panel))).toBe(false);
	});
});
