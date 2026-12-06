/**
 * The block review as the server renders it (what a browser without JavaScript shows), over data the
 * real builders make (cycleReviewData and nextCycleView over cycle-fixtures.ts): the top line and the
 * way back, the statement, the reading's frame, the facts as rows (Sessions says its percentage to a
 * screen reader, the lift with the most sessions, what the next block came to), the row to the block in
 * detail (every section is a page of its own: parts.test.ts), the out-of-date line, the foot's one
 * thing, and, while the next block is still to decide, the row to what changes and the server's own
 * Start form, which stands in for NextBlock until its code arrives (and is all there is without
 * JavaScript). The e2e specs cover the browser.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { cycleReviewData, type CycleReviewData } from './cycle-data.ts';
import { CURL, PLANNED, PREVIEW, view } from './cycle-fixtures.ts';
import type { Narration } from './load.ts';
import { nextCycleView } from './next-cycle-data.ts';
import CycleReview from './CycleReview.svelte';
import { linesOf } from './write-up.ts';

const TODAY = '2026-11-23';
type View = Parameters<typeof view>[0];

/** A review as the load builds it: its next block's card and facts come from its view. */
const review = (shown: View = {}, parts: Partial<CycleReviewData> = {}): CycleReviewData => {
	const seen = view(shown);
	const next = nextCycleView(seen, { today: TODAY, programStartsOn: null });
	return { ...cycleReviewData(seen, [], { next, today: TODAY }), ...parts };
};
const OPEN: View = { previews: [PREVIEW], decision: { state: 'undecided', proposalId: 'p' } };
const APPLIED: View = {
	decision: { state: 'applied', proposalId: 'p', versionId: 'v', versionNumber: 2 }
};

const DISCUSS = '/coach?ask=Hi&from=cycle_review&ref=review%3Ac-review-1';
const writing =
	'I’m going through the four weeks of Base. It takes about a minute, and you can leave.';
const narration = (view: Narration['view']): Narration => ({
	target: { kind: 'cycle', id: 'review-1' },
	view,
	lines: linesOf(view, writing),
	writing,
	discuss: DISCUSS
});
const WRITTEN = narration({
	state: 'written',
	text: 'Fact: You completed 22 of 24 sessions.\n\nRecommendation: Keep the plan.',
	blocks: []
});

const html = (data: CycleReviewData, props = {}) =>
	render(CycleReview, { props: { review: data, ...props } }).body;
