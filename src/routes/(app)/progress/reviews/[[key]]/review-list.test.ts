/**
 * The reviews list as the server renders it (what a browser without JavaScript shows): one list
 * of rows named by the page's title, a written review a link row (the review to read in semibold
 * with 'Ready', the one open beside the list aria-current), and a review not written a form whose
 * one control is a row-shaped submit button named '{title}, {value}'; no Create button anywhere.
 * The write row's pending, failed, refused and offline states are the e2e spec's (they need the
 * browser's form handling).
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { ReviewRow } from './load.ts';
import ReviewList from './ReviewList.svelte';

const row = (parts: Partial<ReviewRow> & Pick<ReviewRow, 'key' | 'title'>): ReviewRow => ({
	...{ state: 'reviewed', weekStartsOn: '2026-11-09', value: null, ready: false },
	...parts
});

const html = (props: ComponentProps<typeof ReviewList>) => render(ReviewList, { props }).body;

describe('the reviews list', () => {
	const rows: ReviewRow[] = [
		row({ key: 'c-b1', title: 'Base block', value: 'Ready', ready: true }),
		row({ key: 'w-2026-11-09', title: 'Week of 9 November', value: '5 of 6' }),
		row({
			...{ key: 'w-2026-11-02', title: 'Week of 2 November', state: 'not_reviewed' },
			...{ weekStartsOn: '2026-11-02', value: 'Not reviewed' }
		}),
		row({
			...{ key: 'b-lineage', title: 'Build block', state: 'due', value: 'Not written yet' },
			...{ cycle: { programId: 'p1', blockLineage: 'lineage' } }
		})
	];

	it('is one list named by the page’s title, a row each, keyed by the review', () => {
		const body = html({ rows, selected: null });
		expect(body.match(/<ol\b/g)).toHaveLength(1);
		expect(body).toContain('aria-labelledby="reviews-title"');
		expect(body.match(/<li data-key="/g)).toHaveLength(4);
		for (const key of ['c-b1', 'w-2026-11-09', 'w-2026-11-02', 'b-lineage'])
			expect(body).toContain(`<li data-key="${key}"`);
		expect(html({ rows, selected: null, label: 'Earlier cycles' })).toContain(
			'aria-label="Earlier cycles"'
		);
	});

	it('is a list to a screen reader, and no row preloads: loading Reviews writes', () => {
		const body = html({ rows, selected: null });
		expect(body).toMatch(/<ol\b[^>]*role="list"/);
		expect(body).toMatch(/<ol\b[^>]*data-sveltekit-preload-data="off"/);
	});

	it('a written review is a link to it: the review to read in semibold, the others muted, sessions at the end', () => {
		const body = html({ rows, selected: null });
		expect(body).toMatch(/<a class="[^"]*" href="\/progress\/reviews\/c-b1"[^>]*data-strong[^>]*>/);
		expect(body).toMatch(/href="\/progress\/reviews\/w-2026-11-09"/);
		expect(body).toContain('data-testid="review-row"');
		expect(body).toContain('>Ready</span>');
		expect(body).toMatch(/data-tone="muted">5 of 6<\/span>/);
		// The strong row is the only one.
		expect(body.match(/data-strong/g)).toHaveLength(1);
	});

	it('marks the review open beside the list', () => {
		const body = html({ rows, selected: 'w-2026-11-09' });
		expect(body.match(/aria-current="page"/g)).toHaveLength(1);
		expect(body).toMatch(
			/aria-current="page"[^>]*>|href="\/progress\/reviews\/w-2026-11-09"[^>]*aria-current/
		);
	});

	it('a review not written is a form that posts its week, or its block, named by title and value', () => {
		const body = html({ rows, selected: null });
		const forms = body.match(/<form\b[\s\S]*?<\/form>/g)!;
		expect(forms).toHaveLength(2);
		const [week, block] = forms as [string, string];
		expect(week).toContain('action="?/create"');
		expect(week).toContain('data-state="not_reviewed"');
		expect(week).toContain('data-testid="review-create"');
		expect(week).toContain('<input type="hidden" name="weekStartsOn" value="2026-11-02"');
		expect(week).toContain('aria-label="Week of 2 November, Not reviewed"');
		expect(block).toContain('action="?/createCycle"');
		expect(block).toContain('data-state="due"');
		expect(block).toContain('name="programId" value="p1"');
		expect(block).toContain('name="blockLineage" value="lineage"');
		expect(block).toContain('aria-label="Build block, Not written yet"');
		// A submit button, not a link, and not disabled before the page knows it is offline.
		for (const form of forms) {
			expect(form).toMatch(/<button type="submit"/);
			expect(form).not.toContain('disabled');
		}
	});

	it('has no Create button, and no line under a row that has nothing to say', () => {
		const body = html({ rows, selected: null });
		expect(body).not.toMatch(/Create review/);
		expect(body).not.toContain('create-failed');
		expect(body).not.toContain('create-refused');
	});

	it('says the refusal a form posted without JavaScript got, under its row', () => {
		const body = html({
			rows,
			selected: null,
			refused: { weekStartsOn: '2026-11-02', ready: 'Ready Wed 4 Nov' }
		});
		expect(body).toContain('data-testid="create-refused"');
		expect(body).toContain(
			'Your review is ready after Sunday, or once every session is done or skipped · Ready Wed 4 Nov'
		);
		expect(body).toContain('aria-label="Week of 2 November, Not ready"');
	});
});
