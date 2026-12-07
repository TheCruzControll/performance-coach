/**
 * The words a past session and the History list are drawn from, built over real workout rows
 * (history.server.ts: pastRow and pastDetail, spec v2/16 4, 5, 6 and 7). Each fixture is a
 * canonical workout, summarised by the domain as getWorkoutDetail summarises it, so every string
 * is checked against the numbers the page would be given: a planned strength session with one
 * exercise short, a swap, a pain report, records and a note; one logged off the plan; a planned
 * run and a planned class; and list rows across this week, last week, a month and a year.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { countedLoad } from '#lib/domain/analytics/workload.ts';
import type { RunSegment } from '#lib/domain/training/types.ts';
import { project, type AnyTable } from '#lib/domain/workout/project.ts';
import { otherTable } from '#lib/domain/workout/reducers/other.ts';
import { runTable } from '#lib/domain/workout/reducers/run.ts';
import { strengthTable } from '#lib/domain/workout/reducers/tables.ts';
import { summarizeWorkout, type PriorBests } from '#lib/domain/workout/summary.ts';
import type {
	CanonicalExerciseNote,
	CanonicalOther,
	CanonicalRun,
	CanonicalSegment,
	CanonicalSet,
	CanonicalWorkout,
	ExerciseSummary,
	KitUnits
} from '#lib/domain/workout/index.ts';
import type {
	PlannedAgainstDone,
	PlannedExerciseResult,
	WorkoutDetail,
	WorkoutListItem
} from '#lib/server/services/workouts/history.ts';
import { pastDetail, pastRow, type Context } from './history.server.ts';

const KG_KM: KitUnits = { weight: 'kg', distance: 'km' };
const LB_MI: KitUnits = { weight: 'lb', distance: 'mi' };
const LONDON: Context = { units: KG_KM, timeZone: 'Europe/London' };

const SQUAT = 'ex-back-squat';
const BENCH = 'ex-bench-press';
const PLANK = 'ex-plank';
const LAT = 'ex-lat-pulldown';
const PULL_UP = 'ex-pull-up';

const CATALOGUE: Record<string, ExerciseSummary> = {
	[SQUAT]: { name: 'Back squat', measure: 'reps', loadType: 'external', unilateral: false },
	[BENCH]: { name: 'Bench press', measure: 'reps', loadType: 'external', unilateral: false },
	[PLANK]: { name: 'Plank', measure: 'time', loadType: 'none', unilateral: false },
	[LAT]: { name: 'Lat pulldown', measure: 'reps', loadType: 'external', unilateral: false },
	[PULL_UP]: { name: 'Pull-up', measure: 'reps', loadType: 'bodyweight', unilateral: false }
};

const TABLES: Record<'strength' | 'run' | 'other', AnyTable> = {
	strength: strengthTable,
	run: runTable,
	other: otherTable
};

let serial = 0;
const id = () => `row-${++serial}`;

function workoutRow(
	kind: 'strength' | 'run' | 'other',
	fields: Partial<CanonicalWorkout['workout']> = {}
): CanonicalWorkout['workout'] {
	return {
		id: id(),
		kind,
		title: 'Full body',
		sessionType: kind === 'strength' ? 'strength' : kind === 'run' ? 'interval_run' : 'muay_thai',
		discipline: kind === 'strength' ? 'powerlifting' : kind === 'run' ? 'running' : 'muay_thai',
		plannedSessionId: null,
		plannedLineage: null,
		programId: null,
		status: 'completed',
		// Wednesday 18 November 2026, 18:00 in London (UTC in November).
		startedAt: '2026-11-18T18:00:00.000Z',
		finishedAt: '2026-11-18T18:58:00.000Z',
		notes: null,
		sessionRpe: null,
		durationSeconds: 58 * 60,
		deletedAt: null,
		...fields
	};
}

interface SetSpec {
	exerciseId: string;
	position: number;
	setIndex: number;
	fields?: Partial<CanonicalSet>;
}

const setRow = ({ exerciseId, position, setIndex, fields = {} }: SetSpec): CanonicalSet => ({
	id: id(),
	exerciseId,
	position,
	plannedLineage: null,
	setIndex,
	reps: 5,
	seconds: null,
	metres: null,
	weight: 100,
	assistance: null,
	unit: 'kg',
	rpe: 8,
	missedReps: 0,
	isWarmup: false,
	isExtra: false,
	isSkipped: false,
	e1rmKg: null,
	performedAt: '2026-11-18T18:10:00.000Z',
	deletedAt: null,
	...fields
});

function canonicalOf(parts: Partial<CanonicalWorkout> & { workout: CanonicalWorkout['workout'] }) {
	return {
		v: 1,
		sets: [],
		substitutions: [],
		pain: [],
		run: null,
		other: null,
		exercises: CATALOGUE,
		...parts
	} satisfies CanonicalWorkout;
}

/** What getWorkoutDetail makes of rows: the domain's summary, and the plan against what was done. */
function detailOf(
	canonical: CanonicalWorkout,
	planned: PlannedAgainstDone | null = null,
	prior: PriorBests = {},
	units: KitUnits = KG_KM
): WorkoutDetail {
	const view = project(TABLES[canonical.workout.kind], {
		workoutId: canonical.workout.id,
		kit: null,
		canonical,
		pending: []
	})!;
	// The list's and Progress's duration and load (countedLoad), as getWorkoutDetail gives them.
	const { durationSeconds, sessionRpe } = canonical.workout;
	const counted = countedLoad({
		durationSeconds,
		sessionRpe,
		run: canonical.run,
		other: canonical.other
	});
	return {
		v: 1,
		workout: canonical,
		summary: {
			...summarizeWorkout(view, prior, units),
			durationSeconds: counted.seconds,
			sessionLoad: counted.load
		},
		planned
	};
}

const plannedExercise = (
	position: number,
	exerciseId: string,
	fields: Partial<PlannedExerciseResult>
): PlannedExerciseResult => ({
	position,
	plannedLineage: `lineage-${position}`,
	exerciseId,
	name: CATALOGUE[exerciseId]!.name,
	sets: 3,
	working: 3,
	state: 'planned',
	performedId: exerciseId,
	done: 3,
	skipped: 0,
	...fields
});

const planOf = (fields: Partial<PlannedAgainstDone>): PlannedAgainstDone => ({
	sessionId: 'session-1',
	lineage: 'lineage-s',
	title: 'Full body',
	date: '2026-11-18',
	exercises: [],
	added: [],
	run: null,
	other: null,
	...fields
});

// ---- A planned strength session -----------------------------------------------------------------

/**
 * Back squat (a warm-up and three working sets, a new estimate and rep max), bench press, a plank
 * held twice of the three planned, and a pull-up done for the lat pulldown; knee pain; a note.
 */
