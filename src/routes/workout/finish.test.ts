import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { workoutDayKits } from '../../../tests/fixtures/workout-day';
import { createStore, type WorkoutStore } from '#lib/client/workout/store.ts';
import { estimateOneRepMax } from '#lib/domain/e1rm.ts';
import { sessionLoad } from '#lib/domain/load.ts';
import { formatWeight, roundEstimate } from '#lib/domain/units.ts';
import { createMutation } from '#lib/domain/workout/index.ts';
import type { CustomMetric } from '#lib/domain/training/types.ts';
import type { RunSegmentKind } from '#lib/domain/training/vocabulary.ts';
import type {
	LoggedSet,
	Mutation,
	OtherKit,
	RunKit,
	SyncResult,
	WorkoutFields
} from '#lib/domain/workout/index.ts';
import { project, replay, type AnyTable } from '#lib/domain/workout/project.ts';
import { initialDevice } from '#lib/domain/workout/reducers/device.ts';
import { otherTable } from '#lib/domain/workout/reducers/other.ts';
import { runTable } from '#lib/domain/workout/reducers/run.ts';
import { strengthTable } from '#lib/domain/workout/reducers/tables.ts';
import { FINISHED_WORDS } from '#lib/ui/workout/set-screen-words.ts';
import {
	averageEffort,
	durationHint,
	estimateWords,
	fieldMinutes,
	fieldsShowError,
	finishedLine,
	finishFacts,
	FINISH_SYNC_WAIT_MS,
	finishMutation,
	finishRpe,
	finishStart,
	finishValues,
	finishWorkout,
	hintFor,
	intervalPace,
	openSegments,
	openSegmentsLine,
	openSets,
	openWorkingSets,
	otherFacts,
	recordLine,
	recordOf,
	recordSentence,
	RUN_EFFORT_LEGEND,
	runFacts,
	summaryOf,
	summaryWords,
	valuesOf,
	type FinishedFrom
} from './finish';

const KIT = workoutDayKits({ date: '2026-11-06' }).strength;
const W = '00000000-0000-4000-8000-0000000000f1';
const T0 = Date.parse('2026-11-06T18:00:00.000Z');
let ids = 0;
const fresh = () => `00000000-0000-4000-8000-${String(++ids).padStart(12, '0')}`;
const at = (minutes = 0) => new Date(T0 + minutes * 60_000).toISOString();

const start = createMutation(
	'workout.start',
	{
		workoutId: W,
		at: at(),
		payload: {
			kind: 'strength',
			title: KIT.title,
			sessionType: KIT.sessionType,
			discipline: KIT.discipline,
			plannedSessionId: KIT.plannedSessionId,
			plannedLineage: KIT.plannedLineage,
			programId: KIT.programId
		}
	},
	fresh
);

const NONE: LoggedSet = {
	reps: null,
	seconds: null,
	metres: null,
	weight: null,
	assistance: null,
	unit: 'kg',
	rpe: null,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
};

/** A set of the exercise at `position` in the fixture: the squat, the pull-up, the plank… */
function log(position: number, setIndex: number, values: Partial<LoggedSet>) {
	const slot = KIT.exercises[position - 1]!;
	return createMutation(
		'set.log',
		{
			workoutId: W,
			at: at(setIndex),
			payload: {
				position,
				plannedLineage: slot.plannedLineage,
				setIndex,
				exerciseId: slot.exercise.id,
				...NONE,
				...values
			}
		},
		fresh
	);
}

/** The view after `pending`, its stopwatch started at T0 and running. */
const viewOf = (pending: Mutation[]) =>
	project(strengthTable, {
		workoutId: W,
		kit: KIT,
		canonical: null,
		pending: [start, ...pending],
		device: {
			...initialDevice(),
			stopwatch: { startedAt: T0, accumulatedMs: 0, runningSince: T0 }
		}
	})!;

describe('finishing a workout', () => {
	it('counts the planned sets still open, every exercise’s', () => {
		const planned = KIT.exercises.reduce((n, e) => n + e.sets.length, 0);
		expect(openSets(viewOf([]))).toBe(planned);
		expect(
			openSets(
				viewOf([log(1, 1, { reps: 5, weight: 100, rpe: 8 }), log(1, 2, { reps: 5, weight: 95 })])
			)
		).toBe(planned - 2);
	});

	it('starts from the stopwatch’s duration, and carries the session RPE and notes in the finish', () => {
		const view = viewOf([]);
		expect(finishValues(view, T0 + 52 * 60_000 + 20_400)).toEqual({
			durationSeconds: 52 * 60 + 20,
			sessionRpe: null,
			notes: null
		});
		const finish = finishMutation(
			W,
			{ durationSeconds: 3120, sessionRpe: 8, notes: '  Felt strong \n' },
			T0
		);
		expect(finish).toMatchObject({
			v: 1,
			type: 'workout.finish',
			workoutId: W,
			entityId: W,
			at: at(),
			payload: { durationSeconds: 3120, sessionRpe: 8, notes: 'Felt strong' }
		});
		expect(finish.id).not.toBe(W);
		expect(
			finishMutation(W, { durationSeconds: 60, sessionRpe: null, notes: '   ' }, T0).payload.notes
		).toBeNull();
	});

	it('opens a refused finish with its own values over the workout’s', () => {
		const refused = createMutation(
			'workout.finish',
			{ workoutId: W, at: at(60), payload: { sessionRpe: 11, notes: 'Heavy' } },
			fresh
		);
		expect(valuesOf(refused, viewOf([]), T0 + 30 * 60_000)).toEqual({
			durationSeconds: 1800,
			sessionRpe: 11,
			notes: 'Heavy'
		});
	});
});

const KITS = workoutDayKits({ date: '2026-11-06' });

/** A run's or a class's workout.start at T0. */
const sessionStart = (kit: OtherKit | RunKit) =>
	createMutation(
		'workout.start',
		{
			workoutId: W,
			at: at(),
			payload: {
				kind: kit.kind,
				title: kit.title,
				sessionType: kit.sessionType,
				discipline: kit.discipline,
				plannedSessionId: kit.plannedSessionId,
				plannedLineage: kit.plannedLineage,
				programId: kit.programId
			}
		},
		fresh
	);

