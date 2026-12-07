/**
 * The rest timer and the stopwatch on /workout (PRD §8): a completed set starts the rest the flow
 * names, a timestamp stored with the workout, so a reload or a closed tab shows exactly the right
 * time; its controls and the stopwatch's are device actions, never sent. From the shared kit
 * fixture seeded in IndexedDB; sync is held ('hold'), so nothing here writes Postgres.
 *
 * Time is Playwright's clock: once the store is open it is paused, and each step moves it on by
 * hand, so every reading is exact. A paused clock stays paused across a reload, and so do the
 * page's idle callbacks: `connect` lets the store open by running two seconds of them.
 * Each test opens its exercise where the device keeps the place, as the app restores it: no test
 * here is about moving between exercises (workout-flow.e2e.ts is).
 * The desktop layout, its hover and focus states are workout-rest.desktop.e2e.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { StrengthKit } from '../src/lib/domain/workout';
import { captureScreen } from './support';
import {
	enterNumbers,
	exerciseName,
	forceSafeArea,
	gotoWorkout,
	openClock,
	readOutbox,
	readWorkout,
	seedWorkout,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

/** The kit's exercises by their place in the workout. */
const BACK_SQUAT = 1;
const LEG_PRESS = 2;
const PULL_UP = 4;

/** The leg press at 120 kg (its kit has no weight for it: the set screen shows a dash). */
const AT_120 = { load: '120' };

/** The set screen (v2/10d): its exercise (a superset's with its label: 'A2 Plank'), its label line. */
const heading = exerciseName;
const logger = (page: Page) => page.getByTestId('set-logger');
const line = (page: Page) => logger(page).getByTestId('exercise-line');
/** The resting screen (v2/10b): the whole screen while a rest is held after a set. */
const pill = (page: Page) => page.getByTestId('rest-timer');
const time = (page: Page) => pill(page).getByTestId('rest-time');
const startNext = (page: Page) => page.getByTestId('start-next');
/** A rest's Pause, Resume or Start the rest again: the clock sheet's rows, which close on a tap. */
async function menuRest(page: Page, row: 'menu-rest-pause' | 'menu-rest-reset') {
	await (await openClock(page)).getByTestId(row).click();
}
const stopwatch = (page: Page) => page.getByTestId('stopwatch');
/**
 * The stopwatch's Pause, Resume or Reset (v2/11a): the clock's sheet opened, the row named as
 * `words`, tapped; the sheet closes on it.
 */
async function clockRow(page: Page, row: 'clock-pause' | 'clock-reset', words: string) {
	const clock = await openClock(page);
	await expect(clock.getByTestId(row)).toHaveText(words);
	await clock.getByTestId(row).click();
	await expect(clock).toBeHidden();
}
const stopwatchText = async (page: Page) => (await stopwatch(page).textContent())!.trim();
const bar = (page: Page) => pill(page).getByTestId('rest-bar');

/** The bar's animations, its scale as drawn, and any transform written on it by script. */
const readBar = (page: Page) =>
	bar(page).evaluate((el) => ({
		animations: el.getAnimations().map((animation) => {
			const { duration, delay } = animation.effect!.getTiming();
			return { playState: animation.playState, duration, delay };
		}),
		scale: new DOMMatrix(getComputedStyle(el).transform).a,
		written: (el as HTMLElement).style.transform
	}));

/**
 * Seeds the workout at exercise `position`, opens /workout with the clock installed and, given
 * `load`, sets its weight (N1): its sheet runs on the page's frames, so before the clock is
 * paused.
 */
