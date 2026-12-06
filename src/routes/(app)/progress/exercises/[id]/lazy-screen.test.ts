/**
 * A sub-screen's code, fetched on its own (lazy-screen.svelte.ts): once however often it is asked
 * for, said when it cannot be fetched, fetched anew by Try again, and, as Try again fails a second
 * time while online, the page reloaded (Chromium keeps a failed module fetch for the document's
 * life); offline it stays failed.
 */
import type { Component } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LazyScreen } from './lazy-screen.svelte.ts';

const Screen = (() => {}) as unknown as Component<Record<string, never>>;
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function browser(onLine: boolean) {
	const reload = vi.fn();
	vi.stubGlobal('navigator', { onLine });
	vi.stubGlobal('location', { reload });
	return reload;
}

afterEach(() => vi.unstubAllGlobals());

describe('LazyScreen', () => {
	it('fetches its code once, however often it is asked for', async () => {
		const load = vi.fn(async () => ({ default: Screen }));
		const screen = new LazyScreen(load);
		screen.fetch();
		screen.fetch();
		await settle();
		screen.fetch();
		expect(load).toHaveBeenCalledOnce();
		expect(screen.component).toBe(Screen);
		expect(screen.failed).toBe(false);
	});

	it('says a failure, and Try again fetches anew and clears it', async () => {
		browser(true);
		const load = vi
			.fn<() => Promise<{ default: Component<Record<string, never>> }>>()
			.mockRejectedValueOnce(new Error('offline'))
			.mockResolvedValueOnce({ default: Screen });
		const screen = new LazyScreen(load);
		screen.fetch();
		await settle();
		expect(screen.failed).toBe(true);
		expect(screen.component).toBeNull();

		screen.retry();
		expect(screen.failed).toBe(false);
		await settle();
		expect(load).toHaveBeenCalledTimes(2);
		expect(screen.component).toBe(Screen);
		expect(screen.failed).toBe(false);
	});

	it('reloads the page when Try again fails again while online', async () => {
		const reload = browser(true);
		const load = vi.fn().mockRejectedValue(new Error('gone'));
		const screen = new LazyScreen(load);
		screen.fetch();
		await settle();
		expect(reload).not.toHaveBeenCalled();
		screen.retry();
		await settle();
		expect(reload).toHaveBeenCalledOnce();
	});

	it('stays failed when Try again fails offline', async () => {
		const reload = browser(false);
		const load = vi.fn().mockRejectedValue(new Error('offline'));
		const screen = new LazyScreen(load);
		screen.fetch();
		await settle();
		screen.retry();
		await settle();
		expect(reload).not.toHaveBeenCalled();
		expect(screen.failed).toBe(true);
		// And fetches again on the next Try again, which is not a reload.
		screen.retry();
		await settle();
		expect(load).toHaveBeenCalledTimes(3);
		expect(screen.failed).toBe(true);
	});
});
