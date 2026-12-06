/**
 * The detail route's load (spec v2/15 3, 4.3, `[view]/[detail]/+page.server.ts`): a view's How it's
 * worked out is read as the view is, and the page is sent its part and nothing else of the screen;
 * a view or detail the route does not know, or one the view never has, is a 404; a failed read is
 * said, not thrown; the test cookie makes it fail. It reads the `period` parameter and nothing
 * else of the URL, so SvelteKit reruns it for a period switch alone.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PROGRESS_VIEWS } from './params.ts';
import type * as Load from './load.ts';
import type { ProgressData } from './load.ts';
import type { HomeData, ProgressScreen } from './screen.ts';

vi.mock('$app/env', () => ({ version: 'test' }));
const env = vi.hoisted(() => ({ testRoutes: false }));
vi.mock('#lib/server/env.ts', () => ({ testRoutesEnabled: () => env.testRoutes }));
const loadProgress = vi.hoisted(() => vi.fn());
vi.mock('./load.ts', async (original) => ({ ...(await original<typeof Load>()), loadProgress }));

const { load } = await import('./[view]/[detail]/+page.server.ts');

const TWINS = [{ testid: 'chart-lift', title: 'Back squat', label: 'Back squat, as numbers' }];
const HOW = {
	method: [{ term: 'Up, level or down', text: 'Compared with before.' }],
	figures: [],
	lines: []
};
const NUMBERS = {
	title: 'Week by week',
	lead: 'Your estimated back squat max each week',
	rows: []
};
const VOLUME = {
	key: 'volume',
	title: 'Weekly volume',
	answer: '58 hard sets',
	testid: 'strength-volume',
	statement: 'You do 58 hard sets a week now, more than before',
	heading: null,
	rows: [],
	lines: [],
	links: [],
	twins: []
};
const LIFTS = { kind: 'lifts', rows: [], lookBack: null };
const SCREEN = {
	view: 'strength',
	statement: 'Your back squat is up',
	numbers: NUMBERS,
	lifts: LIFTS,
	more: { closers: [VOLUME, { ...VOLUME, key: 'all-lifts', title: 'All lifts' }] },
	state: null,
	how: { ...HOW, twins: TWINS }
} as unknown as ProgressScreen;
const HOME = {
	list: { rows: [] },
	screen: { view: 'overview', numbers: NUMBERS, how: { ...HOW, twins: TWINS } }
} as unknown as HomeData;
const ROUTE = '/(app)/progress/[view]/[detail]';

/** The load's event for `/progress/{view}/{detail}{search}`, recording the URL reads it makes. */
function eventAt(view: string, detail: string, search = '', cookie?: string) {
	const reads: string[] = [];
	const url = new URL(`/progress/${view}/${detail}${search}`, 'https://coach.example.test');
	const searchParams = new Proxy(url.searchParams, {
		get(target, key) {
			const value = Reflect.get(target, key) as unknown;
			if (key !== 'get' || typeof value !== 'function') return value;
			return (name: string) => {
				reads.push(`?${name}`);
				return target.get(name);
			};
		}
	});
	const tracked = new Proxy(url, {
		get(target, key) {
			if (key === 'searchParams') return searchParams;
			const value = Reflect.get(target, key) as unknown;
			if (key !== 'pathname') reads.push(String(key));
			return typeof value === 'function' ? value.bind(target) : value;
		}
	});
	const event = {
		cookies: { get: (name: string) => (name === 'pc-test-fail' ? cookie : undefined) },
		locals: { requestId: 'req-1', session: { kind: 'owner', ownerId: 'owner-1' } },
		params: { view, detail },
		request: { method: 'GET' },
		route: { id: ROUTE },
		url: tracked
	};
	return { event: event as unknown as Parameters<typeof load>[0], reads };
}

beforeEach(() => {
	loadProgress.mockReset();
	env.testRoutes = false;
});

