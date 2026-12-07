/**
 * Set actions in a desktop window (1440 × 900): the set editor is a dialog centred in the window
 * (focus moves in, Escape closes, focus returns to the row), every field works by keyboard, and
 * the set rows show a hover and a focus state. The rows are Sets so far's (M2, v2/10d), the
 * editor over it.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Mutation } from '../src/lib/domain/workout';
import { boxOf, expectNoSideScroll } from './desktop';
import { captureScreen } from './support';
import {
	afterDone,
	gotoWorkout,
	openSets,
	readOutbox,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

/** The first set logged, and Sets so far open on its row. */
async function open(page: Page) {
	const { strength } = await workoutDay();
	await seedWorkout(page, strength);
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await page.getByTestId('complete-set').click();
	await afterDone(page);
	await openSets(page);
	await expect(row(page)).toHaveAttribute('data-state', 'done');
}

const row = (page: Page) => setRows(page).first();
const rowButton = (page: Page) => row(page).getByRole('button', { name: /^\s*Edit set/ });
const editor = (page: Page) => page.getByTestId('set-editor');
/** The editor's own sheet: the answers' sheets (RPE, Missed reps) sit inside its dialog too. */
const sheet = (page: Page) => editor(page).locator(':scope > .sheet');
const edits = async (page: Page) =>
	(await readOutbox(page))
		.map((entry) => entry.envelope)
		.filter((m): m is Extract<Mutation, { type: 'set.edit' }> => m.type === 'set.edit');

const style = (target: Locator, property: string) =>
	target.evaluate((el, property) => getComputedStyle(el).getPropertyValue(property), property);

/** Tabs until `target` has focus, as a keyboard user gets there (inside the open dialog). */
async function tabTo(page: Page, target: Locator) {
	for (let i = 0; i < 40; i += 1) {
		if (await target.evaluate((el) => el === document.activeElement)) return;
		await page.keyboard.press('Tab');
	}
	await expect(target).toBeFocused();
}

test.describe('set actions on a desktop', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('the editor is a dialog centred in the window: focus moves in, Escape closes, focus returns to the row', async ({
		page
	}, testInfo) => {
		await open(page);
		await tabTo(page, rowButton(page));
		await page.keyboard.press('Enter');
		await expect(editor(page).getByRole('heading', { name: 'Set 1' })).toBeVisible();
		await expect
			.poll(() => editor(page).evaluate((dialog) => dialog.contains(document.activeElement)))
			.toBe(true);
		// Centred in the window (the dialog's box, which spans it), once it has risen into place.
		const window = await boxOf(editor(page));
		const offCentre = async () => {
			const box = await boxOf(sheet(page));
			return Math.max(
				Math.abs(box.x + box.width / 2 - (window.x + window.width / 2)),
				Math.abs(box.y + box.height / 2 - (window.y + window.height / 2))
			);
		};
		await expect.poll(offCentre).toBeLessThanOrEqual(1);
		const box = await boxOf(sheet(page));
		expect(box.width).toBeLessThanOrEqual(32 * 16);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-set-edit');

		await page.keyboard.press('Escape');
		await expect(editor(page)).toBeHidden();
		await expect(rowButton(page)).toBeFocused();
		expect(await edits(page)).toEqual([]);
	});

	test('every field works by keyboard, and Enter on Save sends the edit', async ({ page }) => {
		await open(page);
		await tabTo(page, rowButton(page));
		await page.keyboard.press('Enter');
		const load = editor(page).getByTestId('edit-load').getByRole('spinbutton');
		const amount = editor(page).getByTestId('edit-amount').getByRole('spinbutton');
		await expect(load).toBeVisible();

		await tabTo(page, load);
		await page.keyboard.press('ArrowUp');
		await expect(load).toHaveAttribute('aria-valuenow', '102.5');
		await tabTo(page, amount);
		await page.keyboard.press('ArrowDown');
		await expect(amount).toHaveAttribute('aria-valuenow', '4');

		// Missed reps is a row that opens its number (v2/11g): Enter opens it, the arrow adds one,
		// Enter on Use takes it, and the row says 1.
		const missed = editor(page).getByTestId('edit-missed');
		await expect(missed).toContainText('None');
		await tabTo(page, missed);
		await page.keyboard.press('Enter');
		const misses = page.getByRole('dialog', { name: 'How many reps did you miss?' });
		const count = misses.getByRole('spinbutton');
		await tabTo(page, count);
		await page.keyboard.press('ArrowUp');
		await expect(count).toHaveAttribute('aria-valuenow', '1');
		await tabTo(page, misses.getByRole('button', { name: 'Use 1' }));
		await page.keyboard.press('Enter');
		await expect(misses).toBeHidden();
		await expect(missed).toBeFocused();
		await expect(missed).toContainText('1');

		// The set was logged with no RPE (v2/10b), so the sheet's one tab stop is its checked 'No RPE',
		// after 10: the arrows move the pick back to 8 (10, 9.5, 9, 8.5, 8), and Enter takes it.
		const rpe = editor(page).getByTestId('edit-rpe');
		await expect(rpe).toContainText('None');
		await tabTo(page, rpe);
		await page.keyboard.press('Enter');
		const efforts = page.getByRole('dialog', { name: 'RPE' });
		const none = efforts.getByRole('radio', { name: 'No RPE', exact: true });
		await expect(none).toBeChecked();
		await tabTo(page, none);
		for (let i = 0; i < 5; i += 1) await page.keyboard.press('ArrowLeft');
		await expect(efforts.getByRole('radio', { name: '8', exact: true })).toBeChecked();
		await page.keyboard.press('Enter');
		await expect(efforts).toBeHidden();
		await expect(rpe).toBeFocused();
		await expect(rpe).toContainText('8');

		const warmUp = editor(page).getByRole('switch', { name: 'Warm-up' });
		await tabTo(page, warmUp);
		await page.keyboard.press('Space');
		await expect(warmUp).toBeChecked();
		await expect(warmUp).toContainText('On');
		await tabTo(page, editor(page).getByTestId('save-set'));
		await page.keyboard.press('Enter');

		await expect(editor(page)).toBeHidden();
		await expect(rowButton(page)).toBeFocused();
		await expect.poll(async () => (await edits(page)).length).toBe(1);
		expect((await edits(page))[0]!.payload).toMatchObject({
			weight: 102.5,
			reps: 4,
			missedReps: 1,
			rpe: 8,
			isWarmup: true
		});
	});

	test('a set row has a hover state and a focus ring', async ({ page }, testInfo) => {
		await open(page);
		const button = rowButton(page);
		const tint = await style(button, 'background-color');
		await button.hover();
		await expect.poll(() => style(button, 'background-color')).not.toBe(tint);
		expect(await style(button, 'cursor')).toBe('pointer');
		await captureScreen(page, testInfo, 'workout-set-hover');
		await page.mouse.move(0, 0);

		await tabTo(page, button);
		expect(parseFloat(await style(button, 'outline-width'))).toBeGreaterThanOrEqual(2);
		expect(await style(button, 'outline-style')).not.toBe('none');
		await captureScreen(page, testInfo, 'workout-set-focus');
	});
});
