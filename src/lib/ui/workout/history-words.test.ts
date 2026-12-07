import { describe, expect, it } from 'vitest';
import type { ExerciseHistory, HistorySet } from '#lib/client/workout/exercise-history.ts';
import type { LoadType, Measure } from '#lib/domain/training/vocabulary.ts';
import { setFields } from '#lib/domain/workout/logging.ts';
import { loadWords } from '../../../routes/(app)/progress/workouts/[[id]]/past-words.ts';
import {
	bestWords,
	dayOf,
	deviceRowWords,
	historyRowWords,
	offlineWords,
	repMaxWords,
	sheetTitle
} from './history-words.ts';

const SET: HistorySet = {
	id: 1,
	workoutId: '00000000-0000-4000-8000-0000000000a1',
	setIndex: 2,
	performedAt: '2026-11-04T23:30:00.000Z',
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
	isSkipped: false
};

describe('dayOf', () => {
	it('names the day an instant fell on, in the given time zone', () => {
		expect(dayOf(SET.performedAt, 'UTC')).toBe('Wed 4 Nov');
		expect(dayOf(SET.performedAt, 'Europe/Madrid')).toBe('Thu 5 Nov');
	});
});

describe('bestWords', () => {
	it('labels the best e1RM as an estimate, to the half kilo, in the unit its set was logged in', () => {
		expect(bestWords({ kind: 'estimated', value: 116.67, set: SET })).toBe(
			'Best estimated max 116.5 kg'
		);
		expect(bestWords({ kind: 'estimated', value: 123.4, set: SET })).toBe(
			'Best estimated max 123.5 kg'
		);
		const lb = { ...SET, weight: 225, unit: 'lb' as const };
		expect(bestWords({ kind: 'estimated', value: 120, set: lb })).toBe('Best estimated max 265 lb');
	});
});

const set = (fields: Partial<HistorySet> = {}): HistorySet => ({ ...SET, ...fields });
const session = (sets: HistorySet[]) => ({ at: SET.performedAt, sets });
const SQUAT = { measure: 'reps', loadType: 'external' } as const;

