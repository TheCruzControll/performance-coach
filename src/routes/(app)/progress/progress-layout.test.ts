/**
 * Who reads what on /progress (spec v2/14 8.1, v2/14g): the layout reads the home, once, for the
 * home and every view, and only on Progress itself; the page reads a view's screen and nothing on
 * the home. The layout reads `route.id` and the `period` parameter and nothing else of the URL, so
 * SvelteKit, which reruns a load for what it read, does not run it again when only ?view changes:
 * the list beside a view stays as it is. It depends on HOME_READ, which the page invalidates to
 * read it again (home-read.ts), and each load says the owner's day it read for. loadProgress
 * itself is tested in progress-load.test.ts.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Load from './load.ts';
import type { ProgressData } from './load.ts';
import type { HomeData, ProgressScreen } from './screen.ts';

vi.mock('$app/env', () => ({ version: 'test' }));
const env = vi.hoisted(() => ({ testRoutes: false }));
vi.mock('#lib/server/env.ts', () => ({ testRoutesEnabled: () => env.testRoutes }));
const loadProgress = vi.hoisted(() => vi.fn());
vi.mock('./load.ts', async (original) => ({ ...(await original<typeof Load>()), loadProgress }));

const { load: layoutLoad } = await import('./+layout.server.ts');
const { load: pageLoad } = await import('./+page.server.ts');
const { readsFor } = await import('./load.ts');

/** What a screen's How and numbers are: each has a page of its own, so /progress is never sent them (detail.ts). */
const HOW = {
	method: [{ term: 'Up, level or down', text: 'Compared.' }],
	figures: [],
	lines: [],
	twins: []
};
const NUMBERS = { title: 'Week by week', lead: 'How far you ran each week', rows: [] };
const HOME = {
	list: { rows: [] },
	screen: { view: 'overview', numbers: NUMBERS, how: HOW }
} as unknown as HomeData;
const SCREEN = { view: 'strength', numbers: NUMBERS, how: HOW } as unknown as ProgressScreen;
/** The same, as sent. */
const HOME_SENT = { list: HOME.list, screen: { view: 'overview' } };
const SCREEN_SENT = { view: 'strength' };
const PROGRESS = '/(app)/progress';
const DAY = '2026-12-05';

/**
 * A load's event, as SvelteKit's is for what this file reads, recording every read of the URL
 * that is not inside `untrack`: what SvelteKit would rerun the load for, and what it depends on.
 */
function eventAt(href: string, routeId = PROGRESS, cookie?: string) {
	const reads: string[] = [];
	const depends: string[] = [];
	let tracking = true;
	const url = new URL(href, 'https://coach.example.test');
	const searchParams = new Proxy(url.searchParams, {
		get(target, key) {
			const value = Reflect.get(target, key) as unknown;
			if (key !== 'get' || typeof value !== 'function') return value;
			return (name: string) => {
				if (tracking) reads.push(`?${name}`);
				return target.get(name);
			};
		}
	});
	const tracked = new Proxy(url, {
		get(target, key) {
			if (key === 'searchParams') return searchParams;
			if (tracking) reads.push(String(key));
			const value = Reflect.get(target, key) as unknown;
			return typeof value === 'function' ? value.bind(target) : value;
		}
	});
	const event = {
		cookies: { get: (name: string) => (name === 'pc-test-fail' ? cookie : undefined) },
		depends: (...ids: string[]) => depends.push(...ids),
		locals: { requestId: 'req-1', session: { kind: 'owner', ownerId: 'owner-1' } },
		request: { method: 'GET' },
		route: { id: routeId },
		url: tracked,
		untrack: <T>(fn: () => T): T => {
			tracking = false;
			try {
				return fn();
			} finally {
				tracking = true;
			}
		}
	};
	return { event: event as unknown as Parameters<typeof layoutLoad>[0], reads, depends };
}

const asPage = (event: Parameters<typeof layoutLoad>[0]) =>
	event as unknown as Parameters<typeof pageLoad>[0];

beforeEach(() => {
	loadProgress.mockReset();
	env.testRoutes = false;
});

describe('the layout: the home, beside every view', () => {
	it('reads the home for the period, named progressHome, and reads no more of the URL', async () => {
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'overview',
			period: '4w',
			home: HOME,
			today: DAY
		} satisfies ProgressData);
		const { event, reads, depends } = eventAt('/progress?view=strength&period=4w');
		expect(await layoutLoad(event)).toEqual({ home: HOME_SENT, homeDay: DAY });
		// The page asks for it again by this name alone (home-read.ts).
		expect(depends).toEqual(['progress:home']);
		expect(loadProgress).toHaveBeenCalledExactlyOnceWith(
			'owner-1',
			{
				view: 'overview',
				period: '4w',
				load: 'progressHome',
				origin: {
					requestId: 'req-1',
					method: 'GET',
					path: '/progress',
					routeId: PROGRESS,
					appVersion: 'test'
				}
			},
			expect.any(Date),
			{}
		);
		// ?view is never read: another view leaves this load's data as it is.
		expect(reads).toEqual(['?period']);
	});

	it('gives no home when its read failed, so the home says so and a view stands alone', async () => {
		loadProgress.mockResolvedValue({ failed: true, view: 'overview', period: '12w' });
		const { event } = eventAt('/progress');
		expect(await layoutLoad(event)).toEqual({ home: null, homeDay: null });
	});

	it('reads nothing for the pages under Progress', async () => {
		for (const id of [
			'/(app)/progress/exercises/[id]',
			'/(app)/progress/workouts/[[id]]',
			'/(app)/progress/reviews/[[key]]',
			'/(app)/progress/[view]/[detail]'
		]) {
			const { event, reads, depends } = eventAt('/progress/workouts?period=4w', id);
			expect(await layoutLoad(event), id).toEqual({});
			expect(reads, id).toEqual([]);
			expect(depends, id).toEqual([]);
		}
		expect(loadProgress).not.toHaveBeenCalled();
	});
});

