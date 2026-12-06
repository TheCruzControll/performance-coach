/**
 * A timed set held on /workout (v2/10f, spec 8; the owner's decision: a stopwatch to hold
 * against). The plank's Done is Start: the set screen becomes the hold, its time counting up from
 * 0:00 on the screen's one clock against the plank's 0:45, a bar filling to it as one CSS
 * animation, and Stop logs the whole seconds held. At the target a pulse where the browser can
 * vibrate and a polite 'Time', and the count goes on. The hold is page state: Start writes
 * nothing, a reload of the tab resumes it, and logging, skipping or leaving the set drops it. Its
 * numbers' Log still logs a time typed in, never held. From the shared kit fixture seeded in
 * IndexedDB, the plank its A2 (a superset's last member: its rest follows); sync is held, so
 * nothing here writes Postgres.
 *
 * Time is Playwright's clock, as in workout-rest.e2e.ts: once the store is open it is paused and
 * each step moves it on by hand, so every reading is exact; a paused clock stays paused across a
 * reload, and `connect` runs the idle work that opens the store again.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Mutation, StrengthKit } from '../src/lib/domain/workout';
import { captureScreen } from './support';
import {
	exerciseName,
	goToExercise,
	gotoWorkout,
	readOutbox,
	seedWorkout,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

/** The kit's plank: A2 of the superset, held for 0:45. */
const PLANK = 5;
/** Where the tab keeps a hold (src/lib/client/workout/hold.ts). */
const HOLD_KEY = 'pc:workout-hold:v1';

const logger = (page: Page) => page.getByTestId('set-logger');
const done = (page: Page) => logger(page).getByTestId('complete-set');
const hold = (page: Page) => logger(page).getByTestId('hold');
const held = (page: Page) => hold(page).getByRole('timer', { name: 'Held' });
const bar = (page: Page) => hold(page).getByTestId('hold-bar');
const resting = (page: Page) => page.getByTestId('rest-timer');
const stopwatch = (page: Page) => page.getByTestId('stopwatch');

/** The bar's animations, its scale as drawn, and any transform written on it by script. */
const readBar = (page: Page) =>
	bar(page).evaluate((el) => ({
		animations: el.getAnimations().map((animation) => {
			const { duration, delay } = animation.effect!.getTiming();
			return { duration, delay };
		}),
		scale: new DOMMatrix(getComputedStyle(el).transform).a,
		written: (el as HTMLElement).style.transform
	}));

const keptHold = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), HOLD_KEY);

const sent = async (page: Page) => (await readOutbox(page)).map((entry) => entry.envelope);
const types = async (page: Page) => (await sent(page)).map((m) => m.type);
const setLogs = async (page: Page) =>
	(await sent(page)).filter(
		(m): m is Extract<Mutation, { type: 'set.log' }> => m.type === 'set.log'
	);

/**
 * Seeds the workout at the plank and opens /workout with the clock installed; once the store is
 * open, the clock stands still (`pause`), each step moving it on by hand.
 */
async function open(page: Page, { pause = true }: { pause?: boolean } = {}) {
	await page.clock.install();
	await seedWorkout(page, kit, { position: PLANK });
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(exerciseName(page)).toHaveText('A2 Plank');
	if (pause) await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
}

/** Start: the plank held, on its own screen. */
async function start(page: Page) {
	await expect(done(page)).toHaveText('Start');
	await done(page).click();
	await expect(hold(page)).toBeVisible();
	await expect(done(page)).toHaveText('Stop');
}

/** A reload, back to a restored page (its store not open while the clock is paused). */
async function reload(page: Page) {
	await page.reload();
	await expect(page.locator('main#main[data-ready]')).toBeAttached();
}

/** Runs two seconds of the paused clock, for the idle work that opens the store. */
async function connect(page: Page) {
	await page.clock.runFor(2_000);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
}

async function audit(page: Page): Promise<string[]> {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
}

