/**
 * The weekly review as the server renders it (what a browser without JavaScript shows): an
 * out-of-date review's notice with a Refresh form that posts the live revision's id, none once it
 * is decided, the body (ReviewBody: the trends, the sections and next week's card) as the markup
 * the load sent, each section a disclosure whose summary holds its title and verdict line, its
 * figures and chart (title, summary and, without JavaScript, its numbers) after it, and the
 * card's forms, which post as sent until its code takes them over, Propose again disabled until
 * then. The e2e spec covers the browser.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { staleNotice, type NextWeekView, type WeeklyReviewData } from './load.ts';
import type { SectionView } from './sections.ts';
import { servedBody } from './review-body.ts';
import ReviewBody from './ReviewBody.svelte';
import WeeklyReview from './WeeklyReview.svelte';

const RPE: SectionView = {
	id: 'rpe',
	title: 'RPE against target',
	verdict: { level: 'watch', words: 'Bench press RPE against target: Felt easier' },
	items: [
		{
			id: 'rpe:average',
			label: 'Average RPE',
			words: 'About right',
			figures: [{ label: 'Mean', words: 'RPE 7.8', value: 7.8 }],
			reasons: []
		}
	],
	chart: {
		body: 'diverging',
		data: { title: 'RPE against target', rows: [] },
		title: 'RPE against target',
		context: ['This week'],
		summary: 'Bench press: Easier than prescribed.',
		table: {
			rowHeader: 'Exercise',
			columns: [{ label: 'Actual', unit: 'RPE' }, { label: 'Status' }],
			rows: [{ label: 'Bench press', values: ['7', 'Easier'] }]
		},
		height: '6rem'
	}
};

const review = (parts: Partial<WeeklyReviewData> = {}): WeeklyReviewData => ({
	kind: 'weekly',
	id: 'review-2',
	key: 'w-2026-10-26',
	weekStartsOn: '2026-10-26',
	title: 'Week of 26 Oct',
	dates: 'Mon 26 Oct – Sun 1 Nov',
	summary: 'A solid week.',
	legacy: false,
	adherence: null,
	trends: [],
	notes: [],
	sections: [RPE],
	stale: null,
	writeUp: null,
	nextWeek: null,
	...parts
});

const WRITTEN: NonNullable<WeeklyReviewData['narration']> = {
	target: { kind: 'weekly', id: 'review-1' },
	view: { state: 'written', text: 'Fact: You completed 5 of 6 sessions.', blocks: [] },
	lines: ['Fact: You completed 5 of 6 sessions.'],
	discuss: '/coach?ask=Hi&from=weekly_review&ref=review%3Aw-2026-10-26'
};

const html = (data: WeeklyReviewData) => render(WeeklyReview, { props: { review: data } }).body;
const bodyHtml = (data: WeeklyReviewData) => render(ReviewBody, { props: { review: data } }).body;
/** The page as the server sends it: the view, with the body the load rendered (+page.ts). */
const page = (data: WeeklyReviewData) =>
	render(WeeklyReview, { props: { review: data, served: bodyHtml(data) } }).body;
const text = (fragment: string) =>
	fragment
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();

