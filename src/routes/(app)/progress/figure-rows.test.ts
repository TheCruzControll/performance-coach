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

	describe('a button row (onopen, v2/18e: a weigh-in that opens its sheet)', () => {
		const entry: FigureRow = {
			...weight,
			key: '12',
			name: 'Monday 16 November',
			value: '78.4 kg',
			change: null,
			label: 'Monday 16 November, 78.4 kg',
			testid: 'weigh-in',
			data: { day: '2026-11-16' }
		};
		const opens = (rows: FigureRow[]) =>
			bare(render(FigureRows, { props: { rows, onopen: () => {} } }).body);

		it('is a button that opens a dialog, named by its label as a link is', () => {
			const body = opens([entry]);
			const button = /<button\b[^>]*>[\s\S]*?<\/button>/.exec(body)![0];
			expect(button).toContain('type="button"');
			expect(button).toContain('aria-haspopup="dialog"');
			expect(button).toContain('data-testid="weigh-in"');
			expect(button).toContain('data-day="2026-11-16"');
			expect(button).toContain('data-value="78.4"');
			// The label is its name; the drawn name and value are for the eye only.
			expect(button).toMatch(/<span class="visually-hidden">Monday 16 November, 78.4 kg<\/span>/);
			expect(button.match(HIDDEN)).toHaveLength(2);
			expect(button).not.toMatch(/<a\b/);
		});

		it('is a button for every row with no href, and a link stays a link', () => {
			const body = opens([entry, { ...entry, key: '13' }, running]);
			expect(body.match(/<button\b/g)).toHaveLength(2);
			expect(body.match(/<a\b/g)).toHaveLength(1);
		});

		it('is a plain row when the list has no onopen', () => {
			const body = bare(render(FigureRows, { props: { rows: [entry] } }).body);
			expect(body).not.toContain('<button');
			expect(body).not.toContain('aria-haspopup');
		});

		it('says its label once, never its rest again after the name', () => {
			const body = opens([entry]);
			expect(text(body).split('Monday 16 November, 78.4 kg')).toHaveLength(2);
		});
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
	describe('options (v2/15 4.1)', () => {
		/** The list's opening tag, and its inline style. */
		const list = (props: Record<string, unknown>) => {
			const tag = /<ul\b[^>]*>/.exec(
				render(FigureRows, { props: { rows: [weight], ...props } }).body
			)![0];
			return { tag, style: /style="([^"]*)"/.exec(tag)?.[1] ?? '' };
		};

		it('sets the columns as custom properties on the list, and leaves the defaults to the stylesheet', () => {
			expect(list({}).style).toBe('');
			expect(list({ valueWidth: 'narrow' }).style).toContain('--value-w: 3.5rem');
			expect(list({ valueWidth: 'wide' }).style).toContain('--value-w: 6.875rem');
			expect(list({ changeWidth: 'date' }).style).toContain('--change-w: 5.5rem');
			expect(list({ changeWidth: 'word' }).style).toContain('--change-w: 6rem');
			const both = list({ valueWidth: 'narrow', changeWidth: 'word' }).style;
			expect(both).toContain('--value-w: 3.5rem');
			expect(both).toContain('--change-w: 6rem');
		});

		it('keeps `wide` as the alias of the 110 px value column, and the option over it', () => {
			expect(list({ wide: true }).style).toContain('--value-w: 6.875rem');
			expect(list({ wide: true }).tag).toMatch(/class="rows[^"]*\bwide\b/);
			expect(list({ wide: true, valueWidth: 'narrow' }).style).toContain('--value-w: 3.5rem');
			expect(list({ wide: true, valueWidth: 'narrow' }).tag).not.toMatch(/\bwide\b/);
		});

		it('keeps a list with a width asked for in its columns when it has no change', () => {
			const still = [{ ...weight, change: null }];
			const tag = (props: Record<string, unknown>) =>
				/<ul\b[^>]*>/.exec(render(FigureRows, { props: { rows: still, ...props } }).body)![0];
			expect(tag({})).toMatch(/\btwo\b/);
			expect(tag({ valueWidth: 'narrow' })).not.toMatch(/\btwo\b/);
		});

		it('makes a compact list’s rows 56 px', () => {
			expect(list({}).tag).not.toMatch(/\bcompact\b/);
			expect(list({ compact: true }).tag).toMatch(/class="rows[^"]*\bcompact\b/);
		});

		it('marks a strong row, and only that row', () => {
			const body = bare(
				render(FigureRows, { props: { rows: [{ ...weight, strong: true }, running] } }).body
			);
			const rows = [...body.matchAll(/<(?:div|a)\b[^>]*class="row[^"]*"[^>]*>/g)].map(
				([tag]) => tag
			);
			expect(rows).toHaveLength(2);
			expect(rows[0]).toMatch(/class="row[^"]*\bstrong\b/);
			expect(rows[1]).not.toMatch(/\bstrong\b/);
		});

		it('marks a value’s tone, quiet or note, and leaves another row’s value as it is', () => {
			const body = bare(
				render(FigureRows, {
					props: {
						rows: [
							{ ...weight, key: 'a', valueTone: 'quiet' },
							{ ...weight, key: 'b', valueTone: 'note' },
							{ ...weight, key: 'c' }
						]
					}
				}).body
			);
			const values = [...body.matchAll(/<span\b[^>]*class="value([^"]*)"/g)].map(([, c]) => c);
			expect(values[0]).toMatch(/\btone-quiet\b/);
			expect(values[1]).toMatch(/\btone-note\b/);
			expect(values[2]).not.toMatch(/tone-/);
		});
	});
});