/** The class logged as the session page saves it: 90 minutes at RPE 7, say. */
const classLog = (durationMinutes: number) =>
	createMutation(
		'other.log',
		{
			workoutId: W,
			at: at(1),
			payload: { kind: 'class', durationMinutes, rpe: 7, metrics: [], notes: null }
		},
		fresh
	);

/** A run's segment and the run's totals, as the run screen sends them. */
const segmentLog = (position: number, distanceMetres: number, durationSeconds: number) =>
	createMutation(
		'run.segment',
		{
			workoutId: W,
			at: at(1),
			payload: { position, kind: 'easy', distanceMetres, durationSeconds, avgHr: null, rpe: null }
		},
		fresh
	);
const runTotalsLog = (distanceMetres: number, durationSeconds: number) =>
	createMutation(
		'run.log',
		{ workoutId: W, at: at(1), payload: { distanceMetres, durationSeconds, avgHr: null } },
		fresh
	);

/** A run's or a class's view after `pending`, its stopwatch started at T0 and running. */
function sessionView(kit: OtherKit | RunKit, pending: Mutation[]) {
	const table: AnyTable = kit.kind === 'run' ? runTable : otherTable;
	return project(table, {
		workoutId: W,
		kit,
		canonical: null,
		pending: [sessionStart(kit), ...pending],
		device: {
			...initialDevice(),
			stopwatch: { startedAt: T0, accumulatedMs: 0, runningSince: T0 }
		}
	})!;
}

describe('the duration of a session logged after it was done', () => {
	const STOPWATCH = 'From the stopwatch, pauses left out';
	const LOGGED = 'From the time you logged';

	it('starts a class finished a minute after Start from its 90 minutes, and says so', () => {
		const view = sessionView(KITS.other, [classLog(90)]);
		const now = T0 + 60_000;
		const values = finishValues(view, now);
		expect(values).toEqual({ durationSeconds: 5400, sessionRpe: 7, notes: null });
		expect(durationHint(view, now)).toBe(LOGGED);
		// The summary's Duration line reads the field's value, and agrees with the class's minutes.
		const words = summaryWords({
			...summaryOf(view, now),
			durationSeconds: values.durationSeconds
		});
		expect(words.stats).toEqual([
			{ label: 'Duration', value: '1 h 30 min' },
			{ label: 'Class', value: '90 min' }
		]);
	});

	it('starts a run from its segments’ 36 minutes, added', () => {
		const view = sessionView(KITS.run, [
			segmentLog(1, 1800, 600),
			segmentLog(2, 2000, 600),
			segmentLog(3, 2400, 960),
			runTotalsLog(6200, 2160)
		]);
		const now = T0 + 2 * 60_000;
		expect(finishValues(view, now).durationSeconds).toBe(36 * 60);
		expect(durationHint(view, now)).toBe(LOGGED);
	});

	it('keeps the stopwatch, and its words, when it ran at least the time logged', () => {
		const view = sessionView(KITS.other, [classLog(90)]);
		expect(finishValues(view, T0 + 90 * 60_000).durationSeconds).toBe(5400);
		expect(durationHint(view, T0 + 90 * 60_000)).toBe(STOPWATCH);
		expect(finishValues(view, T0 + 95 * 60_000).durationSeconds).toBe(95 * 60);
		expect(durationHint(view, T0 + 95 * 60_000)).toBe(STOPWATCH);
		// Nothing logged in a strength workout: the stopwatch.
		expect(durationHint(viewOf([]), T0 + 52 * 60_000)).toBe(STOPWATCH);
	});

	it('starts at no less than the field’s minute, so the Duration line and the field agree', () => {
		const view = viewOf([]);
		const now = T0 + 20_000;
		const values = finishValues(view, now);
		expect(values.durationSeconds).toBe(60);
		const words = summaryWords({
			...summaryOf(view, now),
			durationSeconds: values.durationSeconds
		});
		expect(words.stats[0]).toEqual({ label: 'Duration', value: '1 min' });
	});
});

/** A run's or a class's view on a device whose stopwatch never started: the second device. */
function elsewhereView(kit: OtherKit | RunKit, pending: Mutation[]) {
	const table: AnyTable = kit.kind === 'run' ? runTable : otherTable;
	return project(table, {
		workoutId: W,
		kit,
		canonical: null,
		pending: [sessionStart(kit), ...pending]
	})!;
}

/** The owner's workout.update or a refused workout.finish, carrying `payload`. */
const workoutChange = (
	type: 'workout.update' | 'workout.finish',
	payload: Partial<WorkoutFields>
) => createMutation(type, { workoutId: W, at: at(2), payload }, fresh);

const STOPWATCH = 'From the stopwatch, pauses left out';
const LOGGED = 'From the time you logged';

describe('the duration on a device with no stopwatch: a session finished where it was not started', () => {
	const now = T0 + 60_000;

	it('starts a class logged as 90 minutes on the phone from its 90 minutes on the desktop, and says so', () => {
		const view = elsewhereView(KITS.other, [classLog(90)]);
		const values = finishValues(view, now);
		expect(values).toEqual({ durationSeconds: 5400, sessionRpe: 7, notes: null });
		expect(durationHint(view, now)).toBe(LOGGED);
		const words = summaryWords({
			...summaryOf(view, now),
			durationSeconds: values.durationSeconds
		});
		expect(words.stats).toEqual([
			{ label: 'Duration', value: '1 h 30 min' },
			{ label: 'Class', value: '90 min' }
		]);
	});

	it('starts a run from its segments’ 36 minutes, added', () => {
		const view = elsewhereView(KITS.run, [
			segmentLog(1, 1800, 600),
			segmentLog(2, 2000, 600),
			segmentLog(3, 2400, 960)
		]);
		expect(finishValues(view, now).durationSeconds).toBe(36 * 60);
		expect(durationHint(view, now)).toBe(LOGGED);
	});

	it('has no figure and names no source when nothing was logged either', () => {
		for (const view of [elsewhereView(KITS.other, []), elsewhereView(KITS.run, [])]) {
			expect(finishValues(view, now).durationSeconds).toBeNull();
			expect(durationHint(view, now)).toBeUndefined();
			expect(finishStart(undefined, view, now)).toEqual({
				values: { durationSeconds: null, sessionRpe: null, notes: null }
			});
		}
	});
});