function plannedStrength() {
	const sets: CanonicalSet[] = [
		setRow({
			exerciseId: SQUAT,
			position: 1,
			setIndex: 1,
			fields: { weight: 60, isWarmup: true, rpe: null }
		}),
		...[1, 2, 3].map((n) => setRow({ exerciseId: SQUAT, position: 1, setIndex: n + 1 })),
		...[1, 2, 3].map((n) =>
			setRow({
				exerciseId: BENCH,
				position: 2,
				setIndex: n,
				fields: { weight: 70, reps: 8, rpe: 7 }
			})
		),
		...[1, 2].map((n) =>
			setRow({
				exerciseId: PLANK,
				position: 3,
				setIndex: n,
				fields: { reps: null, weight: null, seconds: 45, rpe: null }
			})
		),
		...[1, 2, 3].map((n) =>
			setRow({
				exerciseId: PULL_UP,
				position: 4,
				setIndex: n,
				fields: { reps: 6, weight: null, rpe: null }
			})
		)
	];
	const canonical = canonicalOf({
		workout: workoutRow('strength', {
			plannedSessionId: 'session-1',
			sessionRpe: 7,
			notes: 'Felt strong'
		}),
		sets,
		substitutions: [
			{
				id: id(),
				position: 4,
				plannedLineage: 'lineage-4',
				fromExerciseId: LAT,
				toExerciseId: PULL_UP,
				reason: 'equipment_unavailable',
				deletedAt: null
			}
		],
		pain: [
			{
				id: id(),
				position: 1,
				plannedLineage: 'lineage-1',
				exerciseId: SQUAT,
				area: 'knee',
				severity: 'mild',
				action: 'substituted',
				substitutionId: null,
				note: 'A twinge at the bottom',
				reportedAt: '2026-11-18T18:20:00.000Z',
				deletedAt: null
			}
		]
	});
	const planned = planOf({
		exercises: [
			// The plan's warm-up set does not count: one of four planned sets is not working.
			plannedExercise(1, SQUAT, { sets: 4, working: 3, done: 3 }),
			plannedExercise(2, BENCH, { done: 3 }),
			plannedExercise(3, PLANK, { done: 2 }),
			plannedExercise(4, LAT, { state: 'swapped', performedId: PULL_UP, done: 3 })
		]
	});
	const prior: PriorBests = {
		[SQUAT]: { e1rmKg: 100, repMaxes: [{ reps: 5, weightKg: 95 }], mostReps: null },
		[BENCH]: { e1rmKg: 200, repMaxes: [{ reps: 8, weightKg: 80 }], mostReps: null },
		[PLANK]: null,
		[PULL_UP]: null
	};
	return detailOf(canonical, planned, prior);
}

// ---- The notes on exercises (v2/11k) ------------------------------------------------------------

describe('a note on an exercise', () => {
	const note = (
		position: number,
		exerciseId: string,
		text: string | null,
		minute: number
	): CanonicalExerciseNote => ({
		id: id(),
		position,
		plannedLineage: null,
		exerciseId,
		note: text,
		notedAt: `2026-11-18T18:${String(minute).padStart(2, '0')}:00.000Z`,
		deletedAt: null
	});
	const view = (exerciseNotes: CanonicalExerciseNote[]) =>
		pastDetail(
			detailOf(
				canonicalOf({
					workout: workoutRow('strength'),
					sets: [
						setRow({ exerciseId: SQUAT, position: 1, setIndex: 1 }),
						setRow({ exerciseId: BENCH, position: 2, setIndex: 1 })
					],
					exerciseNotes
				})
			),
			LONDON
		);

	it('shows under its exercise: the latest note, none when the latest clears it', () => {
		const detail = view([
			note(1, SQUAT, 'Left knee felt stiff', 10),
			note(1, SQUAT, 'Left knee felt stiff. Fine by set two.', 20),
			note(2, BENCH, 'Gone', 10),
			note(2, BENCH, null, 20)
		]);
		expect(detail.exercises.map((e) => [e.name, e.note])).toEqual([
			['Back squat', 'Left knee felt stiff. Fine by set two.'],
			['Bench press', undefined]
		]);
	});

	it('shows for an exercise with no set, in its place, by position', () => {
		const detail = view([note(3, PLANK, 'Skipped: wrist sore', 10), note(1, SQUAT, 'Heavy', 11)]);
		expect(detail.exercises.map((e) => [e.name, e.note, e.cols.length])).toEqual([
			['Back squat', 'Heavy', 2],
			['Bench press', undefined, 2],
			['Plank', 'Skipped: wrist sore', 0]
		]);
		const [, , plank] = detail.exercises;
		expect(plank).toMatchObject({ exerciseId: PLANK, testid: 'exercise-history-open' });
		expect(new Set(detail.exercises.map((e) => e.key)).size).toBe(3);
	});

	it('is not drawn under another exercise at the same position, nor for a cleared one alone', () => {
		const detail = view([
			note(1, PULL_UP, 'Was for the pull-up', 10),
			note(3, PLANK, null, 10),
			note(4, LAT, 'Cleared after', 10),
			note(4, LAT, null, 11)
		]);
		// The pull-up's note at position 1 is its own row (it did no set there), not the squat's.
		expect(detail.exercises.find((e) => e.name === 'Back squat')!.note).toBeUndefined();
		expect(detail.exercises.map((e) => e.name)).toEqual(['Back squat', 'Pull-up', 'Bench press']);
		expect(detail.exercises.map((e) => e.note)).toEqual([
			undefined,
			'Was for the pull-up',
			undefined
		]);
	});

	it('leaves a workout stored before notes as it was', () => {
		expect(view([]).exercises.every((e) => e.note === undefined)).toBe(true);
	});
});

