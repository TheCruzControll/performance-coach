/**
 * Forgetting something the coach picked up, and Undo (v2/20c), on real Postgres:
 * - forget and remember by ref: the coaching memory leaves the record out and puts it back, the
 *   record itself stays where it was, and doing either twice is the same as once
 * - a kind that is not forgettable or an id that does not fit its kind (a uuid, or a number for a
 *   program's decision) is refused and writes nothing
 * - the snapshot drops forgotten pain reports, decisions (a program's and a coach's note) and
 *   proposals, and nothing else; a forgotten record frees no slot in its section
 * - the coach's get_training_preferences pain list leaves a forgotten report out too
 * - another owner's forgotten records change nothing of this owner's memory, and their Undo
 *   cannot bring this owner's back
 * - the table's own checks hold, and it goes with its owner
 * - the actions (forms/coach-memory.ts): owner-only, rate-limited, a bad ref is 400, a failure is
 *   recorded and answered 500, and a refusal is never a success
 * - getCoachingMemory still sends at most MEMORY_QUERIES queries
 */
import { isHttpError } from '@sveltejs/kit';
import { and, eq, sql } from 'drizzle-orm';
import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '../../../src/lib/domain/calendar';
import { FORGETTABLE_SOURCES } from '../../../src/lib/domain/coach/memory';
import { createMutation } from '../../../src/lib/domain/workout/index';
import { forgetAction, rememberAction } from '../../../src/lib/server/forms/coach-memory';
import {
	coachMemoryForgotten,
	coachNotes,
	coachProposals,
	owners,
	painReports,
	type Executor
} from '../../../src/lib/server/db';
import * as memoryService from '../../../src/lib/server/services/coach/memory';
import {
	forgetMemoryItem,
	getCoachingMemory,
	MEMORY_QUERIES,
	rememberMemoryItem
} from '../../../src/lib/server/services/coach/memory';
import {
	listRecentPainReports,
	MEMORY_RECORD_LIMITS
} from '../../../src/lib/server/services/coach/memory-records';
import { CoachInputError } from '../../../src/lib/server/services/coach/shared';
import {
	acceptProposal,
	createProposal,
	rejectProposal
} from '../../../src/lib/server/services/coach/proposals';
import { findErrorsByRequestId } from '../../../src/lib/server/services/errors';
import { resolveKeys } from '../../../src/lib/server/services/exercises/index';
import {
	createProgramFromPlan,
	getProgramVersion
} from '../../../src/lib/server/services/programs/index';
import { applySyncBatch } from '../../../src/lib/server/services/workouts/sync';
import { programFixture } from '../../../src/lib/server/test-support/program-fixtures';
import { knowsView } from '../../../src/lib/ui/coach/knows';
import { withRollback } from '../helpers';
import { makeOwner, makeSecondOwner } from '../profile/fixtures';
import { utc } from '../training/fixtures/history';

const MONDAY = '2026-11-09';
const TODAY = '2026-11-11';
const NOW = new Date(`${TODAY}T08:00:00Z`);

const deps = (db: Executor) => ({ db, now: () => NOW });

afterEach(() => {
	vi.restoreAllMocks();
});

/** The statements `run` sends, less transaction control (BEGIN, SAVEPOINT …). */
async function statementsOf(run: () => Promise<unknown>): Promise<string[]> {
	const spy = vi.spyOn(pg.Client.prototype, 'query');
	try {
		await run();
		return spy.mock.calls
			.map(([query]) => (typeof query === 'string' ? query : (query as { text: string }).text))
			.filter((text) => !/^\s*(begin|commit|rollback|savepoint|release)\b/i.test(text));
	} finally {
		spy.mockRestore();
	}
}

