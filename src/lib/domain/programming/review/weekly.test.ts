import { describe, expect, it } from 'vitest';
import { addDays } from '../../calendar';
import type { IsoDate } from '../../calendar';
import type { WeighIn } from '../../analytics/weight';
import type { WeightGoal } from '../../analytics/weight-goal';
import type { RunFact } from '../../analytics/running';
import { fnv1a64 } from '../random';
import type { StrengthFact } from '../../analytics/strength';
import type { RecoveryEntry } from '../../analytics/workload';
import { catalogueByKey } from '../../exercises/index';
import type { SetPrescription } from '../../training/types';
import type { OtherSessionKind, SessionType } from '../../training/vocabulary';
import type { Discipline } from '../../profile/catalog';
import { CONCURRENT_RULES } from '../rules/concurrent';
import { RANK_WEIGHTS } from '../rules/priority';
import type { GoalPriority } from '../priority/weights';
import { demandOf, INTERFERENCE_RULES } from '../interference';
import { loadModel } from '../load/fatigue';
import { fromLogged } from '../load/from-facts';
import { SUMMARY_MAX } from './brief';
import type { ReviewEvaluation } from './evaluation';
import type { Finding } from './brief';
import { readSnapshot, SNAPSHOT_VERSION, weeklyReviewSnapshotSchema } from './snapshot';
import {
	avgRpeCall,
	composeWeeklyReview,
	performedSessions,
	scaledTargets,
	TRAILING_WEEKS
} from './weekly';
import type {
	PrescribedExercise,
	ReviewExercise,
	ReviewPlannedSession,
	ReviewWorkout,
	WeeklyReview,
	WeeklyReviewInput
} from './weekly';

/** The reviewed week: Monday 2 Nov to Sunday 8 Nov 2026, in Los Angeles. */
const MONDAY = '2026-11-02';
const day = (n: number) => addDays(MONDAY, n);
const TZ = 'America/Los_Angeles';
/** 10:00 in Los Angeles, plus `minutes`: the same calendar day there. */
const at = (date: IsoDate, minutes = 0) =>
	new Date(new Date(`${date}T18:00:00Z`).getTime() + minutes * 60_000);

const exercise = (key: string): ReviewExercise => {
	const entry = catalogueByKey.get(key)!;
	return { ...entry, name: entry.name };
};
const EXERCISES = new Map([
	['back_squat', exercise('back_squat')],
	['bench_press', exercise('bench_press')]
]);

const line = (sets: number, targetRpe: number): SetPrescription => ({
	role: 'working',
	sets,
	repsMin: 5,
	repsMax: 5,
	seconds: null,
	metres: null,
	targetRpe,
	loadKind: 'rpe_based',
	loadValue: null,
	loadUnit: null,
	loadBasis: null,
	reference1rm: null,
	reference1rmUnit: null,
	restSeconds: null,
	tempo: null,
	notes: null
});

interface Week {
	workouts: ReviewWorkout[];
	sets: StrengthFact[];
	runs: RunFact[];
	prescriptions: PrescribedExercise[];
	planned: ReviewPlannedSession[];
}

const empty = (): Week => ({ workouts: [], sets: [], runs: [], prescriptions: [], planned: [] });

function workout(
	w: Week,
	id: string,
	date: IsoDate,
	type: SessionType,
	more: Partial<ReviewWorkout> = {}
): ReviewWorkout {
	const row: ReviewWorkout = {
		id,
		// Distinct from the row id: a source ref names the workout by this one.
		clientId: `client-${id}`,
		title: id,
		sessionType: type,
		startedAt: at(date),
		durationSeconds: 3600,
		sessionRpe: 7,
		run: null,
		other: null,
		discipline: 'strength',
		plannedLineage: null,
		...more
	};
	w.workouts.push(row);
	return row;
}

/** A planned session on `date`, completed by a workout of the same id unless told otherwise. */
function plan(
	w: Week,
	id: string,
	date: IsoDate,
	type: SessionType,
	more: Partial<ReviewPlannedSession> = {}
) {
	w.planned.push({
		lineage: `lineage-${id}`,
		date,
		status: 'planned',
		movedFrom: null,
		discipline: 'strength',
		title: id,
		type,
		source: 'generator',
		plannedMetres: null,
		...more
	});
}

/** A strength workout of `exercise`: `sets` working sets of 5 at `kg` and `rpe`, planned at RPE `target`. */
function lift(
	w: Week,
	id: string,
	date: IsoDate,
	exerciseId: string,
	{ sets = 3, kg = 100, rpe = 8, target = 8 as number | null } = {}
) {
	const lineage = `lineage-${id}`;
	const pl = `${lineage}:${exerciseId}`;
	if (!w.workouts.some((o) => o.id === id))
		workout(w, id, date, 'strength', { plannedLineage: lineage });
	for (let i = 1; i <= sets; i += 1) {
		w.sets.push({
			id: `${id}:${exerciseId}:${i}`,
			workoutId: id,
			exercise: exerciseId,
			plannedLineage: target === null ? null : pl,
			setIndex: i,
			weight: kg,
			unit: 'kg',
			reps: 5,
			rpe,
			seconds: null,
			metres: null,
			assistance: null,
			missedReps: 0,
			isWarmup: false,
			isSkipped: false,
			isExtra: false,
			performedAt: at(date, i),
			deletedAt: null
		});
	}
	if (target !== null)
		w.prescriptions.push({
			lineage: pl,
			exerciseId,
			lines: [line(sets, target)],
			workoutId: id,
			day: date
		});
}

function run(w: Week, id: string, date: IsoDate, type: SessionType, km: number, minutes: number) {
	workout(w, id, date, type, {
		plannedLineage: `lineage-${id}`,
		discipline: 'running',
		sessionRpe: null,
		durationSeconds: minutes * 60,
		run: { durationSeconds: minutes * 60, rpe: 6 }
	});
	w.runs.push({
		workout: id,
		startedAt: at(date),
		sessionType: type,
		metres: km * 1000,
		seconds: minutes * 60,
		avgHr: null,
		rpe: 6,
		segments: []
	});
}

