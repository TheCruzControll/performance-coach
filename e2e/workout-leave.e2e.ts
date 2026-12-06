/**
 * The × asks to leave (v2/11b; Paper A6, A7 and S9): the strength workout's top-line × is named
 * "Leave the workout" and opens three plain rows, no filled button: Come back to it later (a link
 * to Today), Finish here and Discard it.
 * - Finish here with planned sets open asks first, Finish here?, in a sentence of what it keeps
 *   and what it leaves as not done; its Finish workout opens Done and Keep going closes. With
 *   every planned set logged it opens Done at once.
 * - Discard it says what discarding does first, its red Discard it and Keep going as rows, the
 *   safe one focused; Keep going closes and the workout goes on.
 * - Each step passes axe in both themes, and an opening always starts on the first step.
 * Done's own screens are workout-finish.serial.e2e.ts; the desk's dialog is
 * workout-leave.desktop.e2e.ts. The workout is the shared kit fixture seeded in IndexedDB; sync is
 * held, so nothing here writes Postgres.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { LoggedSet, StrengthKit } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { boxOf } from './desktop';
import {
	afterDone,
	enterNumbers,
	gotoWorkout,
	injectMutation,
	openMenu,
	readOutbox,
	readWorkout,
	seedWorkout,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

test.use({ serviceWorkers: 'block' });

const TITLE = 'lower body & pull';
const NOTHING_LOGGED =
	'Sixteen sets are still open. Nothing is logged yet, so it finishes with nothing done.';
const ONE_LOGGED =
	'Fifteen sets are still open. I’ll keep the one you logged and leave the rest as not done.';
const CONSEQUENCE =
	'It stays in your history as abandoned, with what you logged. It never shows as done.';

const SET: LoggedSet = {
	reps: null,
	seconds: null,
	metres: null,
	weight: null,
	assistance: null,
	unit: 'kg',
	rpe: null,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
};

/** The abandons this device has queued: none until a discard is confirmed. */
const abandons = async (page: Page) =>
	(await readOutbox(page)).filter((entry) => entry.envelope.type === 'workout.abandon');

const cross = (page: Page) => page.getByTestId('workout-menu-button');
const menu = (page: Page) => page.getByTestId('workout-menu');

/** Seeds the workout and opens /workout with its store open. */
async function open(page: Page, { logged = false }: { logged?: boolean } = {}) {
	const workoutId = await seedWorkout(page, kit);
	if (logged) {
		// Every planned set, as the logger would send it: nothing is left open.
		for (const slot of kit.exercises) {
			for (const [i] of slot.sets.entries()) {
				await injectMutation(
					page,
					createMutation('set.log', {
						workoutId,
						at: new Date().toISOString(),
						payload: {
							position: slot.position,
							plannedLineage: slot.plannedLineage,
							setIndex: i + 1,
							exerciseId: slot.exercise.id,
							...SET,
							reps: 5,
							weight: 100
						}
					})
				);
			}
		}
	}
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(cross(page)).toBeVisible();
	return workoutId;
}

