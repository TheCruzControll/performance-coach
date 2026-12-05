/**
 * ListRow's lead column as the server renders it: off unless asked for, so every row that does not
 * pass `lead` is drawn as before; a word in its own column before the title when given; and an
 * empty lead keeps the column, so a row without a word lines up with those that have one.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import ListRow from './ListRow.svelte';

/** The row's markup without the hydration comments, its classes without Svelte's scoping hash. */
const html = (props: { title: string; lead?: string; value?: string }) =>
	render(ListRow, { props: { ...props, onclick: () => {} } })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/ svelte-[a-z0-9]+/g, '');

describe('ListRow lead', () => {
	it('has no lead column unless asked for one', () => {
		const row = html({ title: 'Units', value: 'kg, km' });
		expect(row).not.toContain('class="lead"');
		expect(row).toMatch(/^<button[^>]*class="row interactive"[^>]*><span class="text">/);
	});

	it('puts the word in its own column before the title', () => {
		expect(html({ title: 'Squat 120 kg', lead: 'First' })).toMatch(
			/<span class="lead">First<\/span>\s*<span class="text"><span class="title">Squat 120 kg</
		);
	});

	it('keeps an empty column for an empty lead', () => {
		expect(html({ title: 'Add another goal', lead: '' })).toMatch(
			/<span class="lead"><\/span>\s*<span class="text"><span class="title">Add another goal</
		);
	});
});
