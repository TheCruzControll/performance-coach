/**
 * The words a review is read by (review-words.ts, spec v2/17 section 4), each table row of the
 * statements, the row values, the detail lines and the list's words over hand-built snapshots and
 * the sections the real builders make from them: titles and dates (a week across a year, a block
 * with no name, a start today, this week and next), the weekly and block statements, the review the
 * list calls ready (its three steps and its tie-breaks), the finished block's full screen, and every
 * document title.
 */
import { describe, expect, it } from 'vitest';
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import { addDays } from '#lib/domain/calendar.ts';
import type { Finding, FindingLevel } from '#lib/domain/programming/review/brief.ts';
import type { CycleReviewSnapshot } from '#lib/domain/programming/review/cycle-snapshot.ts';
import type { WeeklyReviewSnapshot } from '#lib/domain/programming/review/snapshot.ts';
import { NBSP } from '#lib/domain/units.ts';
import { formatIn } from '#lib/server/services/analytics/format.ts';
import type { CycleReviewView } from '#lib/server/services/reviews/index.ts';
import type { PromptProgram } from '../../review-prompt.server.ts';
import { cycleSections } from './cycle-data.ts';
import type { NextWeekItemView, NextWeekView, TrendView } from './load.ts';
import {
	blockDetailLines,
	blockSpan,
	blockStatement,
	blockTitle,
	EMPTY_LEAD,
	EMPTY_STATEMENT,
	LIST_DOCUMENT_TITLE,
	LIST_SUBLINE_IDLE,
	leadLift,
	listNote,
	listSubline,
	nextBlockValue,
	nextSubline,
	nextWeekValue,
	partDocumentTitle,
	partName,
	readyWords,
	recordsValue,
	reviewDocumentTitle,
	sessionsStatement,
	sessionsValue,
	startLabel,
	startWords,
	toRead,
	trendsValue,
	trendWord,
	UNNAMED_BLOCK,
	weeklyDistanceValue,
	weekSpan,
	weekTitle,
	weeklyDetailLines,
	weeklyParts,
	weeklyStatement,
	writingWords,
	type BlockWords,
	type ListedReview,
	type WeeklyWords
} from './review-words.ts';
import { reviewSections } from './sections.ts';

// ---- Fixtures -----------------------------------------------------------------------------------

const fig = (label: string, value: number | null, words = String(value)) => ({
	label,
	value,
	unit: null,
	kind: 'calculated' as const,
	words
});

function finding(
	id: string,
	label: string,
	level: FindingLevel,
	words: string,
	figures: Finding['figures'] = []
): Finding {
	return {
		id,
		section: (id === 'fatigue' ? 'fatigue' : id.split(':')[0]) as Finding['section'],
		label,
		figures,
		verdict: { level, words },
		window: null,
		metricId: null,
		sources: []
	};
}

const lift = (key: string, name: string, actual: number, target: number) =>
	finding(`rpe:${key}`, `${name} RPE against target`, 'good', `${name} words`, [
		fig('Mean deviation', actual - target),
		fig('Actual', actual),
		fig('Target', target)
	]);

const group = (key: string, name: string, done: number, range: [number, number]) =>
	finding(`volume:sets:${key}`, `${name} hard sets`, 'good', `${name} words`, [
		fig('Done', done),
		fig('Planned', 12),
		fig('Target low', range[0]),
		fig('Target high', range[1])
	]);

const record = (n: number, lift: string, what = 'Estimated 1RM') =>
	finding(`prs:w${n}:${lift}:e1rm`, `${lift}: ${what}`, 'good', 'A new record');

// The words the weekly review stores are made by the real formatter (weekly.ts: 'Done of Planned
// planned'), which joins a number and its unit with a no-break space.
const shownIn = formatIn({ weight: 'kg', distance: 'km' });
const shownMi = formatIn({ weight: 'lb', distance: 'mi' });
const metresOf = (metres: number, show = shownIn) => show(METRICS.mileage, metres, 'value');
const ranOf = (done: number, planned: number, show = shownIn) =>
	`${metresOf(done, show)} of ${metresOf(planned, show)} planned`;
const MILEAGE = finding('running:mileage', 'Distance', 'good', ranOf(24000, 24000));
const THAI = finding(
	'muay_thai:load',
	'Muay Thai load',
	'neutral',
	'2 sessions, 1 hard (RPE 8 or more)'
);
const SLEEP = finding('recovery:sleep', 'Sleep', 'good', 'Enough sleep');
const CLASH = finding(
	'conflicts:1:legs',
	'Heavy legs before class',
	'watch',
	'Both load the legs.'
);

const item = (id: string, passed: string | null = null): NextWeekItemView => ({
	id,
	label: id,
	before: '100 kg',
	after: '102.5 kg',
	why: 'Why',
	half: null,
	passed
});

const trend = (verdict: TrendView['verdict']) => ({ verdict });

interface Parts {
	adherence?: { planned: number; completed: number };
	findings?: Finding[];
	fatigue?: 'none' | 'watch' | 'high';
	nextWeek?: Pick<NextWeekView, 'state' | 'items'> | null;
	trends?: WeeklyWords['trends'];
	notes?: WeeklyWords['notes'];
	legacy?: boolean;
}

function weekly(parts: Parts = {}): WeeklyWords {
	const snapshot = {
		adherence: {
			skipped: 0,
			missed: 0,
			pct: 100,
			...(parts.adherence ?? { planned: 6, completed: 6 })
		},
		fatigue: { level: parts.fatigue ?? 'none', reasons: [] },
		brief: { findings: parts.findings ?? [] }
	} as unknown as WeeklyReviewSnapshot;
	return {
		legacy: parts.legacy ?? false,
		summary: '5 of 6 sessions done',
		snapshot,
		trends: parts.trends ?? [],
		notes: parts.notes ?? [],
		sections: reviewSections(snapshot),
		nextWeek: parts.nextWeek ?? null
	};
}

const TODAY = '2026-11-18';

// ---- 4.1 Titles and dates -----------------------------------------------------------------------

