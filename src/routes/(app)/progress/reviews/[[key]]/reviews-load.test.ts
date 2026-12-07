/**
 * The reviews screen's load (load.ts) on hand-built service results: the key, the due reviews
 * written first (reviews write themselves), the list newest first with the review to read, the
 * rows that write when tapped and the note that says when the rest come, a stored review's figures
 * and verdicts as the screen shows them, a bad key or a missing review (404) set apart from a
 * failed read (recorded, then the load-failed state), and Create's answers.
 */
import { isHttpError } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import type { Finding } from '#lib/domain/programming/review/brief.ts';
import type { WeeklyReviewSnapshot } from '#lib/domain/programming/review/snapshot.ts';
import {
	CycleReviewNotReviewableError,
	ReviewInputError,
	ReviewNotFoundError,
	ReviewSupersededError,
	WeeklyReviewNotReviewableError,
	WeeklyReviewRefreshError,
	type CycleReviewView,
	type WeeklyReviewView
} from '#lib/server/services/reviews/index.ts';
import type { TrainingDeps } from '#lib/server/services/training/shared.ts';
import {
	changeWords,
	createCycle,
	createReview,
	cycleRows,
	findingVerdict,
	loadReviews,
	NOT_REVIEWED_MAX,
	NOT_REVIEWED,
	NOT_WRITTEN,
	parseReviewKey,
	refreshReview,
	reviewRows,
	weeklyReviewData,
	type ReviewsDeps,
	type WeeklyReviewData
} from './load.ts';

/** A Wednesday: this week is from 2 Nov, last week from 26 Oct. */
const TODAY = '2026-11-04';
const THIS_WEEK = '2026-11-02';
const LAST_WEEK = '2026-10-26';
const ID = '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';
const origin = {
	requestId: 'req-1',
	method: 'GET',
	path: '/progress/reviews',
	routeId: '/(app)/progress/reviews/[[key]]',
	appVersion: 'test'
};
const db = {} as NonNullable<TrainingDeps['db']>;

const figure = (label: string, value: number | null, words: string, unit = 'sessions') => ({
	label,
	value,
	unit: unit as Finding['figures'][number]['unit'],
	kind: 'calculated' as const,
	words
});

function finding(id: string, parts: Partial<Finding> = {}): Finding {
	return {
		id,
		section: id.split(':')[0] as Finding['section'],
		label: id,
		figures: [],
		verdict: { level: 'neutral', words: 'Within normal variation' },
		window: { from: '2026-08-31', to: '2026-11-01', label: 'Trend over the last 9 weeks' },
		metricId: null,
		sources: [],
		...parts
	};
}

const ADHERENCE = finding('adherence', {
	label: 'Planned against completed',
	figures: [
		figure('Planned', 6, '6 sessions'),
		figure('Completed', 5, '5 sessions'),
		figure('Skipped', 1, '1 session'),
		figure('Missed', 0, '0 sessions'),
		figure('Adherence', 83.3, '83%', 'pct')
	],
	verdict: { level: 'good', words: '5 of 6 sessions done · On plan' },
	metricId: 'adherence'
});
const BENCH = finding('verdicts:e1rm:bench_press', {
	label: 'Bench press estimated 1RM',
	figures: [figure('Change', 5, '5 kg', 'kg')],
	verdict: { level: 'good', words: 'Trending up, improving' },
	metricId: 'e1rm'
});
const TONNAGE = finding('verdicts:tonnage', {
	label: 'Weekly tonnage',
	figures: [figure('Change', null, 'No change measured', 'kg')],
	verdict: { level: 'not_enough_data', words: 'Not enough data yet: 2 more weeks' },
	metricId: 'tonnage'
});

function view(parts: Partial<WeeklyReviewView> = {}, findings = [ADHERENCE, BENCH, TONNAGE]) {
	const snapshot = {
		adherence: { planned: 6, completed: 5, skipped: 1, missed: 0, pct: 83.3 },
		fatigue: { level: 'none' },
		brief: { kind: 'weekly', from: LAST_WEEK, to: '2026-11-01', summary: 'A solid week.', findings }
	} as unknown as WeeklyReviewSnapshot;
	return {
		review: { id: ID, weekStartsOn: LAST_WEEK, revision: 1, summary: 'A solid week.' },
		legacy: false,
		snapshot,
		writeUp: { state: 'none' },
		proposal: null,
		decision: { state: 'none' },
		noProposal: null,
		notProposed: [],
		...parts
	} as WeeklyReviewView;
}

describe('the review key', () => {
	it('names a weekly review by its Monday, a cycle review by its id, or nothing', () => {
		expect(parseReviewKey(undefined)).toBeNull();
		expect(parseReviewKey(`w-${LAST_WEEK}`)).toEqual({ kind: 'weekly', weekStartsOn: LAST_WEEK });
		expect(parseReviewKey(`c-${ID}`)).toEqual({ kind: 'cycle', id: ID });
	});

	it('is malformed for a day that is not a Monday, a non-date, a bad id or another prefix', () => {
		for (const key of ['w-2026-10-27', 'w-2026-02-30', 'w-soon', 'c-123', `x-${LAST_WEEK}`, ''])
			expect(parseReviewKey(key), key).toBeUndefined();
	});
});

