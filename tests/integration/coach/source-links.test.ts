/**
 * The class of defect where a workout is named by its row id, not its client id, on real Postgres.
 * A workout has two ids that are both uuid strings: `workouts.id` (the row, for joins) and
 * `workouts.client_id` (the device's, which every route and lookup takes). A source ref or a link
 * built on the wrong one gives the owner a "Nothing here" page, and the coach's own follow-up
 * lookups NOT_FOUND. Nothing in the types tells them apart, so this test does:
 * - one owner with strength sessions (a session-volume PR among them), runs, other sessions, a
 *   pain report and a weekly review, every workout's two ids different
 * - the output of every producer: each coach read tool, the coaching memory, the analytics
 *   services, the weekly review and the exercise detail's recent sessions
 * - every ref of a workout, set, run or pain report in them, and every History link, is walked:
 *   wherever sourceAction gives /progress/workouts/<id>, History opens that workout, and a
 *   `workout` ref's id is a seeded client id, never a row id
 */
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import * as z from 'zod/mini';
import { addDays } from '../../../src/lib/domain/calendar';
import { sourceAction, type SourceRef } from '../../../src/lib/domain/coach/sources';
import { toolContext } from '../../../src/lib/server/agent/tools/context';
import { executeToolCalls } from '../../../src/lib/server/agent/tools/execute';
import { COACH_TOOLS } from '../../../src/lib/server/agent/tools/registry';
import { painReports, type Executor } from '../../../src/lib/server/db';
import {
	getPerformanceTrends,
	getTrainingLoad,
	getWeeklyTrainingSummary
} from '../../../src/lib/server/services/analytics/index';
import { getCoachingMemory } from '../../../src/lib/server/services/coach/memory';
import { toolRuntime } from '../../../src/lib/server/services/coach/shared';
import {
	createProgramFromPlan,
	getProgramVersion
} from '../../../src/lib/server/services/programs/index';
import { createWeeklyReview } from '../../../src/lib/server/services/reviews/index';
import { getWorkoutDetail } from '../../../src/lib/server/services/workouts/history';
import { programFixture } from '../../../src/lib/server/test-support/program-fixtures';
import { loadExerciseDetail } from '../../../src/routes/(app)/progress/exercises/[id]/load';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';
import {
	exerciseIds,
	logOtherIds,
	logRunIds,
	logStrength,
	utc,
	type WorkoutIds
} from '../training/fixtures/history';
import { TURN_NOW } from './harness';

const MONDAY = '2026-11-09';
const TODAY = addDays(MONDAY, 2);
/** The day after the week: a week is reviewable once it has ended. */
const REVIEW_DAY = addDays(MONDAY, 7);
/** 28 days to TODAY, both included: the training load's full chronic window. */
const FIRST = '2026-10-15';