describe('a planned strength session', () => {
	const view = pastDetail(plannedStrength(), LONDON);

	it('says what it was, and when', () => {
		expect(view.kind).toBe('strength');
		expect(view.title).toBe('Full body');
		expect(view.when).toBe('Wednesday 18 November · 58 min');
	});

	it('has one row per exercise done, in slot order, each with its sets and its heaviest load', () => {
		expect(view.exercises.map((e) => [e.name, ...e.cols])).toEqual([
			['Back squat', '3 × 5', '100 kg'],
			['Bench press', '3 × 8', '70 kg'],
			['Plank', '2 × 0:45', ''],
			['Pull-up', '3 × 6', '']
		]);
		expect(view.exercises.map((e) => e.exerciseName)).toEqual(view.exercises.map((e) => e.name));
		expect(view.exercises.map((e) => e.exerciseId)).toEqual([SQUAT, BENCH, PLANK, PULL_UP]);
	});

	it('opens each exercise’s last times, from a row named for its exercise first', () => {
		for (const row of view.exercises) {
			expect(row.testid).toBe('exercise-history-open');
			expect(row.hidden).toBe(', last times');
			expect(row.data).toEqual({ exercise: row.exerciseId });
		}
		expect(new Set(view.exercises.map((e) => e.key)).size).toBe(view.exercises.length);
	});

	it('says the plan clause, then how it felt', () => {
		expect(view.sentence).toBe('One plank set short. You said it felt like 7 of 10.');
	});

	it('has what happened, one row each, in order', () => {
		expect(view.happened.map((r) => [r.testid, r.name, ...r.cols])).toEqual([
			['happened-record', 'Record', 'Back squat, estimated 123.5 kg, and 1 more'],
			['happened-swap', 'Swapped', 'Pull-up for lat pulldown'],
			['happened-pain', 'Pain', 'Knee, mild'],
			['happened-plan', 'Against the plan', 'One plank set short']
		]);
		expect(view.happened.map((r) => r.key)).toEqual(['record', 'swap', 'pain', 'plan']);
	});

	it('has the note, and no row of a run or a class', () => {
		expect(view.notes).toEqual(['Felt strong']);
		expect(view.segments).toEqual([]);
		expect(view.facts).toEqual([]);
	});

	it('keeps every number under Every set and number, starting with the time', () => {
		const { numbers } = view;
		expect(numbers.summary).toBe('Every set and number');
		expect(numbers.stats).toEqual([
			{ label: 'Started', value: '18:00' },
			{ label: 'Duration', value: '58 min' },
			{ label: 'Working sets', value: '11' },
			{ label: 'Volume', value: '3,180 kg' },
			{ label: 'Session RPE', value: '7' },
			{ label: 'Load', value: '406 AU' }
		]);
	});

	it('says each set and the best estimate, rounded to the half kilo', () => {
		const squat = view.numbers.exercises[0]!;
		expect(squat.name).toBe('Back squat');
		expect(squat.best).toBe('Estimated 1RM · 123.5 kg');
		expect(squat.sets.map((s) => [s.label, s.value, s.rpe, s.mark])).toEqual([
			['Warm-up', '60 kg × 5', null, null],
			['Set 2', '100 kg × 5', 'RPE 8', null],
			['Set 3', '100 kg × 5', 'RPE 8', null],
			['Set 4', '100 kg × 5', 'RPE 8', null]
		]);
		expect(view.numbers.exercises.map((e) => e.name)).toEqual([
			'Back squat',
			'Bench press',
			'Plank',
			'Pull-up'
		]);
	});

	it('says each record with its estimate rounded and what it beat', () => {
		expect(view.numbers.prs).toEqual([
			'Back squat · Estimated 1RM 123.5 kg, was 100 kg',
			'Back squat · Rep max (5 reps) 100 kg, was 95 kg'
		]);
	});

	it('says the swap, the pain and the plan against what was done, as before', () => {
		expect(view.numbers.substitutions).toEqual([
			'Lat pulldown → Pull-up · Equipment busy or missing'
		]);
		expect(view.numbers.pain).toEqual([
			{
				key: expect.any(String),
				title: 'Back squat · Knee · Mild · Switched to a gentler option',
				note: 'A twinge at the bottom'
			}
		]);
		expect(view.numbers.planned?.title).toBe('Full body');
		expect(view.numbers.planned?.lines.map((l) => [l.label, l.value])).toEqual([
			// The plan's four sets hold a warm-up: the working sets done are counted against the three.
			['Back squat', '3 of 3 sets'],
			['Bench press', '3 of 3 sets'],
			['Plank', '2 of 3 sets'],
			['Lat pulldown', 'Done as Pull-up · 3 sets']
		]);
		expect(view.numbers.segments).toEqual([]);
	});

	it('reads a ramp’s warm-up as no working set of the plan', () => {
		// 4 planned sets, 3 working (the warm-up is not): doing the 3 is every set done.
		expect(view.happened.find((r) => r.key === 'plan')?.cols).not.toEqual(['Every set done']);
		const plan = plannedStrength();
		plan.planned!.exercises[2]!.done = 3;
		expect(pastDetail(plan, LONDON).sentence).toBe(
			'Every set done. You said it felt like 7 of 10.'
		);
	});
});

describe('a planned strength session with exercises short, missed or added', () => {
	const detail = () => plannedStrength();

	it('says two exercises short as a count of sets', () => {
		const d = detail();
		d.planned!.exercises[0]!.done = 1;
		expect(pastDetail(d, LONDON).sentence).toMatch(/^Three sets short of the plan\. /);
		expect(pastDetail(d, LONDON).happened.at(-1)?.cols).toEqual(['Three sets short of the plan']);
	});

	it('counts every set of a missed exercise as short', () => {
		const d = detail();
		d.planned!.exercises[1] = plannedExercise(2, BENCH, {
			state: 'missed',
			done: 0,
			performedId: null
		});
		expect(pastDetail(d, LONDON).sentence).toMatch(/^Four sets short of the plan\. /);
	});

	it('says Every set done on a plan done in full', () => {
		const d = detail();
		d.planned!.exercises[2]!.done = 3;
		expect(pastDetail(d, LONDON).happened.at(-1)?.cols).toEqual(['Every set done']);
	});
});

// ---- Off the plan -------------------------------------------------------------------------------

describe('a strength session off the plan', () => {
	const sets = [1, 2, 3].map((n) =>
		setRow({ exerciseId: SQUAT, position: 1, setIndex: n, fields: { rpe: null } })
	);
	const base = (fields: Partial<CanonicalWorkout['workout']> = {}) =>
		detailOf(canonicalOf({ workout: workoutRow('strength', fields), sets }));

	it('counts its working sets, and has no plan row', () => {
		const view = pastDetail(base({ sessionRpe: 8 }), LONDON);
		expect(view.sentence).toBe('Three working sets, off the plan. You said it felt like 8 of 10.');
		expect(view.happened).toEqual([]);
		expect(view.notes).toEqual([]);
	});

	it('says one working set in the singular, and nothing when none was done', () => {
		const one = detailOf(canonicalOf({ workout: workoutRow('strength'), sets: sets.slice(0, 1) }));
		expect(pastDetail(one, LONDON).sentence).toBe('One working set, off the plan.');
		const none = detailOf(canonicalOf({ workout: workoutRow('strength'), sets: [] }));
		expect(pastDetail(none, LONDON).sentence).toBeNull();
		expect(pastDetail(none, LONDON).exercises).toEqual([]);
	});

	it('reads an exercise with every set skipped as Not done, with no load', () => {
		const skipped = [1, 2].map((n) =>
			setRow({ exerciseId: SQUAT, position: 1, setIndex: n, fields: { isSkipped: true } })
		);
		const view = pastDetail(
			detailOf(canonicalOf({ workout: workoutRow('strength'), sets: skipped })),
			LONDON
		);
		expect(view.exercises.map((e) => [e.name, ...e.cols])).toEqual([
			['Back squat', 'Not done', '']
		]);
	});

	it('leaves a deleted set out of every row', () => {
		const gone = setRow({
			exerciseId: SQUAT,
			position: 1,
			setIndex: 4,
			fields: { deletedAt: '2026-11-18T19:00:00.000Z', weight: 140 }
		});
		const view = pastDetail(
			detailOf(canonicalOf({ workout: workoutRow('strength'), sets: [...sets, gone] })),
			LONDON
		);
		expect(view.exercises[0]!.cols).toEqual(['3 × 5', '100 kg']);
	});

	it('says the heaviest of different sets as a range, and an assistance as a minus', () => {
		const assisted = canonicalOf({
			workout: workoutRow('strength'),
			sets: [
				setRow({
					exerciseId: 'ex-assisted',
					position: 1,
					setIndex: 1,
					fields: { weight: null, assistance: 30, reps: 5 }
				}),
				setRow({
					exerciseId: 'ex-assisted',
					position: 1,
					setIndex: 2,
					fields: { weight: null, assistance: 20, reps: 7 }
				})
			],
			exercises: {
				'ex-assisted': {
					name: 'Assisted pull-up',
					measure: 'reps',
					loadType: 'assisted',
					unilateral: false
				}
			}
		});
		const view = pastDetail(detailOf(assisted), LONDON);
		expect(view.exercises[0]!.cols).toEqual(['2 × 5–7', '−20 kg']);
	});

	it('says an added weight with a plus, and loads in pounds', () => {
		const weighted = canonicalOf({
			workout: workoutRow('strength'),
			sets: [
				setRow({
					exerciseId: PULL_UP,
					position: 1,
					setIndex: 1,
					fields: { weight: 10, unit: 'lb', reps: 6 }
				})
			]
		});
		const view = pastDetail(detailOf(weighted, null, {}, LB_MI), { ...LONDON, units: LB_MI });
		expect(view.exercises[0]!.cols).toEqual(['1 × 6', '+10 lb']);
	});
});