describe('the page: a view’s screen, and nothing on the home', () => {
	it('reads nothing on the home: its screen is the layout’s', async () => {
		const { event } = eventAt('/progress?period=26w');
		expect(await pageLoad(asPage(event))).toEqual({
			view: 'overview',
			period: '26w',
			failed: false,
			screen: null,
			viewDay: null
		});
		expect(loadProgress).not.toHaveBeenCalled();
	});

	it('reads the view asked for, and gives its screen and the day it read for', async () => {
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'strength',
			period: '12w',
			screen: SCREEN,
			today: DAY
		} satisfies ProgressData);
		const { event } = eventAt('/progress?view=strength');
		expect(await pageLoad(asPage(event))).toEqual({
			view: 'strength',
			period: '12w',
			failed: false,
			screen: SCREEN_SENT,
			viewDay: DAY
		});
		expect(loadProgress).toHaveBeenCalledExactlyOnceWith(
			'owner-1',
			expect.objectContaining({ view: 'strength', period: '12w' }),
			expect.any(Date),
			{}
		);
		expect(loadProgress.mock.calls[0]![1]).not.toHaveProperty('load');
	});

	it('sends no How, on the home or on a view: it is read on its own page', async () => {
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'overview',
			period: '12w',
			home: HOME,
			today: DAY
		} satisfies ProgressData);
		const layout = (await layoutLoad(eventAt('/progress').event)) as { home: HomeData };
		expect(layout.home.screen).not.toHaveProperty('how');
		expect(JSON.stringify(layout)).not.toContain('Up, level or down');
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'strength',
			period: '12w',
			screen: SCREEN,
			today: DAY
		} satisfies ProgressData);
		const page = (await pageLoad(asPage(eventAt('/progress?view=strength').event))) as {
			screen: object;
		};
		expect(page.screen).not.toHaveProperty('how');
		expect(JSON.stringify(page)).not.toContain('Up, level or down');
	});

	it('says a view that failed, with no screen', async () => {
		loadProgress.mockResolvedValue({ failed: true, view: 'recovery', period: '4w' });
		const { event } = eventAt('/progress?view=recovery&period=4w');
		expect(await pageLoad(asPage(event))).toEqual({
			view: 'recovery',
			period: '4w',
			failed: true,
			screen: null,
			viewDay: null
		});
	});
});

describe('the test cookie', () => {
	it('fails every read, the layout’s and the page’s, only with test routes on', async () => {
		const reads = readsFor({ get: () => 'progress' }, 'home');
		expect(reads).toEqual({});
		env.testRoutes = true;
		const failing = readsFor({ get: () => 'progress' }, 'view');
		expect(Object.keys(failing).sort()).toEqual([
			'general',
			'overview',
			'running',
			'strength',
			'weight'
		]);
		expect(() => (failing.overview as () => never)()).toThrow('Forced failure (test routes)');
		// Another page's failure cookie leaves Progress alone.
		expect(readsFor({ get: () => 'progress-exercise' }, 'home')).toEqual({});
		expect(readsFor({ get: () => 'progress-exercise' }, 'view')).toEqual({});

		loadProgress.mockResolvedValue({ failed: true, view: 'overview', period: '12w' });
		await layoutLoad(eventAt('/progress', PROGRESS, 'progress').event);
		await pageLoad(asPage(eventAt('/progress?view=load', PROGRESS, 'progress').event));
		for (const [, , , deps] of loadProgress.mock.calls)
			expect(Object.keys(deps as object).sort()).toEqual([
				'general',
				'overview',
				'running',
				'strength',
				'weight'
			]);
	});

	it('fails the layout’s read alone with progress-home, the page’s alone with progress-view', async () => {
		env.testRoutes = true;
		const failsWith = (cookie: string, read: 'home' | 'view') =>
			Object.keys(readsFor({ get: () => cookie }, read)).length > 0;
		expect(failsWith('progress-home', 'home')).toBe(true);
		expect(failsWith('progress-home', 'view')).toBe(false);
		expect(failsWith('progress-view', 'view')).toBe(true);
		expect(failsWith('progress-view', 'home')).toBe(false);

		// As the loads pass it: the layout reads the home, the page a view.
		loadProgress.mockResolvedValue({ failed: true, view: 'overview', period: '12w' });
		await layoutLoad(eventAt('/progress?view=load', PROGRESS, 'progress-view').event);
		await pageLoad(asPage(eventAt('/progress?view=load', PROGRESS, 'progress-view').event));
		const [layoutDeps, pageDeps] = loadProgress.mock.calls.map(([, , , deps]) => deps as object);
		expect(layoutDeps, 'the layout’s read').toEqual({});
		expect(Object.keys(pageDeps!), 'the page’s read').toHaveLength(5);
	});
});
