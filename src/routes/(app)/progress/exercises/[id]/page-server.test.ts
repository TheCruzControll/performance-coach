/**
 * What the lift's server load reads of the request (spec v2/15 9.1, 10): the route, the id and
 * `?period`, and nothing else of the URL, so SvelteKit, which reruns a load for what it read, does
 * not run it again when only `?show=` or `?from=` changes: a sub-screen opens with no
 * `__data.json` request, which is also what lets it open offline. The path a failure records is
 * read without tracking.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Load from './load.ts';

vi.mock('$app/env', () => ({ version: 'test' }));
vi.mock('#lib/server/env.ts', () => ({ testRoutesEnabled: () => false }));
const loadExerciseDetail = vi.hoisted(() => vi.fn());
vi.mock('./load.ts', async (original) => ({
	...(await original<typeof Load>()),
	loadExerciseDetail
}));

const { load } = await import('./+page.server.ts');

const ROUTE = '/(app)/progress/exercises/[id]';

/** A load's event, recording every read of the URL that is not inside `untrack`. */
function eventAt(href: string) {
	const reads: string[] = [];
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
		cookies: { get: () => undefined },
		locals: { requestId: 'req-1', session: { kind: 'owner', ownerId: 'owner-1' } },
		params: { id: 'ex-1' },
		request: { method: 'GET' },
		route: { id: ROUTE },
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
	return { event: event as unknown as Parameters<typeof load>[0], reads };
}

beforeEach(() => loadExerciseDetail.mockReset());

describe('the lift’s server load', () => {
	it('reads the period and nothing else of the URL, so ?show and ?from never run it again', async () => {
		loadExerciseDetail.mockResolvedValue({ failed: false });
		const { event, reads } = eventAt('/progress/exercises/ex-1?period=4w&show=records&from=lifts');
		await load(event);
		expect(reads).toEqual(['?period']);
		expect(loadExerciseDetail).toHaveBeenCalledExactlyOnceWith(
			'owner-1',
			{
				exerciseId: 'ex-1',
				period: '4w',
				origin: {
					requestId: 'req-1',
					method: 'GET',
					path: '/progress/exercises/ex-1',
					routeId: ROUTE,
					appVersion: 'test'
				}
			},
			expect.any(Date),
			{}
		);
	});
});
