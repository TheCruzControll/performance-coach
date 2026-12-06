/**
 * The exercise detail's load (load.ts) on a hand-built analytics result: the lift is worded
 * (lift.ts, whose own cases are lift.test.ts) in the profile's units and its sub-screens come
 * with it, a recent session carries the workout's client id (the id History's link names, never
 * the row's), an unknown id is a 404 recorded nowhere, and a failed read, or a failure while
 * wording, is recorded and said (the load-failed state), never thrown.
 */
import { isHttpError } from '@sveltejs/kit';
import { describe, expect, it, vi } from 'vitest';
import { periodWindow, trendWindow } from '#lib/domain/analytics/periods.ts';
import type { TrendResult } from '#lib/domain/analytics/trend.ts';
import type { ExerciseAnalytics } from '#lib/server/services/analytics/exercise.ts';
import type { Figure } from '#lib/server/services/analytics/strength.ts';
import { TrainingNotFoundError, type TrainingDeps } from '#lib/server/services/training/shared.ts';
import { loadExerciseDetail, type ExerciseDetailRequest } from './load.ts';

/** A Wednesday; the 12 complete weeks run 10 Aug – 1 Nov, this week from 2 Nov. */
const TODAY = '2026-11-04';
const FIRST = '2026-01-05';

const rising = {
	verdict: 'real_trend',
	direction: 'up',
	good: true,
	n: 12
} as unknown as TrendResult;

/** Three complete weeks with estimates (100, gap, 110 kg) and this week's 112 kg, so far. */
function e1rmFigure(): Figure {
	const window = periodWindow(TODAY, '12w', FIRST);
	const series = [
		{ at: '2026-10-12', value: 100, inProgress: false, text: '220.5 lb' },
		{ at: '2026-10-19', value: null, inProgress: false, text: null },
		{ at: '2026-10-26', value: 110, inProgress: false, text: '242.5 lb' },
		{ at: '2026-11-02', value: 112, inProgress: true, text: '246.9 lb' }
	];
	return {
		metric: 'e1rm',
		label: 'Estimated 1RM',
		kind: 'estimated',
		method: 'How it is worked out.',
		caveat: 'An estimate.',
		availability: { ready: true },
		value: { text: '242.5 lb', value: 110 },
		comparison: {
			metric: 'e1rm',
			value: 110,
			previous: 100,
			delta: 10,
			pct: 10,
			change: 'better',
			words: ''
		},
		trend: { metric: 'e1rm', window: trendWindow(window), result: rising },
		goodness: null,
		series
	};
}

function analytics(parts: Partial<ExerciseAnalytics> = {}): ExerciseAnalytics {
	const window = periodWindow(TODAY, '12w', FIRST);
	const e1rm = e1rmFigure();
	return {
		window,
		trendWindow: trendWindow(window),
		units: { weight: 'lb', distance: 'mi' },
		exercise: {
			id: 'ex-bench',
			key: 'bench_press',
			name: 'Bench press',
			pattern: 'horizontal_push',
			measure: 'reps',
			loadType: 'external',
			primaryMuscles: ['chest', 'triceps', 'front_delts'],
			custom: false,
			retired: false
		} as unknown as ExerciseAnalytics['exercise'],
		availability: { ready: true },
		e1rm: {
			...e1rm,
			markers: [
				// Tested on Thursday 29 Oct: the week of 26 Oct, beside that week's 110 kg estimate.
				{ kind: 'measured', label: 'Measured', on: '2026-10-29', kg: 120, text: '264.6 lb' },
				// Undated: listed, never plotted.
				{
					kind: 'estimated',
					label: 'Estimated · from your profile',
					on: null,
					kg: 125,
					text: '275.6 lb'
				}
			] as unknown as ExerciseAnalytics['e1rm']['markers']
		},
		topSets: {
			...e1rm,
			sessions: [
				{
					workoutId: 'w1',
					on: '2026-10-12',
					inProgress: false,
					kg: 90,
					reps: 5,
					text: '198.4 lb × 5'
				},
				{
					workoutId: 'w3',
					on: '2026-11-02',
					inProgress: true,
					kg: 95,
					reps: 5,
					text: '209.4 lb × 5'
				}
			]
		},
		repMaxes: [
			{
				reps: 1,
				record: { value: 105, text: '231.5 lb', on: '2026-10-26', workoutId: 'w2', setId: 's1' },
				previous: { value: 100, text: '220.5 lb', on: '2026-10-12', workoutId: 'w1' }
			},
			{ reps: 2, record: null, previous: null }
		],
		prs: {
			e1rm: [
				{ on: '2026-10-19', text: '231.5 lb' },
				{ on: '2026-10-26', text: '242.5 lb' }
			].map(({ on, text }, i) => ({
				kind: 'e1rm',
				label: 'Estimated 1RM',
				workoutId: `w${i + 2}`,
				on,
				setId: 's',
				reps: null,
				value: 105 + 5 * i,
				previous: { value: 100 + 5 * i, on: '2026-10-12', workoutId: 'w1' },
				estimated: true,
				text,
				previousText: i === 0 ? '220.5 lb' : '231.5 lb'
			})),
			volume: [],
			repMax: [],
			mostReps: []
		},
		rpeDeviation: { ...e1rm, metric: 'rpe_deviation', kind: 'calculated', value: null },
		recent: [
			{
				workoutId: 'w3',
				clientId: '9b1f0c52-4d6e-4a57-8f0e-7c2a3d5e6f10',
				title: 'Strength A',
				status: 'completed',
				startedAt: new Date('2026-11-02T15:00:00Z'),
				on: '2026-11-02',
				sets: [
					{ isWarmup: true, isSkipped: false, weightKg: 60, reps: 5 },
					{ isWarmup: false, isSkipped: false, weightKg: 95, reps: 5 },
					{ isWarmup: false, isSkipped: false, weightKg: 95, reps: 6 },
					{ isWarmup: false, isSkipped: true, weightKg: 140, reps: 5 }
				]
			}
		] as unknown as ExerciseAnalytics['recent'],
		...parts
	};
}