describe('the list', () => {
	const counts = (completed: number, planned: number) => ({ completed, planned });

	it('with no review: last week, and this week has no row while it is in progress', () => {
		const rows = reviewRows([], null, TODAY);
		expect(rows).toEqual([
			{
				...{ state: 'not_reviewed', key: `w-${LAST_WEEK}`, weekStartsOn: LAST_WEEK },
				...{ title: 'Week of 26 October', value: NOT_REVIEWED, ready: false }
			}
		]);
	});

	it('a due week whose write failed is a row that writes it; one that did not fail is not reviewed', () => {
		const failed = reviewRows([], LAST_WEEK, TODAY, { writeFailed: true });
		expect(failed[0]).toMatchObject({ state: 'due', key: `w-${LAST_WEEK}`, value: NOT_WRITTEN });
		expect(reviewRows([], LAST_WEEK, TODAY)[0]).toMatchObject({
			state: 'not_reviewed',
			value: NOT_REVIEWED
		});
	});

	it('this week leads once every session is done or skipped, though no write failed', () => {
		const rows = reviewRows([], THIS_WEEK, TODAY);
		expect(rows.map((r) => [r.state, r.weekStartsOn])).toEqual([
			['not_reviewed', THIS_WEEK],
			['not_reviewed', LAST_WEEK]
		]);
		const failed = reviewRows([], THIS_WEEK, TODAY, { writeFailed: true });
		expect(failed.map((r) => r.state)).toEqual(['due', 'not_reviewed']);
	});

	it('newest first: the review to read is Ready, the others say their sessions, the gaps are not reviewed', () => {
		const reviews = [
			{ weekStartsOn: LAST_WEEK, counts: counts(5, 6) },
			{ weekStartsOn: '2026-10-05', counts: counts(4, 4) },
			{ weekStartsOn: '2026-09-28', counts: null }
		];
		const rows = reviewRows(reviews, null, TODAY, { ready: `w-${LAST_WEEK}` });
		expect(rows.map((r) => [r.state, r.weekStartsOn, r.value, r.ready])).toEqual([
			['reviewed', LAST_WEEK, 'Ready', true],
			['not_reviewed', '2026-10-19', NOT_REVIEWED, false],
			['not_reviewed', '2026-10-12', NOT_REVIEWED, false],
			['reviewed', '2026-10-05', '4 of 4', false],
			['reviewed', '2026-09-28', null, false]
		]);
		expect(rows[0]!.title).toBe('Week of 26 October');
	});

	it('a week with nothing planned says what it did; the year shows when it is not this one', () => {
		const rows = reviewRows(
			[
				{ weekStartsOn: LAST_WEEK, counts: counts(3, 0) },
				{ weekStartsOn: '2025-12-29', counts: counts(1, 2) }
			],
			null,
			TODAY
		);
		expect(rows[0]!.value).toBe('3 done');
		expect(rows.at(-1)).toMatchObject({ title: 'Week of 29 December 2025', value: '1 of 2' });
	});

	it('lists at most NOT_REVIEWED_MAX older weeks with no review, and every review', () => {
		const old = '2025-11-03';
		const rows = reviewRows([{ weekStartsOn: old, counts: counts(1, 1) }], LAST_WEEK, TODAY);
		expect(rows.filter((r) => r.state === 'not_reviewed')).toHaveLength(NOT_REVIEWED_MAX + 1);
		expect(rows.at(-1)).toMatchObject({ state: 'reviewed', weekStartsOn: old });
		// The due week leads and does not count toward the cap.
		expect(rows[0]).toMatchObject({ weekStartsOn: LAST_WEEK, state: 'not_reviewed' });
	});
});

describe('a verdict as its badge says it', () => {
	const with_ = (level: Finding['verdict']['level'], words: string, change: number | null = 1) =>
		findingVerdict(
			finding('verdicts:x', { verdict: { level, words }, figures: [figure('Change', change, '')] })
		);

	it('reads real trends, normal variation and too little data from the stored verdict', () => {
		expect(with_('good', 'Trending up, improving')).toEqual({
			verdict: 'real_trend',
			direction: 'up',
			good: true
		});
		expect(with_('watch', 'Trending down, declining', -3)).toEqual({
			verdict: 'real_trend',
			direction: 'down',
			good: false
		});
		expect(with_('neutral', 'Trending down', 2)).toEqual({
			verdict: 'real_trend',
			direction: 'down',
			good: null
		});
		expect(with_('neutral', 'Within normal variation')).toEqual({ verdict: 'normal_variation' });
		expect(with_('not_enough_data', 'Not enough data yet: 2 more weeks', null)).toEqual({
			verdict: 'insufficient_data',
			have: 4,
			need: 6,
			unit: 'weeks'
		});
		expect(with_('not_enough_data', 'Not enough data yet: 1 more week', null)).toMatchObject({
			have: 5
		});
		// Enough weeks over too short a span: never '6 of 6 weeks'.
		expect(with_('not_enough_data', 'Not enough data yet: 0 more weeks', null)).toMatchObject({
			have: 5
		});
	});
});

describe('a trend’s change in plain words', () => {
	it('says which way it went and by how much, never a bare figure along the trend', () => {
		expect(changeWords(9.5, '9.5 kg')).toBe('Up 9.5 kg so far');
		expect(changeWords(-12, '12 s/km')).toBe('Down 12 s/km so far');
		expect(changeWords(0, '0 kg')).toBe('No change so far');
	});
});

