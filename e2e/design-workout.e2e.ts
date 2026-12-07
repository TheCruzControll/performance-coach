/**
 * /design → Workout at the iPhone size (393 × 659): every src/lib/ui/workout component in each of
 * its states, the set screen (v2/10d) one kind of set at a time, each said in words and
 * screenshotted on its own; the set's sheets taking no tap as they close; every control at least 44 × 44 px;
 * nothing scrolls sideways; and at 200 % text every control can still be reached and is not cut
 * off. Runs on Chromium and WebKit; axe for both themes lives in a11y-suite.ts, the desktop window
 * in design-workout.desktop.e2e.ts.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { answerHistory, openSheet, openWorkoutPanel, pick } from './design-workout';
import { expectNoSideScroll } from './desktop';
import { captureScreen, trackConsoleErrors } from './support';

/** Scrolls a state into view and saves its screenshot. */
async function shoot(page: Page, target: Locator, name: string) {
	await target.scrollIntoViewIfNeeded();
	await captureScreen(page, test.info(), `design-workout-${name}`);
}

/**
 * Every control's hit area at least 44 × 44 px: how far around its middle a tap still lands on it,
 * so a compact button's ::after extension counts (as in design-coach.e2e.ts).
 */
async function expectHitAreas(targets: Locator) {
	for (const target of await targets.all()) {
		if (!(await target.isVisible())) continue;
		const name = (await target.getAttribute('aria-label')) ?? (await target.textContent());
		const area = await target.evaluate((el) => {
			el.scrollIntoView({ block: 'center', inline: 'center' });
			const r = el.getBoundingClientRect();
			const [cx, cy] = [r.x + r.width / 2, r.y + r.height / 2];
			const on = (x: number, y: number) => {
				const hit = document.elementFromPoint(x, y);
				return Boolean(hit) && (hit === el || el.contains(hit));
			};
			const reach = (dx: number, dy: number) => {
				let n = 0;
				while (n < 40 && on(cx + dx * (n + 1), cy + dy * (n + 1))) n++;
				return n;
			};
			return on(cx, cy)
				? { width: reach(-1, 0) + reach(1, 0) + 1, height: reach(0, -1) + reach(0, 1) + 1 }
				: { width: 0, height: 0 };
		});
		expect(area.height, `${name} is tall enough to tap`).toBeGreaterThanOrEqual(44);
		expect(area.width, `${name} is wide enough to tap`).toBeGreaterThanOrEqual(44);
	}
}

/** The panel's targets: its buttons and the faces of its radios. */
const targetsOf = (panel: Locator) => panel.locator('button, label:has(input[type="radio"])');

/** Everything it can be operated with: the targets, and the steppers' typed values. */
const controlsOf = (panel: Locator) =>
	panel.locator('button, [role="spinbutton"], label:has(input[type="radio"])');

/** Whether a heading is drawn, not kept for assistive tech only (a visually hidden one is 1 px). */
const drawn = async (heading: Locator) => ((await heading.boundingBox())?.height ?? 0) > 16;

/** What the panel says the last sheet handed back. */
const handed = (panel: Locator) => panel.getByTestId('sheet-handed');

