/**
 * A timed set held on /workout (v2/10f, spec 8; the owner's decision: a stopwatch to hold
 * against). The plank's Done is Start: the set screen becomes the hold, its time counting up from
 * 0:00 on the screen's one clock against the plank's 0:45, a bar filling to it as one CSS
 * animation, and Stop logs the whole seconds held, at most a day. A Stop within half a second of
 * Start is the second tap of a double tap, never a Stop. At the target a pulse where the browser
 * can vibrate and a polite 'Time', and the count goes on; from an hour on it steps down a size. The
 * hold is page state: Start writes nothing, a reload of the tab resumes it, and logging, skipping
 * or leaving the set, or the workout, drops it; leaving the workout drops it as the navigation
 * starts, so offline, and when SvelteKit turns Minimise into a full page load, it goes too. Its
 * numbers' Log still logs a time typed in, never held. From the shared kit fixture seeded in
 * IndexedDB, the plank its A2. With nothing logged on A1 Pull-up the plank's set 1 is the round's
 * first, so the flow goes on to the pull-up with no rest; with the pull-up's set 1 logged first
 * (`round`), the plank ends the round and its rest follows. Sync is held (offline, nothing is
 * sent), so nothing here writes Postgres.
 *
 * Time is Playwright's clock, as in workout-rest.e2e.ts: once the store is open it is paused and
 * each step moves it on by hand, so every reading is exact; a paused clock stays paused across a
 * reload, and `connect` runs the idle work that opens the store again.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { HOLD_KEY, HOLD_STOP_AFTER_MS } from '../src/lib/client/workout/hold';
import type { Mutation, StrengthKit } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { boxOf, expectNoSideScroll } from './desktop';
import { captureScreen } from './support';
import {
	exerciseName,
	goToExercise,
	gotoWorkout,
	injectMutation,
	openMenu,
	readOutbox,
	seedWorkout,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

/** The kit's pull-up and plank: A1 and A2 of the superset, the plank held for 0:45. */
const PULL_UP = 4;
const PLANK = 5;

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

/** How far the time reaches past the hold's block, its padding aside, in px: 0 or less is inside. */
const reachPast = (page: Page) =>
	held(page).evaluate((time) => {
		const block = time.closest('[data-testid="hold"]')!;
		const edge =
			block.getBoundingClientRect().right - parseFloat(getComputedStyle(block).paddingRight);
		return time.getBoundingClientRect().right - edge;
	});

const keptHold = (page: Page) => page.evaluate((key) => sessionStorage.getItem(key), HOLD_KEY);

const sent = async (page: Page) => (await readOutbox(page)).map((entry) => entry.envelope);
const types = async (page: Page) => (await sent(page)).map((m) => m.type);
const setLogs = async (page: Page) =>
	(await sent(page)).filter(
		(m): m is Extract<Mutation, { type: 'set.log' }> => m.type === 'set.log'
	);

/** A1 Pull-up's set 1, six reps at bodyweight, logged before the page opens. */
function pullUpLogged(workoutId: string) {
	const pullUp = kit.exercises[PULL_UP - 1]!;
	return createMutation('set.log', {
		workoutId,
		at: new Date().toISOString(),
		payload: {
			position: PULL_UP,
			plannedLineage: pullUp.plannedLineage,
			setIndex: 1,
			exerciseId: pullUp.exercise.id,
			reps: 6,
			seconds: null,
			metres: null,
			weight: null,
			assistance: null,
			unit: 'kg',
			rpe: null,
			missedReps: 0,
			isWarmup: false,
			isExtra: false
		}
	});
}

/**
 * Seeds the workout at the plank and opens /workout with the clock installed; once the store is
 * open, the clock stands still (`pause`), each step moving it on by hand. With `round`, A1
 * Pull-up's set 1 is logged first, so the plank's set 1 ends the round and its rest follows;
 * without it the plank's set 1 goes on to the pull-up, with no rest.
 */
