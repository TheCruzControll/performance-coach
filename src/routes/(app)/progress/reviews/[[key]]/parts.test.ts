/**
 * The pages of a weekly or a block review as the server renders them (what a browser without JavaScript
 * shows; spec v2/17 section 9): the week in detail with a line for each section, Sessions with its
 * counts as rows, Trends with a row for each trend and its method under a disclosure, and a section
 * with its statement, its items, their figures and the chart's table twin under 'See the numbers'.
 * No chart is drawn. The words are review-words.ts's (review-words.test.ts); the e2e specs cover
 * the browser.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import { cycleReviewData, type CycleReviewData } from './cycle-data.ts';
import { CURL, FINDINGS, PLANNED, PREVIEW, SNAPSHOT, view } from './cycle-fixtures.ts';
import type { WeeklyReviewData } from './load.ts';
import { nextCycleView } from './next-cycle-data.ts';
import Parts from './Parts.svelte';
import WhatChanges from './WhatChanges.svelte';
import { backOf, detailLabel, NO_CHOICES, type Choices } from './review-links.ts';
import type { SectionView } from './sections.ts';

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
		},
		{
			id: 'fatigue',
			label: 'Fatigue',
			words: '2 signals this week',
			figures: [],
			reasons: ['Sleep was short', 'Soreness was high']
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
		}
	}
};

const MUAY: SectionView = {
	id: 'muay_thai',
	title: 'Muay Thai',
	verdict: { level: 'neutral', words: 'Muay Thai load: 2 sessions, 1 hard (RPE 8 or more)' },
	items: [],
	chart: null
};

const review = (parts: Partial<WeeklyReviewData> = {}): WeeklyReviewData => ({
	kind: 'weekly',
	id: 'review-2',
	key: 'w-2026-10-26',
	weekStartsOn: '2026-10-26',
	title: 'Week of 26 October',
	dates: 'Mon 26 Oct – Sun 1 Nov',
	span: 'Monday 26 October to Sunday 1 November',
	summary: 'A solid week.',
	legacy: false,
	statement: 'Five of six sessions done',
	counts: { completed: 5, planned: 6 },
	sessions: '5 of 6',
	records: 'None this week',
	adherence: {
		pct: 83.3,
		text: '83%',
		level: 'good',
		words: '5 of 6 sessions done · On plan',
		counts: [
			{ label: 'Planned', value: 6, words: '6 sessions' },
			{ label: 'Completed', value: 5, words: '5 sessions' },
			{ label: 'Skipped', value: 1, words: '1 session' },
			{ label: 'Missed', value: 0, words: '0 sessions' }
		]
	},
	trends: [
		{
			id: 'verdicts:e1rm:bench',
			label: 'Bench press estimated 1RM',
			verdict: { verdict: 'real_trend', direction: 'up', good: true },
			word: 'up',
			words: 'Trending up, improving',
			change: 'Up 5 kg so far',
			context: {
				period: 'Trend over the last 9 weeks',
				good: 'Good is a real rise',
				method: 'Best set of the week, estimated',
				caveat: 'An estimate, not a test'
			}
		},
		{
			id: 'verdicts:tonnage',
			label: 'Weekly tonnage',
			verdict: { verdict: 'normal_variation' },
			word: 'steady',
			words: 'Within normal variation',
			change: null,
			context: {
				period: 'This week',
				good: 'More is better',
				method: 'Sets × reps × load',
				caveat: null
			}
		}
	],
	notes: [],
	sections: [RPE, MUAY],
	stale: null,
	writeUp: null,
	nextWeek: null,
	nextFact: null,
	detail: [
		{ part: 'sessions', name: 'Sessions', value: '5 of 6' },
		{ part: 'trends', name: 'Trends', value: '1 up, 1 steady' },
		{ part: 'rpe', name: 'Effort', value: 'Bench press felt easier' },
		{ part: 'muay-thai', name: 'Muay Thai', value: '2 classes, 1 hard' }
	],
	parts: [
		{ id: 'detail', title: 'The week in detail', statement: 'The week', lead: null },
		{ id: 'sessions', title: 'Sessions', statement: 'Five of six sessions done', lead: null },
		{ id: 'trends', title: 'Trends', statement: '1 up, 1 steady', lead: null },
		{ id: 'rpe', title: 'Effort', statement: 'Bench press felt easier', lead: 'Felt easier' },
		{ id: 'muay-thai', title: 'Muay Thai', statement: '2 classes, 1 hard', lead: null }
	],
	...parts
});

const html = (
	part: string,
	data: WeeklyReviewData | CycleReviewData = review(),
	choices?: Choices
) => render(part === 'next' ? WhatChanges : Parts, { props: { review: data, part, choices } }).body;
const text = (fragment: string) =>
	fragment
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();
const tagOf = (body: string, testId: string) =>
	new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`).exec(body)?.[0] ?? '';
const all = (body: string, testId: string) =>
	[...body.matchAll(new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`, 'g'))].map((m) => m[0]);

describe('the week in detail', () => {
	const body = html('detail');

	it('is titled “The week”, with the days it spans, and its h2 is where the page puts the focus', () => {
		expect(body).toMatch(/<h2 id="part-title" class="[^"]*" tabindex="-1">The week<\/h2>/);
		expect(text(/<p class="subline[^>]*>[\s\S]*?<\/p>/.exec(body)![0])).toBe(
			'Monday 26 October to Sunday 1 November'
		);
		expect(tagOf(body, 'review-part')).toContain('data-part="detail"');
		expect(tagOf(body, 'review-part')).toContain('aria-labelledby="part-title"');
	});

	it('goes back to the review', () => {
		const back = tagOf(body, 'part-back');
		expect(back).toContain('href="/progress/reviews/w-2026-10-26"');
		expect(text(/<a[^>]*data-testid="part-back"[\s\S]*?<\/a>/.exec(body)![0])).toBe('Review');
	});

	it('has a line for each section, in order, each a link to its page with its value', () => {
		const lines = [...body.matchAll(/<li[^>]*data-testid="detail-line"[\s\S]*?<\/li>/g)].map(
			(m) => m[0]
		);
		expect(lines.map((li) => /href="([^"]*)"/.exec(li)![1])).toEqual([
			'/progress/reviews/w-2026-10-26?part=sessions',
			'/progress/reviews/w-2026-10-26?part=trends',
			'/progress/reviews/w-2026-10-26?part=rpe',
			'/progress/reviews/w-2026-10-26?part=muay-thai'
		]);
		expect(lines.map((li) => /data-part="([^"]*)"/.exec(li)![1])).toEqual([
			'sessions',
			'trends',
			'rpe',
			'muay-thai'
		]);
		expect(lines.map(text)).toEqual([
			'Sessions 5 of 6',
			'Trends 1 up, 1 steady',
			'Effort Bench press felt easier',
			'Muay Thai 2 classes, 1 hard'
		]);
	});

	it('is one list of rows, each a list item, so every row but the last has its hairline', () => {
		const list = /<ul[^>]*data-testid="detail-lines"[\s\S]*?<\/ul>/.exec(body)![0];
		expect(list.match(/<li\b/g)).toHaveLength(4);
		expect(list.match(/<ul\b/g)).toHaveLength(1);
		expect(list).not.toMatch(/<\/li>\s*<(div|section)\b/);
	});
});

describe('Sessions', () => {
	const body = html('sessions');

	it('says its statement, then planned, completed, skipped and missed as rows with their values', () => {
		expect(body).toMatch(/<h2 id="part-title"[^>]*tabindex="-1">Five of six sessions done<\/h2>/);
		for (const [label, value, words] of [
			['planned', '6', '6 sessions'],
			['completed', '5', '5 sessions'],
			['skipped', '1', '1 session'],
			['missed', '0', '0 sessions']
		] as const) {
			const tag = tagOf(body, `review-count-${label}`);
			expect(tag, label).toContain(`data-value="${value}"`);
			const row = new RegExp(`<li[^>]*data-testid="review-count-${label}"[\\s\\S]*?</li>`).exec(
				body
			)![0];
			expect(text(row)).toBe(`${label[0]!.toUpperCase()}${label.slice(1)} ${words}`);
			expect(row).not.toMatch(/<a |<button/);
		}
		expect(text(/<p[^>]*data-testid="review-adherence-words"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
			'5 of 6 sessions done · On plan'
		);
	});

	it('goes back to the week, not the review', () => {
		expect(tagOf(body, 'part-back')).toContain('href="/progress/reviews/w-2026-10-26?part=detail"');
		expect(text(/<a[^>]*data-testid="part-back"[\s\S]*?<\/a>/.exec(body)![0])).toBe('The week');
	});
});

describe('Trends', () => {
	const body = html('trends');

	it('a row for each trend: its word, its words and the change, and no chart', () => {
		expect(body).toMatch(/<h2 id="part-title"[^>]*tabindex="-1">1 up, 1 steady<\/h2>/);
		const trends = all(body, 'review-trend');
		expect(trends.map((tag) => /data-id="([^"]*)"/.exec(tag)![1])).toEqual([
			'verdicts:e1rm:bench',
			'verdicts:tonnage'
		]);
		const first = /<li[^>]*data-testid="review-trend"[\s\S]*?<\/li>/.exec(body)![0];
		expect(text(/<span[^>]*data-testid="verdict"[\s\S]*?<\/span>/.exec(first)![0])).toBe('up');
		expect(text(/<p[^>]*data-testid="trend-words"[\s\S]*?<\/p>/.exec(first)![0])).toBe(
			'Trending up, improving · Up 5 kg so far'
		);
		expect(body).not.toMatch(/data-testid="(diverging|range|line)-chart"/);
	});

	it('works each out under “How it’s worked out”: period, what counts as good, method, caveat', () => {
		const method = /<details[^>]*data-testid="trend-method"[\s\S]*?<\/details>/.exec(body)![0];
		expect(method).not.toMatch(/\bopen\b/);
		expect(text(/<summary[\s\S]*?<\/summary>/.exec(method)![0])).toBe('How it’s worked out');
		const bench = method.slice(method.indexOf('Bench press estimated 1RM'));
		expect(text(bench.slice(0, bench.indexOf('Weekly tonnage')))).toBe(
			'Bench press estimated 1RM Period Trend over the last 9 weeks What counts as good Good is a real rise How it’s worked out Best set of the week, estimated Caveat An estimate, not a test'
		);
		// No caveat, no Caveat line.
		expect(text(method.slice(method.indexOf('Weekly tonnage')))).not.toContain('Caveat');
	});

	it('a baseline week’s note is a paragraph under the statement', () => {
		const baseline = html(
			'trends',
			review({
				trends: [],
				notes: [
					{ id: 'verdicts:baseline', label: 'Baseline established', words: 'A starting point' }
				]
			})
		);
		expect(text(/<p[^>]*data-testid="review-note"[\s\S]*?<\/p>/.exec(baseline)![0])).toBe(
			'A starting point'
		);
		expect(baseline).not.toContain('trend-method');
	});
});

describe('a section', () => {
	const body = html('rpe');

	it('is its statement, what the verdict adds, then each item; its level is on the statement', () => {
		const statement = tagOf(body, 'section-verdict');
		expect(statement).toContain('data-level="watch"');
		expect(statement).toContain('id="part-title"');
		expect(body).toMatch(/data-testid="section-verdict"[^>]*>\s*Bench press felt easier\s*<\/h2>/);
		expect(text(/<p[^>]*data-testid="section-words"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
			'Felt easier'
		);
		expect(tagOf(body, 'review-section')).toContain('data-section="rpe"');
		expect(tagOf(body, 'review-section')).toContain('data-part="rpe"');
		expect(all(body, 'review-item').map((tag) => /data-id="([^"]*)"/.exec(tag)![1])).toEqual([
			'rpe:average',
			'fatigue'
		]);
	});

	it('an item is its label, its first figure, its words, its reasons and every figure with its value', () => {
		const average = /<li[^>]*data-id="rpe:average"[\s\S]*?<\/li>/.exec(body)![0];
		expect(text(average)).toBe('Average RPE RPE 7.8 About right Mean RPE 7.8');
		expect(average).toMatch(
			/data-label="Mean"[^>]*data-value="7.8"|data-value="7.8"[^>]*data-label="Mean"/
		);
		expect(text(/<p[^>]*data-testid="item-words"[\s\S]*?<\/p>/.exec(average)![0])).toBe(
			'About right'
		);
		const fatigue = body.slice(body.indexOf('data-id="fatigue"'));
		const reasons = /<ul class="reasons[\s\S]*?<\/ul>/.exec(fatigue)![0];
		expect([...reasons.matchAll(/<li>([^<]*)<\/li>/g)].map((m) => m[1])).toEqual([
			'Sleep was short',
			'Soreness was high'
		]);
		expect(fatigue).not.toContain('<dl');
	});

	it('puts the chart’s numbers under “See the numbers”, and draws no chart', () => {
		const numbers = /<details[^>]*data-testid="chart-table"[\s\S]*?<\/details>/.exec(body)![0];
		expect(text(/<summary[\s\S]*?<\/summary>/.exec(numbers)![0])).toBe('See the numbers');
		expect(numbers).not.toMatch(/\bopen\b/);
		expect(numbers).toMatch(/Bench press[\s\S]*?>7<[\s\S]*?Easier/);
		expect(body).not.toContain('<figure');
		expect(body).not.toContain('Show as table');
	});

	it('goes back to the week; a section with no items or numbers has just its statement', () => {
		expect(tagOf(body, 'part-back')).toContain('href="/progress/reviews/w-2026-10-26?part=detail"');
		const thai = html('muay-thai');
		expect(tagOf(thai, 'review-section')).toContain('data-section="muay_thai"');
		expect(thai).not.toContain('review-item');
		expect(thai).not.toContain('chart-table');
		expect(thai).not.toContain('section-words');
	});
});

describe('the way back from a page', () => {
	it('the detail leads to the review; every other page to the detail, by the week’s or the block’s name', () => {
		expect(backOf('w-2026-10-26', 'detail')).toEqual({
			href: '/progress/reviews/w-2026-10-26',
			label: 'Review'
		});
		expect(backOf('w-2026-10-26', 'rpe')).toEqual({
			href: '/progress/reviews/w-2026-10-26?part=detail',
			label: 'The week'
		});
		expect(backOf('c-1', 'goals', 'Base').label).toBe('Base');
		// What changes leads back to the review, as the detail does.
		expect(backOf('c-1', 'next', 'Base')).toEqual({
			href: '/progress/reviews/c-1',
			label: 'Review'
		});
		// The owner's picks go with the way back, so leaving a page does not lose them.
		const picks: Choices = { keep: ['curl'], deload: 'none' };
		expect(backOf('c-1', 'next', 'Base', picks).href).toBe(
			'/progress/reviews/c-1?keep=curl&deload=none'
		);
		expect(backOf('c-1', 'goals', 'Base', picks).href).toBe(
			'/progress/reviews/c-1?part=detail&keep=curl&deload=none'
		);
		expect(backOf('c-1', 'goals', 'Base', NO_CHOICES).href).toBe(
			'/progress/reviews/c-1?part=detail'
		);
		expect(detailLabel(review())).toBe('The week');
		expect(detailLabel(block())).toBe('Base');
		expect(detailLabel({ kind: 'cycle', name: null, title: 'Block of 5 October' })).toBe(
			'Block of 5 October'
		);
	});
});

// ---- A block's pages, over what cycleReviewData builds --------------------------------------------

const TODAY = '2026-11-23';
const OPEN = view({ previews: [PREVIEW], decision: { state: 'undecided', proposalId: 'p' } });

/** A block review as the load builds it, its next block's card from its view. */
function block(shown: ReturnType<typeof view> = OPEN): CycleReviewData {
	const next = nextCycleView(shown, { today: TODAY, programStartsOn: null });
	return cycleReviewData(shown, [], { next, today: TODAY });
}
const KEY = `/progress/reviews/${block().key}`;

