/**
 * What a block review's own pages say (review-words.ts goalsPage, exercisesPage, blockParts and
 * blockSessionsStatement; next-block-facts.ts nextBlockFact), over the stored facts the reviews
 * route builds them from (cycle-fixtures.ts): every sentence is the builder's, read back from
 * what cycleReviewData holds, never typed beside the fixture it came from.
 */
import { describe, expect, it } from 'vitest';
import { evaluateCycle, type CycleGoal } from '#lib/domain/programming/review/cycle.ts';
import type { Finding } from '#lib/domain/programming/review/brief.ts';
import type { CycleReviewSnapshot } from '#lib/domain/programming/review/cycle-snapshot.ts';
import { cycleReviewData } from './cycle-data.ts';
import { FINDINGS, fig, finding, PREVIEW, SNAPSHOT, SQUAT, view } from './cycle-fixtures.ts';
import { nextCycleView } from './next-cycle-data.ts';
import { nextBlockFact } from './next-block-facts.ts';
import {
	blockSessionsStatement,
	exercisesPage,
	goalsPage,
	KEEP_TAP,
	KEEP_TAPS
} from './review-words.ts';

const TODAY = '2026-11-23';
const PLAN_TARGETS = {
	band: {},
	volumeFactor: 1,
	planned: {},
	label: 'From your program'
} as const;

/** The snapshot with these findings in place of its goals. */
const withGoals = (goals: Finding[]): CycleReviewSnapshot => ({
	...SNAPSHOT,
	brief: {
		...SNAPSHOT.brief,
		findings: [...FINDINGS.filter((f) => !f.id.startsWith('goals:')), ...goals]
	}
});

const goal = (id: string, level: Finding['verdict']['level'], words: string, shown?: string) =>
	finding(`goals:${id}:strength`, `Goal ${id}`, words, {
		verdict: { level, words },
		figures: shown ? [fig('Estimated 1RM', 140, shown)] : []
	});

describe('the block’s Sessions page', () => {
	it('says the week’s words in the block; a block with nothing planned or done says so', () => {
		const data = cycleReviewData(view(), [], { today: TODAY });
		const sessions = data.parts.find((p) => p.id === 'sessions')!;
		expect(sessions.statement).toBe('22 of 24 sessions done in Base');
		expect(blockSessionsStatement({ planned: 0, completed: 3 }, 'Base')).toBe(
			'Three sessions, with nothing planned in Base'
		);
		expect(blockSessionsStatement({ planned: 0, completed: 0 }, 'Base')).toBe(
			'Nothing planned or done in Base'
		);
		expect(blockSessionsStatement({ planned: 8, completed: 8 }, null)).toBe(
			'Eight of eight sessions done'
		);
	});
});

describe('Goals, as the block review sees them', () => {
	it('with no goal says so and where to set one', () => {
		expect(goalsPage(withGoals([]))).toEqual({
			statement: 'No active goals',
			rows: [],
			lead: 'Set one in Profile to see its progress here'
		});
	});

	it('counts the goals on course; a goal behind is a strong row, and the first behind is the lead', () => {
		const page = goalsPage(
			withGoals([
				goal('a', 'good', 'Target reached, as an estimate', '140 kg'),
				goal('b', 'watch', 'Hard sets within range in 1 of 4 group-weeks', '6 sets'),
				goal('c', 'good', 'Target reached, as an estimate'),
				goal('d', 'neutral', '12.5 kg to go', '127.5 kg')
			])
		);
		expect(page.statement).toBe('Two of your four goals are on course');
		expect(page.rows.map((r) => [r.label, r.value, r.behind])).toEqual([
			['Goal a', '140 kg · on course', false],
			['Goal b', '6 sets · behind', true],
			['Goal c', 'on course', false],
			['Goal d', '127.5 kg · too soon', false]
		]);
		expect(page.lead).toBe('Hard sets within range in 1 of 4 group-weeks');
	});

	it('all, none, and one goal', () => {
		const on = goal('a', 'good', 'Reached');
		const off = goal('b', 'not_enough_data', 'No estimate');
		expect(goalsPage(withGoals([on, { ...on, id: 'goals:c:strength' }])).statement).toBe(
			'All your goals are on course'
		);
		expect(goalsPage(withGoals([off, { ...off, id: 'goals:c:strength' }])).statement).toBe(
			'None of your goals is on course yet'
		);
		expect(goalsPage(withGoals([on])).statement).toBe('Your goal is on course');
		expect(goalsPage(withGoals([off])).statement).toBe('Your goal is not on course yet');
		expect(goalsPage(withGoals([off])).lead).toBeNull();
	});

	it('counts a goal once however many areas it spans, over what the cycle builder makes of it', () => {
		const goal = (id: string, more: Partial<CycleGoal>): CycleGoal => ({
			id,
			title: `Goal ${id}`,
			disciplines: ['strength'],
			eventType: null,
			eventDate: null,
			targetPerformance: null,
			measure: null,
			...more
		});
		const { snapshot } = evaluateCycle({
			block: {
				lineage: 'block-1',
				name: 'Base',
				phase: 'accumulation',
				weeks: [{ startsOn: '2026-10-05', kind: 'accumulation', targets: PLAN_TARGETS }]
			},
			today: '2026-10-13',
			timeZone: 'America/Los_Angeles',
			unit: 'kg',
			distanceUnit: 'km',
			sessions: [],
			completedLineages: new Set(),
			workouts: [],
			sets: [],
			runs: [],
			recovery: [],
			prescriptions: [],
			exercises: new Map(),
			goals: [
				goal('hybrid', { disciplines: ['strength', 'running'] }),
				goal('squat', { targetPerformance: 'Back squat 140 kg' })
			],
			previous: null,
			next: null,
			digest: { facts: [], workouts: [] }
		});
		const areas = snapshot.brief.findings.filter((f) => f.id.startsWith('goals:hybrid:'));
		expect(areas.length, 'the builder makes a finding for each area of a goal').toBe(2);
		const page = goalsPage(snapshot);
		expect(page.rows.map((r) => r.label)).toEqual(['Goal hybrid', 'Goal squat']);
		expect(new Set(page.rows.map((r) => r.id)).size, 'a row for each goal').toBe(2);
		expect(page.statement).toBe('None of your goals is on course yet');
		expect(page.rows[0]!.value).toBe('0 sessions · too soon');
		const data = cycleReviewData(view({ snapshot }), [], { today: TODAY });
		expect(data.detail.find((line) => line.part === 'goals')?.value).toBe('0 of 2 on course');
	});

	it('the page the review holds is the builder’s', () => {
		const data = cycleReviewData(
			view({ snapshot: withGoals([goal('a', 'good', 'Reached')]) }),
			[],
			{
				today: TODAY
			}
		);
		expect(data.goals).toEqual(goalsPage(withGoals([goal('a', 'good', 'Reached')])));
		expect(data.parts.find((p) => p.id === 'goals')).toMatchObject({
			statement: 'Your goal is on course',
			lead: null
		});
	});
});