describe('titles and dates', () => {
	it('weekTitle: the day and the month, the year only outside the current one', () => {
		expect(weekTitle('2026-11-09', TODAY)).toBe('Week of 9 November');
		expect(weekTitle('2025-12-29', '2026-01-07')).toBe('Week of 29 December 2025');
		expect(weekTitle('2026-12-28', '2026-12-30')).toBe('Week of 28 December');
	});

	it('blockTitle: the name and “block”, a name that ends in block kept, a legacy one by its date', () => {
		expect(blockTitle('Base', '2026-10-05', TODAY)).toBe('Base block');
		expect(blockTitle('Base block', '2026-10-05', TODAY)).toBe('Base block');
		expect(blockTitle('Peak BLOCK', '2026-10-05', TODAY)).toBe('Peak BLOCK');
		expect(blockTitle('  Build ', null, TODAY)).toBe('Build block');
		expect(blockTitle(null, '2026-10-05', TODAY)).toBe('Block of 5 October');
		expect(blockTitle('', '2025-10-06', TODAY)).toBe('Block of 6 October 2025');
		expect(blockTitle(null, null, TODAY)).toBe(UNNAMED_BLOCK);
	});

	it('weekSpan: within a month and across two', () => {
		expect(weekSpan('2026-11-09')).toBe('Monday 9 to Sunday 15 November');
		expect(weekSpan('2026-10-26')).toBe('Monday 26 October to Sunday 1 November');
	});

	it('blockSpan: its weeks in words, then its dates', () => {
		expect(blockSpan('2026-10-05', '2026-11-01')).toBe('Four weeks, 5 October to 1 November');
		expect(blockSpan('2026-11-02', '2026-11-08')).toBe('One week, 2 November to 8 November');
		expect(blockSpan('2026-01-05', '2026-03-29')).toBe('12 weeks, 5 January to 29 March');
	});

	it('startWords: today, within six days, further on', () => {
		const at = (first: string) => startWords({ week: { first } }, '2026-11-04');
		expect(at('2026-11-04')).toEqual({ row: 'Today, 4 November', starting: 'starting today' });
		// From Wednesday the coming week's Monday is 'Next Monday' (Paper B2), not 'This'.
		expect(at('2026-11-09')).toEqual({
			row: 'Next Monday, 9 November',
			starting: 'starting Monday 9 November'
		});
		expect(startWords({ week: { first: '2026-11-09' } }, '2026-11-08').row).toBe(
			'Next Monday, 9 November'
		);
		// A Monday is Next only in the coming week: this week's own Monday has passed, so it is today.
		expect(startWords({ week: { first: '2026-11-02' } }, '2026-11-04').row).toBe(
			'Today, 4 November'
		);
		expect(at('2026-11-10')).toEqual({
			row: 'This Tuesday, 10 November',
			starting: 'starting Tuesday'
		});
		expect(at('2026-11-11')).toEqual({
			row: 'Next Wednesday, 11 November',
			starting: 'starting Wednesday 11 November'
		});
		// A first day that is not after today starts today.
		expect(at('2026-11-02').row).toBe('Today, 4 November');
		// Today is a Monday: the next one is a week away.
		expect(startWords({ week: { first: '2026-11-09' } }, '2026-11-02')).toEqual({
			row: 'Next Monday, 9 November',
			starting: 'starting Monday 9 November'
		});
	});

	it('startLabel: the amber’s words, the weekday it starts, today, or no name', () => {
		expect(startLabel('Build', '2026-11-09', '2026-11-04')).toBe('Start Build on Monday');
		expect(startLabel('Build', '2026-11-04', '2026-11-04')).toBe('Start Build today');
		// A first day that is not after today starts today.
		expect(startLabel(' Build ', '2026-11-02', '2026-11-04')).toBe('Start Build today');
		expect(startLabel('', '2026-11-09', '2026-11-04')).toBe('Start your next block on Monday');
		expect(startLabel('  ', '2026-11-04', '2026-11-04')).toBe('Start your next block today');
	});

	it('nextSubline: how many weeks, in words, and when it starts', () => {
		const at = (weeks: number, first: string) =>
			nextSubline(weeks, { week: { first } }, '2026-11-04');
		expect(at(4, '2026-11-04')).toBe('Four weeks, starting today');
		expect(at(1, '2026-11-10')).toBe('One week, starting Tuesday');
		expect(at(12, '2026-11-09')).toBe('12 weeks, starting Monday 9 November');
	});
});

// ---- 4.2 The weekly statement -------------------------------------------------------------------

describe('the weekly statement', () => {
	it('first clause: a full week, sessions done, sessions with nothing planned, a week off', () => {
		expect(weeklyStatement(weekly())).toBe('A full week');
		expect(weeklyStatement(weekly({ adherence: { planned: 6, completed: 5 } }))).toBe(
			'Five of six sessions done'
		);
		expect(weeklyStatement(weekly({ adherence: { planned: 14, completed: 12 } }))).toBe(
			'12 of 14 sessions done'
		);
		expect(weeklyStatement(weekly({ adherence: { planned: 0, completed: 3 } }))).toBe(
			'Three sessions, with nothing planned'
		);
		expect(weeklyStatement(weekly({ adherence: { planned: 0, completed: 1 } }))).toBe(
			'One session, with nothing planned'
		);
		expect(weeklyStatement(weekly({ adherence: { planned: 0, completed: 0 } }))).toBe('A week off');
	});

	it('changes ahead: one thing, or n things should change', () => {
		const open = (...items: NextWeekItemView[]) => ({ state: 'open' as const, items });
		expect(weeklyStatement(weekly({ nextWeek: open(item('a')) }))).toBe(
			'A full week. One thing should change'
		);
		expect(weeklyStatement(weekly({ nextWeek: open(item('a'), item('b')) }))).toBe(
			'A full week. Two things should change'
		);
		// Partly past: only the changes still ahead count.
		const partly = {
			state: 'partly_past' as const,
			items: [item('a'), item('b', 'Monday has passed')]
		};
		expect(weeklyStatement(weekly({ nextWeek: partly }))).toBe(
			'A full week. One thing should change'
		);
		// Every one passed: nothing to decide, so the next part applies.
		const past = { state: 'all_past' as const, items: [item('a', 'Monday has passed')] };
		expect(weeklyStatement(weekly({ nextWeek: past }))).toBe('A full week');
	});

	it('a deload: next week should be easier', () => {
		expect(
			weeklyStatement(
				weekly({
					adherence: { planned: 6, completed: 4 },
					nextWeek: { state: 'deload', items: [] }
				})
			)
		).toBe('Four of six sessions done. Next week should be easier');
	});

	it('records: a record, or n records, joined with “, and”', () => {
		const one = [record(1, 'Squat')];
		expect(weeklyStatement(weekly({ findings: one }))).toBe('A full week, and a record');
		const two = [record(1, 'Squat'), record(2, 'Bench press')];
		expect(weeklyStatement(weekly({ findings: two }))).toBe('A full week, and two records');
		expect(
			weeklyStatement(weekly({ adherence: { planned: 6, completed: 5 }, findings: two }))
		).toBe('Five of six sessions done, and two records');
	});

	it('high fatigue: time to ease off', () => {
		expect(weeklyStatement(weekly({ fatigue: 'high' }))).toBe('A full week. Time to ease off');
		expect(weeklyStatement(weekly({ fatigue: 'watch' }))).toBe('A full week');
	});

	it('takes the first that applies: changes, then a deload, then records, then fatigue', () => {
		const everything = {
			findings: [record(1, 'Squat')],
			fatigue: 'high' as const
		};
		expect(
			weeklyStatement(weekly({ ...everything, nextWeek: { state: 'open', items: [item('a')] } }))
		).toBe('A full week. One thing should change');
		expect(
			weeklyStatement(weekly({ ...everything, nextWeek: { state: 'deload', items: [] } }))
		).toBe('A full week. Next week should be easier');
		expect(weeklyStatement(weekly(everything))).toBe('A full week, and a record');
	});

	it('a legacy review says its stored summary and nothing else', () => {
		const legacy = { ...weekly({ legacy: true }), snapshot: null };
		expect(weeklyStatement(legacy)).toBe('5 of 6 sessions done');
		expect(weeklyDetailLines(legacy)).toEqual([]);
	});
});