describe('a weekly review as the screen shows it', () => {
	it('the hero, planned against completed and each trend with its context, from the snapshot', () => {
		const data = weeklyReviewData(view());
		expect(data).toMatchObject({
			kind: 'weekly',
			key: `w-${LAST_WEEK}`,
			title: 'Week of 26 October',
			dates: 'Mon 26 Oct – Sun 1 Nov',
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
			writeUp: null
		});
		expect(data.trends).toEqual([
			{
				id: BENCH.id,
				label: 'Bench press estimated 1RM',
				verdict: { verdict: 'real_trend', direction: 'up', good: true },
				word: 'up',
				words: 'Trending up, improving',
				change: 'Up 5 kg so far',
				context: {
					period: 'Trend over the last 9 weeks',
					good: METRICS.e1rm.good.words,
					method: METRICS.e1rm.method,
					caveat: METRICS.e1rm.caveat
				}
			},
			expect.objectContaining({
				id: TONNAGE.id,
				change: null,
				words: 'Not enough data yet: 2 more weeks'
			})
		]);
	});

	it('the statement and the facts are worded over the stored numbers: records, sessions', () => {
		const record = (lift: string) =>
			finding(`prs:w1:${lift}:e1rm`, {
				label: `${lift}: Estimated 1RM (3 reps)`,
				verdict: { level: 'good', words: 'A new record' }
			});
		const done = weeklyReviewData(view({}, [ADHERENCE, record('Squat'), record('Bench press')]));
		expect(done.counts).toEqual({ completed: 5, planned: 6 });
		expect(done.statement).toBe('Five of six sessions done, and two records');
		expect(done.sessions).toBe('5 of 6');
		expect(done.records).toBe('Squat and bench press');
	});

	it('a review written before M6: its summary is the statement, and it has no facts', () => {
		const legacy = weeklyReviewData(view({ legacy: true, snapshot: null }));
		expect(legacy).toMatchObject({
			statement: 'A solid week.',
			counts: null,
			sessions: null,
			records: null,
			detail: [],
			parts: []
		});
	});

	it('the week in detail: its span, a line for each section, and a page for each line (spec 9.1)', () => {
		const data = weeklyReviewData(view());
		expect(data.span).toBe('Monday 26 October to Sunday 1 November');
		expect(data.detail.map((line) => [line.part, line.name, line.value])).toEqual([
			['sessions', 'Sessions', '5 of 6'],
			['trends', 'Trends', '1 up, 1 too soon'],
			['conflicts', 'Clashes', 'None'],
			['prs', 'Records', 'None this week']
		]);
		// The pages the route allows are the detail and each of its lines, no more.
		expect(data.parts.map((part) => part.id)).toEqual([
			'detail',
			...data.detail.map((l) => l.part)
		]);
		expect(data.parts.find((part) => part.id === 'sessions')?.statement).toBe(
			'Five of six sessions done'
		);
	});

	it('a baseline week keeps its note on the Trends page, reachable from the detail', () => {
		const baseline = finding('verdicts:baseline', {
			label: 'Baseline established',
			verdict: { level: 'neutral', words: 'This baseline week sets your starting point' }
		});
		const data = weeklyReviewData(view({}, [ADHERENCE, baseline]));
		expect(data.detail.find((line) => line.part === 'trends')?.value).toBe('Baseline established');
		expect(data.parts.map((part) => part.id)).toContain('trends');
	});

	it('a baseline week is a note, not a trend; a written write-up is shown', () => {
		const baseline = finding('verdicts:baseline', {
			verdict: { level: 'neutral', words: 'This baseline week sets your starting point' }
		});
		const data = weeklyReviewData(
			view({ writeUp: { state: 'written', text: 'Well done.' } }, [ADHERENCE, baseline])
		);
		expect(data.trends).toEqual([]);
		expect(data.notes).toEqual([
			{
				id: 'verdicts:baseline',
				label: 'verdicts:baseline',
				words: 'This baseline week sets your starting point'
			}
		]);
		expect(data.writeUp).toBe('Well done.');
	});

	it('nothing due: no percentage, never a 0 %', () => {
		const none = finding('adherence', {
			figures: [figure('Planned', 0, '0 sessions'), figure('Adherence', null, 'No data', 'pct')],
			verdict: { level: 'neutral', words: 'Nothing planned or logged this week' }
		});
		const v = view({}, [none]);
		(v.snapshot!.adherence as { pct: number | null }).pct = null;
		expect(weeklyReviewData(v).adherence).toMatchObject({ pct: null, text: null });
	});

	it('a review written before M6 shows its summary alone', () => {
		const data = weeklyReviewData(view({ legacy: true, snapshot: null }));
		expect(data).toMatchObject({
			legacy: true,
			summary: 'A solid week.',
			adherence: null,
			trends: [],
			notes: []
		});
	});
});