describe('Exercises to keep or swap', () => {
	const open = view({ previews: [PREVIEW], decision: { state: 'undecided', proposalId: 'p' } });

	it('swaps first, naming what takes the place; the rest stay; each reason is a sentence', () => {
		const page = exercisesPage(SNAPSHOT, PREVIEW.decisions, 'Build')!;
		expect(page.rows.map((r) => [r.id, r.name, r.value, r.swap])).toEqual([
			[expect.any(String), 'Curl', 'Swap for cable curl', true],
			[SQUAT, 'Back squat', 'Stays', false]
		]);
		expect(page.statement).toBe('One lift stays for Build. One should change');
		expect(page.lead).toBe('Curl: stalled over 6 sessions, a fresh stimulus');
	});

	it('while the next block is to decide, the lead says a tap keeps a swap anyway', () => {
		const page = exercisesPage(SNAPSHOT, PREVIEW.decisions, 'Build')!;
		const taps = exercisesPage(SNAPSHOT, PREVIEW.decisions, 'Build', true)!;
		expect(taps.rows).toEqual(page.rows);
		expect(taps.lead).toBe(`${page.lead}. ${KEEP_TAP}`);
		// Several swaps: one tap each.
		const CABLE = '33333333-3333-4333-8333-333333333333';
		const two = {
			...SNAPSHOT,
			effectiveness: [
				...SNAPSHOT.effectiveness,
				{ exercise: CABLE, main: false, verdict: 'held', exposures: 6, stalled: true }
			],
			brief: {
				...SNAPSHOT.brief,
				findings: [
					...SNAPSHOT.brief.findings,
					finding(`effectiveness:${CABLE}`, 'Cable curl', 'Held: 0 kg change over 6 sessions')
				]
			}
		} as unknown as CycleReviewSnapshot;
		expect(exercisesPage(two, [], 'Build', true)!.lead).toMatch(new RegExp(`${KEEP_TAPS}$`));
		// Nothing swapped: nothing to tap.
		const keepAll = {
			...SNAPSHOT,
			effectiveness: SNAPSHOT.effectiveness.map((e) => ({
				...e,
				stalled: false,
				verdict: 'progressed'
			}))
		} as unknown as CycleReviewSnapshot;
		expect(exercisesPage(keepAll, [], 'Build', true)!.lead).toBeNull();
	});

	it('with no preview to say what replaces it, a swap says Swap it; with no name, the next block', () => {
		const page = exercisesPage(SNAPSHOT, [], null)!;
		expect(page.rows[0]!.value).toBe('Swap it');
		expect(page.statement).toBe('One lift stays for your next block. One should change');
	});

	it('nothing to swap: every lift stays', () => {
		const keepAll = {
			...SNAPSHOT,
			effectiveness: SNAPSHOT.effectiveness.map((e) => ({
				...e,
				stalled: false,
				verdict: 'progressed'
			}))
		} as unknown as CycleReviewSnapshot;
		const page = exercisesPage(keepAll, [], 'Build')!;
		expect(page.rows.every((r) => !r.swap && r.value === 'Stays')).toBe(true);
		expect(page.statement).toBe('Both lifts stay for Build');
		expect(page.lead).toBeNull();
	});

	it('the review holds the page, and the preview’s swap names its replacement', () => {
		const next = nextCycleView(open, { today: TODAY, programStartsOn: null });
		const data = cycleReviewData(open, [], { next, today: TODAY });
		expect(data.exercises).toEqual(exercisesPage(SNAPSHOT, PREVIEW.decisions, 'Build', true));
		expect(data.parts.find((p) => p.id === 'effectiveness')).toMatchObject({
			statement: data.exercises!.statement,
			lead: data.exercises!.lead
		});
	});

	it('with no exercise judged there is no page', () => {
		const none = {
			...SNAPSHOT,
			brief: {
				...SNAPSHOT.brief,
				findings: FINDINGS.filter((f) => !f.id.startsWith('effectiveness:'))
			}
		};
		expect(exercisesPage(none, [], null)).toBeNull();
	});
});

