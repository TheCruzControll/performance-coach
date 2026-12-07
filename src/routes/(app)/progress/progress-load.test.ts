/**
 * loadProgress (load.ts): the home's read and what it hands on, the views' reads and the failed
 * state. The home's and the views' words and rows are tested in screens/*.test.ts; here each is
 * replaced by a fixed object, so these tests are about what the load asks for and what it returns:
 * which service each view reads, with the day of which first, and which screen builds it. The home
 * also reads the weight (its Body weight row), after its review prompt and on the same handle.
 */
import { describe, expect, it, vi } from 'vitest';
import { periodWindow, type Period } from '#lib/domain/analytics/periods.ts';
import type { ProgressOverview } from '#lib/server/services/analytics/overview.ts';
import type { WeightView } from '#lib/server/services/weight/index.ts';
import type { TrainingDeps } from '#lib/server/services/training/shared.ts';
import type { ReviewPromptView } from '#lib/ui/analytics/review-prompt.ts';
import { loadProgress, type ProgressRequest } from './load.ts';
import { RANGE_WEEKS } from './strength-data.ts';
import type { HomeData, ProgressScreen } from './screen.ts';

/** A Wednesday: Monday to Wednesday are the week in progress. */
const TODAY = '2026-11-04';
const FIRST = '2026-01-05';

const HOME = {
	list: {
		period: '4w',
		subline: 'Nothing has slipped',
		rows: [],
		reviews: { value: null, href: '/progress/reviews' }
	},
	screen: {
		view: 'overview',
		stage: 'history',
		label: 'Back squat',
		statement: 'Your back squat is up',
		window: null,
		chart: null,
		rows: [],
		wide: false,
		recent: [],
		more: null,
		how: { method: [], figures: [], lines: [], twins: [] },
		state: null
	}
} as unknown as HomeData;

const { homeData } = vi.hoisted(() => ({ homeData: vi.fn(() => HOME) }));
vi.mock('./screens/home.ts', () => ({ homeData }));

/** Each view's screen, replaced: it says which builder made it, from which dashboard. */
const built = vi.hoisted(
	() => (view: string) => vi.fn((d: unknown) => ({ view, from: d }) as unknown as ProgressScreen)
);
const screens = vi.hoisted(() => ({
	strengthScreen: built('strength'),
	runningScreen: built('running'),
	muayThaiScreen: built('muay-thai'),
	loadScreen: built('load'),
	consistencyScreen: built('consistency'),
	recoveryScreen: built('recovery'),
	weightScreen: built('weight')
}));
vi.mock('./screens/strength.ts', () => ({ strengthScreen: screens.strengthScreen }));
vi.mock('./screens/running.ts', () => ({ runningScreen: screens.runningScreen }));
vi.mock('./screens/muay-thai.ts', () => ({ muayThaiScreen: screens.muayThaiScreen }));
vi.mock('./screens/load.ts', () => ({ loadScreen: screens.loadScreen }));
vi.mock('./screens/consistency.ts', () => ({ consistencyScreen: screens.consistencyScreen }));
vi.mock('./screens/recovery.ts', () => ({ recoveryScreen: screens.recoveryScreen }));
vi.mock('./screens/weight.ts', () => ({ weightScreen: screens.weightScreen }));

/** The overview a read returns: the period's window, and nothing the mocked home reads. */
function overview(period: Period): ProgressOverview {
	return { period, window: periodWindow(TODAY, period, FIRST) } as unknown as ProgressOverview;
}

/** The weight read: its stats are all the home takes of it. */
const STATS = { latest: { day: '2026-11-03', weight: 80 }, trend: 80 };
const weightView = () => ({ stats: STATS, unit: 'kg' }) as unknown as WeightView;