/** The types of ref that can open a workout, directly or through `workoutId`. */
const WORKOUT_REF_TYPES = new Set(['workout', 'set', 'run', 'pain_report']);
const HISTORY_LINK = /^\/progress\/workouts\/([^/?#]+)$/;

/**
 * A pain report's source (the coaching memory's, and get_training_preferences' which reads the
 * same rows) carries the workout's row id until v2/20c (PR 827: `painReportsSince` joins
 * `workouts` and selects `workoutClientId`) is merged; that change is not repeated here. Remove
 * this once it is: a pain report must then pass like every other ref.
 */
const FIXED_BY_PR_827 = (ref: SourceRef) => ref.type === 'pain_report';

/**
 * The hybrid plan from MONDAY, and a log that gives every producer something to name: three
 * strength sessions of one lift, each heavier in volume than the last (a session-volume PR, which
 * no set holds), 28 daily classes (21 at RPE 5, then 7 at RPE 10), a weekly run that grows, and a
 * pain report on this week's strength session.
 */
async function seed(db: Executor) {
	const owner = await makeOwner(db);
	const { back_squat } = await exerciseIds(db, ['back_squat']);
	const plan = programFixture('hybrid', { monday: MONDAY, today: TODAY });
	const { programId } = await createProgramFromPlan(owner, plan, { source: 'rules' }, { db });
	const v1 = await getProgramVersion(owner, programId, 1, { db });
	const sessions = v1.blocks[0]!.weeks[0]!.sessions;
	const working = { exercise: back_squat, weight: 100, reps: 5, rpe: 8 };
	const log: WorkoutIds[] = [];

	const strength = async (date: string, sets: number, planned = false) => {
		const ids = await logStrength(
			db,
			owner,
			{
				startedAt: utc(date, '07:00'),
				title: 'Full body',
				...(planned && {
					planned: { sessionId: sessions[0]!.id, lineageId: sessions[0]!.lineage, programId }
				}),
				durationSeconds: 3000,
				sessionRpe: 8
			},
			Array.from({ length: sets }, () => working)
		);
		log.push(ids);
		return ids;
	};
	await strength('2026-10-26', 3);
	await strength('2026-11-02', 4);
	const thisWeek = await strength(MONDAY, 5, true);

	for (let day = 0; day < 28; day += 1) {
		log.push(
			await logOtherIds(db, owner, {
				startedAt: utc(addDays(FIRST, day), '06:00'),
				title: `Class ${day + 1}`,
				durationSeconds: 2400,
				sessionRpe: day < 21 ? 5 : 10
			})
		);
	}
	for (const [n, metres] of [4000, 5000, 6000, 8000].entries()) {
		log.push(
			await logRunIds(db, owner, {
				startedAt: utc(addDays('2026-10-16', 7 * n), '17:00'),
				title: `Run ${n + 1}`,
				durationSeconds: 1800,
				sessionRpe: 6,
				metres
			})
		);
	}
	await db.insert(painReports).values({
		id: crypto.randomUUID(),
		ownerId: owner,
		workoutId: thisWeek.workoutId,
		exerciseId: back_squat,
		exercisePosition: 1,
		bodyArea: 'lower_back',
		severity: 'moderate',
		action: 'stopped',
		note: 'Twinge on the way down',
		reportedAt: utc(MONDAY, '07:25')
	});
	const strengthSession = sessions[0]!;
	if (strengthSession.kind !== 'strength') throw new Error('the first session is strength');
	return {
		owner,
		log,
		back_squat,
		sessionLineage: strengthSession.lineage,
		exerciseLineage: strengthSession.exercises[0]!.lineage
	};
}

type Seeded = Awaited<ReturnType<typeof seed>>;

/** One call of a coach tool, as a turn runs it. */
async function call(db: Executor, ownerId: string, name: string, input: object) {
	const ctx = toolContext({
		session: { ownerId },
		message: { threadId: crypto.randomUUID(), runId: crypto.randomUUID(), text: '', entry: null },
		day: { today: TODAY, timeZone: 'UTC' },
		runtime: toolRuntime({ db, now: () => new Date(TURN_NOW) }),
		signal: new AbortController().signal,
		deadlineAt: Date.now() + 60_000,
		matchExercise: () => null
	});
	const { outcomes } = await executeToolCalls([{ id: 'toolu_01Links', name, input }], ctx, {
		tools: COACH_TOOLS as never
	});
	return outcomes[0]!;
}

/** The inputs a read tool needs; every other read tool takes none. */
const TOOL_INPUT: Record<string, (s: Seeded) => object> = {
	get_exercise_history: ({ back_squat }) => ({ exercise: back_squat }),
	get_exercise_alternatives: ({ sessionLineage, exerciseLineage }) => ({
		sessionLineage,
		plannedExerciseLineage: exerciseLineage
	})
};

/** Every object with a `type` of a workout-bearing kind, and every History link, in `value`. */
function walk(value: unknown, found = { refs: [] as SourceRef[], links: [] as string[] }) {
	if (typeof value === 'string') {
		if (HISTORY_LINK.test(value)) found.links.push(value);
	} else if (Array.isArray(value)) {
		for (const each of value) walk(each, found);
	} else if (value && typeof value === 'object') {
		const { type, id } = value as { type?: unknown; id?: unknown };
		if (typeof type === 'string' && WORKOUT_REF_TYPES.has(type) && typeof id === 'string')
			found.refs.push(value as SourceRef);
		for (const each of Object.values(value)) walk(each, found);
	}
	return found;
}

describe('the workouts a source or a link names', () => {
	it('open in History, named by their client id, in everything a producer hands out', async () => {
		await withRollback(async (db) => {
			const seeded = await seed(db);
			const { owner, log, back_squat } = seeded;

			// The test cannot pass by accident: no workout's two ids are alike.
			expect(log.length).toBeGreaterThan(30);
			for (const { workoutId, clientId } of log) expect(clientId).not.toBe(workoutId);
			const clientIds = new Set(log.map((w) => w.clientId));
			const rowIds = new Set(log.map((w) => w.workoutId));
			expect(clientIds.size).toBe(log.length);
			expect([...clientIds].filter((id) => rowIds.has(id))).toEqual([]);

			const now = new Date(TURN_NOW);
			const outputs = new Map<string, unknown>();
			for (const tool of COACH_TOOLS.filter((t) => t.entry.effect === 'read')) {
				const input = TOOL_INPUT[tool.name]?.(seeded) ?? {};
				const outcome = await call(db, owner, tool.name, input);
				expect(outcome.error, `${tool.name} ${JSON.stringify(input)}`).toBeNull();
				const parsed = z.safeParse(tool.outputSchema, outcome.output);
				expect(parsed.success, `${tool.name}: ${parsed.error?.message ?? ''}`).toBe(true);
				outputs.set(`tool ${tool.name}`, outcome.output);
			}
			outputs.set(
				'getCoachingMemory',
				await getCoachingMemory(owner, { today: TODAY }, { db, now: () => now })
			);
			outputs.set(
				'getWeeklyTrainingSummary',
				await getWeeklyTrainingSummary(owner, { today: TODAY }, { db })
			);
			outputs.set('getTrainingLoad', await getTrainingLoad(owner, { today: TODAY }, { db }));
			outputs.set(
				'getPerformanceTrends',
				await getPerformanceTrends(owner, { today: TODAY }, { db })
			);
			const { review } = await createWeeklyReview(
				owner,
				{ weekStartsOn: MONDAY, today: REVIEW_DAY },
				{ db, now: () => new Date(`${REVIEW_DAY}T08:00:00Z`) }
			);
			outputs.set('weekly review', review);
			const detail = await loadExerciseDetail(
				owner,
				{
					exerciseId: back_squat,
					period: '12w',
					origin: { requestId: 'r', method: 'GET', path: '/', routeId: null, appVersion: 'test' }
				},
				now,
				{ db }
			);
			expect(detail.failed).toBe(false);
			// The screen links each recent session to /progress/workouts/<its id>.
			outputs.set(
				'exercise detail',
				detail.failed
					? null
					: detail.detail.recent.map(
							(s) =>
								`/progress/workouts/${encodeURIComponent((s as { clientId: string }).clientId)}`
						)
			);

			const seen = new Map<string, { refs: number; workouts: number; links: number }>();
			const wrong: string[] = [];
			for (const [producer, output] of outputs) {
				const { refs, links } = walk(output);
				seen.set(producer, {
					refs: refs.length,
					workouts: refs.filter((r) => r.type === 'workout').length,
					links: links.length
				});
				const hrefs = [
					...links,
					...refs.flatMap((ref) => {
						if (FIXED_BY_PR_827(ref)) return [];
						const action = sourceAction(ref);
						// A set or a run with no workoutId has no link: nothing to open.
						if (ref.type === 'workout' && action?.kind !== 'link')
							wrong.push(`${producer}: workout ${ref.id} has no link`);
						if (ref.type === 'workout' && !clientIds.has(ref.id))
							wrong.push(
								`${producer}: workout ref ${ref.id} is ${rowIds.has(ref.id) ? 'a row id' : 'unknown'}`
							);
						return action?.kind === 'link' ? [action.href] : [];
					})
				];
				for (const href of hrefs) {
					const id = HISTORY_LINK.exec(href)?.[1];
					if (id === undefined) continue;
					const opened = await getWorkoutDetail(owner, decodeURIComponent(id), { db });
					if (opened === null) wrong.push(`${producer}: ${href} opens nothing`);
				}
			}
			expect([...new Set(wrong)].sort()).toEqual([]);

			// Every producer gave the walk something to check, so none passes by naming nothing.
			const named = (producer: string) => seen.get(producer)!;
			for (const producer of [
				'tool get_weekly_training_summary',
				'tool get_training_load',
				'tool get_performance_trends',
				'tool get_recent_workouts',
				'tool get_personal_records',
				'getCoachingMemory',
				'weekly review'
			])
				expect(named(producer).workouts, producer).toBeGreaterThan(0);
			expect(named('getCoachingMemory').refs).toBeGreaterThan(named('getCoachingMemory').workouts);
			expect(named('exercise detail').links).toBeGreaterThan(0);
			// A session-volume PR names its workout: the personal records hold one.
			const prs = outputs.get('tool get_personal_records') as {
				items: { prs: { source: SourceRef }[] }[];
			};
			expect(
				prs.items.flatMap((item) => item.prs).filter((pr) => pr.source.type === 'workout')
			).not.toHaveLength(0);
			expect(
				await db.select().from(painReports).where(eq(painReports.ownerId, owner))
			).toHaveLength(1);
		});
	});
});
