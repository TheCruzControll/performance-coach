/**
 * The fight week's strength (S10; rules/fight-camp.ts STRENGTH, fight_camp.strength) on real
 * Postgres: the season story's owner (e2e/season-story.ts act 1) through M2's services, built on
 * Thursday 5 Nov from Monday 9 Nov, with a Muay Thai fight on Saturday 19 Dec (week 6), a marathon
 * and a strength goal third, every 1RM blank, five days of Monday to Saturday and a class on
 * Tuesday and Thursday evenings.
 * - the stored fight week carries its strength limit and holds no strength after its Monday, the
 *   fight's day less 5, and the decision for the session it left out names the week
 * - moving strength above the marathon on Monday 16 Nov (week 2) proposes a re-plan, and the
 *   version accepting it makes keeps to the same limit
 * - the fight's day (rules/fight-camp.ts FIGHT_DAY, fight_camp.fight_day) holds none of the plan's
 *   sessions, in the built program and the version the accepted re-plan makes: only the owner's
 *   own commitments could stand on it, and the story's class is on Tuesdays and Thursdays
 * - the season owner's preview is one plan on every weekday it is built on (Tuesday 3 to Monday
 *   9 Nov): week 1 is the same Monday and the input the same, so the plan does not depend on the
 *   weekday; only the screens do, which e2e/season-story.ts proves on the day each CI run starts
 */
import { describe, expect, it } from 'vitest';
import { addDays, weekdayOf } from '../../../src/lib/domain/calendar';
import { STRENGTH } from '../../../src/lib/domain/programming/rules/fight-camp';
import { scenarioDay } from '../../../src/lib/domain/programming/scenarios';
import type { AuthSession } from '../../../src/lib/server/auth/sessions';
import type { Executor } from '../../../src/lib/server/db';
import { reorderGoalsAction } from '../../../src/lib/server/forms/profile';
import { acceptProposal } from '../../../src/lib/server/services/coach/proposals';
import type { PriorityReplan } from '../../../src/lib/server/services/periodisation/priority';
import {
	completeOnboarding,
	createGoal,
	saveBaselines,
	saveEquipment,
	saveExperience,
	saveSchedule
} from '../../../src/lib/server/services/profile';
import { buildProgram, previewProgram } from '../../../src/lib/server/services/programming/index';
import { getProgramVersion } from '../../../src/lib/server/services/programs/index';
import type { ProgramVersion } from '../../../src/lib/server/services/programs/mapping';
import { withRollback } from '../helpers';
import { eventGoal, makeOwner } from '../profile/fixtures';

const BUILT_ON = '2026-11-05';
const WEEK_2 = scenarioDay(2, 0);
const FIGHT_ON = scenarioDay(6, 5);
/** The fight week: the fight's own, from Monday 14 Dec, and the last day strength may fall on. */
const FIGHT_WEEK = scenarioDay(6, 0);
const LAST_ON = addDays(FIGHT_ON, -(STRENGTH.noneInLastDays + 1));
/** Real reads on a loaded CI runner: far above the context's 300 ms default. */
const SLOW_OK = 10_000;
const at = (day: string) => () => new Date(`${day}T12:00:00Z`);

/**
 * The season story's owner through M2's services, onboarded and not yet built: the owner and the
 * ids of the fight, marathon and strength goals.
 */
async function storyProfile(db: Executor) {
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
	const goals = { fight: fight.id, marathon: marathon.id, strength: strength.id };
	return { owner, ...goals };
}