function thai(w: Week, id: string, date: IsoDate, kind: OtherSessionKind, rpe = 8) {
	workout(w, id, date, 'muay_thai', {
		plannedLineage: `lineage-${id}`,
		discipline: 'muay_thai',
		sessionRpe: rpe,
		other: {
			kind,
			durationMinutes: 60,
			rpe,
			metrics: [{ key: 'rounds', label: 'Rounds', unit: null, value: 6 }]
		}
	});
}

/** The usual week: squat and bench Monday and Friday, an easy run Wednesday, pads Saturday. */
function usualWeek(w: Week, monday: IsoDate, prefix: string) {
	lift(w, `${prefix}-mon`, monday, 'back_squat');
	lift(w, `${prefix}-mon`, monday, 'bench_press');
	run(w, `${prefix}-wed`, addDays(monday, 2), 'easy_run', 5, 30);
	lift(w, `${prefix}-fri`, addDays(monday, 4), 'back_squat');
	thai(w, `${prefix}-sat`, addDays(monday, 5), 'pad_work', 6);
}

/** The reviewed week planned and done as usual, with the eight weeks before it logged too. */
function history(): Week {
	const w = empty();
	for (let n = TRAILING_WEEKS; n >= 1; n -= 1) usualWeek(w, day(-7 * n), `w${n}`);
	usualWeek(w, MONDAY, 'this');
	plan(w, 'this-mon', MONDAY, 'strength');
	plan(w, 'this-wed', day(2), 'easy_run', { discipline: 'running', plannedMetres: 5000 });
	plan(w, 'this-fri', day(4), 'strength');
	plan(w, 'this-sat', day(5), 'muay_thai', { discipline: 'muay_thai' });
	return w;
}

function input(w: Week, more: Partial<WeeklyReviewInput> = {}): WeeklyReviewInput {
	return {
		weekStartsOn: MONDAY,
		today: day(8),
		timeZone: TZ,
		unit: 'kg',
		distanceUnit: 'km',
		week: { kind: 'accumulation', sessions: w.planned },
		next: { state: 'planned', kind: 'accumulation' },
		completedLineages: new Set(w.workouts.flatMap((o) => o.plannedLineage ?? [])),
		workouts: w.workouts,
		sets: w.sets,
		runs: w.runs,
		recovery: [],
		prescriptions: w.prescriptions,
		exercises: EXERCISES,
		targets: {
			band: { chest: [10, 20], quads: [10, 20] },
			volumeFactor: 1,
			planned: { chest: 6, quads: 12 },
			label: 'From your program'
		},
		digest: {
			facts: w.sets.map((s) => ({ kind: 'set', id: s.id, updatedAt: s.performedAt })),
			workouts: w.workouts.map((o) => ({ id: o.id, status: 'completed' }))
		},
		...more
	};
}

const find = (findings: Finding[], id: string) => findings.find((f) => f.id === id);
const ids = (findings: Finding[]) => findings.map((f) => f.id);

