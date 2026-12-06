/**
 * Not now (RejectSheet.svelte, v2/19f, spec 7.4): the sheet as the server renders it, named by its
 * title, and what it does with the owner's words (not-now.ts): Keep my plan sends them trimmed as
 * the rejection's reason, or none; Ask for a new version waits for words, for a rejection on its
 * way, and for a coach that cannot answer.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import RejectSheet from './RejectSheet.svelte';
import { asksNewVersion, reasonOf } from './not-now.ts';

describe('Not now’s sheet', () => {
	it('is a dialog named by its title, Not now', () => {
		const { body } = render(RejectSheet, { props: { open: false, onreject: () => {} } });
		const dialog = /<dialog[^>]*>/.exec(body)?.[0] ?? '';
		expect(dialog).toContain('data-testid="decision-sheet"');
		const named = /aria-labelledby="([^"]+)"/.exec(dialog)?.[1];
		expect(body).toMatch(new RegExp(`<h2 id="${named}"[^>]*>Not now</h2>`));
	});
});

describe('Keep my plan’s reason', () => {
	it('is the owner’s words, trimmed', () => {
		expect(reasonOf('  Lunges hurt my knee \n')).toBe('Lunges hurt my knee');
	});

	it('is none when there are no words, or only spaces', () => {
		expect(reasonOf('')).toBeNull();
		expect(reasonOf('   \n ')).toBeNull();
		expect(reasonOf(null)).toBeNull();
	});
});

describe('Ask for a new version', () => {
	const ready = { revisable: true, pending: false };

	it('can be pressed once there are words and the coach can answer', () => {
		expect(asksNewVersion('Only this week', ready)).toBe(true);
	});

	it('waits for words', () => {
		expect(asksNewVersion('', ready)).toBe(false);
		expect(asksNewVersion('  ', ready)).toBe(false);
		expect(asksNewVersion(null, ready)).toBe(false);
	});

	it('waits while a rejection is on its way', () => {
		expect(asksNewVersion('Only this week', { revisable: true, pending: true })).toBe(false);
	});

	it('waits while the coach cannot answer: an answer running, or a limit on the composer', () => {
		expect(asksNewVersion('Only this week', { revisable: false, pending: false })).toBe(false);
	});
});