// ---- 4.3 The block statement --------------------------------------------------------------------

const BLOCK_SNAPSHOT = {
	version: 1,
	block: {
		lineage: 'l',
		name: 'Base',
		phase: 'accumulation',
		from: '2026-10-05',
		to: '2026-11-01',
		weeks: 4
	},
	adherence: {
		...{ planned: 24, completed: 23, skipped: 1, missed: 0, pct: 95.8 },
		...{ verdictsWithheld: false, weeks: [], oftenMissed: [] }
	},
	goals: [],
	effectiveness: [],
	volume: [],
	fatigue: { level: 'none', reasons: [], deloadPlanned: false },
	deloadNeed: { verdict: 'not_needed', reasons: [] },
	next: { name: 'Build', phase: 'intensification', startsOn: '2026-11-02' },
	brief: { kind: 'cycle', from: '2026-10-05', to: '2026-11-01', summary: 'Base', findings: [] }
} as unknown as CycleReviewSnapshot;

const preview = (name: string) => ({ name }) as never;

function block(parts: Partial<BlockWords> = {}): BlockWords {
	return {
		legacy: false,
		summary: 'Base: 23 of 24 sessions done.',
		snapshot: BLOCK_SNAPSHOT,
		sections: [],
		next: null,
		...parts
	};
}

describe('the block statement', () => {
	it('the next block is ready to start, ready to plan, or planned', () => {
		const open = (name: string) => ({ state: 'open' as const, previews: [preview(name)] });
		expect(blockStatement(block({ next: open('Build') }))).toBe(
			'Base is done. Build is ready to start'
		);
		expect(blockStatement(block({ next: open('') }))).toBe(
			'Base is done. Your next block is ready to plan'
		);
		expect(blockStatement(block({ next: { state: 'applied', previews: [] } }))).toBe(
			'Base is done. Build is planned'
		);
		const unnamed = { ...BLOCK_SNAPSHOT, next: null } as unknown as CycleReviewSnapshot;
		expect(
			blockStatement(block({ snapshot: unnamed, next: { state: 'applied', previews: [] } }))
		).toBe('Base is done. Your next block is planned');
	});

	it('says nothing more once the next block was turned down or went out of date, or has none', () => {
		for (const state of ['decided_elsewhere', 'superseded'] as const)
			expect(blockStatement(block({ next: { state, previews: [] } }))).toBe('Base is done');
		expect(blockStatement(block())).toBe('Base is done');
	});

	it('a legacy review says its stored summary', () => {
		expect(blockStatement(block({ legacy: true, snapshot: null }))).toBe(
			'Base: 23 of 24 sessions done.'
		);
	});
});

// ---- 4.4 Row values -----------------------------------------------------------------------------

describe('the reading while it is being written (6.3)', () => {
	const MINUTE = 'It takes about a minute, and you can leave.';

	it('a week: all of the sessions when every planned one was done, else the ones done', () => {
		const weekly = (completed: number, planned: number) =>
			writingWords({ kind: 'weekly', counts: { completed, planned } });
		expect(weekly(6, 6)).toBe(`I’m going through all six sessions. ${MINUTE}`);
		expect(weekly(5, 6)).toBe(`I’m going through your five sessions. ${MINUTE}`);
		expect(weekly(12, 12)).toBe(`I’m going through all 12 sessions. ${MINUTE}`);
		expect(weekly(3, 0)).toBe(`I’m going through your three sessions. ${MINUTE}`);
	});

	it('a week of one session, or none, or with no counts, is your session or your week', () => {
		const weekly = (completed: number, planned: number) =>
			writingWords({ kind: 'weekly', counts: { completed, planned } });
		expect(weekly(1, 1)).toBe(`I’m going through your session. ${MINUTE}`);
		expect(weekly(1, 4)).toBe(`I’m going through your session. ${MINUTE}`);
		expect(weekly(0, 5)).toBe(`I’m going through your week. ${MINUTE}`);
		expect(writingWords({ kind: 'weekly', counts: null })).toBe(
			`I’m going through your week. ${MINUTE}`
		);
	});

	it('a block: its weeks and name', () => {
		expect(writingWords({ kind: 'cycle', weeks: 4, name: 'Base' })).toBe(
			`I’m going through the four weeks of Base. ${MINUTE}`
		);
		expect(writingWords({ kind: 'cycle', weeks: 1, name: 'Base' })).toBe(
			`I’m going through the one week of Base. ${MINUTE}`
		);
		expect(writingWords({ kind: 'cycle', weeks: 12, name: null })).toBe(
			`I’m going through the 12 weeks. ${MINUTE}`
		);
		expect(writingWords({ kind: 'cycle', weeks: null, name: 'Base' })).toBe(
			`I’m going through your Base block. ${MINUTE}`
		);
		expect(writingWords({ kind: 'cycle', weeks: null, name: 'Base block' })).toBe(
			`I’m going through your Base block. ${MINUTE}`
		);
		expect(writingWords({ kind: 'cycle', weeks: null, name: null })).toBe(
			`I’m going through your block. ${MINUTE}`
		);
	});
});

describe('row values', () => {
	it('Sessions: completed of planned, done with nothing planned, none on a legacy review', () => {
		expect(sessionsValue({ completed: 6, planned: 6 })).toBe('6 of 6');
		expect(sessionsValue({ completed: 23, planned: 24 })).toBe('23 of 24');
		expect(sessionsValue({ completed: 3, planned: 0 })).toBe('3 done');
		expect(sessionsValue(null)).toBeNull();
	});

	it('Records: each lift once, joined a, a and b, a, b and c; none this week', () => {
		expect(recordsValue([])).toBe('None this week');
		expect(recordsValue(['Squat: Estimated 1RM'])).toBe('Squat');
		expect(recordsValue(['Squat: Estimated 1RM', 'Squat: Volume (3 reps)'])).toBe('Squat');
		expect(recordsValue(['Squat: Estimated 1RM', 'Bench press: Estimated 1RM'])).toBe(
			'Squat and bench press'
		);
		expect(
			recordsValue(['Squat: Volume', 'Bench press: Volume', 'Deadlift: Volume', 'Squat: Reps'])
		).toBe('Squat, bench press and deadlift');
	});

	it('Next week: the value of every state the decision does not replace', () => {
		const value = (state: NextWeekView['state'], version: number | null = null) =>
			nextWeekValue(state, version);
		expect(value('no_ops')).toBe('Stays as planned');
		expect(value('rejected')).toBe('Kept as planned');
		expect(value('applied', 4)).toBe('Changed, version 4');
		expect(value('applied')).toBe('Changed');
		expect(value('waiting')).toBe('Being applied');
		expect(value('superseded')).toBe('Your plan changed since');
		expect(value('all_past')).toBe('Too late to change');
		expect(value('late')).toBe('Too late to change');
		expect(value('boundary')).toBe('A new block starts');
		expect(value('no_program')).toBe('No program yet');
		expect(value('late_deload')).toBe('Too late to deload');
		expect(value('superseded_deload')).toBe('Out of date');
		for (const open of ['open', 'partly_past', 'deload'] as const) expect(value(open)).toBeNull();
	});

	it('Next block: planned with its version, not planned, out of date', () => {
		expect(nextBlockValue('applied', 3)).toBe('Planned, version 3');
		expect(nextBlockValue('applied', null)).toBe('Planned');
		expect(nextBlockValue('decided_elsewhere', null)).toBe('Not planned');
		expect(nextBlockValue('superseded', null)).toBe('Out of date');
		expect(nextBlockValue('open', null)).toBeNull();
	});
});

