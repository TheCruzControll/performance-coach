/**
 * The review prompt Today and Progress lead with (review-prompt.server.ts), on faked services:
 * a block to review comes first, then its new review (kept once the next block starts), then a week
 * to review, then this week's or last week's review; only with a program and only for a week a
 * planned block covers; one read at a time. And ensureDueReviews (reviews write themselves): the
 * block then the week the prompt's rules offer, each created on its own, a failure recorded and
 * returned and never thrown, a race with a logged session no failure.
 */
import { describe, expect, it, vi } from 'vitest';
import type { CurrentProgram } from '#lib/server/services/programs/index.ts';
import {
	CycleReviewNotReviewableError,
	WeeklyReviewNotReviewableError,
	type StoredCycleReview,
	type StoredWeeklyReview,
	type UnreviewedBlock
} from '#lib/server/services/reviews/index.ts';
import {
	ensureDueReviews,
	loadReviewPrompt,
	SEE_REVIEW_DAYS,
	type EnsureDeps,
	type ReviewPromptDeps
} from './review-prompt.server';

/** A Thursday. */
const TODAY = '2026-11-12';
const THIS_WEEK = '2026-11-09';
const LAST_WEEK = '2026-11-02';
const PROGRAM_ID = '11111111-1111-4111-8111-111111111111';
const BASE = '22222222-2222-4222-8222-222222222222';
const BUILD = '33333333-3333-4333-8333-333333333333';
const db = {} as NonNullable<ReviewPromptDeps['db']>;

/** What a stored block review's snapshot says of the block (readyWords reads these). */
const SNAPSHOT = {
	block: { name: 'Base', weeks: 4 },
	adherence: { planned: 24, completed: 23 },
	next: { name: 'Build' }
};

interface World {
	program?: Partial<CurrentProgram> | null;
	block?: UnreviewedBlock | null;
	cycleReviews?: Record<string, string>;
	/** A block's review written before the stored snapshot's current version (legacy: summary only). */
	legacy?: string[];
	week?: string | null;
	weekReviews?: Record<string, string>;
}

/** The services, faked over `world`, logging each read in the order it starts and ends. */
function deps(world: World) {
	const log: string[] = [];
	let busy = false;
	const read =
		<A extends unknown[], R>(name: string, answer: (...args: A) => R) =>
		async (...args: A): Promise<R> => {
			expect(busy, `${name} started while another read was running`).toBe(false);
			busy = true;
			log.push(name);
			await new Promise((resolve) => setTimeout(resolve, 1));
			busy = false;
			return answer(...args);
		};
	const program =
		world.program === null
			? null
			: ({
					id: PROGRAM_ID,
					firstPlannedDay: '2026-10-12',
					lastPlannedDay: '2026-12-06',
					blocks: [
						{ lineage: BASE, startsOn: '2026-10-12', endsOn: '2026-11-08', plannedWeeks: 4 },
						{ lineage: BUILD, startsOn: '2026-11-09', endsOn: '2026-12-06', plannedWeeks: 4 }
					],
					...world.program
				} as CurrentProgram);
	const given: ReviewPromptDeps = {
		db,
		program: read('program', () => program),
		block: read('block', () => world.block ?? null),
		cycleReview: read('cycleReview', (_owner: string, _program: string, lineage: string) => {
			const summary = world.cycleReviews?.[lineage];
			const read = world.legacy?.includes(lineage)
				? { legacy: true, summary }
				: { legacy: false, summary, snapshot: SNAPSHOT };
			return summary ? ({ id: `c-id-${lineage}`, summary, read } as StoredCycleReview) : null;
		}),
		week: read('week', () =>
			world.week ? { weekStartsOn: world.week, reason: 'ended' as const } : null
		),
		weekReview: read('weekReview', (_owner: string, monday: string) => {
			const summary = world.weekReviews?.[monday];
			return summary ? ({ summary } as StoredWeeklyReview) : null;
		})
	};
	return { given, log };
}

const prompt = (world: World, today = TODAY) => {
	const { given, log } = deps(world);
	return loadReviewPrompt('owner-1', today, given).then((view) => ({ view, log }));
};

