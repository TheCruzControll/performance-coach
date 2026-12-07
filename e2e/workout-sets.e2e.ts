/**
 * Set actions on /workout (PRD §7–§8): edit a logged set, delete it after a confirmation, skip
 * the set at hand, record missed reps, and add an extra set. Each is a mutation the outbox keeps
 * in order. Since v2/10d the rows are Sets so far's (M2, from the dashes), where a row opens its
 * editor and Add a set asks for an extra set; Skip this set and I got fewer reps are What
 * happened?'s (M1, from the set's link). From the shared kit fixture seeded in IndexedDB; sync is held ('hold'), so nothing
 * here writes Postgres: the outbox is the assertion. The desktop dialog and the keyboard are
 * workout-sets.desktop.e2e.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Mutation, MutationType, StrengthKit } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { captureScreen } from './support';
import {
	afterDone,
	closeSheet,
	enterNumbers,
	gotoWorkout,
	goToExercise,
	injectMutation,
	openSets,
	readOutbox,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

/** The build under test's client output. */
const CLIENT = '../.svelte-kit/output/client';
/** The editor's chunk, from Vite's manifest. */
const editorChunk = () => {
	const manifest = JSON.parse(
		readFileSync(path.resolve(import.meta.dirname, CLIENT, '.vite/manifest.json'), 'utf8')
	) as Record<string, { file: string }>;
	return manifest['src/routes/workout/SetEditor.svelte']!.file;
};

const BACK_SQUAT = 1;
const LEG_PRESS = 2;
const PLANK = 5;

/** Seeds the workout at `position` (with `before` run on it first), opens /workout. */
async function open(
	page: Page,
	position = BACK_SQUAT,
	before?: (workoutId: string) => Promise<void>
): Promise<string> {
	const workoutId = await seedWorkout(page, kit, { position });
	await before?.(workoutId);
	await gotoWorkout(page);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(logger(page)).toBeVisible();
	return workoutId;
}

const logger = (page: Page) => page.getByTestId('set-logger');
const line = (page: Page) => logger(page).getByTestId('exercise-line');
/** The exercise's rows, in Sets so far: open it first (openSets). */
const rows = setRows;
const editButton = (page: Page, index: number) =>
	rows(page)
		.nth(index)
		.getByRole('button', { name: /^\s*Edit set/ });
const editor = (page: Page) => page.getByTestId('set-editor');
const stepper = (page: Page, id: string) => page.getByTestId(id).getByRole('spinbutton');
/** A row of the editor that answers in a sheet of its own (RPE, Missed reps): that sheet. */
const answerSheet = (page: Page, question: 'RPE' | 'How many reps did you miss?') =>
	page.getByRole('dialog', { name: question });
/** What happened? (M1), from the set's link. */
async function happened(page: Page) {
	await logger(page).getByTestId('set-more').click();
	const sheet = page.getByTestId('what-happened');
	await expect(sheet).toBeVisible();
	return sheet;
}

/** Types a value into a stepper, as the owner does by tapping it. */
async function enter(page: Page, id: string, value: string) {
	const field = stepper(page, id);
	await field.click();
	await field.fill(value);
	await field.press('Enter');
}

const complete = async (page: Page) => {
	await logger(page).getByTestId('complete-set').click();
	await afterDone(page);
};

async function outboxOf<T extends MutationType>(page: Page, type: T) {
	return (await readOutbox(page))
		.map((entry) => entry.envelope)
		.filter((m): m is Extract<Mutation, { type: T }> => m.type === type);
}