describe('the weekly review on the server', () => {
	it('out of date and open: the notice, and Refresh posts the live revision', () => {
		const body = html(review({ stale: staleNotice(3, true) }));
		const form = /<form[^>]*data-testid="review-stale"[\s\S]*?<\/form>/.exec(body)?.[0] ?? '';
		expect(form).toMatch(/method="POST"/);
		expect(form).toMatch(/action="\?\/refresh"/);
		expect(form).toMatch(/<input type="hidden" name="reviewId" value="review-2"/);
		expect(text(form)).toContain('Computed before 3 later changes');
		expect(form).toMatch(
			/<button[^>]*type="submit"[^>]*data-testid="review-refresh"|data-testid="review-refresh"[^>]*type="submit"/
		);
	});

	it('out of date but decided: the notice says it stays, with no Refresh', () => {
		const body = html(review({ stale: staleNotice(1, false) }));
		expect(text(body)).toContain('You’ve decided on its changes, so it stays as it was.');
		expect(body).not.toContain('review-refresh');
	});

	it('up to date: no notice', () => {
		expect(html(review())).not.toContain('review-stale');
	});

	it('the write-up after the figures, with Discuss; none without one (before M6)', () => {
		expect(html(review())).not.toContain('data-testid="review-write-up"');
		const discuss = '/coach?ask=Hi&from=weekly_review&ref=review%3Aw-2026-10-26';
		const body = html(
			review({
				narration: { ...WRITTEN, discuss }
			})
		);
		const at = body.indexOf('data-testid="review-write-up"');
		expect(at).toBeGreaterThan(body.indexOf('data-testid="review-adherence-words"'));
		const section = body.slice(at, body.indexOf('</section>', at));
		expect(text(`<${section}`)).toContain('Fact: You completed 5 of 6 sessions.');
		expect(section).toContain(`href="${discuss.replaceAll('&', '&amp;')}"`);
	});

	it('sends the body as the markup the load rendered, between the counts and the write-up', () => {
		const sent = render(WeeklyReview, {
			props: { review: review({ narration: WRITTEN }), served: '<section>the body</section>' }
		}).body;
		expect(sent).toMatch(
			/<div data-served(="")? style="display: contents">(<!--[^>]*-->)?<section>the body<\/section>/
		);
		expect(sent.indexOf('the body')).toBeLessThan(sent.indexOf('data-testid="review-write-up"'));
		expect(html(review())).not.toContain('data-served');
	});

	it('each section is a disclosure, collapsed until opened, its verdict line in the summary', () => {
		const sent = bodyHtml(review());
		const start = sent.search(/<div[^>]*data-section="rpe"/);
		expect(start).toBeGreaterThan(-1);
		const section = sent.slice(start);
		expect(/<details[^>]*>/.exec(section)![0]).not.toMatch(/\bopen\b/);
		// The body follows the disclosure, so only a closed one below 1024 px hides it.
		expect(section).toMatch(/<\/details>\s*<div class="body/);
		const summary = /<summary[^>]*>([\s\S]*?)<\/summary>/.exec(section)![1]!;
		expect(text(summary)).toBe('RPE against target Bench press RPE against target: Felt easier');
		expect(section).toMatch(
			/data-label="Mean"[^>]*data-value="7.8"|data-value="7.8"[^>]*data-label="Mean"/
		);
		// The chart's room is reserved; without JavaScript its title, summary and numbers fill it,
		// and the frame itself loads after hydration.
		const slot = /<figure class="slot[^>]*>/.exec(section)?.[0] ?? '';
		expect(slot).toContain('style="--plot: 6rem;"');
		expect(slot).toContain('aria-busy="true"');
		const noscript = /<noscript>([\s\S]*?)<\/noscript>/.exec(section)?.[1] ?? '';
		expect(text(noscript.replace(/></g, '> <'))).toBe(
			'RPE against target: Bench press: Easier than prescribed. Exercise Actual (RPE) Status Bench press 7 Easier'
		);
		expect(section).not.toContain('Show as table');
	});

	it('a legacy review has no sections', () => {
		expect(bodyHtml(review({ legacy: true, sections: [] }))).not.toContain('review-section');
	});

	describe("next week's card", () => {
		const item = (id: string, parts: Partial<NextWeekView['items'][number]> = {}) => ({
			...{ id, label: `Change ${id}`, before: '85 kg', after: '87.5 kg', why: `Why ${id}` },
			...{ half: null, passed: null },
			...parts
		});
		const card = (parts: Partial<NextWeekView>): NextWeekView => ({
			...{ state: 'partly_past', title: 'Some sessions have passed — apply the rest?' },
			...{ words: '1 of 2 changes are still ahead.', items: [], notProposed: [] },
			link: null,
			...parts
		});
		const formOf = (body: string, action: string) =>
			new RegExp(`<form[^>]*action="\\?/${action}"[\\s\\S]*?</form>`).exec(body)?.[0] ?? '';

		it('posts each change still ahead, ticked, with its half step; a passed one struck, unposted', () => {
			const items = [
				item('load:a', { passed: 'Monday has passed', half: '86.25 kg' }),
				item('load:b', { half: '86.25 kg' })
			];
			const body = page(review({ nextWeek: card({ items }) }));
			const decide = formOf(body, 'decide');
			expect(decide).toMatch(/method="POST"/);
			expect(decide).toMatch(/<input type="hidden" name="reviewId" value="review-2"/);
			const [passed, ahead] = decide.split('data-testid="review-next-item"').slice(1);
			expect(passed).toMatch(
				/<input[^>]*type="checkbox"[^>]*name="item"[^>]*value="load:a"[^>]*disabled/
			);
			expect(passed).not.toMatch(/\bchecked\b/);
			expect(text(passed!)).toContain('Monday has passed');
			expect(passed).not.toContain('choice:load:a');
			expect(ahead).toMatch(
				/<input[^>]*type="checkbox"[^>]*name="item"[^>]*value="load:b"[^>]*checked/
			);
			// Unticked, the change posts as proposed (forms/reviews.ts choicesOf).
			expect(ahead).toMatch(
				/type="checkbox" name="choice:load:b" value="half_step"(?![^>]*checked)/
			);
			expect(text(ahead!)).toContain('Half step · 86.25 kg');
			expect(text(ahead!)).toContain('Why load:b');
			expect(text(ahead!)).toContain('Change load:b 85 kg → to 87.5 kg');
			expect(decide).toMatch(
				/type="submit"[^>]*data-testid="review-next-generate"|data-testid="review-next-generate"[^>]*type="submit"/
			);
			// Keep posts the same form to ?/keep, without JavaScript too.
			expect(decide).toMatch(
				/<button[^>]*formaction="\?\/keep"[^>]*data-testid="review-next-keep"/
			);
			expect(text(decide)).toContain('Keep next week as planned');
		});

		it('all past: struck through with no actions', () => {
			const items = [item('load:a', { passed: 'Monday has passed' })];
			const body = page(
				review({
					nextWeek: card({ state: 'all_past', title: 'Too late to change next week', items })
				})
			);
			expect(text(body)).toContain('Too late to change next week');
			expect(body).toContain('review-next-item');
			expect(body).not.toContain('review-next-generate');
			expect(body).not.toContain('action="?/keep"');
		});

		it('applied: the version in History, with no form', () => {
			const nextWeek = card({
				state: 'applied',
				title: 'Next week updated · version 4',
				words: null,
				link: { href: '/train/history/4', label: 'See version 4 in History' }
			});
			const body = page(review({ nextWeek }));
			expect(body).not.toContain('<form method="POST" action="?/decide"');
			expect(text(body)).toContain('Next week updated · version 4');
			expect(body).toMatch(/<a[^>]*href="\/train\/history\/4"[^>]*data-testid="review-next-link"/);
		});

		/** A button's opening tag, by its test id, wherever its attributes fall. */
		const button = (body: string, testId: string) =>
			new RegExp(`<button(?=[^>]*data-testid="${testId}")[^>]*>`).exec(body)?.[0] ?? '';

		it('is part of the body the load sends, its forms ready to post: the view alone holds none', async () => {
			const nextWeek = card({
				state: 'open',
				title: 'Next week’s changes',
				words: null,
				items: [item('load:b', { half: '86.25 kg' })]
			});
			const data = review({ nextWeek });
			const sent = await servedBody({ review: data });
			const decide = formOf(sent, 'decide');
			expect(decide).toMatch(/method="POST"/);
			expect(decide).toMatch(/<input type="hidden" name="reviewId" value="review-2"/);
			expect(decide).toMatch(/name="item" value="load:b" checked/);
			expect(decide).toMatch(/name="choice:load:b" value="half_step"/);
			// Generate and Keep post as sent until the card's code takes them over.
			expect(button(decide, 'review-next-generate')).toMatch(/type="submit"/);
			expect(button(decide, 'review-next-generate')).not.toMatch(/\bdisabled\b/);
			expect(button(decide, 'review-next-keep')).toMatch(/formaction="\?\/keep"/);
			expect(button(decide, 'review-next-keep')).not.toMatch(/\bdisabled\b/);
			expect(sent).toContain('data-testid="review-next-status"');
			// The view's own markup has no card: its code is the body's, loaded after hydration.
			expect(html(data)).not.toContain('review-next-week');
			expect(page(data)).toContain('data-testid="review-next-week"');
		});

		it('a deload: Accept and Keep the plan post as sent', async () => {
			const deload = { evidence: ['RPE crept up'], rows: [], more: null, lines: ['Sets ease'] };
			const nextWeek = card({ state: 'deload', title: 'A deload next week', items: [], deload });
			const sent = await servedBody({ review: review({ nextWeek }) });
			const accept = formOf(sent, 'decide');
			expect(accept).toMatch(/<input type="hidden" name="accept" value="deload"/);
			expect(button(accept, 'review-next-accept')).toMatch(/type="submit"/);
			expect(button(accept, 'review-next-accept')).not.toMatch(/\bdisabled\b/);
			expect(button(accept, 'review-next-keep')).toMatch(/formaction="\?\/keep"/);
			expect(button(accept, 'review-next-keep')).not.toMatch(/\bdisabled\b/);
		});

		it('a stale deload: Propose again is sent disabled, its answer having nowhere to show yet', async () => {
			const deload = { evidence: [], rows: [], more: null, lines: ['Sets ease'] };
			const nextWeek = card({
				state: 'late_deload',
				title: 'Deload for the week of 2 Nov',
				words: 'No session is left in that week.',
				items: [],
				deload
			});
			const sent = await servedBody({ review: review({ nextWeek }) });
			const again = formOf(sent, 'proposeAgain');
			expect(again).toMatch(/method="POST"/);
			expect(text(again)).toBe('Propose again');
			expect(button(again, 'review-next-propose-again')).toMatch(/\bdisabled\b/);
		});
	});
});