describe('an out-of-date review', () => {
	const PROPOSAL = '0b7e2d4c-1a3f-4e5d-9c6b-8a7f6e5d4c3b';
	const stale = (state: WeeklyReviewView['decision']['state'], laterChanges = 3) =>
		weeklyReviewData(
			view({
				stale: true,
				laterChanges,
				decision: { state, proposalId: PROPOSAL } as WeeklyReviewView['decision']
			})
		).stale;

	it('says how many changes came after it, and offers Refresh while the decision is open', () => {
		expect(stale('undecided')).toEqual({
			words: 'You’ve logged 3 changes since this was written.',
			detail: null,
			refreshable: true
		});
		expect(stale('partly_past', 1)).toMatchObject({
			words: 'You’ve logged 1 change since this was written.',
			refreshable: true
		});
		expect(
			weeklyReviewData(view({ stale: true, laterChanges: 2, decision: { state: 'none' } })).stale
		).toMatchObject({ refreshable: true });
	});

	it('a decided review never changes: no Refresh once applied, rejected or superseded', () => {
		for (const state of ['applied', 'rejected', 'accepted_waiting', 'superseded'] as const)
			expect(stale(state), state).toMatchObject({
				detail: 'You’ve decided on its changes, so it stays as it was.',
				refreshable: false
			});
	});

	it('an up-to-date review shows no notice, and the id Refresh posts is the live revision', () => {
		const data = weeklyReviewData(view({ stale: false, laterChanges: 0 }));
		expect(data.stale).toBeNull();
		expect(data.id).toBe(ID);
	});
});

describe('Refresh', () => {
	const today = vi.fn(async () => TODAY);
	const refreshing = (outcome: () => Promise<unknown>) => {
		const refresh = vi.fn(outcome) as never;
		return { run: () => refreshReview('owner', ID, new Date(), { db, refresh, today }), refresh };
	};

	it('writes the next revision from today', async () => {
		const { run, refresh } = refreshing(async () => ({ id: 'next' }));
		await expect(run()).resolves.toEqual({ ok: true });
		expect(refresh).toHaveBeenCalledWith('owner', ID, { today: TODAY }, { db });
	});

	it('already up to date, or refreshed first by another tap, shows the live revision', async () => {
		for (const err of [new WeeklyReviewRefreshError('not_stale'), new ReviewSupersededError()])
			await expect(refreshing(async () => Promise.reject(err)).run(), err.message).resolves.toEqual(
				{ ok: true }
			);
	});

	it('a decided or not-yet-reviewable review is a 409, an unknown one a 400, and anything else fails', async () => {
		const decided = refreshing(async () => Promise.reject(new WeeklyReviewRefreshError('decided')));
		await expect(decided.run()).resolves.toEqual({
			ok: false,
			status: 409,
			data: { reason: 'decided' }
		});
		// An early review whose week is no longer all done waits for Monday, as Create does.
		const early = refreshing(async () =>
			Promise.reject(new WeeklyReviewNotReviewableError('2026-11-09'))
		);
		await expect(early.run()).resolves.toEqual({
			ok: false,
			status: 409,
			data: { reason: 'not_ready' }
		});
		const gone = refreshing(async () => Promise.reject(new ReviewNotFoundError()));
		await expect(gone.run()).resolves.toEqual({
			ok: false,
			status: 400,
			data: { reason: 'invalid' }
		});
		const boom = new Error('db down');
		await expect(refreshing(async () => Promise.reject(boom)).run()).rejects.toBe(boom);
	});
});