describe('loadExerciseDetail', () => {
	const request: ExerciseDetailRequest = {
		exerciseId: 'ex-bench',
		period: '4w',
		origin: { requestId: 'req-1', method: 'GET', path: '/progress/exercises/ex-bench' }
	};
	const db = {} as NonNullable<TrainingDeps['db']>;
	const NOW = new Date('2026-11-04T12:00:00Z');
	const today = vi.fn(async () => TODAY);

	it('reads the lift for the asked period on the owner’s day, and words it', async () => {
		const read = vi.fn(async () => analytics());
		const data = await loadExerciseDetail('owner-1', request, NOW, { db, analytics: read, today });
		expect(read).toHaveBeenCalledWith(db, 'owner-1', 'ex-bench', { period: '4w', today: TODAY });
		expect(data).toMatchObject({
			failed: false,
			period: '4w',
			lift: { id: 'ex-bench', name: 'Bench press' }
		});
		// In the profile's units: its best set is as the service words it.
		if (data.failed) throw new Error('the read failed');
		expect(data.lift.rows.find((r) => r.testid === 'best-set')?.value).toBe('209.4 lb × 5');
	});

	it('gives each recent session the workout’s client id, which History’s link names', async () => {
		const data = await loadExerciseDetail('owner-1', request, NOW, {
			db,
			analytics: async () => analytics(),
			today
		});
		if (data.failed) throw new Error('the read failed');
		// The row's own id (`w3`) opens 'Nothing here'; the client id opens the workout.
		expect(data.lift.sessions).toMatchObject({
			kind: 'some',
			rows: [{ id: '9b1f0c52-4d6e-4a57-8f0e-7c2a3d5e6f10', title: 'Mon 2 Nov' }]
		});
	});

	it('turns an unknown or foreign id into a 404, recording nothing', async () => {
		const record = vi.fn(async () => null);
		const thrown = await loadExerciseDetail('owner-1', request, NOW, {
			db,
			analytics: async () => {
				throw new TrainingNotFoundError('exercise');
			},
			record,
			today
		}).catch((error: unknown) => error);
		expect(isHttpError(thrown, 404)).toBe(true);
		expect(record).not.toHaveBeenCalled();
	});

	it('records a failed read and returns the failed state, never throwing', async () => {
		const error = new Error('connection reset');
		const record = vi.fn(async () => null);
		const data = await loadExerciseDetail('owner-1', request, NOW, {
			db,
			analytics: async () => {
				throw error;
			},
			record,
			today
		});
		expect(data).toEqual({ failed: true, period: '4w' });
		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				error,
				kind: 'load',
				status: 500,
				requestId: 'req-1',
				context: { load: 'progress-exercise', period: '4w' }
			}),
			{ db: undefined }
		);
	});

	it('records a failure while wording the lift too, and returns the failed state', async () => {
		const record = vi.fn(async () => null);
		const broken = { ...analytics(), e1rm: undefined } as unknown as ExerciseAnalytics;
		const data = await loadExerciseDetail('owner-1', request, NOW, {
			db,
			analytics: async () => broken,
			record,
			today
		});
		expect(data).toEqual({ failed: true, period: '4w' });
		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				kind: 'load',
				context: { load: 'progress-exercise', period: '4w' }
			}),
			{ db: undefined }
		);
	});
});