/** The owner with a program, one workout and a pain report logged through sync. */
async function seed(db: Executor, owner?: string) {
	owner ??= await makeOwner(db);
	const plan = programFixture('workout-day', { monday: MONDAY, today: TODAY });
	const { programId } = await createProgramFromPlan(owner, plan, { source: 'rules' }, { db });
	const v1 = await getProgramVersion(owner, programId, 1, { db });
	const session = v1.blocks
		.flatMap((b) => b.weeks.flatMap((w) => w.sessions))
		.find((s) => s.date === TODAY && s.kind === 'strength');
	if (session?.kind !== 'strength') throw new Error('no strength session today');
	const rdl = (await resolveKeys(['romanian_deadlift'], { db })).get('romanian_deadlift')!.id;
	const workoutId = crypto.randomUUID();
	const start = createMutation('workout.start', {
		workoutId,
		at: utc(TODAY, '07:00').toISOString(),
		payload: {
			kind: 'strength',
			title: session.title,
			sessionType: 'strength',
			discipline: 'strength',
			plannedSessionId: session.id,
			plannedLineage: session.lineage,
			programId
		}
	});
	const report = createMutation('pain.report', {
		workoutId,
		at: utc(TODAY, '07:25').toISOString(),
		payload: {
			position: 3,
			plannedLineage: session.exercises[2]!.lineage,
			exerciseId: rdl,
			area: 'lower_back',
			severity: 'moderate',
			action: 'stopped',
			substitutionId: null,
			note: 'Twinge on the way down'
		}
	});
	const { results } = await applySyncBatch(
		owner,
		JSON.parse(JSON.stringify([start, report])) as Record<string, unknown>[],
		deps(db)
	);
	expect(results.map((r) => r.status)).toEqual(['applied', 'applied']);
	const [stored] = await db
		.select({ id: painReports.id, workoutId: painReports.workoutId })
		.from(painReports)
		.where(eq(painReports.ownerId, owner));
	return { owner, workoutId: stored!.workoutId, reportId: stored!.id, rdl };
}

/** An accepted coach proposal: a coach decision note, a proposal and (for the rules) program decisions. */
async function proposalDecided(db: Executor, owner: string, title: string, reject = false) {
	const { proposal } = await createProposal(
		owner,
		{
			proposal: {
				kind: 'preference_update',
				title,
				rationale: 'Your shoulders have felt better on it.',
				payload: {
					exerciseId: (await resolveKeys(['bench_press'], { db })).get('bench_press')!.id,
					sentiment: 'like',
					reason: 'It suits my shoulders'
				}
			}
		},
		deps(db)
	);
	if (reject) await rejectProposal(owner, proposal.id, { reason: 'Not this week' }, deps(db));
	else await acceptProposal(owner, proposal.id, deps(db));
	return proposal.id;
}

/** The owner's forgotten rows, by `type:id`. */
async function forgottenRows(db: Executor, owner: string) {
	const rows = await db
		.select({ type: coachMemoryForgotten.sourceType, id: coachMemoryForgotten.sourceId })
		.from(coachMemoryForgotten)
		.where(eq(coachMemoryForgotten.ownerId, owner));
	return rows.map((r) => `${r.type}:${r.id}`).sort();
}

