/**
 * What the reviews screen's server load reads of the request (spec v2/17 9.1): the route and the
 * key, and nothing of the URL, so SvelteKit, which reruns a load for what it read, does not run it
 * again when only `?part=` changes: moving between a review and its parts sends no `__data.json`
 * (only +page.ts reruns, page.test.ts). The path a failure records is read without tracking.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Load from './load.ts';

vi.mock('$app/env', () => ({ version: 'test' }));
vi.mock('#lib/server/env.ts', () => ({ testRoutesEnabled: () => false }));
const loadReviews = vi.hoisted(() => vi.fn());
vi.mock('./load.ts', async (original) => ({ ...(await original<typeof Load>()), loadReviews }));

const { load } = await import('./+page.server.ts');

/** A load's event, recording every read of the URL that is not inside `untrack`. */
function eventAt(href: string, key: string | undefined) {
	const reads: string[] = [];
	let tracking = true;
	const url = new URL(href, 'https://coach.example.test');
	const tracked = new Proxy(url, {
		get(target, key) {
			if (tracking) reads.push(String(key));
			const value = Reflect.get(target, key) as unknown;
			return typeof value === 'function' ? value.bind(target) : value;
		}
	});
	const set = vi.fn();
	const event = {
		cookies: { get: () => undefined, set },
		locals: { requestId: 'req-1', session: { kind: 'owner', ownerId: 'owner-1' } },
		params: { key },
		request: { method: 'GET' },
		route: { id: '/(app)/progress/reviews/[[key]]' },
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
	return { event: event as unknown as Parameters<typeof load>[0], reads, set };
}

beforeEach(() => loadReviews.mockReset());

describe('the reviews server load', () => {
	it('reads nothing of the URL a part changes, and records the path it was asked for', async () => {
		loadReviews.mockResolvedValue({ failed: false });
		const { event, reads } = eventAt(
			'/progress/reviews/w-2026-11-09?part=sessions',
			'w-2026-11-09'
		);
		await load(event);
		expect(reads).toEqual([]);
		expect(loadReviews).toHaveBeenCalledExactlyOnceWith(
			'owner-1',
			{
				key: 'w-2026-11-09',
				origin: {
					requestId: 'req-1',
					method: 'GET',
					path: '/progress/reviews/w-2026-11-09',
					routeId: '/(app)/progress/reviews/[[key]]',
					appVersion: 'test'
				}
			},
			expect.any(Date),
			{ seen: expect.any(Function) }
		);
	});

	it('sets pc-review-seen to the block’s lineage when the load says a block’s review was shown', async () => {
		loadReviews.mockResolvedValue({ failed: false });
		const { event, reads, set } = eventAt('/progress/reviews/c-1?part=next', 'c-1');
		await load(event);
		const seen = loadReviews.mock.calls[0]![3].seen as (lineage: string) => void;
		expect(set).not.toHaveBeenCalled();
		seen('lineage-1');
		// The session cookie's attributes (httpOnly, lax, the whole site, secure over https), sixty days.
		expect(set).toHaveBeenCalledExactlyOnceWith(
			'pc-review-seen',
			'lineage-1',
			expect.objectContaining({
				...{ path: '/', httpOnly: true, sameSite: 'lax', secure: true },
				expires: expect.any(Date)
			})
		);
		const days = (set.mock.calls[0]![2].expires.getTime() - Date.now()) / 86_400_000;
		expect(Math.round(days)).toBe(60);
		// Copying the URL for it tracks nothing: a part still runs no server load.
		expect(reads).toEqual([]);
	});
});
