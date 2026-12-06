/**
 * The resting screen in a desktop window (1440 × 900, v2/10b): it takes the main column's width
 * under the top line (v2/10d), the 390 px column centred both ways (v2/10e), and every control of
 * it and of the top line's stopwatch has hover and focus-visible states, in tab order. Its controls
 * are the time (+30 s), the effort's five radios and Start next set; Pause, Resume and Reset are
 * the × menu's rows.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { boxOf, expectNoSideScroll } from './desktop';
import { captureScreen } from './support';
import {
	enterNumbers,
	expectFocusColumn,
	gotoWorkout,
	goToExercise,
	seedWorkout,
	workoutDay
} from './workout-support';

const pill = (page: Page) => page.getByTestId('rest-timer');
const logger = (page: Page) => page.getByTestId('set-logger');

/** Opens the leg press (All exercises) and completes its first set at 120 kg: its 2:00. */
async function resting(page: Page) {
	const { strength } = await workoutDay();
	await seedWorkout(page, strength);
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await goToExercise(page, 'Leg press');
	await enterNumbers(page, { load: '120' });
	await logger(page).getByTestId('complete-set').click();
	await expect(pill(page)).toHaveAttribute('data-phase', 'running');
}

const style = (target: Locator, property: string) =>
	target.evaluate((el, property) => getComputedStyle(el).getPropertyValue(property), property);

test.describe('the resting screen on a desktop', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('takes the main column under the header, as wide as the column, over nothing', async ({
		page
	}, testInfo) => {
		await resting(page);
		const rest = await boxOf(pill(page));
		const header = await boxOf(page.getByTestId('workout-header'));
		const main = await boxOf(page.getByTestId('workout-main'));
		expect(rest.y).toBeGreaterThanOrEqual(header.y + header.height);
		expect(Math.abs(rest.y - main.y), 'at the top of the main column').toBeLessThanOrEqual(1);
		expect(Math.abs(rest.width - main.width), 'as wide as the column').toBeLessThanOrEqual(1);
		await expectFocusColumn(page, pill(page));
		// No side list beside it since v2/10d: All exercises is the × menu's sheet.
		await expect(page.getByTestId('workout-side')).toBeHidden();
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-rest');
	});

	test('every control of the resting screen and the stopwatch has hover and focus-visible states, in tab order', async ({
		page
	}) => {
		await resting(page);
		const time = pill(page).getByTestId('rest-time');
		const next = page.getByTestId('start-next');
		const controls = [time, next, page.getByRole('button', { name: 'Pause workout time' })];
		await page.mouse.move(0, 0);
		// A fill, or a ghost's text: the paint is both together.
		const paint = (target: Locator) =>
			target.evaluate((el) => {
				const s = getComputedStyle(el);
				return `${s.backgroundColor} ${s.color}`;
			});
		for (const [i, target] of controls.entries()) {
			await target.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
			const rest = await paint(target);
			await target.hover();
			await expect.poll(() => paint(target), `control ${i} on hover`).not.toBe(rest);
			await page.mouse.move(0, 0);
			await expect.poll(() => paint(target), `control ${i} at rest`).toBe(rest);
		}

		// By keyboard: Tab reaches the time (its ring is drawn on :focus-visible only, so the keys
		// bring it there, never a script), then the effort's one tab stop, then Start next set.
		await page.locator('main#main').focus();
		for (let i = 0; i < 40; i += 1) {
			if (await time.evaluate((el) => el === document.activeElement)) break;
			await page.keyboard.press('Tab');
		}
		await expect(time).toBeFocused();
		await expect.poll(() => style(time, 'outline-style')).toBe('solid');
		await page.keyboard.press('Tab');
		await expect(pill(page).getByRole('radio', { name: '6' })).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(next).toBeFocused();
		await expect.poll(() => style(next, 'outline-style')).toBe('solid');

		// Start next set by Enter clears the rest and hands the focus to logging.
		await page.keyboard.press('Enter');
		await expect(pill(page)).toHaveCount(0);
		await expect(logger(page).getByTestId('complete-set')).toBeFocused();

		const stopwatch = page.getByRole('button', { name: 'Pause workout time' });
		await stopwatch.focus();
		await page.keyboard.press('Enter');
		const paused = page.getByRole('button', { name: 'Workout time paused: resume or reset' });
		await expect(paused).toBeFocused();
		await page.keyboard.press('Enter');
		const sheet = page.getByTestId('stopwatch-sheet');
		for (const name of ['Close', 'Resume workout time', 'Reset workout time']) {
			await page.keyboard.press('Tab');
			const target = sheet.getByRole('button', { name });
			await expect(target).toBeFocused();
			await expect.poll(() => style(target, 'outline-style')).toBe('solid');
		}
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(paused).toBeFocused();
	});
});