async function open(
	page: Page,
	{ pause = true, round = false }: { pause?: boolean; round?: boolean } = {}
) {
	await page.clock.install();
	const workoutId = await seedWorkout(page, kit, { position: PLANK });
	if (round) await injectMutation(page, pullUpLogged(workoutId));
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

	test('Start holds the plank: its time counts up from 0:00 against 0:45, and Stop, the round’s last set, logs the seconds held and starts its rest', async ({
		page
	}, testInfo) => {
		await open(page, { round: true });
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
		// Start writes nothing: the hold is the tab's. The pull-up's set is the one logged before.
		expect(await types(page)).toEqual(['workout.start', 'set.log']);
		expect(JSON.parse((await keptHold(page))!)).toMatchObject({
			position: PLANK,
			exerciseId: kit.exercises[PLANK - 1]!.exercise.id,
			setIndex: 1
		});

		await page.clock.fastForward(28_000);
		await expect(held(page)).toHaveText('0:28');
		await done(page).click();
		// Logged as Done logs a set: the pull-up's set 1 done, the plank's ends the round, and the
		// round's rest follows.
		await expect(resting(page)).toHaveAttribute('data-phase', 'running');
		await expect.poll(async () => (await setLogs(page)).length).toBe(2);
		const [, log] = await setLogs(page);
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

	test('Stop half a second in logs a second, never none, and goes on to the partner', async ({
		page
	}) => {
		await open(page);
		await start(page);
		await page.clock.runFor(HOLD_STOP_AFTER_MS);
		await done(page).click();
		// The round's first set: A1 Pull-up's set 1 is next, with no rest.
		await expect(exerciseName(page)).toHaveText('A1 Pull-up');
		await expect(resting(page)).toHaveCount(0);
		await expect.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds)).toEqual([1]);
	});

	test('a double click on Start holds the plank: its second click, on Stop at once, is no Stop, and logs nothing', async ({
		page
	}) => {
		await open(page);
		await expect(done(page)).toHaveText('Start');
		await done(page).dblclick();
		await expect(hold(page)).toBeVisible();
		await expect(done(page)).toHaveText('Stop');
		// A tap on Stop at once is no Stop either: the hold goes on.
		await done(page).click();
		await expect(hold(page)).toBeVisible();
		expect(await types(page)).toEqual(['workout.start']);
		expect(await keptHold(page)).not.toBeNull();

		await page.clock.fastForward(3_000);
		await expect(held(page)).toHaveText('0:03');
		expect(await types(page)).toEqual(['workout.start']);
		await done(page).click();
		await expect(exerciseName(page)).toHaveText('A1 Pull-up');
		await expect.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds)).toEqual([3]);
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

	test('an hour on, the time steps down a size in the same box: 1:00:05 and 10:00:05 fit the block, and nothing scrolls sideways', async ({
		page
	}) => {
		await open(page);
		await start(page);
		const [block, time] = [await boxOf(hold(page)), await boxOf(held(page))];

		await page.clock.fastForward(3_605_000);
		await expect(held(page)).toHaveText('1:00:05');
		expect(await reachPast(page), 'the time reaches past the block').toBeLessThanOrEqual(0);
		await expectNoSideScroll(page);
		// The hour turning moves nothing: the block and the time's line keep their boxes.
		for (const [name, before, after] of [
			['the block', block, await boxOf(hold(page))],
			['the time', time, await boxOf(held(page))]
		] as const) {
			expect(Math.abs(after.y - before.y), `${name}'s top`).toBeLessThanOrEqual(1);
			expect(Math.abs(after.height - before.height), `${name}'s height`).toBeLessThanOrEqual(1);
		}

		await page.clock.fastForward(9 * 3_600_000);
		await expect(held(page)).toHaveText('10:00:05');
		expect(await reachPast(page), 'the time reaches past the block').toBeLessThanOrEqual(0);
		await expectNoSideScroll(page);
		// The narrowest phone too.
		await page.setViewportSize({ width: 320, height: 640 });
		expect(await reachPast(page), 'at 320 px').toBeLessThanOrEqual(0);
		await expectNoSideScroll(page);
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
		await expect(exerciseName(page)).toHaveText('A1 Pull-up');
		await expect
			.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds))
			.toEqual([12]);
		await expect.poll(() => keptHold(page)).toBeNull();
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
		await expect(exerciseName(page)).toHaveText('A1 Pull-up');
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

	test('leaving the workout in the app ends its hold: after Minimise, back on the plank it is to Start again', async ({
		page
	}) => {
		await open(page, { pause: false });
		await start(page);
		await page.clock.fastForward(5_000);
		await (await openMenu(page)).getByTestId('menu-minimise').click();
		await expect(page).toHaveURL(/\/today$/);
		await expect.poll(() => keptHold(page)).toBeNull();
		await gotoWorkout(page);
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(exerciseName(page)).toHaveText('A2 Plank');
		await expect(done(page)).toHaveText('Start');
		await expect(hold(page)).toHaveCount(0);
		expect(await types(page)).toEqual(['workout.start']);
	});

	test('a Minimise SvelteKit turns into a full load, as a new version lands, ends the hold too', async ({
		page
	}) => {
		await open(page, { pause: false });
		await start(page);
		await page.clock.fastForward(5_000);
		// A new version deployed meanwhile: Today's data does not load, and SvelteKit, finding the new
		// version, loads /today afresh rather than drawing the error. The workout page unloads
		// without tearing its view down, so the hold goes as the navigation starts or not at all.
		const data = (url: URL) => url.pathname === '/today/__data.json';
		const version = (url: URL) => url.pathname === '/_app/version.json';
		await page.route(data, (route) =>
			route.fulfill({ status: 503, json: { message: 'Not now', offline: false } })
		);
		await page.route(version, (route) => route.fulfill({ json: { version: 'a-new-version' } }));
		await page.evaluate(() => Object.assign(window, { __before: true }));
		// The load event of the page's main frame fires only for a document load, never for a client
		// navigation. It is awaited, not polled: the old document's context is destroyed as the new
		// one loads, and an evaluate that lands in between throws.
		const loaded = page.waitForEvent('load');
		await (await openMenu(page)).getByTestId('menu-minimise').click();
		await loaded;
		expect(
			await page.evaluate(() => '__before' in window),
			'a full page load: the marker set on the old document is gone'
		).toBe(false);
		await expect(page).toHaveURL(/\/today$/);
		expect(await keptHold(page)).toBeNull();
		await page.unroute(data);
		await page.unroute(version);
		await gotoWorkout(page);
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(exerciseName(page)).toHaveText('A2 Plank');
		await expect(done(page)).toHaveText('Start');
		await expect(hold(page)).toHaveCount(0);
		expect(await types(page)).toEqual(['workout.start']);
	});

	test('Start by a click leaves the focus on Stop, in its place, and Stop goes on to the partner', async ({
		page
	}) => {
		await open(page);
		await start(page);
		// The keyed hold screen replaced the button clicked: the focus is on Stop, not the page.
		await expect(done(page)).toBeFocused();
		await page.clock.runFor(1_000);
		await done(page).click();
		await expect(exerciseName(page)).toHaveText('A1 Pull-up');
		await expect.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds)).toEqual([1]);
	});

	test('Start and Stop by keyboard: the focus follows to Stop, then to the rest’s Start next set', async ({
		page
	}) => {
		await open(page, { pause: false, round: true });
		await done(page).press('Enter');
		await expect(hold(page)).toBeVisible();
		await expect(done(page)).toHaveText('Stop');
		await expect(done(page)).toBeFocused();
		// A second on: past the half second in which a Stop is a double tap's second.
		await page.clock.fastForward(1_000);
		await done(page).press('Enter');
		// The plank ends the round: its rest, with the focus on Start next set.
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

test.describe('leaving a hold offline (Chromium: the worker in control)', () => {
	// Playwright emulates offline for service-worker traffic only in Chromium.
	test.skip(({ browserName }) => browserName !== 'chromium', 'offline emulation is Chromium-only');

	test('offline, Minimise ends the hold: Today’s data is the worker’s offline answer, and back on the plank it is to Start again', async ({
		page,
		context
	}) => {
		// The app once online, so its worker installs and precaches the workout page; then the
		// network goes, before the workout exists, so nothing of it reaches the server.
		await page.goto('/workout');
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		await context.setOffline(true);
		await page.waitForFunction(() => !navigator.onLine);
		await seedWorkout(page, kit, { position: PLANK });
		await page.goto('/workout');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(exerciseName(page)).toHaveText('A2 Plank');
		await start(page);
		await expect(held(page)).not.toHaveText('0:00');
		await (await openMenu(page)).getByTestId('menu-minimise').click();
		await expect(page).toHaveURL(/\/today$/);
		await expect.poll(() => keptHold(page)).toBeNull();
		// Back from the precache, still offline: the plank's Start, not a hold that counted the
		// time away.
		await page.goto('/workout');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(exerciseName(page)).toHaveText('A2 Plank');
		await expect(done(page)).toHaveText('Start');
		await expect(hold(page)).toHaveCount(0);
		expect(await types(page)).toEqual(['workout.start']);
	});
});