// ---- 4.5 The weekly detail's lines --------------------------------------------------------------

const line = (parts: Parts, part: string) =>
	weeklyDetailLines(weekly(parts)).find((l) => l.part === part)?.value;

describe('the weekly detail’s lines', () => {
	it('are in order, and Clashes and Records are always there', () => {
		expect(weeklyDetailLines(weekly()).map((l) => [l.part, l.name, l.value])).toEqual([
			['sessions', 'Sessions', '6 of 6'],
			['conflicts', 'Clashes', 'None'],
			['prs', 'Records', 'None this week']
		]);
		const all = weekly({
			findings: [
				lift('squat', 'Squat', 8, 8),
				group('chest', 'Chest', 14, [10, 20]),
				MILEAGE,
				THAI,
				SLEEP,
				CLASH,
				record(1, 'Squat')
			],
			trends: [trend({ verdict: 'normal_variation' })]
		});
		expect(weeklyDetailLines(all).map((l) => [l.part, l.name])).toEqual([
			['sessions', 'Sessions'],
			['trends', 'Trends'],
			['rpe', 'Effort'],
			['volume', 'Hard sets'],
			['running', 'Running'],
			['muay-thai', 'Muay Thai'],
			['recovery', 'Recovery'],
			['conflicts', 'Clashes'],
			['prs', 'Records']
		]);
	});

	it('Sessions is left out of a week with no counts, and counts with nothing planned', () => {
		expect(line({ adherence: { planned: 0, completed: 2 } }, 'sessions')).toBe('2 done');
	});

	it('Trends: the verdict counts, non-zero ones in order up, down, steady, too soon', () => {
		const up = trend({ verdict: 'real_trend', direction: 'up', good: true });
		const lowerIsBetter = trend({ verdict: 'real_trend', direction: 'down', good: true });
		const worse = trend({ verdict: 'real_trend', direction: 'up', good: false });
		const rising = trend({ verdict: 'real_trend', direction: 'up', good: null });
		const falling = trend({ verdict: 'real_trend', direction: 'down', good: null });
		const steady = trend({ verdict: 'normal_variation' });
		const soon = trend({ verdict: 'insufficient_data', have: 2, need: 6, unit: 'weeks' });
		expect(trendsValue([steady, up, steady, steady])).toBe('1 up, 3 steady');
		// A real trend is up when it is better (or rising with no better way), down when worse (or falling).
		expect(trendsValue([soon, worse, lowerIsBetter, rising, falling])).toBe(
			'2 up, 2 down, 1 too soon'
		);
		expect(trendsValue([soon])).toBe('1 too soon');
		expect(trendsValue([])).toBeNull();
		expect(weeklyDetailLines(weekly()).some((l) => l.part === 'trends')).toBe(false);
	});

	it('Effort: as hard as planned, one name, two, three or more, some of each, no chart', () => {
		const effort = (...lifts: [string, string, number, number][]) =>
			line({ findings: lifts.map(([key, name, a, t]) => lift(key, name, a, t)) }, 'rpe');
		expect(effort(['squat', 'Back squat', 8, 8])).toBe('As hard as planned');
		expect(effort(['bench', 'Bench press', 9, 8])).toBe('Bench press felt harder');
		expect(effort(['bench', 'Bench press', 9, 8], ['squat', 'Back squat', 10, 8])).toBe(
			'Bench press and back squat felt harder'
		);
		expect(
			effort(['a', 'Bench press', 9, 8], ['b', 'Back squat', 10, 8], ['c', 'Deadlift', 9.5, 8])
		).toBe('3 lifts felt harder');
		expect(effort(['bench', 'Bench press', 7, 8])).toBe('Bench press felt easier');
		expect(effort(['bench', 'Bench press', 9, 8], ['squat', 'Back squat', 6, 8])).toBe(
			'Some harder, some easier'
		);
		// Only the average: no lift, so no chart; the section's own words after its label.
		const average = finding('rpe:average', 'Average RPE', 'good', 'About right');
		expect(line({ findings: [average] }, 'rpe')).toBe('About right');
	});

	it('Hard sets: in range, one group low, two, three or more, high, one of each, no range rows', () => {
		const sets = (...groups: [string, string, number][]) =>
			line(
				{ findings: groups.map(([key, name, done]) => group(key, name, done, [10, 20])) },
				'volume'
			);
		expect(sets(['chest', 'Chest', 14], ['quads', 'Quads', 12])).toBe('In range');
		expect(sets(['chest', 'Chest', 6], ['quads', 'Quads', 12])).toBe('Chest low');
		expect(sets(['chest', 'Chest', 6], ['back', 'Back', 4], ['quads', 'Quads', 12])).toBe(
			'Chest and back low'
		);
		expect(
			sets(['chest', 'Chest', 6], ['back', 'Back', 4], ['quads', 'Quads', 2], ['x', 'Arms', 12])
		).toBe('3 groups low');
		expect(sets(['chest', 'Chest', 26], ['quads', 'Quads', 12])).toBe('Chest high');
		expect(sets(['chest', 'Chest', 6], ['quads', 'Quads', 26], ['back', 'Back', 30])).toBe(
			'Chest low, quads high'
		);
		const unranged = finding('volume:tonnage', 'Tonnage', 'neutral', '6,200 kg');
		expect(line({ findings: [unranged] }, 'volume')).toBe('6,200 kg');
	});

	it('Running: planned as “of”, else the words as they are', () => {
		// The stored words hold a no-break space between a number and its unit.
		expect(MILEAGE.verdict.words).toBe(`24${NBSP}km of 24${NBSP}km planned`);
		expect(line({ findings: [MILEAGE] }, 'running')).toBe(`24 of 24${NBSP}km`);
		const mi = finding('running:mileage', 'Distance', 'good', ranOf(20116.8, 24140.16, shownMi));
		expect(mi.verdict.words).toBe(`12.5${NBSP}mi of 15${NBSP}mi planned`);
		expect(line({ findings: [mi] }, 'running')).toBe(`12.5 of 15${NBSP}mi`);
		const unplanned = finding('running:mileage', 'Distance', 'neutral', metresOf(18000));
		expect(line({ findings: [unplanned] }, 'running')).toBe(`18${NBSP}km`);
		// Plain spaces, as a hand-written fixture would have them, read the same.
		const plain = finding('running:mileage', 'Distance', 'good', '24 km of 24 km planned');
		expect(line({ findings: [plain] }, 'running')).toBe(`24 of 24${NBSP}km`);
	});

	it('Muay Thai: classes, with the hard ones and without the parenthesis', () => {
		expect(line({ findings: [THAI] }, 'muay-thai')).toBe('2 classes, 1 hard');
		const one = finding(
			'muay_thai:load',
			'Muay Thai load',
			'neutral',
			'1 session, 0 hard (RPE 8 or more)'
		);
		expect(line({ findings: [one] }, 'muay-thai')).toBe('1 class, 0 hard');
	});

	it('Recovery: the fatigue level in words', () => {
		expect(line({ findings: [SLEEP], fatigue: 'none' }, 'recovery')).toBe('No warning signs');
		expect(line({ findings: [SLEEP], fatigue: 'watch' }, 'recovery')).toBe('Worth watching');
		expect(line({ findings: [SLEEP], fatigue: 'high' }, 'recovery')).toBe('Time to ease off');
	});

	it('Clashes: none, the one clash’s headline, or a count', () => {
		expect(line({}, 'conflicts')).toBe('None');
		expect(line({ findings: [CLASH] }, 'conflicts')).toBe('Heavy legs before class');
		const two = finding(
			'conflicts:2:run',
			'Long run after sparring',
			'watch',
			'Both load the legs.'
		);
		expect(line({ findings: [CLASH, two] }, 'conflicts')).toBe('2 clashes');
	});

	it('Records: the lifts, or none', () => {
		expect(line({}, 'prs')).toBe('None this week');
		expect(line({ findings: [record(1, 'Squat'), record(2, 'Bench press')] }, 'prs')).toBe(
			'Squat and bench press'
		);
	});
});

