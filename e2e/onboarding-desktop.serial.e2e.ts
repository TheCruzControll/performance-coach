/**
 * Onboarding in a desktop window (1440 × 900; docs/design-system.md, Responsive layout → Screens;
 * the v2/05 spec §3.6, and its v2/05a amendment): each step is one question in a 480 px column
 * centred across the window and anchored at its top under the header, Back and Finish later at the
 * window's corners, the segments 2 px tall and the button 260 px wide under the form. The column is
 * the window's height: its body takes the room that is left and scrolls inside the column when the
 * editor (or the review) is taller, while the page never scrolls and the actions stay in the window.
 * The welcome's units sheet is the 480 px dialog, worked from the keyboard (expectUnitsSheet), as
 * is the goal form, its lines' sheets over it, and Running's number sheet, its stepper stepped by
 * the arrow keys; injuries, which has no skip link, by its Continue; the week's four questions in
 * the same column, the days ticked with Space and the
 * session length (the xl stepper, 112 px) with the arrow keys; a sub-screen opened from a scrolled
 * body opens at its top. The review is one column of lines, its lead column 112 px (board 12),
 * each line a link with a hover state. The designed states keep that layout: no connection says so
 * in the column above the button, and with no goal yet Continue is disabled under the two ways in.
 * Serial, like
 * onboarding.serial.e2e.ts: every test starts from a blank training profile, and the last one
 * leaves it blank again.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import {
	boxOf,
	DESKTOP,
	expectInColumn,
	expectNoShift,
	expectNoSideScroll,
	expectStableBoxes,
	layoutWidth
} from './desktop';
import {
	captureScreen,
	expectReview,
	gotoHydrated,
	profileAction,
	resetTrainingProfile,
	trackConsoleErrors
} from './support';

test.use(DESKTOP);

const column = (page: Page) => page.locator('main#main > .step');
const actionRow = (page: Page) => page.locator('main#main > .step > .actions');
const form = (page: Page) => page.getByTestId('section-editor');
const back = (page: Page) => page.getByTestId('step-back');
const later = (page: Page) => page.getByTestId('finish-later');
const next = (page: Page) => page.getByTestId('step-continue');
const skip = (page: Page) => page.getByTestId('step-skip');
const stepError = (page: Page) => page.getByTestId('step-error');
/** One line of the review (`review-{key}`), named by its lead word and its answer. */
const reviewRow = (page: Page, key: string) => page.getByTestId(`review-${key}`);

const strengthGoal = {
	kind: 'general',
	title: 'Get stronger',
	disciplines: ['strength'],
	focus: 'Squat and deadlift',
	measure: 'Top sets at RPE 8 go up'
};
const schedule = { daysPerWeek: 3, availableDays: [], preferredTimes: [], commitments: [] };

/** The step's editor has loaded in place of its skeleton: Continue and Skip work from here. */
async function stepReady(page: Page, step: string) {
	await expect(page.locator(`.step[data-step="${step}"]`)).toBeVisible();
	await expect(form(page)).toHaveAttribute('aria-busy', 'false');
}

const path = (step: string) => (step === 'welcome' ? '/onboarding' : `/onboarding/${step}`);

