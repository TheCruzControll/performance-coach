/**
 * The weekly review as the server renders it (what a browser without JavaScript shows): the title
 * and the way back, the statement, the reading's frame, the facts as rows (Sessions says its
 * percentage to a screen reader, Records), an out-of-date review's line with Refresh in the foot or,
 * when the foot holds something else, at the line's end, the foot's one thing, the row to the week
 * in detail (every section is a page of its own: parts.test.ts), what next week came to as rows of
 * the facts, and the body (ReviewBody: next week's decision, NextWeek) as the markup the load sent,
 * its form posting as sent until its code takes it over, Ask for a new one disabled until then. The
 * e2e specs cover the browser.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { staleNotice, type NextWeekView, type WeeklyReviewData } from './load.ts';
import { nextWeekFact } from './next-week-facts.ts';
import { servedBody } from './review-body.ts';
import WeeklyReview from './WeeklyReview.svelte';

/** A review as the load builds it: its next week's facts come from its next week, unless given. */
const review = (parts: Partial<WeeklyReviewData> = {}): WeeklyReviewData => {
	const data = base(parts);
	return 'nextFact' in parts ? data : { ...data, nextFact: nextWeekFact(data.nextWeek) };
};

const base = (parts: Partial<WeeklyReviewData>): WeeklyReviewData => ({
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
	sections: [],
	stale: null,
	writeUp: null,
	nextWeek: null,
	nextFact: null,
	span: 'Monday 26 October to Sunday 1 November',
	detail: [{ part: 'sessions', name: 'Sessions', value: '5 of 6' }],
	parts: [],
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
	items: [
		{
			id: 'load:a',
			label: 'Bench press',
			before: '85 kg',
			after: '87.5 kg',
			why: 'Last week’s sets were easy',
			half: '86.25 kg',
			passed: null
		}
	],
	notProposed: [],
	link: null
};

const html = (data: WeeklyReviewData) => render(WeeklyReview, { props: { review: data } }).body;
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
			expect(list.match(/<li\b/g)).toHaveLength(4);
			expect(list.match(/<ul\b/g)).toHaveLength(1);
			// ListRow's rule: a row is last when its item is the list's last item.
			expect(list).not.toMatch(/<\/li>\s*<(div|section)\b/);
		});
	});

	describe('the week in detail', () => {
		const row = (body: string) =>
			/<a[^>]*data-testid="review-detail-row"[\s\S]*?<\/a>/.exec(body)?.[0];

		it('is a row after Records that opens its page, the same route with ?part=detail', () => {
			const body = html(review());
			const link = row(body)!;
			expect(link).toContain('href="/progress/reviews/w-2026-10-26?part=detail"');
			expect(text(link)).toBe('The week in detail');
			expect(body.indexOf('review-records')).toBeLessThan(body.indexOf('review-detail-row'));
		});

		it('is not drawn for a review written before M6, which has no detail', () => {
			expect(
				html(review({ legacy: true, detail: [], counts: null, sessions: null, records: null }))
			).not.toContain('review-detail-row');
		});

		it('takes the counts, the trends and every section off the review: they are pages now', async () => {
			const body = html(review({ adherence: ADHERENCE }));
			expect(body).not.toContain('review-count-');
			expect(body).not.toContain('Planned against completed');
			const sent = await servedBody({ review: review({ adherence: ADHERENCE }) });
			for (const gone of ['review-section', 'review-trend', 'What is really changing'])
				expect(sent).not.toContain(gone);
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
			expect(list.lastIndexOf('Talk it over')).toBeGreaterThan(list.indexOf('The week in detail'));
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

	it('sends the body as the markup the load rendered, after the facts', () => {
		const sent = render(WeeklyReview, {
			props: {
				review: review({ narration: WRITTEN, adherence: ADHERENCE }),
				served: '<section>the body</section>'
			}
		}).body;
		expect(sent).toMatch(
			/<div data-served(="")? style="display: contents">(<!--[^>]*-->)?<section>the body<\/section>/
		);
		const [facts, served, writeUp] = [
			'data-testid="review-facts"',
			'the body',
			'data-testid="review-write-up"'
		].map((needle) => sent.indexOf(needle));
		expect(writeUp).toBeLessThan(facts!);
		expect(facts).toBeLessThan(served!);
		expect(html(review())).not.toContain('data-served');
	});

	describe('what next week came to, as rows of the facts', () => {
		const card = (parts: Partial<NextWeekView>): NextWeekView => ({
			...{ state: 'applied', title: 'Next week updated', words: null, items: [] },
			...{ notProposed: [], link: null },
			...parts
		});
		const facts = (nextWeek: NextWeekView) =>
			/<ul[^>]*data-testid="review-facts"[\s\S]*?<\/ul>/.exec(html(review({ nextWeek })))![0];
		const rowNames = (list: string) =>
			[...list.matchAll(/<li\b[\s\S]*?<\/li>/g)].map((m) => text(m[0]));

		it('applied: Next week and the version, then the link to it in the plan, before the week in detail', () => {
			const list = facts(
				card({
					version: 4,
					link: { href: '/train/history/4', label: 'See version 4 in History' }
				})
			);
			expect(rowNames(list)).toEqual([
				'Sessions 5 of 6',
				'Records Squat and bench press',
				'Next week Changed, version 4',
				'See it in your plan',
				'The week in detail'
			]);
			const next = /<li[^>]*data-testid="review-next-week"[^>]*>/.exec(list)![0];
			expect(next).toContain('data-state="applied"');
			expect(list).toMatch(/<a[^>]*href="\/train\/history\/4"[^>]*data-testid="review-next-link"/);
			// One row to a list item, in one list.
			expect(list.match(/<ul\b/g)).toHaveLength(1);
		});

		it.each([
			['no_ops', {}, 'Stays as planned'],
			['rejected', { note: null }, 'Kept as planned'],
			['waiting', {}, 'Being applied'],
			['superseded', {}, 'Your plan changed since'],
			['all_past', {}, 'Too late to change'],
			['late', {}, 'Too late to change'],
			['boundary', {}, 'A new block starts'],
			['no_program', {}, 'No program yet'],
			['late_deload', {}, 'Too late to deload'],
			['superseded_deload', {}, 'Out of date']
		] as const)('%s: the row says %s', (state, more, value) => {
			const list = facts(card({ state, ...more }));
			expect(text(/<li[^>]*data-testid="review-next-week"[\s\S]*?<\/li>/.exec(list)![0])).toBe(
				`Next week ${value}`
			);
		});

		it('rejected with a reason says it; the words after it are lines, not rows that open anything', () => {
			const list = facts(card({ state: 'rejected', note: 'A race this weekend' }));
			expect(list).toMatch(
				/<p[^>]*data-testid="review-next-words"[^>]*>You said: “A race this weekend”<\/p>/
			);
			expect(facts(card({ state: 'rejected', note: null }))).not.toContain('review-next-words');
			const late = facts(card({ state: 'late', words: 'It came after next week ended.' }));
			expect(late).toContain('It came after next week ended.');
			expect(facts(card({ state: 'superseded' }))).toContain(
				'Its changes were for your plan as it was, so none were applied.'
			);
		});

		it('a block starting and no program lead on: the cycle review, and the build, as rows', () => {
			const boundary = facts(
				card({
					state: 'boundary',
					link: { href: '/progress/reviews', label: 'Open your cycle review' }
				})
			);
			const link = /<a[^>]*data-testid="review-next-link"[^>]*>/.exec(boundary)![0];
			expect(link).toContain('href="/progress/reviews"');
			// A link into Reviews writes on load: it is never preloaded.
			expect(link).toContain('data-sveltekit-preload-data="off"');
			expect(text(boundary)).toContain('Open your cycle review');
			const build = facts(
				card({ state: 'no_program', link: { href: '/today', label: 'Build my program' } })
			);
			expect(build).toMatch(/<a[^>]*href="\/today"[^>]*data-testid="review-next-link"/);
			expect(text(build)).toContain('Build my program');
		});

		it('changes the rules found and could not propose are static muted rows after it', () => {
			const list = facts(
				card({
					state: 'no_ops',
					notProposed: [{ id: 'x', label: 'Long run', words: 'No room in the week' }]
				})
			);
			const row =
				/<li>(?:(?!<li)[\s\S])*?data-testid="review-next-not-proposed"[\s\S]*?<\/li>/.exec(
					list
				)![0];
			expect(text(row)).toBe('Long run No room in the week');
			expect(row).not.toMatch(/<a |<button/);
		});

		it('a decision still to make is not a row: its section stands in its place', () => {
			const list = facts(OPEN);
			expect(list).not.toContain('review-next-week');
			expect(rowNames(list)).not.toContain('Next week');
		});
	});

	describe('next week’s decision (NextWeek), as the markup the load sends', () => {
		const item = (id: string, parts: Partial<NextWeekView['items'][number]> = {}) => ({
			...{ id, label: `Change ${id}`, before: '85 kg', after: '87.5 kg', why: `Why ${id}` },
			...{ half: null, passed: null },
			...parts
		});
		const card = (parts: Partial<NextWeekView>): NextWeekView => ({
			...{ state: 'partly_past', title: 'Some sessions have passed — apply the rest?' },
			...{ words: null, items: [], notProposed: [], link: null },
			...parts
		});
		const sentOf = (nextWeek: NextWeekView) => servedBody({ review: review({ nextWeek }) });
		/** A button's opening tag, by its test id, wherever its attributes fall. */
		const button = (body: string, testId: string) =>
			new RegExp(`<button(?=[^>]*data-testid="${testId}")[^>]*>`).exec(body)?.[0] ?? '';
		const formOf = (body: string) =>
			/<form[^>]*id="next-week"[\s\S]*?<\/form>/.exec(body)?.[0] ?? '';

		it('posts the changes ahead, each taken as sent; a passed one is a static row that posts nothing', async () => {
			const items = [
				item('load:a', { passed: 'Monday has passed', half: '86.25 kg' }),
				item('load:b', { half: '86.25 kg' })
			];
			const sent = await sentOf(card({ items }));
			const form = formOf(sent);
			expect(form).toMatch(/method="POST"/);
			expect(form).toMatch(/action="\?\/decide"/);
			expect(form).toMatch(/<input type="hidden" name="reviewId" value="review-2"/);
			expect(form).toMatch(/<input type="hidden" name="item" value="load:b"/);
			expect(form).not.toContain('value="load:a"');
			// Taken as proposed: no choice is posted for it.
			expect(form).not.toMatch(/type="hidden" name="choice:load:b"/);
			const [passed, ahead] = form.split('data-testid="review-next-item"').slice(1);
			expect(text(passed!)).toContain('Change load:a');
			expect(text(passed!)).toContain('Monday has passed');
			expect(passed).not.toMatch(/<button/);
			expect(text(ahead!)).toContain('Change load:b 85 kg to 87.5 kg');
			expect(ahead).toMatch(/<button[^>]*aria-haspopup="dialog"/);
		});

		it('is a list named by its label, one change to a row, and says how many are still ahead', async () => {
			const items = [item('load:a', { passed: 'Monday has passed' }), item('load:b')];
			const sent = await sentOf(card({ items }));
			expect(sent).toMatch(/<p id="next-label"[^>]*>For next week<\/p>/);
			expect(sent).toMatch(/<ul[^>]*aria-labelledby="next-label"/);
			expect(sent).toMatch(/data-testid="review-next-week"[^>]*data-state="partly_past"/);
			expect(text(sent)).toContain('1 of 2 changes are still ahead');
		});

		it('without JavaScript each change ahead has three radios: take it, half a step, leave it', async () => {
			const sent = await sentOf(card({ items: [item('load:b', { half: '86.25 kg' })] }));
			const radios = [...sent.matchAll(/<input[^>]*type="radio"[^>]*>/g)].map((m) => m[0]);
			expect(radios).toHaveLength(3);
			expect(radios.map((r) => /value="([^"]*)"/.exec(r)![1])).toEqual([
				'proposed',
				'half_step',
				'leave'
			]);
			for (const radio of radios) expect(radio).toContain('name="choice:load:b"');
			expect(radios[0]).toContain('checked');
			expect(radios[2]).not.toContain('checked');
			expect(sent).toContain('Go to 87.5 kg');
			expect(sent).toContain('Half step, 86.25 kg');
			expect(sent).toContain('Leave it at 85 kg');
		});

		it('the foot: Change next week, and Keep next week as planned under it, both post as sent', async () => {
			const sent = await sentOf(card({ items: [item('load:b')] }));
			const form = formOf(sent);
			expect(button(form, 'review-next-generate')).toMatch(/type="submit"/);
			expect(button(form, 'review-next-generate')).not.toMatch(/\bdisabled\b/);
			expect(text(form)).toContain('Change next week');
			expect(button(form, 'review-next-keep')).toMatch(/formaction="\?\/keep"/);
			expect(button(form, 'review-next-keep')).not.toMatch(/\bdisabled\b/);
			expect(text(form)).toContain('Keep next week as planned');
			// The foot is inside the form: the buttons need no `form` attribute, and stand at the review's foot.
			expect(form).toMatch(/<div class="foot"[^>]*data-foot="button"/);
			// The view alone holds none of it: its code is the body's, loaded after hydration.
			expect(html(review({ nextWeek: card({ items: [item('load:b')] }) }))).not.toContain(
				'review-next-generate'
			);
		});

		it('a deload is accepted whole: Accept the deload and Keep the plan, its signals and its changes', async () => {
			const deload = {
				evidence: ['RPE crept up'],
				rows: [{ label: 'Sets', before: '4', after: '3', date: null }],
				more: '2 more changes not listed',
				lines: ['Sets ease']
			};
			const nextWeek = card({
				state: 'deload',
				title: 'Next week becomes a deload week',
				items: [],
				deload
			});
			const sent = await sentOf(nextWeek);
			const form = formOf(sent);
			expect(form).toMatch(/<input type="hidden" name="accept" value="deload"/);
			expect(form).not.toContain('name="item"');
			expect(form).toMatch(/<h3[^>]*>Next week becomes a deload week<\/h3>/);
			expect(form).toMatch(/data-testid="review-next-evidence"/);
			expect(form).toMatch(/data-layout="page"/);
			expect(text(form)).toContain('2 more changes not listed');
			expect(button(form, 'review-next-accept')).toMatch(/type="submit"/);
			expect(text(form)).toContain('Accept the deload');
			expect(button(form, 'review-next-keep')).toMatch(/formaction="\?\/keep"/);
			expect(text(form)).toContain('Keep the plan');
		});

		it('a stale or late deload: Ask for a new one is the coach’s own row, disabled until its code runs', async () => {
			const deload = { evidence: [], rows: [], more: null, lines: ['Sets ease'] };
			const nextWeek = card({
				state: 'late_deload',
				title: 'Week of 2 Nov becomes a deload week',
				words: 'No session is left in that week',
				deload
			});
			const sent = await sentOf(nextWeek);
			expect(sent).not.toContain('<form');
			const row = /<[^>]*data-testid="review-next-propose-again"[^>]*>/.exec(sent)![0];
			expect(row).toContain('aria-disabled="true"');
			expect(text(sent)).toContain('Ask for a new one');
			expect(sent).toMatch(/role="status"[^>]*data-testid="review-next-status"/);
			// The Next week row says it, in the facts.
			expect(
				text(/<ul[^>]*review-facts[\s\S]*?<\/ul>/.exec(html(review({ nextWeek })))![0])
			).toContain('Next week Too late to deload');
		});

		it('nothing to decide has no body at all', async () => {
			expect(text(await sentOf(card({ state: 'no_ops' })))).toBe('');
			expect(text(await servedBody({ review: review() }))).toBe('');
		});
	});
});
