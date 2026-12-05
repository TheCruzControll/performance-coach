/**
 * FigureRows as the server renders it (spec v2/14 3.2): a row that links is named by its label,
 * which says its value and change in words, so its drawn value and change are hidden from
 * assistive technology and the text it shows one is its name, the start of the label (WCAG 2.5.3,
 * axe's label-content-name-mismatch). A row that links nowhere has no label and hides nothing.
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

	it('hides nothing in a row that links nowhere', () => {
		const row = /<div\b[^>]*data-testid="row-body-weight"[^>]*>[\s\S]*?<\/div>/.exec(body)![0];
		expect(row).not.toContain('aria-label');
		expect(row).not.toContain('aria-hidden="true"');
		expect(text(row)).toBe('Body weight 78.4 kg −0.6');
	});
});