describe('forgetMemoryItem and rememberMemoryItem', () => {
	it('leaves a pain report out of the memory, keeps the report, and Undo brings it back', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			const ref = { type: 'pain_report' as const, id: s.reportId };
			const ids = async () =>
				(await getCoachingMemory(s.owner, { today: TODAY }, { db })).records.painReports.map(
					(p) => p.source.id
				);
			expect(await ids()).toEqual([s.reportId]);

			expect(await forgetMemoryItem(s.owner, ref, deps(db))).toEqual(ref);
			expect(await ids()).toEqual([]);
			// The record is kept: the workout still has its pain report.
			const stored = await db
				.select({ id: painReports.id })
				.from(painReports)
				.where(and(eq(painReports.ownerId, s.owner), eq(painReports.workoutId, s.workoutId)));
			expect(stored.map((r) => r.id)).toEqual([s.reportId]);
			// And What the coach knows no longer lists it.
			const view = knowsView(await getCoachingMemory(s.owner, { today: TODAY }, { db }));
			expect(view.items.filter((i) => i.key === 'pain')).toEqual([]);

			expect(await rememberMemoryItem(s.owner, ref, deps(db))).toEqual(ref);
			expect(await ids()).toEqual([s.reportId]);
			const back = knowsView(await getCoachingMemory(s.owner, { today: TODAY }, { db }));
			expect(back.items.find((i) => i.key === 'pain')!.forget).toEqual(ref);
		});
	});

	it('forgets and remembers twice as it does once', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			const ref = { type: 'pain_report' as const, id: s.reportId };
			await forgetMemoryItem(s.owner, ref, deps(db));
			await forgetMemoryItem(s.owner, ref, deps(db));
			expect(await forgottenRows(db, s.owner)).toEqual([`pain_report:${s.reportId}`]);
			await rememberMemoryItem(s.owner, ref, deps(db));
			await rememberMemoryItem(s.owner, ref, deps(db));
			expect(await forgottenRows(db, s.owner)).toEqual([]);
			// Remembering what was never forgotten is no error.
			await rememberMemoryItem(s.owner, { type: 'proposal', id: crypto.randomUUID() }, deps(db));
		});
	});

	it('refuses a kind that is not forgettable and an id that is not a uuid, writing nothing', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const bad = [
				{ type: 'goal', id: crypto.randomUUID() },
				{ type: 'preference', id: crypto.randomUUID() },
				{ type: 'date', id: '2026-11-11' },
				{ type: 'pain_report', id: 'not-an-id' },
				{ type: 'proposal', id: '' },
				{ type: 'proposal', id: 'x'.repeat(81) },
				// Each kind has its own id shape: a program's decision is a number, the rest uuids.
				{ type: 'decision', id: crypto.randomUUID() },
				{ type: 'decision', id: '0' },
				{ type: 'decision', id: '017' },
				{ type: 'decision', id: '-3' },
				{ type: 'decision', id: '1'.repeat(20) },
				{ type: 'pain_report', id: '17' },
				{ type: 'note', id: '17' },
				{ type: 'proposal', id: '17' }
			];
			for (const ref of bad) {
				const ref_ = ref as Parameters<typeof forgetMemoryItem>[1];
				await expect(forgetMemoryItem(owner, ref_, deps(db))).rejects.toBeInstanceOf(
					CoachInputError
				);
				await expect(rememberMemoryItem(owner, ref_, deps(db))).rejects.toBeInstanceOf(
					CoachInputError
				);
			}
			expect(await forgottenRows(db, owner)).toEqual([]);
		});
	});

	it('forgets only what the domain lists, the same list the table’s check holds', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			expect([...FORGETTABLE_SOURCES]).toEqual(['pain_report', 'decision', 'note', 'proposal']);
			for (const type of FORGETTABLE_SOURCES)
				await forgetMemoryItem(
					owner,
					// A program's decision has a number for its id, the others a uuid.
					{ type, id: type === 'decision' ? '17' : crypto.randomUUID() },
					deps(db)
				);
			expect(await forgottenRows(db, owner)).toHaveLength(FORGETTABLE_SOURCES.length);
		});
	});
});