/** The season story's owner, built on Thursday 5 Nov from Monday 9 Nov. */
async function storyOwner(db: Executor) {
	const { owner, ...goals } = await storyProfile(db);
	const deps = { db };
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

/** The stored fight week, its strength sessions and the fight_camp.strength decisions naming it. */
function fightWeekOf(version: ProgramVersion) {
	const week = version.blocks.flatMap((b) => b.weeks).find((w) => w.startsOn === FIGHT_WEEK)!;
	const lifts = week.sessions.filter((s) => s.kind === 'strength');
	const leftOut = version.decisions.filter(
		(d) => d.ruleKey === 'fight_camp.strength' && d.affected.includes(week.lineage)
	);
	return { week, lifts, leftOut };
}

/** The sessions the plan stored on the fight's day: the generator's own, never a commitment. */
function onFightDay(version: ProgramVersion) {
	return version.blocks
		.flatMap((b) => b.weeks)
		.flatMap((w) => w.sessions)
		.filter((s) => s.date === FIGHT_ON)
		.map((s) => `${s.title} (${s.source})`);
}

describe('the fight’s day, stored', () => {
	it('a built program and the version an accepted re-plan makes store nothing on the fight’s day', async () => {
		await withRollback(async (db) => {
			const s = await storyOwner(db);
			const v1 = await getProgramVersion(s.owner, s.programId, 1, { db });
			// The week holding it is stored, so an empty day is the plan's, not a missing week.
			expect(v1.blocks.flatMap((b) => b.weeks).map((w) => w.startsOn)).toContain(FIGHT_WEEK);
			expect(onFightDay(v1)).toEqual([]);
			const replan = await reorder(db, s.owner, [s.fight, s.strength, s.marathon], WEEK_2);
			const accepted = await acceptProposal(s.owner, replan.proposalId!, {
				db,
				now: at(WEEK_2)
			});
			expect(accepted.proposal.status).toBe('applied');
			const v2 = await getProgramVersion(s.owner, s.programId, 2, { db });
			expect(v2.version.current).toBe(true);
			expect(onFightDay(v2)).toEqual([]);
		});
	});
});

describe('the fight week’s strength, stored', () => {
	it('a built program’s fight week holds no strength after its Monday, and says why for the rest', async () => {
		await withRollback(async (db) => {
			const s = await storyOwner(db);
			const v1 = await getProgramVersion(s.owner, s.programId, 1, { db });
			const { week, lifts, leftOut } = fightWeekOf(v1);
			expect(week.kind).toBe('event');
			expect(LAST_ON).toBe(FIGHT_WEEK);
			expect(lifts.map((l) => `${l.title} on ${l.date}`)).toEqual([`Strength A on ${LAST_ON}`]);
			expect(week.targets.strengthLimit).toEqual({ sessions: 1, lastOn: LAST_ON });
			expect(leftOut.map((d) => [d.kind, d.evidence])).toEqual([
				[
					'session_dropped',
					{
						session: 'Strength B',
						reason: `strength stays out of the fight’s last ${STRENGTH.noneInLastDays} days, and the days before them have room for no more`
					}
				]
			]);
		});
	});

	it('accepting the re-plan strength above the marathon proposes keeps the fight week to it', async () => {
		await withRollback(async (db) => {
			const s = await storyOwner(db);
			const replan = await reorder(db, s.owner, [s.fight, s.strength, s.marathon], WEEK_2);
			expect(replan).toMatchObject({ state: 'proposed', proposalId: expect.any(String) });
			const accepted = await acceptProposal(s.owner, replan.proposalId!, {
				db,
				now: at(WEEK_2)
			});
			expect(accepted.proposal.status).toBe('applied');
			const v2 = await getProgramVersion(s.owner, s.programId, 2, { db });
			expect(v2.version.current).toBe(true);
			const { week, lifts, leftOut } = fightWeekOf(v2);
			expect(lifts.filter((l) => l.date > LAST_ON).map((l) => `${l.title} on ${l.date}`)).toEqual(
				[]
			);
			expect(lifts.length).toBeLessThanOrEqual(1);
			expect(week.targets.strengthLimit).toEqual({ sessions: 1, lastOn: LAST_ON });
			// Every strength session the week's two lifts lost is named by a decision citing it.
			expect(lifts.length + leftOut.length).toBe(2);
			for (const d of leftOut) expect(d.kind).toBe('session_dropped');
		});
	});
});

describe('the season owner’s preview, by weekday', () => {
	it(
		'the season owner’s preview is the same plan on every weekday it is built on, from Tuesday 3 to Monday 9 November',
		async () => {
			await withRollback(async (db) => {
				const { owner } = await storyProfile(db);
				const previews = [];
				for (let i = 0; i < 7; i++) {
					const today = addDays('2026-11-03', i);
					previews.push({
						today,
						preview: await previewProgram(owner, { today, start: 'next_monday' }, { db })
					});
				}
				// Seven consecutive days: every weekday once.
				expect(previews.map((p) => weekdayOf(p.today)).sort()).toEqual([
					'fri',
					'mon',
					'sat',
					'sun',
					'thu',
					'tue',
					'wed'
				]);
				// Built on any of them, week 1 is the same Monday and starts on its first day.
				for (const { today, preview } of previews) {
					expect(preview.startsOn, today).toBe('2026-11-09');
					expect(preview.firstPlannedDay, today).toBe('2026-11-09');
				}
				// The preview does not echo today, so each is compared whole with the first.
				const [first, ...rest] = previews;
				for (const { today, preview } of rest) {
					expect(preview, `built on ${today} against ${first!.today}`).toEqual(first!.preview);
				}
			});
		},
		SLOW_OK * 3
	);
});
