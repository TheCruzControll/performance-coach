import { describe, expect, it } from 'vitest';
import type { ExerciseHistory, HistorySet } from '#lib/client/workout/exercise-history.ts';
import type { LoadType, Measure } from '#lib/domain/training/vocabulary.ts';
import { setFields } from '#lib/domain/workout/logging.ts';
import { loadWords, setsWords } from '../../../routes/(app)/progress/workouts/[[id]]/past-words.ts';
import {
	bestWords,
	dayOf,
	deviceSessionWords,
	offlineWords,
	sessionWords,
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

describe('sessionWords', () => {
	it('is the day, the working sets and the heaviest load', () => {
		const sets = [set(), set(), set(), set()];
		expect(sessionWords(session(sets), SQUAT, 'UTC')).toEqual({
			day: 'Wed 4 Nov',
			sets: '4 × 5',
			load: '100 kg'
		});
	});

	it('gives a range of reps, least to most, and the heaviest of different loads', () => {
		const sets = [
			set({ weight: 100, reps: 5 }),
			set({ weight: 102.5, reps: 4 }),
			set({ weight: 90, reps: 5 })
		];
		expect(sessionWords(session(sets), SQUAT, 'UTC')).toMatchObject({
			sets: '3 × 4–5',
			load: '102.5 kg'
		});
	});

	it('leaves out warm-ups and skipped sets', () => {
		const sets = [
			set({ isWarmup: true, weight: 60 }),
			set({ weight: 100 }),
			set({ isSkipped: true, weight: 120 })
		];
		expect(sessionWords(session(sets), SQUAT, 'UTC')).toMatchObject({
			sets: '1 × 5',
			load: '100 kg'
		});
	});

	it('says Not done, with no load, when every set was skipped, and Warm-up only for a warm-up', () => {
		expect(sessionWords(session([set({ isSkipped: true })]), SQUAT, 'UTC')).toMatchObject({
			sets: 'Not done',
			load: ''
		});
		expect(sessionWords(session([set({ isWarmup: true })]), SQUAT, 'UTC')).toMatchObject({
			sets: 'Warm-up only',
			load: ''
		});
	});

	it('says a time as a duration and a distance in metres', () => {
		const held = { measure: 'time', loadType: 'none' } as const;
		const plank = [
			set({ reps: null, seconds: 45, weight: null }),
			set({ reps: null, seconds: 45, weight: null })
		];
		expect(sessionWords(session(plank), held, 'UTC')).toMatchObject({ sets: '2 × 0:45', load: '' });
		const carry = { measure: 'distance', loadType: 'external' } as const;
		const carries = [
			set({ reps: null, metres: 400, weight: 32 }),
			set({ reps: null, metres: 400, weight: 32 })
		];
		expect(sessionWords(session(carries), carry, 'UTC')).toMatchObject({
			sets: '2 × 400 m',
			load: '32 kg'
		});
	});

	it('signs an added weight with a plus and the least help with a minus (U+2212)', () => {
		const pullUp = { measure: 'reps', loadType: 'bodyweight' } as const;
		expect(sessionWords(session([set({ reps: 6, weight: 10 })]), pullUp, 'UTC').load).toBe(
			'+10 kg'
		);
		expect(sessionWords(session([set({ reps: 6, weight: null })]), pullUp, 'UTC').load).toBe('');
		const assisted = { measure: 'reps', loadType: 'assisted' } as const;
		const help = [set({ weight: null, assistance: 30 }), set({ weight: null, assistance: 20 })];
		expect(sessionWords(session(help), assisted, 'UTC').load).toBe('\u221220 kg');
	});

	it('keeps a set’s own unit', () => {
		const lb = [set({ weight: 225, unit: 'lb' })];
		expect(sessionWords(session(lb), SQUAT, 'UTC').load).toBe('225 lb');
	});

	it('reads the measure and the load off the sets when the exercise is not known', () => {
		expect(sessionWords(session([set()]), undefined, 'UTC')).toMatchObject({
			sets: '1 × 5',
			load: '100 kg'
		});
		const timed = [set({ reps: null, seconds: 30, weight: null })];
		expect(sessionWords(session(timed), undefined, 'UTC')).toMatchObject({
			sets: '1 × 0:30',
			load: ''
		});
		const helped = [set({ weight: null, assistance: 20 })];
		expect(sessionWords(session(helped), undefined, 'UTC').load).toBe('\u221220 kg');
	});

	it('is the same row History’s exercise row draws, for every kind of exercise and set', () => {
		const cases: { measure: Measure; loadType: LoadType; sets: HistorySet[] }[] = [
			{ measure: 'reps', loadType: 'external', sets: [set(), set({ reps: 8, weight: 90 })] },
			{
				measure: 'reps',
				loadType: 'external',
				sets: [set({ isWarmup: true }), set({ isSkipped: true })]
			},
			{ measure: 'reps', loadType: 'external', sets: [set({ isWarmup: true })] },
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
				measure: 'time',
				loadType: 'none',
				sets: [
					set({ reps: null, seconds: 30, weight: null }),
					set({ reps: null, seconds: 45, weight: null })
				]
			},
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
			const row = sessionWords(session(sets), { measure, loadType }, 'UTC');
			expect(row.sets, `${measure} ${loadType} sets`).toBe(setsWords(sets, measure));
			expect(row.load, `${measure} ${loadType} load`).toBe(
				loadWords(sets, setFields(measure, loadType))
			);
		}
	});
});

describe('deviceSessionWords', () => {
	it('is the session this device holds, on its own day, with no exercise to read', () => {
		const { id: _id, workoutId: _w, setIndex: _s, performedAt: _p, isSkipped: _k, ...logged } = SET;
		expect(
			deviceSessionWords({ date: '2026-11-02', sets: [logged, logged, logged, logged] })
		).toEqual({
			day: 'Mon 2 Nov',
			sets: '4 × 5',
			load: '100 kg'
		});
	});

	it('reads an added weight as the history’s rows do when its opener knew the exercise', () => {
		const { id: _id, workoutId: _w, setIndex: _s, performedAt: _p, isSkipped: _k, ...logged } = SET;
		const previous = { date: '2026-11-02', sets: [{ ...logged, weight: 10 }] };
		expect(deviceSessionWords(previous).load).toBe('10 kg');
		expect(deviceSessionWords(previous, { measure: 'reps', loadType: 'bodyweight' }).load).toBe(
			'+10 kg'
		);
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