describe('the memory filter', () => {
	it('drops a decision of the coach’s (a note), a program decision and a turned-down proposal', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			const rejected = await proposalDecided(db, s.owner, 'Bench on Fridays', true);
			await proposalDecided(db, s.owner, 'Like bench press');
			const before = await getCoachingMemory(s.owner, { today: TODAY }, { db });
			const note = before.records.decisions.find((d) => d.source.type === 'note')!;
			const program = before.records.decisions.find((d) => d.source.type === 'decision')!;
			expect(before.records.proposals.map((p) => p.source.id)).toContain(rejected);

			await forgetMemoryItem(s.owner, { type: 'note', id: note.source.id }, deps(db));
			await forgetMemoryItem(s.owner, { type: 'decision', id: program.source.id }, deps(db));
			await forgetMemoryItem(s.owner, { type: 'proposal', id: rejected }, deps(db));

			const after = await getCoachingMemory(s.owner, { today: TODAY }, { db });
			expect(after.records.decisions.map((d) => d.source.id)).not.toContain(note.source.id);
			expect(after.records.decisions.map((d) => d.source.id)).not.toContain(program.source.id);
			expect(after.records.decisions).toHaveLength(before.records.decisions.length - 2);
			expect(after.records.proposals.map((p) => p.source.id)).not.toContain(rejected);
			// Nothing else moved: the profile, the other record sections and the other records.
			expect(after.profile).toEqual(before.profile);
			expect(after.records.painReports).toEqual(before.records.painReports);
			expect(after.records.reviews).toEqual(before.records.reviews);
			// The records themselves are kept.
			const [kept] = await db
				.select({ id: coachProposals.id })
				.from(coachProposals)
				.where(eq(coachProposals.id, rejected));
			expect(kept!.id).toBe(rejected);
			const notes = await db
				.select({ id: coachNotes.id })
				.from(coachNotes)
				.where(eq(coachNotes.id, note.source.id));
			expect(notes).toHaveLength(1);

			await rememberMemoryItem(s.owner, { type: 'note', id: note.source.id }, deps(db));
			const undone = await getCoachingMemory(s.owner, { today: TODAY }, { db });
			expect(undone.records.decisions.map((d) => d.source.id)).toContain(note.source.id);
		});
	});

	it('does not match a record of another type that shares the id', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			// The pain report's id, forgotten as a proposal: the report stays.
			await forgetMemoryItem(s.owner, { type: 'proposal', id: s.reportId }, deps(db));
			const memory = await getCoachingMemory(s.owner, { today: TODAY }, { db });
			expect(memory.records.painReports.map((p) => p.source.id)).toEqual([s.reportId]);
		});
	});

	it('frees no slot: a section lists its limit less what was forgotten in its window', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			const limit = MEMORY_RECORD_LIMITS.painReports;
			// One more than the limit, newest last: the seeded report is the newest.
			const older: string[] = [];
			for (let i = 0; i <= limit; i++) {
				const id = crypto.randomUUID();
				older.push(id);
				await db.insert(painReports).values({
					id,
					ownerId: s.owner,
					workoutId: s.workoutId,
					exerciseId: s.rdl,
					exercisePosition: 3,
					bodyArea: 'knee',
					severity: 'mild',
					action: 'stopped',
					reportedAt: new Date(utc(addDays(TODAY, -1), '07:00').getTime() + i * 60_000)
				});
			}
			const ids = async () =>
				(await getCoachingMemory(s.owner, { today: TODAY }, { db })).records.painReports.map(
					(p) => p.source.id
				);
			expect(await ids()).toHaveLength(limit);

			await forgetMemoryItem(s.owner, { type: 'pain_report', id: s.reportId }, deps(db));
			const left = await ids();
			// The 11th and oldest does not slide in: the limit minus the one forgotten.
			expect(left).toHaveLength(limit - 1);
			expect(left).not.toContain(older[0]!);
		});
	});

	it('leaves the coach’s own pain list out too: get_training_preferences reads it', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			const read = async () =>
				(await listRecentPainReports(s.owner, { today: TODAY, limit: 5 }, { db })).map(
					(p) => p.source.id
				);
			expect(await read()).toEqual([s.reportId]);
			await forgetMemoryItem(s.owner, { type: 'pain_report', id: s.reportId }, deps(db));
			expect(await read()).toEqual([]);
			await rememberMemoryItem(s.owner, { type: 'pain_report', id: s.reportId }, deps(db));
			expect(await read()).toEqual([s.reportId]);
		});
	});

	it('sends at most MEMORY_QUERIES queries with something forgotten', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			await forgetMemoryItem(s.owner, { type: 'pain_report', id: s.reportId }, deps(db));
			const sent = await statementsOf(() => getCoachingMemory(s.owner, { today: TODAY }, { db }));
			expect(sent.length).toBeLessThanOrEqual(MEMORY_QUERIES);
		});
	});
});

