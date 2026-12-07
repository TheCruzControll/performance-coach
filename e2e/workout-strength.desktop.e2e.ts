/**
 * The strength view in a desktop window (1440 × 900): the set screen alone in the main column
 * (v2/10d; v2/10e centres it), the session's exercises on All exercises, a screen beside the set
 * (v2/11d, the clock sheet's row opens it), the current one marked aria-current, long names fitting
 * both; 'The plan changed' (v2/11i), a 480 px dialog over the centred set, which never moves as it
 * arrives.
 */
import { expect, test, type Page } from '@playwright/test';
import {
	BELOW_DESKTOP_WIDTH,
	boxOf,
	DESKTOP_WIDTHS,
	expectNoSideScroll,
	layoutShiftDuring,
	layoutWidth
} from './desktop';
import { captureScreen } from './support';
import {
	closeSheet,
	exerciseName,
	gotoWorkout,
	openAllExercises,
	seedWorkout,
	setPosition,
	workoutDay
} from './workout-support';

const LONG = 'Single-arm dumbbell Bulgarian split squat with a three-second pause';

/** All exercises (v2/11d): a screen beside the set, opened from the clock sheet's row. */
const side = (page: Page) => page.getByTestId('workout-side');
const setScreen = (page: Page) => page.getByTestId('workout-main').getByTestId('set-logger');
const heading = exerciseName;

const openExercises = openAllExercises;

