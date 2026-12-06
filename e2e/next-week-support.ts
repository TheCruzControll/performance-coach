/**
 * Deciding next week's changes through the review's own screens (spec v2/17, section 7): a row of
 * the changes opens its sheet, picking a choice in it closes the sheet and the row says it, and
 * nothing is saved until 'Change next week'. Shared by the specs that take some of a review's
 * changes and leave the rest.
 */
import { expect, type Locator, type Page } from '@playwright/test';

/** The rows of the changes still to decide (a passed change is a row too, without a button). */
export const changeRows = (page: Page) => page.getByTestId('review-next-item');

/** The sheet a change's row opens. */
export const changeSheet = (page: Page) => page.getByTestId('change-sheet');

/**
 * Open the change's row, pick `option` (the name, or a pattern for it, of one of its radios) and see the sheet close,
 * which is what picking does. The row then says the choice made.
 */
export async function pickInSheet(
	page: Page,
	row: Locator,
	option: string | RegExp
): Promise<void> {
	await row.getByRole('button').click();
	await expect(changeSheet(page)).toBeVisible();
	await changeSheet(page).getByRole('radio', { name: option, exact: true }).click();
	await expect(changeSheet(page)).toBeHidden();
}

/**
 * The rows of the changes whose sheet offers `half`, in order: each is opened, its sheet is checked
 * to be titled by the row's label, and closed again with Escape.
 */
export async function rowsOffering(page: Page, half: string): Promise<Locator[]> {
	const found: Locator[] = [];
	const total = await changeRows(page).count();
	for (let i = 0; i < total; i++) {
		const row = changeRows(page).nth(i);
		const button = row.getByRole('button');
		if ((await button.count()) === 0) continue;
		await button.click();
		await expect(changeSheet(page)).toBeVisible();
		const label = (await row.locator('.title').textContent())!.trim();
		await expect(changeSheet(page).getByRole('heading', { level: 2 })).toHaveText(label);
		if ((await changeSheet(page).getByRole('radio', { name: half, exact: true }).count()) > 0)
			found.push(row);
		await page.keyboard.press('Escape');
		await expect(changeSheet(page)).toBeHidden();
	}
	return found;
}