const text = (fragment: string) =>
	fragment
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
const tagOf = (body: string, testId: string) =>
	new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`).exec(body)?.[0] ?? '';
const rows = (body: string) =>
	/<ul[^>]*data-testid="review-facts"[\s\S]*?<\/ul>/.exec(body)?.[0] ?? '';

describe('the block review on the server', () => {
	it('the top line: the way back to the reviews and the block’s title, which a phone focuses', () => {
		const data = review();
		const body = html(data);
		expect(body).toMatch(/<h2 id="review-title" tabindex="-1"[^>]*>Base block<\/h2>/);
		const back = tagOf(body, 'back-to-reviews');
		expect(back).toContain('href="/progress/reviews"');
		expect(back).toContain('data-sveltekit-preload-data="off"');
		expect(text(/<a[^>]*data-testid="back-to-reviews"[^>]*>([\s\S]*?)<\/a>/.exec(body)![1]!)).toBe(
			'Reviews'
		);
		expect(tagOf(body, 'cycle-review')).toContain('data-kind="cycle"');
		expect(body).not.toContain('Cycle review ·');
		expect(body).not.toContain('role="meter"');
	});

	it('says what the block came to as one statement, a paragraph under the title', () => {
		const data = review(OPEN);
		const body = html(data);
		expect(data.statement).toBe('Base is done. Build is ready to start');
		expect(body).toMatch(
			/<p class="[^"]*" data-testid="review-statement">Base is done\. Build is ready to start<\/p>/
		);
		expect(body).not.toMatch(/<h[1-6][^>]*data-testid="review-statement"/);
	});

	it('the stored summary stays as the article’s hidden description', () => {
		const body = html(review());
		expect(tagOf(body, 'cycle-review')).toContain('aria-describedby="review-summary"');
		expect(body).toMatch(
			/<p id="review-summary" class="visually-hidden" data-testid="review-summary">Base: 22 of 24 sessions done\.<\/p>/
		);
	});

	describe('the facts', () => {
		it('Sessions, which says its percentage to a screen reader, and the lift with the most sessions, as static rows', () => {
			const data = review();
			const list = rows(html(data));
			const sessions = /<li[^>]*data-testid="review-adherence"[\s\S]*?<\/li>/.exec(list)![0];
			expect(sessions).toContain('data-value="91.7"');
			expect(sessions).not.toMatch(/<a |<button/);
			expect(text(sessions)).toBe('Sessions 22 of 24 , 92 %');
			const lift = /<li[^>]*data-testid="review-lead-lift"[\s\S]*?<\/li>/.exec(list)![0];
			expect(lift).not.toMatch(/<a |<button/);
			expect(text(lift)).toBe(
				`${data.leadLift!.name} ${data.leadLift!.value}`.replace(/\s+/g, ' ')
			);
			expect(text(lift)).toMatch(/^Back squat Up /);
		});

		it('with nothing due, Sessions says so and carries no percentage', () => {
			const seen = view();
			const none = { ...seen.snapshot!, adherence: { ...seen.snapshot!.adherence, pct: null } };
			const data = cycleReviewData(view({ snapshot: none }), [], { today: TODAY });
			const list = rows(html(data));
			expect(list).toContain(', nothing due');
			expect(list).not.toContain('data-value=');
		});

		it('the block in detail is the last row, and opens its page: the same route with ?part=detail', () => {
			const body = html(review());
			const link = /<a[^>]*data-testid="review-detail-row"[\s\S]*?<\/a>/.exec(body)![0];
			expect(link).toContain(
				'href="/progress/reviews/c-6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b?part=detail"'
			);
			expect(text(link)).toBe('The block in detail');
			expect(body.indexOf('review-lead-lift')).toBeLessThan(body.indexOf('review-detail-row'));
			expect(rows(body).lastIndexOf('<li')).toBeGreaterThan(rows(body).indexOf('review-lead-lift'));
		});

		it('every row but the last has its hairline: each row is a list item of one list', () => {
			const list = rows(html(review(APPLIED)));
			// Sessions, the lift, Next block, See it in your plan, the block in detail.
			expect(list.match(/<li\b/g)).toHaveLength(5);
			expect(list.match(/<ul\b/g)).toHaveLength(1);
			expect(list).not.toMatch(/<\/li>\s*<(div|section)\b/);
		});

		it('takes the counts and every section off the review: they are pages now', () => {
			const body = html(review());
			for (const gone of [
				'review-count-',
				'review-section',
				'earlier-cycles',
				'review-history',
				'next-cycle-slot'
			])
				expect(body).not.toContain(gone);
			expect(body).not.toContain('Computed before');
		});
	});

	describe('the next block, decided: rows of the facts', () => {
		it('planned: its version, then the row to it in the plan', () => {
			const body = html(review(APPLIED));
			const next = /<li[^>]*data-testid="next-cycle"[\s\S]*?<\/li>/.exec(body)![0];
			expect(next).toContain('data-state="applied"');
			expect(text(next)).toBe('Next block Planned, version 2');
			const link = /<a[^>]*data-testid="next-cycle-link"[\s\S]*?<\/a>/.exec(body)![0];
			expect(link).toContain('href="/train/history/2"');
			expect(text(link)).toBe('See it in your plan');
			// The row after Next block, in the same list.
			expect(body.indexOf('next-cycle-link')).toBeGreaterThan(
				body.indexOf('data-testid="next-cycle"')
			);
			expect(body).not.toContain('See version 2 in History');
		});

		it('turned down elsewhere, or out of date: the row and a line saying why', () => {
			const elsewhere = html(review({ decision: { state: 'rejected', proposalId: 'p' } }));
			expect(tagOf(elsewhere, 'next-cycle')).toContain('data-state="decided_elsewhere"');
			expect(text(/<li[^>]*data-testid="next-cycle"[\s\S]*?<\/li>/.exec(elsewhere)![0])).toBe(
				'Next block Not planned'
			);
			expect(text(/<p[^>]*data-testid="next-cycle-words"[\s\S]*?<\/p>/.exec(elsewhere)![0])).toBe(
				'You turned it down from your coach inbox, so your plan stays as it is.'
			);
			const old = html(
				review({ decision: { state: 'superseded', proposalId: 'p', reason: 'plan changed' } })
			);
			expect(text(/<li[^>]*data-testid="next-cycle"[\s\S]*?<\/li>/.exec(old)![0])).toBe(
				'Next block Out of date'
			);
		});

		it('still to decide: no Next block row, the row to what changes stands in its place', () => {
			const list = rows(html(review(OPEN)));
			expect(list).not.toContain('Next block');
			expect(tagOf(list, 'next-cycle')).toContain('data-state="open"');
		});
	});

	describe('out of date', () => {
		it('one line between the reading and the facts, with no Refresh', () => {
			const body = html(review({ stale: true, laterChanges: 2 }));
			expect(text(/<p[^>]*data-testid="review-stale"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
				'You’ve logged training in this block since. It shows the block as it was then.'
			);
			expect(body.indexOf('review-stale')).toBeLessThan(body.indexOf('data-testid="review-facts"'));
			expect(body).not.toContain('review-refresh');
			expect(body).not.toContain('<form');
		});

		it('an up-to-date review has none', () => {
			expect(html(review())).not.toContain('review-stale');
		});
	});

	describe('the reading and the foot', () => {
		it('the stored text as paragraphs after the statement and before the facts; Talk it over is the foot', () => {
			const body = html(review({}, { narration: WRITTEN }));
			const section = /<section[^>]*data-testid="review-write-up"[\s\S]*?<\/section>/.exec(
				body
			)![0];
			expect(section).toContain('data-state="written"');
			expect(text(section)).toContain(
				'Fact: You completed 22 of 24 sessions. Recommendation: Keep the plan.'
			);
			const at = body.indexOf('data-testid="review-write-up"');
			expect(at).toBeGreaterThan(body.indexOf('data-testid="review-statement"'));
			expect(at).toBeLessThan(body.indexOf('data-testid="review-facts"'));
			const discuss = tagOf(body, 'review-discuss');
			expect(discuss).toContain(`href="${DISCUSS.replaceAll('&', '&amp;')}"`);
			expect(body.indexOf('review-discuss')).toBeGreaterThan(
				body.indexOf('data-testid="review-facts"')
			);
			const foot = /<div class="foot[^"]*"[^>]*data-foot="link"[\s\S]*?<\/div>/.exec(body)![0];
			expect(text(foot)).toBe('Talk it over with the coach');
		});

		it('being written, or why there is none: the sentence, with the numbers still there', () => {
			const held = html(review({}, { narration: narration({ state: 'writing', ask: true }) }));
			expect(tagOf(held, 'review-write-up')).toContain('data-state="writing"');
			expect(
				text(/<section[^>]*data-testid="review-write-up"[\s\S]*?<\/section>/.exec(held)![0])
			).toContain(writing);
			expect(held).toContain('data-testid="review-facts"');
			const off = html(
				review(
					{},
					{
						narration: narration({
							state: 'notice',
							words: 'The coach is off for now. The numbers are here.',
							action: null
						})
					}
				)
			);
			expect(
				text(
					tagOf(off, 'write-up-notice') +
						/<p[^>]*data-testid="write-up-notice"[\s\S]*?<\/p>/.exec(off)![0]
				)
			).toContain('The coach is off for now. The numbers are here.');
		});

		it('no write-up before M6, and no foot with nothing to say', () => {
			const body = html(review());
			expect(body).not.toContain('data-testid="review-write-up"');
			expect(body).not.toContain('class="foot');
		});
	});

	describe('a review written before M6', () => {
		const legacy = () => {
			const data = cycleReviewData(view({ legacy: true, snapshot: null }), [], { today: TODAY });
			return html(data);
		};

		it('says its summary as the statement, and that the numbers were not kept; no rows, no foot', () => {
			const body = legacy();
			expect(text(/<p[^>]*data-testid="review-statement"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
				'Base: 22 of 24 sessions done.'
			);
			expect(body).toContain(
				'Written before reviews kept their numbers, so only this summary is here.'
			);
			expect(body).not.toContain('review-facts');
			expect(body).not.toContain('class="foot');
			expect(body).not.toContain('<form');
			expect(tagOf(body, 'cycle-review')).not.toContain('aria-describedby');
		});
	});
});

describe('the next block, while it is to decide', () => {
	const data = (parts: Partial<CycleReviewData> = {}) =>
		review({ ...OPEN, previews: [PLANNED] }, parts);
	const row = (body: string) =>
		/<li[^>]*data-testid="next-cycle"[\s\S]*?<\/li>/.exec(rows(body))![0];

	it('is a row of the facts, between the lift and the block in detail, that opens its page', () => {
		const shown = data();
		const list = rows(html(shown));
		const link = /<a[^>]*data-testid="next-cycle-preview-row"[\s\S]*?<\/a>/.exec(list)![0];
		expect(link).toContain(`href="/progress/reviews/${shown.key}?part=next"`);
		expect(text(link)).toBe(shown.parts.find((p) => p.id === 'next')!.title);
		expect(text(link)).toBe('What changes in Build');
		expect(list.indexOf('review-lead-lift')).toBeLessThan(list.indexOf('next-cycle-preview-row'));
		expect(list.indexOf('next-cycle-preview-row')).toBeLessThan(list.indexOf('review-detail-row'));
		expect(list.match(/<ul\b/g)).toHaveLength(1);
		expect(row(html(shown))).not.toContain('Includes your coach');
	});

	it('says a coach’s suggestion is folded in, under its title', () => {
		const proposal = { id: 'head', revisionOf: 'own', decisionNote: null, rows: [] };
		const seen = view({ ...OPEN, previews: [PLANNED], proposal } as never);
		const folded = {
			...cycleReviewData(seen, [], {
				next: nextCycleView(seen, { today: TODAY, programStartsOn: null }),
				today: TODAY
			})
		};
		expect(text(row(html(folded)))).toBe('What changes in Build Includes your coach’s suggestion');
	});

	it('carries the owner’s picks to its page and to the detail, as the URL has them', () => {
		const shown = data();
		const body = html(shown, { choices: { keep: ['curl'], deload: 'none' } });
		expect(tagOf(body, 'next-cycle-preview-row')).toContain(
			`href="/progress/reviews/${shown.key}?part=next&amp;keep=curl&amp;deload=none"`
		);
		expect(tagOf(body, 'review-detail-row')).toContain(
			`href="/progress/reviews/${shown.key}?part=detail&amp;keep=curl&amp;deload=none"`
		);
	});

	it('the foot is the server’s own Start: one amber and Not now, a form that posts the start the rules chose', () => {
		const shown = data();
		const body = html(shown);
		const foot =
			/<div class="foot[^"]*"[^>]*data-foot="button"[^>]*data-start[\s\S]*?<\/form>/.exec(body)![0];
		expect(body.indexOf('class="foot')).toBeGreaterThan(body.indexOf('data-testid="review-facts"'));
		expect(body).toMatch(
			/<form id="next-cycle-form" class="[^"]*" method="POST" action="\?\/startCycle"/
		);
		expect(body).toContain(`name="reviewId" value="${shown.id}"`);
		expect(body).toContain(`name="start" value="${PREVIEW.start}"`);
		expect(body).toContain(`name="fingerprint:${PREVIEW.start}"`);
		const amber = /<button[^>]*data-testid="next-cycle-start-block"[\s\S]*?<\/button>/.exec(
			body
		)![0];
		expect(amber).toContain('type="submit"');
		expect(text(amber)).toBe(shown.next!.previews[0]!.button);
		expect(body.match(/data-variant="primary"/g)).toHaveLength(1);
		const notNow = tagOf(foot, 'next-cycle-not-now');
		expect(notNow).toContain('href="/progress/reviews"');
		expect(body.indexOf('next-cycle-start-block')).toBeLessThan(body.indexOf('next-cycle-not-now'));
		// Its code is not the server's: no sheet, no failure line until there is one.
		for (const later of ['start-sheet', 'next-cycle-error', 'next-cycle-failure'])
			expect(body).not.toContain(later);
	});

	it('posts the owner’s picks too, as the hidden inputs the form reads', () => {
		const body = html(data(), { choices: { keep: ['curl', 'bench'], deload: 'first' } });
		expect(body).toContain('name="keep" value="curl"');
		expect(body).toContain('name="keep" value="bench"');
		expect(body).toContain('name="deload" value="first"');
		expect(html(data())).not.toContain('name="deload"');
	});

	it('says what Start will post, above it: the exercises kept and the easier week', () => {
		const shown = data();
		expect(html(shown)).not.toContain('next-cycle-picks');
		const kept = html(shown, { choices: { keep: [CURL], deload: null } });
		expect(text(/<p[^>]*data-testid="next-cycle-picks"[^>]*>[\s\S]*?<\/p>/.exec(kept)![0])).toBe(
			'Keeping Curl'
		);
		expect(kept.indexOf('next-cycle-picks')).toBeLessThan(kept.indexOf('next-cycle-start-block'));
		expect(kept.indexOf('next-cycle-picks')).toBeGreaterThan(
			kept.indexOf('data-testid="review-facts"')
		);
	});

	it('Talk it over is the last row of the list, not the foot', () => {
		const body = html(data({ narration: WRITTEN }));
		const list = rows(body);
		expect(tagOf(list, 'review-discuss')).toContain(`href="${DISCUSS.replaceAll('&', '&amp;')}"`);
		expect(list.indexOf('review-detail-row')).toBeLessThan(list.indexOf('review-discuss'));
		expect(body.match(/data-testid="review-discuss"/g)).toHaveLength(1);
		expect(body).not.toContain('data-foot="link"');
	});

	it('has no form, no Start and no sheet once decided, or with no next block', () => {
		for (const shown of [review(APPLIED), review()]) {
			const body = html(shown);
			expect(body).not.toContain('next-cycle-start-block');
			expect(body).not.toContain('<form');
			expect(body).not.toContain('next-cycle-preview-row');
		}
	});
});