describe('What changes next block', () => {
	const open = view({ previews: [PREVIEW], decision: { state: 'undecided', proposalId: 'p' } });
	const shown = (shownView: typeof open) =>
		cycleReviewData(shownView, [], {
			next: nextCycleView(shownView, { today: TODAY, programStartsOn: null }),
			today: TODAY
		});

	it('is a page of the block while its next block is to decide: its name, how long and when it starts', () => {
		const data = shown(open);
		expect(data.parts.map((p) => p.id)).toContain('next');
		expect(data.parts.find((p) => p.id === 'next')).toEqual({
			id: 'next',
			title: 'What changes in Build',
			statement: 'Build',
			lead: data.next!.plan!.subline
		});
		// The first planned day is today: the block starts today, four weeks long.
		expect(data.next!.plan!.subline).toBe('Four weeks, starting today');
	});

	it('is not a line of the block’s detail, which its own row opens', () => {
		expect(shown(open).detail.map((line) => line.part)).not.toContain('next');
	});

	it('is no page once decided, or with no next block', () => {
		const applied = view({
			decision: { state: 'applied', proposalId: 'p', versionId: 'v', versionNumber: 2 }
		});
		for (const data of [shown(applied), shown(view())])
			expect(data.parts.map((p) => p.id)).not.toContain('next');
	});

	it('with no name, says the next block', () => {
		const unnamed = {
			...PREVIEW,
			block: { ...PREVIEW.block, name: '' }
		} as typeof PREVIEW;
		const data = shown(
			view({ previews: [unnamed], decision: { state: 'undecided', proposalId: 'p' } })
		);
		expect(data.parts.find((p) => p.id === 'next')).toMatchObject({
			title: 'What changes in your next block',
			statement: 'Your next block'
		});
	});
});

describe('what a block review says of its next block', () => {
	const decided = (decision: Parameters<typeof view>[0]) => {
		const shown = view(decision);
		const next = nextCycleView(shown, { today: TODAY, programStartsOn: null });
		const version = shown.decision.state === 'applied' ? shown.decision.versionNumber : null;
		return nextBlockFact(next, version);
	};

	it('planned: its version, and the row to it in the plan', () => {
		expect(
			decided({ decision: { state: 'applied', proposalId: 'p', versionId: 'v', versionNumber: 4 } })
		).toEqual({
			state: 'applied',
			value: 'Planned, version 4',
			rows: [
				{
					title: 'See it in your plan',
					href: '/train/history/4',
					preload: undefined,
					testId: 'next-cycle-link'
				}
			]
		});
	});

	it('planned with no version links the whole plan instead', () => {
		const fact = decided({
			decision: { state: 'applied', proposalId: 'p', versionId: 'v', versionNumber: null }
		});
		expect(fact).toMatchObject({ value: 'Planned', rows: [{ href: '/train/plan' }] });
	});

	it('turned down in the inbox: not planned, with the stored note or the default words', () => {
		const fact = decided({ decision: { state: 'rejected', proposalId: 'p' } });
		expect(fact).toMatchObject({
			state: 'decided_elsewhere',
			value: 'Not planned',
			rows: [
				{
					line: 'You turned it down from your coach inbox, so your plan stays as it is.',
					testId: 'next-cycle-words'
				}
			]
		});
	});

	it('replaced by a newer plan: out of date, and why', () => {
		expect(
			decided({ decision: { state: 'superseded', proposalId: 'p', reason: 'plan changed' } })
		).toMatchObject({
			state: 'superseded',
			value: 'Out of date',
			rows: [
				{
					line: 'A newer plan replaced this next block, so nothing from it was applied.',
					testId: 'next-cycle-words'
				}
			]
		});
	});

	it('nothing to say for a review with no next block', () => {
		expect(nextBlockFact(null, null)).toBeNull();
	});
});