async function audit(page: Page): Promise<string[]> {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

test.describe('set actions (IndexedDB only)', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('edit reps 5 → 4: the row shows 4, and one absolute set.edit is queued after its set.log', async ({
		page
	}, testInfo) => {
		const workoutId = await open(page);
		// Done logs no RPE (v2/10b): the effort is asked on the resting screen, and none is picked.
		await complete(page);
		await openSets(page);
		await expect(rows(page).first()).toContainText('100 kg × 5 reps');
		await expect(rows(page).first()).not.toContainText('RPE');
		await expect.poll(async () => (await outboxOf(page, 'set.log')).length).toBe(1);

		await editButton(page, 0).click();
		await expect(editor(page).getByRole('heading', { name: 'Set 1' })).toBeVisible();
		await expect(stepper(page, 'edit-load')).toHaveAttribute('aria-valuenow', '100');
		await expect(stepper(page, 'edit-amount')).toHaveAttribute('aria-valuenow', '5');
		// The answers are rows, each with its value at its end (C3): the set was logged with no
		// effort and no misses, and is not a warm-up.
		await expect(editor(page).getByTestId('edit-missed')).toContainText('None');
		await expect(editor(page).getByTestId('edit-rpe')).toContainText('None');
		await expect(editor(page).getByTestId('edit-warmup')).toContainText('Off');
		await expect(editor(page).getByTestId('save-set')).toHaveText(/^\s*Save\s*$/);
		await expect(editor(page).getByTestId('delete-set')).toHaveText(/^\s*Delete this set\s*$/);
		// RPE opens its own sheet over the editor, on the set's answer.
		await editor(page).getByTestId('edit-rpe').click();
		await expect(
			answerSheet(page, 'RPE').getByRole('radio', { name: 'No RPE', exact: true })
		).toBeChecked();
		await page.keyboard.press('Escape');
		await expect(answerSheet(page, 'RPE')).toBeHidden();
		// Focus is back on the row that asked, also where a tap gives a button no focus (WebKit).
		await expect(editor(page).getByTestId('edit-rpe')).toBeFocused();
		await editor(page).getByTestId('edit-missed').click();
		await expect(
			answerSheet(page, 'How many reps did you miss?').getByRole('spinbutton')
		).toHaveAttribute('aria-valuenow', '0');
		await page.keyboard.press('Escape');
		await expect(answerSheet(page, 'How many reps did you miss?')).toBeHidden();
		await expect(editor(page).getByTestId('edit-missed')).toBeFocused();
		// Editing a logged set has the steppers of Changing a number: 60 px circles (v2/11g).
		for (const name of [/^Decrease /, /^Increase /]) {
			const box = await editor(page)
				.getByTestId('edit-load')
				.getByRole('button', { name })
				.boundingBox();
			expect(Math.abs(box!.width - 60), 'a control is 60 px wide').toBeLessThanOrEqual(1);
			expect(Math.abs(box!.height - 60), 'a control is 60 px tall').toBeLessThanOrEqual(1);
		}
		await captureScreen(page, testInfo, 'workout-set-edit');
		await enter(page, 'edit-amount', '4');
		await editor(page).getByTestId('save-set').click();
		await expect(editor(page)).toBeHidden();
		await openSets(page);
		await expect(rows(page).first()).toContainText('100 kg × 4 reps');
		await expect(rows(page).first()).not.toContainText('RPE');

		// The edit, made before its set.log left the outbox (sync is held), stays queued after it.
		await expect.poll(async () => (await outboxOf(page, 'set.edit')).length).toBe(1);
		const outbox = await readOutbox(page);
		expect(outbox.map((entry) => entry.envelope.type)).toEqual([
			'workout.start',
			'set.log',
			'set.edit'
		]);
		const [log] = await outboxOf(page, 'set.log');
		const [edit] = await outboxOf(page, 'set.edit');
		expect(edit).toMatchObject({ v: 1, workoutId, entityId: log!.entityId });
		expect(edit!.id).toMatch(UUID);
		expect(edit!.id).not.toBe(log!.id);
		expect(edit!.payload).toEqual({
			reps: 4,
			seconds: null,
			metres: null,
			weight: 100,
			assistance: null,
			unit: 'kg',
			rpe: null,
			missedReps: 0,
			isWarmup: false,
			isExtra: false
		});

		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await openSets(page);
		await expect(rows(page).first()).toContainText('100 kg × 4 reps');
	});

	test('skip: a set.skip, the row reads Skipped; deleting the skip makes it the set at hand again', async ({
		page
	}, testInfo) => {
		const workoutId = await open(page, LEG_PRESS);
		const sheet = await happened(page);
		await expect(sheet.getByTestId('logger-secondary')).toHaveText('Skip this set');
		await sheet.getByTestId('logger-secondary').click();
		await expect(sheet).toBeHidden();
		await expect(line(page)).toHaveText(/^\s*Leg press · set 2 of 3/);
		await openSets(page);
		await expect(rows(page).first()).toHaveAttribute('data-state', 'skipped');
		await expect(rows(page).first()).toContainText('Skipped');
		await expect(rows(page).nth(1)).toHaveAttribute('data-state', 'current');

		await expect.poll(async () => (await outboxOf(page, 'set.skip')).length).toBe(1);
		const [skip] = await outboxOf(page, 'set.skip');
		const press = kit.exercises[LEG_PRESS - 1]!;
		expect(skip).toMatchObject({ workoutId, entityId: skip!.id });
		expect(skip!.payload).toEqual({
			position: LEG_PRESS,
			plannedLineage: press.plannedLineage,
			setIndex: 1,
			exerciseId: press.exercise.id,
			unit: 'kg'
		});
		// The row in Sets so far, as the owner opens it.
		await captureScreen(page, testInfo, 'workout-set-skipped');

		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await openSets(page);
		await expect(rows(page).first()).toHaveAttribute('data-state', 'skipped');

		// A skipped set has nothing to edit: it opens on the undo step, whose safe row has the focus.
		await editButton(page, 0).click();
		await expect(editor(page).getByRole('heading', { name: 'Undo skipping set 1?' })).toBeVisible();
		await expect(editor(page).getByTestId('save-set')).toHaveCount(0);
		await expect(editor(page).getByTestId('delete-set')).toHaveCount(0);
		await expect(editor(page).getByText('It becomes a set to do again.')).toBeVisible();
		await expect(editor(page).getByTestId('keep-set')).toHaveText(/^\s*Keep it skipped\s*$/);
		await expect(editor(page).getByTestId('keep-set')).toBeFocused();
		// Undoing is not a loss: the row is plain, not red.
		await expect(editor(page).getByTestId('confirm-delete')).toHaveText(/^\s*Undo the skip\s*$/);
		const colour = (id: string) =>
			editor(page)
				.getByTestId(id)
				.evaluate((el) => getComputedStyle(el).color);
		expect(await colour('confirm-delete')).toBe(await colour('keep-set'));
		// Keep it skipped closes, and nothing was sent.
		await editor(page).getByTestId('keep-set').click();
		await expect(editor(page)).toBeHidden();
		expect(await outboxOf(page, 'set.delete')).toEqual([]);
		await expect(rows(page).first()).toHaveAttribute('data-state', 'skipped');
		await editButton(page, 0).click();
		await editor(page).getByTestId('confirm-delete').dblclick();
		await expect(editor(page)).toBeHidden();
		await openSets(page);
		await expect(rows(page).first()).toHaveAttribute('data-state', 'current');
		await closeSheet(page, 'sets-sheet');
		await expect(line(page)).toHaveText(/^\s*Exercise 2 of 5 · set 1 of 3/);
		// A double tap on Undo the skip acts once, though the step stays up while the sheet closes.
		const removes = await outboxOf(page, 'set.delete');
		expect(removes).toHaveLength(1);
		expect(removes[0]).toMatchObject({ entityId: skip!.id, payload: {} });
	});

	test('3 of 5 reps: I got fewer reps asks how many, from one under the target, and the set.log records 2 missed', async ({
		page
	}) => {
		await open(page);
		// What happened? → I got fewer reps (N2): the reps alone, one under the plan's 5.
		await (await happened(page)).getByTestId('happened-fewer').click();
		const fewer = page.getByTestId('fewer-reps');
		await expect(fewer).toBeVisible();
		await expect(stepper(page, 'fewer-reps-count')).toHaveAttribute('aria-valuenow', '4');
		await enter(page, 'fewer-reps-count', '3');
		// Its Log logs the set at once, with the reps missed.
		await expect(fewer.getByTestId('log-fewer')).toHaveText(/^\s*Log 100 × 3\s*$/);
		await fewer.getByTestId('log-fewer').click();
		await afterDone(page);
		await openSets(page);
		await expect(rows(page).first()).toHaveAttribute('data-state', 'missed');
		await expect(rows(page).first()).toContainText('2 missed');
		await closeSheet(page, 'sets-sheet');

		// The next set's Done records no misses: a set has none unless asked.
		await complete(page);
		await expect.poll(async () => (await outboxOf(page, 'set.log')).length).toBe(2);
		const logs = await outboxOf(page, 'set.log');
		expect(logs.map((m) => [m.payload.reps, m.payload.missedReps])).toEqual([
			[3, 2],
			[5, 0]
		]);
	});

	test("Sets so far's rows: Set n follows the row's colour, a to-do row draws no state word, the current row is 600, the last has no hairline while a set is current (C2)", async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '100' });
		await complete(page);
		await openSets(page);
		await expect(rows(page).nth(0)).toHaveAttribute('data-state', 'done');
		await expect(rows(page).nth(1)).toHaveAttribute('data-state', 'current');
		await expect(rows(page).nth(2)).toHaveAttribute('data-state', 'todo');

		const colour = (target: Locator) => target.evaluate((el) => getComputedStyle(el).color);
		const done = rows(page).nth(0);
		const todo = rows(page).nth(2);
		// A done row's 'Set n' is in the text colour (the row's own), a to-do row's is quieter.
		const text = await colour(done.locator('.set'));
		expect(await colour(done.locator('.index'))).toBe(text);
		expect(await colour(todo.locator('.index'))).not.toBe(text);
		expect(await colour(todo.locator('.text'))).not.toBe(text);
		// A to-do row draws no state word: it is there for assistive tech, a pixel wide.
		const word = (await todo.locator('.state').boundingBox())!;
		expect(Math.max(word.width, word.height)).toBeLessThanOrEqual(1);
		await expect(done.locator('.state')).toHaveText('Done');
		expect((await done.locator('.state').boundingBox())!.width).toBeGreaterThan(8);
		// The current row's words are 600; a done row's are not.
		const weight = (target: Locator) => target.evaluate((el) => getComputedStyle(el).fontWeight);
		expect(await weight(rows(page).nth(1).locator('.text'))).toBe('600');
		expect(await weight(done.locator('.text'))).not.toBe('600');
		// With a set current there is no Add a set, so the last row draws no hairline under it.
		const rule = (target: Locator) =>
			target.evaluate((el) => {
				const style = getComputedStyle(el);
				return `${style.borderBottomWidth} ${style.borderBottomColor}`;
			});
		const hairline = await rule(done);
		expect(hairline).toMatch(/^1px /);
		expect(hairline).not.toMatch(/rgba\(0, 0, 0, 0\)/);
		expect(await rule(rows(page).last())).toMatch(/rgba\(0, 0, 0, 0\)$/);
	});

	test('an extra set: is_extra in its set.log; deleted after the confirmation, its row goes', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '100' });
		for (let set = 0; set < 3; set += 1) await complete(page);
		// The flow moved on (v2/10d): back to the leg press, whose sets are all done.
		await goToExercise(page, 'Leg press');
		const state = page.getByTestId('exercise-state');
		await expect(state.getByTestId('exercise-done')).toHaveText('All 3 sets done');
		await openSets(page);
		await expect(rows(page)).toHaveCount(3);
		// Every set done, so Add a set shows: the last set keeps its hairline above it, as the first does.
		await expect(page.getByTestId('sets-sheet').getByTestId('add-set')).toBeVisible();
		const rule = (target: Locator) =>
			target.evaluate((el) => {
				const style = getComputedStyle(el);
				return `${style.borderBottomWidth} ${style.borderBottomColor}`;
			});
		const hairline = await rule(rows(page).first());
		expect(hairline).toMatch(/^1px /);
		expect(hairline).not.toMatch(/rgba\(0, 0, 0, 0\)/);
		expect(await rule(rows(page).last())).toBe(hairline);

		// Sets so far's Add a set: the extra set is the screen (W7).
		await page.getByTestId('sets-sheet').getByTestId('add-set').click();
		await expect(page.getByTestId('sets-sheet')).toBeHidden();
		await expect(line(page)).toHaveText(/^\s*Leg press · extra set/);
		await expect(logger(page).getByTestId('set-xl-value')).toHaveText('100');
		// No What happened? on an extra set: its exercise sheet has Something hurts and Skip.
		await line(page).click();
		const options = page.getByTestId('exercise-actions-sheet');
		await expect(options.getByTestId('action-pain')).toHaveText('Something hurts');
		await expect(options.getByTestId('action-skip')).toHaveText('Skip this exercise');
		await closeSheet(page, 'exercise-actions-sheet');
		// Not now puts it away; the exercise's Add a set brings it back.
		await expect(logger(page).getByTestId('set-more')).toHaveText('Not now');
		await logger(page).getByTestId('set-more').click();
		await expect(logger(page)).toHaveCount(0);
		await expect(state.getByTestId('add-set')).toBeFocused();
		await state.getByTestId('add-set').click();
		// By keyboard (v2/10b): the extra set starts its rest, whose Start next set takes the focus
		// from Done. An extra set never moves on by itself, so its rest names the next exercise
		// (6.3): Enter there ends the rest and goes to it, its Done taking the focus, never to the
		// leg press's every-set-done state.
		await logger(page).getByTestId('complete-set').press('Enter');
		await expect(page.getByTestId('rest-timer')).toBeVisible();
		await expect(page.getByTestId('rest-next')).toContainText('Romanian deadlift');
		await expect(page.getByTestId('start-next')).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('rest-timer')).toHaveCount(0);
		await expect(logger(page).getByTestId('set-name')).toHaveText('Romanian deadlift');
		await expect(logger(page).getByTestId('complete-set')).toBeFocused();
		await goToExercise(page, 'Leg press');
		await openSets(page);
		await expect(rows(page)).toHaveCount(4);
		await expect(rows(page).nth(3)).toHaveAttribute('data-state', 'extra');
		await expect(rows(page).nth(3)).toContainText('Extra set');

		await expect.poll(async () => (await outboxOf(page, 'set.log')).length).toBe(4);
		const extra = (await outboxOf(page, 'set.log'))[3]!;
		expect(extra.payload).toMatchObject({ setIndex: 4, isExtra: true, weight: 100, reps: 10 });

		await editButton(page, 3).click();
		await expect(editor(page).getByRole('heading', { name: 'Set 4' })).toBeVisible();
		await editor(page).getByTestId('delete-set').click();
		await expect(editor(page).getByRole('heading', { name: 'Delete set 4?' })).toBeVisible();
		await expect(
			editor(page).getByText('There’s no undo. You can log it again after.')
		).toBeVisible();
		await expect(editor(page).getByTestId('confirm-delete')).toHaveText(/^\s*Delete it\s*$/);
		// Red, where Keep it is the text colour: the one that cannot be taken back.
		const delColour = await editor(page)
			.getByTestId('confirm-delete')
			.evaluate((el) => getComputedStyle(el).color);
		const keepColour = await editor(page)
			.getByTestId('keep-set')
			.evaluate((el) => getComputedStyle(el).color);
		expect(delColour).not.toBe(keepColour);
		await expect(editor(page).getByTestId('keep-set')).toBeFocused();
		expect(await outboxOf(page, 'set.delete')).toEqual([]);
		// Keep it goes back to the editor, on Delete this set; the second ask deletes.
		await editor(page).getByTestId('keep-set').click();
		await expect(editor(page).getByRole('heading', { name: 'Set 4' })).toBeVisible();
		await expect(editor(page).getByTestId('delete-set')).toBeFocused();
		await editor(page).getByTestId('delete-set').click();
		// A double tap on Delete it acts once, though the step stays up while the sheet closes.
		await editor(page).getByTestId('confirm-delete').dblclick();
		await expect(editor(page)).toBeHidden();
		await openSets(page);
		await expect(rows(page)).toHaveCount(3);

		await expect.poll(async () => (await outboxOf(page, 'set.delete')).length).toBe(1);
		const [remove] = await outboxOf(page, 'set.delete');
		expect(await outboxOf(page, 'set.delete')).toHaveLength(1);
		expect(remove).toMatchObject({ entityId: extra.entityId, payload: {} });
		expect(remove!.id).toMatch(UUID);
		expect(remove!.id).not.toBe(extra.id);

		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await openSets(page);
		await expect(rows(page)).toHaveCount(3);
	});

	test('every set logged, the exercise keeps its options: its name line opens them, as the label line does', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '100' });
		for (let set = 0; set < 3; set += 1) await complete(page);
		await goToExercise(page, 'Leg press');
		const state = page.getByTestId('exercise-state');
		await expect(state.getByTestId('exercise-done')).toHaveText('All 3 sets done');
		// No set screen (v2/10g, 12): the state's name line is the button to the exercise's options.
		await expect(logger(page)).toHaveCount(0);
		const options = state.getByTestId('exercise-line');
		await expect(options).toHaveText('Leg press, options');
		await options.click();
		const sheet = page.getByTestId('exercise-actions-sheet');
		// The dialog is named after the exercise (v2/11f); with no set at hand, Plates is for the
		// heaviest weight logged here.
		await expect(page.getByRole('dialog', { name: 'Leg press' })).toBeVisible();
		await expect(sheet.getByTestId('action-machine_unavailable')).toBeVisible();
		await expect(sheet.getByTestId('action-plates')).toHaveText('Plates for 100 kg');
		await expect(sheet.getByTestId('ask-coach')).toBeVisible();
		// With no planned set at hand there is no What happened?, so pain and Skip are reachable here.
		await expect(sheet.getByTestId('action-skip')).toHaveText('Skip this exercise');
		await sheet.getByTestId('action-pain').click();
		await expect(page.getByTestId('pain-sheet').getByTestId('pain-stop')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('pain-sheet')).toBeHidden();
		await closeSheet(page, 'exercise-actions-sheet');
	});

	test('Something hurts from the exercise sheet: Stop moves on, and the focus is on the next exercise’s name', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '100' });
		for (let set = 0; set < 3; set += 1) await complete(page);
		await goToExercise(page, 'Leg press');
		const state = page.getByTestId('exercise-state');
		await state.getByTestId('exercise-line').click();
		const sheet = page.getByTestId('exercise-actions-sheet');
		await sheet.getByTestId('action-pain').click();
		const pain = page.getByTestId('pain-sheet');
		await expect(pain.getByTestId('pain-stop')).toHaveText('Stop leg press');
		// Every set is done, so the sentence says there is nothing left to skip.
		await expect(pain.getByTestId('pain-stop-sentence')).toHaveText(
			/^\s*Nothing is left to skip in leg press\. I’ll take you to Romanian deadlift\.\s*$/
		);
		await pain.getByTestId('pain-stop').click();
		await expect(pain).toBeHidden();
		await expect(sheet).toHaveCount(0);
		// The exercise sheet went with the report, so the focus has no opener to return to: it is
		// on the heading of the exercise the sentence named, not on the page.
		const next = page.getByTestId('workout-main').getByTestId('set-name');
		await expect(next).toHaveText(/Romanian deadlift\s*$/);
		await expect(next).toBeFocused();
	});

	test("the plank's editor offers its time and an added weight, never a weight, reps or missed reps", async ({
		page
	}) => {
		const plank = kit.exercises[PLANK - 1]!;
		await open(page, PLANK, (workoutId) =>
			injectMutation(
				page,
				createMutation('set.log', {
					workoutId,
					at: new Date().toISOString(),
					payload: {
						position: PLANK,
						plannedLineage: plank.plannedLineage,
						setIndex: 1,
						exerciseId: plank.exercise.id,
						reps: null,
						seconds: 45,
						metres: null,
						weight: null,
						assistance: null,
						unit: 'kg',
						rpe: null,
						missedReps: 0,
						isWarmup: false,
						isExtra: false
					}
				})
			)
		);
		await openSets(page);
		await expect(rows(page).first()).toContainText('0:45');
		await editButton(page, 0).click();
		await expect(editor(page).getByTestId('edit-amount')).toContainText('Time');
		await expect(stepper(page, 'edit-amount')).toHaveValue('0:45');
		// A bodyweight hold: an optional added weight, never a weight it needs, reps or misses.
		await expect(editor(page).getByTestId('edit-load')).toContainText('Added weight');
		await expect(stepper(page, 'edit-load')).toHaveAttribute('aria-valuenow', '0');
		await expect(editor(page).getByText('Weight', { exact: true })).toHaveCount(0);
		await expect(editor(page).getByText('Reps', { exact: true })).toHaveCount(0);
		await expect(editor(page).getByTestId('edit-missed')).toHaveCount(0);
		await enter(page, 'edit-amount', '1:00');
		await editor(page).getByTestId('save-set').click();
		await expect(editor(page)).toBeHidden();
		await openSets(page);
		await expect(rows(page).first()).toContainText('1:00');
		await expect.poll(async () => (await outboxOf(page, 'set.edit')).length).toBe(1);
		const [edit] = await outboxOf(page, 'set.edit');
		expect(edit!.payload).toMatchObject({ seconds: 60, reps: null, weight: null, missedReps: 0 });
	});

	test("the editor's code is fetched only on intent, and Close returns focus to the row", async ({
		page
	}) => {
		const file = editorChunk();
		const fetched: string[] = [];
		page.on('request', (r) => {
			if (new URL(r.url()).pathname === `/${file}`) fetched.push(r.url());
		});
		await open(page);
		await complete(page);
		await openSets(page);
		await expect(rows(page).first()).toHaveAttribute('data-state', 'done');
		expect(fetched).toEqual([]);

		await editButton(page, 0).hover();
		await expect.poll(() => fetched.length).toBe(1);
		await editButton(page, 0).click();
		await expect(editor(page).getByRole('heading', { name: 'Set 1' })).toBeVisible();
		await editor(page).getByRole('button', { name: 'Close' }).click();
		await expect(editor(page)).toBeHidden();
		await expect(editButton(page, 0)).toBeFocused();
		// A draft is not kept: the next tap starts from the set again.
		await editButton(page, 0).click();
		await expect(stepper(page, 'edit-amount')).toHaveAttribute('aria-valuenow', '5');
		expect(fetched).toHaveLength(1);
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`no WCAG A/AA violations with the editor open, or when its code is gone (${theme} theme)`, async ({
			page
		}, testInfo) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await open(page);
			await complete(page);
			await openSets(page);
			await editButton(page, 0).click();
			await expect(editor(page).getByRole('heading', { name: 'Set 1' })).toBeVisible();
			expect(await audit(page), 'editor').toEqual([]);
			await editor(page).getByTestId('delete-set').click();
			expect(await audit(page), 'confirmation').toEqual([]);

			// A deploy removed this build's chunk: the page says so, never a broken sheet.
			await page.reload();
			await expect(page.locator('main#main[data-store]')).toBeAttached();
			await expect(logger(page)).toBeVisible();
			await page.route(`**/${editorChunk()}`, (route) => route.abort());
			await openSets(page);
			// The tap alone: a pointer moved onto the row first asks for the chunk too, and its failure
			// can replace the row before the click lands (WebKit).
			await editButton(page, 0).dispatchEvent('click');
			const updated = page.getByTestId('workout-app-updated');
			await expect(updated).toContainText('App updated — reload to continue');
			await expect(editor(page)).toHaveCount(0);
			if (theme === 'dark') await captureScreen(page, testInfo, 'workout-app-updated-sheet');
			expect(await audit(page), 'app updated').toEqual([]);

			// Reload picks up where it left off: the set is still there.
			await page.unroute(`**/${editorChunk()}`);
			await updated.getByRole('button', { name: 'Reload' }).click();
			await expect(page.locator('main#main[data-store]')).toBeAttached();
			await openSets(page);
			await expect(rows(page).first()).toHaveAttribute('data-state', 'done');
		});
	}
});