async function open(
	page: Page,
	position = BACK_SQUAT,
	{ pause = true, load }: { pause?: boolean; load?: string } = {}
): Promise<string> {
	await page.clock.install();
	const workoutId = await seedWorkout(page, kit, { position });
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(logger(page)).toBeVisible();
	if (load) await enterNumbers(page, { load });
	// Time stands still from here: each step moves it on by hand.
	if (pause) await page.clock.pauseAt(await page.evaluate(() => Date.now() + 1_000));
	return workoutId;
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

/** Completes the leg press's set at hand, at the 120 kg `open` set: Done. */
const logLegPress = (page: Page) => logger(page).getByTestId('complete-set').click();

const outboxTypes = async (page: Page) =>
	(await readOutbox(page)).map((entry) => entry.envelope.type);

async function audit(page: Page): Promise<string[]> {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
}

test.describe('the rest timer (IndexedDB only)', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('a leg press set starts its 2:00; it counts down, survives a reload, pauses, adds 30 s, resets and skips', async ({
		page
	}) => {
		const workoutId = await open(page, LEG_PRESS, AT_120);
		await expect(pill(page)).toHaveCount(0);
		await logLegPress(page);
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');
		await expect(time(page)).toHaveText('2:00');

		await page.clock.fastForward(40_000);
		await expect(time(page)).toHaveText('1:20');
		await reload(page);
		await expect(time(page)).toHaveText('1:20');
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');

		await connect(page);
		await expect(time(page)).toHaveText('1:18');
		await menuRest(page, 'menu-rest-pause');
		await expect(pill(page)).toHaveAttribute('data-phase', 'paused');
		await page.clock.fastForward(60_000);
		await expect(time(page)).toHaveText('1:18');
		await reload(page);
		await expect(pill(page)).toHaveAttribute('data-phase', 'paused');
		await expect(time(page)).toHaveText('1:18');

		await connect(page);
		await menuRest(page, 'menu-rest-pause');
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');
		await time(page).click();
		await expect(time(page)).toHaveText('1:48');
		await menuRest(page, 'menu-rest-reset');
		await expect(time(page)).toHaveText('2:00');
		await startNext(page).click();
		await expect(pill(page)).toHaveCount(0);
		await expect(logger(page)).toBeVisible();
		await expect
			.poll(async () => (await readWorkout(page, workoutId)) as { device: { rest: unknown } })
			.toMatchObject({ device: { rest: null } });
		await reload(page);
		await expect(pill(page)).toHaveCount(0);
		// Every one of them is device state: only the workout and its set are sent.
		expect(await outboxTypes(page)).toEqual(['workout.start', 'set.log']);
	});

	test('the effort after a set is one set.edit of that set, and it survives a reload', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');
		await expect(pill(page).getByRole('group', { name: 'How hard was that set?' })).toBeVisible();
		await pill(page).getByRole('radio', { name: '8' }).check();
		expect(await outboxTypes(page)).toEqual(['workout.start', 'set.log', 'set.edit']);
		await reload(page);
		await expect(pill(page).getByRole('radio', { name: '8' })).toBeChecked();
		expect(await outboxTypes(page)).toEqual(['workout.start', 'set.log', 'set.edit']);
	});

	test('at zero it vibrates where the browser can, and after a closed tab it says how long ago it ended', async ({
		page,
		browserName
	}) => {
		const errors: string[] = [];
		page.on('pageerror', (error) => errors.push(error.message));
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

		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await expect(time(page)).toHaveText('2:00');
		await page.clock.fastForward(120_000 + 42_000);
		await expect(pill(page)).toHaveAttribute('data-phase', 'over');
		await expect(time(page)).toHaveText('0:42');
		await expect(pill(page)).toContainText('Rest over');
		if (browserName === 'chromium') {
			await expect.poll(vibrations).toEqual([[200, 100, 200]]);
		} else {
			expect(await vibrations()).toEqual([]);
		}

		// A closed tab: on reopening, the rest that ended meanwhile reads over, and buzzes no more.
		await reload(page);
		await expect(pill(page)).toHaveAttribute('data-phase', 'over');
		await expect(time(page)).toHaveText('0:42');
		await page.clock.fastForward(5_000);
		await expect(time(page)).toHaveText('0:47');
		expect(await vibrations()).toEqual([]);

		await connect(page);
		// Over, the one button names the set it starts: the leg press's set 2.
		await expect(startNext(page)).toHaveText('Start set 2');
		await startNext(page).click();
		await expect(pill(page)).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test('the bar is one CSS animation from the timestamps: it fills on its own, holds while paused, takes +30 s into its length, and over it is full at the same height', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await expect(time(page)).toHaveText('2:00');
		expect(await readBar(page)).toMatchObject({
			animations: [{ playState: 'running', duration: 120_000, delay: 0 }],
			written: ''
		});
		const height = (await pill(page).boundingBox())!.height;

		// Paused 40 s in: it stands a third of the way, still.
		await page.clock.fastForward(40_000);
		await menuRest(page, 'menu-rest-pause');
		await expect(pill(page)).toHaveAttribute('data-phase', 'paused');
		const paused = await readBar(page);
		expect(paused.animations).toEqual([{ playState: 'paused', duration: 120_000, delay: -40_000 }]);
		expect(paused.scale).toBeCloseTo(1 / 3, 2);
		expect(paused.written).toBe('');

		// +30 s while paused: the same 40 s in, of 2:30.
		await time(page).click();
		await expect(time(page)).toHaveText('1:50');
		const added = await readBar(page);
		expect(added.animations).toEqual([{ playState: 'paused', duration: 150_000, delay: -40_000 }]);
		expect(added.scale).toBeCloseTo(40 / 150, 2);

		await menuRest(page, 'menu-rest-pause');
		expect((await readBar(page)).animations).toEqual([
			{ playState: 'running', duration: 150_000, delay: -40_000 }
		]);

		// Run out: full, nothing left running, and the screen keeps its height.
		await page.clock.fastForward(111_000);
		await expect(pill(page)).toHaveAttribute('data-phase', 'over');
		expect((await readBar(page)).scale).toBeCloseTo(1, 5);
		expect((await pill(page).boundingBox())!.height).toBeCloseTo(height, 0);
	});

	test('with reduced motion the bar has no animation and steps with the time', async ({ page }) => {
		await page.emulateMedia({ reducedMotion: 'reduce' });
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await expect(time(page)).toHaveText('2:00');
		await page.clock.fastForward(30_000);
		await expect(time(page)).toHaveText('1:30');
		const reading = await readBar(page);
		expect(reading.animations).toEqual([]);
		expect(reading.scale).toBeCloseTo(0.25, 2);
	});

	test('the stopwatch changes on the rest timer’s frame, never between its ticks', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await expect(time(page)).toHaveText('2:00');
		// Half a second into the rest, the stopwatch from 0:00 (paused, reset, then resumed): on
		// its own it would turn over half a second apart from the rest.
		await page.clock.runFor(500);
		await clockRow(page, 'clock-pause', 'Pause the clock');
		await clockRow(page, 'clock-reset', 'Reset the clock to 0:00');
		await expect(stopwatch(page)).toHaveText('0:00');
		await clockRow(page, 'clock-pause', 'Resume the clock');
		await expect(time(page)).toHaveText('2:00');

		const read = async () => [await stopwatchText(page), (await time(page).textContent())!.trim()];
		let [watch, rest] = await read();
		let turns = 0;
		for (let step = 0; step < 40; step++) {
			await page.clock.runFor(100);
			const [nextWatch, nextRest] = await read();
			if (nextWatch !== watch) {
				turns += 1;
				expect(nextRest, `the stopwatch turned to ${nextWatch} with the rest at ${rest}`).not.toBe(
					rest
				);
			}
			[watch, rest] = [nextWatch!, nextRest!];
		}
		expect(turns, 'the stopwatch ran').toBeGreaterThanOrEqual(3);
	});

	test('with auto-start off, a set starts no rest, so there is no resting screen and no Start rest to offer', async ({
		page
	}) => {
		await page.addInitScript(() =>
			localStorage.setItem('pc:workout:v1', JSON.stringify({ autoStartRest: false }))
		);
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await expect(pill(page)).toHaveCount(0);
		await expect(page.getByTestId('start-rest')).toHaveCount(0);
		await expect(logger(page)).toBeVisible();
	});

	test('in the superset: no rest after A1 set 1, the round’s 1:30 after A2 set 1', async ({
		page
	}) => {
		await open(page, PULL_UP);
		await logger(page).getByTestId('complete-set').click();
		await expect(heading(page)).toHaveText('A2 Plank');
		await expect(pill(page)).toHaveCount(0);
		// The plank is held (v2/10f): Start, a second on (a Stop within half a second of Start is a
		// double tap's second, no Stop), then Stop, which logs it.
		await logger(page).getByTestId('complete-set').click();
		await expect(logger(page).getByTestId('hold')).toBeVisible();
		await expect(pill(page)).toHaveCount(0);
		await page.clock.runFor(1_000);
		await logger(page).getByTestId('complete-set').click();
		await expect(time(page)).toHaveText('1:30');
		await startNext(page).click();
		await expect(heading(page)).toHaveText('A1 Pull-up');
	});

	test('the resting screen fills the phone: its Start next set clears the safe area, and it is in view', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		await forceSafeArea(page, { bottom: 34 });
		await logLegPress(page);
		await expect(time(page)).toHaveText('2:00');
		await expect(pill(page)).toBeInViewport();
		// The time itself, whole, on the first screen.
		await expect(time(page)).toBeInViewport({ ratio: 1 });
		const viewport = page.viewportSize()!;
		const button = (await startNext(page).boundingBox())!;
		expect(
			button.y + button.height,
			'Start next set ends above the home indicator'
		).toBeLessThanOrEqual(viewport.height - 34);
		expect(button.y).toBeGreaterThanOrEqual(0);
	});

	test('Start next set, from the keyboard, clears the rest and focuses Complete set', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await startNext(page).press('Enter');
		await expect(pill(page)).toHaveCount(0);
		await expect(logger(page).getByTestId('complete-set')).toBeFocused();
	});

	test('a key is never held by the window a tap opens: Start next set, pressed at once, clears the rest', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await expect(pill(page)).toBeVisible();
		// The tap's window is open: the pointer reaches nothing, and a key still does.
		await expect(page.getByTestId('workout-main').locator('.screens')).toHaveCSS(
			'pointer-events',
			'none'
		);
		await startNext(page).press('Enter');
		await expect(pill(page)).toHaveCount(0);
		await expect(logger(page).getByTestId('complete-set')).toBeFocused();
	});

	test('the rest is the exercise’s own: its Next row names the exercise’s next set, and Start next set goes on to it', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		// Reached from the exercise with no step away from it: the set's Done shows the rest, which
		// names the leg press's next set.
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');
		await expect(page.getByTestId('rest-next')).toContainText('Set 2 of 3');
		// Start next set ends it on the same exercise, at that set.
		await startNext(page).click();
		await expect(pill(page)).toHaveCount(0);
		await expect(heading(page)).toHaveText('Leg press');
		await expect(line(page)).toContainText('Leg press · set 2 of 3');
	});

	test('the stopwatch pauses and resumes, each surviving a reload', async ({ page }) => {
		await open(page);
		await expect(stopwatch(page)).not.toHaveAttribute('data-paused');
		const clockButton = page.getByTestId('workout-clock');
		await expect(clockButton).toHaveAccessibleName('Workout clock');
		await clockRow(page, 'clock-pause', 'Pause the clock');
		await expect(stopwatch(page)).toHaveAttribute('data-paused', '');
		await expect(clockButton).toHaveAccessibleName('Workout clock, paused');
		const paused = await stopwatchText(page);
		await page.clock.fastForward(60_000);
		await expect(stopwatch(page)).toHaveText(paused);
		await reload(page);
		await expect(stopwatch(page)).toHaveAttribute('data-paused', '');
		await expect(stopwatch(page)).toHaveText(paused);

		await connect(page);
		await clockRow(page, 'clock-pause', 'Resume the clock');
		await expect(stopwatch(page)).not.toHaveAttribute('data-paused');
		await page.clock.fastForward(5_000);
		await expect(stopwatch(page)).not.toHaveText(paused);
		await reload(page);
		await expect(stopwatch(page)).not.toHaveAttribute('data-paused');
		const running = await stopwatchText(page);
		await page.clock.fastForward(3_000);
		await expect(stopwatch(page)).not.toHaveText(running);

		await connect(page);
		await clockRow(page, 'clock-pause', 'Pause the clock');
		await clockRow(page, 'clock-reset', 'Reset the clock to 0:00');
		await expect(stopwatch(page)).toHaveText('0:00');
		expect(await outboxTypes(page)).toEqual(['workout.start']);
	});

	test('the clock opens its sheet: the workout, the time on the clock and where it is saved, then the list, adding, the clock and Rest and sounds', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		const button = page.getByTestId('workout-clock');
		await expect(button).toHaveAccessibleName('Workout clock');
		await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
		// The time itself keeps its name, so the tests that read it still do.
		await expect(stopwatch(page)).toHaveAccessibleName('Workout time');
		const target = await button.boundingBox();
		expect(target!.width).toBeGreaterThanOrEqual(44);
		expect(target!.height).toBeGreaterThanOrEqual(44);

		const sheet = await openClock(page);
		const dialog = page.getByRole('dialog', { name: 'Lower body & pull' });
		await expect(dialog).toBeVisible();
		// "{time} on the clock · {saved}", the time the top line shows, and ticking with it.
		// Sync is held in this file, so the words read 'saved on this device'; 'everything saved' is
		// pinned by sheet-words.test.ts (synced), which no e2e here can reach.
		const line = (time: string) =>
			new RegExp(`^${time} on the clock · (everything saved|saved on this device)$`);
		const before = await stopwatchText(page);
		await expect(dialog).toHaveAccessibleDescription(line(before));
		await page.clock.fastForward(5_000);
		const after = await stopwatchText(page);
		expect(after).not.toBe(before);
		await expect(dialog).toHaveAccessibleDescription(line(after));

		// Running, with no rest held: the list, adding, Pause, Rest and sounds, in that order.
		const rows = ['menu-exercises', 'menu-add-exercise', 'clock-pause', 'menu-settings'];
		const words = ['All exercises', 'Add an exercise', 'Pause the clock', 'Rest and sounds'];
		for (const [i, id] of rows.entries()) await expect(sheet.getByTestId(id)).toHaveText(words[i]!);
		await expect(sheet.getByTestId('clock-reset')).toHaveCount(0);
		await expect(sheet.getByTestId('menu-rest-pause')).toHaveCount(0);
		await expect(sheet.getByTestId('menu-rest-reset')).toHaveCount(0);
		await expect(sheet.getByTestId('menu-settings')).toHaveAttribute('aria-haspopup', 'dialog');
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(button).toBeFocused();

		// Paused: Resume, then Reset, and the line says so.
		await clockRow(page, 'clock-pause', 'Pause the clock');
		const paused = await openClock(page);
		await expect(dialog).toHaveAccessibleDescription(
			new RegExp(`^${await stopwatchText(page)} on the clock, paused · `)
		);
		await expect(paused.getByTestId('clock-pause')).toHaveText('Resume the clock');
		await expect(paused.getByTestId('clock-reset')).toHaveText('Reset the clock to 0:00');
	});

	test('a rest held adds Pause the rest and Start the rest again to the clock’s sheet; once over, only the second', async ({
		page
	}) => {
		await open(page, LEG_PRESS, AT_120);
		await logLegPress(page);
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');
		let sheet = await openClock(page);
		await expect(sheet.getByTestId('menu-rest-pause')).toHaveText('Pause the rest');
		await expect(sheet.getByTestId('menu-rest-reset')).toHaveText('Start the rest again');
		await sheet.getByTestId('menu-rest-pause').click();
		await expect(sheet).toBeHidden();
		await expect(pill(page)).toHaveAttribute('data-phase', 'paused');
		sheet = await openClock(page);
		await expect(sheet.getByTestId('menu-rest-pause')).toHaveText('Resume the rest');
		await sheet.getByTestId('menu-rest-pause').click();
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');

		await page.clock.fastForward(3 * 60_000);
		await expect(pill(page)).toHaveAttribute('data-phase', 'over');
		sheet = await openClock(page);
		await expect(sheet.getByTestId('menu-rest-pause')).toHaveCount(0);
		await expect(sheet.getByTestId('menu-rest-reset')).toHaveText('Start the rest again');
		await sheet.getByTestId('menu-rest-reset').click();
		await expect(pill(page)).toHaveAttribute('data-phase', 'running');
		await expect(time(page)).toHaveText('2:00');
	});

	test('the run page’s clock opens the clock’s sheet: it pauses and resumes, and has no list rows and no Reset', async ({
		page
	}) => {
		const { run } = await workoutDay();
		await seedWorkout(page, run);
		await gotoWorkout(page, 'run');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		// A run's top line has the plain clock (v2/13d), which opens the sheet the strength view's does.
		let sheet = await openClock(page);
		await expect(sheet.getByTestId('menu-exercises')).toHaveCount(0);
		await expect(sheet.getByTestId('menu-add-exercise')).toHaveCount(0);
		await expect(sheet.getByTestId('clock-pause')).toHaveText('Pause the clock');
		await sheet.getByTestId('clock-pause').click();
		await expect(sheet).toBeHidden();
		await expect(stopwatch(page)).toHaveAttribute('data-paused', '');
		sheet = await openClock(page);
		await expect(sheet.getByTestId('clock-pause')).toHaveText('Resume the clock');
		// Its kept time reads the stopwatch from the start: a run's clock has no Reset.
		await expect(sheet.getByTestId('clock-reset')).toHaveCount(0);
		await sheet.getByTestId('clock-pause').click();
		await expect(sheet).toBeHidden();
		await expect(stopwatch(page)).not.toHaveAttribute('data-paused');
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`no WCAG A/AA violations while resting, paused and over (${theme} theme)`, async ({
			page
		}, testInfo) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			// The clock runs here: axe has timers of its own.
			await open(page, LEG_PRESS, { ...AT_120, pause: false });
			await logLegPress(page);
			await expect(pill(page)).toHaveAttribute('data-phase', 'running');
			expect(await audit(page), 'resting').toEqual([]);
			if (theme === 'dark') await captureScreen(page, testInfo, 'workout-rest');

			await menuRest(page, 'menu-rest-pause');
			await expect(pill(page)).toHaveAttribute('data-phase', 'paused');
			expect(await audit(page), 'paused').toEqual([]);
			if (theme === 'dark') await captureScreen(page, testInfo, 'workout-rest-paused');

			await menuRest(page, 'menu-rest-pause');
			await page.clock.fastForward(3 * 60_000);
			await expect(pill(page)).toHaveAttribute('data-phase', 'over');
			// Over, Start set n turns amber through a transition: axe reads its colours once it ends.
			await startNext(page).evaluate((el) =>
				Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished))
			);
			expect(await audit(page), 'over').toEqual([]);
			if (theme === 'dark') await captureScreen(page, testInfo, 'workout-rest-over');
		});

		test(`the clock’s sheet has no WCAG A/AA violations, with a rest held and paused (${theme} theme)`, async ({
			page
		}) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			// The clock runs here: axe has timers of its own.
			await open(page, LEG_PRESS, { ...AT_120, pause: false });
			await logLegPress(page);
			await expect(pill(page)).toHaveAttribute('data-phase', 'running');
			// Once the sheet has risen: axe reads its colours, not a fade's.
			const risen = () =>
				page.evaluate(() =>
					Promise.all(
						document
							.getAnimations()
							.filter((animation) => animation instanceof CSSTransition)
							.map((animation) => animation.finished.catch(() => null))
					)
				);
			await openClock(page);
			await risen();
			expect(await audit(page), 'with a rest held').toEqual([]);
			await page.keyboard.press('Escape');
			await expect(page.getByTestId('clock-sheet')).toBeHidden();
			await clockRow(page, 'clock-pause', 'Pause the clock');
			await openClock(page);
			await risen();
			expect(await audit(page), 'paused').toEqual([]);
		});
	}
});