describe('swaps, pain and records in What happened', () => {
	it('counts those beyond the first, and names a pain by its exercise when it has no area', () => {
		const canonical = canonicalOf({
			workout: workoutRow('strength'),
			sets: [setRow({ exerciseId: SQUAT, position: 1, setIndex: 1 })],
			substitutions: [LAT, PLANK].map((to) => ({
				id: id(),
				position: 1,
				plannedLineage: null,
				fromExerciseId: BENCH,
				toExerciseId: to,
				reason: 'owner_choice' as const,
				deletedAt: null
			})),
			pain: [
				{
					id: id(),
					position: 1,
					plannedLineage: null,
					exerciseId: SQUAT,
					area: null,
					severity: 'moderate',
					action: 'stopped',
					substitutionId: null,
					note: null,
					reportedAt: '2026-11-18T18:20:00.000Z',
					deletedAt: null
				},
				{
					id: id(),
					position: 1,
					plannedLineage: null,
					exerciseId: null,
					area: 'hip',
					severity: null,
					action: 'stopped',
					substitutionId: null,
					note: null,
					reportedAt: '2026-11-18T18:21:00.000Z',
					deletedAt: '2026-11-18T18:30:00.000Z'
				}
			]
		});
		const view = pastDetail(detailOf(canonical), LONDON);
		expect(view.happened.map((r) => [r.name, ...r.cols])).toEqual([
			['Swapped', 'Lat pulldown for bench press, and 1 more'],
			['Pain', 'Back squat, moderate']
		]);
		// The deleted report is in no row and no line.
		expect(view.numbers.pain).toHaveLength(1);
	});
});

// ---- A run --------------------------------------------------------------------------------------

const segment = (
	position: number,
	kind: CanonicalSegment['kind'],
	fields: Partial<CanonicalSegment> = {}
): CanonicalSegment => ({
	id: id(),
	position,
	kind,
	distanceMetres: null,
	durationSeconds: null,
	avgHr: null,
	rpe: null,
	paceSecondsPerKm: null,
	...fields
});

const planSegment = (kind: RunSegment['kind'], fields: Partial<RunSegment> = {}): RunSegment => ({
	kind,
	repeatGroup: null,
	repeats: null,
	distanceMetres: null,
	durationSeconds: null,
	paceMinSecondsPerKm: null,
	paceMaxSecondsPerKm: null,
	hrZone: null,
	targetRpe: null,
	...fields
});

function runDetail({
	planned,
	segments,
	fields = {},
	units = KG_KM,
	duration = 38 * 60
}: {
	planned: RunSegment[] | null;
	segments: CanonicalSegment[];
	fields?: Partial<CanonicalRun>;
	units?: KitUnits;
	/** The workout's own duration; null when none was recorded. */
	duration?: number | null;
}) {
	const run: CanonicalRun = {
		distanceMetres: 7300,
		durationSeconds: 38 * 60,
		avgHr: 168,
		rpe: 8,
		notes: null,
		paceSecondsPerKm: 312,
		segments,
		...fields
	};
	const canonical = canonicalOf({
		// Tuesday 17 November.
		workout: workoutRow('run', {
			title: 'Intervals',
			startedAt: '2026-11-17T07:00:00.000Z',
			durationSeconds: duration,
			plannedSessionId: planned ? 'session-1' : null
		}),
		run
	});
	return detailOf(
		canonical,
		planned ? planOf({ title: 'Intervals', run: { segments: planned } }) : null,
		{},
		units
	);
}