describe('composeWeeklyReview', () => {
	it('reviews a week with everything done', () => {
		const review = composeWeeklyReview(input(history()));
		expect(review.snapshot.adherence).toEqual({
			planned: 4,
			completed: 4,
			skipped: 0,
			missed: 0,
			pct: 100
		});
		const adherence = find(review.findings, 'adherence')!;
		expect(adherence.verdict).toEqual({ level: 'good', words: '4 of 4 sessions done · On plan' });
		expect(review.summary).toBe('4 of 4 sessions done.');
		expect(review.snapshot.noProposal).toBeNull();
		expect(ids(review.findings)).toEqual(
			expect.arrayContaining([
				'verdicts:e1rm:back_squat',
				'verdicts:tonnage',
				'verdicts:mileage',
				'rpe:average',
				'volume:tonnage',
				'volume:intensity',
				'volume:sets:quads',
				'running:mileage',
				'running:pace:easy_run',
				'muay_thai:load',
				'fatigue',
				'next'
			])
		);
		expect(find(review.findings, 'muay_thai:load')!.figures.map((f) => f.words)).toEqual([
			'1 session',
			'1\u00a0h',
			'360\u00a0AU',
			'6 rounds'
		]);
		// Hard sets against the week's range, in numbers the range bars draw.
		const quads = find(review.findings, 'volume:sets:quads')!.figures;
		expect(quads.map((f) => [f.label, f.value])).toEqual([
			['Done', expect.any(Number)],
			['Planned', 12],
			['Target low', 10],
			['Target high', 20]
		]);
		expect(find(review.findings, 'running:mileage')!.verdict).toEqual({
			level: 'good',
			words: '5\u00a0km of 5\u00a0km planned'
		});
		// The same load every week: steady, never a trend.
		expect(find(review.findings, 'verdicts:tonnage')!.verdict.level).toBe('neutral');
		expect(find(review.findings, 'verdicts:tonnage')!.window!.label).toBe(
			'Trend over the last 9 weeks'
		);
	});

	it('counts one skipped and one missed session', () => {
		const w = history();
		w.workouts = w.workouts.filter((o) => o.id !== 'this-wed' && o.id !== 'this-sat');
		w.runs = w.runs.filter((r) => r.workout !== 'this-wed');
		w.planned = w.planned.map((s) =>
			s.lineage === 'lineage-this-wed' ? { ...s, status: 'skipped' } : s
		);
		const review = composeWeeklyReview(input(w));
		expect(review.snapshot.adherence).toEqual({
			planned: 4,
			completed: 2,
			skipped: 1,
			missed: 1,
			pct: 50
		});
		expect(find(review.findings, 'adherence')!.verdict.level).toBe('low');
		expect(review.summary).toBe('2 of 4 sessions done.');
		expect(find(review.findings, 'running:mileage')!.verdict).toEqual({
			level: 'watch',
			words: '0\u00a0km of 5\u00a0km planned'
		});
	});

	it('finds bench pressed below its target RPE twice', () => {
		const w = history();
		const easy = { kg: 100, rpe: 6.5, target: 8 };
		w.sets = w.sets.filter((s) => !(s.exercise === 'bench_press' && s.workoutId.startsWith('w1-')));
		w.sets = w.sets.filter((s) => !(s.exercise === 'bench_press' && s.workoutId === 'this-mon'));
		w.prescriptions = w.prescriptions.filter(
			(p) => !(p.exerciseId === 'bench_press' && ['w1-mon', 'this-mon'].includes(p.workoutId))
		);
		lift(w, 'w1-mon', day(-7), 'bench_press', easy);
		lift(w, 'this-mon', MONDAY, 'bench_press', easy);
		const review = composeWeeklyReview(input(w));
		const bench = find(review.findings, 'rpe:bench_press')!;
		expect(bench.verdict).toEqual({
			level: 'watch',
			words: 'Felt about an RPE or more easier than prescribed in 2 of the last 3 sessions'
		});
		expect(bench.figures.map((f) => [f.label, f.value])).toEqual([
			['Mean deviation', -1.5],
			['Actual', 6.5],
			['Target', 8]
		]);
		// Refs name a workout by its client id, not the row id the facts join on.
		expect(bench.sources.map((s) => s.id)).toEqual([
			'client-this-mon',
			'client-w1-mon',
			'client-w2-mon'
		]);
		// The squat, on target every session, is not flagged.
		expect(find(review.findings, 'rpe:back_squat')!.verdict.level).toBe('good');
		// next week's rules read the same exposures, by day
		const benches = review.exposures.filter((e) => e.exerciseId === 'bench_press');
		expect(benches).toHaveLength(TRAILING_WEEKS + 1);
		expect(benches.at(-1)).toMatchObject({ day: MONDAY, meanRpeDeviation: -1.5 });
	});

	it('flags hard sparring the day before the long run, with its why', () => {
		const w = history();
		w.workouts = w.workouts.filter((o) => o.id !== 'this-sat');
		thai(w, 'this-sat', day(5), 'sparring');
		run(w, 'this-sun', day(6), 'long_run', 16, 100);
		const review = composeWeeklyReview(input(w));
		const conflicts = review.findings.filter((f) => f.section === 'conflicts');
		const sparring = conflicts.find((f) => f.sources.some((s) => s.id === 'client-this-sun'))!;
		expect(sparring).toMatchObject({
			label: INTERFERENCE_RULES.hard_days_apart.headline,
			window: { from: day(5), to: day(6), label: '2 days' },
			sources: [
				{ type: 'workout', id: 'client-this-sat', label: 'this-sat', date: day(5) },
				{ type: 'workout', id: 'client-this-sun', label: 'this-sun', date: day(6) }
			]
		});
		expect(sparring.verdict).toEqual({
			level: 'watch',
			words: `this-sat on Saturday, then this-sun on Sunday. ${INTERFERENCE_RULES.hard_days_apart.why}`
		});
		expect(review.summary).toContain(`${conflicts.length} conflicts`);
		// The usual week, pads at RPE 6 and no long run, has no conflict.
		const usual = composeWeeklyReview(input(history()));
		expect(usual.findings.filter((f) => f.section === 'conflicts')).toEqual([]);
	});

	it('reads poor recovery and a sharp rise in load as fatigue to watch', () => {
		const w = empty();
		// Four light weeks, then a heavy one: the acute:chronic ratio rises sharply.
		for (let n = 4; n >= 1; n -= 1)
			for (const offset of [0, 3])
				workout(w, `light-${n}-${offset}`, day(-7 * n + offset), 'conditioning', {
					discipline: 'athletic',
					durationSeconds: 1800,
					sessionRpe: 4
				});
		for (const offset of [3, 4, 5, 6])
			workout(w, `heavy-${offset}`, day(offset), 'conditioning', {
				discipline: 'athletic',
				durationSeconds: 5400,
				sessionRpe: 8
			});
		const note = (n: number, more: Partial<RecoveryEntry>): RecoveryEntry => ({
			id: `note-${n}`,
			notedOn: day(n),
			sleepHours: 7.5,
			soreness: 2,
			energy: 2,
			stress: 4,
			note: null,
			...more
		});
		const poor = [note(1, {}), note(4, {})];
		const review = composeWeeklyReview(input(w, { recovery: poor }));
		expect(review.snapshot.fatigue.level).toBe('watch');
		expect(review.snapshot.fatigue.reasons).toHaveLength(1);
		expect(review.snapshot.fatigue.reasons[0]).toMatch(/^Your load is rising sharply/);
		expect(find(review.findings, 'fatigue:acwr')!.verdict.words).toContain(
			'not an injury predictor'
		);
		expect(find(review.findings, 'recovery:energy')!.verdict.level).toBe('low');
		expect(find(review.findings, 'recovery:stress')!.verdict.level).toBe('low');
		expect(review.summary).toContain('Fatigue: watch');
		// Soreness as well is a second signal: high, with a deload to consider.
		const sore = composeWeeklyReview(
			input(w, { recovery: [note(1, { soreness: 4 }), note(4, { soreness: 4 })] })
		);
		expect(sore.snapshot.fatigue.level).toBe('high');
		expect(find(sore.findings, 'fatigue')!.verdict.words).toMatch(/A deload is worth considering$/);
	});

	it('says so when nothing was logged', () => {
		const w = history();
		w.workouts = w.workouts.filter((o) => !o.id.startsWith('this-'));
		w.sets = w.sets.filter((s) => !s.workoutId.startsWith('this-'));
		w.runs = w.runs.filter((r) => !r.workout.startsWith('this-'));
		w.prescriptions = w.prescriptions.filter((p) => !p.workoutId.startsWith('this-'));
		const review = composeWeeklyReview(input(w, { completedLineages: new Set() }));
		expect(review.snapshot.adherence).toMatchObject({ completed: 0, missed: 4, pct: 0 });
		expect(find(review.findings, 'adherence')!.verdict).toEqual({
			level: 'low',
			words: 'Nothing logged this week: 0 of 4 sessions done'
		});
		expect(review.summary).toBe('Nothing logged this week: 0 of 4 sessions done.');
		expect(ids(review.findings).filter((id) => id.startsWith('rpe:'))).toEqual([]);
	});

	it('establishes a baseline in a baseline week, with no verdicts', () => {
		const w = history();
		const review = composeWeeklyReview(
			input(w, { week: { kind: 'baseline', sessions: w.planned } })
		);
		const verdicts = review.findings.filter((f) => f.section === 'verdicts');
		expect(verdicts.map((f) => [f.id, f.label])).toEqual([
			['verdicts:baseline', 'Baseline established']
		]);
		expect(review.summary).toBe('4 of 4 sessions done. Baseline established.');
	});

	it('flags the block boundary when next week is in the outline', () => {
		const review = composeWeeklyReview(
			input(history(), { next: { state: 'outline', kind: null } })
		);
		expect(review.snapshot.next).toEqual({ weekStartsOn: day(7), state: 'outline', kind: null });
		expect(review.snapshot.noProposal).toBe('boundary');
		expect(find(review.findings, 'next')!.verdict.words).toBe(
			'Next week starts the next block of your outline: your cycle review plans it'
		);
		expect(review.summary).toBe('4 of 4 sessions done. Next week: your cycle review.');
	});

	it('is late once next week has ended', () => {
		const review = composeWeeklyReview(input(history(), { today: day(14) }));
		expect(review.snapshot.noProposal).toBe('late');
		expect(
			composeWeeklyReview(input(history(), { today: day(13) })).snapshot.noProposal
		).toBeNull();
	});

	it("judges a deload week's hard sets against the range × 0.6", () => {
		expect(scaledTargets({ chest: [10, 20] }, 0.6)).toEqual({ chest: [6, 12] });
		const w = history();
		w.sets = w.sets.filter((s) => !(s.exercise === 'bench_press' && s.workoutId === 'this-mon'));
		w.prescriptions = w.prescriptions.filter(
			(p) => !(p.exerciseId === 'bench_press' && p.workoutId === 'this-mon')
		);
		lift(w, 'this-mon', MONDAY, 'bench_press', { sets: 13 });
		const deload = (volumeFactor: number) =>
			find(
				composeWeeklyReview(
					input(w, {
						week: { kind: 'deload', sessions: w.planned },
						targets: { band: { chest: [10, 20] }, volumeFactor, planned: { chest: 6 }, label: '' }
					})
				).findings,
				'volume:sets:chest'
			)!;
		expect(deload(0.6)).toMatchObject({
			figures: [
				{ label: 'Done', value: 13 },
				{ label: 'Planned', value: 6 },
				{ label: 'Target low', value: 6 },
				{ label: 'Target high', value: 12 }
			],
			verdict: { level: 'watch', words: 'Above the target range: 6–12 (10–20 × 0.6)' }
		});
		// The same 13 sets in a normal week are within 10–20.
		expect(deload(1).verdict).toEqual({ level: 'good', words: 'Within the target range: 10–20' });
	});

	it("judges the average RPE by the plan's own cap where the plan sets the main lifts (m7r/06)", () => {
		const ask = (from: number, to: number) => `what the plan asks: an average of RPE ${from}–${to}`;
		// No cap, or one inside 7–8.5: M6's 6–8.5, in M6's words.
		expect(avgRpeCall(8.8, [])).toEqual({
			level: 'watch',
			words: 'Close to your limit on most sets'
		});
		expect(avgRpeCall(8.8, [8])).toEqual(avgRpeCall(8.8, []));
		expect(avgRpeCall(5.5, [])).toEqual({ level: 'low', words: 'Mostly easy sets' });
		expect(avgRpeCall(null, [9.5])).toBeNull();
		// A peak week planned to RPE 9.5, and a deload planned to 6.
		expect(avgRpeCall(8.8, [9.5])).toEqual({ level: 'good', words: `Within ${ask(6, 9.5)}` });
		expect(avgRpeCall(9.7, [9.5])).toEqual({ level: 'watch', words: `Above ${ask(6, 9.5)}` });
		expect(avgRpeCall(5.5, [6])).toEqual({ level: 'good', words: `Within ${ask(5, 8.5)}` });
		expect(avgRpeCall(4.5, [6])).toEqual({ level: 'low', words: `Below ${ask(5, 8.5)}` });
		// A block's weeks: from its lowest cap to its highest.
		expect(avgRpeCall(9, [6, 7.5, 9.5])).toEqual({ level: 'good', words: `Within ${ask(5, 9.5)}` });

		const w = history();
		const average = (rpeCap?: number | null) =>
			find(
				composeWeeklyReview(
					input(w, { week: { kind: 'accumulation', sessions: w.planned, rpeCap } })
				).findings,
				'rpe:average'
			)!;
		expect(average(null)).toEqual(average(undefined));
		expect(average(8)).toEqual(average(undefined));
		expect(average(10).verdict.words).toContain(ask(6, 10));
	});

	it('shows a planned group with nothing done and no stored band', () => {
		const w = history();
		w.sets = w.sets.filter((s) => !(s.exercise === 'bench_press' && s.workoutId === 'this-mon'));
		const targets = { band: null, volumeFactor: 1, planned: { chest: 6 }, label: 'From your plan' };
		const chest = find(composeWeeklyReview(input(w, { targets })).findings, 'volume:sets:chest');
		expect(chest).toMatchObject({
			figures: [
				{ label: 'Done', value: 0 },
				{ label: 'Planned', value: 6 }
			],
			verdict: { level: 'neutral', words: 'From your plan' }
		});
	});

	it('keeps a personal best set before the weeks read', () => {
		const w = history();
		w.sets = w.sets.filter((s) => !(s.exercise === 'bench_press' && s.workoutId === 'this-mon'));
		lift(w, 'this-mon', MONDAY, 'bench_press', { kg: 110 });
		const prs = (week: Week) =>
			ids(composeWeeklyReview(input(week)).findings).filter((id) => id.startsWith('prs:'));
		expect(prs(w).length).toBeGreaterThan(0);
		lift(w, 'old', day(-7 * (TRAILING_WEEKS + 2)), 'bench_press', { kg: 120 });
		expect(prs(w)).toEqual([]);
	});

	it("words a weight PR in the profile's units", () => {
		const w = history();
		w.sets = w.sets.filter((s) => !(s.exercise === 'bench_press' && s.workoutId === 'this-mon'));
		lift(w, 'this-mon', MONDAY, 'bench_press', { kg: 110 });
		const format = (metric: { unit: string }, value: number) => `${value} as ${metric.unit} in lb`;
		const prs = composeWeeklyReview(input(w, { format })).findings.filter(
			(f) => f.section === 'prs'
		);
		const weights = prs.flatMap((f) => f.figures).filter((f) => f.unit === 'kg');
		expect(weights.length).toBeGreaterThan(0);
		for (const f of weights) expect(f.words).toMatch(/^[\d.]+ as kg in lb$/);
	});

	it('gives a short summary, byte-identical for the same input in any order', () => {
		const w = history();
		thai(w, 'this-sat-2', day(5), 'sparring');
		run(w, 'this-sun', day(6), 'long_run', 16, 100);
		const once = composeWeeklyReview(input(w));
		const again = composeWeeklyReview(input(w));
		expect(JSON.stringify(again)).toBe(JSON.stringify(once));
		const reversed: Week = {
			workouts: [...w.workouts].reverse(),
			sets: [...w.sets].reverse(),
			runs: [...w.runs].reverse(),
			prescriptions: [...w.prescriptions].reverse(),
			planned: w.planned
		};
		expect(JSON.stringify(composeWeeklyReview(input(reversed)).snapshot)).toBe(
			JSON.stringify(once.snapshot)
		);
		expect(once.summary.length).toBeLessThanOrEqual(SUMMARY_MAX);
		expect(once.snapshot.brief.summary).toBe(once.summary);
		// A title the owner typed never pushes a finding past the brief's limits.
		const long = history();
		long.workouts = long.workouts.map((o) => ({ ...o, title: 'x'.repeat(500) }));
		const checked = weeklyReviewSnapshotSchema.safeParse(composeWeeklyReview(input(long)).snapshot);
		expect(checked.success).toBe(true);
	});

	it('produces a snapshot its schema accepts, for every week above', () => {
		const weeks = [
			input(history()),
			input(empty(), {
				week: { kind: null, sessions: [] },
				next: { state: 'unplanned', kind: null }
			}),
			input(history(), { week: { kind: 'baseline', sessions: history().planned } })
		];
		for (const week of weeks) {
			const { snapshot, summary, inputsDigest } = composeWeeklyReview(week);
			const read = readSnapshot({ snapshotVersion: SNAPSHOT_VERSION, snapshot, summary });
			expect(read).toEqual({ legacy: false, version: SNAPSHOT_VERSION, summary, snapshot });
			expect(snapshot.inputsDigest).toBe(inputsDigest);
		}
		const none = composeWeeklyReview(weeks[1]!);
		expect(none.snapshot.noProposal).toBe('no_program');
		expect(none.summary).toBe('Nothing planned or logged this week.');
	});
});