describe('the load', () => {
	const page = {
		items: [
			{
				kind: 'weekly',
				id: ID,
				startsOn: LAST_WEEK,
				endsOn: '2026-11-01',
				revision: 1,
				summary: 'A solid week.',
				legacy: false,
				counts: { completed: 5, planned: 6 },
				name: null,
				programId: null,
				blockLineage: null
			},
			{
				kind: 'cycle',
				id: 'c1',
				startsOn: '2026-10-05',
				endsOn: '2026-11-01',
				revision: 1,
				summary: 'Block.',
				legacy: false,
				counts: { completed: 22, planned: 24 },
				name: 'Base',
				programId: 'p1',
				blockLineage: 'b1'
			}
		],
		next: null
	};

	const NARRATION = {
		target: { kind: 'weekly', id: ID },
		view: { state: 'writing', ask: true },
		lines: ['I’m going through your five sessions. It takes about a minute, and you can leave.'],
		writing: 'I’m going through your five sessions. It takes about a minute, and you can leave.',
		discuss: '/coach?ask=x&from=weekly_review'
	} as const;

	/** What a program holds that toRead and the note read: Base, 5 Oct to 1 Nov (Monday to Sunday). */
	const PROGRAM = {
		id: 'p1',
		startsOn: '2026-10-05',
		firstPlannedDay: '2026-10-05',
		lastPlannedDay: '2026-11-29',
		blocks: [
			{
				lineage: 'b1',
				startsOn: '2026-10-05',
				endsOn: '2026-11-01',
				plannedWeeks: 4,
				phase: 'base'
			},
			{
				lineage: 'b2',
				startsOn: '2026-11-02',
				endsOn: '2026-11-29',
				plannedWeeks: 4,
				phase: 'build'
			}
		]
	};

	function deps(parts: Partial<ReviewsDeps> = {}) {
		const calls: string[] = [];
		const track = <T>(name: string, value: T) =>
			vi.fn(async () => {
				calls.push(`${name}:start`);
				await new Promise((r) => setTimeout(r, 1));
				calls.push(`${name}:end`);
				return value;
			});
		const d = {
			db,
			today: track('today', TODAY),
			ensure: track('ensure', { failed: [] }),
			list: track('list', page),
			reviewable: track('reviewable', null),
			block: track('block', null),
			current: track('current', PROGRAM),
			view: track('view', view()),
			narration: track('narration', NARRATION),
			record: vi.fn(async () => null),
			...parts
		} as unknown as Required<ReviewsDeps>;
		return { d, calls };
	}

	it('the list and the selected review, reading one query at a time, the due reviews written first', async () => {
		const { d, calls } = deps();
		const data = await loadReviews('owner', { key: `w-${LAST_WEEK}`, origin }, new Date(), d);
		expect(data).toMatchObject({ failed: false, key: `w-${LAST_WEEK}`, empty: null });
		if (data.failed) throw new Error('unreachable');
		// The block's review leads (it is the one to read), then the weeks; this week has no row.
		expect(data.rows.map((r) => [r.state, r.key, r.value, r.ready])).toEqual([
			['reviewed', 'c-c1', 'Ready', true],
			['reviewed', `w-${LAST_WEEK}`, '5 of 6', false]
		]);
		expect(data.rows.map((r) => r.title)).toEqual(['Base block', 'Week of 26 October']);
		expect(data.subline).toBe('Base is ready to read');
		expect(data.note).toBe(
			'This week’s review will be ready on Sunday, or as soon as every session is done or skipped'
		);
		expect(data.selected).toMatchObject({
			kind: 'weekly',
			key: `w-${LAST_WEEK}`,
			title: 'Week of 26 October'
		});
		expect(d.ensure).toHaveBeenCalledWith('owner', TODAY, { db, errorsDb: undefined, origin });
		expect(d.view).toHaveBeenCalledWith('owner', LAST_WEEK, { db });
		expect(d.list).toHaveBeenCalledWith('owner', { limit: 50 }, { db });
		expect(d.reviewable).toHaveBeenCalledWith('owner', TODAY, { db });
		expect(d.block).toHaveBeenCalledWith('owner', TODAY, { db });
		expect(d.current).toHaveBeenCalledWith('owner', TODAY, { db });
		// The reading counts what it is about while it is written (writingWords).
		expect(d.narration).toHaveBeenCalledWith(
			'owner',
			expect.objectContaining({
				kind: 'weekly',
				id: data.selected?.id,
				key: `w-${LAST_WEEK}`,
				subject: { kind: 'weekly', counts: { completed: 5, planned: 6 } }
			}),
			{ db }
		);
		expect(data.selected?.narration).toEqual(NARRATION);
		expect(calls.at(-1)).toBe('narration:end');
		for (let i = 0; i < calls.length; i += 2)
			expect(calls[i + 1]).toBe(calls[i]!.replace('start', 'end'));
		// Written before anything is listed.
		expect(calls.indexOf('ensure:start')).toBeLessThan(calls.indexOf('list:start'));
	});

	it('a due week whose write failed is a row that writes it, and no note says it comes on Sunday', async () => {
		const { d } = deps({
			ensure: vi.fn(async () => ({ failed: [{ kind: 'weekly', key: `w-${THIS_WEEK}` }] })),
			reviewable: vi.fn(async () => ({ weekStartsOn: THIS_WEEK, reason: 'all_done' }))
		} as unknown as Partial<ReviewsDeps>);
		const data = await loadReviews('owner', { key: undefined, origin }, new Date(), d);
		if (data.failed) throw new Error('unreachable');
		expect(data.rows[1]).toMatchObject({
			state: 'due',
			key: `w-${THIS_WEEK}`,
			value: 'Not written yet'
		});
		expect(data.note).toBeNull();
		// The failure was recorded by ensureDueReviews: the load itself does not fail.
		expect(d.record).not.toHaveBeenCalled();
	});

	it('a running block is the note’s second sentence, not a row', async () => {
		const running = {
			...{ programId: 'p1', blockLineage: 'b2', name: 'Build' },
			...{ startsOn: '2026-11-02', endsOn: '2026-11-29', reviewable: false }
		};
		const { d } = deps({ block: vi.fn(async () => running) } as Partial<ReviewsDeps>);
		const data = await loadReviews('owner', { key: undefined, origin }, new Date(), d);
		if (data.failed) throw new Error('unreachable');
		expect(data.rows.map((r) => r.state)).toEqual(['reviewed', 'reviewed']);
		expect(data.note).toBe(
			'This week’s review will be ready on Sunday, or as soon as every session is done or skipped. Build’s review comes when the block ends, on Sunday 29 November'
		);
	});

	it('a reviewable block whose write failed leads the list as a row that writes it', async () => {
		const due = {
			...{ programId: 'p1', blockLineage: 'b2', name: 'Build' },
			...{ startsOn: '2026-11-02', endsOn: '2026-11-29', reviewable: true }
		};
		const { d } = deps({ block: vi.fn(async () => due) } as Partial<ReviewsDeps>);
		const data = await loadReviews('owner', { key: undefined, origin }, new Date(), d);
		if (data.failed) throw new Error('unreachable');
		expect(data.rows[0]).toMatchObject({
			state: 'due',
			key: 'b-b2',
			title: 'Build block',
			value: 'Not written yet',
			cycle: { programId: 'p1', blockLineage: 'b2' }
		});
	});

	it('without a program nothing is ready to read', async () => {
		const { d } = deps({ current: vi.fn(async () => null) } as Partial<ReviewsDeps>);
		const data = await loadReviews('owner', { key: undefined, origin }, new Date(), d);
		if (data.failed) throw new Error('unreachable');
		expect(data.subline).toBe('Your weeks and blocks, newest first');
		expect(data.rows.every((r) => !r.ready)).toBe(true);
	});

	it("an open decision reads the head's changes on the owner's today; a decided one none", async () => {
		const head = '0b7e2d4c-1a3f-4e5d-9c6b-8a7f6e5d4c3b';
		const offer = {
			id: 'load:a:2',
			sessionDate: '2026-11-03',
			why: 'Felt easier',
			halfStep: null,
			ahead: false
		};
		const open = view({
			decision: { state: 'undecided', proposalId: head },
			proposal: {
				id: head,
				rows: [{ label: 'Bench', before: '85 kg', after: '87.5 kg', date: null }]
			}
		} as unknown as Partial<WeeklyReviewView>);
		const { d } = deps({
			view: vi.fn(async () => open),
			offers: vi.fn(async () => [offer])
		});
		const data = await loadReviews('owner', { key: `w-${LAST_WEEK}`, origin }, new Date(), d);
		if (data.failed) throw new Error('unreachable');
		expect(d.offers).toHaveBeenCalledWith('owner', head, TODAY, { db });
		expect((data.selected as WeeklyReviewData | null)?.nextWeek).toMatchObject({
			state: 'all_past',
			items: [{ id: 'load:a:2', label: 'Bench', passed: 'Tuesday has passed' }]
		});

		const decided = view({
			decision: { state: 'rejected', proposalId: head }
		} as Partial<WeeklyReviewView>);
		const again = deps({ view: vi.fn(async () => decided), offers: vi.fn(async () => [offer]) });
		await loadReviews('owner', { key: `w-${LAST_WEEK}`, origin }, new Date(), again.d);
		expect(again.d.offers).not.toHaveBeenCalled();
	});

	it('a write-up that fails to read is recorded and left out; the review still shows', async () => {
		const { d } = deps({
			narration: vi.fn(async () => {
				throw new Error('coach tables down');
			})
		});
		const data = await loadReviews('owner', { key: `w-${LAST_WEEK}`, origin }, new Date(), d);
		if (data.failed) throw new Error('the review must show');
		expect(data.selected).toMatchObject({ key: `w-${LAST_WEEK}` });
		expect(data.selected?.narration).toBeUndefined();
		expect(d.record).toHaveBeenCalledWith(
			expect.objectContaining({ kind: 'load', context: { load: 'review-write-up' } }),
			{ db: undefined }
		);
	});

	it('no key: the list alone, empty with no review stored and none to write', async () => {
		const { d } = deps({ list: vi.fn(async () => ({ items: [], next: null })) });
		const data = await loadReviews('owner', { key: undefined, origin }, new Date(), d);
		expect(data).toMatchObject({
			...{ failed: false, key: null, rows: [], note: null, selected: null },
			empty: {
				statement: 'No reviews yet',
				lead: 'I’ll write the first one on Sunday, or sooner if every session this week is done or skipped'
			}
		});
		expect(d.view).not.toHaveBeenCalled();
	});

	it('nothing written but a write that failed is a list with its row, not the empty state', async () => {
		const { d } = deps({
			list: vi.fn(async () => ({ items: [], next: null })),
			ensure: vi.fn(async () => ({ failed: [{ kind: 'weekly', key: `w-${LAST_WEEK}` }] })),
			reviewable: vi.fn(async () => ({ weekStartsOn: LAST_WEEK, reason: 'ended' }))
		} as unknown as Partial<ReviewsDeps>);
		const data = await loadReviews('owner', { key: undefined, origin }, new Date(), d);
		if (data.failed) throw new Error('unreachable');
		expect(data.empty).toBeNull();
		expect(data.rows.map((r) => [r.state, r.value])).toEqual([['due', 'Not written yet']]);
	});

	it('a malformed key is a 404 before anything is read', async () => {
		for (const key of ['w-2026-10-27', 'nope', 'c-123']) {
			const { d } = deps();
			const caught = await loadReviews('owner', { key, origin }, new Date(), d).catch(
				(e: unknown) => e
			);
			expect(isHttpError(caught, 404), key).toBe(true);
			expect(d.list).not.toHaveBeenCalled();
			expect(d.record).not.toHaveBeenCalled();
		}
	});

	it('a week with no review is a 404, never a recorded failure', async () => {
		const { d } = deps({ view: vi.fn(async () => Promise.reject(new ReviewNotFoundError())) });
		const caught = await loadReviews(
			'owner',
			{ key: `w-${THIS_WEEK}`, origin },
			new Date(),
			d
		).catch((e: unknown) => e);
		expect(isHttpError(caught, 404)).toBe(true);
		expect(d.record).not.toHaveBeenCalled();
	});

	it('a failed read is recorded and becomes the load-failed state', async () => {
		const boom = new Error('db down');
		const { d } = deps({ list: vi.fn(async () => Promise.reject(boom)) });
		const data = await loadReviews('owner', { key: undefined, origin }, new Date(), d);
		expect(data).toEqual({ failed: true, key: null });
		expect(d.record).toHaveBeenCalledWith(
			expect.objectContaining({
				error: boom,
				kind: 'load',
				status: 500,
				...origin,
				context: { load: 'progress-reviews', key: null }
			}),
			{ db: undefined }
		);
	});
});