describe('a run', () => {
	// Planned: a warm-up, two repeats of an interval and a recovery, a cool-down: six segments.
	const PLAN = [
		planSegment('warm_up'),
		planSegment('interval', { repeatGroup: 1, repeats: 2 }),
		planSegment('recovery', { repeatGroup: 1, repeats: 2 }),
		planSegment('cool_down')
	];
	const logged = [
		segment(1, 'warm_up', { distanceMetres: 1500, durationSeconds: 540, paceSecondsPerKm: 360 }),
		segment(2, 'interval', { distanceMetres: 400, durationSeconds: 96, paceSecondsPerKm: 240 }),
		segment(3, 'recovery', { distanceMetres: 200, durationSeconds: 90, paceSecondsPerKm: 450 }),
		segment(4, 'interval', { durationSeconds: 96 }),
		segment(5, 'recovery'),
		segment(6, 'cool_down', { distanceMetres: 1600, durationSeconds: 600, paceSecondsPerKm: 375 })
	];

	it('says its distance in its time, one row per segment, and a sentence', () => {
		const view = pastDetail(runDetail({ planned: PLAN, segments: logged }), LONDON);
		expect(view.kind).toBe('run');
		expect(view.title).toBe('Intervals');
		expect(view.when).toBe('Tuesday 17 November · 7.3 km in 38 min');
		expect(view.sentence).toBe(
			'As planned. Heart rate averaged 168 and you said it felt like 8 of 10.'
		);
		expect(view.segments.map((r) => [r.testid, r.name, ...r.cols])).toEqual([
			['workout-segment', 'Warm-up', '1.5 km', '6:00 per km'],
			['workout-segment', 'Interval', '0.4 km', '4:00 per km'],
			['workout-segment', 'Recovery', '0.2 km', '7:30 per km'],
			['workout-segment', 'Interval', '1:36', ''],
			['workout-segment', 'Recovery', '', ''],
			['workout-segment', 'Cool-down', '1.6 km', '6:15 per km']
		]);
		expect(new Set(view.segments.map((r) => r.key)).size).toBe(6);
		expect(view.exercises).toEqual([]);
		expect(view.happened).toEqual([]);
		expect(view.facts).toEqual([]);
	});

	it('counts the segments against the plan when they differ', () => {
		const fewer = pastDetail(runDetail({ planned: PLAN, segments: logged.slice(0, 4) }), LONDON);
		expect(fewer.sentence).toMatch(/^4 of 6 planned segments\. /);
		const more = pastDetail(
			runDetail({ planned: PLAN.slice(0, 1), segments: logged.slice(0, 3) }),
			LONDON
		);
		expect(more.sentence).toMatch(/^3 segments, 1 planned\. /);
	});

	it('has no plan clause off the plan, and says the heart rate or the effort alone', () => {
		const off = pastDetail(runDetail({ planned: null, segments: logged }), LONDON);
		expect(off.sentence).toBe('Heart rate averaged 168 and you said it felt like 8 of 10.');
		const hr = pastDetail(
			runDetail({ planned: null, segments: logged, fields: { rpe: null } }),
			LONDON
		);
		expect(hr.sentence).toBe('Heart rate averaged 168.');
		const rpe = pastDetail(
			runDetail({ planned: null, segments: logged, fields: { avgHr: null } }),
			LONDON
		);
		expect(rpe.sentence).toBe('You said it felt like 8 of 10.');
		const neither = pastDetail(
			runDetail({ planned: null, segments: logged, fields: { avgHr: null, rpe: null } }),
			LONDON
		);
		expect(neither.sentence).toBeNull();
	});

	it('says the day and the time without a distance, and the day alone with neither', () => {
		const time = pastDetail(
			runDetail({ planned: null, segments: [], fields: { distanceMetres: null } }),
			LONDON
		);
		expect(time.when).toBe('Tuesday 17 November · 38 min');
		expect(time.segments).toEqual([]);
		const day = pastDetail(
			runDetail({
				planned: null,
				segments: [],
				fields: { distanceMetres: null, durationSeconds: null },
				duration: null
			}),
			LONDON
		);
		expect(day.when).toBe('Tuesday 17 November');
	});

	it('says paces and distances in miles', () => {
		const view = pastDetail(
			runDetail({
				planned: null,
				segments: [
					segment(1, 'warm_up', {
						distanceMetres: 1609.344,
						durationSeconds: 580,
						paceSecondsPerKm: 360.4
					})
				],
				fields: { distanceMetres: 8046.72 },
				units: LB_MI
			}),
			{ ...LONDON, units: LB_MI }
		);
		expect(view.when).toBe('Tuesday 17 November · 5 mi in 38 min');
		expect(view.segments[0]!.cols).toEqual(['1 mi', '9:40 per mile']);
	});

	it('keeps every number under Every number, a segment to a line', () => {
		const view = pastDetail(
			runDetail({
				planned: PLAN,
				segments: [
					segment(1, 'warm_up', {
						distanceMetres: 1000,
						durationSeconds: 360,
						paceSecondsPerKm: 360,
						avgHr: 150,
						rpe: 7
					}),
					segment(2, 'interval')
				]
			}),
			LONDON
		);
		expect(view.numbers.summary).toBe('Every number');
		expect(view.numbers.stats.map((s) => [s.label, s.value])).toEqual([
			['Started', '07:00'],
			['Duration', '38 min'],
			['Distance', '7.3 km'],
			['Pace', '5:12 /km'],
			['Avg HR', '168 bpm'],
			['Session RPE', '8'],
			['Load', '304 AU']
		]);
		expect(view.numbers.segments).toEqual([
			{
				key: expect.any(String),
				label: '1. Warm-up',
				value: '1 km · 6:00 · 6:00 /km · 150 bpm · RPE 7'
			},
			{ key: expect.any(String), label: '2. Interval', value: 'Not recorded' }
		]);
		expect(view.numbers.exercises).toEqual([]);
		expect(view.numbers.planned?.lines).toEqual([
			{ key: 'run', label: 'Run', value: '6 segments' }
		]);
	});
});

// ---- A class ------------------------------------------------------------------------------------

function classDetail(
	done: Partial<CanonicalOther> = {},
	planned: PlannedAgainstDone['other'] | null = {
		kind: 'class',
		durationMinutes: 90,
		targetRpe: 7,
		metrics: []
	}
) {
	const other: CanonicalOther = {
		kind: 'class',
		durationMinutes: 90,
		rpe: 7,
		metrics: [
			{ key: 'rounds', label: 'Rounds', unit: null, value: 6 },
			{ key: 'sparred', label: 'Sparred', unit: null, value: true },
			{ key: 'round-length', label: 'Round length', unit: 'min', value: 3 }
		],
		notes: 'Pad rounds, then clinch',
		...done
	};
	const canonical = canonicalOf({
		// Thursday 12 November.
		workout: workoutRow('other', {
			title: 'Muay Thai',
			startedAt: '2026-11-12T18:00:00.000Z',
			durationSeconds: other.durationMinutes * 60,
			plannedSessionId: planned ? 'session-1' : null
		}),
		other
	});
	return detailOf(canonical, planned ? planOf({ title: 'Muay Thai', other: planned }) : null);
}