async function auditBothThemes(page: Page, label: string) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate((t) => {
			if (t === 'dark') delete document.documentElement.dataset.theme;
			else document.documentElement.dataset.theme = t;
		}, theme);
		await page.waitForTimeout(400);
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		expect(
			violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`)),
			`${label} (${theme})`
		).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

/** One rem in CSS pixels, at the page's text size. */
const remPx = (page: Page) =>
	page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));

/**
 * The step's column (§3.6): 30 rem wide and centred in the window across, Back and Finish later
 * 48 px in from the window's sides and 40 px down, the segments 2 px tall, Continue 260 px wide on
 * the column's left edge, and the page neither scrolled nor sideways. On every step, the review
 * included, the page is unscrolled, the actions are in the window and Continue is in view. A body
 * taller than its room scrolls inside the column instead (expectBodyScrolls).
 */
async function expectColumn(page: Page) {
	expect(await page.evaluate(() => window.scrollY), 'the page is not scrolled').toBe(0);
	const box = await boxOf(column(page));
	const width = 30 * (await remPx(page));
	expect(Math.abs(box.width - width), `the column is ${box.width}px`).toBeLessThanOrEqual(1);
	const windowWidth = await layoutWidth(page);
	const right = windowWidth - box.x - box.width;
	expect(
		Math.abs(box.x - right),
		`gaps beside the column: ${box.x} and ${right}`
	).toBeLessThanOrEqual(1);
	if (await back(page).count()) {
		const link = await boxOf(back(page));
		expect(Math.abs(link.x - 48), `Back is ${link.x}px in`).toBeLessThanOrEqual(2);
		expect(Math.abs(link.y - 40), `Back is ${link.y}px down`).toBeLessThanOrEqual(2);
	}
	if (await later(page).count()) {
		const link = await boxOf(later(page));
		const fromRight = windowWidth - (link.x + link.width);
		expect(Math.abs(fromRight - 48), `Finish later is ${fromRight}px in`).toBeLessThanOrEqual(2);
		expect(Math.abs(link.y - 40), `Finish later is ${link.y}px down`).toBeLessThanOrEqual(2);
	}
	const segment = await boxOf(page.getByTestId('step-progress').locator('.segment').first());
	expect(Math.abs(segment.height - 2), 'the segments are 2 px tall').toBeLessThanOrEqual(0.5);
	await expectInColumn(page, actionRow(page), column(page), [form(page)]);
	await expect(next(page)).toBeInViewport({ ratio: 1 });
	const button = await boxOf(next(page));
	expect(Math.abs(button.width - 260), `Continue is ${button.width}px wide`).toBeLessThanOrEqual(1);
	expect(Math.abs(button.x - box.x), 'Continue is on the column’s left edge').toBeLessThanOrEqual(
		1
	);
	await expectNoSideScroll(page);
}

/** The controls a keyboard reaches, inside a body (the editors and the review's links). */
const CONTROLS =
	'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The body is the scrolling region of a desk step (the bounded frame, the v2/05a amendment): when
 * its content is taller than the room left it scrolls inside the column, while the page stays
 * unscrolled and the actions stay in the window (the same measure as primitives.desktop.e2e.ts's
 * dialog body: scrollHeight against clientHeight, then the boxes). Its last control is reached from
 * its first by the keyboard, and the focus scrolls the body until that control is in its visible
 * part. The keyboard then carries on from there, to Continue.
 */
async function expectBodyScrolls(page: Page) {
	const body = form(page);
	const { scrollHeight, clientHeight } = await body.evaluate((el) => ({
		scrollHeight: el.scrollHeight,
		clientHeight: el.clientHeight
	}));
	expect(scrollHeight, 'the body is taller than the room left, so it scrolls').toBeGreaterThan(
		clientHeight
	);
	const pageScroll = () => page.evaluate(() => document.scrollingElement!.scrollTop);
	expect(await pageScroll(), 'the page does not scroll').toBe(0);
	const actions = await boxOf(actionRow(page));
	const height = page.viewportSize()!.height;
	expect(actions.y + actions.height, 'the actions end inside the window').toBeLessThanOrEqual(
		height
	);
	const controls = body.locator(CONTROLS);
	await controls.first().focus();
	await tabTo(page, controls.last(), 200);
	const [item, region] = [await boxOf(controls.last()), await boxOf(body)];
	expect(item.y, 'the last control starts inside the body').toBeGreaterThanOrEqual(region.y - 1);
	expect(item.y + item.height, 'and ends inside it').toBeLessThanOrEqual(
		region.y + region.height + 1
	);
	expect(await body.evaluate((el) => el.scrollTop), 'the body has scrolled').toBeGreaterThan(0);
	expect(await pageScroll(), 'the page still does not scroll').toBe(0);
}

/** Press Tab until `target` has focus (the keyboard alone, in reading order). */
async function tabTo(page: Page, target: Locator, max = 60) {
	for (let i = 0; i < max; i++) {
		if (await target.evaluate((el) => el === document.activeElement)) return;
		await page.keyboard.press('Tab');
	}
	await expect(target, `Tab reaches ${target}`).toBeFocused();
}

/** Tab into a choice group, then move with the arrow keys until `choice` is checked. */
async function arrowTo(page: Page, group: Locator, choice: Locator) {
	for (let i = 0; i < 60; i++) {
		if (await group.evaluate((el) => el.contains(document.activeElement))) break;
		await page.keyboard.press('Tab');
	}
	if (!(await choice.isChecked())) await page.keyboard.press('Space');
	for (let i = 0; i < 6 && !(await choice.isChecked()); i++) {
		await page.keyboard.press('ArrowRight');
	}
	await expect(choice).toBeChecked();
	await expect(choice).toBeFocused();
}

/** Press `key` on the focused Continue or Skip and land on `to`, ready. */
async function pressOn(page: Page, key: 'Enter' | 'Space', to: string) {
	await page.keyboard.press(key);
	await expect(page).toHaveURL(path(to));
	await stepReady(page, to);
}

/** The step's layout, its screenshot and axe in both themes. */
async function checkStep(page: Page, testInfo: TestInfo, step: string) {
	await expectColumn(page);
	await captureScreen(page, testInfo, `onboarding-desktop-${step}`);
	await auditBothThemes(page, step);
}

/** A question of a step with several (the week's): its layout, its screenshot, axe in both themes. */
async function checkQuestion(page: Page, testInfo: TestInfo, id: string) {
	await expect(page.locator(`.step[data-question="${id}"]`)).toBeVisible();
	await expectColumn(page);
	await captureScreen(page, testInfo, `onboarding-desktop-question-${id}`);
	await auditBothThemes(page, id);
}

/** Continue from the keyboard on a question that is not the step's last: the next one, its title focused. */
async function continueTo(page: Page, id: string) {
	await tabTo(page, next(page));
	await page.keyboard.press('Enter');
	await expect(page.locator(`.step[data-question="${id}"]`)).toBeVisible();
	await expect(page.locator('[data-question-title]')).toBeFocused();
}

test.beforeEach(async () => {
	await resetTrainingProfile();
});

test.afterAll(async () => {
	await resetTrainingProfile();
});

test('welcome to review with the keyboard alone, each step a card with its actions in view', async ({
	page
}, testInfo) => {
	test.setTimeout(240_000);
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/onboarding');
	await stepReady(page, 'welcome');
	await checkStep(page, testInfo, 'welcome');
	await tabTo(page, page.getByRole('textbox', { name: 'What’s your name?' }));
	await page.keyboard.type('Niko');
	await expectUnitsSheet(page, testInfo);
	await tabTo(page, next(page));
	await pressOn(page, 'Enter', 'goals');

	// A general running goal through its form (it brings the specifics step), from the keyboard:
	// the way in, the name, then each line's sheet over the form (Space on a checkbox, typing),
	// Escape back to the line, and Enter on Save goal.
	await checkStep(page, testInfo, 'goals');
	await expectAskedOnce(page);
	await tabTo(page, page.getByTestId('goal-path-general'));
	await page.keyboard.press('Enter');
	const sheet = page.getByTestId('goal-sheet');
	const question = 'What do you want to improve?';
	await expect(sheet.getByRole('heading', { name: question })).toBeVisible();
	await expectDialog(page, sheet, 'the goal form');
	await tabTo(page, sheet.getByRole('textbox', { name: question, exact: true }));
	await page.keyboard.type('Run further');
	const training = sheet.getByTestId('goal-training');
	await tabTo(page, training);
	await page.keyboard.press('Enter');
	const disciplines = page.getByRole('dialog', { name: 'Training', exact: true });
	await expectDialog(page, disciplines, 'Training');
	const running = disciplines.getByRole('checkbox', { name: 'Running', exact: true });
	await tabTo(page, running);
	await page.keyboard.press('Space');
	await expect(running).toBeChecked();
	await page.keyboard.press('Escape');
	await expect(disciplines).toBeHidden();
	await expect(training).toBeFocused();
	await expect(training).toHaveAccessibleName('Training Running');
	for (const [line, label, field, words] of [
		['goal-improve', 'Improve', 'What to improve', 'Aerobic base'],
		['goal-measure', 'Measured by', 'How it’s measured', 'Easy pace drops']
	] as const) {
		const row = sheet.getByTestId(line);
		await tabTo(page, row);
		await page.keyboard.press('Enter');
		const answer = page.getByRole('dialog', { name: label, exact: true });
		await tabTo(page, answer.getByRole('textbox', { name: field, exact: true }));
		await page.keyboard.type(words);
		await page.keyboard.press('Escape');
		await expect(answer).toBeHidden();
		await expect(row).toBeFocused();
		await expect(row).toHaveAccessibleName(`${label} ${words}`);
	}
	await captureScreen(page, testInfo, 'onboarding-desktop-goal-form');
	await auditBothThemes(page, 'the goal form');
	await tabTo(page, sheet.getByTestId('goal-save'));
	await page.keyboard.press('Enter');
	await expect(sheet).toBeHidden();
	await expect(page.getByTestId('goal-row')).toHaveCount(1);
	await expect(page.getByTestId('goal-row')).toHaveAccessibleName('First Run further');
	await tabTo(page, next(page));
	await pressOn(page, 'Enter', 'experience');

	await checkStep(page, testInfo, 'experience');
	// The discipline's row opens its sheet from the keyboard; the level is picked with the arrow
	// keys inside it, and Escape hands the focus back to the row.
	const entry = page.getByTestId('experience-entry');
	await tabTo(page, entry);
	await page.keyboard.press('Enter');
	// The goal ticked Running only, so Running is the one discipline on this step.
	const runningSheet = page.getByRole('dialog', { name: 'Running' });
	const level = runningSheet.getByRole('group', { name: 'Level' });
	await arrowTo(page, level, level.getByRole('radio', { name: /^Novice/ }));
	await page.keyboard.press('Escape');
	await expect(runningSheet).toBeHidden();
	await expect(entry).toBeFocused();
	await expect(entry).toHaveAccessibleName(/^Running\s*Novice/);
	// The focus order follows the layout: the form, then Continue.
	await tabTo(page, next(page));
	await pressOn(page, 'Enter', 'strength');

	await checkStep(page, testInfo, 'strength');
	// The four main lifts, then the skip link, which is the answer "I don't know my numbers": the
	// keyboard reaches it after the lifts and Continue, and Enter stores it and goes on.
	await expect(page.getByTestId('baseline-lift')).toHaveCount(4);
	await tabTo(page, skip(page));
	await pressOn(page, 'Enter', 'specifics');

	await checkStep(page, testInfo, 'specifics');
	// A running goal alone: one question, Running. Easy pace is a row: Enter opens its stepper as the
	// 480 px dialog, at a suggestion (6:00); the arrow keys step it to 5:45 and Use stores it,
	// handing the focus back to the row.
	await expect(page.locator('.step[data-question="running"]')).toBeVisible();
	const pace = page.getByTestId('run-pace');
	await tabTo(page, pace);
	await page.keyboard.press('Enter');
	const paceSheet = page.getByRole('dialog', { name: 'Your easy pace?' });
	await expectDialog(page, paceSheet, 'the number sheet');
	const stepper = paceSheet.getByRole('spinbutton');
	await tabTo(page, stepper);
	await expect(stepper).toHaveValue('6:00');
	for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
	await expect(stepper).toHaveValue('5:45');
	await captureScreen(page, testInfo, 'onboarding-desktop-number-sheet');
	await auditBothThemes(page, 'the number sheet');
	await tabTo(page, paceSheet.getByRole('button', { name: 'Use 5:45 a km', exact: true }));
	await page.keyboard.press('Enter');
	await expect(paceSheet).toBeHidden();
	await expect(pace).toBeFocused();
	await expect(pace).toHaveAccessibleName(/^Easy pace\s*5:45 a km$/);
	// Running's eight lines are taller than the room left: the body scrolls, and the keyboard
	// reaches its end.
	await expectBodyScrolls(page);
	await tabTo(page, next(page));
	await pressOn(page, 'Enter', 'equipment');

	// Moving on keeps the column where it was. Injuries has no skip link (spec Q9): its Continue,
	// with none told, stores none.
	for (const [step, to, control] of [
		['equipment', 'injuries', skip],
		['injuries', 'exercises', next],
		['exercises', 'schedule', skip]
	] as const) {
		await checkStep(page, testInfo, step);
		await tabTo(page, control(page));
		await expectNoShift(page, {
			action: () => pressOn(page, 'Space', to),
			boxes: [column(page)]
		});
	}

	// The week, a question at a time, from the keyboard. Days: Continue waits for a day; Space
	// ticks Monday to Friday, and the button says five.
	await checkStep(page, testInfo, 'schedule');
	await expect(next(page)).toBeDisabled();
	const week = page.getByTestId('available-days');
	for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday']) {
		const box = week.getByRole('checkbox', { name: day, exact: true });
		await tabTo(page, box);
		await page.keyboard.press('Space');
		await expect(box).toBeChecked();
	}
	await expect(next(page)).toHaveText('Five days, continue');
	await checkQuestion(page, testInfo, 'days');
	await continueTo(page, 'length');
	// Session length: the xl stepper, its numeral 112 px in the 480 px column; the arrow keys step
	// it by 5 minutes.
	const minutes = page.getByRole('spinbutton', { name: 'How long is a session?', exact: true });
	expect(await minutes.evaluate((el) => getComputedStyle(el).fontSize)).toBe('112px');
	await tabTo(page, minutes);
	for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowUp');
	await expect(minutes).toHaveValue('75');
	await checkQuestion(page, testInfo, 'length');
	await continueTo(page, 'times');
	const evening = page
		.getByTestId('preferred-times')
		.getByRole('checkbox', { name: 'Evening', exact: true });
	await tabTo(page, evening);
	await page.keyboard.press('Space');
	await expect(evening).toBeChecked();
	await checkQuestion(page, testInfo, 'times');
	await continueTo(page, 'classes');
	await checkQuestion(page, testInfo, 'classes');
	await tabTo(page, next(page));
	await pressOn(page, 'Enter', 'body');

	await checkStep(page, testInfo, 'body');
	await tabTo(page, skip(page));
	await pressOn(page, 'Space', 'review');

	// The review is in the same column: a line per answer, one under another.
	await checkStep(page, testInfo, 'review');
	await expectReviewLines(page);
	const answers = [
		['goals', 'Goals Run further'],
		['experience', 'Training Running'],
		['schedule', 'Week Five days, 75 minutes'],
		['welcome', 'Name Niko · kg, km'],
		['strength', 'Lifts Week one finds them'],
		['running', 'Running Easy 5:45/km'],
		['not-told', 'Not told Where you train, injuries, favourites, body weight']
	] as const;
	await expectReview(page, answers);

	// A line of the review comes back to it, through the week's questions.
	await tabTo(page, reviewRow(page, 'schedule'));
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/onboarding/schedule?then=review');
	await stepReady(page, 'schedule');
	await expectColumn(page);
	for (const id of ['length', 'times', 'classes']) await continueTo(page, id);
	await tabTo(page, next(page));
	await pressOn(page, 'Enter', 'review');
	await expectReview(page, answers);
	// Its seven lines fit the room left: the body does not scroll, and Start coaching is in view.
	expect(
		await form(page).evaluate((el) => el.scrollHeight <= el.clientHeight),
		'the review fits the room left'
	).toBe(true);
	await expectColumn(page);

	await tabTo(page, next(page));
	await page.keyboard.press('Enter');
	await expect(page).toHaveURL('/today');
	expect(errors).toEqual([]);
});

/**
 * The welcome's units from the keyboard: Change opens "Which units?" as the 480 px dialog centred
 * in the window, the pair in use picked; an arrow moves the pick (both units, the line under the
 * name following) and keeps the sheet open; Enter closes it on the focused pair and hands the focus
 * back to Change. It ends on kilograms and kilometres, as it began.
 */
async function expectUnitsSheet(page: Page, testInfo: TestInfo) {
	const change = page.getByTestId('units-change');
	const line = page.getByText(/^I’ll use /);
	await expect(line).toHaveText('I’ll use kilograms and kilometres');
	await tabTo(page, change);
	await page.keyboard.press('Enter');
	const units = page.getByTestId('units-sheet');
	await expect(units).toHaveClass(/\bvisible\b/);
	const panel = units.locator('.sheet').first();
	await expect.poll(() => panel.evaluate((el) => el.getAnimations().length)).toBe(0);
	const [box, dialog] = [await boxOf(panel), await boxOf(units)];
	const width = 30 * (await remPx(page));
	expect(Math.abs(box.width - width), `the units sheet is ${box.width}px wide`).toBeLessThanOrEqual(
		1
	);
	expect(
		Math.abs(box.x + box.width / 2 - (dialog.x + dialog.width / 2)),
		'the units sheet is centred in the window'
	).toBeLessThanOrEqual(2);
	const pairs = units.getByRole('group', { name: 'Which units?' });
	const metric = pairs.getByRole('radio', { name: 'Kilograms and kilometres' });
	await arrowTo(page, pairs, metric);
	await page.keyboard.press('ArrowDown');
	await expect(pairs.getByRole('radio', { name: 'Pounds and miles' })).toBeChecked();
	await expect(units).toHaveClass(/\bvisible\b/);
	await expect(line).toHaveText('I’ll use pounds and miles');
	await page.keyboard.press('ArrowUp');
	await expect(metric).toBeChecked();
	await expect(metric).toBeFocused();
	await captureScreen(page, testInfo, 'onboarding-desktop-units');
	await auditBothThemes(page, 'units sheet');
	await page.keyboard.press('Enter');
	await expect(units).toBeHidden();
	await expect(change).toBeFocused();
	await expect(line).toHaveText('I’ll use kilograms and kilometres');
}

/**
 * The goals step asks its question once: in its title, with its lede under it, not again over the
 * two ways in (Paper, "Goals empty").
 */
async function expectAskedOnce(page: Page) {
	await expect(page.getByText('What are you training for?')).toHaveCount(1);
	await expect(page.getByRole('heading', { name: 'What are you training for?' })).toHaveCount(1);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('What are you training for?');
	await expect(page.getByText('Start with the one that matters most.')).toBeVisible();
	await expect(page.getByTestId('goal-path-event')).toBeVisible();
	await expect(page.getByTestId('goal-path-general')).toBeVisible();
}

/** A sheet from 1024 px: the 480 px dialog, centred in the window, settled. */
async function expectDialog(page: Page, dialog: Locator, label: string) {
	await expect(dialog).toHaveClass(/\bvisible\b/);
	const panel = dialog.locator(':scope > .sheet');
	await expect.poll(() => panel.evaluate((el) => el.getAnimations().length)).toBe(0);
	const [box, frame] = [await boxOf(panel), await boxOf(dialog)];
	const width = 30 * (await remPx(page));
	expect(Math.abs(box.width - width), `${label} is ${box.width}px wide`).toBeLessThanOrEqual(1);
	expect(
		Math.abs(box.x + box.width / 2 - (frame.x + frame.width / 2)),
		`${label} is centred in the window`
	).toBeLessThanOrEqual(2);
}

test('goals: with no goal yet Continue is disabled under the two ways in, in the desk column', async ({
	page
}, testInfo) => {
	await gotoHydrated(page, '/onboarding/goals');
	await stepReady(page, 'goals');
	await expectColumn(page);
	await expectAskedOnce(page);
	await expect(next(page)).toBeDisabled();
	await expect(page.getByRole('alert')).toHaveCount(0);
	await expect(page).toHaveURL('/onboarding/goals');
	await captureScreen(page, testInfo, 'onboarding-desktop-goals-empty');
	await auditBothThemes(page, 'goals, no goal');
});

/** The step's notice is in the column's action row, above Continue, all in view. */
async function expectErrorAboveActions(page: Page) {
	await expectColumn(page);
	await expectInColumn(page, stepError(page), actionRow(page), []);
	const notice = await boxOf(stepError(page));
	const button = await boxOf(next(page));
	expect(notice.y + notice.height, 'the notice is above Continue').toBeLessThanOrEqual(
		button.y + 1
	);
	await expect(stepError(page)).toBeInViewport({ ratio: 1 });
}

test.describe('with the service worker blocked (page.route must see every request)', () => {
	test.use({ serviceWorkers: 'block' });

	test('Continue with no connection: the notice in the column, the step and its answer kept', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, '/onboarding/equipment');
		await stepReady(page, 'equipment');
		// Where: a gym type picked from its list, then Continue, which saves it as it stands.
		const gym = page.getByTestId('gym-type').getByRole('radio', { name: /^Commercial gym/ });
		await gym.check();
		await page.route('**/onboarding/equipment?/save', (route) =>
			route.abort('internetdisconnected')
		);
		await expectStableBoxes(page, [column(page)], async () => {
			await next(page).click();
			await expect(stepError(page)).toHaveText('Can’t reach the server. Check your connection.');
		});
		await expect(page).toHaveURL('/onboarding/equipment');
		await expect(page.locator('.step[data-question="where"]')).toBeVisible();
		await expect(gym).toBeChecked();
		await expect(stepError(page)).toBeFocused();
		await expectErrorAboveActions(page);
		await captureScreen(page, testInfo, 'onboarding-desktop-offline');
		await auditBothThemes(page, 'equipment, offline');
	});
});

/**
 * The review at a desk (board 12, "Onboarding review"): one column of lines, each a link, one
 * under another from the column's left edge, every lead word in a 112 px column.
 */
async function expectReviewLines(page: Page) {
	const lines = await form(page).getByRole('link').all();
	expect(lines.length, 'the review has its lines').toBeGreaterThan(1);
	const first = await boxOf(lines[0]!);
	let bottom = first.y;
	for (const line of lines) {
		const box = await boxOf(line);
		expect(Math.abs(box.x - first.x), 'the lines share one left edge').toBeLessThanOrEqual(1);
		expect(Math.abs(box.width - first.width), 'and one width').toBeLessThanOrEqual(1);
		expect(box.y, 'each under the one before').toBeGreaterThanOrEqual(bottom - 1);
		bottom = box.y + box.height;
		const lead = await boxOf(line.locator('.lead'));
		expect(Math.abs(lead.width - 112), `the lead column is ${lead.width}px`).toBeLessThanOrEqual(1);
	}
}

test('the review: lines in the desk column, the lead column 112 px, each with a hover state', async ({
	page,
	request
}, testInfo) => {
	await profileAction(request, '/onboarding/goals?/saveGoal', strengthGoal);
	await profileAction(request, '/profile/schedule?/save', schedule);
	await gotoHydrated(page, '/onboarding/review');
	await stepReady(page, 'review');
	await expectColumn(page);
	await expectReviewLines(page);
	const line = reviewRow(page, 'goals');
	await expect(line).toHaveAccessibleName('Goals Get stronger');
	const tint = () => line.evaluate((el) => getComputedStyle(el).backgroundColor);
	const resting = await tint();
	await line.hover();
	await expect.poll(tint).not.toBe(resting);
	await captureScreen(page, testInfo, 'onboarding-desktop-review-seeded');
	await auditBothThemes(page, 'review, seeded');
});

test('the review: with no goal and no days a week, both lines red, the lede counting two, the button the goal’s', async ({
	page
}, testInfo) => {
	await gotoHydrated(page, '/onboarding/review');
	await stepReady(page, 'review');
	await expectColumn(page);
	await expect(reviewRow(page, 'goals')).toHaveAccessibleName('Goals Add a goal');
	await expect(reviewRow(page, 'schedule')).toHaveAccessibleName('Week Pick your days');
	for (const key of ['goals', 'schedule']) {
		await expect(reviewRow(page, key), key).toHaveAttribute('data-danger', '');
	}
	await expect(page.getByText('Two things left before I can plan.')).toBeVisible();
	await expect(next(page)).toHaveText('Add a goal');
	await expect(next(page)).toHaveAttribute('href', '/onboarding/goals?then=review');
	await expect(page.getByRole('alert')).toHaveCount(0);
	await captureScreen(page, testInfo, 'onboarding-desktop-review-missing');
	await auditBothThemes(page, 'review, two missing');
});

test('a sub-screen opens at its top, though the body was scrolled down to the row that opens it', async ({
	page,
	request
}) => {
	// Twelve injuries: a list taller than the body's room at 1440 × 900.
	const areas = [
		'neck',
		'shoulder',
		'elbow',
		'wrist_hand',
		'upper_back',
		'lower_back',
		'hip',
		'groin',
		'hamstring',
		'knee',
		'shin_calf',
		'ankle_foot'
	];
	await profileAction(request, '/profile/injuries?/save', {
		injuries: areas.map((bodyArea) => ({
			bodyArea,
			side: null,
			severity: 'mild',
			avoid: [],
			notes: null,
			active: true
		}))
	});
	await gotoHydrated(page, '/onboarding/injuries');
	await stepReady(page, 'injuries');
	const body = form(page);
	const scrollTop = () => body.evaluate((el) => el.scrollTop);
	const last = page.getByTestId('injury').last();
	await last.scrollIntoViewIfNeeded();
	expect(await scrollTop(), 'the body has scrolled down to the last injury').toBeGreaterThan(0);
	await last.click();
	await expect(page.locator('[data-subscreen-title]')).toBeFocused();
	// The injury's screen is taller than the room too: a top of 0 is the reset, not a clamp.
	expect(
		await body.evaluate((el) => el.scrollHeight > el.clientHeight),
		'the injury’s screen scrolls'
	).toBe(true);
	await expect.poll(scrollTop, 'the injury’s screen opens at its top').toBe(0);
	await expectColumn(page);
});

test('Back and Finish later have hover states; a return visit’s resume line sits in the column', async ({
	page
}, testInfo) => {
	await gotoHydrated(page, '/onboarding');
	await stepReady(page, 'welcome');
	await next(page).click();
	await expect(page).toHaveURL('/onboarding/goals');
	await stepReady(page, 'goals');
	for (const link of [back(page), later(page)]) {
		const colour = () => link.evaluate((el) => getComputedStyle(el).color);
		const resting = await colour();
		await link.hover();
		await expect.poll(colour).not.toBe(resting);
	}

	await gotoHydrated(page, '/onboarding');
	await stepReady(page, 'welcome');
	const resume = page.getByTestId('resume-line');
	await expect(resume).toContainText('You stopped at your goals');
	await expectColumn(page);
	await expectInColumn(page, resume, column(page), []);
	// A ghost button: its hover is the text's tone.
	const link = page.getByTestId('resume-link');
	const colour = () => link.evaluate((el) => getComputedStyle(el).color);
	const resting = await colour();
	await link.hover();
	await expect.poll(colour).not.toBe(resting);
	await captureScreen(page, testInfo, 'onboarding-desktop-resume');
});