describe('the review prompt', () => {
	it('offers nothing without a program, reading nothing else', async () => {
		const { view, log } = await prompt({ program: null, week: LAST_WEEK });
		expect(view).toBeNull();
		expect(log).toEqual(['program']);
	});

	it('leads with a block to review: its create form posts the block', async () => {
		const block = {
			...{ programId: PROGRAM_ID, blockLineage: BUILD, name: 'Build' },
			...{ startsOn: '2026-10-12', endsOn: '2026-11-08', reviewable: true }
		};
		const { view, log } = await prompt({ block, week: LAST_WEEK });
		expect(view).toEqual({
			kind: 'cycle',
			state: 'due',
			title: 'Block complete — review it and plan the next',
			summary: 'Build · Mon 12 Oct – Sun 8 Nov: what it built, and how your next block starts.',
			href: null,
			create: {
				action: '/progress/reviews?/createCycle',
				fields: { programId: PROGRAM_ID, blockLineage: BUILD }
			},
			notReady: 'Your cycle review is ready once the block ends, or once its last week is done'
		});
		// The block's review covers its last week: no weekly read.
		expect(log).toEqual(['program', 'block']);
	});

	it('offers a week to review, inside the program, with the create form for its Monday', async () => {
		// Week 3 of Base: last week (week 2) ended unreviewed.
		const running = {
			...{ programId: PROGRAM_ID, blockLineage: BASE, name: 'Base' },
			...{ startsOn: '2026-10-12', endsOn: '2026-11-08', reviewable: false }
		};
		const { view, log } = await prompt({ block: running, week: '2026-10-19' }, '2026-10-29');
		expect(view).toEqual({
			kind: 'weekly',
			state: 'due',
			title: 'Your week in review is ready',
			summary: 'Mon 19 Oct – Sun 25 Oct: how it went, and what changes next week.',
			href: null,
			create: { action: '/progress/reviews?/create', fields: { weekStartsOn: '2026-10-19' } },
			notReady: 'Your review is ready after Sunday, or once every session is done or skipped'
		});
		expect(log).toEqual(['program', 'block', 'cycleReview', 'week']);
	});

	it('keeps the ended block’s review once the next block starts, not its last week', async () => {
		// Base's review planned Build from this Monday; Base's last week has no weekly review.
		const { view, log } = await prompt({
			cycleReviews: { [BASE]: 'Base built your squat.' },
			week: LAST_WEEK
		});
		expect(view).toMatchObject({
			kind: 'cycle',
			state: 'reviewed',
			href: `/progress/reviews/c-c-id-${BASE}`
		});
		// Build first (newest), then Base.
		expect(log).toEqual(['program', 'block', 'cycleReview', 'cycleReview']);
	});

	it('offers nothing for a bridge week between blocks', async () => {
		// Base ended 25 Oct; the late start left two unplanned bridge weeks; Build starts this Monday.
		const program = {
			blocks: [
				{ lineage: BASE, startsOn: '2026-09-28', endsOn: '2026-10-25', plannedWeeks: 4 },
				{
					...{ lineage: 'bridge', phase: 'transition', plannedWeeks: 2 },
					...{ startsOn: '2026-10-26', endsOn: '2026-11-08' }
				},
				{ lineage: BUILD, startsOn: THIS_WEEK, endsOn: '2026-12-06', plannedWeeks: 4 }
			],
			firstPlannedDay: '2026-09-28'
		} as Partial<CurrentProgram>;
		const { view, log } = await prompt({ program, week: LAST_WEEK });
		expect(view).toBeNull();
		// Only this week's review is looked for: last week, the bridge's, is not covered.
		expect(log).toEqual(['program', 'block', 'cycleReview', 'week', 'weekReview']);
	});

	it('reads "See your review" once the block’s review exists, until SEE_REVIEW_DAYS after it ends', async () => {
		const world: World = {
			program: {
				lastPlannedDay: '2026-11-08',
				blocks: [{ lineage: BASE, startsOn: '2026-10-12', endsOn: '2026-11-08', plannedWeeks: 4 }]
			} as Partial<CurrentProgram>,
			cycleReviews: { [BASE]: 'Base built your squat.' },
			week: THIS_WEEK
		};
		const { view } = await prompt(world);
		expect(view).toMatchObject({
			kind: 'cycle',
			state: 'reviewed',
			title: 'Your block in review',
			summary: 'Base built your squat.',
			href: `/progress/reviews/c-c-id-${BASE}`,
			create: null
		});

		// The day after the window: the week's own prompt instead (here: none, it is past the plan).
		const after = await prompt(world, '2026-11-16');
		expect(SEE_REVIEW_DAYS).toBe(7);
		expect(after.view).toBeNull();
		expect(after.log).not.toContain('cycleReview');
	});

	it('offers nothing for the week before week 1, nor for a week after everything planned', async () => {
		const first = { lineage: BUILD, startsOn: THIS_WEEK, endsOn: '2026-12-06', plannedWeeks: 4 };
		const early = await prompt(
			{
				program: { firstPlannedDay: THIS_WEEK, blocks: [first] } as Partial<CurrentProgram>,
				week: LAST_WEEK
			},
			TODAY
		);
		expect(early.view).toBeNull();
		// Last week is not covered either, so only this week's review is looked for.
		expect(early.log).toEqual(['program', 'block', 'cycleReview', 'week', 'weekReview']);

		const late = await prompt({ program: { lastPlannedDay: '2026-11-01' }, week: LAST_WEEK });
		expect(late.view).toBeNull();
	});

	it('reads "See your review" for this week’s early review first, else last week’s', async () => {
		const both = await prompt({
			weekReviews: { [THIS_WEEK]: 'Every session done.', [LAST_WEEK]: 'A hard week.' }
		});
		expect(both.view).toEqual({
			kind: 'weekly',
			state: 'reviewed',
			title: 'Your week in review',
			summary: 'Every session done.',
			href: `/progress/reviews/w-${THIS_WEEK}`,
			create: null,
			notReady: 'Your review is ready after Sunday, or once every session is done or skipped'
		});

		const last = await prompt({ weekReviews: { [LAST_WEEK]: 'A hard week.' } });
		expect(last.view).toMatchObject({ href: `/progress/reviews/w-${LAST_WEEK}` });
		expect(last.log).toEqual([
			'program',
			'block',
			'cycleReview',
			'cycleReview',
			'week',
			'weekReview',
			'weekReview'
		]);
	});

	it('offers nothing mid-week while this week runs and last week is reviewed', async () => {
		const { view } = await prompt({ week: null });
		expect(view).toBeNull();
	});
});

