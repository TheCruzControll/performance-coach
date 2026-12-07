/**
 * The workout store opens right after the first paint on every engine (WebKit has no idle
 * callback, so it used to wait a fixed 500 ms), and a tap that comes before it is kept: the
 * resting screen's controls with the time of the tap, Done once per set. The clock opens its
 * sheet (v2/11a), which loads with the store: a tap on it before then opens the sheet as it
 * arrives, and its rows (Pause the clock, the rest's) are written as they are tapped. The × menu
 * loads with the store too, so before it opens there is no × to tap. Done is in the set screen's first render (v2/10d); its handlers (set-actions.ts) load after
 * that paint, and a Done tapped before them waits, busy, and logs once as they arrive.
 * performance marks pc:store-open and pc:logger-ready time both; each test reports them.
 *
 * From the shared kit fixture seeded in IndexedDB; sync is held ('hold'), so nothing here writes
 * Postgres. Where time matters it is Playwright's clock, paused, which holds the page's frames
 * and timers too: after a reload the store stays shut until the test runs the clock.
 */
import { expect, test, type Page, type Route, type TestInfo } from '@playwright/test';
import type { StrengthKit } from '../src/lib/domain/workout';
import {
	afterDone,
	enterNumbers,
	gotoWorkout,
	goToExercise,
	openClock,
	readOutbox,
	seedWorkout,
	workoutDay
} from './workout-support';

// gotoWorkout and the held chunks use page.route, which WebKit applies only without a worker.
test.use({ serviceWorkers: 'block' });

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

const opened = (page: Page) => page.locator('main#main[data-store]');
/** The set screen (v2/10d): its label line and its dashes, which say which set is at hand. */
const logger = (page: Page) => page.getByTestId('set-logger');
const line = (page: Page) => logger(page).getByTestId('exercise-line');
const dashes = (page: Page) => logger(page).getByTestId('set-dashes').locator('.dash');
const pill = (page: Page) => page.getByTestId('rest-timer');
const time = (page: Page) => pill(page).getByTestId('rest-time');
const stopwatch = (page: Page) => page.getByTestId('stopwatch');
const outboxTypes = async (page: Page) =>
	(await readOutbox(page)).map((entry) => entry.envelope.type);

/**
 * Goes to exercise `name` (All exercises) and, given `load`, sets its weight (N1): both through
 * sheets, which need the page's frames, so before the clock is paused.
 */
async function goTo(page: Page, name: string, load?: string) {
	await goToExercise(page, name);
	if (load && (await logger(page).getByTestId('set-xl-value').textContent())?.trim() !== load)
		await enterNumbers(page, { load });
}

/**
 * Holds every JS chunk whose code matches `marker` until `release()`; the others pass. The store's
 * chunk (online.ts) is the one that exports goOnline; the set's handlers' (set-actions.ts) records
 * pc:set-confirmed.
 */
async function holdChunk(page: Page, marker: RegExp) {
	let release = () => {};
	const held = new Promise<void>((resolve) => (release = resolve));
	let seen = false;
	await page.route('**/_app/immutable/**/*.js', async (route: Route) => {
		const response = await route.fetch();
		const body = await response.text();
		if (marker.test(body)) {
			seen = true;
			await held;
		}
		await route.fulfill({ response, body });
	});
	return { release, seen: () => seen };
}
const STORE_CHUNK = /as goOnline[,}]/;
const ACTIONS_CHUNK = /pc:set-confirmed/;

/** When the store opened and the logger was ready, in ms from navigation start, reported. */
async function reportMarks(page: Page, testInfo: TestInfo) {
	const marks = await page.evaluate(() =>
		Object.fromEntries(
			['pc:store-open', 'pc:logger-ready'].map((name) => [
				name,
				performance.getEntriesByName(name, 'mark').map((mark) => Math.round(mark.startTime))
			])
		)
	);
	for (const [name, times] of Object.entries(marks))
		testInfo.annotations.push({ type: name, description: `${times.join(', ')} ms` });
	return marks;
}