describe('the duration’s hint names the source of the figure the field holds', () => {
	const now = T0 + 60_000;

	it('names the stopwatch or the time logged, and nothing for a duration already recorded', () => {
		// 45 minutes set before Finish: the field shows them as recorded, from neither.
		const recorded = sessionView(KITS.other, [
			classLog(90),
			workoutChange('workout.update', { durationSeconds: 2700 })
		]);
		expect(finishValues(recorded, now).durationSeconds).toBe(2700);
		expect(durationHint(recorded, now)).toBeUndefined();
		expect(finishStart(undefined, recorded, now).hint).toBeUndefined();

		expect(finishStart(undefined, viewOf([]), T0 + 52 * 60_000).hint).toBe(STOPWATCH);
		expect(finishStart(undefined, sessionView(KITS.other, [classLog(90)]), now).hint).toBe(LOGGED);
		expect(finishStart(undefined, elsewhereView(KITS.other, [classLog(90)]), now).hint).toBe(
			LOGGED
		);
	});

	it('goes once an edit changes the duration, and stays for an edit to another field', () => {
		const start = finishStart(undefined, sessionView(KITS.other, [classLog(90)]), now);
		expect(hintFor(start, start.values)).toBe(LOGGED);
		expect(hintFor(start, { ...start.values, sessionRpe: 8, notes: 'Sparred' })).toBe(LOGGED);
		expect(hintFor(start, { ...start.values, durationSeconds: 91 * 60 })).toBeUndefined();
		expect(hintFor(start, { ...start.values, durationSeconds: 45 * 60 })).toBeUndefined();
	});

	it('compares the whole minutes the field shows, so a step up and back down keeps it', () => {
		// The stopwatch's 3127 s: the field reads 52 min; +1 sends 53 min, −1 sends 52 min.
		const start = finishStart(undefined, viewOf([]), T0 + 3127_000);
		expect(start).toMatchObject({ values: { durationSeconds: 3127 }, hint: STOPWATCH });
		expect(hintFor(start, { ...start.values, durationSeconds: 53 * 60 })).toBeUndefined();
		expect(hintFor(start, { ...start.values, durationSeconds: 52 * 60 })).toBe(STOPWATCH);
		// No figure is not a minute: a field given one has been edited.
		const none = { values: { durationSeconds: null, sessionRpe: null, notes: null }, hint: LOGGED };
		expect(hintFor(none, none.values)).toBe(LOGGED);
		expect(hintFor(none, { ...none.values, durationSeconds: 60 })).toBeUndefined();
		expect([3127, 20, null].map(fieldMinutes)).toEqual([52, 1, null]);
	});

	it('is gone on Fix when the refused change carries the duration the field shows', () => {
		// Another tab's finish with a negative duration: the field shows the refused value.
		const refused = workoutChange('workout.finish', { durationSeconds: -60, sessionRpe: 7 });
		const view = sessionView(KITS.other, [classLog(90), refused]);
		const start = finishStart(refused, view, now);
		expect(start.values.durationSeconds).toBe(-60);
		expect(start.hint).toBeUndefined();
		expect(hintFor(start, start.values)).toBeUndefined();
		// A refused change without a duration leaves finishValues' figure in the field, and its words.
		const notes = workoutChange('workout.update', { notes: 'x'.repeat(501) });
		const kept = finishStart(notes, sessionView(KITS.other, [classLog(90)]), now);
		expect(kept.values.durationSeconds).toBe(5400);
		expect(kept.hint).toBe(LOGGED);
	});
});

describe('the summary in words', () => {
	it('marks the best set’s e1RM estimated, as M1 estimates it, rounded as Progress shows an estimate, and sets no PR at or under the kit’s bests', () => {
		const view = viewOf([
			log(1, 1, { reps: 5, weight: 100, rpe: 8 }),
			log(1, 2, { reps: 5, weight: 95, rpe: 7 })
		]);
		const words = summaryWords(summaryOf(view, T0 + 40 * 60_000));
		const e1rm = estimateOneRepMax({ weight: 100, reps: 5, rpe: 8 })!.value;
		// To 0.5 kg (units.ts roundEstimate), never the 0.01 kg the estimate cannot claim.
		expect(formatWeight(e1rm, 'kg')).not.toBe(formatWeight(roundEstimate(e1rm, 'kg'), 'kg'));
		expect(words.exercises[0]).toEqual({
			key: KIT.exercises[0]!.exercise.id,
			name: 'Back squat',
			done: '2 sets · 975 kg',
			best: `100 kg × 5 · Estimated 1RM ${formatWeight(roundEstimate(e1rm, 'kg'), 'kg')}`
		});
		// 123.3 kg is under the 125 kg best, and 100 kg × 5 only ties the 5-rep best.
		expect(words.prs).toEqual([]);
		expect(words.stats).toEqual([
			{ label: 'Duration', value: '40 min' },
			{ label: 'Sets', value: '2 done' },
			{ label: 'Volume', value: '975 kg' }
		]);
	});

	it('names a PR only above the kit’s best, as estimated, and gives the plank its seconds, not volume', () => {
		const view = viewOf([
			log(1, 1, { reps: 5, weight: 110, rpe: 8 }),
			log(5, 1, { seconds: 50 }),
			log(5, 2, { seconds: 40 }),
			createMutation(
				'set.skip',
				{
					workoutId: W,
					at: at(9),
					payload: {
						position: 5,
						plannedLineage: KIT.exercises[4]!.plannedLineage,
						setIndex: 3,
						exerciseId: KIT.exercises[4]!.exercise.id,
						unit: 'kg'
					}
				},
				fresh
			)
		]);
		const words = summaryWords(summaryOf(view, T0 + 60 * 60_000));
		const e1rm = estimateOneRepMax({ weight: 110, reps: 5, rpe: 8 })!.value;
		expect(words.prs.map(({ title, detail }) => ({ title, detail }))).toEqual([
			{
				title: 'New estimated best · Back squat',
				detail: `Estimated 1RM ${formatWeight(roundEstimate(e1rm, 'kg'), 'kg')}, was 125 kg`
			},
			{ title: 'New best for its reps · Back squat', detail: '5 reps at 110 kg, was 100 kg' }
		]);
		const plank = words.exercises.find((e) => e.name === 'Plank')!;
		expect(plank.done).toBe('2 sets · 1 skipped · 1:30');
		expect(plank.done).not.toMatch(/kg/);
		expect(plank.best).toBe('0:50 · First time');
		expect(words.stats).toContainEqual({ label: 'Sets', value: '3 done · 1 skipped' });
		expect(JSON.stringify(words)).not.toMatch(/record/i);
	});

	it('shows the duration the owner set, in place of the stopwatch’s', () => {
		const summary = { ...summaryOf(viewOf([]), T0 + 10 * 60_000), durationSeconds: 3900 };
		expect(summaryWords(summary).stats[0]).toEqual({ label: 'Duration', value: '1 h 05 min' });
	});

	it('reads no session RPE or duration a refused finish holds out of range, so Fix still opens', () => {
		const refused = createMutation(
			'workout.finish',
			{ workoutId: W, at: at(30), payload: { sessionRpe: 11, durationSeconds: -60 } },
			fresh
		);
		const view = viewOf([refused]);
		expect(view.workout.sessionRpe).toBe(11);
		const summary = summaryOf(view, T0 + 30 * 60_000);
		expect(summary).toMatchObject({ sessionRpe: null, sessionLoad: null, durationSeconds: 1800 });
	});
});