describe('composeWeeklyReview with body weight (the goals finding)', () => {
	/** A weigh-in on every day from `from` to `to`, at `value` kg. */
	const weighIns = (value: number, from: IsoDate, to: IsoDate): WeighIn[] => {
		const days: WeighIn[] = [];
		for (let d = from; d <= to; d = addDays(d, 1)) days.push({ measuredOn: d, value, unit: 'kg' });
		return days;
	};
	/** A loss from 84 kg on 1 October to 78 kg by 31 January: on the line at 82.13 kg on the Sunday. */
	const LOSS: WeightGoal = {
		unit: 'kg',
		startOn: '2026-10-01',
		startWeight: 84,
		targetOn: '2027-01-31',
		targetWeight: 78
	};
	const weighed = (entries: WeighIn[], goal: WeightGoal | null = LOSS) =>
		input(history(), { bodyWeight: { entries, goal, milestones: [], unit: 'kg' } });
	const bodyFinding = (review: WeeklyReview) => find(review.findings, 'goals:body_weight');
	/** The history week's review without body weight, as composed before it existed (fnv1a64 of its JSON; re-pinned when the refs began to name a workout by its client id). */
	const BEFORE_BODY_WEIGHT = 'dca1b7cf0e538b4a';

	it('says a steady weight on the goal line is on track, with its trend and no change', () => {
		const review = composeWeeklyReview(weighed(weighIns(82, '2026-10-01', day(6))));
		expect(bodyFinding(review)).toMatchObject({
			section: 'goals',
			verdict: { level: 'good', words: '0 kg this week · on track' },
			figures: [
				{ label: 'Trend', value: 82, unit: 'kg', kind: 'calculated', words: '82 kg' },
				{ label: 'Change', value: 0, unit: 'kg', kind: 'calculated', words: '0 kg' }
			]
		});
		expect(review.summary).toContain('Weight: 0 kg this week');
		expect(
			readSnapshot({
				snapshotVersion: SNAPSHOT_VERSION,
				snapshot: review.snapshot,
				summary: review.summary
			}).legacy
		).toBe(false);
	});

	it('says how far behind, and the weekly rate the goal needs', () => {
		const review = composeWeeklyReview(weighed(weighIns(84, '2026-10-01', day(6))));
		expect(bodyFinding(review)?.verdict).toEqual({
			level: 'watch',
			words: '1.9 kg behind · needs −0.5 kg/week'
		});
		expect(review.summary).toContain('Weight: 1.9 kg behind');
	});

	it('says how far ahead, and the weekly rate the goal needs', () => {
		const review = composeWeeklyReview(weighed(weighIns(80, '2026-10-01', day(6))));
		expect(bodyFinding(review)?.verdict).toEqual({
			level: 'good',
			words: '2.1 kg ahead · needs −0.2 kg/week'
		});
		expect(review.summary).toContain('Weight: 2.1 kg ahead');
	});

	it('in the goal’s final week names the target’s date and the distance left, never a rate a week', () => {
		const verdict = (targetOn: IsoDate, value = 84) =>
			bodyFinding(
				composeWeeklyReview(weighed(weighIns(value, '2026-10-01', day(6)), { ...LOSS, targetOn }))
			)?.verdict;
		// Three days after the Sunday: 6 kg in 3 days was once read as −14 kg/week.
		expect(verdict(day(9))).toEqual({
			level: 'watch',
			words: '5.6 kg behind · target on Wed 11 Nov, 6 kg to go'
		});
		expect(verdict(day(7))).toEqual({
			level: 'watch',
			words: '5.9 kg behind · target on Mon 9 Nov, 6 kg to go'
		});
		expect(verdict(day(6))).toEqual({
			level: 'watch',
			words: '6 kg behind · target on Sun 8 Nov, 6 kg to go'
		});
		// The trend is already past the target weight.
		expect(verdict(day(9), 77)).toEqual({
			level: 'good',
			words: '1.4 kg ahead · target reached'
		});
		// The target day was the Saturday: it has passed, so neither a rate nor days.
		expect(verdict(day(5))).toEqual({ level: 'watch', words: '6 kg behind' });
	});

	it('says a target the trend is already past is reached, never a rate back toward it', () => {
		const verdict = (goal: WeightGoal, value: number) =>
			bodyFinding(composeWeeklyReview(weighed(weighIns(value, '2026-10-01', day(6)), goal)))
				?.verdict;
		/** A gain from 72 kg to the same 78 kg. */
		const gain: WeightGoal = { ...LOSS, startWeight: 72 };
		// 30, 8 and 7 days from the Sunday to the target day: a week or more, when a rate is given.
		for (const left of [30, 8, 7]) {
			const targetOn = addDays(day(6), left);
			// 1 kg below a loss target, 1 kg above a gain target.
			for (const [goal, value] of [
				[{ ...LOSS, targetOn }, 77],
				[{ ...gain, targetOn }, 79]
			] as const) {
				const said = verdict(goal, value);
				expect(said?.level, `${left} days`).toBe('good');
				expect(said?.words, `${left} days`).toMatch(/^[\d.]+ kg ahead · target reached$/);
			}
		}
	});

	it('says a target the trend is a hair short of is reached, as the screen and the coach do (isReached)', () => {
		const verdict = (value: number) =>
			bodyFinding(composeWeeklyReview(weighed(weighIns(value, '2026-10-01', day(6)))))?.verdict;
		// 0.03 kg above a 78 kg loss target is 0.0 at one decimal: reached, with no rate and no date.
		expect(verdict(78.03)).toEqual({ level: 'good', words: '4.1 kg ahead · target reached' });
		// 0.1 kg short is not.
		expect(verdict(78.1)?.words).toContain(' · needs ');
		expect(verdict(78.1)?.words).not.toContain('reached');
	});

	it('says a maintain goal’s gap rounded up, as the screen does: 0.52 kg off the line is 0.6, never the tolerance', () => {
		const hold: WeightGoal = { ...LOSS, startWeight: 82, targetWeight: 82 };
		const verdict = (value: number) =>
			bodyFinding(composeWeeklyReview(weighed(weighIns(value, '2026-10-01', day(6)), hold)))
				?.verdict;
		expect(verdict(82.52)?.level).toBe('watch');
		expect(verdict(82.52)?.words).toMatch(/^0\.6 kg behind/);
		expect(verdict(81.48)?.words).toMatch(/^0\.6 kg behind/);
		// Within the tolerance it is on track, with no gap said.
		expect(verdict(82.5)?.words).toBe('0 kg this week · on track');
		// A loss goal still rounds to the nearest: its gap is a figure, not a tolerance's edge.
		expect(
			bodyFinding(composeWeeklyReview(weighed(weighIns(84.02, '2026-10-01', day(6)))))?.verdict
				.words
		).toMatch(/^1\.9 kg behind/);
	});

	it('says no verdict on a stale trend: the held number is not called ahead or behind', () => {
		// The last weigh-in is 14 days before the Sunday: the trend is held.
		const review = composeWeeklyReview(weighed(weighIns(84, '2026-10-01', day(-8))));
		expect(bodyFinding(review)?.verdict).toEqual({
			level: 'not_enough_data',
			words: 'No weigh-in in the last 7 days'
		});
	});

	it('reads the change as the trend on this Sunday less the trend on the Sunday before', () => {
		// The trend holds 84 to 1 November, then moves a tenth of each day's gap to 82: 82 + 2 × 0.9^7.
		const entries = [...weighIns(84, '2026-10-01', day(-1)), ...weighIns(82, day(0), day(6))];
		const finding = bodyFinding(composeWeeklyReview(weighed(entries)));
		expect(finding?.figures[0]).toMatchObject({ label: 'Trend', words: '83 kg' });
		expect(finding?.figures[0]?.value).toBeCloseTo(82.96, 2);
		expect(finding?.figures[1]).toMatchObject({ label: 'Change', value: -1.04, words: '−1 kg' });
	});

	it('is neutral with no goal, and names no weight in the summary', () => {
		const review = composeWeeklyReview(weighed(weighIns(82, '2026-10-01', day(6)), null));
		expect(bodyFinding(review)?.verdict).toEqual({
			level: 'neutral',
			words: '0 kg this week · no goal set'
		});
		expect(review.summary).not.toContain('Weight');
	});

	it('says there is not enough data with no weigh-ins, whatever the goal', () => {
		const review = composeWeeklyReview(weighed([]));
		expect(bodyFinding(review)).toMatchObject({
			verdict: { level: 'not_enough_data', words: 'No weigh-ins yet' },
			figures: [
				{ label: 'Trend', value: null, words: 'No data' },
				{ label: 'Change', value: null, words: 'No data' }
			]
		});
		expect(review.summary).toContain('Weight: No weigh-ins yet');
	});

	it('reads a goal that starts after the week as no goal for it', () => {
		const later = { ...LOSS, startOn: '2026-11-10' as IsoDate };
		const review = composeWeeklyReview(weighed(weighIns(84, '2026-10-01', day(6)), later));
		expect(bodyFinding(review)?.verdict).toEqual({
			level: 'neutral',
			words: '0 kg this week · no goal set'
		});
		expect(review.summary).not.toContain('Weight');
	});

	it('has no finding with no weigh-ins and no goal, so the review is as it was', () => {
		const review = composeWeeklyReview(weighed([], null));
		expect(bodyFinding(review)).toBeUndefined();
		expect(review.summary).not.toContain('Weight');
		expect(fnv1a64(JSON.stringify(review))).toBe(BEFORE_BODY_WEIGHT);
	});

	it('names the weight on track in the summary, beside its change', () => {
		const review = composeWeeklyReview(weighed(weighIns(82, '2026-10-01', day(6))));
		expect(review.summary).toContain('Weight: 0 kg this week, on track');
	});

	it('reads no change, and says the weight is not measured, when the last weigh-in is 8 days before the Sunday', () => {
		const review = composeWeeklyReview(weighed(weighIns(82, '2026-10-01', addDays(day(6), -8))));
		expect(bodyFinding(review)).toMatchObject({
			verdict: { level: 'not_enough_data', words: 'No weigh-in in the last 7 days' },
			figures: [
				{ label: 'Trend', value: 82, words: '82 kg' },
				{ label: 'Change', value: null, words: 'No data' }
			]
		});
		expect(review.summary).toContain('Weight: No weigh-in in the last 7 days');
	});

	it('still measures the weight when the last weigh-in is 7 days before the Sunday', () => {
		const review = composeWeeklyReview(weighed(weighIns(82, '2026-10-01', addDays(day(6), -7))));
		expect(bodyFinding(review)).toMatchObject({
			verdict: { level: 'good', words: '0 kg this week · on track' },
			figures: [
				{ label: 'Trend', value: 82, words: '82 kg' },
				{ label: 'Change', value: 0, words: '0 kg' }
			]
		});
	});

	it('signs a gain with a plus, as it signs a loss with a minus', () => {
		// The trend rises from 80 kg to about 81 kg over the week: a gain of about 1 kg.
		const entries = [...weighIns(80, '2026-10-01', day(-1)), ...weighIns(82, day(0), day(6))];
		const finding = bodyFinding(composeWeeklyReview(weighed(entries)));
		expect(finding?.figures[1]).toMatchObject({ label: 'Change', words: '+1 kg' });
	});

	it('reads a pound owner in pounds, with the figures in kilograms', () => {
		// The goal is 190 lb on 1 October to 170 lb by 31 January: 183.8 lb on the line on the Sunday.
		const LB_GOAL: WeightGoal = {
			unit: 'lb',
			startOn: '2026-10-01',
			startWeight: 190,
			targetOn: '2027-01-31',
			targetWeight: 170
		};
		const entries = weighIns(184, '2026-10-01', day(6)).map((e) => ({ ...e, unit: 'lb' as const }));
		const review = composeWeeklyReview(
			input(history(), { bodyWeight: { entries, goal: LB_GOAL, milestones: [], unit: 'lb' } })
		);
		const finding = bodyFinding(review);
		expect(finding).toMatchObject({
			verdict: { level: 'good', words: '0 lb this week · on track' },
			figures: [
				{ label: 'Trend', value: 83.46, unit: 'kg', words: '184 lb' },
				{ label: 'Change', value: 0, unit: 'kg', words: '0 lb' }
			]
		});
		expect(finding?.verdict.words).not.toContain('kg');
		expect(review.summary).toContain('Weight: 0 lb this week, on track');
	});

	it('leaves a review without body weight as it was, byte for byte', () => {
		const review = composeWeeklyReview(input(history()));
		expect(fnv1a64(JSON.stringify(review))).toBe(BEFORE_BODY_WEIGHT);
		expect(ids(review.findings)).not.toContain('goals:body_weight');
		expect(review.summary).not.toContain('Weight');
	});
});