describe('historyRowWords', () => {
	it('is the day, the heaviest load and the working sets’ reps', () => {
		const sets = [set(), set(), set(), set()];
		expect(historyRowWords(session(sets), SQUAT, 'UTC')).toEqual({
			date: 'Wed 4 Nov',
			top: '100 kg',
			amounts: '5, 5, 5, 5'
		});
	});

	it('names the day of the first set, not the last', () => {
		const first = set({ performedAt: '2026-11-04T10:00:00.000Z' });
		const last = set({ performedAt: '2026-11-04T23:30:00.000Z' });
		expect(historyRowWords({ at: last.performedAt, sets: [first, last] }, SQUAT, 'UTC').date).toBe(
			'Wed 4 Nov'
		);
		expect(
			historyRowWords({ at: '2026-11-05T00:30:00.000Z', sets: [first, last] }, SQUAT, 'UTC').date
		).toBe('Wed 4 Nov');
	});

	it('lists each set’s reps in the order they were done, and the heaviest of different loads', () => {
		const sets = [
			set({ weight: 100, reps: 5 }),
			set({ weight: 102.5, reps: 4 }),
			set({ weight: 90, reps: 5 })
		];
		expect(historyRowWords(session(sets), SQUAT, 'UTC')).toMatchObject({
			top: '102.5 kg',
			amounts: '5, 4, 5'
		});
	});

	it('leaves out warm-ups and skipped sets', () => {
		const sets = [
			set({ isWarmup: true, weight: 60 }),
			set({ weight: 100 }),
			set({ isSkipped: true, weight: 120 })
		];
		expect(historyRowWords(session(sets), SQUAT, 'UTC')).toMatchObject({
			top: '100 kg',
			amounts: '5'
		});
	});

	it('says Not done, with no top, when every set was skipped, and Warm-up only for a warm-up', () => {
		expect(historyRowWords(session([set({ isSkipped: true })]), SQUAT, 'UTC')).toMatchObject({
			top: '',
			amounts: 'Not done'
		});
		expect(historyRowWords(session([set({ isWarmup: true })]), SQUAT, 'UTC')).toMatchObject({
			top: '',
			amounts: 'Warm-up only'
		});
	});

	it('says the longest hold of a timed exercise, and its times', () => {
		const held = { measure: 'time', loadType: 'none' } as const;
		const plank = [
			set({ reps: null, seconds: 45, weight: null }),
			set({ reps: null, seconds: 40, weight: null })
		];
		expect(historyRowWords(session(plank), held, 'UTC')).toMatchObject({
			top: '0:45',
			amounts: '0:45, 0:40'
		});
	});

	it('says a distance in metres, under the weight carried', () => {
		const carry = { measure: 'distance', loadType: 'external' } as const;
		const carries = [
			set({ reps: null, metres: 400, weight: 32 }),
			set({ reps: null, metres: 400, weight: 32 })
		];
		expect(historyRowWords(session(carries), carry, 'UTC')).toMatchObject({
			top: '32 kg',
			amounts: '400 m, 400 m'
		});
	});

	it('says Bodyweight when no working set has a weight', () => {
		const pullUp = { measure: 'reps', loadType: 'bodyweight' } as const;
		expect(
			historyRowWords(
				session([set({ reps: 8, weight: null }), set({ reps: 7, weight: null })]),
				pullUp,
				'UTC'
			)
		).toMatchObject({ top: 'Bodyweight', amounts: '8, 7' });
		const none = { measure: 'reps', loadType: 'none' } as const;
		expect(historyRowWords(session([set({ weight: null })]), none, 'UTC').top).toBe('Bodyweight');
	});

	it('signs an added weight with a plus and the least help with a minus (U+2212)', () => {
		const pullUp = { measure: 'reps', loadType: 'bodyweight' } as const;
		expect(historyRowWords(session([set({ reps: 6, weight: 10 })]), pullUp, 'UTC').top).toBe(
			'+10 kg'
		);
		const assisted = { measure: 'reps', loadType: 'assisted' } as const;
		const help = [set({ weight: null, assistance: 30 }), set({ weight: null, assistance: 20 })];
		expect(historyRowWords(session(help), assisted, 'UTC').top).toBe('\u221220 kg');
	});

	it('keeps a set’s own unit', () => {
		const lb = [set({ weight: 225, unit: 'lb' })];
		expect(historyRowWords(session(lb), SQUAT, 'UTC').top).toBe('225 lb');
	});

	it('reads the measure and the load off the sets when the exercise is not known', () => {
		expect(historyRowWords(session([set()]), undefined, 'UTC')).toMatchObject({
			top: '100 kg',
			amounts: '5'
		});
		const timed = [set({ reps: null, seconds: 30, weight: null })];
		expect(historyRowWords(session(timed), undefined, 'UTC')).toMatchObject({
			top: '0:30',
			amounts: '0:30'
		});
		const helped = [set({ weight: null, assistance: 20 })];
		expect(historyRowWords(session(helped), undefined, 'UTC').top).toBe('\u221220 kg');
	});

	it('counts the sets when a set holds no amount', () => {
		const none = [set({ reps: null }), set({ reps: null })];
		expect(historyRowWords(session(none), SQUAT, 'UTC').amounts).toBe('2 sets');
		expect(historyRowWords(session([set({ reps: null })]), SQUAT, 'UTC').amounts).toBe('1 set');
	});

	it('shows the load History’s exercise row shows, for every kind of exercise and set', () => {
		const cases: { measure: Measure; loadType: LoadType; sets: HistorySet[] }[] = [
			{ measure: 'reps', loadType: 'external', sets: [set(), set({ reps: 8, weight: 90 })] },
			{
				measure: 'reps',
				loadType: 'external',
				sets: [set({ weight: 225, unit: 'lb' }), set({ weight: 100 })]
			},
			{
				measure: 'reps',
				loadType: 'bodyweight',
				sets: [set({ weight: 10, reps: 6 }), set({ weight: null })]
			},
			{ measure: 'reps', loadType: 'bodyweight', sets: [set({ weight: null, reps: 8 })] },
			{
				measure: 'reps',
				loadType: 'assisted',
				sets: [set({ weight: null, assistance: 30 }), set({ weight: null, assistance: 20 })]
			},
			{ measure: 'reps', loadType: 'assisted', sets: [set({ weight: null, assistance: null })] },
			{
				measure: 'distance',
				loadType: 'external',
				sets: [
					set({ reps: null, metres: 400, weight: 32 }),
					set({ reps: null, metres: 800, weight: 24 })
				]
			},
			{
				measure: 'reps',
				loadType: 'none',
				sets: [set({ weight: null }), set({ weight: null, reps: null })]
			}
		];
		for (const { measure, loadType, sets } of cases) {
			const row = historyRowWords(session(sets), { measure, loadType }, 'UTC');
			// History's own row says nothing for bodyweight alone; this line says so.
			expect(row.top, `${measure} ${loadType} load`).toBe(
				loadWords(sets, setFields(measure, loadType)) || 'Bodyweight'
			);
		}
	});
});

