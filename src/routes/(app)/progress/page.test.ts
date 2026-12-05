import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as Trends from './trends.ts';

const preloadGeneralTrends = vi.hoisted(() => vi.fn(async () => {}));
const servedGeneralTrends = vi.hoisted(() => vi.fn(async () => '<section>the general</section>'));
vi.mock('./trends', async (original) => ({
	...(await original<typeof Trends>()),
	preloadGeneralTrends,
	servedGeneralTrends
}));

/** +page.ts as a fresh module: in the browser (on a document opened at `pathname`) or the server. */
async function loadModule(where: { browser: false } | { browser: true; pathname: string }) {
	vi.resetModules();
	vi.doMock('$app/env', () => ({ browser: where.browser }));
	if (where.browser) vi.stubGlobal('location', { pathname: where.pathname });
	return (await import('./+page.ts')).load;
}

type Load = Awaited<ReturnType<typeof loadModule>>;
const run = async (load: Load, data: object) =>
	(await load({ data } as unknown as Parameters<Load>[0])) as Record<string, unknown>;
const strength = { failed: false, view: 'strength', period: '12w', screen: { stage: 'history' } };
const running = { failed: false, view: 'running', period: '12w', screen: { stage: 'history' } };
const general = { failed: false, view: 'general', period: '12w', general: { stage: 'history' } };

beforeEach(() => {
	preloadGeneralTrends.mockClear();
	servedGeneralTrends.mockClear();
});
afterEach(() => {
	vi.unstubAllGlobals();
	vi.doUnmock('$app/env');
});

describe("Progress's universal load", () => {
	it('a document opened elsewhere never keeps markup it was not sent', async () => {
		const load = await loadModule({ browser: true, pathname: '/today' });
		await expect(run(load, general)).resolves.toMatchObject({ served: undefined });
	});

	it('loads no view and no trends for Strength and Running, which are drawn from their data (v2/14e)', async () => {
		for (const where of [{ browser: false }, { browser: true, pathname: '/progress' }] as const) {
			const load = await loadModule(where);
			for (const data of [strength, running]) {
				await expect(run(load, data)).resolves.toEqual({ ...data, View: null, served: undefined });
			}
		}
		expect(preloadGeneralTrends).not.toHaveBeenCalled();
		expect(servedGeneralTrends).not.toHaveBeenCalled();
	});

	it('on the server, sends General’s trends as markup', async () => {
		const load = await loadModule({ browser: false });
		const loaded = await run(load, general);
		expect(loaded).toMatchObject({ served: '<section>the general</section>' });
		expect(loaded['View']).toBeTypeOf('function');
		expect(servedGeneralTrends).toHaveBeenCalledExactlyOnceWith({ general: general.general });
	});

	it('in the browser, keeps the server’s General markup while hydrating, and waits for it after', async () => {
		const load = await loadModule({ browser: true, pathname: '/progress' });
		let release = () => {};
		const held = new Promise<void>((resolve) => (release = resolve));
		preloadGeneralTrends.mockImplementation(() => held);
		const settles = (loaded: Promise<unknown>) =>
			Promise.race([loaded, new Promise((resolve) => setTimeout(() => resolve('held'), 500))]);
		await expect(settles(run(load, general))).resolves.toMatchObject({ served: 'served' });
		expect(servedGeneralTrends).not.toHaveBeenCalled();
		// Any later load in that document (a period link, Retry) waits for the trends' code.
		const later = run(load, general);
		await expect(settles(later)).resolves.toBe('held');
		release();
		await expect(later).resolves.toMatchObject({ served: undefined });
		expect(preloadGeneralTrends).toHaveBeenCalledTimes(2);
		preloadGeneralTrends.mockReset();
		preloadGeneralTrends.mockImplementation(async () => {});
	});

	it('imports no trends for a failed load', async () => {
		const load = await loadModule({ browser: false });
		await expect(run(load, { failed: true, view: 'overview', period: '12w' })).resolves.toEqual({
			failed: true,
			view: 'overview',
			period: '12w',
			View: null,
			served: undefined
		});
		expect(preloadGeneralTrends).not.toHaveBeenCalled();
		expect(servedGeneralTrends).not.toHaveBeenCalled();
	});
});