describe('a class', () => {
	it('says its length and kind, a row for how it felt, each metric and the plan', () => {
		const view = pastDetail(classDetail(), LONDON);
		expect(view.kind).toBe('other');
		expect(view.when).toBe('Thursday 12 November · 1 h 30 class');
		expect(view.sentence).toBeNull();
		expect(view.facts.map((r) => [r.testid, r.name, ...r.cols])).toEqual([
			['workout-metric', 'Felt like', '7 of 10'],
			['workout-metric', 'Rounds', '6'],
			['workout-metric', 'Sparred', 'Yes'],
			['workout-metric', 'Round length', '3 min'],
			['workout-metric', 'Planned', 'Class, done as planned']
		]);
		expect(new Set(view.facts.map((r) => r.key)).size).toBe(view.facts.length);
		expect(view.notes).toEqual(['Pad rounds, then clinch']);
		expect(view.exercises).toEqual([]);
		expect(view.happened).toEqual([]);
		expect(view.segments).toEqual([]);
	});

	it('says the plan’s minutes when they differ by more than five, and another kind as done as', () => {
		expect(pastDetail(classDetail({ durationMinutes: 60 }), LONDON).facts.at(-1)?.cols).toEqual([
			'Class, 90 min planned'
		]);
		expect(
			pastDetail(classDetail({ kind: 'pad_work', durationMinutes: 45 }), LONDON).facts.at(-1)?.cols
		).toEqual(['Class, done as pad work']);
	});

	it('has no plan row off the plan, and no row at all with nothing recorded', () => {
		const off = pastDetail(classDetail({}, null), LONDON);
		expect(off.facts.map((r) => r.name)).toEqual([
			'Felt like',
			'Rounds',
			'Sparred',
			'Round length'
		]);
		const bare = pastDetail(classDetail({ rpe: null, metrics: [], notes: null }, null), LONDON);
		expect(bare.facts).toEqual([]);
		expect(bare.notes).toEqual([]);
	});

	it('says a custom session’s kind as session, and S&C as it is', () => {
		expect(
			pastDetail(classDetail({ kind: 'custom', durationMinutes: 45 }, null), LONDON).when
		).toBe('Thursday 12 November · 45 min session');
		expect(
			pastDetail(classDetail({ kind: 'strength_conditioning', durationMinutes: 60 }, null), LONDON)
				.when
		).toBe('Thursday 12 November · 1 h S&C');
	});

	it('keeps every number under Every number, the plan as before', () => {
		const view = pastDetail(classDetail(), LONDON);
		expect(view.numbers.summary).toBe('Every number');
		expect(view.numbers.stats.map((s) => [s.label, s.value])).toEqual([
			['Started', '18:00'],
			['Duration', '1 h 30'],
			['Session RPE', '7'],
			['Load', '630 AU']
		]);
		expect(view.numbers.planned?.lines).toEqual([
			{ key: 'other', label: 'Class', value: '90 min · RPE 7' }
		]);
	});
});

// ---- The list -----------------------------------------------------------------------------------

function item(startedAt: string, fields: Partial<WorkoutListItem> = {}): WorkoutListItem {
	return {
		id: id(),
		kind: 'strength',
		discipline: 'powerlifting',
		sessionType: 'strength',
		title: 'Full body',
		planned: false,
		startedAt,
		durationSeconds: 58 * 60,
		sessionRpe: null,
		sessionLoad: null,
		strength: { sets: 3, exercises: 2 },
		run: null,
		other: null,
		...fields
	};
}

// Wednesday 11 November 2026.
const TODAY = '2026-11-11';

describe('pastRow', () => {
	it('groups a day by week, then by month, with its day word', () => {
		const rows = [
			item('2026-11-11T07:00:00.000Z'),
			item('2026-11-09T07:00:00.000Z'),
			item('2026-11-08T07:00:00.000Z'),
			item('2026-11-02T07:00:00.000Z'),
			item('2026-11-01T07:00:00.000Z'),
			item('2026-10-17T07:00:00.000Z'),
			item('2025-10-04T07:00:00.000Z')
		].map((i) => pastRow(i, LONDON, TODAY));
		expect(rows.map((r) => [r.group.key, r.group.label, r.lead])).toEqual([
			['this-week', 'This week', 'Today'],
			['this-week', 'This week', 'Mon'],
			['last-week', 'Last week', 'Sun'],
			['last-week', 'Last week', 'Mon'],
			['2026-11', 'November', 'Sun 1'],
			['2026-10', 'October', 'Sat 17'],
			['2025-10', 'October 2025', 'Sat 4']
		]);
	});

	it('reads the day in the owner’s time zone', () => {
		// 23:30 UTC on Tuesday the 10th is already Wednesday the 11th in Auckland.
		const at = '2026-11-10T23:30:00.000Z';
		expect(pastRow(item(at), { ...LONDON, timeZone: 'Pacific/Auckland' }, TODAY).lead).toBe(
			'Today'
		);
		expect(pastRow(item(at), LONDON, TODAY).lead).toBe('Tue');
		// And the first of the month in Auckland is still the 31st in London.
		const edge = '2026-10-31T12:30:00.000Z';
		expect(pastRow(item(edge), { ...LONDON, timeZone: 'Pacific/Auckland' }, TODAY).lead).toBe(
			'Sun 1'
		);
		expect(pastRow(item(edge), LONDON, TODAY).group.key).toBe('2026-10');
	});

	it('gives the title, the length and the figure that is read out', () => {
		const row = pastRow(item('2026-11-10T07:00:00.000Z'), LONDON, TODAY);
		expect(row).toMatchObject({ title: 'Full body', value: '58 min', figure: '3 sets' });
		expect(row.id).toMatch(/^row-/);
	});

	it('says the length as hours, and none when it is not known', () => {
		const long = item('2026-11-10T07:00:00.000Z', { durationSeconds: 62 * 60 });
		expect(pastRow(long, LONDON, TODAY).value).toBe('1 h 02');
		const unknown = item('2026-11-10T07:00:00.000Z', { durationSeconds: null });
		expect(pastRow(unknown, LONDON, TODAY).value).toBeNull();
	});

	it('says the figure that matters for its kind', () => {
		const run = item('2026-11-10T07:00:00.000Z', {
			kind: 'run',
			strength: null,
			run: { distanceMetres: 1400, durationSeconds: 480, paceSecondsPerKm: 343 }
		});
		expect(pastRow(run, LONDON, TODAY).figure).toBe('1.4 km');
		expect(pastRow(run, { ...LONDON, units: LB_MI }, TODAY).figure).toBe('0.87 mi');
		const one = item('2026-11-10T07:00:00.000Z', { strength: { sets: 1, exercises: 1 } });
		expect(pastRow(one, LONDON, TODAY).figure).toBe('1 set');
		const rated = item('2026-11-10T07:00:00.000Z', {
			kind: 'other',
			strength: null,
			sessionRpe: 7,
			other: { kind: 'class', durationMinutes: 60 }
		});
		expect(pastRow(rated, LONDON, TODAY).figure).toBe('RPE 7');
		const bare = item('2026-11-10T07:00:00.000Z', { kind: 'other', strength: null });
		expect(pastRow(bare, LONDON, TODAY).figure).toBeNull();
	});

	it('keeps a title as stored', () => {
		const long = item('2026-11-10T07:00:00.000Z', { title: 'A session with a very long name' });
		expect(pastRow(long, LONDON, TODAY).title).toBe('A session with a very long name');
	});
});

// ---- Parity with the v1 detail, which v2/16c deleted -----------------------------------------

/**
 * 16a pinned `detailView`, the v1 page's detail, in inline snapshots, so that 16c could prove what
 * the new rows keep. 16c deleted it; its output is written out below, field by field, for the same
 * three fixtures (a planned strength session, a planned run, a planned class), and each field is
 * found in the view the page draws now (`pastDetail`). Every number is kept. Five words change, on
 * purpose, each named in the test that finds it: the estimated 1RM is rounded to the half kilo; the
 * plan counts its working sets; a length reads `1 h 30` for `1 h 30 min`; the time of day is a stat
 * (Started); and the kind word, the tone dot and the eyebrow go, as the when-line replaces them.
 */