test('Complete set tapped before the store opens logs that set once, as the store opens', async ({
	page
}, testInfo) => {
	const store = await holdChunk(page, STORE_CHUNK);
	await seedWorkout(page, kit);
	await gotoWorkout(page);
	// The set screen shows with the view, the store still shut.
	await expect(logger(page)).toBeVisible();
	await expect.poll(store.seen).toBe(true);
	await expect(opened(page)).toHaveCount(0);
	await expect(dashes(page).first()).toHaveAttribute('data-state', 'now');

	const complete = logger(page).getByTestId('complete-set');
	await complete.click();
	await complete.click(); // the same set on screen: still one set
	await expect(dashes(page).first()).toHaveAttribute('data-state', 'now');
	store.release();

	await expect(opened(page)).toBeAttached();
	// Written once as the store opens, and its rest begins: the resting screen is the screen
	// (v2/10b). Start next set ends it, and the next set is at hand, the first done, once.
	await expect(pill(page)).toBeVisible();
	await expect.poll(() => outboxTypes(page)).toEqual(['workout.start', 'set.log']);
	await afterDone(page);
	await expect(line(page)).toHaveText(/^\s*Back squat · set 2 of 4/);
	await expect(dashes(page).first()).toHaveAttribute('data-state', 'done');
	await expect(dashes(page).nth(1)).toHaveAttribute('data-state', 'now');
	expect(await outboxTypes(page)).toEqual(['workout.start', 'set.log']);

	const marks = await reportMarks(page, testInfo);
	expect(marks['pc:logger-ready']).toHaveLength(1);
	expect(marks['pc:store-open']).toHaveLength(1);
	expect(marks['pc:logger-ready']![0]!).toBeLessThan(marks['pc:store-open']![0]!);
});

test.describe('with the clock paused', () => {
	/** Seeds the workout and opens /workout at `name` (its weight `load`), then stops time there. */
	async function open(page: Page, name = 'Back squat', load?: string) {
		await page.clock.install();
		await seedWorkout(page, kit);
		await gotoWorkout(page);
		await expect(opened(page)).toBeAttached();
		await expect(logger(page)).toBeVisible();
		await goTo(page, name, load);
		await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
	}

	/** A reload, back to a restored page whose store stays shut while the clock is paused. */
	async function reload(page: Page) {
		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await expect(opened(page)).toHaveCount(0);
	}

	test('the store opens within a few frames of the restored page painting, on every engine', async ({
		page
	}) => {
		await open(page);
		await reload(page);
		// Six frames: two for the paint, the rest to spare. Never the old 500 ms timer (WebKit).
		await page.clock.runFor(100);
		await expect(opened(page)).toBeAttached();
	});

	test('a rest tap before the store opens is kept at the time of the tap, and the clock’s opens its sheet as it arrives', async ({
		page
	}) => {
		await open(page, 'Leg press', '120');
		await logger(page).getByTestId('complete-set').click();
		await expect(time(page)).toHaveText('2:00');
		await page.clock.fastForward(30_000);
		await reload(page);
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');
		await expect(time(page)).toHaveText('1:30');

		// What the owner gets before the store opens (v2/10b): the resting screen's own controls take
		// taps, and keep them. The clock opens its sheet (v2/11a), whose rows are Pause the clock and
		// the rest's, and it loads with the store, as the × does: a tap on the clock before then is
		// kept as an open sheet, and the × has no place to tap yet, so no menu tap to lose.
		await expect(page.getByTestId('workout-menu-button')).toHaveCount(0);
		const tappedAt = await page.evaluate(() => new Date().toISOString());
		await time(page).click();
		await pill(page).getByRole('radio', { name: '8', exact: true }).check();
		await page.getByTestId('workout-clock').click();
		await expect(page.getByTestId('clock-sheet')).toHaveCount(0);
		await expect(opened(page)).toHaveCount(0);
		// Held, not written: the time has not moved.
		await expect(time(page)).toHaveText('1:30');
		expect(await outboxTypes(page)).toEqual(['workout.start', 'set.log']);

		// Two seconds pass before the store opens. Each tap is written as it opens, at its time: the
		// 30 seconds go on a rest that ran on meanwhile (1:30 + 0:30 − 0:02), and the effort is an edit
		// of the set, made when it was picked. The clock's tap opens its sheet as it arrives, and
		// opening it stops nothing.
		await page.clock.runFor(2_000);
		await expect(opened(page)).toBeAttached();
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');
		await expect(time(page)).toHaveText('1:58');
		await expect(pill(page).getByRole('radio', { name: '8', exact: true })).toBeChecked();
		const clock = page.getByTestId('clock-sheet');
		await expect(clock).toBeVisible();
		await expect(stopwatch(page)).not.toHaveAttribute('data-paused');
		await expect.poll(() => outboxTypes(page)).toEqual(['workout.start', 'set.log', 'set.edit']);
		const [log, edit] = (await readOutbox(page))
			.map((entry) => entry.envelope)
			.filter((m) => m.type === 'set.log' || m.type === 'set.edit');
		expect(edit).toMatchObject({ type: 'set.edit', entityId: log!.entityId, at: tappedAt });
		expect(edit!.payload).toMatchObject({ rpe: 8, weight: 120 });
		// Its rows write as they are tapped: Pause the rest at the time of the tap, then the clock.
		await clock.getByTestId('menu-rest-pause').click();
		await expect(pill(page)).toHaveAttribute('data-phase', 'paused');
		await page.clock.runFor(2_000);
		await expect(time(page)).toHaveText('1:58');
		await (await openClock(page)).getByTestId('clock-pause').click();
		await expect(stopwatch(page)).toHaveAttribute('data-paused', '');
		const paused = (await stopwatch(page).textContent())!.trim();

		await page.reload();
		await expect(pill(page)).toHaveAttribute('data-phase', 'paused');
		await expect(time(page)).toHaveText('1:58');
		await expect(pill(page).getByRole('radio', { name: '8', exact: true })).toBeChecked();
		await expect(stopwatch(page)).toHaveAttribute('data-paused', '');
		await expect(stopwatch(page)).toHaveText(paused);
		// The rest and the stopwatch are device state: only the effort is sent.
		expect(await outboxTypes(page)).toEqual(['workout.start', 'set.log', 'set.edit']);
	});
});

