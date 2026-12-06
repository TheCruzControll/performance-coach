/**
 * The weekly review as the server renders it (what a browser without JavaScript shows): the title
 * and the way back, the statement, the reading's frame, the facts as rows (Sessions says its
 * percentage to a screen reader, Records), an out-of-date review's line with Refresh in the foot or,
 * when the foot holds something else, at the line's end, the foot's one thing, and the body
 * (ReviewBody: the trends, the sections and next week's card) as the markup the load sent, each
 * section a disclosure whose summary holds its title and verdict line, its figures and chart (title,
 * summary and, without JavaScript, its numbers) after it, and the card's forms, which post as sent
 * until its code takes them over, Propose again disabled until then. The e2e specs cover the browser.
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
	title: 'Week of 26 October',
	dates: 'Mon 26 Oct – Sun 1 Nov',
	summary: 'A solid week.',
	legacy: false,
	statement: 'Five of six sessions done',
	counts: { completed: 5, planned: 6 },
	sessions: '5 of 6',
	records: 'Squat and bench press',
	adherence: null,
	trends: [],
	notes: [],
	sections: [RPE],
	stale: null,
	writeUp: null,
	nextWeek: null,
	...parts
});

const WRITING = 'I’m going through your five sessions. It takes about a minute, and you can leave.';
const WRITTEN: NonNullable<WeeklyReviewData['narration']> = {
	target: { kind: 'weekly', id: 'review-1' },
	view: { state: 'written', text: 'Fact: You completed 5 of 6 sessions.', blocks: [] },
	lines: ['Fact: You completed 5 of 6 sessions.'],
	writing: WRITING,
	discuss: '/coach?ask=Hi&from=weekly_review&ref=review%3Aw-2026-10-26'
};

const ADHERENCE: NonNullable<WeeklyReviewData['adherence']> = {
	pct: 83.3,
	text: '83%',
	level: 'good',
	words: '5 of 6 sessions done · On plan',
	counts: [
		{ label: 'Planned', value: 6, words: '6 sessions' },
		{ label: 'Completed', value: 5, words: '5 sessions' }
	]
};

const OPEN: NextWeekView = {
	state: 'open',
	title: 'Next week’s changes',
	words: null,
	items: [],
	notProposed: [],
	link: null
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
const tagOf = (body: string, testId: string) =>
	new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`).exec(body)?.[0] ?? '';

describe('the weekly review on the server', () => {
	it('the top line: the way back to the reviews and the week’s title, which a phone focuses', () => {
		const body = html(review());
		expect(body).toMatch(/<h2 id="review-title" tabindex="-1"[^>]*>Week of 26 October<\/h2>/);
		const back = tagOf(body, 'back-to-reviews');
		expect(back).toContain('href="/progress/reviews"');
		expect(back).toContain('data-sveltekit-preload-data="off"');
		expect(text(/<a[^>]*data-testid="back-to-reviews"[^>]*>([\s\S]*?)<\/a>/.exec(body)![1]!)).toBe(
			'Reviews'
		);
		expect(tagOf(body, 'weekly-review')).toContain('data-kind="weekly"');
	});

	it('says what the week came to as one statement, a paragraph under the title', () => {
		const body = html(review({ statement: 'A full week, and two records' }));
		expect(body).toMatch(
			/<p class="[^"]*" data-testid="review-statement">A full week, and two records<\/p>/
		);
		expect(body).not.toMatch(/<h[1-6][^>]*data-testid="review-statement"/);
	});

	it('the stored summary stays as the article’s hidden description', () => {
		const body = html(review());
		expect(tagOf(body, 'weekly-review')).toContain('aria-describedby="review-summary"');
		expect(body).toMatch(
			/<p id="review-summary" class="visually-hidden" data-testid="review-summary">A solid week\.<\/p>/
		);
	});

	describe('the facts', () => {
		const rows = (body: string) =>
			/<ul[^>]*data-testid="review-facts"[\s\S]*?<\/ul>/.exec(body)?.[0] ?? '';

		it('Sessions, which says its percentage to a screen reader, and Records, as static rows', () => {
			const list = rows(html(review({ adherence: ADHERENCE })));
			const sessions = /<li[^>]*data-testid="review-adherence"[\s\S]*?<\/li>/.exec(list)![0];
			expect(sessions).toContain('data-value="83.3"');
			expect(sessions).not.toMatch(/<a |<button/);
			expect(text(sessions)).toBe('Sessions 5 of 6 , 83 %');
			expect(sessions).toMatch(/<span class="visually-hidden">, 83 %<\/span>/);
			const records = /<li[^>]*data-testid="review-records"[\s\S]*?<\/li>/.exec(list)![0];
			expect(text(records)).toBe('Records Squat and bench press');
			expect(records).not.toMatch(/<a |<button/);
		});

		it('with nothing due, Sessions says so and carries no percentage', () => {
			const list = rows(
				html(review({ sessions: '0 done', adherence: { ...ADHERENCE, pct: null, text: null } }))
			);
			expect(list).toContain(', nothing due');
			expect(list).not.toContain('data-value=');
		});

		it('every row but the last has its hairline: each row is a list item of one list', () => {
			const list = rows(html(review({ narration: WRITTEN, nextWeek: OPEN })));
			expect(list.match(/<li\b/g)).toHaveLength(3);
			expect(list.match(/<ul\b/g)).toHaveLength(1);
			// ListRow's rule: a row is last when its item is the list's last item.
			expect(list).not.toMatch(/<\/li>\s*<(div|section)\b/);
		});
	});

	describe('the reading', () => {
		it('the stored words as paragraphs, in a region a screen reader names, with no heading drawn', () => {
			const body = html(review({ narration: WRITTEN }));
			const section = /<section[^>]*data-testid="review-write-up"[\s\S]*?<\/section>/.exec(
				body
			)![0];
			expect(section).toContain('data-state="written"');
			expect(section).toMatch(/<h3[^>]*class="visually-hidden"[^>]*>What your coach says<\/h3>/);
			expect(text(section)).toContain('Fact: You completed 5 of 6 sessions.');
			expect(body).not.toContain('Your coach’s write-up');
			expect(body).not.toContain('Read all');
		});

		it('comes after the statement and before the facts, with room held for six lines', () => {
			const body = html(
				review({ narration: { ...WRITTEN, view: { state: 'writing', ask: true } } })
			);
			const at = body.indexOf('data-testid="review-write-up"');
			expect(at).toBeGreaterThan(body.indexOf('data-testid="review-statement"'));
			expect(at).toBeLessThan(body.indexOf('data-testid="review-facts"'));
			expect(tagOf(body, 'review-write-up')).toContain('data-state="writing"');
			expect(tagOf(body, 'review-write-up')).toMatch(/class="[^"]*\bheld\b/);
		});

		it('being written: the sentence that says what is happening, no spinner', () => {
			const body = html(
				review({
					narration: { ...WRITTEN, view: { state: 'writing', ask: true }, lines: [WRITING] }
				})
			);
			expect(text(body)).toContain(WRITING);
			expect(body).not.toMatch(/role="progressbar"|spinner/i);
		});

		it('no words: the notice is one paragraph, in the room still held until written', () => {
			const view = {
				state: 'notice',
				words: 'The coach is off for now. The numbers are here.',
				action: null
			} as const;
			const body = html(review({ narration: { ...WRITTEN, view, lines: [view.words] } }));
			expect(text(/<p[^>]*data-testid="write-up-notice"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
				'The coach is off for now. The numbers are here.'
			);
			// Spec 6.3: held from the first paint until written, a notice before that included.
			expect(tagOf(body, 'review-write-up')).toMatch(/class="[^"]*\bheld\b/);
			expect(body).not.toContain('write-up-retry');
		});

		it('written: the room is let go, and it grows with its text', () => {
			expect(tagOf(html(review({ narration: WRITTEN })), 'review-write-up')).not.toMatch(
				/\bheld\b/
			);
		});

		it('none without one (before M6, or a write-up that failed to read)', () => {
			expect(html(review())).not.toContain('data-testid="review-write-up"');
			expect(html(review())).not.toContain('review-discuss');
		});
	});

	describe('the foot holds one thing, the first that applies', () => {
		const foot = (body: string) =>
			/<(div|form) class="[^"]*foot[^"]*"[\s\S]*$/.exec(body)?.[0] ?? '';

		it('nothing else to do: the link to talk it over, at the foot, and no row for it', () => {
			const body = html(review({ narration: WRITTEN }));
			const tail = foot(body);
			expect(tail).toContain('data-foot="link"');
			expect(tail).toContain(`href="${WRITTEN.discuss.replaceAll('&', '&amp;')}"`);
			expect(text(tail)).toBe('Talk it over with the coach');
			expect(body.match(/data-testid="review-discuss"/g)).toHaveLength(1);
			expect(/<ul[\s\S]*?<\/ul>/.exec(body)![0]).not.toContain('Talk it over');
		});

		it('a decision is open: the link is the last row, and the foot has nothing', () => {
			const body = html(review({ narration: WRITTEN, nextWeek: OPEN }));
			const list = /<ul[^>]*data-testid="review-facts"[\s\S]*?<\/ul>/.exec(body)![0];
			expect(list.trimEnd().endsWith('</li></ul>') || list.endsWith('</ul>')).toBe(true);
			expect(list.lastIndexOf('Talk it over')).toBeGreaterThan(list.indexOf('Records'));
			expect(foot(body)).toBe('');
			expect(body.match(/data-testid="review-discuss"/g)).toHaveLength(1);
		});

		it('out of date and nothing open: Refresh is the foot, posting the live revision', () => {
			const body = html(review({ narration: WRITTEN, stale: staleNotice(3, true) }));
			const tail = foot(body);
			expect(tail).toMatch(
				/^<form class="[^"]*foot[^"]*"[^>]*method="POST"[^>]*action="\?\/refresh"/
			);
			expect(tail).toMatch(/<input type="hidden" name="reviewId" value="review-2"/);
			expect(tail).toMatch(/data-testid="review-refresh"/);
			expect(text(tail)).toBe('Refresh');
			// Talk it over is a row, since the foot holds Refresh.
			expect(body).toMatch(/<a[^>]*data-testid="review-discuss"/);
			expect(body).not.toContain('Refresh it');
		});

		it('the reading can ask again, nothing else to do: Try again is the foot, not an inline link', async () => {
			// The server sends the frame; Try again comes with the live reading (ReadingLive).
			const view = { state: 'notice', words: 'x', action: 'Try again' } as const;
			const body = html(review({ narration: { ...WRITTEN, view, lines: ['x'] } }));
			expect(body).not.toContain('write-up-retry');
			expect(foot(body)).toContain('data-foot="link"');
		});
	});

	it('legacy: the stored summary as the statement, and that the numbers were not kept; no facts, no foot', () => {
		const body = html(
			review({
				legacy: true,
				statement: 'A solid week.',
				counts: null,
				sessions: null,
				records: null
			})
		);
		expect(body).toMatch(/data-testid="review-statement">A solid week\.<\/p>/);
		expect(text(body)).toContain(
			'Written before reviews kept their numbers, so only this summary is here.'
		);
		expect(body).not.toContain('review-facts');
		expect(body).not.toContain('review-discuss');
		expect(body).not.toContain('review-write-up');
		expect(body).not.toContain('aria-describedby');
	});

	describe('out of date', () => {
		const line = (body: string) =>
			/<p class="stale[^"]*"[^>]*data-testid="review-stale"[\s\S]*?<\/p>/.exec(body)?.[0] ?? '';

		it('one line between the reading and the facts: what was logged since', () => {
			const body = html(review({ narration: WRITTEN, stale: staleNotice(3, true) }));
			expect(text(line(body))).toBe('You’ve logged 3 changes since this was written.');
			expect(body.indexOf('review-stale')).toBeGreaterThan(body.indexOf('review-write-up'));
			expect(body.indexOf('review-stale')).toBeLessThan(body.indexOf('review-facts'));
			expect(text(line(html(review({ stale: staleNotice(1, true) }))))).toBe(
				'You’ve logged 1 change since this was written.'
			);
		});

		it('with a decision open, Refresh is the strong link at the line’s end, in its own form', () => {
			const body = html(review({ stale: staleNotice(3, true), nextWeek: OPEN }));
			const form = /<form[^>]*action="\?\/refresh"[\s\S]*?<\/form>/.exec(body)![0];
			expect(form).toMatch(/method="POST"/);
			expect(form).toMatch(/<input type="hidden" name="reviewId" value="review-2"/);
			expect(text(line(form))).toBe('You’ve logged 3 changes since this was written. Refresh it');
			const button = /<button[^>]*data-testid="review-refresh"[^>]*>/.exec(form)![0];
			expect(button).toMatch(/type="submit"/);
			expect(button).toMatch(/class="text-link[ "]/);
			expect(button).toMatch(/data-strong/);
			// The foot holds the decision's place, so there is no second Refresh.
			expect(body.match(/data-testid="review-refresh"/g)).toHaveLength(1);
		});

		it('decided: the line says it stays as it was, with no Refresh', () => {
			const body = html(review({ stale: staleNotice(1, false) }));
			expect(text(line(body))).toBe(
				'You’ve logged 1 change since this was written. You’ve decided on its changes, so it stays as it was.'
			);
			expect(body).not.toContain('review-refresh');
		});

		it('up to date: no line', () => {
			expect(html(review())).not.toContain('review-stale');
		});
	});

	it('keeps the counts below the facts, and sends the body as the markup the load rendered, after them', () => {
		const sent = render(WeeklyReview, {
			props: {
				review: review({ narration: WRITTEN, adherence: ADHERENCE }),
				served: '<section>the body</section>'
			}
		}).body;
		expect(sent).toMatch(
			/<div data-served(="")? style="display: contents">(<!--[^>]*-->)?<section>the body<\/section>/
		);
		const [facts, counts, served, writeUp] = [
			'data-testid="review-facts"',
			'data-testid="review-count-planned"',
			'the body',
			'data-testid="review-write-up"'
		].map((needle) => sent.indexOf(needle));
		expect(writeUp).toBeLessThan(facts!);
		expect(facts).toBeLessThan(counts!);
		expect(counts).toBeLessThan(served!);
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
