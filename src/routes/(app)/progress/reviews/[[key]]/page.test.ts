/**
 * The reviews screen's universal load (+page.ts): the selected review's view is awaited, so the
 * server renders it and the browser hydrates it with no wait. The review's body (review-body.ts:
 * a weekly review's next week's card, a cycle review's next block) is markup
 * on the server; the hydrating load only starts its import, and any later load waits for it with
 * the view's. Nothing is imported without a selected review.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as BodyModule from './review-body.ts';

const Body = vi.hoisted(() => () => {});
const importBody = vi.hoisted(() => vi.fn(async (_kind: string) => Body));
const Parts = vi.hoisted(() => () => {});
const importParts = vi.hoisted(() => vi.fn(async () => Parts));
const servedBody = vi.hoisted(() => vi.fn(async () => '<section>the body</section>'));
vi.mock('./review-body', async (original) => ({
	...(await original<typeof BodyModule>()),
	importBody,
	importParts,
	servedBody
}));

/** +page.ts as a fresh module: in the browser (on a document opened at `pathname`) or the server. */
async function loadModule(where: { browser: false } | { browser: true; pathname: string }) {
	vi.resetModules();
	vi.doMock('$app/env', () => ({ browser: where.browser }));
	if (where.browser) vi.stubGlobal('location', { pathname: where.pathname });
	return (await import('./+page.ts')).load;
}

type Load = Awaited<ReturnType<typeof loadModule>>;
const run = async (load: Load, data: object, search = '') =>
	(await load({
		data,
		url: new URL(`https://app.test/progress/reviews/w-2026-10-26${search}`)
	} as unknown as Parameters<Load>[0])) as Record<string, unknown>;
const selected = {
	kind: 'weekly',
	key: 'w-2026-10-26',
	parts: [{ id: 'detail' }, { id: 'sessions' }, { id: 'rpe' }]
};
const data = { failed: false, key: 'w-2026-10-26', rows: [], empty: false, selected };
const whole = { part: null, Parts: null };
const none = { ...whole, View: null, Body: undefined, body: undefined, served: undefined };

beforeEach(() => {
	importBody.mockClear();
	importParts.mockClear();
	servedBody.mockClear();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.doUnmock('$app/env');
});