describe('the strength finish’s facts and its sentence (v2/10g)', () => {
	const NOW = T0 + 58 * 60_000;
	const skip = (position: number, setIndex: number) =>
		createMutation(
			'set.skip',
			{
				workoutId: W,
				at: at(20 + setIndex),
				payload: {
					position,
					plannedLineage: KIT.exercises[position - 1]!.plannedLineage,
					setIndex,
					exerciseId: KIT.exercises[position - 1]!.exercise.id,
					unit: 'kg'
				}
			},
			fresh
		);
	const factsOf = (pending: Mutation[]) => {
		const view = viewOf(pending);
		return finishFacts(view, summaryOf(view, NOW));
	};

	it('plain: the sets against the plan, the heaviest weight lifted, and the average effort', () => {
		expect(
			factsOf([
				log(1, 1, { reps: 5, weight: 100, rpe: 8 }),
				log(1, 2, { reps: 5, weight: 95, rpe: 7 }),
				log(2, 1, { reps: 10, weight: 150 }),
				// Bodyweight with a weight added is not a weight lifted.
				log(4, 1, { reps: 6, weight: 200, rpe: 9 })
			])
		).toEqual([
			{ label: 'Sets', value: '4 of 16' },
			{ label: 'Heaviest', value: 'Leg press 150 kg' },
			// (8 + 7 + 9) / 3 = 8.
			{ label: 'Average effort', value: '8 of 10' }
		]);
	});

	it('a new best takes Heaviest’s place: by e1RM first, rounded to 0.5 kg, with the others counted', () => {
		const view = viewOf([log(1, 1, { reps: 5, weight: 110, rpe: 8 })]);
		const summary = summaryOf(view, NOW);
		const e1rm = estimateOneRepMax({ weight: 110, reps: 5, rpe: 8 })!.value;
		const shown = formatWeight(roundEstimate(e1rm, 'kg'), 'kg');
		expect(estimateWords(e1rm, 'kg')).toBe(shown);
		// 110 kg × 5 beats the 125 kg e1RM and the 100 kg five: two new bests, one named.
		expect(summary.prs.map((pr) => pr.kind)).toEqual(['e1rm', 'rep_max']);
		expect(finishFacts(view, summary)).toEqual([
			{ label: 'Sets', value: '1 of 16' },
			{ label: 'New best, estimated', value: `Back squat ${shown}, and one more` },
			{ label: 'Average effort', value: '8 of 10' }
		]);
		expect(recordLine(summary)).toBe(
			`110 kg for five is your best back squat yet, about ${shown} estimated.`
		);
		expect(recordLine(summary)).not.toMatch(/record/i);
	});

	it('unrated: no Average effort, and the finish carries no session RPE', () => {
		const view = viewOf([log(1, 1, { reps: 5, weight: 100 }), log(1, 2, { reps: 5, weight: 95 })]);
		expect(finishFacts(view, summaryOf(view, NOW))).toEqual([
			{ label: 'Sets', value: '2 of 16' },
			{ label: 'Heaviest', value: 'Back squat 100 kg' }
		]);
		expect(averageEffort(view)).toBeNull();
	});

	it('an early finish: the sets done, those skipped, and the planned sets still open', () => {
		const view = viewOf([log(1, 1, { reps: 5, weight: 100, rpe: 8 }), skip(1, 2), skip(1, 3)]);
		expect(finishFacts(view, summaryOf(view, NOW))[0]).toEqual({
			label: 'Sets',
			value: '1 of 16 · 2 skipped'
		});
		expect(openSets(view)).toBe(13);
		expect(openWorkingSets(view)).toBe(13);
		expect(recordLine(summaryOf(view, NOW))).toBeNull();
	});

	it('an early finish with ramps: the sentence counts open the working sets the Sets fact counts, so the two add up', () => {
		const ramp = { ...KIT.exercises[1]!.sets[0]!, role: 'ramp' as const };
		const warmUp = { ...KIT.exercises[2]!.sets[0]!, role: 'warm_up' as const };
		const kit = {
			...KIT,
			exercises: KIT.exercises.map((e, i) =>
				i === 1
					? { ...e, sets: [ramp, ramp, ...e.sets] }
					: i === 2
						? { ...e, sets: [warmUp, ...e.sets] }
						: e
			)
		};
		const view = project(strengthTable, {
			workoutId: W,
			kit,
			canonical: null,
			pending: [start, log(1, 1, { reps: 5, weight: 100, rpe: 8 }), skip(1, 2)]
		})!;
		expect(finishFacts(view, summaryOf(view, NOW))[0]).toEqual({
			label: 'Sets',
			value: '1 of 16 · 1 skipped'
		});
		// 1 done, 1 skipped and 14 open make the plan's 16; the ramps and the warm-up are not in it.
		expect(openWorkingSets(view)).toBe(14);
		expect(openSets(view)).toBe(17);
	});

	it('says a best for one rep in the singular', () => {
		const view = viewOf([]);
		const best = (reps: number) => ({
			kind: 'rep_max' as const,
			label: 'Rep max',
			exerciseId: KIT.exercises[0]!.exercise.id,
			name: 'Back squat',
			reps,
			value: 140,
			previous: 135,
			estimated: false
		});
		const factFor = (reps: number) =>
			finishFacts(view, { ...summaryOf(view, NOW), prs: [best(reps)] })[1];
		expect(factFor(1)).toEqual({ label: 'New best for 1 rep', value: 'Back squat 140 kg' });
		expect(factFor(5)).toEqual({ label: 'New best for 5 reps', value: 'Back squat 140 kg' });
	});

	it('with no weight lifted, no Heaviest row', () => {
		const view = viewOf([log(5, 1, { seconds: 45, rpe: 7 })]);
		expect(finishFacts(view, summaryOf(view, NOW))).toEqual([
			{ label: 'Sets', value: '1 of 16' },
			{ label: 'Average effort', value: '7 of 10' }
		]);
	});

	it('averages the rated working sets’ effort, half up, leaving warm-ups and skips out', () => {
		const rated = (...rpes: (number | null)[]) =>
			averageEffort(viewOf(rpes.map((rpe, i) => log(2, i + 1, { reps: 10, weight: 100, rpe }))));
		expect(rated(7, 8)).toBe(8);
		expect(rated(7, 7, 8)).toBe(7);
		expect(rated(6.5)).toBe(7);
		expect(rated(9, null, 7)).toBe(8);
		expect(
			averageEffort(
				viewOf([
					log(1, 1, { reps: 5, weight: 60, rpe: 6, isWarmup: true }),
					log(1, 2, { reps: 5, weight: 100, rpe: 9 }),
					skip(1, 3)
				])
			)
		).toBe(9);
	});

	it('names one new best: e1RM, then reps at a weight, then most reps', () => {
		const pr = (kind: 'e1rm' | 'rep_max' | 'most_reps') => ({
			kind,
			label: kind,
			exerciseId: 'x',
			name: 'Pull-up',
			reps: kind === 'rep_max' ? 5 : null,
			value: 12,
			previous: 10,
			estimated: kind === 'e1rm'
		});
		expect(recordOf([pr('most_reps'), pr('rep_max'), pr('e1rm')])?.kind).toBe('e1rm');
		expect(recordOf([pr('most_reps'), pr('rep_max')])?.kind).toBe('rep_max');
		expect(recordOf([])).toBeNull();
		const units = { weight: 'kg', distance: 'km' } as const;
		expect(recordSentence({ ...pr('most_reps'), name: 'Pull-up' }, null, units)).toBe(
			'Twelve reps of pull-up in one set, your most yet.'
		);
		expect(recordSentence({ ...pr('rep_max'), name: 'Back squat', value: 110 }, null, units)).toBe(
			'110 kg for five is your heaviest back squat for five yet.'
		);
		// An initialism keeps its capitals; with no set to name, the estimate alone.
		expect(recordSentence({ ...pr('e1rm'), name: 'RDL', value: 140.3 }, null, units)).toBe(
			'Your best RDL yet, about 140.5 kg estimated.'
		);
		// A proper first word keeps its capital; the generic ones do not.
		expect(
			recordSentence({ ...pr('e1rm'), name: 'Romanian deadlift', value: 140.3 }, null, units)
		).toBe('Your best Romanian deadlift yet, about 140.5 kg estimated.');
		expect(
			recordSentence({ ...pr('rep_max'), name: 'Bulgarian split squat', value: 60 }, null, units)
		).toBe('60 kg for five is your heaviest Bulgarian split squat for five yet.');
		expect(recordSentence({ ...pr('most_reps'), name: 'Pallof press' }, null, units)).toBe(
			'Twelve reps of Pallof press in one set, your most yet.'
		);
		expect(recordSentence({ ...pr('most_reps'), name: 'Sumo deadlift' }, null, units)).toBe(
			'Twelve reps of sumo deadlift in one set, your most yet.'
		);
	});
});

