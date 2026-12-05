/**
 * A re-plan for new priorities keeps the block the owner is in whole (S6; PRD §11,
 * docs/adr/0019-replans-as-versions.md) on real Postgres: the season story's owner
 * (e2e/season-story.ts acts 4 and 6) through M2's services, built on Thursday 5 Nov from Monday
 * 9 Nov, a Muay Thai fight on Saturday 19 Dec (week 6), a marathon and a strength goal third.
 * Week 1 is logged whole, strength moves above the marathon on Monday 16 Nov (week 2) and the
 * re-plan is accepted; a session of week 2 and one of fight week are logged after it.
 * - the new version holds the camp as one block: its lineage, its first Monday and week 1's rows
 *   (lineages) as before, weeks 2 to 6 re-planned under it
 * - the coach's road reads today as week 2 of 6, and week 1's review, made after the re-plan,
 *   reads week 2 as the same block's next week (not a new block's)
 * - the whole plan (Train → More → The plan) lists the camp once, 'Weeks 1 to 6'
 * - on Monday 21 Dec, Today offers the camp's review as six weeks of Fight camp
 * - the camp's review starts on week 1's Monday and counts every completed session of the camp,
 *   week 1's and those after the re-plan
 * The reads stream on the shared pool (Today reads two services at once), so the case commits.
 */
import { describe, expect, it } from 'vitest';
import { addDays } from '../../../src/lib/domain/calendar';
import { scenarioDay } from '../../../src/lib/domain/programming/scenarios';
import type { AuthSession } from '../../../src/lib/server/auth/sessions';
import type { Executor } from '../../../src/lib/server/db';
import { reorderGoalsAction } from '../../../src/lib/server/forms/profile';
import { acceptProposal } from '../../../src/lib/server/services/coach/proposals';
import type { PriorityReplan } from '../../../src/lib/server/services/periodisation/priority';
import {
	getRoadView,
	serialiseRoad
} from '../../../src/lib/server/services/periodisation/road-view';
import {
	completeOnboarding,
	createGoal,
	saveBaselines,
	saveEquipment,
	saveExperience,
	saveSchedule
} from '../../../src/lib/server/services/profile';
import { buildProgram, previewProgram } from '../../../src/lib/server/services/programming/index';
import {
	getCurrentProgram,
	getProgramVersion
} from '../../../src/lib/server/services/programs/index';
import type { StoredSession } from '../../../src/lib/server/services/programs/mapping';
import {
	createCycleReview,
	createWeeklyReview,
	reviewableBlock
} from '../../../src/lib/server/services/reviews/index';
import { finishWorkout, startWorkout } from '../../../src/lib/server/services/training/log';
import { blockEndWords } from '../../../src/routes/(app)/today/day-words';
import { loadTodayPlan } from '../../../src/routes/(app)/today/plan.server';
import { loadPlan } from '../../../src/routes/(app)/train/plan/plan.server';
import { withCommitted } from '../helpers';
import { eventGoal, makeOwner } from '../profile/fixtures';

const BUILT_ON = '2026-11-05';
const WEEK_1 = scenarioDay(1, 0);
const WEEK_2 = scenarioDay(2, 0);
const FIGHT_ON = scenarioDay(6, 5);
const FIGHT_WEEK = scenarioDay(6, 0);
/** The Monday after fight week: the camp has ended. */
const AFTER = scenarioDay(7, 0);
/** Real reads on a loaded CI runner: far above the context's 300 ms default. */
const SLOW_OK = 10_000;
const at = (day: string) => () => new Date(`${day}T12:00:00Z`);

const origin = (path: string) => ({
	requestId: crypto.randomUUID(),
	method: 'GET',
	path,
	routeId: `/(app)${path}`,
	appVersion: '0.1.0+test'
});