// ---- 9.2 to 9.4 The pages of a weekly review ----------------------------------------------------

describe('the pages of a weekly review', () => {
	const part = (parts: Parts, id: string) => weeklyParts(weekly(parts)).find((p) => p.id === id);

	it('a trend is counted under one word, which its row on the Trends page carries', () => {
		expect(trendWord(trend({ verdict: 'real_trend', direction: 'up', good: true }))).toBe('up');
		expect(trendWord(trend({ verdict: 'real_trend', direction: 'up', good: false }))).toBe('down');
		expect(trendWord(trend({ verdict: 'real_trend', direction: 'down', good: true }))).toBe('up');
		expect(trendWord(trend({ verdict: 'real_trend', direction: 'down', good: null }))).toBe('down');
		expect(trendWord(trend({ verdict: 'normal_variation' }))).toBe('steady');
		expect(
			trendWord(trend({ verdict: 'insufficient_data', have: 2, need: 6, unit: 'weeks' }))
		).toBe('too soon');
	});

	it('a baseline week has no trend, so its note is the Trends line, and the page keeps it reachable', () => {
		const notes = [{ label: 'Baseline established' }];
		expect(line({ notes }, 'trends')).toBe('Baseline established');
		expect(part({ notes }, 'trends')).toMatchObject({ statement: 'Baseline established' });
		// A real trend counts as it does, whatever the notes say.
		expect(line({ notes, trends: [trend({ verdict: 'normal_variation' })] }, 'trends')).toBe(
			'1 steady'
		);
		expect(weeklyDetailLines(weekly()).some((l) => l.part === 'trends')).toBe(false);
	});

	it('Sessions says its counts: all done, some done, nothing planned, a week off', () => {
		expect(sessionsStatement({ completed: 6, planned: 6 })).toBe('Six of six sessions done');
		expect(sessionsStatement({ completed: 5, planned: 6 })).toBe('Five of six sessions done');
		expect(sessionsStatement({ completed: 12, planned: 14 })).toBe('12 of 14 sessions done');
		expect(sessionsStatement({ completed: 3, planned: 0 })).toBe(
			'Three sessions, with nothing planned'
		);
		expect(sessionsStatement({ completed: 1, planned: 0 })).toBe(
			'One session, with nothing planned'
		);
		expect(sessionsStatement({ completed: 0, planned: 0 })).toBe('A week off');
	});

	it('are the detail first, then one for each line of it, named as the line is', () => {
		const all = weekly({
			findings: [
				lift('bench', 'Bench press', 9, 8),
				MILEAGE,
				THAI,
				SLEEP,
				CLASH,
				record(1, 'Squat')
			],
			trends: [trend({ verdict: 'normal_variation' })]
		});
		expect(weeklyParts(all).map((p) => [p.id, p.title])).toEqual([
			['detail', 'The week in detail'],
			['sessions', 'Sessions'],
			['trends', 'Trends'],
			['rpe', 'Effort'],
			['running', 'Running'],
			['muay-thai', 'Muay Thai'],
			['recovery', 'Recovery'],
			['conflicts', 'Clashes'],
			['prs', 'Records']
		]);
		expect(weeklyParts(all).map((p) => p.id)).toEqual([
			'detail',
			...weeklyDetailLines(all).map((l) => l.part)
		]);
		// A part the review has no line for is not one of them: it is a 404.
		expect(part({}, 'rpe')).toBeUndefined();
		expect(part({}, 'trends')).toBeUndefined();
	});

	it('the detail says “The week”; Sessions its counts; a section its line’s value, sentence case', () => {
		expect(part({}, 'detail')).toMatchObject({ statement: 'The week', lead: null });
		expect(part({ adherence: { planned: 6, completed: 5 } }, 'sessions')).toMatchObject({
			statement: 'Five of six sessions done',
			lead: null
		});
		expect(part({ findings: [lift('bench', 'Bench press', 9, 8)] }, 'rpe')).toMatchObject({
			statement: 'Bench press felt harder'
		});
		expect(part({ findings: [group('chest', 'Chest', 6, [10, 20])] }, 'volume')).toMatchObject({
			statement: 'Chest low'
		});
		expect(part({ findings: [THAI] }, 'muay-thai')?.statement).toBe('2 classes, 1 hard');
		expect(part({ fatigue: 'high', findings: [SLEEP] }, 'recovery')?.statement).toBe(
			'Time to ease off'
		);
	});

	it('a section’s lead is what its verdict adds, and nothing when it says the statement again', () => {
		// One clash: its headline is the line's value and all the verdict says, so there is no lead.
		expect(part({ findings: [CLASH] }, 'conflicts')).toMatchObject({
			statement: 'Heavy legs before class',
			lead: null
		});
		// Two: the line says how many, and the verdict names the first and says there is more.
		const two = finding(
			'conflicts:2:run',
			'Long run after sparring',
			'watch',
			'Both load the legs.'
		);
		expect(part({ findings: [CLASH, two] }, 'conflicts')).toMatchObject({
			statement: '2 clashes',
			lead: 'Heavy legs before class and 1 more'
		});
		const unplanned = finding('running:mileage', 'Distance', 'neutral', metresOf(18000));
		expect(part({ findings: [unplanned] }, 'running')).toMatchObject({
			statement: `18${NBSP}km`,
			lead: null
		});
	});

	it('a review written before M6 has none', () => {
		expect(weeklyParts(weekly({ legacy: true }))).toEqual([]);
	});
});

// ---- 4.5 The block detail's lines ---------------------------------------------------------------

const SQUAT = '11111111-1111-4111-8111-111111111111';
const CURL = '22222222-2222-4222-8222-222222222222';
const BENCH = '33333333-3333-4333-8333-333333333333';
const FROM = '2026-10-05';