describe('Finished’s line (9.3)', () => {
	const finishEntry = {
		id: 'finish',
		entities: [`workout:${W}` as const],
		reason: 'quota' as const
	};
	const setEntry = { id: 'set', entities: ['set:s1' as const], reason: 'quota' as const };
	const from = (over: Partial<FinishedFrom>): FinishedFrom => ({
		status: { state: 'saving', pending: 1 },
		notSaved: [],
		pending: 0,
		...over
	});

	it('says nothing while this device is still writing, neither saved nor refused', () => {
		expect(finishedLine(W, from({ pending: 1 }), true)).toEqual({ state: 'writing' });
		// A set refused before Finish and the finish on its way: no red line until the write answers.
		expect(finishedLine(W, from({ notSaved: [setEntry], pending: 2 }), true)).toEqual({
			state: 'writing'
		});
	});

	it('speaks of the finish only when the finish is among the changes refused', () => {
		expect(finishedLine(W, from({ notSaved: [setEntry, finishEntry], pending: 2 }), true)).toEqual({
			state: 'not-saved',
			id: 'finish',
			words: 'This device couldn’t save the finish.'
		});
		expect(finishedLine(W, from({ notSaved: [setEntry], pending: 1 }), true)).toEqual({
			state: 'not-saved',
			id: 'set',
			words: 'This device couldn’t save a change.'
		});
	});

	it('then says where the workout is: synced, or saved here and why it waits', () => {
		const words = (over: Partial<FinishedFrom>, online = true) =>
			finishedLine(W, from(over), online);
		expect(words({ status: { state: 'synced' } })).toEqual({ state: 'synced' });
		expect(words({ status: { state: 'offline', pending: 0 } }, false)).toEqual({
			state: 'synced'
		});
		expect(words({})).toEqual({ state: 'saved-here', words: FINISHED_WORDS.syncing });
		expect(words({ status: { state: 'offline', pending: 1 } }, false)).toEqual({
			state: 'saved-here',
			words: FINISHED_WORDS.offline
		});
		expect(words({ status: { state: 'attention', count: 1 } })).toEqual({
			state: 'saved-here',
			words: FINISHED_WORDS.attention
		});
		expect(words({ status: undefined }, false)).toEqual({
			state: 'saved-here',
			words: FINISHED_WORDS.offline
		});
	});
});

