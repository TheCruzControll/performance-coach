/**
 * Body weight's How (InlineHow) is code-split from Progress's precached leaf (inline-how.ts), and
 * the page reads as before: the page's load imports it before the server renders a view, so the
 * server's page holds How in full (the method, the lines, the figures, the table twin, in that
 * order) for a browser without JavaScript and for the first paint; in the browser, HowInPlace is
 * the same element, which Svelte hydrates as the server sent it, children included, until
 * InlineHow's code arrives. The import graph is scripts/progress-leaf-imports.test.ts's.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProgressData } from './load.ts';
import type * as Load from './load.ts';
import type { FigureRow, ProgressScreen as FullScreen, ScreenSummary } from './screen.ts';

vi.mock('$app/env', () => ({ version: 'test' }));
vi.mock('#lib/server/env.ts', () => ({ testRoutesEnabled: () => false }));
const loadProgress = vi.hoisted(() => vi.fn());
vi.mock('./load.ts', async (original) => ({ ...(await original<typeof Load>()), loadProgress }));

/**
 * The modules, fresh: inline-how.ts remembers its import (and its failures) for the document's
 * life, so each test starts from a clean module graph and sets up its own state.
 */
async function fresh() {
	vi.resetModules();
	return {
		// Svelte's server runtime too: a component reads the one it was loaded with.
		...(await import('svelte/server')),
		...(await import('./inline-how.ts')),
		...(await import('./+page.server.ts')),
		ProgressScreen: (await import('./ProgressScreen.svelte')).default,
		HowInPlace: (await import('./HowInPlace.svelte')).default
	};
}

const trend: FigureRow = {
	key: 'trend',
	testid: 'figure-weight-trend',
	name: 'Trend today',
	label: 'Trend today, 80.0 kg',
	value: '80.0 kg',
	change: null,
	href: null,
	dataValue: 80
};
const HOW: FullScreen['how'] = {
	method: [{ term: 'The trend', text: 'A weighted average of your weigh-ins.', testid: 'method' }],
	figures: [trend],
	lines: [{ text: 'Weigh in a few mornings a week.', testid: 'how-line' }],
	twins: [
		{
			testid: 'chart-weight',
			title: 'Body weight',
			label: 'See the numbers',
			table: {
				rowHeader: 'Week',
				columns: [{ label: 'Trend', unit: 'kg' }],
				rows: [
					{ label: 'Week of 5 Oct', values: ['80.2'] },
					{ label: 'Week of 12 Oct', values: ['80.0'] }
				]
			}
		}
	]
};
const WEIGHT = {
	view: 'weight',
	stage: 'history',
	label: 'Body weight',
	statement: 'Your weight has held at 80.0 kg',
	window: null,
	chart: null,
	rows: [],
	wide: false,
	recent: [],
	more: null,
	how: HOW,
	state: null,
	weight: { rows: [] }
} as unknown as ScreenSummary;

/** Body weight's screen as the server renders it, and its How disclosure's markup. */
async function how() {
	const { ProgressScreen, importHow, render } = await fresh();
	await importHow();
	const body = render(ProgressScreen, { props: { screen: WEIGHT, period: '12w' } }).body;
	const details = /<details\b[^>]*data-testid="how-worked-out"[^>]*>[\s\S]*<\/details>/.exec(body);
	expect(details, 'How’s disclosure').not.toBeNull();
	return details![0];
}

/** Each test id's place in the markup, in order. */
const order = (html: string, ids: string[]) => ids.map((id) => html.indexOf(`data-testid="${id}"`));

describe('Body weight’s How, code-split from the leaf', () => {
	it('is imported by the page’s load before the server renders a view', async () => {
		const { load, settledHow } = await fresh();
		expect(settledHow()).toBeUndefined();
		loadProgress.mockResolvedValue({
			failed: false,
			view: 'weight',
			period: '12w',
			screen: { ...WEIGHT, numbers: null } as unknown as FullScreen,
			today: '2026-12-06'
		} satisfies ProgressData);
		const event = {
			cookies: { get: () => undefined },
			locals: { requestId: 'req-1', session: { kind: 'owner', ownerId: 'owner-1' } },
			request: { method: 'GET' },
			route: { id: '/(app)/progress' },
			url: new URL('https://coach.example.test/progress?view=weight')
		} as unknown as Parameters<typeof load>[0];
		await load(event);
		expect(settledHow()).toBeDefined();
	});

	it('is server-rendered in full inside its disclosure: the method, the lines, the figures, the twin', async () => {
		const html = await how();
		const at = order(html, ['method', 'how-line', 'how-figures', 'chart-weight']);
		expect(at.every((i) => i > 0)).toBe(true);
		expect(at).toEqual([...at].sort((a, b) => a - b));
		expect(html).toContain('A weighted average of your weigh-ins.');
		expect(html).toContain('data-testid="figure-weight-trend"');
		// The table twin's rows, one a week, under its own summary.
		expect(html.match(/<tr\b/g)).toHaveLength(3);
		expect(html).toContain('See the numbers');
	});

	it('is held in the browser by an element of the same kind, which keeps the server’s children', async () => {
		const { HowInPlace, render } = await fresh();
		const held = render(HowInPlace, { props: { how: HOW } }).body.replace(/<!--[\s\S]*?-->/g, '');
		const served = /<div class="how-body[^"]*">/.exec(await how());
		expect(served, 'InlineHow’s root').not.toBeNull();
		// The same tag and class; Svelte hydrates its children as sent (no dynamic content).
		expect(held).toMatch(/^<div class="how-body[^"]*"><\/div>$/);
	});
});

describe('a How that will not load', () => {
	const reload = vi.fn();
	/** inline-how.ts with an InlineHow that is gone (a deploy removed its chunk), or arrives. */
	async function howWhere(arrives: () => boolean) {
		vi.resetModules();
		vi.doMock('./InlineHow.svelte', () => {
			if (!arrives()) throw new Error('Failed to fetch dynamically imported module');
			return { default: () => undefined };
		});
		return import('./inline-how.ts');
	}

	beforeEach(() => {
		reload.mockClear();
		vi.stubGlobal('location', { reload });
		vi.stubGlobal('navigator', { onLine: true });
	});
	afterEach(() => {
		vi.doUnmock('./InlineHow.svelte');
		vi.unstubAllGlobals();
	});

	it('fails quietly the first time and reloads the page the second, online', async () => {
		const { fetchHow, settledHow } = await howWhere(() => false);
		expect(await fetchHow()).toBeUndefined();
		expect(reload).not.toHaveBeenCalled();
		expect(await fetchHow()).toBeUndefined();
		expect(reload).toHaveBeenCalledTimes(1);
		expect(settledHow()).toBeUndefined();
	});

	it('does not reload while offline, however often it fails', async () => {
		vi.stubGlobal('navigator', { onLine: false });
		const { fetchHow } = await howWhere(() => false);
		for (let i = 0; i < 3; i++) expect(await fetchHow()).toBeUndefined();
		expect(reload).not.toHaveBeenCalled();
	});

	it('recovers in place when the second try arrives, and counts nothing after', async () => {
		let arrives = false;
		const { fetchHow, settledHow } = await howWhere(() => arrives);
		expect(await fetchHow()).toBeUndefined();
		arrives = true;
		expect(await fetchHow()).toBeDefined();
		expect(settledHow()).toBeDefined();
		expect(await fetchHow()).toBeDefined();
		expect(reload).not.toHaveBeenCalled();
	});
});
