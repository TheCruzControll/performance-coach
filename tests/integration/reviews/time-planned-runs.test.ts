/**
 * Runs planned by time on real Postgres (S3, docs/known-issues.md): a profile with no weekly
 * distance (M3's journey scenario) plans every run by time. Week 1 logged in full but its runs at
 * 60 % of their minutes, week 1's review proposes shorter runs in week 2, in whole minutes, on its
 * easy and long runs only; accepting it stores week 2's run durations as each change says, and
 * nothing else of week 2's runs.
 */
import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { addDays, type IsoDate } from '../../../src/lib/domain/calendar';
import type { ProgramOp } from '../../../src/lib/domain/coach/proposals';
import { SCENARIOS, SCENARIO_START } from '../../../src/lib/domain/programming/scenarios';
import type { Executor } from '../../../src/lib/server/db';
import { acceptProposal } from '../../../src/lib/server/services/coach/proposals';
import {
	getProgramVersion,
	type StoredSession
} from '../../../src/lib/server/services/programs/index';
import { createWeeklyReview, getWeeklyReviewView } from '../../../src/lib/server/services/reviews';
import {
	finishWorkout,
	logOtherSession,
	logRun,
	startWorkout
} from '../../../src/lib/server/services/training/log';
import { logAsPlanned, storeM7Program } from '../analytics/fixtures/m7-programs';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

/** The share of each run's planned minutes week 1 runs, at 6:00 a km. */
const SHARE = 0.6;

/** Each run and class of `sessions` logged at noon UTC on its day; a run at SHARE of its time. */
async function logRunsAndClasses(db: Executor, owner: string, sessions: StoredSession[]) {
	const deps = { db };
	for (const s of sessions) {
		if (s.kind === 'strength') continue;
		const at = new Date(`${s.date}T12:00:00Z`);
		const clientId = crypto.randomUUID();
		await startWorkout(
			owner,
			{
				...{ clientId, kind: s.kind, discipline: s.discipline, sessionType: s.type },
				...{ title: s.title, plannedSessionId: s.id, startedAt: at.toISOString() }
			},
			deps
		);
		let minutes = 60;
		if (s.kind === 'run') {
			const segments = s.segments.map((seg, i) => {
				const durationSeconds = Math.round(seg.durationSeconds! * SHARE);
				const distance = { value: Math.round(durationSeconds / 0.36), unit: 'm' };
				const id = crypto.randomUUID();
				return { clientMutationId: id, position: i + 1, kind: seg.kind, distance, durationSeconds };
			});
			const seconds = segments.reduce((sum, seg) => sum + seg.durationSeconds, 0);
			const metres = segments.reduce((sum, seg) => sum + seg.distance.value, 0);
			minutes = Math.round(seconds / 60);
			await logRun(
				owner,
				{
					workoutClientId: clientId,
					...{ distance: { value: metres, unit: 'm' }, durationSeconds: seconds },
					...{ avgHr: null, rpe: 5, notes: null },
					segments: segments.map((seg) => ({ ...seg, avgHr: null, rpe: null }))
				},
				deps
			);
		} else {
			const session = {
				kind: s.details.kind,
				durationMinutes: 60,
				rpe: 7,
				metrics: [],
				notes: null
			};
			await logOtherSession(owner, { workoutClientId: clientId, ...session }, deps);
		}
		const finishedAt = new Date(at.getTime() + minutes * 60_000).toISOString();
		const done = { status: 'completed', finishedAt, durationSeconds: minutes * 60, sessionRpe: 5 };
		await finishWorkout(owner, clientId, done, deps);
	}
}

/** The open proposal's ops and the review's evidence for each, by its place. */
async function proposed(db: Executor, id: string) {
	const { rows } = await db.execute<{
		payload: { ops: ProgramOp[] };
		evidence: { adjustments: { id: string; kind: string; before: object; after: object }[] };
	}>(sql`select payload, evidence from coach_proposals where id = ${id}::uuid`);
	const [row] = rows;
	return row!.payload.ops.map((op, i) => ({ op, ...row!.evidence.adjustments[i]! }));
}

/** Each run of the week from `monday` in `version`: its segments' planned seconds. */
const runsOf = (version: Awaited<ReturnType<typeof getProgramVersion>>, monday: IsoDate) =>
	new Map(
		version.blocks
			.flatMap((b) => b.weeks)
			.find((w) => w.startsOn === monday)!
			.sessions.flatMap((s) =>
				s.kind === 'run' ? [[s.lineage, s.segments.map((seg) => seg.durationSeconds)] as const] : []
			)
	);