describe('Done', () => {
	let store: WorkoutStore;

	beforeEach(async () => {
		vi.stubGlobal('indexedDB', new IDBFactory());
		store = await createStore({ table: strengthTable, channel: null });
		const begun = store.dispatch(
			start,
			{ type: 'kit.attach', workoutId: W, kit: KIT },
			{ type: 'stopwatch.start', workoutId: W, at: T0 }
		);
		expect(await begun.saved).toBe('saved');
	});

	afterEach(() => vi.unstubAllGlobals());

	const finish = () =>
		finishMutation(W, { durationSeconds: 3000, sessionRpe: 8, notes: null }, T0 + 50 * 60_000);

	/** The server's answer to every change in the outbox: applied, or `status` for the finish. */
	async function answer(status: SyncResult['status'] = 'applied') {
		const sent = (await store.outbox()).map((e) => e.envelope);
		const canonical = replay(strengthTable, {
			workoutId: W,
			kit: KIT,
			canonical: null,
			pending: sent
		}).rows!;
		return store.acknowledge(
			sent.map((m, i): SyncResult =>
				m.type === 'workout.finish' && status !== 'applied'
					? { id: m.id, status, code: 'invalid', errors: { 'payload.sessionRpe': 'Too high' } }
					: { id: m.id, status: 'applied', ...(i === sent.length - 1 && { canonical }) }
			)
		);
	}

	it('offline: writes the finish and pauses the stopwatch, and stays on the completed state', async () => {
		const now = T0 + 50 * 60_000;
		expect(await finishWorkout(store, finish(), { online: () => false, now: () => now })).toBe(
			'stay'
		);
		const view = store.snapshot(W)!.view!;
		expect(view.workout).toMatchObject({
			status: 'completed',
			sessionRpe: 8,
			durationSeconds: 3000
		});
		expect(view.device.stopwatch).toEqual({
			startedAt: T0,
			accumulatedMs: 50 * 60_000,
			runningSince: null
		});
		expect((await store.outbox()).map((e) => e.envelope.type)).toEqual([
			'workout.start',
			'workout.finish'
		]);
	});

	it('online: opens History once the server has the finish, and the workout has left the device', async () => {
		const done = finishWorkout(store, finish(), { online: () => true, waitMs: 5_000 });
		await vi.waitFor(async () => expect(await store.outbox()).toHaveLength(2));
		await answer();
		expect(await done).toBe('history');
		expect(await store.load(W)).toBeNull();
	});

	it('online: stays when the server refuses the finish, or has not answered in time', async () => {
		const refused = finishWorkout(store, finish(), { online: () => true, waitMs: 5_000 });
		await vi.waitFor(async () => expect(await store.outbox()).toHaveLength(2));
		await answer('rejected');
		expect(await refused).toBe('stay');

		const slow = finishWorkout(store, finish(), { online: () => true, waitMs: 20 });
		expect(await slow).toBe('stay');
	});

	it('online, a slow server: stays on the completed state within about 300 ms of Done, and a later answer never opens History', async () => {
		expect(FINISH_SYNC_WAIT_MS).toBeLessThanOrEqual(300);
		const tapped = performance.now();
		const slow = finishWorkout(store, finish(), { online: () => true });
		expect(await slow).toBe('stay');
		// Generous for CI's slower runners; the old wait was 8 s.
		expect(performance.now() - tapped).toBeLessThan(2_000);

		// The server answers afterwards: the workout syncs, and Done has already settled on 'stay'.
		await answer();
		expect(await store.outbox()).toEqual([]);
		expect(await slow).toBe('stay');
	});

	it('online: the wait counts from Done, so a slow write on this device leaves none for the server', async () => {
		const tapped = T0 + 50 * 60_000;
		const clock = [tapped, tapped + FINISH_SYNC_WAIT_MS];
		const started = performance.now();
		const done = finishWorkout(store, finish(), {
			online: () => true,
			waitMs: FINISH_SYNC_WAIT_MS,
			now: () => clock.shift() ?? tapped + FINISH_SYNC_WAIT_MS
		});
		expect(await done).toBe('stay');
		expect(performance.now() - started).toBeLessThan(FINISH_SYNC_WAIT_MS);
		expect(store.snapshot(W)!.view!.device.stopwatch.runningSince).toBeNull();
	});

	/** Finished's line as the page shows it from the store's snapshot, offline. */
	const lineNow = () => {
		const { notSaved, pending } = store.snapshot(W)!;
		return finishedLine(W, { status: { state: 'offline', pending: 1 }, notSaved, pending }, false);
	};

	it('Finished says nothing the moment Finish is tapped, then that it is saved here once written', async () => {
		const done = finishWorkout(store, finish(), { online: () => false });
		// The finish is in the view already (Finished shows), not in IndexedDB yet.
		expect(store.snapshot(W)!.view!.workout.status).toBe('completed');
		expect(lineNow()).toEqual({ state: 'writing' });
		expect(await done).toBe('stay');
		expect(lineNow()).toEqual({ state: 'saved-here', words: FINISHED_WORDS.offline });
	});

	it('a finish this device refuses is the finish’s red line, never the saved words, and Try again writes it once', async () => {
		const put = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
			throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
		});
		const done = finishWorkout(store, finish(), { online: () => false });
		expect(lineNow()).toEqual({ state: 'writing' });
		expect(await done).toBe('not-saved');
		const refused = lineNow();
		expect(refused).toEqual({
			state: 'not-saved',
			id: expect.any(String),
			words: FINISHED_WORDS.notSaved
		});
		put.mockRestore();
		expect(await store.retry((refused as { id: string }).id)).toBe('saved');
		expect(lineNow()).toEqual({ state: 'saved-here', words: FINISHED_WORDS.offline });
		const finishes = (await store.outbox()).filter((e) => e.envelope.type === 'workout.finish');
		expect(finishes).toHaveLength(1);
	});
});