test.describe('the strength view on a desktop', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('the set screen has the main column, and All exercises lists the session, the current one marked', async ({
		page
	}, testInfo) => {
		const { strength } = await workoutDay();
		const workoutId = await seedWorkout(page, strength);
		await gotoWorkout(page);

		// The main column starts with the set screen: no rest is held before the first set.
		const main = await boxOf(setScreen(page));
		const column = await boxOf(page.getByTestId('workout-main'));
		expect(Math.abs(main.y - column.y), 'the set first in the column').toBeLessThanOrEqual(1);
		await captureScreen(page, testInfo, 'workout-exercise');

		await openExercises(page);
		const rows = side(page).getByTestId('exercise-row');
		await expect(rows).toHaveText([
			/^Back squat\s*Set 1 of 4\s*$/,
			/^Leg press\s*3 × 10\s*$/,
			/^Romanian deadlift\s*3 × 8\s*$/,
			/^A1 Pull-up\s*3 × 6–10\s*$/,
			/^A2 Plank\s*3 × 0:45\s*$/
		]);
		await expect(side(page).locator('[aria-current="step"]')).toHaveText(/Back squat/);

		// A screen in the set's place, the 390 px column read from the top: its heading 40 under the
		// top line, no clock in the line, the way back named for the exercise.
		const title = side(page).getByRole('heading', { level: 1 });
		await expect(title).toHaveText('Lower body & pull');
		await expect(title).toBeFocused();
		await expect(side(page).getByTestId('exercises-line')).toHaveText(
			/^\s*0 of 16 sets · \d+:\d\d\s*$/
		);
		await expect(page.getByTestId('exercises-back')).toHaveText(/Back squat/);
		await expect(page.getByTestId('workout-clock')).toHaveCount(0);
		const [line, heading1, screen] = await Promise.all([
			boxOf(page.getByTestId('workout-header')),
			boxOf(title),
			boxOf(page.getByTestId('workout-main'))
		]);
		expect(
			Math.abs(heading1.y - (line.y + line.height) - 40),
			'the heading 40 under the top line'
		).toBeLessThanOrEqual(1);
		expect(Math.abs(screen.width - 390), 'the 390 px column').toBeLessThanOrEqual(1);
		await expectNoSideScroll(page);

		await closeSheet(page, 'workout-side');
		await expect(page.getByTestId('workout-clock')).toBeFocused();

		await setPosition(page, workoutId, 4);
		await page.reload();
		await expect(heading(page)).toHaveText('A1 Pull-up');
		await openExercises(page);
		await expect(side(page).locator('[aria-current="step"]')).toHaveText(
			/^\s*A1 Pull-up\s*Set 1 of 3\s*$/
		);
		await expect(side(page).locator('[aria-current]')).toHaveCount(1);
	});

	test('long names fit the set screen and All exercises at every desktop width', async ({
		page
	}) => {
		const { strength } = await workoutDay();
		const long = structuredClone(strength);
		long.exercises[0]!.exercise.name = LONG;
		await seedWorkout(page, long);
		await gotoWorkout(page);
		await expect(heading(page)).toHaveText(LONG);

		for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
			const main = await boxOf(setScreen(page));
			const name = await boxOf(heading(page));
			expect(name.x + name.width, `the name inside the set at ${width}px`).toBeLessThanOrEqual(
				main.x + main.width + 1
			);
		}
		await page.setViewportSize({ width: 1440, height: 900 });
		await openExercises(page);
		const list = await boxOf(side(page));
		const name = await boxOf(side(page).getByText(LONG));
		expect(name.x + name.width, 'the name inside All exercises').toBeLessThanOrEqual(
			list.x + list.width + 1
		);
	});

	test('“The plan changed” is a 480 px dialog centred over the set, which does not move; both answers by keyboard', async ({
		page
	}, testInfo) => {
		const { strength } = await workoutDay();
		const workoutId = await seedWorkout(page, strength);
		// Begun from a kit saved here (kit-mark.ts), the page asks for the fresh one, which is another
		// planned session's: the plan was edited since (kit-refresh.ts, 'replanned').
		await page.evaluate((id) => sessionStorage.setItem('pc:kit-refresh:v1', id), workoutId);
		const fresh = { ...strength, plannedSessionId: '00000000-0000-4000-8000-0000000000e1' };
		let answer = () => {};
		const answered = new Promise<void>((resolve) => (answer = resolve));
		// The fresh kit once the set has painted; every other request held, as gotoWorkout's 'hold'.
		await page.route('**/api/workouts/**', async (route) => {
			if (new URL(route.request().url()).pathname !== '/api/workouts/kit') return;
			await answered;
			await route.fulfill({ json: fresh });
		});
		await page.goto('/workout');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		const parts = [
			heading(page),
			setScreen(page).getByTestId('set-xl'),
			setScreen(page).getByTestId('complete-set')
		];
		const before = await Promise.all(parts.map((part) => boxOf(part)));

		const dialog = page.getByRole('dialog', { name: 'The plan changed' });
		const shift = await layoutShiftDuring(page, async () => {
			answer();
			await expect(dialog).toBeVisible();
		});
		expect(shift, 'layout shift as the dialog arrives').toBe(0);
		for (const [i, part] of parts.entries()) {
			const after = await boxOf(part);
			expect(Math.abs(after.y - before[i]!.y), `${part} stays`).toBeLessThanOrEqual(1);
			expect(Math.abs(after.x - before[i]!.x), `${part} stays`).toBeLessThanOrEqual(1);
		}
		// Centred both ways, 480 wide: a dialog, not a notice beside the column. Measured once the sheet
		// has risen (class `visible`) and its 8 px, 240 ms move has finished.
		await expect(dialog).toHaveClass(/\bvisible\b/);
		await expect
			.poll(() => dialog.evaluate((el) => el.getAnimations({ subtree: true }).length), {
				message: 'the dialog has finished moving'
			})
			.toBe(0);
		const box = await boxOf(dialog.locator('.sheet').first());
		const window = page.viewportSize()!;
		expect(Math.abs(box.width - 480), 'its width').toBeLessThanOrEqual(1);
		expect(
			Math.abs(box.x + box.width / 2 - (await layoutWidth(page)) / 2),
			'centred across'
		).toBeLessThanOrEqual(2);
		expect(
			Math.abs(box.y + box.height / 2 - window.height / 2),
			'centred down'
		).toBeLessThanOrEqual(2);
		await expect(dialog.getByRole('button', { name: /^\s*Use the new plan\s*$/ })).toBeVisible();
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-replanned-desktop');

		// By keyboard: Tab reaches both answers, each with a focus ring; Keep this one closes it.
		const reached = new Set<string>();
		for (let i = 0; i < 6 && reached.size < 2; i++) {
			await page.keyboard.press('Tab');
			const focused = await page.evaluate(() => {
				const el = document.activeElement as HTMLElement | null;
				const ring =
					!!el && el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none';
				return { id: el?.getAttribute('data-testid') ?? '', ring };
			});
			if (['replanned-use', 'replanned-keep'].includes(focused.id)) {
				reached.add(focused.id);
				expect(focused.ring, `${focused.id} shows its focus ring`).toBe(true);
			}
		}
		expect([...reached].sort()).toEqual(['replanned-keep', 'replanned-use']);
		await page.keyboard.press('Enter');
		await expect(dialog).toBeHidden();
		await expect(heading(page)).toHaveText(strength.exercises[0]!.exercise.name);
		// No control opened it, so the focus goes to the page's h1, not the body.
		await expect(page.locator('main#main h1')).toBeFocused();
	});
});