function cycleView(
	snapshot: Partial<CycleReviewSnapshot>,
	distance: number[] | null = [16000, 24000],
	firstActivity: string | null = FROM
) {
	const base = { ...BLOCK_SNAPSHOT, ...snapshot } as CycleReviewSnapshot;
	return {
		snapshot: base,
		firstActivity,
		progression: {
			lifts: [
				{
					exercise: SQUAT,
					points: [
						{ on: FROM, kg: 100 },
						{ on: '2026-10-12', kg: 102 },
						{ on: '2026-10-19', kg: 103 },
						{ on: '2026-10-26', kg: 105 }
					]
				},
				{
					exercise: BENCH,
					points: [
						{ on: FROM, kg: 80 },
						{ on: '2026-10-12', kg: 80 },
						{ on: '2026-10-19', kg: 80 }
					]
				}
			],
			distance:
				distance && distance.map((metres, i) => ({ weekStartsOn: addDays(FROM, 7 * i), metres })),
			units: { weight: 'kg', distance: 'km' }
		}
	} as unknown as CycleReviewView;
}

function blockOf(
	snapshot: Partial<CycleReviewSnapshot>,
	distance?: number[] | null,
	firstActivity?: string | null
): BlockWords {
	const view = cycleView(snapshot, distance, firstActivity);
	return block({ snapshot: view.snapshot, sections: cycleSections(view) });
}

const FINDINGS: Finding[] = [
	finding('adherence', 'Planned against completed', 'good', '23 of 24 sessions done'),
	finding('verdicts:strength', 'Strength progression', 'good', '1 of 2 main lifts progressed'),
	finding('verdicts:mileage', 'Weekly distance', 'neutral', 'Within normal variation'),
	finding(`effectiveness:${SQUAT}`, 'Back squat (main lift)', 'good', 'Progressed: up 5 kg'),
	finding(`effectiveness:${BENCH}`, 'Bench press (main lift)', 'neutral', 'Held'),
	finding(`effectiveness:${CURL}`, 'Curl', 'neutral', 'Held: stalled'),
	finding('goals:g1:strength', 'Squat 140 kg', 'good', '12.5 kg to go'),
	finding('goals:g2:pace', '5 km in 25 minutes', 'watch', 'Behind'),
	finding('goals:g3:sessions', 'Train four times a week', 'good', 'On course'),
	finding('fatigue:deload', 'Deload need', 'neutral', 'A deload is worth considering')
];

const effectiveness = (verdict: 'progressed' | 'held', exercise: string, main = true) => ({
	...{ exercise, main, verdict, exposures: 8, firstKg: 100, lastKg: 105 },
	stalled: verdict === 'held'
});

const FULL = {
	brief: { ...BLOCK_SNAPSHOT.brief, findings: FINDINGS },
	effectiveness: [
		effectiveness('progressed', SQUAT),
		effectiveness('held', BENCH),
		effectiveness('held', CURL, false)
	],
	volume: [
		{ weekStartsOn: FROM, group: 'quads', planned: 12, achieved: 14, target: [10, 20] },
		{ weekStartsOn: '2026-10-12', group: 'quads', planned: 12, achieved: 14, target: [10, 20] }
	],
	deloadNeed: { verdict: 'consider', reasons: [] }
} as unknown as Partial<CycleReviewSnapshot>;

const blockLine = (parts: BlockWords, part: string) =>
	blockDetailLines(parts).find((l) => l.part === part)?.value;

describe('the block detail’s lines', () => {
	it('are in order', () => {
		expect(blockDetailLines(blockOf(FULL)).map((l) => [l.part, l.name])).toEqual([
			['sessions', 'Sessions'],
			['goals', 'Goals'],
			['strength', 'Strength'],
			['endurance', 'Running'],
			['fatigue', 'Fatigue'],
			['volume', 'Hard sets'],
			['effectiveness', 'Exercises'],
			['adherence', 'Easier week']
		]);
	});

	it('Sessions as the weekly’s; Goals on course of all, or none set', () => {
		expect(blockLine(blockOf(FULL), 'sessions')).toBe('23 of 24');
		expect(blockLine(blockOf(FULL), 'goals')).toBe('2 of 3 on course');
		expect(blockLine(blockOf({}), 'goals')).toBe('None set');
	});

	it('Strength: the lifts whose change is up, or the verdict without a progression', () => {
		expect(blockLine(blockOf(FULL), 'strength')).toBe('1 of 2 lifts up');
		const view = cycleView(FULL);
		const none = block({
			snapshot: view.snapshot,
			sections: cycleSections({ ...view, progression: null } as CycleReviewView)
		});
		expect(blockLine(none, 'strength')).toBe('1 of 2 main lifts progressed');
	});

	it('Running: the first and the last week’s distance a week, one number when equal, the verdict with none', () => {
		expect(blockLine(blockOf(FULL), 'endurance')).toBe(`16 to 24${NBSP}km a week`);
		expect(blockLine(blockOf(FULL, [20000, 20000]), 'endurance')).toBe(`20${NBSP}km a week`);
		expect(blockLine(blockOf(FULL, null), 'endurance')).toBe('Within normal variation');
	});

	it('Running counts the weeks from the owner’s first activity, the chart draws them all', () => {
		// The block's four weeks (5, 12, 19 and 26 October) run 0, 0, 8 and 16 km.
		const endurance = (first: string | null) =>
			cycleSections(cycleView(FULL, [0, 0, 8000, 16000], first)).find((s) => s.id === 'endurance')!;
		const value = (first: string | null) => weeklyDistanceValue(endurance(first));
		// Its first week off counts when the owner began that week or before: 0 to 16 km.
		expect(value('2026-10-05')).toBe(`0 to 16${NBSP}km a week`);
		expect(value('2026-10-14')).toBe(`0 to 16${NBSP}km a week`);
		// Began on Wed 21 October: its Monday (19 October) is the first counted week.
		expect(value('2026-10-21')).toBe(`8 to 16${NBSP}km a week`);
		// Began in the block's last week: that week alone, so one number.
		expect(value('2026-10-30')).toBe(`16${NBSP}km a week`);
		// Before the block, nothing ever logged, or after the block: every week of the block counts.
		expect(value('2026-09-01')).toBe(`0 to 16${NBSP}km a week`);
		expect(value(null)).toBe(`0 to 16${NBSP}km a week`);
		expect(value('2026-11-03')).toBe(`0 to 16${NBSP}km a week`);
		// The chart is never trimmed, and its summary says what the stored figures beside it say.
		const section = endurance('2026-10-30');
		expect(section.charts![0]!.data.slots).toHaveLength(4);
		expect(section.charts![0]!.summary).toBe(
			`24${NBSP}km over the block: 0${NBSP}km in its first week, 16${NBSP}km in its last.`
		);
	});

	it('Fatigue, Hard sets and the easier week: each in words', () => {
		const level = (name: 'none' | 'watch' | 'high') =>
			blockLine(
				blockOf({ ...FULL, fatigue: { level: name, reasons: [], deloadPlanned: false } }),
				'fatigue'
			);
		expect([level('none'), level('watch'), level('high')]).toEqual([
			'Low, no build-up',
			'Building up',
			'High'
		]);
		expect(blockLine(blockOf(FULL), 'volume')).toBe('In range');
		const need = (verdict: 'not_needed' | 'consider' | 'needed') =>
			blockLine(blockOf({ ...FULL, deloadNeed: { verdict, reasons: [] } }), 'adherence');
		expect([need('not_needed'), need('consider'), need('needed')]).toEqual([
			'Not needed yet',
			'Worth considering',
			'Needed'
		]);
	});

	it('Strength counts a lift up only when its change shows as more than nothing', () => {
		// Squat +5 kg is up; bench +0.03 kg shows as 0 kg, so it is not.
		const view = cycleView(FULL);
		view.progression!.lifts[1]!.points.at(-1)!.kg = 80.03;
		const sections = cycleSections(view);
		expect(blockLine(block({ snapshot: view.snapshot, sections }), 'strength')).toBe(
			'1 of 2 lifts up'
		);
	});

	it('Exercises: keep and swap in digits, or keep all', () => {
		expect(blockLine(blockOf(FULL), 'effectiveness')).toBe('Keep 2, swap 1');
		const kept = { ...FULL, effectiveness: [effectiveness('progressed', SQUAT)] };
		expect(blockLine(blockOf(kept), 'effectiveness')).toBe('Keep all 1');
	});

	it('the lead lift: its name and how it moved', () => {
		const lead = (kg: number) => {
			const view = cycleView(FULL);
			view.progression!.lifts[0]!.points.at(-1)!.kg = kg;
			return leadLift(cycleSections(view));
		};
		expect(lead(105)).toEqual({ name: 'Back squat', value: `Up 5${NBSP}kg` });
		expect(lead(97.5)).toEqual({ name: 'Back squat', value: `Down 2.5${NBSP}kg` });
		expect(lead(100)).toEqual({ name: 'Back squat', value: 'No change' });
		// A change the words round to nothing is no change, in either direction and either unit.
		expect(lead(100.03)).toEqual({ name: 'Back squat', value: 'No change' });
		expect(lead(99.97)).toEqual({ name: 'Back squat', value: 'No change' });
		expect(lead(100.1)).toEqual({ name: 'Back squat', value: `Up 0.1${NBSP}kg` });
		expect(leadLift([])).toBeNull();
	});
});