describe('loadProgress', () => {
	const request: ProgressRequest = {
		view: 'overview',
		period: '4w',
		origin: { requestId: 'req-1', method: 'GET', path: '/progress', routeId: '/(app)/progress' }
	};
	const db = {} as NonNullable<TrainingDeps['db']>;
	const NOW = new Date('2026-11-04T12:00:00Z');
	const today = vi.fn(async () => TODAY);

	const review: ReviewPromptView = {
		...{ kind: 'weekly', state: 'reviewed', title: 'Your week in review', summary: 'A hard week.' },
		...{ href: '/progress/reviews/w-2026-10-26', create: null, notReady: 'Ready after Sunday' }
	};

	it('reads the overview for the asked period on the owner today, then its review prompt and the weight, and composes the home', async () => {
		homeData.mockClear();
		const order: string[] = [];
		const read = vi.fn(async () => (order.push('overview'), overview('4w')));
		const prompt = vi.fn(async () => (order.push('prompt'), review));
		const weight = vi.fn(async () => (order.push('weight'), weightView()));
		const data = await loadProgress('owner-1', request, NOW, {
			db,
			overview: read,
			today,
			prompt,
			weight
		});
		expect(today).toHaveBeenCalledWith('owner-1', NOW, { db });
		expect(read).toHaveBeenCalledWith(db, 'owner-1', { period: '4w', today: TODAY });
		// The home writes the due reviews first (v2/17h), recorded under this request when one fails.
		expect(prompt).toHaveBeenCalledWith('owner-1', TODAY, {
			...{ db, write: true },
			origin: request.origin
		});
		// The Body weight row's read: the period's, on the owner's day and the same handle, after the prompt.
		expect(weight).toHaveBeenCalledExactlyOnceWith('owner-1', '4w', TODAY, { db });
		expect(order).toEqual(['overview', 'prompt', 'weight']);
		expect(homeData).toHaveBeenCalledWith({
			overview: overview('4w'),
			weight: STATS,
			review
		});
		// With the day it read for (v2/14g: the page reads the home again on another day).
		expect(data).toEqual({
			failed: false,
			view: 'overview',
			period: '4w',
			home: HOME,
			today: TODAY
		});
	});

	it('records a failed weight read as progressWeight, and the home loads without the row', async () => {
		homeData.mockClear();
		const error = new Error('lock timeout');
		const record = vi.fn(async () => null);
		const data = await loadProgress('owner-1', request, NOW, {
			db,
			overview: async () => overview('4w'),
			prompt: async () => review,
			weight: async () => {
				throw error;
			},
			record,
			today
		});
		expect(homeData).toHaveBeenCalledWith({ overview: overview('4w'), weight: null, review });
		expect(data).toMatchObject({ failed: false, view: 'overview', home: HOME });
		expect(record).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				error,
				kind: 'load',
				status: 500,
				requestId: 'req-1',
				context: { load: 'progressWeight' }
			}),
			{ db: undefined }
		);
	});

	it('does not read the review prompt or the weight for the home’s How page, which draws neither row (v2/15a)', async () => {
		homeData.mockClear();
		const prompt = vi.fn(async () => review);
		const weight = vi.fn(async () => {
			throw new Error('not for the How page');
		});
		const record = vi.fn(async () => null);
		const data = await loadProgress(
			'owner-1',
			{ ...request, load: 'progressDetail', detail: 'how' },
			NOW,
			{ db, overview: async () => overview('4w'), today, prompt, weight, record }
		);
		expect(prompt).not.toHaveBeenCalled();
		expect(weight).not.toHaveBeenCalled();
		expect(homeData).toHaveBeenCalledWith({ overview: overview('4w'), weight: null, review: null });
		expect(data).toMatchObject({ failed: false, view: 'overview', home: HOME });
		expect(record).not.toHaveBeenCalled();
	});

	it('records a failed prompt read and composes the home without the review', async () => {
		homeData.mockClear();
		const error = new Error('lock timeout');
		const record = vi.fn(async () => null);
		const data = await loadProgress('owner-1', request, NOW, {
			db,
			overview: async () => overview('4w'),
			prompt: async () => {
				throw error;
			},
			weight: async () => weightView(),
			record,
			today
		});
		expect(homeData).toHaveBeenCalledWith(expect.objectContaining({ review: null }));
		expect(data).toMatchObject({ failed: false, view: 'overview', home: HOME });
		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				error,
				kind: 'load',
				context: { load: 'progressReviewPrompt' }
			}),
			{ db: undefined }
		);
	});

	it('records a failed read and returns the failed state, never throwing', async () => {
		const error = new Error('connection reset');
		const record = vi.fn(async () => null);
		const data = await loadProgress('owner-1', request, NOW, {
			db,
			overview: async () => {
				throw error;
			},
			record,
			today
		});
		expect(data).toEqual({ failed: true, view: 'overview', period: '4w' });
		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				error,
				kind: 'load',
				status: 500,
				requestId: 'req-1',
				context: { load: 'progress', view: 'overview', period: '4w' }
			}),
			{ db: undefined }
		);
	});

	it('names a failed detail page’s read, its view, its detail and its period (v2/15)', async () => {
		const record = vi.fn(async () => null);
		const data = await loadProgress(
			'owner-1',
			{ ...request, view: 'strength', load: 'progressDetail', detail: 'how' },
			NOW,
			{
				db,
				strength: async () => {
					throw new Error('connection reset');
				},
				record,
				today
			}
		);
		expect(data).toEqual({ failed: true, view: 'strength', period: '4w' });
		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				context: { load: 'progressDetail', view: 'strength', detail: 'how', period: '4w' }
			}),
			{ db: undefined }
		);
	});

	it("fails soft when the owner's day cannot be read (the profile read fails)", async () => {
		const record = vi.fn(async () => null);
		const read = vi.fn(async () => overview('4w'));
		const data = await loadProgress('owner-1', request, NOW, {
			db,
			overview: read,
			record,
			today: async () => {
				throw new Error('database down');
			}
		});
		expect(data).toEqual({ failed: true, view: 'overview', period: '4w' });
		expect(read).not.toHaveBeenCalled();
		expect(record).toHaveBeenCalledOnce();
	});
});