describe('Done on a class logged after it was done', () => {
	let store: WorkoutStore;
	const now = T0 + 60_000;

	beforeEach(async () => {
		vi.stubGlobal('indexedDB', new IDBFactory());
		store = await createStore({ table: otherTable, channel: null });
		const begun = store.dispatch(
			sessionStart(KITS.other),
			{ type: 'kit.attach', workoutId: W, kit: KITS.other },
			{ type: 'stopwatch.start', workoutId: W, at: T0 }
		);
		expect(await begun.saved).toBe('saved');
		expect(await store.dispatch(classLog(90)).saved).toBe('saved');
	});

	afterEach(() => vi.unstubAllGlobals());

	/** Done at `now` with the fields as the sheet opened them, `edit` over them. */
	async function done(edit: Partial<WorkoutFields> = {}) {
		const values = { ...valuesOf(undefined, store.snapshot(W)!.view!, now), ...edit };
		const finish = finishMutation(W, values, now);
		expect(await finishWorkout(store, finish, { online: () => false, now: () => now })).toBe(
			'stay'
		);
		return store.snapshot(W)!.view!;
	}

	const sent = async () =>
		(await store.outbox()).find((e) => e.envelope.type === 'workout.finish')!.envelope.payload;

	it('stores the class’s 90 minutes when Done is tapped a minute after Start, unedited', async () => {
		const view = await done();
		expect(view.workout).toMatchObject({
			status: 'completed',
			durationSeconds: 5400,
			sessionRpe: 7
		});
		expect(await sent()).toMatchObject({ durationSeconds: 5400, sessionRpe: 7 });
		expect(summaryOf(view, now)).toMatchObject({
			durationSeconds: 5400,
			sessionLoad: sessionLoad(90, 7)
		});
	});

	it('stores a duration the owner set as given, under the class’s minutes too', async () => {
		const view = await done({ durationSeconds: 45 * 60 });
		expect(view.workout.durationSeconds).toBe(2700);
		expect(await sent()).toMatchObject({ durationSeconds: 2700 });
		expect(summaryOf(view, now).durationSeconds).toBe(2700);
	});
});

describe('Done on a second device, a class started and logged on another', () => {
	let store: WorkoutStore;
	const now = T0 + 60_000;

	beforeEach(async () => {
		vi.stubGlobal('indexedDB', new IDBFactory());
		store = await createStore({ table: otherTable, channel: null });
		// No stopwatch.start: this device's stopwatch never ran.
		const begun = store.dispatch(sessionStart(KITS.other), {
			type: 'kit.attach',
			workoutId: W,
			kit: KITS.other
		});
		expect(await begun.saved).toBe('saved');
		expect(await store.dispatch(classLog(90)).saved).toBe('saved');
	});

	afterEach(() => vi.unstubAllGlobals());

	it('stores the class’s 90 minutes when Done is tapped unedited', async () => {
		const opened = store.snapshot(W)!.view!;
		expect(opened.device.stopwatch.startedAt).toBeNull();
		const values = valuesOf(undefined, opened, now);
		const finish = finishMutation(W, values, now);
		expect(await finishWorkout(store, finish, { online: () => false, now: () => now })).toBe(
			'stay'
		);
		const view = store.snapshot(W)!.view!;
		expect(view.workout).toMatchObject({ status: 'completed', durationSeconds: 5400 });
		const sent = (await store.outbox()).find((e) => e.envelope.type === 'workout.finish')!;
		expect(sent.envelope.payload).toMatchObject({ durationSeconds: 5400, sessionRpe: 7 });
		expect(summaryOf(view, now)).toMatchObject({
			durationSeconds: 5400,
			sessionLoad: sessionLoad(90, 7)
		});
		// The sheet opened on the class's minutes, saying where they came from.
		expect(durationHint(opened, now)).toBe(LOGGED);
	});
});