describe('the block in detail', () => {
	const data = block();
	const body = html('detail', data);

	it('is titled with the block, with the weeks it spans; its h2 is where the page puts the focus', () => {
		expect(body).toMatch(/<h2 id="part-title" class="[^"]*" tabindex="-1">Base<\/h2>/);
		expect(text(/<p class="subline[^>]*>[\s\S]*?<\/p>/.exec(body)![0])).toBe(data.span);
		expect(tagOf(body, 'review-part')).toContain('data-part="detail"');
		expect(tagOf(body, 'part-back')).toContain(`href="${KEY}"`);
		expect(text(/<a[^>]*data-testid="part-back"[\s\S]*?<\/a>/.exec(body)![0])).toBe('Review');
	});

	it('has a line for each section, in order, each a link to its page with its value', () => {
		const lines = [...body.matchAll(/<li[^>]*data-testid="detail-line"[\s\S]*?<\/li>/g)].map(
			(m) => m[0]
		);
		expect(lines.map((li) => /href="([^"]*)"/.exec(li)![1])).toEqual(
			data.detail.map((l) => `${KEY}?part=${l.part}`)
		);
		expect(lines.map(text)).toEqual(
			data.detail.map((l) => `${l.name} ${l.value}`.replace(/\s+/g, ' '))
		);
		// Seven sections and Sessions: the block's rows, none a chart.
		expect(data.detail.map((l) => l.name)).toEqual([
			'Sessions',
			'Goals',
			'Strength',
			'Running',
			'Fatigue',
			'Hard sets',
			'Exercises',
			'Easier week'
		]);
		const list = /<ul[^>]*data-testid="detail-lines"[\s\S]*?<\/ul>/.exec(body)![0];
		expect(list.match(/<ul\b/g)).toHaveLength(1);
		expect(list).not.toMatch(/<\/li>\s*<(div|section)\b/);
	});
});

describe('the block in detail, with the owner’s picks', () => {
	it('every line and the way back carry them, so a page does not lose what was kept', () => {
		const body = html('detail', block(), { keep: [CURL], deload: 'none' });
		const hrefs = [...body.matchAll(/<li[^>]*data-testid="detail-line"[\s\S]*?<\/li>/g)].map(
			(m) => /href="([^"]*)"/.exec(m[0])![1]
		);
		expect(hrefs).not.toHaveLength(0);
		for (const href of hrefs)
			expect(href).toMatch(new RegExp(`\\?part=[a-z-]+&amp;keep=${CURL}&amp;deload=none$`));
		expect(tagOf(body, 'part-back')).toContain(`href="${KEY}?keep=${CURL}&amp;deload=none"`);
	});
});