describe('the detail route’s load', () => {
	it('reads the view for the period, named progressDetail, and gives How’s part alone', async () => {
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'strength',
			period: '4w',
			screen: SCREEN,
			today: '2026-12-05'
		} satisfies ProgressData);
		const { event, reads } = eventAt('strength', 'how', '?period=4w&x=1');
		const data = await load(event);
		expect(data).toEqual({
			view: 'strength',
			detail: 'how',
			period: '4w',
			failed: false,
			part: { detail: 'how', how: HOW }
		});
		// Nothing of the screen but How: no statement, no rows, and its twins are the numbers'.
		expect(JSON.stringify(data)).not.toContain('Your back squat is up');
		expect(JSON.stringify(data)).not.toContain('chart-lift');
		expect(loadProgress).toHaveBeenCalledExactlyOnceWith(
			'owner-1',
			{
				view: 'strength',
				period: '4w',
				load: 'progressDetail',
				detail: 'how',
				origin: {
					requestId: 'req-1',
					method: 'GET',
					path: '/progress/strength/how',
					routeId: ROUTE,
					appVersion: 'test'
				}
			},
			expect.any(Date),
			{}
		);
		// The period is the only search parameter read, and no other part of the URL but the path.
		expect(reads).toEqual(['?period']);
	});

	it('reads the home’s How for the overview, as the views’ are', async () => {
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'overview',
			period: '12w',
			home: HOME,
			today: '2026-12-05'
		} satisfies ProgressData);
		expect(await load(eventAt('overview', 'how').event)).toEqual({
			view: 'overview',
			detail: 'how',
			period: '12w',
			failed: false,
			part: { detail: 'how', how: HOW }
		});
	});

	it('gives the numbers’ page its rows and the chart tables, for the period', async () => {
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'strength',
			period: '26w',
			screen: SCREEN,
			today: '2026-12-05'
		} satisfies ProgressData);
		const { event, reads } = eventAt('strength', 'numbers', '?period=26w');
		const data = await load(event);
		expect(data).toEqual({
			view: 'strength',
			detail: 'numbers',
			period: '26w',
			failed: false,
			part: { detail: 'numbers', numbers: NUMBERS, twins: TWINS }
		});
		expect(JSON.stringify(data)).not.toContain('Your back squat is up');
		expect(loadProgress.mock.calls[0]![1]).toMatchObject({
			view: 'strength',
			period: '26w',
			load: 'progressDetail',
			detail: 'numbers'
		});
		expect(reads).toEqual(['?period']);
	});

	it('gives a Look closer’s page that closer alone, and All lifts’ for lifts', async () => {
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'strength',
			period: '4w',
			screen: SCREEN,
			today: '2026-12-05'
		} satisfies ProgressData);
		const { event, reads } = eventAt('strength', 'volume', '?period=4w');
		const data = await load(event);
		expect(data).toEqual({
			view: 'strength',
			detail: 'volume',
			period: '4w',
			failed: false,
			part: { detail: 'volume', closer: VOLUME, state: null }
		});
		expect(JSON.stringify(data)).not.toContain('Your back squat is up');
		expect(loadProgress.mock.calls[0]![1]).toMatchObject({
			view: 'strength',
			load: 'progressDetail',
			detail: 'volume'
		});
		expect(reads).toEqual(['?period']);
		// All lifts is its own page: the lifts it was read with, and the read asked for them.
		const lifts = await load(eventAt('strength', 'lifts').event);
		expect(lifts).toMatchObject({ part: { detail: 'lifts', lifts: LIFTS } });
		expect(loadProgress.mock.calls.at(-1)![1]).toMatchObject({ view: 'strength', detail: 'lifts' });
		// A closer this period does not have is the page's empty state, not a 404.
		const none = await load(eventAt('strength', 'records').event);
		expect(none).toMatchObject({ failed: false, part: { detail: 'records', closer: null } });
	});

	it('gives the home’s numbers for the overview', async () => {
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'overview',
			period: '12w',
			home: HOME,
			today: '2026-12-05'
		} satisfies ProgressData);
		expect(await load(eventAt('overview', 'numbers').event)).toMatchObject({
			view: 'overview',
			detail: 'numbers',
			part: { detail: 'numbers', numbers: NUMBERS, twins: TWINS }
		});
	});

	// Body weight's How is on its screen, not a page: its address is a 404 (below).
	it.each(PROGRESS_VIEWS.filter((view) => view !== 'weight'))(
		'answers every view’s How: %s',
		async (view) => {
			loadProgress.mockResolvedValue(
				view === 'overview'
					? { failed: false, view, period: '12w', home: HOME, today: '2026-12-05' }
					: { failed: false, view, period: '12w', screen: SCREEN, today: '2026-12-05' }
			);
			await expect(load(eventAt(view, 'how').event)).resolves.toMatchObject({
				view,
				failed: false
			});
		}
	);

	it.each([
		['nothing', 'how'],
		['general', 'how'],
		['Strength', 'how'],
		['toString', 'how'],
		['strength', 'nothing'],
		['strength', 'How'],
		['strength', 'constructor'],
		['strength', 'Numbers'],
		['running', 'muscle-groups'],
		['strength', 'efforts'],
		['recovery', 'volume'],
		['overview', 'records'],
		['weight', 'volume'],
		// Body weight draws its How on its screen (v2/18): it has no page, and no numbers.
		['weight', 'how'],
		['weight', 'numbers']
	])('is a 404 for /progress/%s/%s, before any read', async (view, detail) => {
		await expect(load(eventAt(view, detail).event)).rejects.toMatchObject({ status: 404 });
		expect(loadProgress).not.toHaveBeenCalled();
	});

	it('says a read that failed, with no part, and keeps the period', async () => {
		loadProgress.mockResolvedValue({ failed: true, view: 'running', period: '26w' });
		expect(await load(eventAt('running', 'how', '?period=26w').event)).toEqual({
			view: 'running',
			detail: 'how',
			period: '26w',
			failed: true,
			part: null
		});
	});

	it('fails the read with the progress and progress-view cookies, only with test routes on', async () => {
		loadProgress.mockResolvedValue({ failed: true, view: 'strength', period: '12w' });
		for (const cookie of ['progress', 'progress-view']) {
			loadProgress.mockClear();
			await load(eventAt('strength', 'how', '', cookie).event);
			expect(loadProgress.mock.calls[0]![3], cookie).toEqual({});
			env.testRoutes = true;
			loadProgress.mockClear();
			await load(eventAt('strength', 'how', '', cookie).event);
			expect(Object.keys(loadProgress.mock.calls[0]![3] as object).length, cookie).toBe(5);
			env.testRoutes = false;
		}
		env.testRoutes = true;
		loadProgress.mockClear();
		await load(eventAt('strength', 'how', '', 'progress-home').event);
		expect(loadProgress.mock.calls[0]![3]).toEqual({});
	});
});