describe('loadProgress, a view', () => {
	const origin = {
		requestId: 'req-1',
		method: 'GET',
		path: '/progress',
		routeId: '/(app)/progress'
	};
	const db = {} as NonNullable<TrainingDeps['db']>;
	const NOW = new Date('2026-11-04T12:00:00Z');
	const today = vi.fn(async () => TODAY);
	const BOARD = { a: 'dashboard' };
	/** Every service, each giving BOARD and counted. */
	const services = () => ({
		overview: vi.fn(),
		strength: vi.fn(async () => BOARD),
		running: vi.fn(async () => BOARD),
		general: vi.fn(async () => BOARD)
	});
	const request = (view: ProgressRequest['view']): ProgressRequest => ({
		view,
		period: '12w',
		origin
	});

	it.each([
		['strength', 'strength', { lastGroupWeeks: RANGE_WEEKS, firstOf: 'strength' }],
		['running', 'running', { firstOf: 'run' }],
		['muay-thai', 'general', { firstOf: 'muay_thai' }],
		['load', 'general', {}],
		['consistency', 'general', {}],
		['recovery', 'general', { firstOf: 'recovery' }]
	] as const)(
		'reads %s from the %s service, with the day of its own first, and builds its screen',
		async (view, service, asks) => {
			const deps = services();
			const data = await loadProgress('owner-1', request(view), NOW, {
				...deps,
				db,
				today
			} as unknown as Parameters<typeof loadProgress>[3]);
			expect(deps[service]).toHaveBeenCalledExactlyOnceWith(db, 'owner-1', {
				period: '12w',
				today: TODAY,
				...asks
			});
			for (const other of ['overview', 'strength', 'running', 'general'] as const)
				if (other !== service) expect(deps[other]).not.toHaveBeenCalled();
			expect(data).toEqual({
				failed: false,
				view,
				period: '12w',
				screen: { view, from: BOARD },
				today: TODAY
			});
		}
	);

	it.each([
		['lifts', true],
		['volume', false],
		['muscle-groups', false],
		['how', false],
		['numbers', false],
		[undefined, false]
	] as const)(
		'asks the strength service for every lift on the %s detail: %s (only All lifts’ page does)',
		async (detail, asked) => {
			const deps = services();
			await loadProgress(
				'owner-1',
				{ ...request('strength'), load: 'progressDetail', detail },
				NOW,
				{ ...deps, db, today } as unknown as Parameters<typeof loadProgress>[3]
			);
			const [, , query] = deps.strength.mock.calls[0] as unknown as [unknown, unknown, object];
			expect(query).toEqual({
				period: '12w',
				today: TODAY,
				lastGroupWeeks: RANGE_WEEKS,
				firstOf: 'strength',
				...(asked && { allLifts: true })
			});
			expect('allLifts' in query).toBe(asked);
		}
	);

	it('reads Body weight from the weight read, on the owner’s day and the same handle, and builds its screen', async () => {
		const weight = vi.fn(async () => weightView());
		const data = await loadProgress('owner-1', request('weight'), NOW, { db, weight, today });
		expect(weight).toHaveBeenCalledExactlyOnceWith('owner-1', '12w', TODAY, { db });
		expect(screens.weightScreen).toHaveBeenCalledWith(weightView());
		expect(data).toEqual({
			failed: false,
			view: 'weight',
			period: '12w',
			screen: { view: 'weight', from: weightView() },
			today: TODAY
		});
	});

	it('records a failed Body weight read with its view and fails soft', async () => {
		const record = vi.fn(async () => null);
		const failure = new Error('connection reset');
		const data = await loadProgress('owner-1', request('weight'), NOW, {
			db,
			weight: async () => {
				throw failure;
			},
			record,
			today
		});
		expect(data).toEqual({ failed: true, view: 'weight', period: '12w' });
		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				error: failure,
				context: { load: 'progress', view: 'weight', period: '12w' }
			}),
			{ db: undefined }
		);
	});

	it('opens Consistency for the old General id, as the page reads it (params.ts)', async () => {
		const { progressParams } = await import('./params.ts');
		const deps = services();
		const params = progressParams(new URLSearchParams('view=general&period=4w'));
		const data = await loadProgress('owner-1', { ...params, origin }, NOW, {
			...deps,
			db,
			today
		} as unknown as Parameters<typeof loadProgress>[3]);
		expect(deps.general).toHaveBeenCalledExactlyOnceWith(db, 'owner-1', {
			period: '4w',
			today: TODAY
		});
		expect(data).toMatchObject({ failed: false, view: 'consistency', period: '4w' });
	});

	it('records a failed read with its view and fails soft', async () => {
		const record = vi.fn(async () => null);
		const failure = new Error('connection reset');
		const data = await loadProgress('owner-1', request('recovery'), NOW, {
			db,
			general: async () => {
				throw failure;
			},
			record,
			today
		});
		expect(data).toEqual({ failed: true, view: 'recovery', period: '12w' });
		expect(record).toHaveBeenCalledWith(
			expect.objectContaining({
				error: failure,
				context: { load: 'progress', view: 'recovery', period: '12w' }
			}),
			{ db: undefined }
		);
	});
});
