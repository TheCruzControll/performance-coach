/**
 * Logging a set in a desktop window (1440 × 900): the set screen sits in the main column, not
 * fixed (v2/10d), the 390 px column centred both ways (v2/10e); its numbers (N1) and Done work by
 * keyboard alone, in the strength screens' focus order (3.3); and every control shows a hover and
 * a focus state.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Mutation } from '../src/lib/domain/workout';
import { DB_NAME, STORES } from '../src/lib/client/workout/names';
import { boxOf, expectNoSideScroll } from './desktop';
import { captureScreen } from './support';
import {
	expectFocusColumn,
	gotoWorkout,
	openSets,
	readOutbox,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

const LEG_PRESS = 2;

async function open(page: Page, position = 1) {
	const { strength } = await workoutDay();
	const workoutId = await seedWorkout(page, strength);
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
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(logger(page)).toBeVisible();
}

const logger = (page: Page) => page.getByTestId('set-logger');
const done = (page: Page) => logger(page).getByTestId('complete-set');
const numbers = (page: Page) => page.getByTestId('stepper-sheet');
const field = (page: Page, id: 'edit-xl' | 'edit-m') =>
	numbers(page).getByTestId(id).getByRole('spinbutton');
const setLogs = async (page: Page) =>
	(await readOutbox(page))
		.map((entry) => entry.envelope)
		.filter((m): m is Extract<Mutation, { type: 'set.log' }> => m.type === 'set.log');

/** A computed style of `target`. */
const style = (target: Locator, property: string) =>
	target.evaluate((el, property) => getComputedStyle(el).getPropertyValue(property), property);

/** Tabs forward until `target` has the focus (at most `max` presses). */
async function tabTo(page: Page, target: Locator, max = 30) {
	for (let i = 0; i < max; i += 1) {
		if (await target.evaluate((el) => el === document.activeElement)) return;
		await page.keyboard.press('Tab');
	}
	await expect(target).toBeFocused();
}