describe('the new detail keeps every number the v1 detail showed', () => {
	// The v1 fixtures' row ids: counted from 1 in each test, whatever ran before.
	beforeEach(() => {
		serial = 0;
	});

	const labelled = (rows: { label: string; value: string }[]) =>
		rows.map(({ label, value }) => [label, value]);

	/** The number in a words like 'Estimated 1RM · 123.3 kg'. */
	const kilos = (words: string) => Number(/([\d.]+) kg$/.exec(words)![1]);

	it('strength: id, title, notes, swaps, pain and every set as before', () => {
		const view = pastDetail(plannedStrength(), LONDON);

		// v1 `id` and `title`.
		expect(view.id).toBe('row-13');
		expect(view.title).toBe('Full body');
		// v1 `notes`.
		expect(view.notes).toEqual(['Felt strong']);
		// v1 `substitutions`: the same line under Every set and number.
		expect(view.numbers.substitutions).toEqual([
			'Lat pulldown → Pull-up · Equipment busy or missing'
		]);
		// v1 `pain`: the same title and note, the same row id.
		expect(view.numbers.pain).toEqual([
			{
				key: 'row-15',
				title: 'Back squat · Knee · Mild · Switched to a gentler option',
				note: 'A twinge at the bottom'
			}
		]);
		// v1 `segments` and `metrics`: none, and none now.
		expect(view.numbers.segments).toEqual([]);
		expect(view.segments).toEqual([]);
		expect(view.facts).toEqual([]);

		// v1 `exercises`: each exercise's key, id, name and every set (key, label, value, RPE, mark),
		// exactly, under Every set and number, in the same order.
		const sets = (n: number, from: number, value: string, rpe: string | null) =>
			Array.from({ length: n }, (_, i) => ({
				key: `row-${from + i}`,
				label: `Set ${i + 1}`,
				value,
				rpe,
				mark: null
			}));
		expect(view.numbers.exercises.map(({ best: _best, ...rest }) => rest)).toEqual([
			{
				key: '1:ex-back-squat',
				exerciseId: SQUAT,
				name: 'Back squat',
				sets: [
					{ key: 'row-1', label: 'Warm-up', value: '60 kg × 5', rpe: null, mark: null },
					{ key: 'row-2', label: 'Set 2', value: '100 kg × 5', rpe: 'RPE 8', mark: null },
					{ key: 'row-3', label: 'Set 3', value: '100 kg × 5', rpe: 'RPE 8', mark: null },
					{ key: 'row-4', label: 'Set 4', value: '100 kg × 5', rpe: 'RPE 8', mark: null }
				]
			},
			{
				key: '2:ex-bench-press',
				exerciseId: BENCH,
				name: 'Bench press',
				sets: sets(3, 5, '70 kg × 8', 'RPE 7')
			},
			{
				key: '3:ex-plank',
				exerciseId: PLANK,
				name: 'Plank',
				sets: sets(2, 8, '0:45', null)
			},
			{
				key: '4:ex-pull-up',
				exerciseId: PULL_UP,
				name: 'Pull-up',
				sets: sets(3, 10, '6 reps', null)
			}
		]);
		// ...and each exercise is a row of its own, which opens its last times, by the same id.
		expect(view.exercises.map((e) => [e.key, e.exerciseId, e.name])).toEqual([
			['1:ex-back-squat', SQUAT, 'Back squat'],
			['2:ex-bench-press', BENCH, 'Bench press'],
			['3:ex-plank', PLANK, 'Plank'],
			['4:ex-pull-up', PULL_UP, 'Pull-up']
		]);
	});

	it('strength: the estimates are rounded to the half kilo, on the best of an exercise and in a record', () => {
		const view = pastDetail(plannedStrength(), LONDON);
		// v1 `exercises[].best`: 'Estimated 1RM · 123.3 kg' and '· 99.01 kg'; null for plank and pull-up.
		const v1Best = ['Estimated 1RM · 123.3 kg', 'Estimated 1RM · 99.01 kg', null, null];
		const best = view.numbers.exercises.map((e) => e.best);
		expect(best).toEqual(['Estimated 1RM · 123.5 kg', 'Estimated 1RM · 99 kg', null, null]);
		v1Best.forEach((old, i) => {
			if (old === null) return expect(best[i]).toBeNull();
			// Within a quarter kilo of the figure it was, and a multiple of 0.5.
			expect(Math.abs(kilos(best[i]!) - kilos(old))).toBeLessThanOrEqual(0.25);
			expect((kilos(best[i]!) * 2) % 1).toBe(0);
		});
		// v1 `prs`: the same two records and the same previous bests; the estimate rounded (123.3 → 123.5).
		expect(view.numbers.prs).toEqual([
			'Back squat · Estimated 1RM 123.5 kg, was 100 kg',
			'Back squat · Rep max (5 reps) 100 kg, was 95 kg'
		]);
	});

	it('strength: the technical stats are the same, with the time of day first', () => {
		const view = pastDetail(plannedStrength(), LONDON);
		// v1 `eyebrow` 'Powerlifting · Wednesday 18 November · 18:00': the date leads the when-line,
		// the time is a stat, and the kind word and `tone` (the dot) are not drawn.
		expect(view.when).toBe('Wednesday 18 November · 58 min');
		expect(view).not.toHaveProperty('tone');
		expect(view).not.toHaveProperty('eyebrow');
		expect(JSON.stringify(view)).not.toContain('Powerlifting');
		// v1 `stats`, value for value (the duration '58 min' reads as it did).
		expect(labelled(view.numbers.stats)).toEqual([
			['Started', '18:00'],
			['Duration', '58 min'],
			['Working sets', '11'],
			['Volume', '3,180 kg'],
			['Session RPE', '7'],
			['Load', '406 AU']
		]);
	});

	it('strength: the plan against what was done counts the working sets of the plan', () => {
		const view = pastDetail(plannedStrength(), LONDON);
		// v1 `planned`: the title and each line; only Back squat changes, '3 of 4 sets' to '3 of 3 sets',
		// the plan's warm-up (one of its four sets) not being a working set.
		expect(view.numbers.planned?.title).toBe('Full body');
		expect(labelled(view.numbers.planned!.lines)).toEqual([
			['Back squat', '3 of 3 sets'],
			['Bench press', '3 of 3 sets'],
			['Plank', '2 of 3 sets'],
			['Lat pulldown', 'Done as Pull-up · 3 sets']
		]);
		expect(view.numbers.planned?.lines.map((l) => l.key)).toEqual(['p1', 'p2', 'p3', 'p4']);
	});

	it('a run: every segment, stat and the plan as before; its rows say the distance and the pace', () => {
		const planned = [planSegment('warm_up'), planSegment('interval'), planSegment('cool_down')];
		const logged = [
			segment(1, 'warm_up', { distanceMetres: 1500, durationSeconds: 540, paceSecondsPerKm: 360 }),
			segment(2, 'interval', { distanceMetres: 400, durationSeconds: 96, paceSecondsPerKm: 240 })
		];
		const view = pastDetail(runDetail({ planned, segments: logged }), LONDON);

		expect(view.id).toBe('row-3');
		expect(view.title).toBe('Intervals');
		expect(view.notes).toEqual([]);
		// v1 `segments`: the position and kind, then distance, time and pace, each segment's own line.
		expect(view.numbers.segments).toEqual([
			{ key: 'row-1', label: '1. Warm-up', value: '1.5 km · 9:00 · 6:00 /km' },
			{ key: 'row-2', label: '2. Interval', value: '0.4 km · 1:36 · 4:00 /km' }
		]);
		// The visible rows say the distance and the pace ('/km' as 'per km'); the time is in the line above.
		expect(view.segments.map((r) => [r.name, ...r.cols])).toEqual([
			['Warm-up', '1.5 km', '6:00 per km'],
			['Interval', '0.4 km', '4:00 per km']
		]);
		// v1 `eyebrow` 'Running · Tuesday 17 November · 07:00', `stats` (the distance and the time now
		// head the when-line as well) and `planned`.
		expect(view.when).toBe('Tuesday 17 November · 7.3 km in 38 min');
		expect(labelled(view.numbers.stats)).toEqual([
			['Started', '07:00'],
			['Duration', '38 min'],
			['Distance', '7.3 km'],
			['Pace', '5:12 /km'],
			['Avg HR', '168 bpm'],
			['Session RPE', '8'],
			['Load', '304 AU']
		]);
		expect(view.numbers.planned).toEqual({
			title: 'Intervals',
			lines: [{ key: 'run', label: 'Run', value: '3 segments' }]
		});
		// v1 `exercises`, `prs`, `substitutions`, `pain`, `metrics`: none, and none now.
		expect(view.exercises).toEqual([]);
		expect(view.numbers).toMatchObject({
			exercises: [],
			prs: [],
			substitutions: [],
			pain: []
		});
		expect(view.facts).toEqual([]);
	});

	it('a class: every metric, the note, the plan and the stats as before; the length loses its unit', () => {
		const view = pastDetail(classDetail(), LONDON);

		expect(view.id).toBe('row-1');
		expect(view.title).toBe('Muay Thai');
		// v1 `metrics`: each label and value, as a row of its own.
		expect(
			view.facts.filter((r) => r.key.startsWith('metric:')).map((r) => [r.name, ...r.cols])
		).toEqual([
			['Rounds', '6'],
			['Sparred', 'Yes'],
			['Round length', '3 min']
		]);
		// v1 `notes`.
		expect(view.notes).toEqual(['Pad rounds, then clinch']);
		// v1 `planned`.
		expect(view.numbers.planned).toEqual({
			title: 'Muay Thai',
			lines: [{ key: 'other', label: 'Class', value: '90 min · RPE 7' }]
		});
		// v1 `eyebrow` 'Class · Thursday 12 November · 18:00' and `stats`: the length reads '1 h 30'
		// for '1 h 30 min' (History's own words, 13.2); the rest as it was.
		expect(view.when).toBe('Thursday 12 November · 1 h 30 class');
		expect(labelled(view.numbers.stats)).toEqual([
			['Started', '18:00'],
			['Duration', '1 h 30'],
			['Session RPE', '7'],
			['Load', '630 AU']
		]);
		// v1 `exercises`, `segments`, `prs`, `substitutions`, `pain`: none, and none now.
		expect(view.exercises).toEqual([]);
		expect(view.segments).toEqual([]);
		expect(view.numbers).toMatchObject({
			exercises: [],
			segments: [],
			prs: [],
			substitutions: [],
			pain: []
		});
	});

	it('keeps a row’s key unique when a custom session records two metrics under one key', () => {
		const detail = classDetail();
		const { metrics } = detail.summary.other!;
		detail.summary.other!.metrics = [...metrics, { ...metrics[0]! }];
		const keys = pastDetail(detail, LONDON).facts.map((r) => r.key);
		expect(new Set(keys).size).toBe(keys.length);
	});
});

