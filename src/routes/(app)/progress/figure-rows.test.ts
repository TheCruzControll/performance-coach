/**
 * FigureRows as the server renders it (spec v2/14 3.2): a row that links is named by its label,
 * which says its value and change in words, so its drawn value and change are hidden from
 * assistive technology and the text it shows one is its name, the start of the label (WCAG 2.5.3,
 * axe's label-content-name-mismatch). A row that links nowhere has no name to take, so it reads
 * its label in order: its name, the rest of the label visually hidden, its drawn value and change
 * hidden ("down 0.6 kg", not "−0.6"). One whose label is only its name hides nothing.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import FigureRows from './FigureRows.svelte';
import type { FigureRow } from './screen.ts';

const running: FigureRow = {
	key: 'running',
	name: 'Running',
	value: '24 km',
	change: '+6',
	label: 'Running, 24 km a week, up 6 km',
	href: '/progress?view=running',
	dataValue: 24000
};
const weight: FigureRow = {
	key: 'body-weight',
	name: 'Body weight',
	value: '78.4 kg',
	change: '−0.6',
	label: 'Body weight, 78.4 kg, down 0.6 kg in these weeks',
	href: null,
	dataValue: 78.4
};

/** `html` without Svelte's hydration comments. */
const bare = (html: string) => html.replace(/<!--[\s\S]*?-->/g, '');

/** An element hidden from assistive technology, with text only inside it (comments gone). */
const HIDDEN = /<span\b[^>]*\baria-hidden="true"[^>]*>[^<]*<\/span>/g;

/** The text of `html`: its tags and comments gone, its spaces collapsed. */
const text = (html: string) =>
	bare(html)
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

describe('FigureRows', () => {
	const { body } = render(FigureRows, { props: { rows: [running, weight] } });

	it('names a link by its label as text, with the drawn columns for the eye only', () => {
		const link = /<a\b[^>]*>[\s\S]*?<\/a>/.exec(body)![0];
		// No aria-label: axe's label-content-name-mismatch asks a name set that way to repeat the
		// drawn words in order ("Running 24 km +6"), which the sentence does not.
		expect(link).not.toContain('aria-label');
		expect(link).toContain(`<span class="visually-hidden">${running.label}</span>`);
		// What assistive technology is given is the label alone, and it starts with the drawn name.
		expect(text(bare(link).replace(HIDDEN, ''))).toBe(running.label);
		expect(running.label.startsWith(running.name)).toBe(true);
		// What is drawn is the three columns: the hidden label takes no room.
		expect(text(link.replace(/<span class="visually-hidden">[^<]*<\/span>/, ''))).toBe(
			'Running 24 km +6'
		);
	});

	it('reads a row that links nowhere as its label, its drawn value and change for the eye only', () => {
		const row = /<div\b[^>]*data-testid="row-body-weight"[^>]*>[\s\S]*?<\/div>/.exec(body)![0];
		// A div takes no aria-label: the rest of the label follows the name as text, visually hidden.
		expect(row).not.toContain('aria-label');
		expect(row).toContain(
			'<span class="visually-hidden">, 78.4 kg, down 0.6 kg in these weeks</span>'
		);
		// What assistive technology is given is the label, in order, and not "−0.6".
		expect(text(bare(row).replace(HIDDEN, '')).replace(' ,', ',')).toBe(weight.label);
		// What is drawn is still the three columns.
		expect(text(row.replace(/<span class="visually-hidden">[^<]*<\/span>/, ''))).toBe(
			'Body weight 78.4 kg −0.6'
		);
	});

	it('hides nothing in a row whose label is only its name, and keeps its notes for everyone', () => {
		const plain: FigureRow = {
			...weight,
			key: 'effort',
			name: '10K · Best effort',
			label: '10K · Best effort',
			notes: [{ text: '4 Oct · Riverside', testid: 'verdict' }]
		};
		const row = render(FigureRows, { props: { rows: [plain] } }).body;
		expect(row).not.toContain('aria-hidden="true"');
		expect(row).not.toContain('visually-hidden');
		expect(text(row)).toBe('10K · Best effort 4 Oct · Riverside 78.4 kg −0.6');
		// A labelled row's notes are read too: only its value and change are hidden.
		const noted = render(FigureRows, { props: { rows: [{ ...weight, notes: plain.notes }] } }).body;
		expect(text(bare(noted).replace(HIDDEN, ''))).toContain('4 Oct · Riverside');
	});

	it('draws a list with no change as two columns, but keeps a wide list’s value column (3.2)', () => {
		const still = [{ ...weight, change: null }];
		const list = (wide: boolean) =>
			/<ul\b[^>]*>/.exec(render(FigureRows, { props: { rows: still, wide } }).body)![0];
		expect(list(false)).toMatch(/class="rows[^"]*\btwo\b/);
		// Paces with no change line up in their 110 px column, as with one.
		expect(list(true)).toMatch(/class="rows[^"]*\bwide\b/);
		expect(list(true)).not.toMatch(/\btwo\b/);
		// A list with a change keeps three columns.
		const three = /<ul\b[^>]*>/.exec(render(FigureRows, { props: { rows: [weight] } }).body)![0];
		expect(three).not.toMatch(/\btwo\b/);
	});
});
