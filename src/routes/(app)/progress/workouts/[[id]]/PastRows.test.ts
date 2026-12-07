/**
 * PastRows as the server renders it (spec v2/16 3.1): a row with an href is a link, one with the
 * list's `onselect` a button that opens a sheet, any other a div; the day, name and values in
 * their classes; the figure and the words read out only, after a visually hidden comma, so a link's
 * name starts with its drawn words; the current page, the busy row and the data attributes.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { PastRow } from './history.server.ts';
import PastRows from './PastRows.svelte';

/** `html` without Svelte's hydration comments and its scoping classes. */
const bare = (html: string) =>
	html.replace(/<!--[\s\S]*?-->/g, '').replace(/ svelte-[a-z0-9]+/g, '');

/** The text of `html`: its tags gone, its spaces collapsed. */
const text = (html: string) =>
	bare(html)
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const link: PastRow = {
	key: 'a',
	lead: 'Wed',
	name: 'Full body',
	cols: ['58 min'],
	figure: '3 sets',
	href: '/progress/workouts/a',
	testid: 'workout-row',
	data: { 'sveltekit-reset': 'false' }
};
const waiting: PastRow = {
	key: 'b',
	lead: 'Today',
	name: 'Long run',
	cols: [],
	testid: 'workout-waiting'
};
const exercise: PastRow = {
	key: 'c',
	name: 'Back squat',
	cols: ['4 × 5', '102.5 kg'],
	hidden: ', last times',
	testid: 'exercise-history-open'
};

const rows = (props: Parameters<typeof render<typeof PastRows>>[1]) =>
	bare(render(PastRows, props).body);

