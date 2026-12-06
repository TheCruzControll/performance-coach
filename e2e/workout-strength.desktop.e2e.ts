/**
 * The strength view in a desktop window (1440 × 900): the set screen alone in the main column
 * (v2/10d; v2/10e centres it), the session's exercises in the clock sheet's All exercises, the current
 * one marked aria-current, long names fitting both; 'Your plan changed' beside the column, so the
 * centred set never moves as it arrives (v2/10f).
 */
import { expect, test, type Page } from '@playwright/test';
import {
	BELOW_DESKTOP_WIDTH,
	boxOf,
	DESKTOP_WIDTHS,
	expectNoSideScroll,
	layoutShiftDuring
} from './desktop';
import { captureScreen } from './support';
import {
	closeSheet,
	exerciseName,
	gotoWorkout,
	openClock,
	seedWorkout,
	setPosition,
	workoutDay
} from './workout-support';

const LONG = 'Single-arm dumbbell Bulgarian split squat with a three-second pause';

/** All exercises, the clock sheet's row (the side list's interim home, v2/10d). */
const side = (page: Page) => page.getByTestId('workout-side');
const setScreen = (page: Page) => page.getByTestId('workout-main').getByTestId('set-logger');
const heading = exerciseName;

async function openExercises(page: Page) {
	await (await openClock(page)).getByTestId('menu-exercises').click();
	await expect(side(page)).toBeVisible();
}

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
		const rows = side(page).getByRole('listitem');
		await expect(rows).toHaveText([
			/^Back squat\s*0 of 4 sets\s*$/,
			/^Leg press\s*0 of 3 sets\s*$/,
			/^Romanian deadlift\s*0 of 3 sets\s*$/,
			/^A1 Pull-up\s*0 of 3 sets\s*$/,
			/^A2 Plank\s*0 of 3 sets\s*$/
		]);
		await expect(side(page).locator('[aria-current="step"]')).toHaveText(/Back squat/);
		await closeSheet(page, 'workout-side');

		await setPosition(page, workoutId, 4);
		await page.reload();
		await expect(heading(page)).toHaveText('A1 Pull-up');
		await openExercises(page);
		await expect(side(page).locator('[aria-current="step"]')).toHaveText(/^A1 Pull-up/);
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
		const list = await boxOf(side(page).locator('.sheet'));
		const name = await boxOf(side(page).getByText(LONG));
		expect(name.x + name.width, 'the name inside All exercises').toBeLessThanOrEqual(
			list.x + list.width + 1
		);
	});

	test('“Your plan changed” arrives beside the column, under the ×, and the set does not move', async ({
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

		const notice = page.getByTestId('workout-replanned');
		const shift = await layoutShiftDuring(page, async () => {
			answer();
			await expect(notice).toBeVisible();
		});
		expect(shift, 'layout shift as the notice arrives').toBe(0);
		for (const [i, part] of parts.entries()) {
			const after = await boxOf(part);
			expect(Math.abs(after.y - before[i]!.y), `${part} stays`).toBeLessThanOrEqual(1);
			expect(Math.abs(after.x - before[i]!.x), `${part} stays`).toBeLessThanOrEqual(1);
		}
		// Left of the column, under the top line: it covers nothing of the set.
		const box = await boxOf(notice);
		const column = await boxOf(setScreen(page));
		const line = await boxOf(page.getByTestId('workout-header'));
		expect(box.x + box.width, 'left of the column').toBeLessThanOrEqual(column.x);
		expect(box.y, 'under the top line').toBeGreaterThanOrEqual(line.y + line.height);
		await expect(notice.getByRole('button', { name: 'Use the new plan' })).toBeVisible();
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-replanned-desktop');
	});
});
