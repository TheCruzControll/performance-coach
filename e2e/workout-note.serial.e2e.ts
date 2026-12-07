/**
 * A note on an exercise, and on the workout, in one shape (v2/11k, Paper D6), against the real
 * server and the server's own kit (startFromKit):
 * - The exercise sheet's "Add a note" opens "A note on back squat": a field with no drawn label,
 *   focused; "Save note" stores one exercise.note and the row reads "Change the note", which
 *   reopens the step with the note in it; Escape closes without saving; unchanged text sends
 *   nothing and an emptied note clears it.
 * - Offline the note waits in the outbox (one exercise.note, then none) and the row says "Change
 *   the note" at once; once back online it syncs once.
 * - After Finish, History's detail shows the note under Back squat.
 * - The workout's note sheet takes the same shape: "A note on lower body & pull".
 * - axe in both themes, and at a desk each is a 480 px dialog.
 * Serial: programs, workouts and the profile are the one owner's.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { LoggedSet, StrengthKit } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { boxOf, DESKTOP, expectNoSideScroll, layoutWidth } from './desktop';
import { PROGRAM_TZ } from './program-support';
import { captureScreen, query, resetTrainingProfile } from './support';
import { finishFromLeaving, historyAfterDone, injectMutation, readOutbox } from './workout-support';
import { startFromKit } from './workout-start-support';

test.use({ timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

const NOTE = 'Left knee felt stiff on the way down. Fine by set two.';

const main = (page: Page) => page.getByTestId('workout-main');
const setScreen = (page: Page) => main(page).getByTestId('set-logger');
const sheet = (page: Page) => page.getByTestId('exercise-actions-sheet');
const field = (page: Page) => sheet(page).getByTestId('exercise-note');
const row = (page: Page) => sheet(page).getByTestId('action-note');
const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);
const outbox = async (page: Page) => (await readOutbox(page)).map((e) => e.envelope.type);

/** The workout's stored notes, oldest first, as the server holds them. */
const stored = (workoutId: string) =>
	query<{ note: string | null; position: number }>(
		`select n.note, n.exercise_position as position
		   from workout_exercise_notes n
		   join workouts w on w.id = n.workout_id
		  where w.client_id = $1 and n.deleted_at is null
		  order by n.noted_at, n.created_at`,
		[workoutId]
	);

/** The exercise line's sheet, opened on its first row. */
async function openSheet(page: Page) {
	await setScreen(page).getByTestId('exercise-line').click();
	await expect(sheet(page)).toBeVisible();
	await expect(row(page)).toBeVisible();
}

/** The sheet's note step: "Add a note" (or "Change the note"), the field focused. */
async function openNote(page: Page) {
	await row(page).click();
	await expect(field(page)).toBeFocused();
}

/** One logged back squat set, so the × menu offers Finish. */
async function logSquat(page: Page, workoutId: string, kit: StrengthKit) {
	const squat = kit.exercises.find((e) => e.exercise.key === 'back_squat')!;
	const set: LoggedSet = {
		reps: 5,
		seconds: null,
		metres: null,
		weight: 100,
		assistance: null,
		unit: 'kg',
		rpe: 8,
		missedReps: 0,
		isWarmup: false,
		isExtra: false
	};
	await injectMutation(
		page,
		createMutation('set.log', {
			workoutId,
			at: new Date().toISOString(),
			payload: {
				position: squat.position,
				plannedLineage: squat.plannedLineage,
				setIndex: 1,
				exerciseId: squat.exercise.id,
				...set
			}
		})
	);
}

/** axe in the dark and the light theme, the page as it is. */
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

/** The dialog's own panel, not one nested in it. */
const panel = (dialog: Locator) => dialog.locator(':scope > .sheet');

/** A 480 px dialog, centred across the window and down it (Paper 13: every sheet at a desk). */
async function expectCentredDialog(page: Page, dialog: Locator) {
	// Once it has started to rise (BottomSheet adds `visible` a frame after showModal), then once
	// it has risen or the step's change of height has settled.
	await expect(dialog).toHaveClass(/\bvisible\b/);
	await expect.poll(() => panel(dialog).evaluate((el) => el.getAnimations().length)).toBe(0);
	const box = await boxOf(panel(dialog));
	const width = await layoutWidth(page);
	const height = page.viewportSize()!.height;
	expect(box.width, 'a 480 px dialog').toBeGreaterThanOrEqual(479);
	expect(box.width, 'a 480 px dialog').toBeLessThanOrEqual(481);
	expect(Math.abs(box.x + box.width / 2 - width / 2), 'centred across').toBeLessThanOrEqual(2);
	expect(Math.abs(box.y + box.height / 2 - height / 2), 'centred down').toBeLessThanOrEqual(2);
}