describe('a week of runs planned by time, run at 60 % of their minutes', () => {
	it("makes its review shorten next week's runs in minutes, and accepting it stores them", async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const { programId, version } = await storeM7Program(
				db,
				owner,
				SCENARIOS.journey(),
				SCENARIO_START
			);
			const [week1, week2] = version.blocks[0]!.weeks;
			const runs1 = week1!.sessions.filter((s) => s.kind === 'run');
			expect(runs1.length, 'week 1 plans runs').toBeGreaterThan(0);
			for (const s of [...runs1, ...week2!.sessions.filter((s) => s.kind === 'run')])
				for (const seg of s.kind === 'run' ? s.segments : [])
					expect(seg, `${s.title} on ${s.date}: planned by time`).toMatchObject({
						distanceMetres: null,
						durationSeconds: expect.any(Number)
					});

			await logAsPlanned(db, owner, week1!.sessions);
			await logRunsAndClasses(db, owner, week1!.sessions);
			const today = week2!.startsOn;
			const now = () => new Date(`${today}T12:00:00Z`);
			const deps = {
				db,
				now,
				context: { statementTimeoutMs: 10_000 },
				reactiveDeload: false
			};
			await createWeeklyReview(owner, { weekStartsOn: week1!.startsOn, today }, deps);
			const view = await getWeeklyReviewView(owner, week1!.startsOn, deps);
			expect(view.snapshot?.adherence.pct, 'every session of week 1 done').toBe(100);
			expect(view.noProposal, 'not "Next week stays as planned"').toBeNull();
			expect(view.proposal).not.toBeNull();

			const before = runsOf(version, week2!.startsOn);
			const changes = (await proposed(db, view.proposal!.id)).filter(
				(c) => c.op.op === 'adjust_run_segment'
			);
			expect(changes.length, 'a change to week 2’s runs').toBeGreaterThan(0);
			for (const c of changes) {
				const op = c.op as Extract<ProgramOp, { op: 'adjust_run_segment' }>;
				expect(before.has(op.sessionLineage), `${c.id}: a run of week 2`).toBe(true);
				expect(c.kind, c.id).toMatch(/^(duration|long_run)$/);
				expect(op.distanceMetres, `${c.id}: no distance`).toBeUndefined();
				const was = before.get(op.sessionLineage)![op.position - 1]!;
				expect(c.before, c.id).toEqual({ durationSeconds: was });
				expect(c.after, c.id).toEqual({ durationSeconds: op.durationSeconds });
				expect(op.durationSeconds! % 60, `${c.id}: whole minutes`).toBe(0);
				expect(op.durationSeconds!, `${c.id}: shorter`).toBeLessThan(was);
			}
			// Held to 10 % over the minutes run, rounded down to a whole minute.
			const ran = runs1.reduce(
				(sum, s) =>
					sum +
					(s.kind === 'run'
						? s.segments.reduce((n, seg) => n + Math.round(seg.durationSeconds! * SHARE), 0)
						: 0),
				0
			);
			const after = new Map(before);
			for (const { op } of changes) {
				const { sessionLineage, position, durationSeconds } = op as Extract<
					ProgramOp,
					{ op: 'adjust_run_segment' }
				>;
				after.set(sessionLineage, after.get(sessionLineage)!.with(position - 1, durationSeconds!));
			}
			const planned = (week: Map<string, (number | null)[]>) =>
				[...week.values()].flat().reduce<number>((sum, s) => sum + (s ?? 0), 0);
			expect(planned(before)).toBeGreaterThan(Math.floor((ran * 1.1) / 60) * 60);
			expect(planned(after)).toBeLessThanOrEqual(Math.floor((ran * 1.1) / 60) * 60);

			const accepted = await acceptProposal(owner, view.proposal!.id, { db, now });
			expect(accepted.proposal).toMatchObject({ status: 'applied', appliedVersion: { number: 2 } });
			const stored = await getProgramVersion(owner, programId, 2, { db });
			expect(runsOf(stored, week2!.startsOn), 'week 2’s runs as each change says').toEqual(after);
			expect(runsOf(stored, addDays(week2!.startsOn, 7)), 'week 3 untouched').toEqual(
				runsOf(version, addDays(week2!.startsOn, 7))
			);
		});
	});
});