/** The season story's owner through M2's services, built on Thursday 5 Nov from Monday 9 Nov. */
async function storyOwner(db: Executor) {
	const owner = await makeOwner(db);
	const deps = { db };
	const fight = await createGoal(owner, eventGoal({ eventDate: FIGHT_ON }), deps);
	const marathon = await createGoal(
		owner,
		{
			...{ kind: 'event', title: 'Valencia marathon', disciplines: ['distance_running'] },
			...{ eventType: 'Marathon', eventDate: scenarioDay(20, 6) }
		},
		deps
	);
	const strength = await createGoal(
		owner,
		{
			...{ kind: 'general', title: 'Squat and deadlift stronger', disciplines: ['strength'] },
			...{ focus: 'Squat and deadlift', measure: 'Top sets at RPE 8 go up' }
		},
		deps
	);
	const entries = [
		{ discipline: 'muay_thai', level: 'intermediate' },
		{ discipline: 'distance_running', level: 'novice' },
		{ discipline: 'strength', level: 'novice' }
	];
	await saveExperience(owner, { entries }, deps);
	await saveBaselines(owner, { unknown: true, lifts: [] }, deps);
	await saveEquipment(owner, { gymType: 'commercial', equipment: [], homeEquipment: [] }, deps);
	await saveSchedule(
		owner,
		{
			...{ daysPerWeek: 5, availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] },
			...{ preferredTimes: ['morning', 'evening'], sessionMinutes: 60, constraints: null },
			commitments: [
				{
					...{ discipline: 'muay_thai', label: 'Muay Thai class', days: ['tue', 'thu'] },
					...{ timeOfDay: 'evening', durationMinutes: null, intensity: null }
				}
			]
		},
		deps
	);
	await completeOnboarding(owner, deps);
	const preview = await previewProgram(owner, { today: BUILT_ON, start: 'next_monday' }, deps);
	const built = await buildProgram(
		owner,
		{
			...{ today: BUILT_ON, start: 'next_monday', startsOn: preview.startsOn },
			...{ firstPlannedDay: preview.firstPlannedDay, fingerprint: preview.fingerprint },
			digest: preview.digest
		},
		deps
	);
	const goals = { fight: fight.id, marathon: marathon.id, strength: strength.id };
	return { owner, programId: built.programId, ...goals };
}

function session(ownerId: string): App.Locals {
	return {
		requestId: 'test',
		session: {
			id: crypto.randomUUID(),
			ownerId,
			ownerName: 'Niko',
			kind: 'owner' as AuthSession['kind'],
			expiresAt: new Date(),
			reauthenticatedAt: null
		}
	};
}

/** Profile → Goals' reorder, as SvelteKit calls it, on `day`. */
async function reorder(db: Executor, owner: string, ids: string[], day: string) {
	const body = new FormData();
	body.set('payload', JSON.stringify({ ids }));
	const request = new Request('http://localhost/profile/goals?/reorder', { method: 'POST', body });
	const deps = { db, now: at(day), replan: { statementTimeoutMs: SLOW_OK } };
	const result = (await reorderGoalsAction({ locals: session(owner), request }, deps)) as {
		replan?: PriorityReplan;
	};
	if (!result.replan) throw new Error(`No replan in ${JSON.stringify(result)}`);
	return result.replan;
}

/** A planned session, finished on its own day as planned. */
async function complete(db: Executor, owner: string, s: StoredSession) {
	const clientId = crypto.randomUUID();
	const startedAt = new Date(`${s.date}T09:00:00Z`);
	await startWorkout(
		owner,
		{
			...{ clientId, kind: s.kind, discipline: s.discipline, sessionType: s.type },
			...{ title: s.title, plannedSessionId: s.id, startedAt: startedAt.toISOString() }
		},
		{ db }
	);
	const finishedAt = new Date(startedAt.getTime() + 45 * 60_000).toISOString();
	const done = { status: 'completed', finishedAt, durationSeconds: 45 * 60, sessionRpe: 7 };
	await finishWorkout(owner, clientId, done, { db });
}