/**
 * An iPhone's haptic (haptic.ts) on this engine: no Vibration API, a touch screen (the iPhone
 * device's), a switch control; every toggle of a hidden switch, which is the haptic, counted.
 */
async function countHaptics(page: Page) {
	await page.addInitScript(() => {
		delete (Navigator.prototype as { vibrate?: unknown }).vibrate;
		if (!('switch' in HTMLInputElement.prototype))
			Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: false, writable: true });
		const click = HTMLLabelElement.prototype.click;
		HTMLLabelElement.prototype.click = function (this: HTMLLabelElement) {
			const counted = window as unknown as { __haptics?: number };
			if (this.querySelector('input[switch]')) counted.__haptics = (counted.__haptics ?? 0) + 1;
			return click.call(this);
		};
	});
	return () => page.evaluate(() => (window as unknown as { __haptics?: number }).__haptics ?? 0);
}

test('Done tapped before its handlers load is kept, busy, and logs that set once as they arrive', async ({
	page
}, testInfo) => {
	// The handlers' chunk (it measures pc:set-confirmed) is held; Done is in the set screen's
	// first render all the same (v2/10d), and the store opens without it.
	const actions = await holdChunk(page, ACTIONS_CHUNK);
	const haptics = await countHaptics(page);
	await seedWorkout(page, kit);
	await gotoWorkout(page);
	await expect(opened(page)).toBeAttached();
	await expect.poll(actions.seen).toBe(true);
	const done = logger(page).getByTestId('complete-set');
	await expect(done).toBeVisible();
	await expect(done).toHaveText('Done');

	await done.click();
	await expect(done).toHaveAttribute('aria-busy', 'true');
	// The haptic is in the tap (4.6), the handlers still held: once, for the one set it logs.
	expect(await haptics()).toBe(1);
	await done.click(); // the same set on screen: still one set
	await expect(dashes(page).first()).toHaveAttribute('data-state', 'now');
	expect(await outboxTypes(page)).toEqual(['workout.start']);
	expect(await haptics()).toBe(1);
	actions.release();

	// Written once as they arrive, and its rest begins; Start next set ends it.
	await expect(pill(page)).toBeVisible();
	await expect.poll(() => outboxTypes(page)).toEqual(['workout.start', 'set.log']);
	await afterDone(page);
	await expect(line(page)).toHaveText(/^\s*Back squat · set 2 of 4/);
	expect(await outboxTypes(page)).toEqual(['workout.start', 'set.log']);
	// Written as the handlers arrived, with no second haptic; the next Done, loaded, has its own.
	expect(await haptics()).toBe(1);
	await done.click();
	await expect.poll(() => outboxTypes(page)).toEqual(['workout.start', 'set.log', 'set.log']);
	expect(await haptics()).toBe(2);

	const marks = await reportMarks(page, testInfo);
	expect(marks['pc:logger-ready']).toHaveLength(1);
});