describe('the sets Fix can correct (spec v2/16 9.2)', () => {
	const squat = (setIndex: number, fields: Partial<CanonicalSet> = {}) =>
		setRow({ exerciseId: SQUAT, position: 1, setIndex, fields });
	const viewOf = (sets: CanonicalSet[], fields: Partial<CanonicalWorkout['workout']> = {}) =>
		pastDetail(detailOf(canonicalOf({ workout: workoutRow('strength', fields), sets })), LONDON);

	it('lists each performed set by exercise, in slot then set order, with its values as logged', () => {
		const warmup = squat(1, { isWarmup: true, weight: 60, rpe: null });
		const second = squat(2, { rpe: 8, missedReps: 1 });
		const plank = setRow({
			exerciseId: PLANK,
			position: 2,
			setIndex: 1,
			fields: { reps: null, weight: null, seconds: 45, rpe: null }
		});
		const { fix } = viewOf([plank, second, warmup]);
		expect(
			fix!.groups.map((g) => [g.exercise, g.sets.map((s) => [s.label, s.what, s.rpe])])
		).toEqual([
			[
				{ name: 'Back squat', measure: 'reps', loadType: 'external' },
				[
					['Warm-up', '60 kg × 5', null],
					['Set 2', '100 kg × 5', 'RPE 8']
				]
			],
			[{ name: 'Plank', measure: 'time', loadType: 'none' }, [['Set 1', '0:45', null]]]
		]);
		expect(fix!.groups[0]!.sets.map((s) => s.id)).toEqual([warmup.id, second.id]);
		expect(fix!.groups[0]!.sets[1]!.values).toEqual({
			reps: 5,
			seconds: null,
			metres: null,
			weight: 100,
			assistance: null,
			unit: 'kg',
			rpe: 8,
			missedReps: 1,
			isWarmup: false,
			isExtra: false
		});
	});

	it('leaves a skipped set and a deleted set out, and an exercise with nothing performed', () => {
		const kept = squat(1);
		const skipped = squat(2, { isSkipped: true });
		const gone = squat(3, { deletedAt: '2026-11-18T19:00:00.000Z' });
		const onlySkipped = setRow({
			exerciseId: BENCH,
			position: 2,
			setIndex: 1,
			fields: { isSkipped: true }
		});
		const { fix } = viewOf([kept, skipped, gone, onlySkipped]);
		expect(fix!.groups).toHaveLength(1);
		expect(fix!.groups[0]!.sets.map((s) => s.id)).toEqual([kept.id]);
	});

	it('is not offered with no set to correct, nor on a run or a class', () => {
		expect(viewOf([]).fix).toBeNull();
		expect(viewOf([squat(1, { isSkipped: true })]).fix).toBeNull();
		expect(pastDetail(classDetail(), LONDON).fix).toBeNull();
		expect(pastDetail(runDetail({ planned: null, segments: [] }), LONDON).fix).toBeNull();
	});
});
