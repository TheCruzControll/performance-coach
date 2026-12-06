/**
 * PeriodLine, Progress's top line, as the server renders it (spec v2/14 3.1, 5): the period as one
 * line, a button named by its words and ", change" that opens the period sheet; offline those
 * words say what is still shown and open nothing; on a view the way back to the home comes first;
 * without JavaScript the five periods are links under it, keeping the view; a sheet whose code
 * failed to load says so under the line, with Try again.
 */
import { createRawSnippet } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Period } from '#lib/domain/analytics/period-names.ts';
import PeriodLine from './PeriodLine.svelte';
import type { ProgressView } from './params.ts';

/** The line of `view` over `period`, its sheet loaded or `failed`. */
function head(
	view: ProgressView,
	period: Period,
	{
		offline = false,
		failed = false,
		...more
	}: Record<string, unknown> & { offline?: boolean; failed?: boolean } = {}
) {
	const sheet = { failed, show: () => {}, prefetch: () => {} };
	const html = render(PeriodLine, { props: { view, period, offline, sheet, ...more } }).body;
	// Without Svelte's hydration comments.
	return html.replace(/<!--[\s\S]*?-->/g, '');
}

/** The text of `html`: its tags gone, its spaces collapsed. */
const text = (html: string) =>
	html
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();

/** Each link under the noscript line: its href, whether it is current, and its name. */
function noscriptLinks(html: string) {
	const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(html)![1]!;
	return [...noscript.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/g)].map(([, attrs]) => ({
		href: /href="([^"]*)"/.exec(attrs!)![1]!.replace(/&amp;/g, '&'),
		current: /aria-current="page"/.test(attrs!),
		name: /aria-label="([^"]*)"/.exec(attrs!)?.[1]
	}));
}

describe('PeriodLine', () => {
	it('on the home, is the period alone: a button named by its words, that opens a dialog', () => {
		const html = head('overview', '12w');
		const button = /<button\b([^>]*)>([\s\S]*?)<\/button>/.exec(html)!;
		expect(button[1]).toContain('aria-haspopup="dialog"');
		expect(button[1]).toContain('data-testid="progress-period"');
		// The name is a label that starts with the drawn words: hidden words in an absolutely placed
		// span are read with a space before the comma.
		expect(button[1]).toContain('aria-label="Last 12 weeks, change"');
		expect(text(button[2]!)).toBe('Last 12 weeks');
		expect(html).not.toContain('progress-back');
		expect(html).not.toContain('progress-offline');
	});

	it('on a view, starts with the way back to the home over the same period', () => {
		const html = head('strength', '26w');
		const back = /<a\b[^>]*data-testid="progress-back"[^>]*>/.exec(html)![0];
		expect(back).toContain('href="/progress?period=26w"');
		expect(html.indexOf('progress-back')).toBeLessThan(html.indexOf('progress-period'));
		expect(html).toContain('Last 6 months');
	});

	it.each([
		['12w', 'Offline. Showing the last 12 weeks as loaded'],
		['all', 'Offline. Showing everything as loaded']
	] as const)('offline over %s, says what is still shown, as words', (period, words) => {
		const html = head('overview', period, { offline: true });
		const line = /<p\b[^>]*data-testid="progress-offline"[^>]*>([\s\S]*?)<\/p>/.exec(html)!;
		expect(text(line[1]!)).toBe(words);
		// Out of the tab order, but it can hold the focus a closing sheet gives back.
		expect(line[0]).toContain('tabindex="-1"');
		expect(html).not.toContain('<button');
	});

	it('without JavaScript, lists the five periods as links that keep the view', () => {
		expect(noscriptLinks(head('strength', '4w'))).toEqual([
			{ href: '?view=strength&period=4w', current: true, name: 'Last 4 weeks' },
			{ href: '?view=strength&period=12w', current: false, name: 'Last 12 weeks' },
			{ href: '?view=strength&period=26w', current: false, name: 'Last 6 months' },
			{ href: '?view=strength&period=52w', current: false, name: 'A year, the last 12 months' },
			{ href: '?view=strength&period=all', current: false, name: 'Everything' }
		]);
		expect(noscriptLinks(head('overview', '12w')).map((link) => link.href)[1]).toBe('?period=12w');
	});

	it('says under the line when the sheet’s code failed to load, with Try again', () => {
		expect(head('overview', '12w')).not.toContain('Couldn’t open the periods');
		const html = head('overview', '12w', { failed: true });
		const notice = /<div\b[^>]*role="alert"[^>]*>([\s\S]*?)<\/div><\/div>/.exec(html)!;
		expect(text(notice[1]!)).toBe('Couldn’t open the periods Try again');
		expect(html.indexOf('role="alert"')).toBeGreaterThan(html.indexOf('</noscript>'));
	});

	describe('Body weight’s line (v2/18c): the period at a desk only, and a view’s own end', () => {
		const end = createRawSnippet(() => ({
			render: () => '<button type="button" data-testid="weight-goal-link">Goal</button>'
		}));

		it('draws the period control on every view as it was, until it is asked to wait for a desk', () => {
			expect(head('strength', '12w')).not.toMatch(/class="top[^"]*at-desk/);
			expect(head('strength', '12w', { periodAt: 'always' })).not.toMatch(/class="top[^"]*at-desk/);
		});

		it('marks the line as the period at a desk, which CSS shows only beside the list', () => {
			const html = head('weight', '12w', { periodAt: 'desk' });
			expect(html).toMatch(/<div class="top[^"]*\bat-desk\b/);
			// Still there for a screen reader at a desk, and for the sheet's focus: the control is drawn,
			// and CSS decides where it shows.
			expect(html).toContain('data-testid="progress-period"');
			expect(html).toContain('aria-label="Last 12 weeks, change"');
			// Offline it is the words, hidden the same way.
			const offline = head('weight', '12w', { periodAt: 'desk', offline: true });
			expect(offline).toContain('data-testid="progress-offline"');
			expect(offline).toMatch(/\bat-desk\b/);
		});

		it('keeps the way back first, and puts `end` last, after the period', () => {
			const html = head('weight', '12w', { periodAt: 'desk', end });
			const at = (id: string) => html.indexOf(id);
			expect(at('progress-back')).toBeLessThan(at('progress-period'));
			expect(at('progress-period')).toBeLessThan(at('weight-goal-link'));
			expect(html).toMatch(
				/<div class="end[^"]*"[^>]*>\s*<button[^>]*data-testid="weight-goal-link"/
			);
		});

		it('draws no end without one', () => {
			expect(head('weight', '12w', { periodAt: 'desk' })).not.toContain('class="end');
		});

		it('keeps the five periods as links without JavaScript, the only way to change one', () => {
			const links = noscriptLinks(head('weight', '4w', { periodAt: 'desk' }));
			expect(links.map((link) => link.href)).toEqual([
				'?view=weight&period=4w',
				'?view=weight&period=12w',
				'?view=weight&period=26w',
				'?view=weight&period=52w',
				'?view=weight&period=all'
			]);
			expect(links[0]!.current).toBe(true);
		});

		it('goes back to the home over the same period', () => {
			const back = /<a\b[^>]*data-testid="progress-back"[^>]*>/.exec(
				head('weight', '4w', { periodAt: 'desk' })
			)![0];
			expect(back).toContain('href="/progress?period=4w"');
		});
	});
});