// ---- The review to read, and the list’s words ---------------------------------------------------

const week = (monday: string): ListedReview => ({
	kind: 'weekly',
	id: `id-${monday}`,
	startsOn: monday,
	endsOn: addDays(monday, 6),
	name: null,
	programId: null,
	blockLineage: null
});
/** A block's review: `lineage` of the program `programId` (the current program is P1). */
const cycle = (
	id: string,
	lineage: string,
	name: string | null = 'Base',
	programId = 'p1'
): ListedReview => ({
	kind: 'cycle',
	id,
	startsOn: '2026-10-05',
	endsOn: '2026-11-15',
	name,
	programId,
	blockLineage: lineage
});

const planned = (lineage: string, startsOn: string, endsOn: string, plannedWeeks = 2) => ({
	...{ lineage, startsOn, endsOn, plannedWeeks },
	...{ phase: 'accumulation', name: lineage, outline: false, goalRefs: [] }
});
/** The current program: its blocks, its first planned day and its last. */
const program = (
	blocks: ReturnType<typeof planned>[],
	[firstPlannedDay, lastPlannedDay] = ['2026-10-19', '2026-12-13']
) => ({ id: 'p1', blocks, firstPlannedDay, lastPlannedDay }) as unknown as PromptProgram;

// Wednesday 18 November: this week starts 16 November, last week 9 November. B1 ended on Sunday 15
// November, B2 starts on the 16th (a week before it ends, so both are in the program's plan).
const B1 = planned('b1', '2026-10-19', '2026-11-15', 4);
const B2 = planned('b2', '2026-11-16', '2026-12-13', 4);
const PLAN = program([B1, B2]);

describe('toRead: the prompt’s rules over the list', () => {
	it('first: the newest started block’s review, until seven days after it ends', () => {
		expect(toRead([week('2026-11-09'), cycle('c1', 'b1')], TODAY, PLAN)).toBe('c-c1');
		// B1 ended on the 15th: still the one to read on the 22nd, not on the 23rd.
		expect(toRead([cycle('c1', 'b1')], '2026-11-22', PLAN)).toBe('c-c1');
		expect(toRead([cycle('c1', 'b1')], '2026-11-23', PLAN)).toBeNull();
		// Newest of two (B2 has started); the order of the page does not matter.
		const two = [cycle('c1', 'b1'), cycle('c2', 'b2')];
		expect(toRead(two, TODAY, PLAN)).toBe('c-c2');
		expect(toRead([...two].reverse(), TODAY, PLAN)).toBe('c-c2');
		// A block that has not started has nothing to read yet.
		expect(toRead([cycle('c2', 'b2')], '2026-11-15', PLAN)).toBeNull();
		// A block with no planned weeks (an outline block) is never read.
		const outline = program([B1, planned('b3', '2026-11-16', '2026-12-13', 0)]);
		expect(toRead([cycle('c3', 'b3')], TODAY, outline)).toBeNull();
	});

	it('a block of an earlier program, or of none the plan names, is not read', () => {
		// The same block lineage in an earlier program is another review: the prompt asks the current one.
		expect(toRead([cycle('c0', 'b1', 'Base', 'p0')], TODAY, PLAN)).toBeNull();
		expect(toRead([cycle('c0', 'b1', 'Base', 'p0'), week('2026-11-16')], TODAY, PLAN)).toBe(
			'w-2026-11-16'
		);
		expect(toRead([cycle('c9', 'elsewhere')], TODAY, PLAN)).toBeNull();
		// A legacy block review has no lineage to name.
		const legacy: ListedReview = { ...cycle('c1', 'b1'), blockLineage: null, programId: null };
		expect(toRead([legacy], TODAY, PLAN)).toBeNull();
	});

	it('second: this week’s review, written early; third: last week’s', () => {
		const plan = program([planned('b2', '2026-10-26', '2026-12-13', 7)]);
		const items = [week('2026-11-16'), week('2026-11-09')];
		expect(toRead(items, TODAY, plan)).toBe('w-2026-11-16');
		expect(toRead([week('2026-11-09'), week('2026-11-02')], TODAY, plan)).toBe('w-2026-11-09');
		expect(toRead([week('2026-11-02')], TODAY, plan)).toBeNull();
		expect(toRead([], TODAY, plan)).toBeNull();
	});

	it('a recent block review wins over this week’s', () => {
		expect(toRead([week('2026-11-16'), cycle('c1', 'b1')], TODAY, PLAN)).toBe('c-c1');
	});

	it('a week’s Monday is the owner’s, so on a Sunday this week is still the one that began on Monday', () => {
		const plan = program([planned('b2', '2026-11-16', '2026-12-13', 4)]);
		expect(toRead([week('2026-11-16')], '2026-11-22', plan)).toBe('w-2026-11-16');
		expect(toRead([week('2026-11-16')], '2026-11-23', plan)).toBe('w-2026-11-16');
		expect(toRead([week('2026-11-16')], '2026-11-30', plan)).toBeNull();
	});

	it('a week the plan does not cover is not read: before week 1, a bridge week, after the plan', () => {
		// Before week 1: the program's first planned day is Monday 23 November.
		const early = program(
			[planned('b1', '2026-11-23', '2026-12-20', 4)],
			['2026-11-23', '2026-12-20']
		);
		expect(toRead([week('2026-11-16'), week('2026-11-09')], TODAY, early)).toBeNull();
		// A bridge week (the transition block of a late start) between B1 and B2: Thursday 12 November,
		// this week (9 November) is the bridge, last week (2 November) is B1's.
		const bridge = { ...planned('bridge', '2026-11-09', '2026-11-15', 1), phase: 'transition' };
		const late = program([planned('b1', '2026-10-05', '2026-11-08', 5), bridge, B2]);
		const items = [week('2026-11-09'), week('2026-11-02')];
		expect(toRead(items, '2026-11-12', late)).toBe('w-2026-11-02');
		expect(toRead([week('2026-11-09')], '2026-11-12', late)).toBeNull();
		// After everything planned: B1 only, last planned day Sunday 15 November. This week is not
		// covered, last week still is.
		const over = program([B1], ['2026-10-19', '2026-11-15']);
		expect(toRead([week('2026-11-16')], TODAY, over)).toBeNull();
		expect(toRead([week('2026-11-09')], TODAY, over)).toBe('w-2026-11-09');
		expect(toRead([week('2026-11-09')], '2026-11-23', over)).toBeNull();
	});

	it('without a program there is nothing to read', () => {
		expect(toRead([week('2026-11-16'), cycle('c1', 'b1')], TODAY, null)).toBeNull();
	});
});

