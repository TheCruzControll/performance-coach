/**
 * The workout's flow between exercises on /workout (PRD §7, v2/10d): Done on an exercise's last
 * set moves the workout on by itself, after its rest, and says where it went; All exercises (the ×
 * menu's) goes to any exercise, kept on this device across a reload; Done keeps its place from
 * one exercise to the next. From the shared kit fixture seeded in IndexedDB; sync is held
 * ('hold'), so nothing here writes Postgres: the current exercise is device state, never sent, so
 * the outbox keeps only the workout's start and its sets. It replaces workout-navigation's
 * Previous, Next, swipe and side list, which the set screen has none of.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { StrengthKit } from '../src/lib/domain/workout';
import { boxOf, expectNoSideScroll } from './desktop';
import { captureScreen } from './support';
import {
	afterDone,
	enterNumbers,
	exerciseName,
	gotoWorkout,
	goToExercise,
	openAllExercises,
	readOutbox,
	readWorkout,
	seedWorkout,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

const [BACK_SQUAT, LEG_PRESS, , PULL_UP] = [1, 2, 3, 4];

/** Seeds the workout at `position`, opens /workout and waits until it can log. */
async function open(page: Page, position = BACK_SQUAT): Promise<string> {
	const workoutId = await seedWorkout(page, kit, { position });
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(setScreen(page)).toBeVisible();
	return workoutId;
}

const main = (page: Page) => page.getByTestId('workout-main');
const setScreen = (page: Page) => main(page).getByTestId('set-logger');
const heading = exerciseName;
const line = (page: Page) => setScreen(page).getByTestId('exercise-line');
const done = (page: Page) => setScreen(page).getByTestId('complete-set');
const said = (page: Page) => page.getByTestId('up-next-said');
const state = (page: Page) => main(page).getByTestId('exercise-state');

/** The outbox's mutation types: a move between exercises is never one. */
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

/**
 * Logs the leg press's three sets at 120 kg: the first asks for the weight (N1), the rest keep it.
 * Each rest is ended with Start next set; with `keepLastRest`, the last set's rest is left on
 * screen. `onLast` runs before the last set's Done.
 */
async function finishLegPress(
	page: Page,
	{ keepLastRest = false, onLast }: { keepLastRest?: boolean; onLast?: () => Promise<void> } = {}
) {
	await enterNumbers(page, { load: '120' });
	for (let set = 1; set <= 3; set += 1) {
		await expect(line(page)).toContainText(`set ${set} of 3`);
		if (set === 3) await onLast?.();
		await done(page).click();
		if (keepLastRest && set === 3) {
			await expect(page.getByTestId('rest-timer')).toBeVisible();
			return;
		}
		await afterDone(page);
	}
}

/** Every layout shift no input explains, summed from now until the returned function is called. */
async function watchShifts(page: Page): Promise<() => Promise<number>> {
	await page.evaluate(() => {
		const sum = { value: 0 };
		const add = (entries: PerformanceEntryList) => {
			for (const entry of entries as unknown as { value: number; hadRecentInput: boolean }[])
				if (!entry.hadRecentInput) sum.value += entry.value;
		};
		const observer = new PerformanceObserver((list) => add(list.getEntries()));
		observer.observe({ type: 'layout-shift' });
		Object.assign(window, {
			__shifts: () => {
				add(observer.takeRecords());
				observer.disconnect();
				return sum.value;
			}
		});
	});
	return () => page.evaluate(() => (window as unknown as { __shifts: () => number }).__shifts());
}