describe('Create', () => {
	const today = vi.fn(async () => TODAY);
	const stored = { review: { weekStartsOn: LAST_WEEK }, created: true };

	it('opens the week’s review, created now or already there', async () => {
		const create = vi.fn(async () => stored) as never;
		await expect(
			createReview('owner', LAST_WEEK, new Date(), { db, create, today })
		).resolves.toEqual({
			ok: true,
			key: `w-${LAST_WEEK}`
		});
		expect(create).toHaveBeenCalledWith('owner', { weekStartsOn: LAST_WEEK, today: TODAY }, { db });
	});

	it('a week not reviewable yet is a 409 with the day it will be', async () => {
		const create = vi.fn(async () =>
			Promise.reject(new WeeklyReviewNotReviewableError('2026-11-09'))
		) as never;
		await expect(
			createReview('owner', THIS_WEEK, new Date(), { db, create, today })
		).resolves.toEqual({
			ok: false,
			status: 409,
			data: {
				reason: 'not_reviewable',
				weekStartsOn: THIS_WEEK,
				availableOn: '2026-11-09',
				ready: 'Ready Mon 9 Nov'
			}
		});
	});

	it('a week that is not one is a 400; anything else fails the request', async () => {
		const invalid = vi.fn(async () =>
			Promise.reject(new ReviewInputError('weekStartsOn', 'A review starts on a Monday'))
		) as never;
		await expect(
			createReview('owner', 'soon', new Date(), { db, create: invalid, today })
		).resolves.toMatchObject({
			ok: false,
			status: 400,
			data: { reason: 'invalid' }
		});
		const boom = new Error('db down');
		const failing = vi.fn(async () => Promise.reject(boom)) as never;
		await expect(
			createReview('owner', LAST_WEEK, new Date(), { db, create: failing, today })
		).rejects.toBe(boom);
	});
});