describe('another owner', () => {
	it('keeps their forgotten records apart: forgetting and Undo reach only the owner’s own', async () => {
		await withRollback(async (db) => {
			const a = await seed(db);
			const other = await makeSecondOwner(db);
			const ref = { type: 'pain_report' as const, id: a.reportId };
			const ids = async (owner: string) =>
				(await getCoachingMemory(owner, { today: TODAY }, { db })).records.painReports.map(
					(p) => p.source.id
				);

			// The other owner forgets the first owner's report id: the first owner still has it.
			await forgetMemoryItem(other, ref, deps(db));
			expect(await ids(a.owner)).toEqual([a.reportId]);
			expect(await forgottenRows(db, a.owner)).toEqual([]);

			// The first owner forgets it: the other's row stays when the first remembers.
			await forgetMemoryItem(a.owner, ref, deps(db));
			expect(await ids(a.owner)).toEqual([]);
			await rememberMemoryItem(other, ref, deps(db));
			expect(await ids(a.owner)).toEqual([]);
			expect(await forgottenRows(db, a.owner)).toEqual([`pain_report:${a.reportId}`]);
			expect(await forgottenRows(db, other)).toEqual([]);
		});
	});
});

describe('coach_memory_forgotten', () => {
	const insert = (db: Executor, owner: string, type: string, id: string) =>
		db.execute(
			sql`insert into coach_memory_forgotten (owner_id, source_type, source_id) values (${owner}, ${type}, ${id})`
		);

	it('holds a closed list of kinds and an id of 1 to 80 characters', async () => {
		for (const [type, id] of [
			['goal', 'a'],
			['pain_report', ''],
			['pain_report', 'x'.repeat(81)]
		] as const) {
			await withRollback(async (db) => {
				const owner = await makeOwner(db);
				await expect(insert(db, owner, type, id)).rejects.toThrow();
			});
		}
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			await insert(db, owner, 'note', 'x'.repeat(80));
			expect(await forgottenRows(db, owner)).toHaveLength(1);
		});
	});

	it('keeps one row per owner and record', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			await insert(db, owner, 'proposal', 'abc');
			await expect(
				db.transaction(async (tx) => {
					await insert(tx, owner, 'proposal', 'abc');
				})
			).rejects.toThrow();
		});
	});

	it('goes with its owner', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			await forgetMemoryItem(owner, { type: 'proposal', id: crypto.randomUUID() }, deps(db));
			await db.delete(owners).where(eq(owners.id, owner));
			const rows = await db
				.select({ id: coachMemoryForgotten.sourceId })
				.from(coachMemoryForgotten)
				.where(eq(coachMemoryForgotten.ownerId, owner));
			expect(rows).toEqual([]);
		});
	});
});