describe('the list’s words', () => {
	it('subline: the review to read, or what the list holds', () => {
		const at = (items: ListedReview[], plan: PromptProgram | null = PLAN) =>
			listSubline(items, TODAY, plan);
		const open = program([planned('b2', '2026-10-26', '2026-12-13', 7)]);
		expect(at([week('2026-11-16')], open)).toBe('This week is ready to read');
		expect(at([week('2026-11-09')], open)).toBe('Last week is ready to read');
		expect(at([cycle('c1', 'b1', 'Base')])).toBe('Base is ready to read');
		expect(at([cycle('c1', 'b1', null)])).toBe('Your block is ready to read');
		expect(at([week('2026-11-02')], open)).toBe(LIST_SUBLINE_IDLE);
		expect(at([week('2026-11-16')], null)).toBe(LIST_SUBLINE_IDLE);
		expect(LIST_SUBLINE_IDLE).toBe('Your weeks and blocks, newest first');
	});

	it('note: this week’s review comes on Sunday, a running block says when', () => {
		const thisWeek =
			'This week’s review will be ready on Sunday, or as soon as every session is done or skipped';
		const running = { name: 'Base', endsOn: '2026-11-22' };
		expect(listNote({ weekInProgress: true, block: null })).toBe(thisWeek);
		expect(listNote({ weekInProgress: true, block: running })).toBe(
			`${thisWeek}. Base’s review comes when the block ends, on Sunday 22 November`
		);
		expect(listNote({ weekInProgress: false, block: running })).toBe(
			'Base’s review comes when the block ends, on Sunday 22 November'
		);
		expect(listNote({ weekInProgress: false, block: null })).toBeNull();
	});

	it('the empty state', () => {
		expect(EMPTY_STATEMENT).toBe('No reviews yet');
		expect(EMPTY_LEAD).toBe(
			'I’ll write the first one on Sunday, or sooner if every session this week is done or skipped'
		);
	});
});

// ---- 10.1 A finished block ----------------------------------------------------------------------

describe('readyWords', () => {
	it('says the block is finished and what it built', () => {
		expect(readyWords(BLOCK_SNAPSHOT)).toEqual({
			statement: 'Base is finished. Your review is ready',
			lead: 'Four weeks, 23 of 24 sessions. Here’s what it built, and what I’d change for Build'
		});
	});

	it('names no next block, or no counts', () => {
		const noNext = { ...BLOCK_SNAPSHOT, next: null } as unknown as CycleReviewSnapshot;
		expect(readyWords(noNext).lead).toBe(
			'Four weeks, 23 of 24 sessions. Here’s what it built, and what I’d change for your next block'
		);
		const noCounts = {
			...BLOCK_SNAPSHOT,
			adherence: { ...BLOCK_SNAPSHOT.adherence, planned: 0, completed: 0 }
		} as unknown as CycleReviewSnapshot;
		expect(readyWords(noCounts).lead).toBe(
			'Four weeks of Base. Here’s what it built, and what I’d change for Build'
		);
		const eight = {
			...BLOCK_SNAPSHOT,
			adherence: { ...BLOCK_SNAPSHOT.adherence, planned: 8, completed: 7 }
		} as unknown as CycleReviewSnapshot;
		expect(readyWords(eight).lead.startsWith('Four weeks, seven of eight sessions.')).toBe(true);
	});
});

// ---- 4.9 Document titles ------------------------------------------------------------------------

describe('document titles', () => {
	it('the list, a review, a part', () => {
		expect(LIST_DOCUMENT_TITLE).toBe('Reviews · Performance Coach');
		expect(reviewDocumentTitle(weekTitle('2026-11-09', TODAY))).toBe(
			'Week of 9 November · Reviews · Performance Coach'
		);
		expect(reviewDocumentTitle(blockTitle('Base', FROM, TODAY))).toBe(
			'Base block · Reviews · Performance Coach'
		);
		expect(partDocumentTitle(partName('weekly', 'detail')!, 'Week of 9 November')).toBe(
			'The week in detail · Week of 9 November · Performance Coach'
		);
		expect(partDocumentTitle(partName('weekly', 'rpe')!, 'Week of 9 November')).toBe(
			'Effort · Week of 9 November · Performance Coach'
		);
	});

	it('part names: every part of a week and of a block, and a part a review has not', () => {
		expect(
			['detail', 'sessions', 'trends', 'rpe', 'volume', 'running', 'muay-thai', 'recovery'].map(
				(part) => partName('weekly', part)
			)
		).toEqual([
			'The week in detail',
			'Sessions',
			'Trends',
			'Effort',
			'Hard sets',
			'Running',
			'Muay Thai',
			'Recovery'
		]);
		expect(partName('weekly', 'conflicts')).toBe('Clashes');
		expect(partName('weekly', 'prs')).toBe('Records');
		expect(
			[
				'detail',
				'sessions',
				'goals',
				'strength',
				'endurance',
				'fatigue',
				'volume',
				'effectiveness',
				'adherence'
			].map((part) => partName('cycle', part))
		).toEqual([
			'The block in detail',
			'Sessions',
			'Goals',
			'Strength',
			'Running',
			'Fatigue',
			'Hard sets',
			'Exercises',
			'Easier week'
		]);
		expect(partName('cycle', 'next', 'Build')).toBe('What changes in Build');
		expect(partName('cycle', 'next')).toBe('What changes in your next block');
		expect(partName('weekly', 'goals')).toBeNull();
		expect(partName('cycle', 'trends')).toBeNull();
		expect(partName('weekly', 'toString')).toBeNull();
	});
});