test.describe('logging a set on a desktop', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('the set screen sits in the main column, not fixed', async ({ page }, testInfo) => {
		await open(page);
		expect(await logger(page).evaluate((el) => getComputedStyle(el).position)).toBe('static');
		const column = await boxOf(page.getByTestId('workout-main'));
		const box = await boxOf(logger(page));
		expect(Math.abs(box.y - column.y), 'first in the column').toBeLessThanOrEqual(1);
		expect(box.x).toBeGreaterThanOrEqual(column.x - 1);
		expect(box.x + box.width).toBeLessThanOrEqual(column.x + column.width + 1);
		// The column is Paper's 390 px, centred across the window and down the room (v2/10e).
		await expectFocusColumn(page, logger(page));
		// Done inside the window, under the numerals.
		const action = await boxOf(done(page));
		const xl = await boxOf(logger(page).getByTestId('set-xl'));
		expect(action.y).toBeGreaterThan(xl.y + xl.height);
		expect(action.y + action.height).toBeLessThanOrEqual(page.viewportSize()!.height);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-logging');
	});

	test('by keyboard: the screen in focus order, arrows and Page keys step the numbers, Enter logs', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		// 3.3: the ×, the clock, then the screen top to bottom: the label line, the dashes, the
		// numerals, the hint when it is a button, Done, the link.
		const order = [
			page.getByTestId('workout-menu-button'),
			page.getByRole('button', { name: 'Pause workout time' }),
			logger(page).getByTestId('exercise-line'),
			logger(page).getByTestId('set-dashes'),
			logger(page).getByTestId('set-xl'),
			logger(page).getByTestId('set-m'),
			done(page),
			logger(page).getByTestId('set-more')
		];
		// The sync status sits between the × and the clock (3.3) while it is a button (it opens the
		// sync sheet; Saved is quiet text). It loads before the menu, so once the × is there it is.
		await expect(order[0]!).toBeVisible();
		const pill = page.getByTestId('workout-header').locator('button[data-testid="sync-pill"]');
		if (await pill.isVisible()) order.splice(1, 0, pill);
		await tabTo(page, order[0]!);
		for (const target of order.slice(1)) {
			await page.keyboard.press('Tab');
			await expect(target).toBeFocused();
		}

		// The numerals open the numbers (N1) at their field: arrows and Page keys step it.
		await logger(page).getByTestId('set-xl').focus();
		await page.keyboard.press('Enter');
		await expect(numbers(page)).toBeVisible();
		await expect(field(page, 'edit-xl')).toBeFocused();
		await page.keyboard.press('ArrowUp');
		await expect(field(page, 'edit-xl')).toHaveAttribute('aria-valuenow', '2.5');
		await page.keyboard.press('PageUp');
		await expect(field(page, 'edit-xl')).toHaveAttribute('aria-valuenow', '12.5');
		await page.keyboard.press('PageUp');
		await page.keyboard.press('ArrowDown');
		await expect(field(page, 'edit-xl')).toHaveAttribute('aria-valuenow', '20');
		await page.keyboard.press('PageDown');
		await expect(field(page, 'edit-xl')).toHaveAttribute('aria-valuenow', '10');
		await field(page, 'edit-m').focus();
		await page.keyboard.press('ArrowDown');
		await expect(field(page, 'edit-m')).toHaveAttribute('aria-valuenow', '9');
		await page.keyboard.press('PageUp');
		await expect(field(page, 'edit-m')).toHaveAttribute('aria-valuenow', '14');
		await page.keyboard.press('PageDown');
		// Use by keyboard keeps them for this set; the focus goes back to the numeral.
		await tabTo(page, numbers(page).getByTestId('use-numbers'));
		await page.keyboard.press('Enter');
		await expect(numbers(page)).toBeHidden();
		await expect(logger(page).getByTestId('set-xl')).toBeFocused();

		// Done by keyboard. A set logs with no RPE (v2/10b): the effort is asked on the resting
		// screen after it.
		await page.keyboard.press('Tab');
		await page.keyboard.press('Tab');
		await expect(done(page)).toBeFocused();
		await page.keyboard.press('Enter');
		await expect.poll(async () => (await setLogs(page)).length).toBe(1);
		expect((await setLogs(page))[0]!.payload).toMatchObject({ weight: 10, reps: 9, rpe: null });
		// The resting screen takes the set's place, and the focus goes on to its Start next set,
		// never to the page; Enter there ends the rest and brings it back to Done, so Enter logs
		// the next set too.
		await expect(page.getByTestId('rest-timer')).toBeVisible();
		await expect(page.getByTestId('start-next')).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('rest-timer')).toHaveCount(0);
		await expect(done(page)).toBeFocused();
		await page.keyboard.press('Enter');
		await expect.poll(async () => (await setLogs(page)).length).toBe(2);
		expect((await setLogs(page))[1]!.payload).toMatchObject({ setIndex: 2, weight: 10 });
		await expect(page.getByTestId('start-next')).toBeFocused();
		await page.keyboard.press('Enter');
		await openSets(page);
		await expect(setRows(page).first()).toHaveAttribute('data-state', 'done');
	});

	test('every control has a focus ring and a hover state', async ({ page }, testInfo) => {
		await open(page, LEG_PRESS);

		const fill = await style(done(page), 'background-color');
		await done(page).hover();
		await expect.poll(() => style(done(page), 'background-color')).not.toBe(fill);
		await captureScreen(page, testInfo, 'workout-logging-hover');
		await page.mouse.move(0, 0);

		// Each control a mouse can point at changes its paint under it: a numeral's unit (4.2),
		// the label line's and the link's words.
		for (const id of ['exercise-line', 'set-xl', 'set-m', 'set-more']) {
			const control = logger(page).getByTestId(id);
			const paint = () =>
				control.evaluate((el) => {
					const s = getComputedStyle(el.querySelector('.unit') ?? el);
					return `${s.backgroundColor} ${s.color}`;
				});
			const before = await paint();
			await control.hover();
			await expect.poll(paint, `${id} on hover`).not.toBe(before);
			await page.mouse.move(0, 0);
		}

		// Keyboard focus: each control, in Tab order, shows a ring of at least 2 px.
		for (const id of [
			'exercise-line',
			'set-dashes',
			'set-xl',
			'set-m',
			'complete-set',
			'set-more'
		]) {
			const control = logger(page).getByTestId(id);
			await control.focus();
			await page.keyboard.press('Shift+Tab');
			await page.keyboard.press('Tab');
			await expect(control).toBeFocused();
			const width = parseFloat(await style(control, 'outline-width'));
			const outline = await style(control, 'outline-style');
			const shadow = await style(control, 'box-shadow');
			expect((width >= 2 && outline !== 'none') || shadow !== 'none', id).toBe(true);
		}
		await done(page).focus();
		await captureScreen(page, testInfo, 'workout-logging-focus');
	});
});