describe('a run’s and a class’s finish (v2/13)', () => {
	/** A run's segment of `kind`, as the run screen sends it. */
	const logged = (
		position: number,
		kind: RunSegmentKind,
		distanceMetres: number | null,
		durationSeconds: number | null
	) =>
		createMutation(
			'run.segment',
			{
				workoutId: W,
				at: at(1),
				payload: { position, kind, distanceMetres, durationSeconds, avgHr: null, rpe: null }
			},
			fresh
		);

	/** A warm-up, three 400 m intervals in 1:30 with two 1:30 recoveries, a cool-down: 1.2 km in 27:30. */
	const intervals = () =>
		sessionView(KITS.run, [
			logged(1, 'warm_up', null, 600),
			logged(2, 'interval', 400, 90),
			logged(3, 'recovery', null, 90),
			logged(4, 'interval', 400, 90),
			logged(5, 'recovery', null, 90),
			logged(6, 'interval', 400, 90),
			logged(7, 'cool_down', null, 600),
			runTotalsLog(1200, 1650)
		]);

	it('gives a run of intervals Distance, Time and the intervals’ own pace', () => {
		const view = intervals();
		expect(intervalPace(view)).toBe(225);
		expect(runFacts(view, 'km')).toEqual([
			{ label: 'Distance', value: '1.2 km' },
			{ label: 'Time', value: '27:30' },
			{ label: 'Interval pace', value: '3:45 per km' }
		]);
	});

	it('says the same run in miles: its distance and its paces per mile', () => {
		expect(runFacts(intervals(), 'mi')).toEqual([
			{ label: 'Distance', value: '0.75 mi' },
			{ label: 'Time', value: '27:30' },
			{ label: 'Interval pace', value: '6:02 per mi' }
		]);
	});

	it('times the intervals together: their time over their distance, rounded as pace is shown', () => {
		const view = sessionView(KITS.run, [
			logged(2, 'interval', 400, 88),
			logged(4, 'interval', 400, 92),
			logged(6, 'interval', 400, 91),
			logged(7, 'interval', 1000, null),
			logged(8, 'easy', 5000, 1500)
		]);
		// 271 s over 1.2 km.
		expect(intervalPace(view)).toBeCloseTo(225.83, 2);
		expect(runFacts(view, 'km').at(-1)).toEqual({ label: 'Interval pace', value: '3:46 per km' });
	});

	it('gives a run with no interval its Pace', () => {
		const view = sessionView(KITS.run, [logged(1, 'easy', 5000, 1650), runTotalsLog(5000, 1650)]);
		expect(intervalPace(view)).toBeNull();
		expect(runFacts(view, 'km')).toEqual([
			{ label: 'Distance', value: '5 km' },
			{ label: 'Time', value: '27:30' },
			{ label: 'Pace', value: '5:30 per km' }
		]);
	});

	it('leaves out a fact without its value, and every fact of a run with nothing logged', () => {
		const totals = createMutation(
			'run.log',
			{
				workoutId: W,
				at: at(1),
				payload: { distanceMetres: null, durationSeconds: 600, avgHr: null }
			},
			fresh
		);
		const timed = sessionView(KITS.run, [logged(1, 'warm_up', null, 600), totals]);
		expect(runFacts(timed, 'km')).toEqual([{ label: 'Time', value: '10:00' }]);
		const view = sessionView(KITS.run, []);
		expect(runFacts(view, 'km')).toEqual([]);
		expect(runFacts(viewOf([]), 'km')).toEqual([]);
	});

	it('counts the planned segments with nothing logged, and says them as a sentence', () => {
		expect(openSegments(sessionView(KITS.run, []))).toBe(14);
		expect(openSegments(intervals())).toBe(7);
		expect(openSegments(sessionView(KITS.other, []))).toBe(0);
		expect(openSegmentsLine(1)).toBe(
			'1 planned segment is still open. Finishing leaves it not done.'
		);
		expect(openSegmentsLine(9)).toBe(
			'9 planned segments are still open. Finishing leaves them not done.'
		);
	});

	const sparred = (rpe: number | null, more: CustomMetric[] = []) =>
		createMutation(
			'other.log',
			{
				workoutId: W,
				at: at(1),
				payload: {
					kind: 'class',
					durationMinutes: 90,
					rpe,
					metrics: [
						{ key: 'rounds', label: 'Rounds', unit: null, value: 6 },
						{ key: 'sparred', label: 'Sparred', unit: null, value: true },
						...more
					],
					notes: null
				}
			},
			fresh
		);

	it('gives a class its Effort and its first two metrics', () => {
		expect(otherFacts(sessionView(KITS.other, [sparred(8)]))).toEqual([
			{ label: 'Effort', value: '8 of 10' },
			{ label: 'Rounds', value: '6' },
			{ label: 'Sparred', value: 'Yes' }
		]);
		const three = sparred(8, [{ key: 'kcal', label: 'Energy', unit: 'kcal', value: 420 }]);
		expect(otherFacts(sessionView(KITS.other, [three])).map((f) => f.label)).toEqual([
			'Effort',
			'Rounds',
			'Sparred'
		]);
	});

	it('leaves out the effort a class was not given, and a note with no words', () => {
		const blank = sparred(null, [{ key: 'clinch', label: 'Clinch', unit: null, value: '  ' }]);
		expect(otherFacts(sessionView(KITS.other, [blank])).map((f) => f.label)).toEqual([
			'Rounds',
			'Sparred'
		]);
		expect(otherFacts(sessionView(KITS.other, []))).toEqual([]);
	});
});

describe('the session RPE Finish carries (9.3, Q2)', () => {
	const rate = (rpe: number | null) =>
		createMutation('run.log', { workoutId: W, at: at(1), payload: { rpe } }, fresh);
	const felt = (rpe: number | null) =>
		createMutation(
			'other.log',
			{
				workoutId: W,
				at: at(1),
				payload: { kind: 'class', durationMinutes: 90, rpe, metrics: [], notes: null }
			},
			fresh
		);

	it('is the one effort a run was asked, which a pick and a Leave it out write as the run’s own', () => {
		expect(RUN_EFFORT_LEGEND).toBe('How hard was the run?');
		expect(finishRpe(sessionView(KITS.run, [rate(7)]))).toBe(7);
		expect(finishRpe(sessionView(KITS.run, [rate(7), rate(null)]))).toBeNull();
		expect(finishRpe(sessionView(KITS.run, []))).toBeNull();
	});

	it('is a class’s own effort', () => {
		expect(finishRpe(sessionView(KITS.other, [felt(8)]))).toBe(8);
		expect(finishRpe(sessionView(KITS.other, [felt(null)]))).toBeNull();
	});

	it('stays the average effort of a strength workout', () => {
		const view = viewOf([
			log(1, 1, { reps: 5, weight: 100, rpe: 7 }),
			log(1, 2, { reps: 5, weight: 100, rpe: 8 })
		]);
		expect(finishRpe(view)).toBe(averageEffort(view));
		expect(finishRpe(view)).toBe(8);
		expect(finishRpe(viewOf([]))).toBeNull();
	});
});

describe('fieldsShowError', () => {
	it('is true when a summary field holds the refusal, so the fix’s line stays quiet', () => {
		expect(fieldsShowError({ 'payload.durationSeconds': 'Too long' })).toBe(true);
		expect(fieldsShowError({ 'payload.sessionRpe': 'Between 1 and 10' })).toBe(true);
	});

	it('is false for a refusal that names no summary field, so the fix’s line speaks', () => {
		expect(fieldsShowError(undefined)).toBe(false);
		expect(fieldsShowError({})).toBe(false);
		expect(fieldsShowError({ 'payload.at': 'Not a time' })).toBe(false);
	});
});