describe('a re-plan for new priorities in week 2 of a fight camp (S6)', () => {
	it('keeps the camp one block: the plan, Today and the block’s review read weeks 1 to 6', async () => {
		await withCommitted(async (db) => {
			const s = await storyOwner(db);
			const v1 = await getProgramVersion(s.owner, s.programId, 1, { db });
			const camp = v1.blocks[0]!;
			expect(camp).toMatchObject({ phase: 'fight_camp', startsOn: WEEK_1 });
			expect(camp.endsOn).toBe(addDays(FIGHT_WEEK, 6));
			const week1 = camp.weeks[0]!;
			for (const planned of week1.sessions) await complete(db, s.owner, planned);

			const replan = await reorder(db, s.owner, [s.fight, s.strength, s.marathon], WEEK_2);
			expect(replan).toMatchObject({ state: 'proposed', proposalId: expect.any(String) });
			const accepted = await acceptProposal(s.owner, replan.proposalId!, {
				db,
				now: at(WEEK_2)
			});
			expect(accepted.proposal.status).toBe('applied');

			// The new version: the camp is one block, its lineage and week 1's rows kept.
			const v2 = await getProgramVersion(s.owner, s.programId, 2, { db });
			expect(v2.version.current).toBe(true);
			const camps = v2.blocks.filter((b) => b.phase === 'fight_camp');
			expect(camps.map((b) => [b.lineage, b.startsOn, b.endsOn])).toEqual([
				[camp.lineage, WEEK_1, camp.endsOn]
			]);
			const kept = camps[0]!;
			expect(kept.weeks.map((w) => w.startsOn)).toEqual(camp.weeks.map((w) => w.startsOn));
			expect(kept.weeks[0]!.lineage).toBe(week1.lineage);
			expect(kept.weeks[0]!.sessions.map((x) => x.lineage)).toEqual(
				week1.sessions.map((x) => x.lineage)
			);

			// The road reads today in week 2 of the camp's six, and week 1's review, made after the
			// re-plan, reads week 2 as the same block's next week, not a new block's.
			const road = await getRoadView(s.owner, WEEK_2, { db });
			expect(serialiseRoad(road!).split('\n')[0]).toMatch(/, week 2 of 6\.$/);
			const { review: weekly } = await createWeeklyReview(
				s.owner,
				{ weekStartsOn: WEEK_1, today: WEEK_2 },
				{ db, now: at(WEEK_2) }
			);
			if (weekly.read.legacy) throw new Error('expected a full weekly review');
			expect(weekly.read.snapshot.next).toMatchObject({ weekStartsOn: WEEK_2, state: 'planned' });

			// One session of week 2 and one of fight week, logged after the re-plan.
			const after = [
				kept.weeks.find((w) => w.startsOn === WEEK_2)!.sessions[0]!,
				kept.weeks.find((w) => w.startsOn === FIGHT_WEEK)!.sessions[0]!
			];
			for (const planned of after) await complete(db, s.owner, planned);

			// The whole plan lists the camp once, from week 1, the block holding today.
			const request = { now: at(WEEK_2)(), origin: origin('/train/plan') };
			const plan = await loadPlan(s.owner, request, { db });
			if (plan.state !== 'plan') throw new Error(`expected the plan, got ${plan.state}`);
			expect(
				plan.phases.filter((p) => p.name === camp.name).map((p) => [p.name, p.weeks, p.state])
			).toEqual([[camp.name, 'Weeks 1 to 6', 'now']]);

			// The Monday after fight week, Today offers the camp's review: six weeks of it.
			const due = await reviewableBlock(s.owner, AFTER, { db });
			expect(due).toMatchObject({ blockLineage: camp.lineage, reason: 'ended' });
			const program = (await getCurrentProgram(s.owner, AFTER, { db }))!;
			const today = await loadTodayPlan(
				s.owner,
				{ today: AFTER, program, origin: origin('/today') },
				{ db }
			);
			if (today.failed) throw new Error('Today failed to load');
			const next = program.blocks[program.blocks.findIndex((b) => b.lineage === camp.lineage) + 1];
			expect(today.day).toMatchObject({
				state: 'block-end',
				when: blockEndWords({ weeks: 6, name: camp.name, next: next?.name ?? null }).when
			});

			// The camp's review: from week 1's Monday, every completed session counted.
			const { review } = await createCycleReview(
				s.owner,
				{ programId: s.programId, blockLineage: due!.blockLineage, today: AFTER },
				{ db, now: at(AFTER) }
			);
			if (review.read.legacy) throw new Error('expected a full review');
			const { block, adherence } = review.read.snapshot;
			expect([block.from, block.to, block.weeks]).toEqual([WEEK_1, camp.endsOn, 6]);
			expect(review.blockStartsOn).toBe(WEEK_1);
			expect(adherence.completed).toBe(week1.sessions.length + after.length);
			expect(adherence.weeks.map((w) => w.weekStartsOn)).toEqual(camp.weeks.map((w) => w.startsOn));
			expect(adherence.weeks[0]).toMatchObject({
				planned: week1.sessions.length,
				completed: week1.sessions.length
			});
		});
	}, 120_000);
});
