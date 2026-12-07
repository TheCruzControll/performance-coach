import { describe, expect, it } from 'vitest';
import {
	changeRow,
	describeMutation,
	problemSentence,
	problemText,
	setValues,
	type ChangeRow,
	type DescribeContext
} from './describe';
import { createMutation, MUTATION_TYPES, type Mutation, type MutationPayloads } from './mutations';

const W = '00000000-0000-4000-8000-0000000000c1';
const SQUAT = '00000000-0000-4000-8000-0000000000e1';
const PULL = '00000000-0000-4000-8000-0000000000e2';
const SET = '00000000-0000-4000-8000-0000000000f1';
const at = '2026-11-07T08:00:00.000Z';

const done = {
	reps: 5,
	seconds: null,
	metres: null,
	weight: 100,
	assistance: null,
	unit: 'kg',
	rpe: 8,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
} as const satisfies MutationPayloads['set.edit'];
const slot = { position: 1, plannedLineage: null };

/** A valid payload of every type: a type without one fails pnpm check. */
const PAYLOADS: { [T in keyof MutationPayloads]: MutationPayloads[T] } = {
	'workout.start': {
		kind: 'strength',
		title: 'Lower body & pull',
		sessionType: 'strength',
		discipline: 'strength',
		plannedSessionId: null,
		plannedLineage: null,
		programId: null
	},
	'workout.update': { notes: 'Felt good' },
	'workout.finish': {},
	'workout.abandon': {},
	'set.log': { ...slot, setIndex: 3, exerciseId: SQUAT, ...done },
	'set.skip': { ...slot, setIndex: 2, exerciseId: SQUAT, unit: 'kg' },
	'set.edit': { ...done, reps: 4 },
	'set.delete': {},
	'exercise.skip': { ...slot, exerciseId: SQUAT, unit: 'kg', sets: [] },
	'exercise.substitute': {
		...slot,
		fromExerciseId: SQUAT,
		toExerciseId: PULL,
		reason: 'equipment_unavailable'
	},
	'exercise.dislike': { ...slot, fromExerciseId: SQUAT, toExerciseId: PULL, note: null },
	'exercise.create': {
		name: 'Sandbag shouldering',
		measure: 'reps',
		loadType: 'external',
		pattern: 'carry',
		primaryMuscles: ['glutes'],
		equipment: [],
		defaultSeconds: null
	} as unknown as MutationPayloads['exercise.create'],
	'exercise.note': { ...slot, exerciseId: SQUAT, note: 'Left knee felt stiff' },
	'pain.report': {
		...slot,
		exerciseId: SQUAT,
		area: null,
		severity: null,
		action: 'stopped',
		substitutionId: null,
		note: null
	},
	'run.log': { distanceMetres: 5000 },
	'run.segment': {
		position: 2,
		kind: 'interval',
		distanceMetres: 400,
		durationSeconds: null,
		avgHr: null,
		rpe: null
	} as unknown as MutationPayloads['run.segment'],
	'other.log': { kind: 'muay_thai', durationMinutes: 60, rpe: 7, metrics: [], notes: null } as never
};

const mutationOf = (type: keyof MutationPayloads): Mutation =>
	createMutation(type, {
		workoutId: W,
		entityId: type === 'set.edit' || type === 'set.delete' ? SET : undefined,
		at,
		payload: PAYLOADS[type]
	} as never) as Mutation;

const known: DescribeContext = {
	exerciseName: (id) => ({ [SQUAT]: 'Back squat', [PULL]: 'Pull-up' })[id],
	set: (id) => (id === SET ? { setIndex: 3, exerciseId: SQUAT } : undefined)
};
const forgotten: DescribeContext = { exerciseName: () => undefined, set: () => undefined };