/**
 * M7's evaluation over `w` as the review service builds it: the load model from 42 days before the
 * week through its Sunday, on the logged sessions (nothing planned: the logs judge each system).
 */
function evaluation(w: Week, more: Partial<ReviewEvaluation> = {}): ReviewEvaluation {
	const from = day(-42);
	const traitsOf = (ref: { key: string } | { customId: string }) =>
		'key' in ref ? EXERCISES.get(ref.key) : undefined;
	const facts = { workouts: w.workouts, sets: w.sets, runs: w.runs, timeZone: TZ };
	const logged = fromLogged(facts, traitsOf).filter((l) => l.date >= from);
	const days = loadModel({ planned: [], logged, from, to: day(6), today: day(8), traitsOf });
	return {
		load: { from, days, planned: [], logged },
		priorities: [],
		weekKind: 'accumulation',
		events: [],
		...more
	};
}

/** The usual history, with Monday's lifts moved to Tuesday heavy, after hard sparring Monday. */
function sparredThenSquatted(): Week {
	const w = history();
	const lifted = new Set(['this-mon']);
	w.workouts = w.workouts.filter((o) => !lifted.has(o.id));
	w.sets = w.sets.filter((s) => !lifted.has(s.workoutId));
	w.prescriptions = w.prescriptions.filter((p) => !lifted.has(p.workoutId));
	workout(w, 'this-spar', MONDAY, 'muay_thai', {
		discipline: 'muay_thai',
		durationSeconds: 7200,
		sessionRpe: 9.5,
		other: { kind: 'sparring', durationMinutes: 120, rpe: 9.5, metrics: [] }
	});
	lift(w, 'this-tue', day(1), 'back_squat', { sets: 5, kg: 140, rpe: 9, target: 8 });
	return w;
}