/** Axe in both themes, once the page has stopped moving. */
async function audit(page: Page, what: string) {
	for (const theme of ['dark', 'light']) {
		await page.evaluate((t) => {
			if (t === 'light') document.documentElement.dataset.theme = t;
			else delete document.documentElement.dataset.theme;
		}, theme);
		await page.waitForFunction(() =>
			document
				.getAnimations()
				.every(
					(a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity
				)
		);
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
		expect(found, `${what}, ${theme}`).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

test.describe('leaving the strength workout', () => {
	test('the × is named Leave the workout and asks three things: later, finish here or discard', async ({
		page
	}) => {
		await open(page);
		await expect(cross(page)).toHaveAccessibleName('Leave the workout');
		await openMenu(page);
		await expect(page.getByRole('dialog', { name: `Leave ${TITLE}?` })).toBeVisible();
		// One link and two buttons, in this order, and no filled button.
		const later = menu(page).getByRole('link', { name: 'Come back to it later' });
		await expect(later).toHaveAttribute('href', '/today');
		await expect(menu(page).getByRole('button', { name: 'Finish here' })).toBeVisible();
		await expect(menu(page).getByRole('button', { name: 'Discard it' })).toBeVisible();
		await expect(menu(page).getByTestId('menu-minimise')).toHaveText(
			/^\s*Come back to it later\s*$/
		);
		await expect(menu(page).locator('.btn')).toHaveCount(0);
		await expect(menu(page)).toContainText(
			'Coming back keeps the clock and every set. Today holds the way in.'
		);
		// Each row is a 60 px target.
		for (const id of ['menu-minimise', 'menu-finish', 'menu-discard']) {
			expect((await boxOf(menu(page).getByTestId(id))).height).toBeGreaterThanOrEqual(59);
		}
		await audit(page, 'Leaving');
	});

	test('Come back to it later goes to Today, and the workout stays on the device', async ({
		page
	}) => {
		const workoutId = await open(page);
		await openMenu(page);
		await menu(page).getByTestId('menu-minimise').click();
		await page.waitForURL((url) => url.pathname === '/today');
		await page.waitForLoadState('load');
		expect(await readWorkout(page, workoutId)).toMatchObject({ status: 'in_progress' });
	});

	test('Escape closes it and the focus returns to the ×', async ({ page }) => {
		await open(page);
		await openMenu(page);
		await page.keyboard.press('Escape');
		await expect(menu(page)).toBeHidden();
		await expect(cross(page)).toBeFocused();
	});
});

test.describe('Finish here', () => {
	test('with nothing logged it asks first, and its sentence says nothing is done', async ({
		page
	}) => {
		await open(page);
		await openMenu(page);
		await menu(page).getByTestId('menu-finish').click();
		await expect(page.getByRole('dialog', { name: 'Finish here?' })).toBeVisible();
		await expect(menu(page).getByTestId('finish-early-sentence')).toHaveText(NOTHING_LOGGED);
		// The safe control is Finish workout, and it is the only filled button.
		await expect(menu(page).getByTestId('finish-early-go')).toBeFocused();
		await expect(menu(page).getByTestId('finish-early-go')).toHaveText('Finish workout');
		await expect(menu(page).getByTestId('finish-early-go')).toHaveAccessibleDescription(
			NOTHING_LOGGED
		);
		await expect(menu(page).getByTestId('finish-early-keep')).toHaveText('Keep going');
		await audit(page, 'Finish here?');

		// Finish workout is Done, whose own line says what is still open.
		await menu(page).getByTestId('finish-early-go').click();
		const done = page.getByTestId('finish-sheet');
		await expect(done).toBeVisible();
		await expect(done.getByTestId('finish-sentence')).toContainText('planned sets are still open');
	});

	test('with one set logged it keeps that one and leaves the rest as not done; Keep going closes, and the next opening starts again', async ({
		page
	}) => {
		await open(page);
		await enterNumbers(page, { load: '100' });
		await page.getByTestId('set-logger').getByTestId('complete-set').click();
		await afterDone(page);

		await openMenu(page);
		await menu(page).getByTestId('menu-finish').click();
		await expect(menu(page).getByTestId('finish-early-sentence')).toHaveText(ONE_LOGGED);

		await menu(page).getByTestId('finish-early-keep').click();
		await expect(menu(page)).toBeHidden();
		await expect(page.getByTestId('finish-sheet')).toHaveCount(0);
		await expect(cross(page)).toBeFocused();

		// An opening is the first step, never where the last one left off.
		await openMenu(page);
		await expect(page.getByRole('dialog', { name: `Leave ${TITLE}?` })).toBeVisible();
		await expect(menu(page).getByTestId('finish-early-sentence')).toHaveCount(0);
	});

	test('with every planned set logged it opens Done at once', async ({ page }) => {
		await open(page, { logged: true });
		await openMenu(page);
		await menu(page).getByTestId('menu-finish').click();
		await expect(page.getByTestId('finish-sheet')).toBeVisible();
		await expect(menu(page)).toBeHidden();
		await expect(page.getByTestId('finish-early-go')).toHaveCount(0);
	});
});

test.describe('Discard it', () => {
	test('says what discarding does first, with a red Discard it and a focused Keep going', async ({
		page
	}) => {
		await open(page);
		await openMenu(page);
		await menu(page).getByTestId('menu-discard').click();
		await expect(page.getByRole('dialog', { name: `Discard ${TITLE}?` })).toBeVisible();
		await expect(menu(page).getByTestId('discard-consequence')).toHaveText(CONSEQUENCE);
		await expect(menu(page).getByTestId('keep-workout')).toBeFocused();
		await expect(menu(page).getByTestId('keep-workout')).toHaveText(/^\s*Keep going\s*$/);
		// The focus lands on Keep going, and what discarding does is read with it.
		await expect(menu(page).getByTestId('keep-workout')).toHaveAccessibleDescription(CONSEQUENCE);
		const discard = menu(page).getByTestId('confirm-discard');
		await expect(discard).toHaveText(/^\s*Discard it\s*$/);
		await expect(menu(page).locator('.btn')).toHaveCount(0);

		// Its words are the danger colour; Keep going's are the text colour.
		const [danger, text] = await page.evaluate(() => {
			const probe = (colour: string) => {
				const el = document.createElement('span');
				el.style.color = `var(${colour})`;
				document.body.append(el);
				const read = getComputedStyle(el).color;
				el.remove();
				return read;
			};
			return [probe('--color-danger'), probe('--color-text')];
		});
		await expect(discard).toHaveCSS('color', danger!);
		await expect(menu(page).getByTestId('keep-workout')).toHaveCSS('color', text!);
		await audit(page, 'Discarding');
	});

	test('Keep going closes the sheet and the workout goes on; Discard it discards', async ({
		page
	}) => {
		const workoutId = await open(page);
		await openMenu(page);
		await menu(page).getByTestId('menu-discard').click();
		await menu(page).getByTestId('keep-workout').click();
		await expect(menu(page)).toBeHidden();
		await expect(page.getByTestId('set-logger')).toBeVisible();
		expect(await readWorkout(page, workoutId)).toMatchObject({ status: 'in_progress' });

		// The next opening starts on Leaving again, and Discard it ends the workout.
		await openMenu(page);
		await expect(page.getByRole('dialog', { name: `Leave ${TITLE}?` })).toBeVisible();
		await menu(page).getByTestId('menu-discard').click();
		await menu(page).getByTestId('confirm-discard').click();
		await expect(page.getByTestId('workout-empty')).toBeVisible();
	});

	test('Escape, then Enter on the Discard it that still has the focus, discards nothing', async ({
		page
	}) => {
		const workoutId = await open(page);
		await openMenu(page);
		await menu(page).getByTestId('menu-discard').click();
		const discard = menu(page).getByTestId('confirm-discard');
		await expect(menu(page).getByTestId('keep-workout')).toBeFocused();
		await discard.focus();
		await expect(discard).toBeFocused();
		// The sheet takes its time to go: the two keys land inside it.
		await page.keyboard.press('Escape');
		await page.keyboard.press('Enter');
		await expect(menu(page)).toBeHidden();
		await page.waitForTimeout(600);
		expect(await abandons(page)).toEqual([]);
		expect(await readWorkout(page, workoutId)).toMatchObject({ status: 'in_progress' });
		await expect(page.getByTestId('workout-empty')).toHaveCount(0);

		// And the next opening is Leaving, not the question the closed one was on.
		await openMenu(page);
		await expect(page.getByRole('dialog', { name: `Leave ${TITLE}?` })).toBeVisible();
	});

	test('Keep going, then a second tap where Discard it was, discards nothing', async ({ page }) => {
		const workoutId = await open(page);
		await openMenu(page);
		await menu(page).getByTestId('menu-discard').click();
		await expect(menu(page).getByTestId('keep-workout')).toBeFocused();
		// Keep going, then a finger on whatever the closing sheet puts under where Discard it
		// was, once a frame: every control it still draws, for the 500 ms it takes to go.
		await page.evaluate(async () => {
			const at = (testId: string) => {
				const box = document
					.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!
					.getBoundingClientRect();
				return [box.x + box.width / 2, box.y + box.height / 2] as const;
			};
			const [x, y] = at('confirm-discard');
			document.querySelector<HTMLElement>('[data-testid="keep-workout"]')!.click();
			const until = performance.now() + 500;
			while (performance.now() < until) {
				await new Promise((r) => requestAnimationFrame(r));
				const hit = document.elementFromPoint(x, y) as HTMLElement | null;
				// A finger on the closing sheet; the page behind it is not what this is about.
				if (hit?.closest('dialog')) hit.click();
			}
		});
		await expect(menu(page)).toBeHidden();
		expect(await abandons(page)).toEqual([]);
		expect(await readWorkout(page, workoutId)).toMatchObject({ status: 'in_progress' });
		await expect(page.getByTestId('workout-empty')).toHaveCount(0);
		await openMenu(page);
		await expect(page.getByRole('dialog', { name: `Leave ${TITLE}?` })).toBeVisible();
	});

	test('a second tap of a double tap on Discard it, where the red one draws, discards nothing; a later press does', async ({
		page
	}) => {
		const workoutId = await open(page);
		await openMenu(page);
		// One task: the tap on A6's Discard it, A7 drawing, and the second tap at the centre of
		// A7's Discard it in the first frame it is there.
		const tapped = await page.evaluate(async () => {
			const find = (testId: string) =>
				document.querySelector<HTMLElement>(`[data-testid="${testId}"]`);
			find('menu-discard')!.click();
			let red = find('confirm-discard');
			while (!red) {
				await new Promise((r) => requestAnimationFrame(r));
				red = find('confirm-discard');
			}
			await new Promise((r) => requestAnimationFrame(r));
			const box = red.getBoundingClientRect();
			const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
			(hit as HTMLElement | null)?.click();
			return hit?.closest('[data-testid]')?.getAttribute('data-testid') ?? null;
		});
		expect(tapped, 'a touch on the new Discard it goes to no control').not.toBe('confirm-discard');
		await page.waitForTimeout(500);
		expect(await abandons(page)).toEqual([]);
		expect(await readWorkout(page, workoutId)).toMatchObject({ status: 'in_progress' });
		await expect(menu(page).getByTestId('confirm-discard')).toBeVisible();

		// Once it has settled it takes a press, as ever.
		await expect(menu(page).getByTestId('confirm-discard')).toHaveCSS('pointer-events', 'auto');
		await menu(page).getByTestId('confirm-discard').click();
		await expect(page.getByTestId('workout-empty')).toBeVisible();
	});
});