test.describe('a note on an exercise', () => {
	test('Add a note opens "A note on back squat"; Save note stores it once, and the row reads Change the note', async ({
		page,
		request
	}, testInfo) => {
		const { workoutId } = await startFromKit(page, request);
		await openSheet(page);
		await expect(row(page)).toHaveText('Add a note');
		await openNote(page);
		await expect(page.getByRole('dialog', { name: 'A note on back squat' })).toBeVisible();
		// The sheet's title says what the field is: its label is read, not drawn.
		await expect(field(page)).toHaveAccessibleName('Note on Back squat');
		await expect(sheet(page).locator('label')).toHaveClass(/visually-hidden/);
		await expect(field(page)).toHaveValue('');
		await captureScreen(page, testInfo, 'workout-exercise-note');
		await audit(page, 'the exercise note');

		await field(page).fill(NOTE);
		// A double tap on Save note, before the sheet has closed, stores one note, not two.
		await sheet(page).getByTestId('save-exercise-note').dblclick();
		await expect(sheet(page)).toBeHidden();
		await synced(page);
		expect(await stored(workoutId)).toEqual([{ note: NOTE, position: 1 }]);

		// Change the note: the step opens with the note, and Escape closes without saving.
		await openSheet(page);
		await expect(row(page)).toHaveText('Change the note');
		await openNote(page);
		await expect(field(page)).toHaveValue(NOTE);
		await field(page).fill('Something else');
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();
		expect(await outbox(page)).toEqual([]);

		// The sheet's × closes a reopened step without saving, as Escape does.
		await openSheet(page);
		await openNote(page);
		await field(page).fill('Typed, then closed');
		await sheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(sheet(page)).toBeHidden();
		expect(await outbox(page)).toEqual([]);

		// Unchanged text sends nothing; an emptied note clears it, and the row reads Add a note.
		await openSheet(page);
		await openNote(page);
		await sheet(page).getByTestId('save-exercise-note').click();
		await expect(sheet(page)).toBeHidden();
		expect(await outbox(page)).toEqual([]);
		await openSheet(page);
		await openNote(page);
		await field(page).fill('   ');
		await sheet(page).getByTestId('save-exercise-note').click();
		await expect(sheet(page)).toBeHidden();
		await synced(page);
		expect(await stored(workoutId)).toEqual([
			{ note: NOTE, position: 1 },
			{ note: null, position: 1 }
		]);
		await openSheet(page);
		await expect(row(page)).toHaveText('Add a note');
	});

	test('offline the note waits in the outbox as one exercise.note, the row reads Change the note at once, and it syncs once', async ({
		page,
		context,
		request
	}) => {
		const { workoutId } = await startFromKit(page, request);
		// The step's code is loaded online; a device offline from the start has it precached.
		await openSheet(page);
		await openNote(page);
		await context.setOffline(true);
		await field(page).fill(NOTE);
		await sheet(page).getByTestId('save-exercise-note').click();
		await expect(sheet(page)).toBeHidden();
		await expect.poll(() => outbox(page)).toEqual(['exercise.note']);

		await openSheet(page);
		await expect(row(page)).toHaveText('Change the note');
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();
		expect(await outbox(page)).toEqual(['exercise.note']);

		await context.setOffline(false);
		await synced(page);
		expect(await stored(workoutId)).toEqual([{ note: NOTE, position: 1 }]);
	});

	test('after Finish, History’s detail shows the note under Back squat, and the workout’s note sheet is titled for the workout', async ({
		page,
		request
	}, testInfo) => {
		const { workoutId, kit } = await startFromKit(page, request);
		await logSquat(page, workoutId, kit as StrengthKit);
		await openSheet(page);
		await openNote(page);
		await field(page).fill(NOTE);
		await sheet(page).getByTestId('save-exercise-note').click();
		await expect(sheet(page)).toBeHidden();
		await synced(page);

		// Done's note sheet takes the same shape, named for the workout.
		await finishFromLeaving(page);
		await page.getByTestId('finish-sheet').getByTestId('summary-notes').click();
		const noteSheet = page.getByTestId('finish-note-sheet');
		await expect(
			noteSheet.getByRole('heading', { name: 'A note on lower body & pull' })
		).toBeVisible();
		await expect(noteSheet.getByTestId('finish-note')).toHaveAccessibleName('Note');
		await expect(noteSheet.locator('label')).toHaveClass(/visually-hidden/);
		await captureScreen(page, testInfo, 'workout-finish-note');
		await audit(page, 'the workout note');
		await noteSheet.getByTestId('finish-note').fill('Squats moved well');
		await noteSheet.getByTestId('save-note').click();
		await expect(noteSheet).toBeHidden();
		await page.getByTestId('finish-sheet').getByTestId('finish-done').click();
		await historyAfterDone(page);

		const squatRow = page
			.getByTestId('workout-exercises')
			.getByRole('listitem')
			.filter({ has: page.getByText('Back squat', { exact: true }) });
		await expect(squatRow.getByTestId('exercise-note-line')).toHaveText(NOTE);
		await expect(page.getByTestId('exercise-note-line')).toHaveCount(1);
		await expect(page.getByTestId('workout-notes')).toContainText('Squats moved well');
	});
});

test.describe('at a desk', () => {
	test.use(DESKTOP);

	test('each note is a 480 px dialog, centred, and the field takes the focus', async ({
		page,
		request
	}, testInfo) => {
		const { workoutId, kit } = await startFromKit(page, request);
		await logSquat(page, workoutId, kit as StrengthKit);
		await openSheet(page);
		await openNote(page);
		await expectCentredDialog(page, sheet(page));
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-exercise-note-desktop');
		await audit(page, 'the exercise note at a desk');
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();

		await finishFromLeaving(page);
		await page.getByTestId('finish-sheet').getByTestId('summary-notes').click();
		const noteSheet = page.getByTestId('finish-note-sheet');
		await expect(noteSheet).toBeVisible();
		await expectCentredDialog(page, noteSheet);
		await audit(page, 'the workout note at a desk');
	});
});
