/**
 * The strength view in a desktop window (1440 × 900): the set screen alone in the main column
 * (v2/10d; v2/10e centres it), the session's exercises in the × menu's All exercises, the current
 * one marked aria-current, long names fitting both.
 */
import { expect, test, type Page } from '@playwright/test';
import { DB_NAME, STORES } from '../src/lib/client/workout/names';
import { BELOW_DESKTOP_WIDTH, boxOf, DESKTOP_WIDTHS, expectNoSideScroll } from './desktop';
import { captureScreen } from './support';
import {
	closeSheet,
	exerciseName,
	gotoWorkout,
	openMenu,
	seedWorkout,
	workoutDay
} from './workout-support';

const LONG = 'Single-arm dumbbell Bulgarian split squat with a three-second pause';

async function setPosition(page: Page, workoutId: string, position: number) {
	await page.evaluate(
		async ({ name, store, workoutId, position }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const objects = db.transaction(store, 'readwrite').objectStore(store);
			const read = objects.get(workoutId);
			await new Promise((resolve) => (read.onsuccess = resolve));
			const record = read.result as { device: { position: number } };
			record.device.position = position;
			objects.put(record);
			await new Promise((resolve) => (objects.transaction.oncomplete = resolve));
			db.close();
		},
		{ name: DB_NAME, store: STORES.workouts, workoutId, position }
	);
}

/** All exercises, the × menu's sheet (the side list's interim home, v2/10d). */
const side = (page: Page) => page.getByTestId('workout-side');
const setScreen = (page: Page) => page.getByTestId('workout-main').getByTestId('set-logger');
const heading = exerciseName;

async function openExercises(page: Page) {
	await (await openMenu(page)).getByTestId('menu-exercises').click();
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
});