describe('ensureDueReviews: reviews write themselves', () => {
	const ORIGIN = {
		requestId: 'req-1',
		method: 'GET',
		path: '/progress/reviews',
		routeId: '/(app)/progress/reviews/[[key]]',
		appVersion: 'test'
	};
	const block = (reviewable: boolean): UnreviewedBlock => ({
		...{ programId: PROGRAM_ID, blockLineage: BASE, name: 'Base' },
		...{ startsOn: '2026-10-12', endsOn: '2026-11-08', reviewable }
	});

	/** The prompt's reads over `world`, and creates that log what they were asked to write. */
	function setup(world: World, creates: Partial<EnsureDeps> = {}) {
		const { given, log } = deps(world);
		const createWeekly = vi.fn(async () => ({}) as never);
		const createCycle = vi.fn(async () => ({}) as never);
		const record = vi.fn(async () => null);
		const given2: EnsureDeps = {
			...{ db, origin: ORIGIN, record, createWeekly, createCycle },
			...{ program: given.program, block: given.block, week: given.week },
			...creates
		};
		return { given: given2, log, createWeekly, createCycle, record };
	}

	it('writes the block that is reviewable, then the week that is due and covered', async () => {
		const { given, log, createWeekly, createCycle, record } = setup({
			block: block(true),
			week: LAST_WEEK
		});
		await expect(ensureDueReviews('owner-1', TODAY, given)).resolves.toEqual({ failed: [] });
		expect(createCycle).toHaveBeenCalledWith(
			'owner-1',
			{ programId: PROGRAM_ID, blockLineage: BASE, today: TODAY },
			{ db }
		);
		expect(createWeekly).toHaveBeenCalledWith(
			'owner-1',
			{ weekStartsOn: LAST_WEEK, today: TODAY },
			{ db, context: { origin: ORIGIN, errorsDb: undefined } }
		);
		expect(record).not.toHaveBeenCalled();
		// Read one at a time, the block's before the week's.
		expect(log).toEqual(['program', 'block', 'week']);
	});

	it('writes nothing without a program, for a running block, or for a week the plan does not cover', async () => {
		const none = setup({ program: null, block: block(true), week: LAST_WEEK });
		await expect(ensureDueReviews('owner-1', TODAY, none.given)).resolves.toEqual({ failed: [] });
		expect(none.log).toEqual(['program']);
		expect(none.createCycle).not.toHaveBeenCalled();
		expect(none.createWeekly).not.toHaveBeenCalled();

		const running = setup({ block: block(false), week: null });
		await ensureDueReviews('owner-1', TODAY, running.given);
		expect(running.createCycle).not.toHaveBeenCalled();
		expect(running.createWeekly).not.toHaveBeenCalled();

		// The week before week 1, and one after everything planned: never written.
		const first = { lineage: BUILD, startsOn: THIS_WEEK, endsOn: '2026-12-06', plannedWeeks: 4 };
		const early = setup({
			program: { firstPlannedDay: THIS_WEEK, blocks: [first] } as Partial<CurrentProgram>,
			week: LAST_WEEK
		});
		await ensureDueReviews('owner-1', TODAY, early.given);
		expect(early.createWeekly).not.toHaveBeenCalled();
		const late = setup({ program: { lastPlannedDay: '2026-11-01' }, week: LAST_WEEK });
		await ensureDueReviews('owner-1', TODAY, late.given);
		expect(late.createWeekly).not.toHaveBeenCalled();

		// A bridge week between blocks is not covered.
		const bridge = setup({
			program: {
				blocks: [
					{ lineage: BASE, startsOn: '2026-09-28', endsOn: '2026-10-25', plannedWeeks: 4 },
					{
						...{ lineage: 'bridge', phase: 'transition', plannedWeeks: 2 },
						...{ startsOn: '2026-10-26', endsOn: '2026-11-08' }
					},
					{ lineage: BUILD, startsOn: THIS_WEEK, endsOn: '2026-12-06', plannedWeeks: 4 }
				],
				firstPlannedDay: '2026-09-28'
			} as Partial<CurrentProgram>,
			week: LAST_WEEK
		});
		await ensureDueReviews('owner-1', TODAY, bridge.given);
		expect(bridge.createWeekly).not.toHaveBeenCalled();
	});

	it('records a failed create and returns it, and still tries the other; it never throws', async () => {
		const boom = new Error('db down');
		const { given, createWeekly, record } = setup(
			{ block: block(true), week: LAST_WEEK },
			{ createCycle: vi.fn(async () => Promise.reject(boom)), errorsDb: db }
		);
		await expect(ensureDueReviews('owner-1', TODAY, given)).resolves.toEqual({
			failed: [{ kind: 'cycle', key: `b-${BASE}` }]
		});
		expect(createWeekly).toHaveBeenCalledOnce();
		expect(record).toHaveBeenCalledWith(
			{
				...{ error: boom, kind: 'load', status: 500, ...ORIGIN },
				context: { load: 'reviews-write', key: `b-${BASE}` }
			},
			{ db }
		);

		const week = setup(
			{ week: LAST_WEEK },
			{ createWeekly: vi.fn(async () => Promise.reject(boom)) }
		);
		await expect(ensureDueReviews('owner-1', TODAY, week.given)).resolves.toEqual({
			failed: [{ kind: 'weekly', key: `w-${LAST_WEEK}` }]
		});
		expect(week.record).toHaveBeenCalledWith(
			expect.objectContaining({ context: { load: 'reviews-write', key: `w-${LAST_WEEK}` } }),
			{ db: undefined }
		);
	});

	it('a review that stopped being reviewable in the meantime is no failure: nothing recorded', async () => {
		const { given, record } = setup(
			{ block: block(true), week: LAST_WEEK },
			{
				createCycle: vi.fn(async () => Promise.reject(new CycleReviewNotReviewableError(TODAY))),
				createWeekly: vi.fn(async () => Promise.reject(new WeeklyReviewNotReviewableError(TODAY)))
			}
		);
		await expect(ensureDueReviews('owner-1', TODAY, given)).resolves.toEqual({ failed: [] });
		expect(record).not.toHaveBeenCalled();
	});

	it('the prompt writes first only when asked to (write), reading the same program', async () => {
		const ensure = vi.fn(async () => ({ failed: [] }));
		const { given } = deps({ week: LAST_WEEK });
		await loadReviewPrompt('owner-1', TODAY, given);
		await loadReviewPrompt('owner-1', TODAY, { ...given, ensure });
		expect(ensure).not.toHaveBeenCalled();
		await loadReviewPrompt('owner-1', TODAY, { ...given, write: true, ensure });
		expect(ensure).toHaveBeenCalledWith(
			'owner-1',
			TODAY,
			expect.objectContaining({ db, program: given.program, block: given.block, week: given.week })
		);
	});

	it('passes the request a failed write is recorded under to ensureDueReviews', async () => {
		const ensure = vi.fn(async () => ({ failed: [] }));
		const { given } = deps({ week: LAST_WEEK });
		const origin = { requestId: 'req-1', method: 'GET', path: '/progress' };
		await loadReviewPrompt('owner-1', TODAY, {
			...given,
			write: true,
			ensure,
			origin,
			errorsDb: db
		});
		expect(ensure).toHaveBeenCalledWith(
			'owner-1',
			TODAY,
			expect.objectContaining({ origin, errorsDb: db })
		);
	});
});