describe('describeMutation', () => {
	it.each(MUTATION_TYPES)('words %s, with names and without', (type) => {
		for (const context of [known, forgotten]) {
			const words = describeMutation(mutationOf(type), context);
			expect(words.length).toBeGreaterThan(5);
			expect(words).not.toMatch(/undefined|null|NaN|\[object/);
		}
	});

	it('names the set, its exercise and its values', () => {
		expect(describeMutation(mutationOf('set.log'), known)).toBe('Set 3 of Back squat · 100 kg × 5');
		expect(describeMutation(mutationOf('set.edit'), known)).toBe(
			'Set 3 of Back squat · changed to 100 kg × 4'
		);
		expect(describeMutation(mutationOf('set.edit'), forgotten)).toBe(
			'A set · changed to 100 kg × 4'
		);
		expect(describeMutation(mutationOf('set.skip'), forgotten)).toBe(
			'Set 2 of an exercise · Skipped'
		);
		expect(describeMutation(mutationOf('exercise.substitute'), known)).toBe(
			'Back squat swapped for Pull-up'
		);
	});

	it('words a pain report naming no exercise as the session’s', () => {
		const session = { ...PAYLOADS['pain.report'], exerciseId: null };
		const report = createMutation('pain.report', { workoutId: W, at, payload: session });
		expect(describeMutation(report, known)).toBe('Pain during the session');
	});

	it('words each measure and load', () => {
		const none = { reps: null, seconds: null, metres: null, weight: null, assistance: null };
		expect(setValues({ ...none, reps: 8, unit: 'kg' })).toBe('8 reps');
		expect(setValues({ ...none, seconds: 45, unit: 'kg' })).toBe('0:45');
		expect(setValues({ ...none, metres: 400, unit: 'kg' })).toBe('400 m');
		expect(setValues({ ...none, reps: 6, assistance: 20, unit: 'lb' })).toBe(
			'6 reps · 20 lb assist'
		);
		expect(setValues({ ...none, reps: 5, weight: 102.5, unit: 'kg' })).toBe('102.5 kg × 5');
	});
});

describe('problemText', () => {
	it('words a refusal by its fields, else by its reason', () => {
		const refused = { reason: 'refused', message: 'A value is not valid' } as const;
		expect(
			problemText(
				{ ...refused, errors: { 'payload.weight': 'Up to 1000 kg', 'payload.rpe': 'RPE 1 to 10' } },
				0
			)
		).toBe('Weight: Up to 1000 kg · RPE: RPE 1 to 10');
		expect(problemText({ ...refused, errors: {}, message: 'Deleted on another device' }, 0)).toBe(
			'Deleted on another device'
		);
	});

	it('words a refused run segment’s fields as the run view names them', () => {
		const refused = { reason: 'refused', message: 'A value is not valid' } as const;
		const errors = {
			'payload.durationSeconds': 'Up to a day',
			'payload.distanceMetres': 'Above 0',
			'payload.avgHr': 'Heart rate between 20 and 250'
		};
		expect(problemText({ ...refused, errors }, 0)).toBe(
			'Time: Up to a day · Distance: Above 0 · Heart rate: Heart rate between 20 and 250'
		);
	});

	it('words a refused session’s duration, and a metric’s error at that metric', () => {
		const refused = { reason: 'refused', message: 'A value is not valid' } as const;
		const errors = {
			'payload.durationMinutes': 'Between 1 and 600 minutes',
			'payload.metrics.1.key': 'Kicks is not one of this session’s metrics'
		};
		expect(problemText({ ...refused, errors }, 0)).toBe(
			'Duration: Between 1 and 600 minutes · Metric: Kicks is not one of this session’s metrics'
		);
	});

	it('says how long a stuck change kept failing, and its last error', () => {
		const stuck = { reason: 'stuck', errors: {}, message: 'The server answered 500' } as const;
		expect(problemText(stuck, null)).toBe("Couldn't sync for a day: the server answered 500");
		expect(problemText(stuck, 50)).toBe("Couldn't sync after 50 tries: the server answered 500");
	});
});

describe('changeRow', () => {
	/** Every type with its label and value, with the names known: spec 6.2's table. */
	const ROWS = {
		'workout.start': { label: 'Lower body & pull started', value: null },
		'workout.update': { label: 'Notes and effort', value: null },
		'workout.finish': { label: 'Workout finished', value: null },
		'workout.abandon': { label: 'Workout abandoned', value: null },
		'set.log': { label: 'Back squat, set 3', value: '100 kg × 5' },
		'set.skip': { label: 'Back squat, set 2', value: 'Skipped' },
		'set.edit': { label: 'Back squat, set 3', value: 'Changed to 100 kg × 4' },
		'set.delete': { label: 'Back squat, set 3', value: 'Deleted' },
		'exercise.skip': { label: 'Back squat', value: 'The rest skipped' },
		'exercise.substitute': { label: 'Back squat swapped for Pull-up', value: null },
		'exercise.dislike': { label: 'Back squat swapped for Pull-up', value: 'Disliked' },
		'exercise.create': { label: 'Sandbag shouldering', value: 'New exercise' },
		'exercise.note': { label: 'Note on Back squat', value: null },
		'pain.report': { label: 'Pain during Back squat', value: null },
		'run.log': { label: 'Run details', value: null },
		'run.segment': { label: 'Run segment 2', value: null },
		'other.log': { label: 'Session details', value: null }
	} as const satisfies Record<keyof MutationPayloads, ChangeRow>;

	it.each(MUTATION_TYPES)('words %s as a label and its values', (type) => {
		expect(changeRow(mutationOf(type), known)).toEqual(ROWS[type]);
	});

	it('covers every mutation type', () => {
		expect(Object.keys(ROWS).sort()).toEqual([...MUTATION_TYPES].sort());
	});

	it('falls back to “an exercise” and “A set” once the names are gone', () => {
		const label = (type: keyof MutationPayloads) => changeRow(mutationOf(type), forgotten).label;
		expect(label('set.log')).toBe('An exercise, set 3');
		expect(label('set.skip')).toBe('An exercise, set 2');
		expect(label('set.edit')).toBe('A set');
		expect(label('set.delete')).toBe('A set');
		expect(label('exercise.skip')).toBe('An exercise');
		expect(label('exercise.substitute')).toBe('An exercise swapped for an exercise');
		expect(label('exercise.dislike')).toBe('An exercise swapped for an exercise');
		expect(label('pain.report')).toBe('Pain during an exercise');
	});

	it('words a pain report naming no exercise as the session’s', () => {
		const session = { ...PAYLOADS['pain.report'], exerciseId: null };
		const report = createMutation('pain.report', { workoutId: W, at, payload: session });
		expect(changeRow(report, known)).toEqual({ label: 'Pain during the session', value: null });
	});

	it('says an edit that only moved the effort by its effort', () => {
		const effort = (rpe: number | null) =>
			createMutation('set.edit', { workoutId: W, entityId: SET, at, payload: { ...done, rpe } });
		expect(changeRow(effort(9), known, done).value).toBe('Effort 9');
		expect(changeRow(effort(null), known, done).value).toBe('Effort cleared');
		expect(changeRow(effort(6), known, { ...done, rpe: null }).value).toBe('Effort 6');
	});

	it('says what an edit changed to when more than the effort moved, or nothing moved', () => {
		const edit = createMutation('set.edit', {
			workoutId: W,
			entityId: SET,
			at,
			payload: { ...done, reps: 4, rpe: 9 }
		});
		expect(changeRow(edit, known, done).value).toBe('Changed to 100 kg × 4');
		expect(changeRow(edit, known, { ...done, reps: 4, rpe: 9 }).value).toBe(
			'Changed to 100 kg × 4'
		);
		expect(changeRow(mutationOf('set.edit'), known, done).value).toBe('Changed to 100 kg × 4');
	});

	it('says what an edit changed to when no earlier change is known', () => {
		expect(changeRow(mutationOf('set.edit'), known).value).toBe('Changed to 100 kg × 4');
		expect(changeRow(mutationOf('set.edit'), known, null).value).toBe('Changed to 100 kg × 4');
	});
});

describe('problemSentence', () => {
	const refused = { reason: 'refused', message: 'A value is not valid' } as const;

	it('ends a refusal’s fields with a full stop', () => {
		expect(problemSentence({ ...refused, errors: { 'payload.weight': 'Up to 1000 kg' } }, 0)).toBe(
			'Weight: Up to 1000 kg.'
		);
		expect(
			problemSentence({ ...refused, errors: {}, message: 'Deleted on another device' }, 0)
		).toBe('Deleted on another device.');
	});

	it('ends a stuck change’s words with a full stop, after its tries or for a day', () => {
		const stuck = { reason: 'stuck', errors: {}, message: 'The server answered 500' } as const;
		expect(problemSentence(stuck, 50)).toBe(
			"Couldn't sync after 50 tries: the server answered 500."
		);
		expect(problemSentence(stuck, null)).toBe("Couldn't sync for a day: the server answered 500.");
	});

	it('adds no second stop to a message that ends in one, or in ! or ?', () => {
		for (const message of ['Nothing here.', 'Not today!', 'Why not?']) {
			expect(problemSentence({ ...refused, errors: {}, message }, 0)).toBe(message);
		}
	});

	it('leaves problemText as it was', () => {
		const problem = { ...refused, errors: { 'payload.weight': 'Up to 1000 kg' } };
		expect(problemText(problem, 0)).toBe('Weight: Up to 1000 kg');
	});
});