test.describe('holding a timed set (IndexedDB only)', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('Start holds the plank: its time counts up from 0:00 against 0:45, and Stop logs the seconds held', async ({
		page
	}, testInfo) => {
		await open(page);
		await expect(logger(page).getByTestId('set-xl-value')).toHaveText('0:45');
		await start(page);
		// The hold's own screen: the set's count (never the exercises'), the time, what it is held
		// against, and the one link; the region is still the exercise's.
		await expect(logger(page)).toHaveAccessibleName('A2 Plank');
		await expect(hold(page)).toContainText('A2 Plank · set 1 of 3');
		await expect(held(page)).toHaveText('0:00');
		await expect(hold(page)).toContainText('of 0:45');
		await expect(logger(page).getByTestId('set-more')).toHaveText('Something went differently');
		await expect(logger(page).getByTestId('exercise-line')).toHaveCount(0);
		await captureScreen(page, testInfo, 'workout-hold');
		// Start writes nothing: the hold is the tab's.
		expect(await types(page)).toEqual(['workout.start']);
		expect(JSON.parse((await keptHold(page))!)).toMatchObject({ position: PLANK, setIndex: 1 });

		await page.clock.fastForward(28_000);
		await expect(held(page)).toHaveText('0:28');
		await done(page).click();
		// Logged as Done logs a set: the round's rest follows the superset's last member.
		await expect(resting(page)).toHaveAttribute('data-phase', 'running');
		await expect.poll(async () => (await setLogs(page)).length).toBe(1);
		const [log] = await setLogs(page);
		expect(log!.payload).toMatchObject({
			position: PLANK,
			setIndex: 1,
			seconds: 28,
			reps: null,
			weight: null,
			rpe: null
		});
		await expect.poll(() => keptHold(page)).toBeNull();
	});

	test('Stop at once logs a second, never none', async ({ page }) => {
		await open(page);
		await start(page);
		await done(page).click();
		await expect(resting(page)).toBeVisible();
		await expect.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds)).toEqual([1]);
	});

	test('the time turns on the screen’s one clock: the top line’s stopwatch never turns between its ticks', async ({
		page
	}) => {
		await open(page);
		// Half a second off the stopwatch's own second, so on its own it would turn apart from it.
		await page.clock.runFor(500);
		await start(page);
		const read = async () => [
			(await stopwatch(page).textContent())!.trim(),
			(await held(page).textContent())!.trim()
		];
		let [watch, time] = await read();
		let turns = 0;
		for (let step = 0; step < 40; step++) {
			await page.clock.runFor(100);
			const [nextWatch, nextTime] = await read();
			if (nextWatch !== watch) {
				turns += 1;
				expect(nextTime, `the stopwatch turned to ${nextWatch} with the hold at ${time}`).not.toBe(
					time
				);
			}
			[watch, time] = [nextWatch!, nextTime!];
		}
		expect(turns, 'the stopwatch ran').toBeGreaterThanOrEqual(3);
		await expect(held(page)).toHaveText('0:04');
	});

	test('at 0:45 it pulses where the browser can and says Time, the bar full, and the count goes on', async ({
		page,
		browserName
	}) => {
		// Records each vibration where the Vibration API exists (Chromium; never WebKit).
		await page.addInitScript(() => {
			const calls: unknown[] = [];
			Object.assign(window, { vibrations: calls });
			if (!('vibrate' in Navigator.prototype)) return;
			Object.defineProperty(Navigator.prototype, 'vibrate', {
				configurable: true,
				value: (pattern: unknown) => calls.push(pattern) > 0
			});
		});
		const vibrations = () => page.evaluate(() => (window as { vibrations?: unknown[] }).vibrations);
		await open(page);
		await start(page);
		// The bar is one CSS animation over the target, from the hold's start: nothing by script.
		expect(await readBar(page)).toMatchObject({
			animations: [{ duration: 45_000, delay: 0 }],
			written: ''
		});
		const status = hold(page).getByRole('status');
		await expect(status).toHaveText('');

		await page.clock.fastForward(45_000);
		await expect(held(page)).toHaveText('0:45');
		await expect(status).toHaveText('Time');
		if (browserName === 'chromium') await expect.poll(vibrations).toEqual([200]);
		else expect(await vibrations()).toEqual([]);
		// Full at the target, and still one animation, started again from the hold's start.
		const full = await readBar(page);
		expect(full.scale).toBeCloseTo(1, 5);
		expect(full.animations.length).toBeLessThanOrEqual(1);
		expect(full.written).toBe('');

		await page.clock.fastForward(27_000);
		await expect(held(page)).toHaveText('1:12');
		expect((await readBar(page)).scale).toBeCloseTo(1, 5);
		// One pulse: the target is passed once.
		if (browserName === 'chromium') expect(await vibrations()).toEqual([200]);
		await done(page).click();
		await expect
			.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds))
			.toEqual([72]);
	});

	test('with reduced motion the bar has no animation and steps with the time', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await open(page);
		await start(page);
		await page.clock.fastForward(15_000);
		await expect(held(page)).toHaveText('0:15');
		const reading = await readBar(page);
		expect(reading.animations).toEqual([]);
		expect(reading.scale).toBeCloseTo(1 / 3, 2);
	});

	test('a reload mid-hold resumes its count, and Stop logs the whole hold', async ({ page }) => {
		await open(page);
		await start(page);
		await page.clock.fastForward(10_000);
		await expect(held(page)).toHaveText('0:10');
		await reload(page);
		await expect(hold(page)).toBeVisible();
		await expect(held(page)).toHaveText('0:10');
		await expect(done(page)).toHaveText('Stop');
		// The bar starts again where the hold is: 10 s into its 45.
		expect((await readBar(page)).animations).toEqual([{ duration: 45_000, delay: -10_000 }]);

		await connect(page);
		await expect(held(page)).toHaveText('0:12');
		await done(page).click();
		await expect(resting(page)).toBeVisible();
		await expect
			.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds))
			.toEqual([12]);
		await reload(page);
		await expect(hold(page)).toHaveCount(0);
	});

	test('its numbers’ Log 0:40 logs the time typed, never held', async ({ page }) => {
		// The numbers' sheet runs on the page's frames: the clock runs here.
		await open(page, { pause: false });
		await logger(page).getByTestId('set-xl').click();
		const numbers = page.getByTestId('stepper-sheet');
		const time = numbers.getByTestId('edit-m').getByRole('spinbutton', { name: 'Time' });
		await time.click();
		await time.fill('0:40');
		await time.press('Enter');
		const log = numbers.getByTestId('use-numbers');
		await expect(log).toHaveText('Log 0:40');
		await log.click();
		await expect(numbers).toBeHidden();
		await expect(resting(page)).toBeVisible();
		await expect(hold(page)).toHaveCount(0);
		await expect
			.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds))
			.toEqual([40]);
		await expect.poll(() => keptHold(page)).toBeNull();
	});

	test('Something went differently stays while holding, and Skip this set ends the hold, logging nothing', async ({
		page
	}) => {
		// What happened? runs on the page's frames: the clock runs here.
		await open(page, { pause: false });
		await start(page);
		await page.clock.fastForward(5_000);
		await logger(page).getByTestId('set-more').click();
		const happened = page.getByTestId('what-happened');
		await expect(happened).toBeVisible();
		// A time has no reps to fall short of.
		await expect(happened.getByTestId('happened-fewer')).toHaveCount(0);
		await happened.getByTestId('logger-secondary').click();
		await expect(happened).toBeHidden();
		await expect(hold(page)).toHaveCount(0);
		await expect.poll(() => types(page)).toEqual(['workout.start', 'set.skip']);
		await expect.poll(() => keptHold(page)).toBeNull();
	});

	test('leaving the set ends its hold: back on it, it is to Start again', async ({ page }) => {
		await open(page, { pause: false });
		await start(page);
		await goToExercise(page, 'Back squat');
		await expect(hold(page)).toHaveCount(0);
		await expect.poll(() => keptHold(page)).toBeNull();
		await goToExercise(page, 'Plank');
		await expect(done(page)).toHaveText('Start');
		await expect(hold(page)).toHaveCount(0);
		expect(await types(page)).toEqual(['workout.start']);
	});

	test('Start and Stop by keyboard: the focus follows to Stop, then to the rest’s Start next set', async ({
		page
	}) => {
		await open(page, { pause: false });
		await done(page).press('Enter');
		await expect(hold(page)).toBeVisible();
		await expect(done(page)).toHaveText('Stop');
		await expect(done(page)).toBeFocused();
		await done(page).press('Enter');
		await expect(resting(page)).toBeVisible();
		await expect(page.getByTestId('start-next')).toBeFocused();
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`no WCAG A/AA violations while holding, and past the target (${theme} theme)`, async ({
			page
		}) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			// The clock runs here: axe has timers of its own.
			await open(page, { pause: false });
			await start(page);
			expect(await audit(page), 'holding').toEqual([]);
			await page.clock.fastForward(50_000);
			await expect(hold(page).getByRole('status')).toHaveText('Time');
			expect(await audit(page), 'past the target').toEqual([]);
		});
	}
});