describe('a block’s Sessions', () => {
	const data = block();
	const body = html('sessions', data);

	it('says its statement in the block, then each count as a row with its value', () => {
		const words = data.parts.find((p) => p.id === 'sessions')!.statement;
		expect(words).toMatch(/ in Base$/);
		expect(body).toMatch(new RegExp(`<h2 id="part-title"[^>]*tabindex="-1">${words}</h2>`));
		for (const count of data.adherence!.counts) {
			const label = count.label.toLowerCase();
			expect(tagOf(body, `review-count-${label}`)).toContain(`data-value="${count.value}"`);
		}
		expect(text(/<p[^>]*data-testid="review-adherence-words"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
			data.adherence!.words
		);
	});

	it('goes back to the block, not the review', () => {
		expect(tagOf(body, 'part-back')).toContain(`href="${KEY}?part=detail"`);
		expect(text(/<a[^>]*data-testid="part-back"[\s\S]*?<\/a>/.exec(body)![0])).toBe('Base');
	});
});

describe('Goals, as the block review sees them', () => {
	it('its statement, then a static row for each goal with where it stands', () => {
		const data = block();
		const body = html('goals', data);
		expect(tagOf(body, 'review-section')).toContain('data-section="goals"');
		expect(body).toMatch(
			new RegExp(`data-testid="section-verdict"[^>]*>\\s*${data.goals!.statement}\\s*</h2>`)
		);
		const rows = [...body.matchAll(/<li[^>]*data-testid="review-item"[\s\S]*?<\/li>/g)].map(
			(m) => m[0]
		);
		expect(rows.map(text)).toEqual(data.goals!.rows.map((r) => `${r.label} ${r.value}`));
		for (const row of rows) expect(row).not.toMatch(/<a |<button/);
		expect(tagOf(body, 'part-back')).toContain(`href="${KEY}?part=detail"`);
	});

	it('a goal behind is a strong row, and the first behind is the lead', () => {
		const goal = {
			id: 'goals:g1:hypertrophy',
			section: 'goals',
			label: 'Bigger legs',
			figures: [],
			verdict: { level: 'watch', words: 'Hard sets within range in 1 of 4 group-weeks' },
			window: null,
			metricId: null,
			sources: []
		};
		const behind = {
			...SNAPSHOT,
			brief: {
				...SNAPSHOT.brief,
				findings: [...FINDINGS.filter((f) => !f.id.startsWith('goals:')), goal]
			}
		};
		const data = cycleReviewData(view({ snapshot: behind as never }), [], { today: TODAY });
		const body = html('goals', data);
		expect(body).toContain('data-strong');
		expect(text(/<p[^>]*data-testid="section-words"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
			'Hard sets within range in 1 of 4 group-weeks'
		);
	});

	it('with none, says where to set one, in a row to Profile’s goals', () => {
		const none = { ...SNAPSHOT, brief: { ...SNAPSHOT.brief, findings: [] } };
		const data = cycleReviewData(view({ snapshot: none as never }), [], { today: TODAY });
		const body = html('goals', data);
		expect(text(/<p[^>]*data-testid="section-words"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
			'Set one in Profile to see its progress here'
		);
		expect(body).toMatch(/<a[^>]*href="\/profile\/goals"/);
	});
});

describe('Exercises to keep or swap', () => {
	const data = block();
	const body = html('effectiveness', data);
	const rowsOf = (page: string) =>
		[...page.matchAll(/<li[^>]*data-exercise="[^"]*"[\s\S]*?<\/li>/g)].map((m) => m[0]);
	const taps = (page: string) => page.match(/Tap (it|one) to keep it anyway/);

	it('its statement, then the swaps first and the rest: a swap is a tap while the next block is to decide', () => {
		expect(body).toMatch(
			new RegExp(`data-testid="section-verdict"[^>]*>\\s*${data.exercises!.statement}\\s*</h2>`)
		);
		const rows = rowsOf(body);
		expect(rows.map(text)).toEqual(data.exercises!.rows.map((r) => `${r.name} ${r.value}`));
		// The swap keeps no exercise yet: a link to this page with the exercise kept, replacing the
		// entry in history and without scrolling.
		expect(rows[0]).toContain('data-testid="next-cycle-keep"');
		expect(rows[0]).toContain(`data-exercise="${CURL}"`);
		expect(rows[0]).toContain('data-sveltekit-replacestate');
		expect(rows[0]).toContain('data-sveltekit-reset="false"');
		expect(rows[0]).toContain(`href="${KEY}?part=effectiveness&amp;keep=${CURL}"`);
		expect(rows[0]).toContain('data-strong');
		// The lift that stays is a fact.
		expect(rows[1]).toContain('data-testid="review-item"');
		expect(rows[1]).not.toMatch(/<a |<button/);
		expect(text(/<p[^>]*data-testid="section-words"[\s\S]*?<\/p>/.exec(body)![0])).toBe(
			data.exercises!.lead
		);
		expect(data.exercises!.lead).toMatch(/Tap it to keep it anyway$/);
	});

	it('an exercise kept says so, in 400, and a tap lets it rotate again; the others’ picks stay', () => {
		const kept = rowsOf(html('effectiveness', data, { keep: [CURL], deload: 'first' }))[0]!;
		expect(text(kept)).toBe('Curl Stays, your pick');
		expect(kept).not.toContain('data-strong');
		expect(kept).toContain('data-kept');
		// Tapped again, it is no longer kept: the deload pick is still in the URL.
		expect(kept).toContain(`href="${KEY}?part=effectiveness&amp;deload=first"`);
	});

	it('once the next block is decided, or with none, a swap is a fact and nothing says to tap', () => {
		for (const decided of [
			block(
				view({ decision: { state: 'applied', proposalId: 'p', versionId: 'v', versionNumber: 2 } })
			),
			block(view())
		]) {
			const page = html('effectiveness', decided);
			const rows = rowsOf(page);
			expect(rows.map(text)).toEqual(decided.exercises!.rows.map((r) => `${r.name} ${r.value}`));
			for (const row of rows) expect(row).not.toMatch(/<a |<button/);
			expect(page).not.toContain('next-cycle-keep');
			expect(taps(page)).toBeNull();
		}
	});

	it('the effectiveness table is under “See the numbers”, in words: how it did, then the next block', () => {
		const numbers = /<details[^>]*data-testid="chart-table"[\s\S]*?<\/details>/.exec(body)![0];
		expect(text(/<summary[\s\S]*?<\/summary>/.exec(numbers)![0])).toBe('See the numbers');
		expect(numbers).toMatch(/How it did[\s\S]*?Next block/);
		expect(numbers).toMatch(/Curl[\s\S]*?Held[\s\S]*?Rotate/);
		expect(numbers).not.toMatch(/\bopen\b/);
	});
});

describe('What changes next block', () => {
	const proposal = {
		id: 'head',
		revisionOf: null,
		decisionNote: null,
		rows: [
			{ label: 'Next block', after: 'Intensification, 4 weeks' },
			{ label: 'Targets', after: 'RPE cap 8, volume ×1' },
			{ label: 'Running', after: '20 km a week' }
		]
	};
	const undecided = { decision: { state: 'undecided', proposalId: 'p' } } as const;
	const data = block(view({ ...undecided, previews: [PLANNED], proposal } as never));
	const plan = data.next!.plan!;
	const body = html('next', data);
	const rows = (page: string, id: string) =>
		[...page.matchAll(new RegExp(`<li[^>]*data-testid="${id}"[\\s\\S]*?</li>`, 'g'))].map(
			(m) => m[0]
		);

	it('is the block’s name and how long it is and when it starts, and goes back to the review', () => {
		expect(body).toMatch(/<h2 id="part-title" class="[^"]*" tabindex="-1">Build<\/h2>/);
		expect(text(/<p class="subline[^>]*>[\s\S]*?<\/p>/.exec(body)![0])).toBe(plan.subline);
		expect(tagOf(body, 'next-cycle-preview')).toContain('data-part="next"');
		expect(tagOf(body, 'next-cycle-preview')).toContain('aria-labelledby="part-title"');
		const back = tagOf(body, 'part-back');
		expect(back).toContain(`href="${KEY}"`);
		expect(text(/<a[^>]*data-testid="part-back"[\s\S]*?<\/a>/.exec(body)![0])).toBe('Review');
	});

	it('each significant change is a row that opens its why, closed; its figure is what follows the colon', () => {
		const changes = rows(body, 'next-cycle-change');
		expect(plan.changes.map((c) => [c.title, c.value])).toEqual([
			['Cable curl instead of Curl', null],
			['Back squat', '+2.5 kg'],
			['Deload in week 4', null]
		]);
		expect(changes).toHaveLength(plan.changes.length);
		changes.forEach((li, i) => {
			const change = plan.changes[i]!;
			const summary = /<summary[\s\S]*?<\/summary>/.exec(li)![0];
			expect(text(summary)).toBe([change.title, change.value].filter(Boolean).join(' '));
			expect(li).not.toMatch(/<details[^>]*\bopen\b/);
			expect(text(/<p class="why[^>]*>[\s\S]*?<\/p>/.exec(li)![0])).toBe(change.why);
		});
	});

	it('the head’s targets are rows, the next block and its focus left to the title', () => {
		expect(plan.targets).toEqual([
			{ label: 'Targets', value: 'RPE cap 8, volume ×1' },
			{ label: 'Running', value: '20 km a week' }
		]);
		expect(rows(body, 'next-cycle-target').map(text)).toEqual(
			plan.targets.map((t) => `${t.label} ${t.value}`)
		);
	});

	it('the easier week is a row that opens its sheet, saying where it is, and three links without JavaScript', () => {
		const row = /<button[^>]*data-testid="next-cycle-deload"[\s\S]*?<\/button>/.exec(body)![0];
		expect(row).toContain('aria-haspopup="dialog"');
		expect(text(row)).toBe(`Easier week ${plan.deload![0]!.row}`);
		const links = [...body.matchAll(/<noscript>[\s\S]*?<\/noscript>/g)].map((m) => m[0]);
		expect(links).toHaveLength(1);
		// Each a row of the sheet's look (ListRow, 60 px), named for what it does; the one chosen says so.
		const anchors = [...links[0]!.matchAll(/<a [^>]*href="([^"]*)"[\s\S]*?<\/a>/g)];
		expect(anchors.map((m) => text(m[0]).replaceAll(' ,', ','))).toEqual(
			plan.deload!.map((place, i) => `${place.label}, easier week${i === 0 ? ', chosen' : ''}`)
		);
		expect(
			anchors.map((m) => [m[1], /<span class="title[^>]*>([^<]*)<\/span>/.exec(m[0])![1]])
		).toEqual([
			[`${KEY}?part=next`, plan.deload![0]!.label],
			[`${KEY}?part=next&amp;deload=${plan.deload![1]!.value}`, plan.deload![1]!.label],
			[`${KEY}?part=next&amp;deload=none`, plan.deload![2]!.label]
		]);
		expect(links[0]).toContain('data-sveltekit-replacestate');
	});

	it('the picks move the easier week and travel with every link', () => {
		const moved = html('next', data, { keep: [CURL], deload: 'first' });
		const row = /<button[^>]*data-testid="next-cycle-deload"[\s\S]*?<\/button>/.exec(moved)![0];
		expect(text(row)).toBe(`Easier week ${plan.deload![1]!.row}`);
		expect(text(html('next', data, { keep: [], deload: 'none' }))).toContain('Easier week Skipped');
		// Back, and the places, keep the exercises kept; as planned is no pick.
		expect(tagOf(moved, 'part-back')).toContain(`href="${KEY}?keep=${CURL}&amp;deload=first"`);
		expect(moved).toContain(`href="${KEY}?part=next&amp;keep=${CURL}"`);
	});

	it('the starting loads, one estimated, and week 1 as the week’s lines, are disclosures, closed', () => {
		const loads = /<details[^>]*data-testid="next-cycle-loads"[\s\S]*?<\/details>/.exec(body)![0];
		expect(loads).not.toMatch(/<details[^>]*\bopen\b/);
		expect(text(/<summary[\s\S]*?<\/summary>/.exec(loads)![0])).toBe('Starting loads');
		const items = [...loads.matchAll(/<li[\s\S]*?<\/li>/g)].map((m) => text(m[0]));
		expect(items).toEqual(
			plan.loads.map((l) => `${l.title} ${l.why}${l.estimated ? ' Estimated' : ''}`)
		);
		expect(plan.loads.map((l) => l.estimated)).toEqual([true, false]);
		const week = /<details[^>]*data-testid="next-cycle-week"[\s\S]*?<\/details>/.exec(body)![0];
		expect(week).not.toMatch(/<details[^>]*\bopen\b/);
		expect(text(/<summary[\s\S]*?<\/summary>/.exec(week)![0])).toBe('Week 1');
		const lines = [...week.matchAll(/<div class="row[^>]*aria-label="([^"]*)"/g)].map((m) => m[1]);
		expect(lines).toEqual(plan.week.map((l) => l.name));
		expect(plan.week).toHaveLength(7);
		expect(week).not.toMatch(/<a /);
		expect(week).toContain('40 min');
	});

	it('says that everything else stays, and the coach can say why', () => {
		expect(text(/<p class="note[^>]*>[\s\S]*?<\/p>/.exec(body)![0])).toBe(
			'Everything else stays as it was. Ask the coach why for any line'
		);
	});

	it('with nothing significant says so, and with no deload says there is no easier week', () => {
		const flat = block(view({ ...undecided, previews: [PREVIEW], proposal } as never));
		const page = html('next', flat);
		expect(flat.next!.plan!.quiet).toEqual({ title: expect.any(String), why: expect.any(String) });
		expect(page).toContain(flat.next!.plan!.quiet!.title);
		expect(page).toContain(flat.next!.plan!.quiet!.why);
		expect(page).not.toContain('data-testid="next-cycle-change"');
		expect(text(/<div[^>]*data-testid="next-cycle-deload"[\s\S]*?<\/div>/.exec(page)![0])).toBe(
			'No easier week'
		);
		expect(page).not.toContain('aria-haspopup');
		expect(page).not.toContain('<noscript');
	});

	it('what a late start costs says so under the title', () => {
		const late = {
			...PLANNED,
			dates: {
				...PLANNED.dates,
				bridge: { startsOn: '2026-11-09', endsOn: '2026-11-22', weeks: 2 },
				lostWeeks: 1
			}
		};
		const shown = block(view({ ...undecided, previews: [late], proposal } as never));
		const page = html('next', shown);
		expect(all(page, 'next-cycle-bridge')).toHaveLength(1);
		expect(text(/<p[^>]*data-testid="next-cycle-bridge"[\s\S]*?<\/p>/.exec(page)![0])).toBe(
			shown.next!.plan!.notes[0]!.words
		);
		expect(text(/<p[^>]*data-testid="next-cycle-lost"[\s\S]*?<\/p>/.exec(page)![0])).toBe(
			shown.next!.plan!.notes[1]!.words
		);
	});
});

describe('a block’s other sections', () => {
	const data = block();

	it('Strength: one “See the numbers” per lift, each under its chart’s title, and no chart drawn', () => {
		const body = html('strength', data);
		const twins = [...body.matchAll(/<details[^>]*data-testid="chart-table"[\s\S]*?<\/details>/g)];
		const strength = data.sections.find((s) => s.id === 'strength')!;
		expect(twins.map((m) => text(/<summary[\s\S]*?<\/summary>/.exec(m[0])![0]))).toEqual(
			strength.charts!.map((c) => c.title)
		);
		expect(body).not.toMatch(/<figure|data-testid="(line|range|diverging)-chart"/);
		// A lift's head shows what it changed by, and every figure is a value for a test to read.
		const lift = /<li[^>]*data-id="progression:[^"]*"[\s\S]*?<\/li>/.exec(body)![0];
		expect(lift).toMatch(/data-label="First session"/);
		expect(text(/<span class="value[^"]*"[\s\S]*?<\/span>/.exec(lift)![0])).toMatch(/^\+/);
		expect(tagOf(body, 'part-back')).toContain(`href="${KEY}?part=detail"`);
	});

	it('Running: its one chart’s numbers read “See the numbers”', () => {
		const body = html('endurance', data);
		const twins = [...body.matchAll(/<details[^>]*data-testid="chart-table"[\s\S]*?<\/details>/g)];
		expect(twins).toHaveLength(1);
		expect(text(/<summary[\s\S]*?<\/summary>/.exec(twins[0]![0])![0])).toBe('See the numbers');
	});

	it('Fatigue carries the ACWR’s caveat in view; the statement is the detail line’s value', () => {
		const body = html('fatigue', data);
		const acwr = /<li[^>]*data-id="fatigue:acwr"[\s\S]*?<\/li>/.exec(body)![0];
		expect(text(acwr)).toContain(METRICS.acwr.caveat!);
		expect(tagOf(body, 'review-section')).toContain('data-section="fatigue"');
		expect(body).toMatch(/data-testid="section-verdict"[^>]*>\s*Building up\s*<\/h2>/);
	});
});
