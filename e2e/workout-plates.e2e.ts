/**
 * The plate calculator from the exercise sheet on /workout (PRD §8, v2/11f): the exercise line's
 * sheet has a "Plates for 102.5 kg" row for a barbell or plate-loaded exercise, which opens M1's
 * calculator, 'Plates per side', at the set at hand's weight and unit, and the
 * device's bar and plates, edited in Bar and plates (a sheet over it), are what the solver loads:
 * kept per device and per unit, and shared with Train's calculator. Bar, Units and each plate are
 * rows that open pick-one sheets (PickRow). From the shared kit fixture seeded in IndexedDB; sync is held ('hold'),
 * so nothing here writes Postgres. The desktop dialog and the keyboard are
 * workout-plates.desktop.e2e.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { PLATES_KEY } from '../src/lib/client/plates';
import type { StrengthKit } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { openMore } from './program-support';
import { captureScreen } from './support';
import {
	enterNumbers,
	exerciseName,
	gotoWorkout,
	injectMutation,
	seedWorkout,
	setPosition,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

/**
 * The back squat with its first set done at 102.5 kg × 5, and /workout open on its second set.
 * Returns the workout's id.
 */
async function open(page: Page): Promise<string> {
	const workoutId = await seedWorkout(page, kit);
	const squat = kit.exercises[0]!;
	await injectMutation(
		page,
		createMutation('set.log', {
			workoutId,
			at: new Date().toISOString(),
			payload: {
				position: 1,
				plannedLineage: squat.plannedLineage,
				setIndex: 1,
				exerciseId: squat.exercise.id,
				reps: 5,
				seconds: null,
				metres: null,
				weight: 102.5,
				assistance: null,
				unit: 'kg',
				rpe: 8,
				missedReps: 0,
				isWarmup: false,
				isExtra: false
			}
		})
	);
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(exerciseName(page)).toHaveText('Back squat');
	return workoutId;
}

/** The exercise sheet (v2/11f), opened from the set's label line, and its Plates row. */
const actions = (page: Page) => page.getByTestId('exercise-actions-sheet');
const platesRow = (page: Page) => actions(page).getByTestId('action-plates');
async function openActions(page: Page) {
	await page.getByTestId('workout-main').getByTestId('exercise-line').click();
	await expect(actions(page)).toBeVisible();
}
/**
 * The calculator from the exercise sheet's Plates row, at the weight `load` gives the set at hand
 * (Changing a number, kept for that set alone) when given, else the set's own.
 */
async function openPlates(page: Page, load?: string) {
	if (load) await enterNumbers(page, { load });
	await openActions(page);
	await platesRow(page).click();
	await expect(dialog(page)).toBeVisible();
}
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Plates per side' });
const result = (page: Page) => dialog(page).getByTestId('plates-result');
const caption = (page: Page) => dialog(page).getByTestId('plates-caption');
const target = (page: Page) => dialog(page).getByRole('spinbutton', { name: 'Target weight' });
/** The Bar row: its value is the bar ('20 kg'). */
const barRow = (page: Page) => dialog(page).getByTestId('plates-bar-row');
const inventory = (page: Page) => page.getByTestId('plates-inventory');
/** A plate's row in Bar and plates, by its weight ('25'): its value is None, its pairs or Any. */
const plateRow = (page: Page, weight: string) => inventory(page).getByTestId(`plate-${weight}`);

/** A pick-one row's sheet (PickRow), titled by the row: a pick closes it. */
async function pickIn(page: Page, row: Locator, title: string, choice: string) {
	await row.click();
	const sheet = page.getByRole('dialog', { name: title, exact: true });
	await sheet.getByRole('radio', { name: choice, exact: true }).click();
	await expect(sheet).toBeHidden();
}

const pickBar = (page: Page, name: string) => pickIn(page, barRow(page), 'Bar', name);
const pickUnits = (page: Page, name: string) =>
	pickIn(page, dialog(page).getByTestId('plates-units-row'), 'Units', name);
/** A plate's pairs in Bar and plates: 'None', '1 pair', '2 pairs', '3 pairs' or 'Any'. */
const pickPlate = (page: Page, weight: string, unit: string, choice: string) =>
	pickIn(page, plateRow(page, weight), `${weight} ${unit}`, choice);