/** A goal's priority at `rank` (0 leads), with its rank weight. */
const goal = (title: string, disciplines: Discipline[], rank: number): GoalPriority => ({
	goalId: title.toLowerCase().replaceAll(' ', '-'),
	title,
	disciplines,
	priority: rank + 1,
	rank,
	weight: RANK_WEIGHTS[rank]!,
	mode: rank === 0 ? 'primary' : 'secondary',
	why: `${title} is in place ${rank + 1}.`,
	eventKind: null,
	eventDate: null,
	weeksToEvent: null,
	inWindow: false,
	rule: 'priority.rank_weights'
});

const conflictsOf = (findings: Finding[]) => findings.filter((f) => f.section === 'conflicts');

describe("composeWeeklyReview with M7's evaluation", () => {
	it('lists residual fatigue: hard sparring logged Monday, then heavy squats Tuesday, with its why', () => {
		const w = sparredThenSquatted();
		const review = composeWeeklyReview(input(w, { evaluation: evaluation(w) }));
		const residual = conflictsOf(review.findings).find((f) =>
			f.id.endsWith(':concurrent.residual_fatigue_before_hard')
		)!;
		expect(residual).toMatchObject({
			label: CONCURRENT_RULES.residual_fatigue_before_hard.headline,
			window: { from: MONDAY, to: day(1), label: '2 days' },
			sources: [
				{ type: 'workout', id: 'client-this-spar', date: MONDAY },
				{ type: 'workout', id: 'client-this-tue', date: day(1) }
			]
		});
		expect(residual.verdict.level).toBe('watch');
		expect(residual.verdict.words).toMatch(/^this-spar on Monday, then this-tue on Tuesday, with /);
		expect(residual.verdict.words).toContain(CONCURRENT_RULES.residual_fatigue_before_hard.why);
		// checkWeek alone does not see it: the sparring left no M3 rule broken on Tuesday.
		const m3 = composeWeeklyReview(input(w));
		expect(conflictsOf(m3.findings).map((f) => f.label)).not.toContain(residual.label);
	});

	it('lists every conflict checkWeek lists, as M6 stored it: a superset', () => {
		const w = history();
		w.workouts = w.workouts.filter((o) => o.id !== 'this-sat');
		thai(w, 'this-sat', day(5), 'sparring');
		run(w, 'this-sun', day(6), 'long_run', 16, 100);
		// Heavy squats, then hard sparring that evening: M3's same-day order, which evaluateWeek
		// leaves to priorities (none ranked here).
		const sameDay = history();
		lift(sameDay, 'this-mon', MONDAY, 'back_squat', { sets: 5, kg: 140, rpe: 9, target: 8 });
		thai(sameDay, 'this-mon-spar', MONDAY, 'sparring', 9);
		sameDay.workouts.at(-1)!.startedAt = at(MONDAY, 240);
		const sameDayM6 = conflictsOf(composeWeeklyReview(input(sameDay)).findings);
		expect(sameDayM6.map((f) => f.id.split(':').at(-1))).toContain('same_day_order');
		for (const week of [w, sparredThenSquatted(), sameDay]) {
			const m6 = conflictsOf(composeWeeklyReview(input(week)).findings);
			const m7 = conflictsOf(
				composeWeeklyReview(input(week, { evaluation: evaluation(week) })).findings
			);
			const entry = (f: Finding) => ({
				rule: f.id.split(':').at(-1),
				label: f.label,
				verdict: f.verdict,
				window: f.window,
				sources: f.sources
			});
			expect(m6.length).toBeGreaterThan(0);
			expect(m7.map(entry)).toEqual(expect.arrayContaining(m6.map(entry)));
		}
	});

	it('leaves M3’s same-day order to the priorities when they rank the pair', () => {
		const sameDay = history();
		lift(sameDay, 'this-mon', MONDAY, 'back_squat', { sets: 5, kg: 140, rpe: 9, target: 8 });
		thai(sameDay, 'this-mon-spar', MONDAY, 'sparring', 9);
		sameDay.workouts.at(-1)!.startedAt = at(MONDAY, 240);
		const rules = (priorities: GoalPriority[]) =>
			conflictsOf(
				composeWeeklyReview(input(sameDay, { evaluation: evaluation(sameDay, { priorities }) }))
					.findings
			).map((f) => f.id.split(':').at(-1));
		// Strength ranked first, squats first: the owner's order, so the day is clean.
		const strength = rules([
			goal('Get stronger', ['strength'], 0),
			goal('Fight', ['muay_thai'], 1)
		]);
		expect(strength).not.toContain('same_day_order');
		expect(strength).not.toContain('concurrent.same_day_priority_order');
		// Combat ranked first: listed once, by the priorities.
		const combat = rules([goal('Fight', ['muay_thai'], 0), goal('Get stronger', ['strength'], 1)]);
		expect(combat).not.toContain('same_day_order');
		expect(combat).toContain('concurrent.same_day_priority_order');
	});

	it('gives the same bytes for the same input, and M6’s bytes without the evaluation', () => {
		const w = sparredThenSquatted();
		const once = composeWeeklyReview(input(w, { evaluation: evaluation(w) }));
		const again = composeWeeklyReview(input(w, { evaluation: evaluation(w) }));
		expect(JSON.stringify(again)).toBe(JSON.stringify(once));
		expect(once.summary).toMatch(/\d conflicts?/);
		// Without it the review is M6's, conflicts by checkWeek alone.
		const m6 = composeWeeklyReview(input(w));
		expect(JSON.stringify(composeWeeklyReview(input(w)))).toBe(JSON.stringify(m6));
		expect(conflictsOf(m6.findings).every((f) => !f.id.includes('concurrent.'))).toBe(true);
	});
});

