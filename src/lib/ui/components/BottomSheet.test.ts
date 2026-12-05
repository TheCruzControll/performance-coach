/**
 * BottomSheet as the server renders it: the title names the dialog whether it is drawn or not.
 * `hideTitle` (the set's numbers, v2/10c) keeps it for assistive tech only; every other sheet
 * still draws it.
 */
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import BottomSheet from './BottomSheet.svelte';

const children = createRawSnippet(() => ({ render: () => '<p>Body</p>' }));

/** The dialog's labelledby, and the heading's id and classes. */
function titleOf(hideTitle?: boolean) {
	const { body } = render(BottomSheet, {
		props: { open: false, title: 'Set 2 of 4', hideTitle, children }
	});
	const dialog = /<dialog[^>]*aria-labelledby="([^"]+)"/.exec(body)?.[1];
	const heading = /<h2 id="([^"]+)" class="([^"]*)"[^>]*>Set 2 of 4<\/h2>/.exec(body);
	return { dialog, id: heading?.[1], classes: heading?.[2]?.split(/\s+/) ?? [] };
}

describe('BottomSheet', () => {
	it('draws its title, which names the dialog', () => {
		const { dialog, id, classes } = titleOf();
		expect(id).toBeDefined();
		expect(dialog).toBe(id);
		expect(classes).toContain('title');
		expect(classes).not.toContain('visually-hidden');
	});

	it('with hideTitle keeps the title for assistive tech only, still the dialog’s name', () => {
		const { dialog, id, classes } = titleOf(true);
		expect(id).toBeDefined();
		expect(dialog).toBe(id);
		expect(classes).toContain('visually-hidden');
	});
});
