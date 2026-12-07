/**
 * The × asks to leave, in a desktop window (1440 × 900; v2/11b): Leaving, Finish here? and
 * Discarding are each a 480 px dialog centred across and down the window, with no handle; every
 * row is reached and pressed from the keyboard in reading order, with hover and :focus-visible
 * states; and each step moves the focus to its safe control. The phone's rows, words and axe are
 * workout-leave.e2e.ts.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { StrengthKit } from '../src/lib/domain/workout';
import { boxOf, expectNoSideScroll, layoutWidth } from './desktop';
import { gotoWorkout, seedWorkout, workoutDay } from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

test.use({ serviceWorkers: 'block' });

const menu = (page: Page) => page.getByTestId('workout-menu');
const style = (target: Locator, property: string) =>
	target.evaluate((el, property) => getComputedStyle(el).getPropertyValue(property), property);

/** The dialog's panel: 480 wide, centred across and down the window, clear of its foot. */
async function expectCentredDialog(page: Page, dialog: Locator) {
	const panel = dialog.locator('.sheet').first();
	// Once it has risen, or the step's change of height has settled.
	await expect.poll(() => panel.evaluate((el) => el.getAnimations().length)).toBe(0);
	const box = await boxOf(panel);
	const width = await layoutWidth(page);
	const height = page.viewportSize()!.height;
	expect(Math.abs(box.width - 480), `${box.width}px wide`).toBeLessThanOrEqual(1);
	expect(Math.abs(box.x + box.width / 2 - width / 2), 'centred across').toBeLessThanOrEqual(2);
	expect(Math.abs(box.y + box.height / 2 - height / 2), 'centred down').toBeLessThanOrEqual(2);
	await expect(dialog.locator('.handle'), 'no handle at a desk').toBeHidden();
}

/** Tabs forward until `target` has the focus (at most `max` presses). */
async function tabTo(page: Page, target: Locator, max = 12) {
	for (let i = 0; i < max; i += 1) {
		if (await target.evaluate((el) => el === document.activeElement)) return;
		await page.keyboard.press('Tab');
	}
	await expect(target).toBeFocused();
}

test.describe('leaving the strength workout on a desktop', () => {
	test('each step is a 480 px dialog centred in the window, by keyboard, with hover and focus states', async ({
		page
	}) => {
		await seedWorkout(page, kit);
		await gotoWorkout(page);
		await expect(page.locator('main#main[data-store]')).toBeAttached();

		const cross = page.getByTestId('workout-menu-button');
		await cross.focus();
		await page.keyboard.press('Enter');
		await expect(menu(page)).toBeVisible();
		await expectCentredDialog(page, menu(page));
		await expectNoSideScroll(page);

		// Reading order after the sheet's own Close: the link, then the two rows.
		const later = menu(page).getByTestId('menu-minimise');
		const finish = menu(page).getByTestId('menu-finish');
		const discard = menu(page).getByTestId('menu-discard');
		await tabTo(page, later);
		await expect.poll(() => style(later, 'outline-style')).toBe('solid');
		await page.keyboard.press('Tab');
		await expect(finish).toBeFocused();
		await expect.poll(() => style(finish, 'outline-style')).toBe('solid');
		await page.keyboard.press('Tab');
		await expect(discard).toBeFocused();

		// Hover tints a row, as the other sheets' rows.
		await finish.hover();
		await expect(finish).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');

		// Finish here: Finish here?, its Finish workout focused, in the same dialog.
		await finish.focus();
		await page.keyboard.press('Enter');
		await expect(menu(page).getByTestId('finish-early-go')).toBeFocused();
		await expectCentredDialog(page, menu(page));
		await expect
			.poll(() => style(menu(page).getByTestId('finish-early-go'), 'outline-style'))
			.toBe('solid');
		await page.keyboard.press('Tab');
		await expect(menu(page).getByTestId('finish-early-keep')).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(menu(page)).toBeHidden();
		await expect(cross, 'the focus back on the ×').toBeFocused();

		// Discard it: Discarding, Keep going focused, Discard it above it.
		await page.keyboard.press('Enter');
		await expect(menu(page)).toBeVisible();
		await menu(page).getByTestId('menu-discard').focus();
		await page.keyboard.press('Enter');
		const keep = menu(page).getByTestId('keep-workout');
		await expect(keep).toBeFocused();
		await expectCentredDialog(page, menu(page));
		await expect.poll(() => style(keep, 'outline-style')).toBe('solid');
		await page.keyboard.press('Shift+Tab');
		await expect(menu(page).getByTestId('confirm-discard')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(menu(page)).toBeHidden();
		await expect(cross).toBeFocused();
	});
});