describe('performedSessions', () => {
	it('reads a performed week as the interference rules read a plan', () => {
		const w = empty();
		lift(w, 'squat', MONDAY, 'back_squat', { rpe: 8.5 });
		thai(w, 'spar', MONDAY, 'sparring', 9);
		w.workouts[1]!.startedAt = at(MONDAY, 120);
		run(w, 'long', day(1), 'long_run', 16, 100);
		plan(w, 'squat', MONDAY, 'strength', { source: 'commitment' });
		const dated = w.workouts.map((o) => ({ ...o, date: o.startedAt.toISOString().slice(0, 10) }));
		const [squat, spar, long] = performedSessions(dated, w.sets, w.runs, w.planned);
		expect(squat).toMatchObject({
			id: 'squat',
			kind: 'strength',
			date: MONDAY,
			orderInDay: 1,
			intensity: 'hard',
			source: 'commitment',
			estMinutes: 60
		});
		expect(spar).toMatchObject({
			kind: 'other',
			details: { kind: 'sparring' },
			orderInDay: 2,
			intensity: 'very_hard',
			source: 'generator'
		});
		expect(long).toMatchObject({ kind: 'run', type: 'long_run', estMinutes: 100, segments: [] });
		// Squats at RPE 8.5 are heavy lower body; sparring is hard combat; 100 minutes is a long run.
		expect(demandOf(squat!).heavyLower).toBe(true);
		expect(demandOf(spar!).hardCombat).toBe(true);
		expect(demandOf(long!).longRun).toBe(true);
	});
});