describe("the reviews screen's universal load", () => {
	it('on the server, awaits the weekly view and sends the body as markup', async () => {
		const load = await loadModule({ browser: false });
		await expect(run(load, data)).resolves.toEqual({
			...data,
			...whole,
			View: expect.any(Function),
			Body: undefined,
			body: undefined,
			served: '<section>the body</section>'
		});
		expect(servedBody).toHaveBeenCalledExactlyOnceWith({ review: selected });
	});

	it('never waits for the body while hydrating; any later load waits for it', async () => {
		const load = await loadModule({ browser: true, pathname: '/progress/reviews/w-2026-10-26' });
		// The hydrating load finishes while the body's import is held.
		importBody.mockImplementationOnce(() => new Promise(() => {}));
		const hydrating = await Promise.race([
			run(load, data),
			new Promise((resolve) => setTimeout(() => resolve('held'), 1000))
		]);
		expect(hydrating).toMatchObject({
			View: expect.any(Function),
			Body: undefined,
			served: 'served'
		});
		expect((hydrating as Record<string, unknown>)['body']).toBeInstanceOf(Promise);
		expect(servedBody).not.toHaveBeenCalled();
		await expect(run(load, data)).resolves.toMatchObject({
			View: expect.any(Function),
			Body,
			body: undefined,
			served: undefined
		});
		expect(importBody.mock.calls).toEqual([['weekly'], ['weekly']]);
	});

	it('a document opened elsewhere never keeps markup it was not sent', async () => {
		const load = await loadModule({ browser: true, pathname: '/progress' });
		await expect(run(load, data)).resolves.toMatchObject({ Body, served: undefined });
	});

	it("a cycle review's next block is its body: markup on the server, never awaited while hydrating", async () => {
		const selected = { kind: 'cycle', key: 'c-1' };
		const cycle = { ...data, key: 'c-1', selected };
		await expect(run(await loadModule({ browser: false }), cycle)).resolves.toEqual({
			...cycle,
			...whole,
			View: expect.any(Function),
			Body: undefined,
			body: undefined,
			served: '<section>the body</section>'
		});
		expect(servedBody).toHaveBeenCalledExactlyOnceWith({ review: selected });

		const load = await loadModule({ browser: true, pathname: '/progress/reviews/c-1' });
		importBody.mockImplementationOnce(() => new Promise(() => {}));
		const hydrating = await Promise.race([
			run(load, cycle),
			new Promise((resolve) => setTimeout(() => resolve('held'), 1000))
		]);
		expect(hydrating).toMatchObject({ View: expect.any(Function), served: 'served' });
		expect((hydrating as Record<string, unknown>)['body']).toBeInstanceOf(Promise);
		await expect(run(load, cycle)).resolves.toMatchObject({ Body, served: undefined });
		expect(importBody.mock.calls).toEqual([['cycle'], ['cycle']]);
	});

	it('imports nothing for the list alone or a failed load', async () => {
		const load = await loadModule({ browser: false });
		const list = { failed: false, key: null, rows: [], empty: true, selected: null };
		await expect(run(load, list)).resolves.toEqual({ ...list, ...none });
		await expect(run(load, { failed: true, key: null })).resolves.toEqual({
			failed: true,
			key: null,
			...none
		});
		expect(importBody).not.toHaveBeenCalled();
		expect(servedBody).not.toHaveBeenCalled();
		expect(importParts).not.toHaveBeenCalled();
	});

	describe('a part of a review', () => {
		it('loads the parts’ code and neither the view nor the body, on the server and in the browser', async () => {
			for (const where of [
				{ browser: false } as const,
				{ browser: true, pathname: '/progress/reviews/w-2026-10-26' } as const
			]) {
				const load = await loadModule(where);
				await expect(run(load, data, '?part=sessions')).resolves.toEqual({
					...data,
					part: 'sessions',
					Parts,
					View: null,
					Body: undefined,
					body: undefined,
					served: undefined
				});
			}
			expect(importBody).not.toHaveBeenCalled();
			expect(servedBody).not.toHaveBeenCalled();
			expect(importParts).toHaveBeenCalledTimes(2);
		});

		it('a block’s part loads the parts’ code too, and neither the view nor the body', async () => {
			const load = await loadModule({ browser: false });
			const cycle = {
				...data,
				key: 'c-1',
				selected: { kind: 'cycle', key: 'c-1', parts: [{ id: 'detail' }, { id: 'goals' }] }
			};
			await expect(run(load, cycle, '?part=goals')).resolves.toEqual({
				...cycle,
				part: 'goals',
				Parts,
				View: null,
				Body: undefined,
				body: undefined,
				served: undefined
			});
			expect(importBody).not.toHaveBeenCalled();
			expect(servedBody).not.toHaveBeenCalled();
		});

		it('is the 404 page when the review has no such part (a block has no next page yet), and the list has none', async () => {
			const load = await loadModule({ browser: false });
			const notFound = { status: 404 };
			await expect(run(load, data, '?part=goals')).rejects.toMatchObject(notFound);
			await expect(run(load, data, '?part=')).rejects.toMatchObject(notFound);
			// A block's `next` page is v2/17g's: not among its parts yet.
			const cycle = {
				...data,
				key: 'c-1',
				selected: { kind: 'cycle', key: 'c-1', parts: [{ id: 'detail' }, { id: 'goals' }] }
			};
			await expect(run(load, cycle, '?part=next')).rejects.toMatchObject(notFound);
			await expect(run(load, cycle, '?part=muay-thai')).rejects.toMatchObject(notFound);
			const list = { failed: false, key: null, rows: [], empty: true, selected: null };
			await expect(run(load, list, '?part=detail')).rejects.toMatchObject(notFound);
			expect(importParts).not.toHaveBeenCalled();
		});

		it('a failed load shows its own state whatever the query says', async () => {
			const load = await loadModule({ browser: false });
			await expect(run(load, { failed: true, key: null }, '?part=detail')).resolves.toEqual({
				failed: true,
				key: null,
				...none
			});
		});

		it('says it did not load, in the browser: a failed chunk is the page’s state, not an error', async () => {
			const load = await loadModule({ browser: true, pathname: '/progress/reviews/w-2026-10-26' });
			importParts.mockRejectedValueOnce(new Error('Failed to fetch dynamically imported module'));
			await expect(run(load, data, '?part=detail')).resolves.toMatchObject({
				part: 'detail',
				Parts: null
			});
		});

		it('on the server a failed chunk is a failure, which the shell shows', async () => {
			const load = await loadModule({ browser: false });
			importParts.mockRejectedValueOnce(new Error('boom'));
			await expect(run(load, data, '?part=detail')).rejects.toThrow('boom');
		});
	});
});