test.describe('the flow between exercises (IndexedDB only)', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('the leg press done: its rest names the Romanian deadlift, which is announced and ready once the rest ends', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await finishLegPress(page, { keepLastRest: true });
		// The rest after the last set takes the screen, its Next row naming what follows, and nothing
		// is said yet (v2/10b). Start next set ends it: the next exercise's first set is there, said.
		await expect(page.getByTestId('rest-next')).toContainText('Romanian deadlift');
		await expect(said(page)).toHaveText('');
		await afterDone(page);
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await expect(heading(page)).toBeVisible();
		await expect(line(page)).toHaveText(/^\s*Exercise 3 of 5 · set 1 of 3/);
		// What the new screen is (12): the deadlift's first set, as the partner's is said in a
		// superset, not the whole exercise's '3 × 8'.
		await expect(said(page)).toHaveText('Next: Romanian deadlift, 8 reps at RPE 7');
		await expect(said(page)).toHaveAttribute('role', 'status');
		await expectNoSideScroll(page);
		expect(await outboxTypes(page)).toEqual(['workout.start', 'set.log', 'set.log', 'set.log']);
	});

	test('Done keeps its place from an exercise’s last set, through the rest, to the next exercise’s first set, and nothing shifts', async ({
		page,
		browserName
	}) => {
		await open(page, LEG_PRESS);
		const seen: {
			last?: Awaited<ReturnType<typeof boxOf>>;
			shifts?: () => Promise<number>;
		} = {};
		await finishLegPress(page, {
			keepLastRest: true,
			onLast: async () => {
				seen.last = await boxOf(done(page));
				if (browserName === 'chromium') seen.shifts = await watchShifts(page);
			}
		});
		const start = await boxOf(page.getByTestId('start-next'));
		await afterDone(page);
		await expect(heading(page)).toHaveText('Romanian deadlift');
		const first = await boxOf(done(page));
		const last = seen.last!;
		const moved = (['x', 'y', 'width', 'height'] as const)
			.filter((key) => Math.abs(first[key] - last[key]) > 1)
			.map((key) => `${key} ${last[key]} → ${first[key]}`);
		expect(moved, 'Done at the same place on both exercises').toEqual([]);
		// The resting screen's button sits in Done's band at the foot (6.2): within the screen.
		expect(start.y + start.height).toBeLessThanOrEqual(page.viewportSize()!.height);
		// Chromium reports layout shifts; every screen here is a new subtree, which shifts nothing.
		if (seen.shifts) expect(await seen.shifts(), 'layout shift with no input').toBe(0);
	});

	test('All exercises goes to an exercise, and it survives a reload', async ({ page }) => {
		const workoutId = await open(page);
		await goToExercise(page, 'Romanian deadlift');
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await expect
			.poll(
				async () =>
					((await readWorkout(page, workoutId)) as { device: { position: number } }).device.position
			)
			.toBe(3);
		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await expect(line(page)).toHaveText(/^\s*Exercise 3 of 5 · set 1 of 3/);
		// Moving is device state: nothing is sent for it.
		expect(await outboxTypes(page)).toEqual(['workout.start']);
	});

	test('All exercises is a screen beside the set: it keeps the set under it, and Escape and the way back return to the clock (v2/11d)', async ({
		page
	}, testInfo) => {
		await open(page);
		await expect(page).toHaveTitle('Workout · Performance Coach');
		// The numbers typed on the set are kept under the screen.
		await enterNumbers(page, { load: '110' });
		await expect(setScreen(page).getByTestId('set-xl')).toContainText('110');
		const list = await openAllExercises(page);
		await expect(page).toHaveTitle('All exercises · Performance Coach');
		await expect(list.getByRole('heading', { level: 1 })).toBeFocused();
		await expect(setScreen(page)).toBeHidden();
		await expect(page.getByTestId('workout-clock')).toHaveCount(0);
		await expect(page.getByTestId('exercises-back')).toHaveText(/^\s*Back squat\s*$/);
		await expect(list.getByTestId('exercise-row-name')).toHaveText([
			'Back squat',
			'Leg press',
			'Romanian deadlift',
			'Pull-up',
			'Plank'
		]);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-exercises');
		expect(await audit(page), 'All exercises, dark').toEqual([]);
		await page.evaluate(async () => {
			document.documentElement.dataset.theme = 'light';
			await new Promise((resolve) => requestAnimationFrame(resolve));
			await Promise.all(
				document
					.getAnimations()
					.filter((animation) => animation instanceof CSSTransition)
					.map((animation) => animation.finished.catch(() => null))
			);
		});
		expect(await audit(page), 'All exercises, light').toEqual([]);

		// Escape goes back: the set as it was, the focus on the clock, the page's own title.
		await page.keyboard.press('Escape');
		await expect(list).toBeHidden();
		await expect(setScreen(page)).toBeVisible();
		await expect(setScreen(page).getByTestId('set-xl')).toContainText('110');
		await expect(page.getByTestId('workout-clock')).toBeFocused();
		await expect(page).toHaveTitle('Workout · Performance Coach');

		// The top line's way back does the same.
		await openAllExercises(page);
		await page.getByTestId('exercises-back').click();
		await expect(list).toBeHidden();
		await expect(page.getByTestId('workout-clock')).toBeFocused();

		// A row goes to that exercise, the focus on the set screen's heading.
		await openAllExercises(page);
		await list
			.getByTestId('exercise-row')
			.filter({
				has: page.getByTestId('exercise-row-name').getByText('Leg press', { exact: true })
			})
			.click();
		await expect(list).toBeHidden();
		await expect(heading(page)).toHaveText('Leg press');
		await expect(heading(page)).toBeFocused();
		await expect(page).toHaveTitle('Workout · Performance Coach');
	});

	test('All exercises has the page’s one h1, and Escape with the picker over it closes only the picker (v2/11d)', async ({
		page
	}) => {
		await open(page);
		await openAllExercises(page);
		await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
		const add = page.getByTestId('exercise-list-add');
		// A screen in its place (v2/11e), not a dialog: no popup.
		await expect(add).not.toHaveAttribute('aria-haspopup', /.*/);
		await add.click();
		const picker = page.getByTestId('exercise-picker');
		await expect(picker).toBeVisible();
		await expect(page.getByTestId('workout-side')).toBeHidden();
		await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
		// Escape goes back to where the picker was opened from, All exercises, the focus on its row.
		await page.keyboard.press('Escape');
		await expect(picker).toBeHidden();
		await expect(page.getByTestId('workout-side')).toBeVisible();
		await expect(add).toBeFocused();
		// Escape again, with nothing open over it, goes back.
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('workout-side')).toBeHidden();
		await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
	});

	test('a rest keeps running under All exercises, and comes back with the way back (v2/11d)', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '120' });
		await done(page).click();
		const time = page.getByTestId('rest-timer').getByTestId('rest-time');
		await expect(time).toBeVisible();
		const before = await time.textContent();
		const list = await openAllExercises(page);
		await expect(page.getByTestId('rest-timer')).toBeHidden();
		await expect.poll(() => time.textContent(), { timeout: 5000 }).not.toBe(before);
		await page.getByTestId('exercises-back').click();
		await expect(list).toBeHidden();
		await expect(page.getByTestId('rest-timer')).toBeVisible();
	});

	test('the click that follows a row tap, a double tap’s second, reaches nothing under it (v2/11d)', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '120' });
		const target = await boxOf(done(page));
		const before = await outboxTypes(page);
		const list = await openAllExercises(page);
		await list
			.getByTestId('exercise-row')
			.filter({
				has: page.getByTestId('exercise-row-name').getByText('Leg press', { exact: true })
			})
			.click();
		// The second click of a double tap, on what is now under the pointer: Done.
		await page.mouse.click(target.x + target.width / 2, target.y + target.height / 2);
		await page.waitForTimeout(600);
		await expect(list).toBeHidden();
		expect(await outboxTypes(page), 'nothing was logged').toEqual(before);
		// A tap once the interval is over does log it.
		await done(page).click();
		await expect.poll(() => outboxTypes(page)).toEqual([...before, 'set.log']);
	});

	test('an exercise reached again once its sets are done says so, and offers the next one or a set more', async ({
		page
	}, testInfo) => {
		await open(page, LEG_PRESS);
		await finishLegPress(page);
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await goToExercise(page, 'Leg press');
		await expect(state(page).getByTestId('exercise-done')).toHaveText('All 3 sets done');
		await expect(state(page).getByTestId('add-set')).toBeVisible();
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-between-exercises');
		await state(page).getByRole('button', { name: 'Start Romanian deadlift' }).click();
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await expect(done(page)).toBeVisible();
	});

	test('nothing is said mid-exercise; inside the superset a set of A1 announces A2', async ({
		page
	}) => {
		await open(page, PULL_UP);
		await done(page).click();
		await afterDone(page);
		await expect(heading(page)).toHaveText('A2 Plank');
		await expect(said(page)).toHaveText('Next: A2 Plank, 45 s at RPE 7');

		await page.reload();
		await expect(setScreen(page)).toBeVisible();
		await expect(said(page)).toHaveText('');
		await goToExercise(page, 'Pull-up');
		await expect(heading(page)).toHaveText('A1 Pull-up');
		await expect(said(page)).toHaveText('');
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`no WCAG A/AA violations as the workout moves on (${theme} theme)`, async ({ page }) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await open(page, LEG_PRESS);
			expect(await audit(page), 'the leg press').toEqual([]);
			await finishLegPress(page);
			await expect(heading(page)).toHaveText('Romanian deadlift');
			expect(await audit(page), 'the next exercise').toEqual([]);
			await goToExercise(page, 'Leg press');
			await expect(state(page)).toBeVisible();
			expect(await audit(page), 'the exercise done').toEqual([]);
		});
	}
});
