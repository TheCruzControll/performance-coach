import type { Metric } from 'web-vitals';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { attributeMetric } from './vitals';
import { noteNavigation } from './visits';

const entry = (startTime: number, value?: number) =>
	({ startTime, value }) as unknown as PerformanceEntry;

const metric = (name: Metric['name'], entries: PerformanceEntry[]) =>
	({ name, entries }) as Pick<Metric, 'name' | 'entries'>;

describe('RUM attribution', () => {
	noteNavigation('/today', '/(app)/today', 0);
	noteNavigation('/train', '/(app)/train', 1_000);
	noteNavigation('/profile', '/(app)/profile', 5_000);

	it('attributes load metrics to the landing page', () => {
		for (const name of ['TTFB', 'FCP', 'LCP'] as const) {
			expect(attributeMetric(metric(name, [entry(400)])).path).toBe('/today');
		}
	});

	it('attributes INP to the screen showing when the interaction started', () => {
		expect(attributeMetric(metric('INP', [entry(2_400)]))).toMatchObject({
			path: '/train',
			route: '/(app)/train'
		});
		expect(attributeMetric(metric('INP', [entry(900)])).path).toBe('/today');
		expect(attributeMetric(metric('INP', [entry(6_000)])).path).toBe('/profile');
	});

	it('attributes CLS to the screen of its largest shift', () => {
		const cls = metric('CLS', [entry(300, 0.01), entry(5_500, 0.2), entry(1_200, 0.05)]);
		expect(attributeMetric(cls).route).toBe('/(app)/profile');
	});
});

describe('starting RUM when web-vitals cannot load (not cached, offline)', () => {
	afterEach(() => {
		vi.doUnmock('web-vitals');
		vi.unstubAllGlobals();
		vi.resetModules();
	});

	/** A page with the bits `startVitalsReporting` touches; `ok` is whether web-vitals loads. */
	async function page(ok: boolean) {
		vi.resetModules();
		const listeners: string[] = [];
		const dataset: Record<string, string> = {};
		const onLCP = vi.fn();
		vi.doMock('web-vitals', () => {
			if (!ok) throw new TypeError('Failed to fetch dynamically imported module');
			return { onCLS: vi.fn(), onFCP: vi.fn(), onINP: vi.fn(), onLCP, onTTFB: vi.fn() };
		});
		vi.stubGlobal('window', {});
		vi.stubGlobal('navigator', {});
		vi.stubGlobal('document', { documentElement: { dataset }, visibilityState: 'visible' });
		vi.stubGlobal('addEventListener', (type: string) => listeners.push(type));
		const { startVitalsReporting } = await import('./vitals');
		return { startVitalsReporting, listeners, dataset, onLCP };
	}

	it('resolves quietly: no rejection, no observers, no marker', async () => {
		const rum = await page(false);
		await expect(rum.startVitalsReporting()).resolves.toBeUndefined();
		expect(rum.onLCP).not.toHaveBeenCalled();
		expect(rum.listeners).toEqual([]);
		expect(rum.dataset.rum).toBeUndefined();
	});

	it('tries again on a later call, and starts once it loads', async () => {
		const rum = await page(false);
		await rum.startVitalsReporting();
		vi.doMock('web-vitals', () => ({
			onCLS: vi.fn(),
			onFCP: vi.fn(),
			onINP: vi.fn(),
			onLCP: rum.onLCP,
			onTTFB: vi.fn()
		}));
		await rum.startVitalsReporting();
		expect(rum.onLCP).toHaveBeenCalledTimes(1);
		expect(rum.dataset.rum).toBe('ready');
		await rum.startVitalsReporting(); // started: a third call does nothing
		expect(rum.onLCP).toHaveBeenCalledTimes(1);
	});
});
