import { describe, expect, it } from 'vitest';
import { createSettle, pageWait, SETTLE_MS, type Wait } from './settle.ts';

/** A wait the test ends by hand, with the ms it was asked for and whether it was cancelled. */
function manualWait() {
	const waits: Array<{ ms: number; end: () => void; cancelled: boolean }> = [];
	const wait: Wait = (ms, done) => {
		const entry = { ms, end: done, cancelled: false };
		waits.push(entry);
		return () => (entry.cancelled = true);
	};
	return { wait, waits };
}

describe('the window after a screen is drawn under the finger', () => {
	it('lasts 400 ms, and is a double tap’s interval', () => {
		expect(SETTLE_MS).toBe(400);
		const { wait, waits } = manualWait();
		createSettle(() => {}, wait).start();
		expect(waits.map((w) => w.ms)).toEqual([400]);
	});

	it('is open from start until the wait ends, and no longer', () => {
		const { wait, waits } = manualWait();
		const states: boolean[] = [];
		const settle = createSettle((on) => states.push(on), wait);
		settle.start();
		expect(states).toEqual([true]);
		waits[0]!.end();
		expect(states).toEqual([true, false]);
	});

	it('is opened afresh by a second start, and the first wait cannot end it early', () => {
		const { wait, waits } = manualWait();
		const states: boolean[] = [];
		const settle = createSettle((on) => states.push(on), wait);
		settle.start();
		settle.start();
		expect(waits[0]!.cancelled).toBe(true);
		expect(states).toEqual([true, true]);
		waits[1]!.end();
		expect(states).toEqual([true, true, false]);
	});

	it('is ended by stop, so nothing stays inert once the screen is gone', () => {
		const { wait, waits } = manualWait();
		const states: boolean[] = [];
		const settle = createSettle((on) => states.push(on), wait);
		settle.start();
		settle.stop();
		expect(waits[0]!.cancelled).toBe(true);
		expect(states).toEqual([true, false]);
		settle.stop();
		expect(states).toEqual([true, false]);
	});

	it('lets a focus move wait for the end, and not at all when no window is open', async () => {
		const { wait, waits } = manualWait();
		const settle = createSettle(() => {}, wait);
		await settle.whenSettled();
		settle.start();
		let moved = false;
		const pending = settle.whenSettled().then(() => (moved = true));
		await Promise.resolve();
		expect(moved).toBe(false);
		waits[0]!.end();
		await pending;
		expect(moved).toBe(true);
	});

	it('releases a focus move that waits when the window is stopped', async () => {
		const { wait } = manualWait();
		const settle = createSettle(() => {}, wait);
		settle.start();
		const pending = settle.whenSettled();
		settle.stop();
		await expect(pending).resolves.toBeUndefined();
	});
});

describe('the page’s wait', () => {
	it('falls back to a timer where the page has no animations, and the timer can be cancelled', async () => {
		let done = 0;
		const cancel = pageWait(5, () => (done += 1));
		cancel();
		await new Promise((resolve) => setTimeout(resolve, 20));
		expect(done).toBe(0);
		pageWait(5, () => (done += 1));
		await new Promise((resolve) => setTimeout(resolve, 30));
		expect(done).toBe(1);
	});
});
