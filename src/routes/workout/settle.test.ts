import { describe, expect, it } from 'vitest';
import {
	createSettle,
	FRESH_TAP_MS,
	followsTap,
	isHeldPress,
	pageWait,
	SETTLE_MS,
	type Wait
} from './settle.ts';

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

	it('lasts as long as it is asked to, for a screen that holds its taps longer (the run’s 500 ms)', () => {
		const { wait, waits } = manualWait();
		createSettle(() => {}, wait, 500).start();
		expect(waits.map((w) => w.ms)).toEqual([500]);
	});

	it('is open from start until the wait ends, and no longer', () => {
		const { wait, waits } = manualWait();
		const states: Array<string | null> = [];
		const settle = createSettle((mode) => states.push(mode), wait);
		settle.start();
		expect(states).toEqual(['pointer']);
		waits[0]!.end();
		expect(states).toEqual(['pointer', null]);
	});

	it('is opened afresh by a second start, and the first wait cannot end it early', () => {
		const { wait, waits } = manualWait();
		const states: Array<string | null> = [];
		const settle = createSettle((mode) => states.push(mode), wait);
		settle.start();
		settle.start();
		expect(waits[0]!.cancelled).toBe(true);
		expect(states).toEqual(['pointer', 'pointer']);
		waits[1]!.end();
		expect(states).toEqual(['pointer', 'pointer', null]);
	});

	it('is ended by stop, so nothing stays inert once the screen is gone', () => {
		const { wait, waits } = manualWait();
		const states: Array<string | null> = [];
		const settle = createSettle((mode) => states.push(mode), wait);
		settle.start();
		settle.stop();
		expect(waits[0]!.cancelled).toBe(true);
		expect(states).toEqual(['pointer', null]);
		settle.stop();
		expect(states).toEqual(['pointer', null]);
	});

	it('opens a pointer-only window by default, and one that holds focus and keys when asked', () => {
		const { wait } = manualWait();
		const modes: Array<string | null> = [];
		const settle = createSettle((mode) => modes.push(mode), wait);
		settle.start();
		settle.stop();
		settle.start('inert');
		expect(modes).toEqual(['pointer', null, 'inert']);
	});

	it('keeps an open inert window inert when a tap’s window opens inside it, until it ends', () => {
		const { wait, waits } = manualWait();
		const modes: Array<string | null> = [];
		const settle = createSettle((mode) => modes.push(mode), wait);
		settle.start('inert');
		settle.start('pointer');
		expect(modes).toEqual(['inert', 'inert']);
		waits[1]!.end();
		expect(modes).toEqual(['inert', 'inert', null]);
		settle.start('pointer');
		expect(modes.at(-1)).toBe('pointer');
	});
});

describe('which swap follows a tap', () => {
	it('is the swap within 500 ms of a pointerdown, and no other', () => {
		expect(FRESH_TAP_MS).toBe(500);
		expect(followsTap(1000, 1000)).toBe(true);
		expect(followsTap(1000, 1120)).toBe(true);
		expect(followsTap(1000, 1500)).toBe(true);
		expect(followsTap(1000, 1501)).toBe(false);
	});

	it('is never a swap with no tap before it: another device, a refusal, a sync', () => {
		expect(followsTap(null, 5)).toBe(false);
		// A tap long ago, sticky in the old reading, opens nothing now.
		expect(followsTap(1000, 60_000)).toBe(false);
	});

	it('is not a tap that has not happened yet', () => {
		expect(followsTap(2000, 1000)).toBe(false);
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

describe('a held key', () => {
	/** An element that is, or is not, one of the workout's controls. */
	const target = (control: boolean) => ({ closest: () => (control ? {} : null) });
	const press = (over: Partial<Parameters<typeof isHeldPress>[0]> = {}) => ({
		repeat: false,
		key: 'Enter',
		target: target(true),
		...over
	});

	it('is ignored on a control: Enter and Space repeating press nothing', () => {
		expect(isHeldPress(press({ repeat: true }))).toBe(true);
		expect(isHeldPress(press({ repeat: true, key: ' ' }))).toBe(true);
	});

	it('is a deliberate press when it is fresh: a second Enter never waits', () => {
		expect(isHeldPress(press())).toBe(false);
		expect(isHeldPress(press({ key: ' ' }))).toBe(false);
	});

	it('leaves every other key and every other element alone', () => {
		expect(isHeldPress(press({ repeat: true, key: 'ArrowDown' }))).toBe(false);
		expect(isHeldPress(press({ repeat: true, key: 'Tab' }))).toBe(false);
		expect(isHeldPress(press({ repeat: true, target: target(false) }))).toBe(false);
		expect(isHeldPress(press({ repeat: true, target: null }))).toBe(false);
		expect(isHeldPress(press({ repeat: true, target: {} as EventTarget }))).toBe(false);
	});
});