describe('a finished block’s review, ready to be the whole screen (v2/17h)', () => {
	const ended = {
		lastPlannedDay: '2026-11-08',
		blocks: [{ lineage: BASE, startsOn: '2026-10-12', endsOn: '2026-11-08', plannedWeeks: 4 }]
	} as Partial<CurrentProgram>;

	it('carries the review’s id, its block’s lineage and the words readyWords composes', async () => {
		const { view } = await prompt({
			program: ended,
			cycleReviews: { [BASE]: 'Base built your squat.' }
		});
		expect(view?.ready).toEqual({
			id: `c-id-${BASE}`,
			lineage: BASE,
			statement: 'Base is finished. Your review is ready',
			lead: 'Four weeks, 23 of 24 sessions. Here’s what it built, and what I’d change for Build'
		});
	});

	it('reads a legacy review (no snapshot) without counts', async () => {
		const { view } = await prompt({
			program: ended,
			cycleReviews: { [BASE]: 'Base built your squat.' },
			legacy: [BASE]
		});
		expect(view?.ready).toMatchObject({
			lineage: BASE,
			statement: 'Your block is finished. Your review is ready',
			lead: 'Here’s what it built, and what I’d change next'
		});
	});

	it('is the newest block’s review, and never a week’s or a block still to review’s', async () => {
		const week = await prompt({ weekReviews: { [THIS_WEEK]: 'Every session done.' } });
		expect(week.view).toMatchObject({ kind: 'weekly', state: 'reviewed' });
		expect(week.view?.ready).toBeUndefined();

		const block = {
			...{ programId: PROGRAM_ID, blockLineage: BUILD, name: 'Build' },
			...{ startsOn: '2026-10-12', endsOn: '2026-11-08', reviewable: true }
		};
		const due = await prompt({ block });
		expect(due.view).toMatchObject({ kind: 'cycle', state: 'due' });
		expect(due.view?.ready).toBeUndefined();

		// Build's review (the newest block) before Base's, once the next block has started.
		const both = await prompt({ cycleReviews: { [BASE]: 'Base.', [BUILD]: 'Build.' } });
		expect(both.view?.ready).toMatchObject({ id: `c-id-${BUILD}`, lineage: BUILD });
	});
});