describe('cycle reviews', () => {
	const PROGRAM = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';
	const LINEAGE = '9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f';
	const block = (reviewable: boolean) => ({
		...{ programId: PROGRAM, blockLineage: LINEAGE, name: 'Build' },
		...{ startsOn: '2026-11-02', endsOn: '2026-11-29', reviewable }
	});
	const item = (id: string, startsOn: string, endsOn: string) => ({
		...{ kind: 'cycle' as const, id, startsOn, endsOn },
		...{ revision: 1, summary: `Block ${id}.`, legacy: false },
		...{ counts: { completed: 22, planned: 24 }, name: 'Base' },
		...{ programId: PROGRAM as string | null, blockLineage: LINEAGE as string | null }
	});
	const weekly = {
		...item('w', LAST_WEEK, '2026-11-01'),
		...{ kind: 'weekly' as const, name: null, programId: null, blockLineage: null }
	};

	it('rows: a running block is not a row, each cycle review is, newest first', () => {
		const rows = cycleRows([weekly, item('c2', '2026-10-05', '2026-11-01')], block(false), TODAY);
		expect(rows).toEqual([
			{
				...{ state: 'reviewed', key: 'c-c2', weekStartsOn: '2026-10-05' },
				...{ title: 'Base block', value: '22 of 24', ready: false }
			}
		]);
	});

	it('rows: a reviewable block is a row that writes it, first; with none, only the reviews', () => {
		expect(cycleRows([], block(true), TODAY)[0]).toEqual({
			...{ state: 'due', key: `b-${LINEAGE}`, weekStartsOn: '2026-11-02', ready: false },
			...{ title: 'Build block', value: NOT_WRITTEN },
			cycle: { programId: PROGRAM, blockLineage: LINEAGE }
		});
		expect(cycleRows([weekly], null, TODAY)).toEqual([]);
	});

	it('rows: the review to read says Ready; a name that ends in block is kept as it is', () => {
		const named = { ...item('c3', '2026-10-05', '2026-11-01'), name: 'Peak block' };
		const [row] = cycleRows([named], null, TODAY, 'c-c3');
		expect(row).toMatchObject({ title: 'Peak block', value: 'Ready', ready: true });
	});

	const legacy = {
		review: { id: ID, summary: 'Old block.' },
		legacy: true,
		snapshot: null,
		decision: { state: 'none' },
		stale: false,
		laterChanges: 0,
		writeUp: { state: 'none' },
		previews: [],
		progression: null
	} as unknown as CycleReviewView;

	it('a cycle key opens its review by id, on the owner’s today, with the block’s row', async () => {
		const list = vi.fn(async () => ({ items: [item(ID, '2026-10-05', '2026-11-01')], next: null }));
		const cycleView = vi.fn(async () => legacy);
		const d = {
			db,
			today: vi.fn(async () => TODAY),
			ensure: vi.fn(async () => ({ failed: [] })),
			list,
			reviewable: vi.fn(async () => null),
			block: vi.fn(async () => block(true)),
			current: vi.fn(async () => null),
			view: vi.fn(),
			cycleView,
			record: vi.fn(async () => null)
		} as unknown as ReviewsDeps;
		const data = await loadReviews('owner', { key: `c-${ID}`, origin }, new Date(), d);
		if (data.failed) throw new Error('unreachable');
		expect(cycleView).toHaveBeenCalledWith('owner', ID, TODAY, { db });
		expect(d.view).not.toHaveBeenCalled();
		expect(data.selected).toMatchObject({
			kind: 'cycle',
			key: `c-${ID}`,
			summary: 'Old block.',
			statement: 'Old block.',
			span: 'Four weeks, 5 October to 1 November'
		});
		// The block's rows lead; the week after them is the one nobody reviewed.
		expect(data.rows.map((r) => r.state)).toEqual(['due', 'reviewed', 'not_reviewed']);
	});

	it('tells the page which block’s review it shows, so Progress’s home stops offering it (v2/17h)', async () => {
		const seen = vi.fn();
		const d = (key: string | undefined) => ({
			...{ db, seen, today: vi.fn(async () => TODAY), ensure: vi.fn(async () => ({ failed: [] })) },
			...{ list: vi.fn(async () => ({ items: [], next: null })), current: vi.fn(async () => null) },
			...{ reviewable: vi.fn(async () => null), block: vi.fn(async () => null) },
			...{ record: vi.fn(async () => null), key },
			cycleView: vi.fn(async () => ({
				...legacy,
				review: { ...legacy.review, blockLineageId: LINEAGE }
			}))
		});
		// The list shows no review.
		await loadReviews('owner', { key: undefined, origin }, new Date(), d(undefined) as never);
		expect(seen).not.toHaveBeenCalled();
		await loadReviews('owner', { key: `c-${ID}`, origin }, new Date(), d(`c-${ID}`) as never);
		expect(seen).toHaveBeenCalledExactlyOnceWith(LINEAGE);
	});

	it('opening an older block’s review leaves the mark on the newest (v2/17h)', async () => {
		const OLDER = '7a1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b';
		const seen = vi.fn();
		const items = [item(ID, '2026-11-02', '2026-11-29'), item(OLDER, '2026-10-05', '2026-11-01')];
		const d = (key: string) => ({
			...{ db, seen, today: vi.fn(async () => TODAY), ensure: vi.fn(async () => ({ failed: [] })) },
			...{ list: vi.fn(async () => ({ items, next: null })), current: vi.fn(async () => null) },
			...{ reviewable: vi.fn(async () => null), block: vi.fn(async () => null) },
			...{ record: vi.fn(async () => null), key },
			cycleView: vi.fn(async () => ({
				...legacy,
				review: { ...legacy.review, blockLineageId: LINEAGE }
			}))
		});
		await loadReviews('owner', { key: `c-${OLDER}`, origin }, new Date(), d(`c-${OLDER}`) as never);
		expect(seen).not.toHaveBeenCalled();
		await loadReviews('owner', { key: `c-${ID}`, origin }, new Date(), d(`c-${ID}`) as never);
		expect(seen).toHaveBeenCalledExactlyOnceWith(LINEAGE);
	});

	it('an unknown cycle review is a 404, never a recorded failure', async () => {
		const d = {
			db,
			today: vi.fn(async () => TODAY),
			ensure: vi.fn(async () => ({ failed: [] })),
			list: vi.fn(async () => ({ items: [], next: null })),
			reviewable: vi.fn(async () => null),
			block: vi.fn(async () => null),
			current: vi.fn(async () => null),
			cycleView: vi.fn(async () => Promise.reject(new ReviewNotFoundError())),
			record: vi.fn(async () => null)
		} as unknown as ReviewsDeps;
		const caught = await loadReviews('owner', { key: `c-${ID}`, origin }, new Date(), d).catch(
			(e: unknown) => e
		);
		expect(isHttpError(caught, 404)).toBe(true);
		expect(d.record).not.toHaveBeenCalled();
	});

	describe('Create', () => {
		const today = vi.fn(async () => TODAY);
		const target = { programId: PROGRAM, blockLineage: LINEAGE };

		it('opens the block’s review, created now or already there', async () => {
			const create = vi.fn(async () => ({ review: { id: ID }, created: false })) as never;
			await expect(
				createCycle('owner', target, new Date(), { db, create, today })
			).resolves.toEqual({ ok: true, key: `c-${ID}` });
			expect(create).toHaveBeenCalledWith('owner', { ...target, today: TODAY }, { db });
		});

		it('a block not reviewable yet is a 409 with the day it will be', async () => {
			const create = vi.fn(async () =>
				Promise.reject(new CycleReviewNotReviewableError('2026-11-30'))
			) as never;
			await expect(
				createCycle('owner', target, new Date(), { db, create, today })
			).resolves.toEqual({
				ok: false,
				status: 409,
				data: { reason: 'not_reviewable', blockLineage: LINEAGE, ready: 'Ready Mon 30 Nov' }
			});
		});

		it('an unknown block is a 400; anything else fails the request', async () => {
			const unknown = vi.fn(async () => Promise.reject(new ReviewNotFoundError('block'))) as never;
			await expect(
				createCycle('owner', target, new Date(), { db, create: unknown, today })
			).resolves.toMatchObject({ ok: false, status: 400, data: { reason: 'invalid' } });
			const boom = new Error('db down');
			const failing = vi.fn(async () => Promise.reject(boom)) as never;
			await expect(
				createCycle('owner', target, new Date(), { db, create: failing, today })
			).rejects.toBe(boom);
		});
	});
});