describe('deviceRowWords', () => {
	it('is the session this device holds, on its own day, with no exercise to read', () => {
		const { id: _id, workoutId: _w, setIndex: _s, performedAt: _p, isSkipped: _k, ...logged } = SET;
		expect(deviceRowWords({ date: '2026-11-02', sets: [logged, logged, logged, logged] })).toEqual({
			date: 'Mon 2 Nov',
			top: '100 kg',
			amounts: '5, 5, 5, 5'
		});
	});

	it('reads an added weight as the history’s lines do when its opener knew the exercise', () => {
		const { id: _id, workoutId: _w, setIndex: _s, performedAt: _p, isSkipped: _k, ...logged } = SET;
		const previous = { date: '2026-11-02', sets: [{ ...logged, weight: 10 }] };
		expect(deviceRowWords(previous).top).toBe('10 kg');
		expect(deviceRowWords(previous, { measure: 'reps', loadType: 'bodyweight' }).top).toBe(
			'+10 kg'
		);
	});
});

describe('repMaxWords', () => {
	it('is the reps, the weight lifted in the unit it was logged in, and the day', () => {
		expect(repMaxWords({ reps: 5, weightKg: 100, set: SET }, undefined, 'UTC')).toEqual({
			date: '5 reps',
			top: '100 kg',
			amounts: 'Wed 4 Nov'
		});
		expect(
			repMaxWords(
				{ reps: 1, weightKg: 102.058, set: { ...SET, weight: 225, unit: 'lb' } },
				undefined,
				'UTC'
			)
		).toEqual({
			date: '1 rep',
			top: '225 lb',
			amounts: 'Wed 4 Nov'
		});
	});

	it('signs a load as the session lines do: an added weight with a plus, a barbell weight bare', () => {
		const added = { measure: 'reps', loadType: 'bodyweight' } as const;
		const barbell = { measure: 'reps', loadType: 'external' } as const;
		const max = { reps: 8, weightKg: 10, set: { ...SET, weight: 10 } };
		expect(repMaxWords(max, added, 'UTC').top).toBe('+10 kg');
		expect(repMaxWords(max, barbell, 'UTC').top).toBe('10 kg');
		// The same words as the session line says for the same set.
		const session = historyRowWords(
			{ at: SET.performedAt, sets: [{ ...SET, weight: 10 }] },
			added,
			'UTC'
		);
		expect(repMaxWords(max, added, 'UTC').top).toBe(session.top);
	});
});

const BENCH = '00000000-0000-4000-8000-0000000000b1';
const LOADED: ExerciseHistory = {
	exercise: { id: BENCH, name: 'Bench press', measure: 'reps', loadType: 'external' },
	previous: null,
	sets: [SET],
	next: null,
	records: { bestE1rm: null, repMaxes: [] }
};

describe('sheetTitle', () => {
	it('is the name the sheet was opened with, then ‘last times’', () => {
		expect(sheetTitle({ exerciseId: BENCH, name: 'Barbell bench' }, LOADED)).toBe(
			'Barbell bench, last times'
		);
		expect(sheetTitle({ exerciseId: BENCH, name: 'Barbell bench' }, null)).toBe(
			'Barbell bench, last times'
		);
	});

	it('opened by exercise id alone, is the loaded history’s name, and a plain title until then', () => {
		expect(sheetTitle({ exerciseId: BENCH }, LOADED)).toBe('Bench press, last times');
		expect(sheetTitle({ exerciseId: BENCH }, null)).toBe('Exercise history');
		expect(sheetTitle(null, null)).toBe('Exercise history');
	});
});

describe('offlineWords', () => {
	it('opened by exercise id alone, says the history needs a connection, in one line', () => {
		expect(offlineWords({ exerciseId: BENCH })).toBe(
			'Exercise history needs a connection. Connect, then try again.'
		);
	});

	it('opened with a name and no session, says it holds no earlier sets, in one line', () => {
		for (const request of [
			{ exerciseId: BENCH, name: 'Bench press' },
			{ exerciseId: BENCH, name: 'Bench press', fallback: null }
		]) {
			expect(offlineWords(request)).toBe(
				'You’re offline. This device holds no earlier sets of this exercise.'
			);
		}
	});
});
