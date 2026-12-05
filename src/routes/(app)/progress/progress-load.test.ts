/**
 * loadProgress (load.ts): the home's read and what it hands on, the views' reads and the failed
 * state. The home's words and rows are tested in screens/home.test.ts; here the home is replaced
 * by a fixed object, so these tests are about what the load asks for and what it returns.
 */
import { describe, expect, it, vi } from 'vitest';
import { periodWindow, type Period } from '#lib/domain/analytics/periods.ts';
import type { ProgressOverview } from '#lib/server/services/analytics/overview.ts';
import type { TrainingDeps } from '#lib/server/services/training/shared.ts';
import type { ReviewPromptView } from '#lib/ui/analytics/review-prompt.ts';
import { loadProgress, type ProgressRequest } from './load.ts';
import type { HomeData } from './screen.ts';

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

/** The overview a read returns: the period's window, and nothing the mocked home reads. */
function overview(period: Period): ProgressOverview {
	return { period, window: periodWindow(TODAY, period, FIRST) } as unknown as ProgressOverview;
}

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

	it('reads the overview for the asked period on the owner today, then its review prompt, and composes the home', async () => {
		homeData.mockClear();
		const read = vi.fn(async () => overview('4w'));
		const prompt = vi.fn(async () => review);
		const data = await loadProgress('owner-1', request, NOW, { db, overview: read, today, prompt });
		expect(today).toHaveBeenCalledWith('owner-1', NOW, { db });
		expect(read).toHaveBeenCalledWith(db, 'owner-1', { period: '4w', today: TODAY });
		expect(prompt).toHaveBeenCalledWith('owner-1', TODAY, { db });
		expect(homeData).toHaveBeenCalledWith({ overview: overview('4w'), weight: null, review });
		expect(data).toEqual({ failed: false, view: 'overview', period: '4w', home: HOME });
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