test.describe('/design → Workout', () => {
	test('every state renders, each said in words', async ({ page }) => {
		const errors = trackConsoleErrors(page);
		const panel = await openWorkoutPanel(page);
		expect(page.viewportSize()?.width).toBe(393);
		await captureScreen(page, test.info(), 'design-workout');

		const rows = panel.getByTestId('set-rows').getByTestId('set');
		await expect(rows).toHaveCount(7);
		const states = ['done', 'missed', 'skipped', 'current', 'todo', 'extra', 'not-saved'];
		for (const [i, state] of states.entries())
			await expect(rows.nth(i)).toHaveAttribute('data-state', state);
		await expect(rows.nth(1)).toContainText('2 missed');
		await expect(rows.nth(3)).toHaveAttribute('aria-current', 'step');
		await expect(rows.nth(6)).toContainText('Not saved on this device');
		await expect(rows.nth(0).getByRole('button', { name: /^\s*Edit set\s1\b/ })).toBeVisible();
		// The plate calculator is the exercise sheet's row (v2/11f), not a button beside each set.
		await expect(rows.nth(3).getByRole('button', { name: /^\s*Plates/ })).toHaveCount(0);
		await shoot(page, panel.getByTestId('set-rows'), 'set-rows');

		for (const phase of ['running', 'paused', 'over'])
			await expect(panel.getByTestId(`rest-${phase}`).getByTestId('rest-timer')).toHaveAttribute(
				'data-phase',
				phase
			);
		await expect(panel.getByTestId('rest-over')).toContainText('Rest over');
		await shoot(page, panel.getByTestId('rest-running'), 'rest');

		const clocks = panel.getByTestId('stopwatches').getByRole('timer');
		await expect(clocks).toHaveCount(2);
		await expect(clocks.nth(1)).toHaveAttribute('aria-label', 'Workout time, paused');
		// The running one pauses, the paused one resumes: the controls work.
		await panel.getByRole('button', { name: 'Pause workout time' }).first().click();
		await expect(clocks.nth(0)).toHaveAttribute('data-paused', '');
		await panel
			.getByRole('button', { name: /paused: resume or reset/ })
			.nth(1)
			.click();
		const sheet = page.getByRole('dialog', { name: 'Workout time paused' });
		await sheet.getByRole('button', { name: 'Resume workout time' }).click();
		await expect(sheet).toBeHidden();
		await expect(clocks.nth(1)).not.toHaveAttribute('data-paused', '');

		// A class's live clock (v2/13f): the time alone, its name says the time, 112 px in the phone's block.
		const bigClock = panel.getByTestId('stopwatch-xl').getByRole('timer');
		await expect(bigClock).toHaveAttribute('aria-label', /^Class time, \d+:\d\d$/);
		await expect(bigClock.locator('svg')).toHaveCount(0);
		const bigSize = await bigClock
			.getByText(/^\d+:\d\d$/)
			.evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
		expect(bigSize, 'the numerals are 112 px, less in a narrower column').toBeGreaterThan(95);
		expect(bigSize).toBeLessThanOrEqual(112);

		// The word and the pill say the same eight things (v2/12a); the word has no icon.
		const words = [
			'Saved',
			'Saving',
			'Offline, 3 waiting',
			'Can’t connect, 3 waiting',
			'Retrying in 12 s',
			'2 need attention',
			'Sign in to sync',
			'Add a passkey to sync'
		];
		const word = panel.getByTestId('sync-words');
		await expect(word.getByRole('status')).toHaveText(words);
		await expect(word.locator('svg')).toHaveCount(0);
		await expect(panel.getByTestId('sync-pills').getByRole('status')).toHaveText(words);
		await shoot(page, word, 'sync-words');
		await shoot(page, panel.getByTestId('sync-pills'), 'sync');
		await expectNoSideScroll(page);
		expect(errors).toEqual([]);
	});

	test('the set screen draws every kind of set, its numerals and hint in words, with one Done (v2/10d)', async ({
		page
	}) => {
		const panel = await openWorkoutPanel(page);
		const specimen = panel.getByTestId('set-screen-specimen');
		const screen = specimen.getByTestId('set-logger');
		const kinds: [string, string, RegExp | string, string | null][] = [
			['Barbell', 'Back squat · set 2 of 4', '102.5', 'Effort 8 · last week 100 kg × 5'],
			['First set', 'Exercise 1 of 5 · set 1 of 4', '100', 'Effort 7 · last week 100 kg × 5'],
			['Bodyweight', 'A1 Pull-up · set 2 of 3', '6', '6–10 reps · last week 6, 6, 5'],
			['Added', 'Dip · set 2 of 3', '+10', 'Leave it at nothing for bodyweight only'],
			['Assisted', 'Assisted pull-up · set 2 of 3', /\S/, 'Less help is harder'],
			['Timed', 'A2 Plank · set 2 of 3', '0:45', 'Effort 7 · last week 0:45, 0:45, 0:38'],
			['Distance', 'Farmer’s carry · set 2 of 2', '24', 'No earlier sets'],
			['Warm-up', 'Back squat · warm-up', '60', 'Warm-ups don’t count toward records'],
			[
				'No weight',
				'Leg press · set 1 of 3',
				'—',
				'Find a weight that feels like 7 of 10. Tap it to set it.'
			],
			['Extra set', 'Back squat · extra set', '97.5', 'From today’s top set'],
			['Not saved', 'Back squat · set 1 of 4', '100', null]
		];
		for (const [kind, line, xl, hint] of kinds) {
			await pick(panel, 'set-kind', kind);
			await expect(screen.getByTestId('exercise-line')).toHaveText(new RegExp(`^${line}`));
			await expect(screen.getByTestId('set-xl-value')).toHaveText(xl);
			if (hint) await expect(screen.getByTestId('set-hint')).toHaveText(hint);
			// Effort is asked after the set (v2/10b): the set screen has no RPE.
			await expect(screen.getByRole('radio')).toHaveCount(0);
			await expectNoSideScroll(page);
			await shoot(page, specimen, `set-${kind.toLowerCase().replace(/\W+/g, '-')}`);
		}
		// The first set draws its name; the others keep it for assistive tech.
		await pick(panel, 'set-kind', 'First set');
		expect(await drawn(screen.getByTestId('set-name'))).toBe(true);
		await pick(panel, 'set-kind', 'Barbell');
		expect(await drawn(screen.getByTestId('set-name'))).toBe(false);
		await expect(screen).toHaveAccessibleName('Back squat');
		// The words of a bodyweight and a timed set, never a numeral.
		await pick(panel, 'set-kind', 'Bodyweight');
		await expect(screen.getByTestId('set-m')).toHaveText('Bodyweight');
		await pick(panel, 'set-kind', 'Timed');
		await expect(screen.getByTestId('set-m')).toHaveText('Hold');
		// W7's link is Not now; W8's line is red and its button Try again.
		await pick(panel, 'set-kind', 'Extra set');
		await expect(screen.getByTestId('set-more')).toHaveText('Not now');
		await pick(panel, 'set-kind', 'Not saved');
		await expect(screen.getByTestId('not-saved')).toHaveText(
			'This device is out of space, so that set wasn’t saved.'
		);
		await expect(screen.getByTestId('not-saved')).toHaveAttribute('role', 'alert');
		await expect(screen.getByTestId('complete-set')).toHaveText('Try again');

		// Every control says what it asks for (the panel says so under it).
		await pick(panel, 'set-kind', 'Barbell');
		await expect(screen.getByTestId('complete-set')).toHaveText('Done');
		for (const [id, words] of [
			['set-xl', 'change the load'],
			['set-m', 'change the amount'],
			['exercise-line', 'the exercise’s options'],
			['set-dashes', 'sets so far'],
			['set-more', 'what happened']
		] as const) {
			await screen.getByTestId(id).click();
			await expect(panel.getByTestId('set-tapped')).toHaveText(`Tapped: ${words}`);
		}
	});

	test('a timed set’s Start holds it on its screen and Stop ends the hold; Holding shows its clock (v2/10f)', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		const panel = await openWorkoutPanel(page);
		const specimen = panel.getByTestId('set-screen-specimen');
		const screen = specimen.getByTestId('set-logger');
		const button = screen.getByTestId('complete-set');
		await pick(panel, 'set-kind', 'Timed');
		await expect(button).toHaveText('Start');
		await button.click();
		// The hold is the set's block: its count, the time counting up, what it is held against.
		const hold = screen.getByTestId('hold');
		await expect(hold).toContainText('A2 Plank · set 2 of 3');
		await expect(hold.getByRole('timer', { name: 'Held' })).toHaveText(/^\s*0:\d\d\s*$/);
		await expect(hold).toContainText('of 0:45');
		await expect(button).toHaveText('Stop');
		await expect(screen).toHaveAccessibleName('A2 Plank');
		await expect(screen.getByTestId('exercise-line')).toHaveCount(0);
		await expectHitAreas(specimen.getByRole('button'));
		await expectNoSideScroll(page);
		await shoot(page, specimen, 'set-held');
		await button.click();
		await expect(hold).toHaveCount(0);
		await expect(button).toHaveText('Start');

		// Holding: the clock alone, 28 seconds into its 0:45 when the panel opened, counting on; its
		// bar one CSS animation.
		const alone = panel.getByTestId('hold-specimen').getByTestId('hold');
		await expect(alone.getByRole('timer', { name: 'Held' })).toHaveText(/^\s*\d+:\d\d\s*$/);
		await expect(alone).toContainText('A2 Plank · set 1 of 3');
		await expect(alone).toContainText('of 0:45');
		const bar = alone.getByTestId('hold-bar');
		expect(await bar.evaluate((el) => el.getAnimations().length)).toBeLessThanOrEqual(1);
		expect(await bar.evaluate((el) => (el as HTMLElement).style.transform)).toBe('');
		await shoot(page, panel.getByTestId('hold-specimen'), 'holding');
		expect(errors).toEqual([]);
	});

	test('the effort scale: five radios named 6 to 10, one picked at a time', async ({ page }) => {
		const panel = await openWorkoutPanel(page);
		// The scale's own specimen: the resting screen's specimens below hold one each too (v2/10b).
		const effort = panel.getByTestId('effort-state').getByTestId('effort');
		await expect(effort).toHaveRole('group');
		await expect(effort).toHaveAccessibleName('How hard was that set?');
		const radios = effort.getByRole('radio');
		await expect(radios).toHaveCount(5);
		await expect(radios.nth(0)).toHaveAccessibleName('6');
		await expect(radios.nth(4)).toHaveAccessibleName('10');
		await expect(panel.getByTestId('effort-state')).toContainText('Picked: none');

		await effort.getByRole('radio', { name: '8', exact: true }).check();
		await expect(effort.getByRole('radio', { name: '8', exact: true })).toBeChecked();
		await expect(radios.nth(0)).not.toBeChecked();
		await expect(panel.getByTestId('effort-state')).toContainText('Picked: 8');
		await expectNoSideScroll(page);
		await shoot(page, effort, 'effort');
	});

	test('the effort scale for a run: ten radios in two rows, and Leave it out takes the pick back (v2/13a)', async ({
		page
	}) => {
		const panel = await openWorkoutPanel(page);
		const state = panel.getByTestId('effort-ten-state');
		const effort = state.getByTestId('effort');
		await expect(effort).toHaveRole('group');
		await expect(effort).toHaveAccessibleName('How hard was the run?');
		const radios = effort.getByRole('radio');
		await expect(radios).toHaveCount(10);
		await expect(radios.nth(0)).toHaveAccessibleName('1');
		await expect(radios.nth(9)).toHaveAccessibleName('10');
		await expect(state).toContainText('Picked: none');

		// Two rows of five circles, at least the 44 px target each; Easy and All out are drawn, not named.
		const boxes = [];
		for (const radio of await radios.all()) boxes.push((await radio.boundingBox())!);
		for (const box of boxes) {
			expect(box.width).toBeGreaterThanOrEqual(43.5);
			expect(box.height).toBeGreaterThanOrEqual(43.5);
		}
		for (const i of [1, 2, 3, 4]) expect(Math.abs(boxes[i]!.y - boxes[0]!.y)).toBeLessThan(1);
		for (const i of [6, 7, 8, 9]) expect(Math.abs(boxes[i]!.y - boxes[5]!.y)).toBeLessThan(1);
		expect(boxes[5]!.y).toBeGreaterThan(boxes[0]!.y + boxes[0]!.height);
		await expect(effort).toContainText('Easy');
		await expect(effort).toContainText('All out');

		// Leave it out keeps its room while none is picked, and is there once one is.
		const clear = effort.getByTestId('effort-clear');
		await expect(clear).toBeHidden();
		await radios.nth(6).check();
		await expect(radios.nth(6)).toBeChecked();
		await expect(radios.nth(0)).not.toBeChecked();
		await expect(state).toContainText('Picked: 7');
		await expect(clear).toBeVisible();
		await expect(clear).toHaveText('Leave it out');
		expect((await clear.boundingBox())!.height).toBeGreaterThanOrEqual(43.5);
		await expectNoSideScroll(page);
		await shoot(page, effort, 'effort-ten');

		await clear.click();
		await expect(state).toContainText('Picked: none');
		await expect(radios.nth(6)).not.toBeChecked();
		await expect(clear).toBeHidden();
		await expect(radios.nth(0)).toBeFocused();
	});

	test('What happened? lists its four rows, and I got fewer reps opens N2 over it (v2/10c)', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		const panel = await openWorkoutPanel(page);
		const happened = await openSheet(panel, 'open-happened');
		await expect(happened).toHaveAttribute('data-testid', 'what-happened');
		expect(await drawn(happened.getByRole('heading', { name: 'What happened?' }))).toBe(true);
		await expect(happened.locator('button[data-testid]')).toHaveText([
			'I got fewer reps',
			'Skip this set',
			'Skip this exercise',
			'Something hurts'
		]);
		// A chevron and aria-haspopup on the two rows that open a sheet over this one.
		for (const row of ['happened-fewer', 'happened-pain'])
			await expect(happened.getByTestId(row)).toHaveAttribute('aria-haspopup', 'dialog');
		await expect(happened.getByTestId('logger-secondary')).not.toHaveAttribute('aria-haspopup');
		await expectHitAreas(happened.getByRole('button'));
		await captureScreen(page, test.info(), 'design-workout-what-happened');

		// N2: the reps alone, one under the plan, with the line it is out of.
		await happened.getByTestId('happened-fewer').click();
		const fewer = page.getByRole('dialog', { name: 'How many did you get?' });
		await expect(fewer).toHaveAttribute('data-testid', 'fewer-reps');
		expect(await drawn(fewer.getByRole('heading', { name: 'How many did you get?' }))).toBe(true);
		const count = fewer.getByTestId('fewer-reps-count').getByRole('spinbutton', { name: 'Reps' });
		await expect(count).toHaveAttribute('aria-valuenow', '4');
		await expect(count).toHaveAttribute('aria-valuemax', '5');
		await expect(fewer).toContainText('Of 5 planned at 102.5 kg');
		const log = fewer.getByTestId('log-fewer');
		await expect(log).toHaveText('Log 102.5 × 4');
		await fewer.getByRole('button', { name: 'Decrease Reps' }).click();
		await expect(log).toHaveText('Log 102.5 × 3');
		await expectHitAreas(fewer.locator('button, [role="spinbutton"]'));
		await captureScreen(page, test.info(), 'design-workout-fewer-reps');
		// Its × closes N2 alone, back on What happened? at the row.
		await fewer.getByRole('button', { name: 'Close' }).click();
		await expect(fewer).toBeHidden();
		await expect(happened).toBeVisible();
		await expect(happened.getByTestId('happened-fewer')).toBeFocused();
		await expect(handed(panel)).toHaveText('Handed back: nothing yet');

		// Log: the set at once with the reps missed, and What happened? closes with it.
		await happened.getByTestId('happened-fewer').click();
		await expect(log).toHaveText('Log 102.5 × 4');
		await log.click();
		await expect(fewer).toBeHidden();
		await expect(happened).toBeHidden();
		await expect(handed(panel)).toHaveText('Handed back: logged 102.5 kg × 4, 1 missed');

		// Skip this set does it and closes, the focus back on what opened the sheet.
		const again = await openSheet(panel, 'open-happened');
		await again.getByTestId('logger-secondary').click();
		await expect(again).toBeHidden();
		await expect(handed(panel)).toHaveText('Handed back: skipped this set');
		await expect(panel.getByTestId('open-happened')).toBeFocused();
		await expectNoSideScroll(page);
		expect(errors).toEqual([]);
	});

	test('N1 is named by its set with no title drawn, opens on the tapped value, and Use keeps the numbers (v2/10c)', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		const panel = await openWorkoutPanel(page);
		const numbers = await openSheet(panel, 'open-numbers');
		await expect(numbers).toHaveAttribute('data-testid', 'stepper-sheet');
		const title = numbers.getByRole('heading', { name: 'Set 2 of 4' });
		await expect(title).toHaveClass(/visually-hidden/);
		expect(await drawn(title)).toBe(false);
		// The × takes no room: the weight's label starts 28 px under the handle, not under a header.
		const sheet = await numbers.locator('.sheet').first().boundingBox();
		const label = await numbers.getByText('Weight', { exact: true }).boundingBox();
		expect(label!.y - sheet!.y, 'the label under the handle').toBeLessThan(50);
		const weight = numbers.getByTestId('edit-xl').getByRole('spinbutton', { name: 'Weight' });
		await expect(weight).toBeFocused();
		const reps = numbers.getByTestId('edit-m').getByRole('spinbutton', { name: 'Reps' });
		await expect(reps).toHaveAttribute('aria-valuenow', '5');
		const use = numbers.getByTestId('use-numbers');
		await expect(use).toHaveText('Use 102.5 × 5');
		await numbers.getByRole('button', { name: 'Increase Weight' }).click();
		await expect(use).toHaveText('Use 105 × 5');
		await expectHitAreas(numbers.locator('button, [role="spinbutton"]'));
		await captureScreen(page, test.info(), 'design-workout-numbers');

		// The × takes nothing: the next opening starts from the set's values again.
		await numbers.getByRole('button', { name: 'Close' }).click();
		await expect(numbers).toBeHidden();
		await expect(panel.getByTestId('open-numbers')).toBeFocused();
		await expect(handed(panel)).toHaveText('Handed back: nothing yet');
		const reopened = await openSheet(panel, 'open-numbers');
		await expect(use).toHaveText('Use 102.5 × 5');
		await reopened.getByRole('button', { name: 'Increase Weight' }).click();
		await use.click();
		await expect(reopened).toBeHidden();
		await expect(handed(panel)).toHaveText('Handed back: kept for this set, 105 kg × 5');
		await expect(panel.getByTestId('open-numbers')).toBeFocused();

		// A hold's: Added weight and Time, the time focused, and its button logs (nothing was held).
		const hold = await openSheet(panel, 'open-hold');
		await expect(
			hold.getByTestId('edit-xl').getByRole('spinbutton', { name: 'Added weight' })
		).toBeVisible();
		const time = hold.getByTestId('edit-m').getByRole('spinbutton', { name: 'Time' });
		await expect(time).toBeFocused();
		await expect(time).toHaveAttribute('aria-valuetext', '0:40');
		await expect(hold.getByTestId('use-numbers')).toHaveText('Log 0:40');
		await captureScreen(page, test.info(), 'design-workout-numbers-hold');
		await hold.getByTestId('use-numbers').click();
		await expect(hold).toBeHidden();
		await expect(handed(panel)).toHaveText('Handed back: logged 0:40');
		await expectNoSideScroll(page);
		expect(errors).toEqual([]);
	});

	test('Sets so far lists the set rows, each logged one a button, and Add a set once all are done (v2/10c)', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		const panel = await openWorkoutPanel(page);
		const sets = await openSheet(panel, 'open-sets');
		await expect(sets).toHaveAttribute('data-testid', 'sets-sheet');
		const rows = sets.getByTestId('set');
		await expect(rows).toHaveCount(2);
		await expect(rows.nth(0)).toHaveAttribute('data-state', 'done');
		await expect(rows.nth(1)).toHaveAttribute('aria-current', 'step');
		await expect(sets.getByTestId('add-set')).toHaveCount(0);
		await expect(sets.getByRole('button', { name: /^\s*Plates/ })).toHaveCount(0);
		await expectHitAreas(sets.getByRole('button'));
		await captureScreen(page, test.info(), 'design-workout-sets');
		// A done row hands its set back, to open the editor over this sheet, and keeps the focus.
		const edit = sets.getByRole('button', { name: /^\s*Edit set\s1\b/ });
		await edit.click();
		await expect(handed(panel)).toHaveText(
			'Handed back: set 1: the workout opens its editor over this sheet'
		);
		await expect(sets).toBeVisible();
		await expect(edit).toBeFocused();
		await sets.getByRole('button', { name: 'Close' }).click();
		await expect(sets).toBeHidden();
		await expect(panel.getByTestId('open-sets')).toBeFocused();

		const done = await openSheet(panel, 'open-sets-done');
		await expect(done.getByTestId('set')).toHaveCount(2);
		const add = done.getByTestId('add-set');
		await expect(add).toHaveText('Add a set');
		await captureScreen(page, test.info(), 'design-workout-sets-done');
		await add.click();
		await expect(done).toBeHidden();
		await expect(handed(panel)).toHaveText('Handed back: a set added: the workout shows it');
		await expectNoSideScroll(page);
		expect(errors).toEqual([]);
	});

	test('the sync sheet opens a kind at a time, each with its title, sentence and rows; Discard asks in place (v2/12c)', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		const panel = await openWorkoutPanel(page);
		const dialog = page.getByTestId('sync-sheet');

		// A change that did not save: what and why in a sentence, then plain rows.
		await openSheet(panel, 'open-sync-attention');
		await expect(dialog).toHaveAccessibleName('A change didn’t save');
		await expect(dialog).toHaveAccessibleDescription(
			'Romanian deadlift, set 1 · 1,001 kg × 5. Weight: Up to 1000 kg.'
		);
		await expect(dialog.getByTestId('sync-issue')).toHaveCount(1);
		await expect(dialog.getByTestId('fix-change')).toHaveText('Fix it');
		await expect(dialog.getByTestId('try-again')).toHaveCount(0);
		await expect(dialog.getByTestId('discard-change')).toHaveText('Discard it');
		await expect(dialog.getByTestId('sync-more')).toHaveText(
			'1 more is waiting and sends by itself.'
		);
		await expectHitAreas(dialog.getByRole('button'));
		await captureScreen(page, test.info(), 'design-workout-sync-attention');

		// Discard asks once, in the same dialog, with the safe choice focused.
		await dialog.getByTestId('discard-change').click();
		await expect(dialog).toHaveAccessibleName('Discard this change?');
		await expect(dialog).toHaveAccessibleDescription('Discard removes the set. There’s no undo.');
		await expect(dialog.getByTestId('confirm-discard')).toHaveText('Discard it');
		await expect(dialog.getByTestId('keep-change')).toHaveText('Keep it');
		await expect(dialog.getByTestId('keep-change')).toBeFocused();
		await expect(dialog.getByTestId('sync-more')).toHaveCount(0);
		await captureScreen(page, test.info(), 'design-workout-sync-discard');
		// Keep goes back, with the focus on Discard it.
		await dialog.getByTestId('keep-change').click();
		await expect(dialog).toHaveAccessibleName('A change didn’t save');
		await expect(dialog.getByTestId('discard-change')).toBeFocused();
		await dialog.getByTestId('discard-change').click();
		await dialog.getByTestId('confirm-discard').click();
		// What is left is a waiting set: the sheet says what is true, a list with nothing to do.
		await expect(dialog).toHaveAccessibleName('Kept on this device');
		await expect(dialog.getByTestId('sync-issue')).toHaveCount(0);
		await expect(dialog.getByTestId('sync-pending')).toHaveCount(1);
		await expect(dialog.getByTestId('sync-pending')).toContainText('Romanian deadlift, set 2');
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(panel.getByTestId('open-sync-attention')).toBeFocused();

		// Kept on this device: every waiting change, in order, nothing to tap.
		await openSheet(panel, 'open-sync-kept');
		await expect(dialog).toHaveAccessibleDescription(
			'4 changes are waiting. They send by themselves when you’re back online.'
		);
		const rows = dialog.getByTestId('sync-pending');
		await expect(rows).toHaveCount(4);
		const expected = [
			['Romanian deadlift, set 1', '100 kg × 5'],
			['Romanian deadlift, set 2', '100 kg × 5'],
			['Romanian deadlift, set 1', 'Effort 8'],
			['Romanian deadlift, set 3', '100 kg × 5']
		];
		for (const [i, [label, value]] of expected.entries()) {
			await expect(rows.nth(i)).toContainText(label!);
			await expect(rows.nth(i)).toContainText(value!);
		}
		await expect(dialog.getByRole('button')).toHaveCount(1); // the ×
		await captureScreen(page, test.info(), 'design-workout-sync-kept');
		await dialog.getByRole('button', { name: 'Close' }).click();
		await expect(dialog).toBeHidden();

		// Signed out: a sentence and one button, and no change or name.
		await openSheet(panel, 'open-sync-signed-out');
		await expect(dialog).toHaveAccessibleDescription(
			'You’re signed out on this device. 2 changes are kept here and send when you sign in.'
		);
		await expect(dialog.getByTestId('sync-sign-in')).toHaveText('Sign in');
		await expect(dialog.getByTestId('sync-sign-in')).toHaveAttribute('href', '/?next=%2Fdesign');
		await expect(dialog).not.toContainText('Romanian');
		await expect(dialog.getByTestId('sync-pending')).toHaveCount(0);
		await captureScreen(page, test.info(), 'design-workout-sync-signed-out');
		await dialog.getByRole('button', { name: 'Close' }).click();
		await expect(dialog).toBeHidden();

		// A recovery session: a sentence and one button to add a passkey.
		await openSheet(panel, 'open-sync-passkey');
		await expect(dialog).toHaveAccessibleDescription(
			'You signed in with a recovery code. Until you add a passkey, everything stays on this device.'
		);
		await expect(dialog.getByTestId('add-passkey')).toHaveText('Add a passkey');
		await expect(dialog.getByTestId('add-passkey')).toHaveAttribute('href', '/recover/passkey');
		await captureScreen(page, test.info(), 'design-workout-sync-passkey');
		await dialog.getByRole('button', { name: 'Close' }).click();
		await expectNoSideScroll(page);
		expect(errors).toEqual([]);
	});

	test('fixing a set opens over the sync sheet: one red line, the load and the amount, Save and send (v2/12d)', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		const panel = await openWorkoutPanel(page);
		const editor = await openSheet(panel, 'open-sync-fix');
		await expect(editor).toHaveAccessibleName('Fix set 2');
		await expect(editor.getByTestId('fix-reason')).toHaveText('Not sent. Weight: Up to 1000 kg.');
		await expect(editor.getByTestId('edit-load')).toHaveCount(1);
		await expect(editor.getByTestId('edit-amount')).toHaveCount(1);
		await expect(editor.getByTestId('edit-rpe')).toHaveCount(0);
		await expect(editor.getByTestId('save-set')).toHaveText('Save and send');
		await expectHitAreas(editor.getByRole('button'));
		await captureScreen(page, test.info(), 'design-workout-sync-fix');
		await page.keyboard.press('Escape');
		await expect(editor).toBeHidden();
		// The sync sheet is still there, on the same refused set.
		await expect(page.getByTestId('sync-sheet')).toHaveAccessibleName('A change didn’t save');
		expect(errors).toEqual([]);
	});

	test('All exercises is a screen: the session’s rows, the current one marked, and a tap makes one current (v2/11d)', async ({
		page
	}) => {
		const errors = trackConsoleErrors(page);
		const panel = await openWorkoutPanel(page);
		const opener = panel.getByTestId('open-exercises');
		await expect(panel.getByTestId('exercises-specimen')).toHaveCount(0);
		await opener.click();
		const exercises = panel.getByTestId('exercises-specimen').getByTestId('workout-side');
		await expect(exercises).toBeVisible();
		// A screen, not a dialog: the test id of the old side list, a heading, and no dialog.
		await expect(page.locator('dialog[open]')).toHaveCount(0);
		await expect(exercises.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
		await expect(exercises.getByTestId('exercises-line')).toHaveText('3 of 6 sets · 12:40');
		const rows = exercises.getByTestId('exercise-row');
		await expect(rows).toHaveText([
			/^Romanian deadlift\s*Done\s*$/,
			/^A1 Pull-up\s*Set 2 of 2\s*$/,
			/^A2 Plank\s*2 × 0:45\s*$/
		]);
		const current = exercises.locator('[aria-current="step"]');
		await expect(current).toHaveCount(1);
		await expect(current).toContainText('A1 Pull-up');
		await expect(exercises.getByTestId('exercise-list-add')).toHaveText('Add an exercise');
		await expectHitAreas(exercises.getByRole('button'));
		await captureScreen(page, test.info(), 'design-workout-exercises');
		await exercises.getByTestId('exercise-list-add').click();
		await expect(panel.getByTestId('exercises-handed')).toHaveText(
			'Handed back: Add an exercise: the workout opens the picker in this screen’s place'
		);
		await rows.filter({ hasText: 'A2 Plank' }).click();
		await expect(exercises).toBeHidden();
		await expect(panel.getByTestId('exercises-handed')).toHaveText('Handed back: now Plank');
		// The row that held the focus is gone: the focus goes back to the button that showed it.
		await expect(opener).toBeFocused();
		await opener.click();
		await expect(exercises.locator('[aria-current="step"]')).toContainText('A2 Plank');
		await expectNoSideScroll(page);
		expect(errors).toEqual([]);
	});

	test('Escape closes N1 from the value it opens in; while typing, the first Escape leaves the edit and the second closes (v2/10d)', async ({
		page
	}) => {
		const panel = await openWorkoutPanel(page);
		const opener = panel.getByTestId('open-numbers');
		const numbers = await openSheet(panel, 'open-numbers');
		const weight = numbers.getByTestId('edit-xl').getByRole('spinbutton', { name: 'Weight' });
		// Nothing typed in the value the sheet opens in: one Escape closes it, taking nothing (5.1).
		await expect(weight).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(numbers).toBeHidden();
		await expect(opener).toBeFocused();
		await expect(handed(panel)).toHaveText('Handed back: nothing yet');

		// Something typed: the first Escape cancels the edit (NumberStepper's), the sheet stays open;
		// the second closes it, still taking nothing.
		await openSheet(panel, 'open-numbers');
		await expect(weight).toBeFocused();
		await page.keyboard.type('140');
		await page.keyboard.press('Escape');
		// A closing sheet stays visible while it animates out, so check its open state too.
		await expect(numbers).toHaveClass(/\bvisible\b/);
		await expect(weight).toHaveAttribute('aria-valuenow', '102.5');
		await expect(weight).not.toBeFocused();
		await page.keyboard.press('Escape');
		await expect(numbers).toBeHidden();
		await expect(opener).toBeFocused();
		await expect(handed(panel)).toHaveText('Handed back: nothing yet');

		// What was typed in an opening before is not this one's: one Escape closes it again.
		await openSheet(panel, 'open-numbers');
		await expect(weight).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(numbers).toBeHidden();
		await expect(opener).toBeFocused();
	});

	test('a sheet closing takes no tap that lands as it goes: Use, Skip this set, Add a set or an exercise (v2/10d)', async ({
		page
	}) => {
		const panel = await openWorkoutPanel(page);
		// The × closes each sheet, then its action is tapped in the same task, while its content is
		// still on the page for the closing motion: it must hand nothing back.
		const cases = [
			['open-numbers', 'stepper-sheet', '[data-testid="use-numbers"]'],
			['open-happened', 'what-happened', '[data-testid="logger-secondary"]'],
			['open-sets-done', 'sets-sheet', '[data-testid="add-set"]']
		] as const;
		for (const [opener, testId, action] of cases) {
			const sheet = await openSheet(panel, opener);
			await page.evaluate(
				({ testId, action }) => {
					const at = document.querySelector(`[data-testid="${testId}"]`)!;
					at.querySelector<HTMLElement>('button[aria-label="Close"]')!.click();
					at.querySelector<HTMLElement>(action)!.click();
				},
				{ testId, action }
			);
			await expect(sheet).toBeHidden();
			await expect(handed(panel), opener).toHaveText('Handed back: nothing yet');
		}
	});

	test.describe('the exercise history sheet', () => {
		test.use({ serviceWorkers: 'block' });

		test('opens from the set’s hint and from its button, answered and offline', async ({
			page,
			context
		}) => {
			await answerHistory(page);
			const panel = await openWorkoutPanel(page);
			// The hint reads last time: it opens the exercise's history (v2/10d).
			await pick(panel, 'set-kind', 'Barbell');
			await panel.getByTestId('set-screen-specimen').getByTestId('set-hint').click();
			const sheet = page.getByTestId('exercise-history-sheet');
			await expect(sheet).toHaveAccessibleDescription('Best estimated max 123.5 kg');
			await expect(sheet.getByTestId('history-session')).toHaveCount(2);
			await captureScreen(page, test.info(), 'design-workout-history');
			await page.keyboard.press('Escape');
			await expect(sheet).toBeHidden();

			await context.setOffline(true);
			await panel.getByTestId('open-history').click();
			await expect(sheet.getByTestId('exercise-history-offline')).toBeVisible();
			await expect(sheet.getByTestId('history-session')).toHaveCount(1);
			await captureScreen(page, test.info(), 'design-workout-history-offline');
			await context.setOffline(false);
		});
	});

	test('every control is at least 44 × 44 px', async ({ page }) => {
		const panel = await openWorkoutPanel(page);
		await expectHitAreas(targetsOf(panel));
		// The set screen's controls, for a set whose hint opens the history and one with words.
		for (const kind of ['First set', 'Bodyweight', 'Not saved']) {
			await pick(panel, 'set-kind', kind);
			await expectHitAreas(panel.getByTestId('set-screen-specimen').getByRole('button'));
		}
	});

	test('at 200 % text every control can be reached and is not cut off', async ({ page }) => {
		const panel = await openWorkoutPanel(page);
		await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
		for (const control of await controlsOf(panel).all()) {
			if (!(await control.isVisible())) continue;
			const name = (await control.getAttribute('aria-label')) ?? (await control.textContent());
			const fit = await control.evaluate((el) => {
				el.scrollIntoView({ block: 'center', inline: 'center' });
				const r = el.getBoundingClientRect();
				const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
				// Every ancestor that clips its overflow holds the whole control.
				const clippedBy: string[] = [];
				for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
					const style = getComputedStyle(a);
					if (style.overflowX === 'visible' && style.overflowY === 'visible') continue;
					const b = a.getBoundingClientRect();
					const inside =
						r.left >= b.left - 1 &&
						r.right <= b.right + 1 &&
						r.top >= b.top - 1 &&
						r.bottom <= b.bottom + 1;
					if (!inside) clippedBy.push(a.className || a.tagName);
				}
				return { reached: Boolean(hit) && (hit === el || el.contains(hit)), clippedBy };
			});
			expect(fit.reached, `${name} can be reached`).toBe(true);
			expect(fit.clippedBy, `${name} is not cut off`).toEqual([]);
		}
		await captureScreen(page, test.info(), 'design-workout-200');
	});
});