describe('the forget and remember actions', () => {
	function locals(owner: string, kind: 'owner' | 'recovery' = 'owner'): App.Locals {
		return {
			requestId: crypto.randomUUID(),
			session: {
				id: crypto.randomUUID(),
				ownerId: owner,
				ownerName: 'Niko',
				kind,
				expiresAt: new Date(),
				reauthenticatedAt: null
			}
		};
	}

	function event(l: App.Locals, fields: Record<string, string>, action = 'forget') {
		const body = new FormData();
		for (const [key, value] of Object.entries(fields)) body.set(key, value);
		return {
			locals: l,
			request: new Request(`http://localhost/profile/coach?/${action}`, { method: 'POST', body }),
			url: new URL(`http://localhost/profile/coach?/${action}`),
			getClientAddress: () => '127.0.0.1',
			cookies: {} as never
		};
	}

	it('forgets and remembers by the form’s type and id, answering what changed', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			const fields = { type: 'pain_report', id: s.reportId };
			expect(await forgetAction(event(locals(s.owner), fields), deps(db))).toEqual({
				forgotten: fields
			});
			expect(await forgottenRows(db, s.owner)).toEqual([`pain_report:${s.reportId}`]);
			expect(await rememberAction(event(locals(s.owner), fields, 'remember'), deps(db))).toEqual({
				remembered: fields
			});
			expect(await forgottenRows(db, s.owner)).toEqual([]);
		});
	});

	it('forgets a program decision through the action: its id is a number, not a uuid', async () => {
		await withRollback(async (db) => {
			const s = await seed(db);
			const before = await getCoachingMemory(s.owner, { today: TODAY }, { db });
			const program = before.records.decisions.find((d) => d.source.type === 'decision')!;
			expect(program.source.id).toMatch(/^[1-9]\d*$/);
			const fields = { type: 'decision', id: program.source.id };

			expect(await forgetAction(event(locals(s.owner), fields), deps(db))).toEqual({
				forgotten: fields
			});
			expect(await forgottenRows(db, s.owner)).toEqual([`decision:${program.source.id}`]);
			const after = await getCoachingMemory(s.owner, { today: TODAY }, { db });
			expect(after.records.decisions.map((d) => d.source.id)).not.toContain(program.source.id);
			expect(after.records.decisions).toHaveLength(before.records.decisions.length - 1);

			expect(await rememberAction(event(locals(s.owner), fields, 'remember'), deps(db))).toEqual({
				remembered: fields
			});
			const undone = await getCoachingMemory(s.owner, { today: TODAY }, { db });
			expect(undone.records.decisions.map((d) => d.source.id)).toContain(program.source.id);
		});
	});

	it('refuses a bad ref as a 400 failure, never a success, and writes nothing', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const bad: Record<string, string>[] = [
				{},
				{ type: 'goal', id: crypto.randomUUID() },
				{ type: 'pain_report', id: 'nope' },
				{ type: 'decision', id: crypto.randomUUID() },
				{ type: 'decision', id: 'nope' },
				{ type: 'pain_report' },
				{ id: crypto.randomUUID() }
			];
			for (const fields of bad) {
				for (const act of [forgetAction, rememberAction]) {
					const answer = await act(event(locals(owner), fields), deps(db));
					expect(answer).toMatchObject({ status: 400, data: { error: 'invalid' } });
					expect(answer).not.toHaveProperty('forgotten');
					expect(answer).not.toHaveProperty('remembered');
				}
			}
			expect(await forgottenRows(db, owner)).toEqual([]);
		});
	});

	it('is owner-only: a signed-out or recovery session is 401, before anything runs', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const fields = { type: 'proposal', id: crypto.randomUUID() };
			const refused = [
				{ requestId: 'r', session: undefined },
				locals(owner, 'recovery')
			] as App.Locals[];
			for (const l of refused) {
				for (const act of [forgetAction, rememberAction]) {
					const err = await act(event(l, fields), deps(db)).then(
						() => null,
						(e: unknown) => e
					);
					expect(isHttpError(err, 401)).toBe(true);
				}
			}
			expect(await forgottenRows(db, owner)).toEqual([]);
		});
	});

	it('is rate-limited with the coach’s other actions: the 61st in a minute is a 429 failure', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const fields = { type: 'proposal', id: crypto.randomUUID() };
			for (let i = 0; i < 60; i++) {
				const ok = await forgetAction(event(locals(owner), fields), deps(db));
				expect(ok).toEqual({ forgotten: fields });
			}
			const refused = await forgetAction(event(locals(owner), fields), deps(db));
			expect(refused).toMatchObject({ status: 429, data: { error: 'rate_limited' } });
			expect(refused).not.toHaveProperty('forgotten');
		});
	});

	it('records a failure and answers a 500 failure, so the sheet can say it and send again', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const l = locals(owner);
			vi.spyOn(memoryService, 'forgetMemoryItem').mockRejectedValueOnce(new Error('boom'));
			const fields = { type: 'proposal', id: crypto.randomUUID() };
			const answer = await forgetAction(event(l, fields), { ...deps(db), errorsDb: db });
			expect(answer).toMatchObject({ status: 500, data: { error: 'failed' } });
			expect(answer).not.toHaveProperty('forgotten');
			const recorded = await findErrorsByRequestId(l.requestId, { db });
			expect(recorded).toHaveLength(1);
			expect(recorded[0]).toMatchObject({ routeId: '/(app)/profile/coach', status: 500 });
			// Pressing it again is the retry, and it goes through.
			expect(await forgetAction(event(locals(owner), fields), deps(db))).toEqual({
				forgotten: fields
			});
		});
	});
});
