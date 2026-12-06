/**
 * The workout settings and Train's rest timer in a desktop window (1440 × 900): both sheets open
 * as dialogs centred in the window, every setting works from the keyboard (a rest by its row and
 * its sheet, a switch by Space), with hover and :focus-visible states, and the rest timer's row
 * sits in Train's tools column.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { boxOf, expectNoSideScroll, layoutWidth } from './desktop';
import { expectRightPanel, moreSheet, openMore, sheetPanel } from './program-support';
import { captureScreen } from './support';
import { gotoWorkout, seedWorkout, workoutDay } from './workout-support';

const settings = (page: Page) => page.getByTestId('workout-settings');
/** A dialog's own panel, the first: each rest row's sheet (StepperRow) nests inside its body. */
const panel = (dialog: Locator) => dialog.locator('.sheet').first();

const style = (target: Locator, property: string) =>
	target.evaluate((el, property) => getComputedStyle(el).getPropertyValue(property), property);

/** The dialog's panel is centred in the window, clear of its bottom edge, and phone-width-ish. */
async function expectCentredDialog(page: Page, dialog: Locator) {
	const box = await boxOf(panel(dialog));
	const width = await layoutWidth(page);
	const height = page.viewportSize()!.height;
	expect(Math.abs(box.x + box.width / 2 - width / 2), 'centred across').toBeLessThanOrEqual(2);
	expect(box.width, 'a dialog, not a stretched sheet').toBeLessThan(width / 2);
	expect(box.y + box.height, 'clear of the bottom edge').toBeLessThan(height - 8);
}

/** Tabs forward until `target` has the focus (at most `max` presses). */
async function tabTo(page: Page, target: Locator, max = 30) {
	for (let i = 0; i < max; i += 1) {
		if (await target.evaluate((el) => el === document.activeElement)) return;
		await page.keyboard.press('Tab');
	}
	await expect(target).toBeFocused();
}

test.describe('the workout settings on a desktop', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('a centred dialog over the clock’s sheet, every setting by keyboard, with hover and focus-visible states', async ({
		page
	}, testInfo) => {
		const { strength } = await workoutDay();
		await seedWorkout(page, strength);
		await gotoWorkout(page);
		await expect(page.locator('main#main[data-store]')).toBeAttached();

		// By keyboard: the clock's sheet, then Rest and sounds.
		const clock = page.getByTestId('workout-clock');
		await expect(clock).toBeVisible();
		await clock.focus();
		await page.keyboard.press('Enter');
		const menuSettings = page.getByTestId('clock-sheet').getByTestId('menu-settings');
		await tabTo(page, menuSettings);
		await expect.poll(() => style(menuSettings, 'outline-style')).toBe('solid');
		await page.keyboard.press('Enter');
		await expect(settings(page)).toBeVisible();
		await expectCentredDialog(page, settings(page));
		await expectNoSideScroll(page);

		// A rest: its row opens "Rest for main lifts"; arrows change it by 15 s, and Use keeps it.
		const main = settings(page).getByTestId('rest-main');
		await tabTo(page, main);
		await expect.poll(() => style(main, 'outline-style')).toBe('solid');
		await page.keyboard.press('Enter');
		const length = page.getByRole('dialog', { name: 'Rest for main lifts' });
		await expect(length).toBeVisible();
		await expectCentredDialog(page, length);
		const spinbutton = length.getByRole('spinbutton');
		await spinbutton.focus();
		await page.keyboard.press('ArrowUp');
		await expect(spinbutton).toHaveAttribute('aria-valuenow', '195');
		await length.getByRole('button', { name: 'Use 3:15' }).focus();
		await page.keyboard.press('Enter');
		await expect(length).toBeHidden();
		await expect(main).toBeFocused();
		await expect(main).toContainText('3:15');
		await expect
			.poll(() => page.evaluate(() => localStorage.getItem('pc:workout:v1')))
			.toContain('"main":195');

		// A switch: Space flips it.
		const autoStart = settings(page).getByTestId('setting-autoStartRest');
		await tabTo(page, autoStart);
		await expect.poll(() => style(autoStart, 'outline-style')).toBe('solid');
		await expect(autoStart).toBeChecked();
		await page.keyboard.press('Space');
		await expect(autoStart).not.toBeChecked();
		await expect
			.poll(() => page.evaluate(() => localStorage.getItem('pc:workout:v1')))
			.toContain('"autoStartRest":false');

		// Hover: the rows' tint and the Close button change.
		await page.mouse.move(0, 0);
		for (const target of [main, autoStart, settings(page).getByRole('button', { name: 'Close' })]) {
			await target.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
			const rest = await style(target, 'background-color');
			await target.hover();
			await expect.poll(() => style(target, 'background-color')).not.toBe(rest);
			await page.mouse.move(0, 0);
		}
		await captureScreen(page, testInfo, 'workout-settings');

		// Escape closes it, back to Rest and sounds in the clock's sheet.
		await page.keyboard.press('Escape');
		await expect(settings(page)).toBeHidden();
		await expect(menuSettings).toBeFocused();
	});
});

test.describe("Train's rest timer on a desktop", () => {
	test('its row sits in More, under the plates; the timer is a centred dialog, by keyboard', async ({
		page
	}) => {
		await page.goto('/train');
		await page.waitForLoadState('networkidle');
		await openMore(page);
		const row = page.getByTestId('open-rest-timer');
		// More is the right-hand panel; its rows sit inside it.
		await expectRightPanel(moreSheet(page));
		const tools = sheetPanel(moreSheet(page));
		const plates = await boxOf(page.getByTestId('open-plates'));
		const box = await boxOf(row);
		expect(Math.abs(box.x - plates.x), 'under the plate calculator').toBeLessThanOrEqual(1);
		expect(box.y).toBeGreaterThan(plates.y);
		const column = await boxOf(tools);
		expect(box.x).toBeGreaterThanOrEqual(column.x - 1);
		expect(box.x + box.width).toBeLessThanOrEqual(column.x + column.width + 1);

		// Hover (its tint) and focus-visible on the row.
		await page.mouse.move(0, 0);
		const rest = await style(row, 'background-color');
		await row.hover();
		await expect.poll(() => style(row, 'background-color')).not.toBe(rest);
		await page.mouse.move(0, 0);
		await page.getByTestId('open-plates').focus();
		await page.keyboard.press('Tab');
		await expect(row).toBeFocused();
		await expect.poll(() => style(row, 'outline-style')).toBe('solid');

		await page.keyboard.press('Enter');
		const sheet = page.getByTestId('rest-timer-sheet');
		await expect(sheet).toBeVisible();
		await expectCentredDialog(page, sheet);
		const start = sheet.getByTestId('start-main-rest');
		await tabTo(page, start);
		await page.keyboard.press('Enter');
		await expect(sheet.getByTestId('rest-timer')).toHaveAttribute('data-phase', 'running');
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(row).toBeFocused();
		await expect(moreSheet(page), 'More stays open beneath the timer').toBeVisible();
		// The running rest shows on Train, in its column, left of the panel.
		const timer = page.getByTestId('train-rest');
		await expect(timer).toBeVisible();
		const inline = await boxOf(timer);
		const main = await boxOf(page.locator('main#main'));
		expect(inline.x + inline.width).toBeLessThanOrEqual(main.x + main.width + 1);
		expect(inline.x + inline.width).toBeLessThanOrEqual(column.x + 1);
		await expectNoSideScroll(page);
	});
});