describe('PastRows', () => {
	it('is a list that keeps its semantics where the markers are gone (Safari, VoiceOver)', () => {
		const html = rows({ props: { rows: [link, waiting] } });
		expect(html).toMatch(/<ul\b[^>]*role="list"/);
		expect(html.match(/<li\b/g)).toHaveLength(2);
	});

	it('is a link with an href, with the day, the title and the length in their places', () => {
		const html = rows({ props: { rows: [link] } });
		const anchor = /<a\b[^>]*>[\s\S]*?<\/a>/.exec(html)![0];
		expect(anchor).toContain('href="/progress/workouts/a"');
		expect(anchor).toContain('data-testid="workout-row"');
		expect(anchor).toContain('data-sveltekit-reset="false"');
		expect(anchor).toContain('<span class="lead">Wed</span>');
		expect(anchor).toContain('<span class="title">Full body</span>');
		expect(anchor).toContain('<span class="value">58 min</span>');
		expect(anchor).not.toContain('aria-label');
	});

	it('reads the figure out only, after a hidden comma, so the name starts with the drawn words', () => {
		const anchor = /<a\b[^>]*>[\s\S]*?<\/a>/.exec(rows({ props: { rows: [link] } }))![0];
		expect(anchor).toContain(
			'<span class="visually-hidden">, <span class="figure">3 sets</span></span>'
		);
		expect(text(anchor)).toBe('Wed Full body 58 min , 3 sets');
	});

	it('is a div without an href or a handler, with no value column when it has none', () => {
		const html = rows({ props: { rows: [waiting] } });
		expect(html).toMatch(/<div\b[^>]*class="row"[^>]*data-testid="workout-waiting"/);
		expect(html).not.toContain('<a ');
		expect(html).not.toContain('<button');
		expect(html).not.toContain('class="value');
		expect(html).not.toContain('visually-hidden');
	});

	it('is a button that opens a dialog when the list handles a pick, with its hidden tail', () => {
		const html = rows({ props: { rows: [exercise], columns: 'exercise', onselect: () => {} } });
		const button = /<button\b[^>]*>[\s\S]*?<\/button>/.exec(html)![0];
		expect(button).toContain('type="button"');
		expect(button).toContain('aria-haspopup="dialog"');
		expect(button).toContain('<span class="value">4 × 5</span>');
		expect(button).toContain('<span class="value-2">102.5 kg</span>');
		expect(button).toContain('<span class="visually-hidden">, last times</span>');
		expect(text(button)).toBe('Back squat 4 × 5 102.5 kg , last times');
	});

	it('separates two values in the text a reader gets, so they do not run together', () => {
		// Tags removed, nothing put in their place: what textContent and the accessible name join.
		const joined = (html: string) =>
			bare(html)
				.replace(/<[^>]+>/g, '')
				.replace(/\s+/g, ' ')
				.trim();
		const button = rows({
			props: { rows: [exercise], columns: 'exercise', onselect: () => {} }
		});
		expect(joined(button)).toBe('Back squat 4 × 5 102.5 kg , last times');
		const segment: PastRow = { key: 's', name: 'Warm-up', cols: ['1 km', '6:00 per km'] };
		expect(joined(rows({ props: { rows: [segment], columns: 'segment' } }))).toBe(
			'Warm-up 1 km 6:00 per km'
		);
	});

	it('puts one space, not two, between the name and its first value (the raw text, uncollapsed)', () => {
		// `joined` above collapses runs of spaces, which hid a second one before the first value.
		const raw = (row: PastRow, columns: 'exercise' | 'segment') =>
			bare(render(PastRows, { props: { rows: [row], columns } }).body).replace(/<[^>]+>/g, '');
		const squat = raw(exercise, 'exercise');
		expect(squat).toContain('Back squat 4 × 5 102.5 kg');
		expect(squat).not.toMatch(/Back squat {2,}/);
		expect(squat).not.toMatch(/4 × 5 {2,}/);
		const segment: PastRow = { key: 's', name: 'Warm-up', cols: ['1 km', '6:00 per km'] };
		expect(raw(segment, 'segment')).toContain('Warm-up 1 km 6:00 per km');
		expect(raw(segment, 'segment')).not.toMatch(/Warm-up {2,}/);
	});

	it('keeps a link a link when the list handles a pick', () => {
		const html = rows({ props: { rows: [link], onselect: () => {} } });
		expect(html).toContain('<a ');
		expect(html).not.toContain('<button');
	});

	it('marks the page shown and the row that is loading', () => {
		const html = rows({
			props: {
				rows: [
					{ ...link, current: true },
					{ ...link, key: 'a-loading', busy: true }
				]
			}
		});
		const [open, busy] = html.match(/<a\b[^>]*>/g)!;
		expect(open).toContain('aria-current="page"');
		expect(open).not.toContain('aria-busy');
		expect(busy).toContain('aria-busy="true"');
		expect(busy).not.toContain('aria-current');
	});

	it('takes its columns from its prop and its test id from the list', () => {
		const html = rows({
			props: { rows: [link], columns: 'segment', 'data-testid': 'workout-segments' }
		});
		expect(html).toContain('class="rows segment"');
		expect(html).toContain('data-testid="workout-segments"');
		expect(rows({ props: { rows: [link] } })).toContain('class="rows auto"');
	});
});

describe('PastRows: an exercise’s note (v2/11k)', () => {
	it('draws the note as one paragraph under its row, inside the row’s hairline', () => {
		const html = rows({
			props: {
				rows: [{ ...exercise, note: 'Left knee felt stiff. Fine by set two.' }, link],
				columns: 'exercise',
				onselect: () => {}
			}
		});
		const first = /<li\b[\s\S]*?<\/li>/.exec(html)![0];
		expect(first).toMatch(
			/<\/button>\s*<p class="note" data-testid="exercise-note-line">Left knee felt stiff\. Fine by set two\.<\/p>\s*<\/li>/
		);
		expect(html.match(/exercise-note-line/g)).toHaveLength(1);
	});

	it('draws nothing for a row without a note, or an empty one', () => {
		expect(
			rows({ props: { rows: [exercise, { ...exercise, key: 'd', note: '' }] } })
		).not.toContain('exercise-note-line');
	});
});