/** Bar and plates, its own sheet over the calculator's. */
async function openInventory(page: Page) {
	await dialog(page).getByTestId('plates-inventory-toggle').click();
	await expect(inventory(page)).toBeVisible();
}

/** Escape closes Bar and plates, back to the calculator. */
async function closeInventory(page: Page) {
	await page.keyboard.press('Escape');
	await expect(inventory(page)).toBeHidden();
	await expect(dialog(page)).toBeVisible();
}

const stored = (page: Page) =>
	page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null'), PLATES_KEY);

async function audit(page: Page): Promise<string[]> {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
}

test.describe('the plate calculator from the exercise sheet (IndexedDB only)', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('a 102.5 kg set opens at 102.5 kg on the 20 kg bar; the edited inventory is what loads, after a reload and in Train', async ({
		page
	}, testInfo) => {
		await open(page);
		await enterNumbers(page, { load: '102.5' });
		await openActions(page);
		// Its size as laid out (a 60 px row). The box drawn on screen goes through the sheet's
		// translate(-50%, …), still sliding up, and its height comes back from that float mapping a
		// hair under: a measure of the transform, not of the target.
		const size = await platesRow(page).evaluate((el) => parseFloat(getComputedStyle(el).height));
		expect(size, 'a 44 px target').toBeGreaterThanOrEqual(44);
		await expect(platesRow(page)).toHaveText('Plates for 102.5 kg');

		await platesRow(page).click();
		await expect(dialog(page)).toBeVisible();
		await expect(dialog(page)).toContainText('Back squat');
		await expect(target(page)).toHaveAttribute('aria-valuenow', '102.5');
		await expect(barRow(page)).toContainText('20 kg');
		await expect(result(page)).toHaveText('25 · 15 · 1.25');
		await expect(caption(page)).toHaveText('kg on each side, heaviest first');
		await captureScreen(page, testInfo, 'workout-plates');

		// No 25s, and the 15 kg bar: recalculated from what is left.
		await openInventory(page);
		await pickPlate(page, '25', 'kg', 'None');
		await expect(plateRow(page, '25')).toContainText('None');
		await captureScreen(page, testInfo, 'workout-plates-inventory');
		await closeInventory(page);
		await expect(dialog(page).getByTestId('plates-inventory-toggle')).toContainText(
			'No 25 kg plates'
		);
		await pickBar(page, '15 kg bar');
		await expect(barRow(page)).toContainText('15 kg');
		await expect(result(page)).toHaveText('20 · 20 · 2.5 · 1.25');

		// One pair of 20s forces another loading, still exact.
		await openInventory(page);
		await pickPlate(page, '20', 'kg', '1 pair');
		await expect(plateRow(page, '20')).toContainText('1 pair');
		await closeInventory(page);
		await expect(result(page)).toHaveText('20 · 15 · 5 · 2.5 · 1.25');
		await expect(dialog(page).getByTestId('plates-warning')).toHaveCount(0);

		await dialog(page).getByRole('button', { name: 'Close' }).click();
		await expect(dialog(page)).toBeHidden();
		await expect(platesRow(page)).toBeFocused();
		expect((await stored(page)).kg).toMatchObject({
			bar: 15,
			plates: [{ weight: 20, pairs: 1 }, { weight: 15 }, { weight: 10 }, { weight: 5 }].concat(
				[2.5, 1.25, 0.5, 0.25].map((weight) => ({ weight }))
			)
		});

		// After a reload, a 97.5 kg set loads on the same bar and plates.
		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await openPlates(page, '97.5');
		await expect(dialog(page)).toContainText('Back squat');
		await expect(target(page)).toHaveAttribute('aria-valuenow', '97.5');
		await expect(barRow(page)).toContainText('15 kg');
		await expect(result(page)).toHaveText('20 · 15 · 5 · 1.25');
		await page.keyboard.press('Escape');
		await expect(dialog(page)).toBeHidden();
		await expect(platesRow(page)).toBeFocused();

		// Train's calculator uses the same inventory: 100 kg on the 15 kg bar, with one pair of 20s.
		// Hydrated once the resume bar has looked: never networkidle, which the held sync of this
		// workout's pending changes (the bar's engine) keeps from happening.
		await page.goto('/train');
		await expect(page.locator('[data-testid="resume-slot"][data-looked="/train"]')).toBeAttached();
		await openMore(page);
		await page.getByTestId('open-plates').click();
		await expect(barRow(page)).toContainText('15 kg');
		await expect(result(page)).toHaveText('20 · 15 · 5 · 2.5');
	});

	test('a back-off set’s prefilled weight is where Plates opens, with nothing typed', async ({
		page
	}) => {
		await open(page);
		const weight = (
			await page.getByTestId('workout-main').getByTestId('set-xl-value').innerText()
		).trim();
		expect(weight).toMatch(/^\d+(\.\d+)?$/);
		await openActions(page);
		await expect(platesRow(page)).toHaveText(`Plates for ${weight} kg`);
		await platesRow(page).click();
		await expect(target(page)).toHaveAttribute('aria-valuenow', weight);
	});

	test('pounds keep their own inventory, on the 45 lb bar', async ({ page }) => {
		await open(page);
		await openPlates(page, '97.5');
		await pickUnits(page, 'Pounds');
		await expect(dialog(page).getByTestId('plates-units-row')).toContainText('Pounds');
		await expect(target(page)).toHaveAttribute('aria-valuenow', '215');
		await expect(barRow(page)).toContainText('45 lb');
		await expect(result(page)).toHaveText('45 · 35 · 5');
		await expect(caption(page)).toHaveText('lb on each side, heaviest first');

		await openInventory(page);
		await pickPlate(page, '45', 'lb', 'None');
		await closeInventory(page);
		await expect(result(page)).toHaveText('35 · 25 · 25');

		// Kilograms are as they were: the 20 kg bar and every plate.
		await pickUnits(page, 'Kilograms');
		await expect(barRow(page)).toContainText('20 kg');
		await expect(dialog(page).getByTestId('plates-inventory-toggle')).toContainText(
			'What this gym has'
		);
		await openInventory(page);
		await expect(plateRow(page, '25')).toContainText('Any');
		await closeInventory(page);
		await expect(result(page)).toHaveText('25 · 10 · 2.5 · 1.25');
		const saved = await stored(page);
		expect(saved.kg).toBeUndefined();
		expect(saved.lb.bar).toBe(45);
		expect(saved.lb.plates.map((p: { weight: number }) => p.weight)).not.toContain(45);

		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await openPlates(page, '97.5');
		await pickUnits(page, 'Pounds');
		await expect(result(page)).toHaveText('35 · 25 · 25');
	});

	test('the plank and the pull-up have no Plates row; the leg press has one', async ({ page }) => {
		const workoutId = await open(page);
		for (const [position, name, row] of [
			[2, 'Leg press', 1],
			[4, 'Pull-up', 0],
			[5, 'Plank', 0]
		] as const) {
			await setPosition(page, workoutId, position);
			await page.reload();
			await expect(exerciseName(page)).toHaveText(new RegExp(`${name}$`));
			await openActions(page);
			await expect(platesRow(page)).toHaveCount(row);
			// The rest of the sheet is there whatever the exercise.
			await expect(actions(page).getByTestId('action-machine_unavailable')).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(actions(page)).toBeHidden();
		}
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`the calculator, Bar and plates and a pick sheet have no WCAG A/AA violations (${theme} theme)`, async ({
			page
		}) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await open(page);
			await openActions(page);
			await page.waitForTimeout(500); // let the sheet's entrance settle before measuring contrast
			expect(await audit(page), 'the exercise sheet').toEqual([]);
			await platesRow(page).click();
			await expect(result(page)).toBeVisible();
			await page.waitForTimeout(500); // let the sheet's entrance settle before measuring contrast
			if (theme === 'light')
				await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
			expect(await audit(page), 'the calculator').toEqual([]);
			await openInventory(page);
			await page.waitForTimeout(500);
			expect(await audit(page), 'Bar and plates').toEqual([]);
			await plateRow(page, '25').click();
			await expect(page.getByRole('dialog', { name: '25 kg', exact: true })).toBeVisible();
			await page.waitForTimeout(500);
			expect(await audit(page), 'a plate’s pick sheet').toEqual([]);
		});
	}
});
