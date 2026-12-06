/**
 * The session screen's load (src/routes/(app)/train/session/[key]/detail.server.ts) on real
 * Postgres: one planned session by lineage, in words, in the owner's units. A week-1 strength
 * session works up to its top sets and says what to record; a run is its steps; Muay Thai is its
 * class, effort and metrics. ?v=n reads an older version, read-only. A malformed or unknown key
 * or version is the 404 page; a read that fails is the designed error, recorded. Instrument v2's
 * words (v2/08a1) are read on the owner's today: the line under the title, each exercise's row,
 * a run's or a class's rows, a done or skipped session's line, and Change's titles. The current
 * version's session carries its week, as Train says it (v2/08c), read together with the rest on
 * the pool; an older version has none, and a week that cannot be read is none, recorded.
 */
import { isHttpError } from '@sveltejs/kit';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { BASELINE_INSTRUCTION } from '../../../src/lib/domain/training/describe';
import { workouts, type Executor } from '../../../src/lib/server/db';
import { findErrorsByRequestId } from '../../../src/lib/server/services/errors';
import {
	getAthleteProfile,
	saveBasics,
	saveSpecifics
} from '../../../src/lib/server/services/profile/index';
import {
	createProgramFromPlan,
	getProgramVersion,
	skipSession,
	type ProgramVersion
} from '../../../src/lib/server/services/programs/index';
import { programFixture } from '../../../src/lib/server/test-support/program-fixtures';
import { BASELINE_CALLOUT } from '../../../src/lib/ui/program/session-words';
import {
	loadSessionDetail,
	type SessionDetailData
} from '../../../src/routes/(app)/train/session/[key]/detail.server';
import { unreachableDb, watchPool, withCommitted, withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';
import { logStrength } from './fixtures/history';

/** Week 1's Monday: the hybrid fixture's strength day; Tuesday and Thursday hold Muay Thai. */
const MONDAY = '2026-11-09';
/** When each request comes in: that Monday morning, in the owner's zone (UTC until set). */
const NOW = new Date(`${MONDAY}T08:00:00Z`);

const origin = (requestId = crypto.randomUUID()) => ({
	requestId,
	method: 'GET',
	path: '/train/session/x',
	routeId: '/(app)/train/session/[key]',
	appVersion: '0.1.0+test'
});

async function withProgram(db: Executor) {
	const owner = await makeOwner(db);
	const plan = programFixture('hybrid', { monday: MONDAY, today: MONDAY });
	const { programId } = await createProgramFromPlan(owner, plan, { source: 'rules' }, { db });
	return { owner, stored: await getProgramVersion(owner, programId, 1, { db }) };
}

/** A session of version 1 by its week (0 is week 1) and title. */
function lineageOf(stored: ProgramVersion, week: number, title: string) {
	const weeks = stored.blocks.flatMap((b) => b.weeks);
	return weeks[week]!.sessions.find((s) => s.title === title)!.lineage;
}

async function load(db: Executor, owner: string, key: string, version: string | null = null) {
	const data = await loadSessionDetail(owner, { key, version, now: NOW, origin: origin() }, { db });
	// Swap's stream shares the test's transaction: settled before the test's next query.
	if (data.state === 'session') await data.swaps;
	return data;
}

/** The session view (fails the test for the error state). */
function shown(data: SessionDetailData) {
	if (data.state !== 'session') throw new Error(`expected a session, got ${data.state}`);
	return data;
}

/** The HTTP status a load was refused with (fails the test if it was not refused). */
async function status(promise: Promise<unknown>): Promise<number> {
	const error = await promise.then(
		() => null,
		(err: unknown) => err
	);
	if (!isHttpError(error)) throw new Error(`expected an HTTP error, got ${String(error)}`);
	return error.status;
}

describe('the session screen’s load', () => {
	it('a week-1 strength session works up to its top sets, says what to record, and labels each load’s basis', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const data = shown(await load(db, owner, lineageOf(stored, 0, 'Full body')));
			expect(data).toMatchObject({
				title: 'Full body',
				date: MONDAY,
				today: MONDAY,
				when: 'Today · Morning · week 1 · about 60 min',
				whenParts: [
					{ text: 'Today', status: false },
					{ text: 'Morning', status: false },
					{ text: 'week 1', status: false },
					{ text: 'about 60 min', status: false }
				],
				kind: 'strength',
				discipline: 'Strength',
				tone: 'strength',
				status: 'planned',
				statusWords: null,
				baseline: BASELINE_CALLOUT,
				older: null,
				steps: [],
				rows: [],
				change: {
					title: 'Change today’s session',
					noun: 'session',
					moveTitle: 'Move the session to',
					skipTitle: 'Skip today’s session',
					noDayLeft:
						'The other days have passed or are full. If you can’t train today, skip it instead.',
					askHref: `/coach?ask=${encodeURIComponent('Can we change today’s Full body?')}`
				}
			});
			// The baseline week's why and its steps, as 'What a baseline week is for' opens them: no
			// card's eyebrow or title, which nothing reads.
			expect(data.baseline).toEqual({
				lead: BASELINE_CALLOUT.lead,
				points: [...BASELINE_CALLOUT.points]
			});
			expect(data.details.facts).toEqual([
				{ label: 'Duration', value: '60', unit: 'min', caption: null },
				{ label: 'Target RPE', value: '7', unit: null, caption: 'Moderate' }
			]);
			expect(data.exercises.map((e) => e.name)).toEqual([
				'Power clean',
				'Back squat',
				'Bench press',
				'Barbell row'
			]);
			const [, squat, bench, row] = data.exercises;
			expect(squat!.instructions).toBe('Record weight, reps and RPE for every set.');
			expect(squat!.sets).toEqual([
				{
					headline: 'Work up to a set of 5 @ RPE 7',
					load: null,
					basis: null,
					rest: 'Rest 3:00',
					tempo: null,
					instruction: BASELINE_INSTRUCTION
				},
				{
					headline: '2 × 5 @ RPE 7',
					load: null,
					basis: '72 % of your week-1 estimate',
					rest: 'Rest 2:00',
					tempo: null,
					instruction: null
				}
			]);
			// A measured 1RM gives a load, in the owner's unit (kg by default).
			expect(bench!.sets[0]).toMatchObject({
				headline: '3 × 5 @ RPE 7',
				load: '70 kg',
				basis: '70 % of your measured 1RM'
			});
			expect(row!.sets[0]).toMatchObject({
				headline: '3 × 8–10 @ RPE 7',
				load: null,
				rest: 'Rest 1:30',
				tempo: 'Tempo 2010'
			});
			// Each exercise's row: a load not yet known is found in the baseline week, quietly.
			expect(data.exercises.map((e) => e.line)).toEqual([
				{ sets: '4 × 3', load: 'find it', loadQuiet: true },
				{ sets: '1 × 5', load: 'find it', loadQuiet: true },
				{ sets: '3 × 5', load: '70 kg', loadQuiet: false },
				{ sets: '3 × 8–10', load: 'find it', loadQuiet: true }
			]);
			expect(data.exercises.map((e) => e.summary)).toEqual([
				'4 sets of 3, RPE 7',
				'1 set of 5, RPE 7',
				'3 sets of 5 at 70 kg, RPE 7',
				'3 sets of 8–10, RPE 7'
			]);
			expect(squat!.detail).toEqual([
				'Back-off · 2 × 5 @ RPE 7 · 72 % of your week-1 estimate · Rest 2:00',
				'Rest 3:00',
				BASELINE_INSTRUCTION,
				'Record weight, reps and RPE for every set.'
			]);
			expect(bench!.detail).toEqual(['70 % of your measured 1RM', 'Rest 2:00']);
			expect(row!.detail).toEqual(['Rest 1:30', 'Tempo 2010']);
		});
	});

	it('a later week’s strength session is no baseline, and reads loads in the owner’s unit', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const { name, timeZone } = await getAthleteProfile(owner, { db });
			await saveBasics(owner, { name, weightUnit: 'lb', distanceUnit: 'km', timeZone }, { db });
			const data = shown(await load(db, owner, lineageOf(stored, 1, 'Full body')));
			expect(data).toMatchObject({
				date: '2026-11-16',
				today: MONDAY,
				when: 'Monday 16 November · Morning · four exercises · about 60 min',
				baseline: null,
				change: { title: 'Change Monday’s session' }
			});
			expect(data.exercises[1]!.sets[0]).toMatchObject({
				headline: '1 × 5 @ RPE 7.5',
				basis: '82.5 % of your week-1 estimate',
				instruction: null
			});
			// 72.5 % of 100 kg, in pounds to the nearest 5 lb plate.
			expect(data.exercises[2]!.sets[0]).toMatchObject({ load: '160 lb' });
			// No week-1 estimate yet: the squat's row says its fraction; an RPE-set lift, its RPE.
			expect(data.exercises.map((e) => e.line.load)).toEqual(['RPE 7', '82.5%', '160 lb', 'RPE 7']);
			expect(data.exercises[2]!.summary).toBe('3 sets of 5 at 160 lb, RPE 7.5');
		});
	});

	it('a run is its warm-up, grouped repeats and cool-down, with paces in the owner’s distance unit', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const { name, timeZone } = await getAthleteProfile(owner, { db });
			await saveBasics(owner, { name, weightUnit: 'kg', distanceUnit: 'mi', timeZone }, { db });
			const data = shown(await load(db, owner, lineageOf(stored, 0, 'Intervals')));
			expect(data).toMatchObject({
				when: 'Wednesday · Morning · about 45 min',
				kind: 'run',
				discipline: 'Intervals',
				tone: 'running',
				baseline: null,
				exercises: []
			});
			expect(data.steps).toEqual([
				{
					repeats: 1,
					headline: 'Warm-up 10:00',
					segments: [{ headline: 'Warm-up 10:00', pace: null, target: 'RPE 3' }]
				},
				{
					repeats: 6,
					headline: '6 × (Interval 400 m + Recovery 1:30)',
					segments: [
						{ headline: 'Interval 400 m', pace: '6:02–6:26 /mi', target: null },
						{ headline: 'Recovery 1:30', pace: null, target: 'RPE 2' }
					]
				},
				{
					repeats: 1,
					headline: 'Cool-down 10:00',
					segments: [{ headline: 'Cool-down 10:00', pace: null, target: 'Zone 2' }]
				}
			]);
			expect(data.rows).toEqual([
				{ label: 'Warm-up', value: '10 min', strong: false, detail: 'RPE 3' },
				{ label: 'Interval', value: '6 × 400 m', strong: true, detail: '6:02 to 6:26 per mi' },
				{ label: 'Between', value: '1:30', strong: false, detail: 'RPE 2' },
				{ label: 'Cool-down', value: '10 min', strong: false, detail: 'Zone 2' },
				{ label: 'Effort', value: 'Hard · RPE 7', strong: false, detail: null }
			]);
			expect(data.change).toMatchObject({
				title: 'Change Wednesday’s run',
				moveTitle: 'Move the run to',
				skipTitle: 'Skip Wednesday’s run',
				noDayLeft:
					'The other days have passed or are full. If you can’t run on Wednesday, skip it instead.'
			});
		});
	});

	it('a run reads its zones in bpm from the owner’s heart rates, and the zone alone once cleared', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const key = lineageOf(stored, 0, 'Intervals');
			const targets = async () =>
				shown(await load(db, owner, key)).steps.flatMap((s) => s.segments.map((w) => w.target));
			const heartRate = (hr: unknown) =>
				saveSpecifics(
					owner,
					{ running: { unit: 'km', races: [], heartRate: hr }, muayThai: null },
					{ db }
				);

			// Max 190 and resting 50: heart-rate reserve, zone 2 is 134–148.
			await heartRate({ max: 190, resting: 50, threshold: null });
			expect(await targets()).toEqual(['RPE 3', null, 'RPE 2', 'Zone 2 · 134–148 bpm']);
			// A threshold comes first: zone 2 is 85–90 % of 170.
			await heartRate({ max: 190, resting: 50, threshold: 170 });
			expect((await targets()).at(-1)).toBe('Zone 2 · 145–153 bpm');
			await heartRate(null);
			expect(await targets()).toEqual(['RPE 3', null, 'RPE 2', 'Zone 2']);
		});
	});

	it('a Muay Thai class is its evening, its duration, its target RPE and its metrics', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const data = shown(await load(db, owner, lineageOf(stored, 0, 'Muay Thai class')));
			expect(data).toMatchObject({
				when: 'Tuesday · Evening · 90 min',
				kind: 'other',
				discipline: 'Muay Thai · Class',
				tone: 'combat',
				exercises: [],
				steps: []
			});
			expect(data.details).toEqual({
				facts: [
					{ label: 'Duration', value: '90', unit: 'min', caption: null },
					{ label: 'Target RPE', value: '7', unit: null, caption: 'Hard' }
				],
				metrics: [
					{ label: 'Rounds', value: '6' },
					{ label: 'Round length', value: '3 min' },
					{ label: 'Sparring', value: 'No' },
					{ label: 'Focus', value: 'Teeps and checks' }
				]
			});
			expect(data.rows.map((r) => [r.label, r.value])).toEqual([
				['Effort', 'Hard · RPE 7'],
				['Rounds', '6'],
				['Round length', '3 min'],
				['Sparring', 'No'],
				['Focus', 'Teeps and checks']
			]);
			expect(data.change).toMatchObject({
				title: 'Change Tuesday’s class',
				noun: 'class',
				skipTitle: 'Skip Tuesday’s class'
			});
		});
	});

	it('?v=n reads an older version read-only; the current version, by number or not, is not older', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const key = lineageOf(stored, 0, 'Full body');
			await skipSession(owner, { sessionLineage: key }, { version: 1, today: MONDAY }, { db });

			const older = shown(await load(db, owner, key, '1'));
			expect(older).toMatchObject({
				status: 'planned',
				statusWords: null,
				older: { number: 1, inCurrent: true },
				when: 'Today · Morning · week 1 · about 60 min',
				change: null
			});
			for (const version of [null, '2']) {
				const current = shown(await load(db, owner, key, version));
				expect(current).toMatchObject({
					status: 'skipped',
					statusWords: 'Skipped',
					older: null
				});
			}
		});
	});

	it('offers Start workout, then Done · View to its newest workout once completed, none once skipped or older', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const session = stored.blocks[0]!.weeks[0]!.sessions.find((s) => s.title === 'Full body')!;
			expect(shown(await load(db, owner, session.lineage))).toMatchObject({
				status: 'planned',
				start: {
					id: 'start-workout',
					label: 'Start workout',
					href: `/workout?start=${session.lineage}`,
					icon: 'play'
				}
			});

			const planned = {
				sessionId: session.id,
				lineageId: session.lineage,
				programId: stored.programId
			};
			const { workoutId } = await logStrength(db, owner, { startedAt: NOW, planned }, []);
			const [row] = await db
				.select({ clientId: workouts.clientId })
				.from(workouts)
				.where(eq(workouts.id, workoutId));
			expect(shown(await load(db, owner, session.lineage))).toMatchObject({
				status: 'completed',
				start: {
					id: 'done-workout',
					label: 'Done · View',
					href: `/progress/workouts/${row!.clientId}`,
					icon: 'check'
				}
			});
			// Skipping the class makes version 2: the class offers nothing, nor does version 1.
			const muayThai = lineageOf(stored, 0, 'Muay Thai class');
			await skipSession(owner, { sessionLineage: muayThai }, { version: 1, today: MONDAY }, { db });
			expect(shown(await load(db, owner, muayThai)).start).toBeNull();
			expect(shown(await load(db, owner, session.lineage, '1')).start).toBeNull();
		});
	});

	it('a skipped session says its day and skipped, what it was in one row, and offers no Change', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const full = lineageOf(stored, 0, 'Full body');
			const thai = lineageOf(stored, 0, 'Muay Thai class');
			await skipSession(owner, { sessionLineage: full }, { version: 1, today: MONDAY }, { db });
			await skipSession(owner, { sessionLineage: thai }, { version: 2, today: MONDAY }, { db });

			expect(shown(await load(db, owner, full))).toMatchObject({
				when: 'Today · skipped',
				whenParts: [
					{ text: 'Today', status: false },
					{ text: 'skipped', status: true }
				],
				rows: [
					{
						label: 'It was',
						value: 'Morning · week 1 · about 60 min',
						strong: false,
						detail: null
					}
				],
				change: null
			});
			expect(shown(await load(db, owner, thai))).toMatchObject({
				when: 'Tuesday · skipped',
				rows: [{ label: 'It was', value: 'Evening · 90 min' }],
				change: null
			});
		});
	});

	it('a done session says how long its workout took, or done with no length, and offers no Change', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const session = stored.blocks[0]!.weeks[0]!.sessions.find((s) => s.title === 'Full body')!;
			const planned = {
				sessionId: session.id,
				lineageId: session.lineage,
				programId: stored.programId
			};
			await logStrength(db, owner, { startedAt: NOW, planned, durationSeconds: 3480 }, []);
			const done = shown(await load(db, owner, session.lineage));
			expect(done).toMatchObject({
				status: 'completed',
				when: 'Today · Morning · done in 58 min',
				whenParts: [
					{ text: 'Today', status: false },
					{ text: 'Morning', status: false },
					{ text: 'done in 58 min', status: true }
				],
				change: null
			});
			// Its rows still read as planned.
			expect(done.exercises[2]!.line).toEqual({ sets: '3 × 5', load: '70 kg', loadQuiet: false });

			const thai = stored.blocks[0]!.weeks[0]!.sessions.find((s) => s.title === 'Muay Thai class')!;
			const logged = { sessionId: thai.id, lineageId: thai.lineage, programId: stored.programId };
			await logStrength(db, owner, { startedAt: NOW, planned: logged, durationSeconds: null }, []);
			expect(shown(await load(db, owner, thai.lineage)).when).toBe('Tuesday · Evening · done');
		});
	});

	it('a malformed or unknown session or version is the 404 page', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const key = lineageOf(stored, 0, 'Full body');
			expect(await status(load(db, owner, crypto.randomUUID()))).toBe(404);
			expect(await status(load(db, owner, 'sample'))).toBe(404);
			for (const version of ['abc', '0', '-1', '1.5', '', ' 1', '2', '99999999999']) {
				expect({ version, status: await status(load(db, owner, key, version)) }).toEqual({
					version,
					status: 404
				});
			}
		});
	});

	it('fails soft when the database cannot be reached, and records the failure', async () => {
		const broken = unreachableDb();
		try {
			await withRollback(async (tx) => {
				const request = origin();
				const data = await loadSessionDetail(
					crypto.randomUUID(),
					{ key: crypto.randomUUID(), version: null, now: NOW, origin: request },
					{ db: broken.db, errorsDb: tx }
				);
				expect(data).toEqual({
					state: 'error',
					error: {
						title: 'Couldn’t load this session',
						description: 'Your plan is safe. Check your connection, then try again.'
					}
				});
				const recorded = await findErrorsByRequestId(request.requestId, { db: tx });
				expect(recorded).toHaveLength(1);
				expect(recorded[0]).toMatchObject({
					kind: 'load',
					status: 500,
					routeId: '/(app)/train/session/[key]',
					context: expect.objectContaining({ load: 'session' })
				});
			});
		} finally {
			await broken.close();
		}
	});

	it('carries its week as Train says it: this week, a later block’s week and the last one', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const full = lineageOf(stored, 0, 'Full body');
			const first = shown(await load(db, owner, full)).week;
			expect(first).toMatchObject({
				position: 'Week 1 of 5 · Baseline week',
				title: 'This week',
				status: 'Five sessions this week',
				previous: null,
				next: '/train?week=2'
			});
			expect(first!.lines.map((l) => [l.day, l.title])).toEqual([
				['Today', 'Full body'],
				['Tue', 'Muay Thai class'],
				['Wed', 'Intervals'],
				['Thu', 'Easy run'],
				['', 'Muay Thai class'],
				['Fri', 'Rest'],
				['Sat', 'Rest'],
				['Sun', 'Rest']
			]);
			expect(first!.lines[0]).toMatchObject({
				date: MONDAY,
				when: 'today',
				session: { lineage: full, status: 'planned' },
				end: { text: '60 min' }
			});
			// Week 2, the next block's first: next week, still to start.
			expect(shown(await load(db, owner, lineageOf(stored, 1, 'Intervals'))).week).toMatchObject({
				position: 'Week 2 of 5 · Accumulation',
				title: 'Next week',
				status: 'Starts Monday 16 November',
				previous: '/train?week=1',
				next: '/train?week=3'
			});
			// The program's last week: no way on from it.
			expect(shown(await load(db, owner, lineageOf(stored, 4, 'Easy run'))).week).toMatchObject({
				position: 'Week 5 of 5 · Accumulation',
				title: 'Week 5',
				status: 'Starts Monday 7 December',
				previous: '/train?week=4',
				next: null
			});
		});
	});

	it('marks what is done and skipped in its week and counts what is done; an older version has none', async () => {
		await withRollback(async (db) => {
			const { owner, stored } = await withProgram(db);
			const full = stored.blocks[0]!.weeks[0]!.sessions.find((s) => s.title === 'Full body')!;
			const planned = { sessionId: full.id, lineageId: full.lineage, programId: stored.programId };
			await logStrength(db, owner, { startedAt: NOW, planned }, []);
			const thai = lineageOf(stored, 0, 'Muay Thai class');
			await skipSession(owner, { sessionLineage: thai }, { version: 1, today: MONDAY }, { db });

			const intervals = lineageOf(stored, 0, 'Intervals');
			const week = shown(await load(db, owner, intervals)).week!;
			expect(week.status).toBe('One of five done');
			expect(week.lines.slice(0, 3).map((l) => [l.title, l.session?.status, l.end])).toEqual([
				['Full body', 'completed', { done: true }],
				['Muay Thai class', 'skipped', { text: 'Skipped' }],
				['Intervals', 'planned', { text: '45 min' }]
			]);
			// Version 1, read-only since the skip made version 2, has no week beside it.
			expect(shown(await load(db, owner, intervals, '1')).week).toBeNull();
		});
	});

	it('loads without its week when the week cannot be read, and records why', async () => {
		const broken = unreachableDb();
		try {
			await withRollback(async (db) => {
				const { owner, stored } = await withProgram(db);
				const request = origin();
				const data = shown(
					await loadSessionDetail(
						owner,
						{ key: lineageOf(stored, 0, 'Intervals'), version: null, now: NOW, origin: request },
						{ db, errorsDb: db, week: { db: broken.db } }
					)
				);
				expect(data.week).toBeNull();
				expect(data).toMatchObject({
					title: 'Intervals',
					when: 'Wednesday · Morning · about 45 min',
					change: { title: 'Change Wednesday’s run' }
				});
				const recorded = await findErrorsByRequestId(request.requestId, { db });
				expect(recorded).toHaveLength(1);
				expect(recorded[0]).toMatchObject({
					kind: 'load',
					status: 500,
					routeId: '/(app)/train/session/[key]',
					context: expect.objectContaining({ load: 'session-week' })
				});
			});
		} finally {
			await broken.close();
		}
	});

	it('reads its zones, edits, done workout and week together on the pool', async () => {
		await withCommitted(async (db) => {
			const { owner, stored } = await withProgram(db);
			const key = lineageOf(stored, 0, 'Intervals');
			const pool = watchPool();
			const data = await loadSessionDetail(owner, {
				key,
				version: null,
				now: NOW,
				origin: origin()
			}).finally(pool.stop);
			expect(shown(data).week).toMatchObject({ title: 'This week' });
			expect(pool.peak()).toBeGreaterThan(1);
		});
	});
});
