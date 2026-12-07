/**
 * Onboarding (/onboarding/[[step]]): a guided setup through the Profile editors, saved as it
 * goes, from a welcome that asks the name alone (its units one line that opens four pairs, stored
 * as Profile stores them), then the goals in order as lines, each added through onboarding's own
 * form and opening its actions (Make it the first goal, Change the details, Delete this goal),
 * Continue disabled until one is open. Experience adds a discipline from its list's last line;
 * strength lists the four main lifts, entered or not, and its skip link is the answer "I don't know
 * my numbers", offered until a lift is in; a lift entered there is Profile's to edit, one looked
 * at and left changes nothing, a saved one cleared is refused rather than set aside, and a skip
 * that cannot save leaves the step as it was. Running and Muay Thai are a question each, a line per
 * number opening the gym's stepper, whose suggestion is stored only by Use and which keeps a number
 * Profile saved off its step, each question with a skip of its own that keeps what a Continue
 * stored (a double tap skips one question), and Muay Thai's skip clears what only Running's
 * Continue carried; a heart rate a Continue stored is cleared on the same visit, and a refused save
 * shows its line, opening its question or closing the races over it; equipment asks Where, then Kit
 * with the gym's usual kit ticked (or asking for a tick where there is none), the home kit and a
 * note, and Where's skip after its Continue keeps no gym type; Profile reads and edits what both
 * stored. The week asks which days (its button says how many, the days a week stored), how long
 * (the xl stepper, centred), when, and the classes (Profile's class screen) and a note; a double
 * tap on Back goes back one question, and Back stores the days ticked; a Continue on Days that
 * cannot save leaves the days a week as stored, and Finish later posts Days as stored without
 * showing it. Injuries has no skip: a line per injury on Profile's injury screen, the add line last
 * ("Add an injury", then "Add another"). The exercises are More and Less lines, each added through
 * Profile's search and taken out by its ×; a refused save closes the search over its reason;
 * Profile reads both. A progress bar marks only completed or skipped steps done, Skip is on
 * optional steps only, Back and Finish later keep a changed step without marking it done, and the
 * review is a line per answer, each a link to its step (and by `?q=` to its question, which saves
 * nothing) that returns to it (Back from there saves too, then returns to the review). Start
 * coaching needs a goal and a schedule: one missing is its line's red line, and the button goes to
 * it, described by the lede that says what is left and taking the focus when Start coaching is
 * refused. A return visit picks up at the furthest step advanced, from
 * /onboarding and from Profile. Serial (one test at a time, after the functional suites): every
 * test starts from a blank training profile, which every browser and worker shares, and the last
 * one leaves it blank again, so later suites find onboarding open. The desktop window's layout is
 * onboarding-desktop.serial.e2e.ts.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { expectNoShift } from './desktop';
import {
	answerWeek,
	captureScreen,
	describeClass,
	gotoHydrated,
	openSheet,
	pick,
	profileAction,
	query,
	resetTrainingProfile,
	SAME_ORIGIN,
	scheduleDays,
	setLevel,
	toastWith,
	trackConsoleErrors
} from './support';

const CLIENT = path.resolve(import.meta.dirname, '../.svelte-kit/output/client');

/** The URL pattern of a module's chunk in the build under test, from Vite's manifest. */
function chunkOf(source: string): string {
	const manifest = JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8')) as Record<
		string,
		{ file: string } | undefined
	>;
	const chunk = manifest[source];
	if (!chunk) throw new Error(`${source} is not in the build under test`);
	return `**/${chunk.file}`;
}

/** The step's editor has loaded in place of its skeleton: Continue and Skip work from here. */
async function stepReady(page: Page, step: string) {
	await expect(page.locator(`.step[data-step="${step}"]`)).toBeVisible();
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
}

const progress = (page: Page) => page.getByRole('progressbar', { name: 'Setup progress' });
const segments = (page: Page) => page.getByTestId('step-progress').locator('.segment');
const doneSteps = (page: Page) =>
	page
		.getByTestId('step-progress')
		.locator('.segment[data-done="true"]')
		.evaluateAll((els) => els.map((el) => el.getAttribute('data-step')));
const next = (page: Page) => page.getByTestId('step-continue');
const skip = (page: Page) => page.getByTestId('step-skip');

/** Continue (or Skip) and land on the next step, ready. */
async function moveOn(page: Page, button: 'continue' | 'skip', to: string) {
	await (button === 'continue' ? next(page) : skip(page)).click();
	await expect(page).toHaveURL(to === 'welcome' ? '/onboarding' : `/onboarding/${to}`);
	await stepReady(page, to);
}

/** The step shows its question `id` (a step with several asks them one at a time). */
async function questionShown(page: Page, id: string) {
	await expect(page.locator(`.step[data-question="${id}"]`)).toBeVisible();
}

/** Moved on to the step's question `id`: shown, with its title focused (spec §3.7). */
async function nextQuestion(page: Page, id: string) {
	await questionShown(page, id);
	await expect(page.locator('[data-question-title]')).toBeFocused();
}

/** The equipment step's Where: one gym type picked from its list. */
async function whereYouTrain(page: Page, gym: RegExp) {
	await questionShown(page, 'where');
	const choice = page.getByTestId('gym-type').getByRole('radio', { name: gym });
	await choice.check();
	await expect(choice).toBeChecked();
}

async function audit(page: Page) {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
}

async function auditBothThemes(page: Page, label: string) {
	expect(await audit(page), `${label} (dark)`).toEqual([]);
	await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
	await page.waitForTimeout(400);
	expect(await audit(page), `${label} (light)`).toEqual([]);
	await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
}

/**
 * A line of the goal form opens its sheet, titled with the line's word: the sheet. By the whole
 * title, which is also a word of the form's own ("Improve" in "What do you want to improve?").
 */
async function openLine(sheet: Locator, page: Page, label: string): Promise<Locator> {
	await sheet.getByRole('button', { name: new RegExp(`^\\s*${label} `) }).click();
	const line = page.getByRole('dialog', { name: label, exact: true });
	await expect(line).toBeVisible();
	return line;
}

/** A line of the goal form: open its sheet, answer it, and close it with Escape. */
async function answerLine(
	sheet: Locator,
	page: Page,
	label: string,
	answer: (line: Locator) => Promise<unknown>
) {
	const line = await openLine(sheet, page, label);
	await answer(line);
	await page.keyboard.press('Escape');
	await expect(line).toBeHidden();
}

/**
 * Add an event goal as a thumb does: its way in (through "Add another goal" once there is a goal),
 * then the form's name and its lines: Training, When, and Type by its suggestion.
 */
async function addGoal(
	page: Page,
	goal: { title: string; discipline: string; event: string; date: string }
) {
	const more = page.getByTestId('add-goal');
	if (await more.isVisible()) {
		await more.click();
		await page
			.getByRole('dialog', { name: 'What kind of goal?' })
			.getByTestId('goal-path-event')
			.click();
	} else {
		await page.getByTestId('goal-path-event').click();
	}
	const sheet = page.getByTestId('goal-sheet');
	await expect(sheet.getByRole('heading', { name: 'What’s the event?' })).toBeVisible();
	await sheet.getByRole('textbox', { name: 'What’s the event?', exact: true }).fill(goal.title);
	await answerLine(sheet, page, 'Training', (line) =>
		line.getByRole('checkbox', { name: goal.discipline, exact: true }).check()
	);
	await answerLine(sheet, page, 'When', (line) => line.getByLabel('Event date').fill(goal.date));
	// A suggested event fills Type and closes its sheet.
	const type = await openLine(sheet, page, 'Type');
	await type.getByRole('button', { name: goal.event, exact: true }).click();
	await expect(type).toBeHidden();
	await expect(sheet.getByTestId('goal-type')).toHaveAccessibleName(`Type ${goal.event}`);
	await sheet.getByTestId('goal-save').click();
	await expect(sheet).toBeHidden();
}

/** The review's lines, in order, by key (`review-{key}`). */
const reviewKeys = (page: Page) =>
	page
		.getByTestId('section-editor')
		.locator('[data-testid^="review-"]')
		.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!.slice('review-'.length)));
/** One line of the review: a link, named by its lead word and its answer ("Week Four days…"). */
const reviewRow = (page: Page, key: string) => page.getByTestId(`review-${key}`);
/** Three days a week on Monday, Wednesday and Friday, as Profile saves a schedule. */
const schedule = {
	daysPerWeek: 3,
	availableDays: ['mon', 'wed', 'fri'],
	preferredTimes: [],
	commitments: []
};

const strengthGoal = {
	kind: 'general',
	title: 'Get stronger',
	disciplines: ['strength'],
	focus: 'Squat and deadlift',
	measure: 'Top sets at RPE 8 go up'
};

test.beforeEach(async () => {
	await resetTrainingProfile();
});

test.afterAll(async () => {
	await resetTrainingProfile();
});

test('a fight and a marathon, every 1RM blank: set up step by step, stored, and Today after', async ({
	page
}, testInfo) => {
	test.setTimeout(120_000);
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/onboarding');
	await stepReady(page, 'welcome');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('What’s your name?');
	// A first visit has no resume line: there is nothing to pick up yet.
	await expect(page.getByTestId('resume-line')).toHaveCount(0);
	await expect(skip(page)).toHaveCount(0);
	await captureScreen(page, testInfo, 'onboarding-welcome');
	await page.getByRole('textbox', { name: 'What’s your name?' }).fill('Niko');
	// Kilograms and kilometres until changed: the units sheet has them picked, and a tap on them
	// closes it.
	await page.getByTestId('units-change').click();
	const unitsSheet = page.getByTestId('units-sheet');
	const metric = unitsSheet.getByRole('radio', { name: 'Kilograms and kilometres' });
	await expect(metric).toBeChecked();
	await captureScreen(page, testInfo, 'onboarding-units');
	await metric.click();
	await expect(unitsSheet).toBeHidden();
	await moveOn(page, 'continue', 'goals');

	await expect(skip(page)).toHaveCount(0);
	// No goal yet: two ways in, and Continue waits for a goal.
	await expect(next(page)).toBeDisabled();
	await captureScreen(page, testInfo, 'onboarding-goals');
	await addGoal(page, {
		title: 'First Muay Thai fight',
		discipline: 'Muay Thai',
		event: 'Muay Thai fight',
		date: '2027-03-14'
	});
	await expect(next(page)).toBeEnabled();
	await addGoal(page, {
		title: 'Valencia marathon',
		discipline: 'Half / marathon',
		event: 'Marathon',
		date: '2027-12-05'
	});
	// In the order added: the first leads, the next follows.
	const goals = page.getByTestId('goal-row');
	await expect(goals).toHaveCount(2);
	await expect(goals.nth(0)).toHaveAccessibleName('First First Muay Thai fight');
	await expect(goals.nth(1)).toHaveAccessibleName('Then Valencia marathon');
	await expect(page.getByText('When two compete, I plan around the first.')).toBeVisible();
	await captureScreen(page, testInfo, 'onboarding-goals-ranked');
	await moveOn(page, 'continue', 'experience');

	await expect(skip(page)).toHaveCount(0);
	const entries = page.getByTestId('experience-entry');
	await expect(entries).toHaveCount(2);
	for (const entry of await entries.all()) {
		await setLevel(page, entry, 'Novice');
	}
	await captureScreen(page, testInfo, 'onboarding-experience');
	await moveOn(page, 'continue', 'strength');

	// Every 1RM blank: the four main lifts wait for an answer, and the skip link is the answer "I
	// don't know my numbers" (stored below, the step completed, not skipped).
	await expect(page.getByTestId('baseline-lift')).toHaveCount(4);
	await captureScreen(page, testInfo, 'onboarding-strength');
	await moveOn(page, 'skip', 'specifics');

	// Running and Muay Thai goals bring the specifics step, a question each: a line per number, each
	// opening the gym's stepper. The easy pace typed as the stepper shows it, then Use.
	await questionShown(page, 'running');
	const pace = page.getByTestId('run-pace');
	await expect(pace).toHaveAccessibleName(/^Easy pace\s*Add$/);
	await pace.click();
	const paceSheet = page.getByRole('dialog', { name: 'Your easy pace?' });
	await paceSheet.getByRole('spinbutton').fill('5:45');
	await paceSheet.getByRole('button', { name: 'Use 5:45 a km', exact: true }).click();
	await expect(paceSheet).toBeHidden();
	await expect(pace).toHaveAccessibleName(/^Easy pace\s*5:45 a km$/);
	await captureScreen(page, testInfo, 'onboarding-specifics');
	// No empty profile has this step, so a11y-suite.ts cannot reach it: audited here, both themes.
	await auditBothThemes(page, 'running');
	await next(page).click();
	// Saved as it stands, and the next question of the same step: the sessions typed as three.
	await nextQuestion(page, 'muay-thai');
	await expect(page).toHaveURL('/onboarding/specifics');
	const sessions = page.getByTestId('mt-sessions');
	await sessions.click();
	const sessionsSheet = page.getByRole('dialog', { name: 'How many sessions a week?' });
	await sessionsSheet.getByRole('spinbutton').fill('3');
	await sessionsSheet.getByRole('button', { name: 'Use 3', exact: true }).click();
	await expect(sessionsSheet).toBeHidden();
	await expect(sessions).toHaveAccessibleName(/^Sessions a week\s*3$/);
	await captureScreen(page, testInfo, 'onboarding-specifics-muay-thai');
	await auditBothThemes(page, 'Muay Thai');
	await moveOn(page, 'continue', 'equipment');

	await captureScreen(page, testInfo, 'onboarding-equipment');
	await moveOn(page, 'skip', 'injuries');
	// Injuries has no skip link (spec Q9): with none told, Continue stores none and the step is
	// done. The exercises' skip says what happens instead.
	await expect(skip(page)).toHaveCount(0);
	await expect(page.getByTestId('add-injury')).toHaveText('Add an injury');
	await captureScreen(page, testInfo, 'onboarding-injuries');
	await moveOn(page, 'continue', 'exercises');
	await expect(skip(page)).toHaveText('Skip, no strong feelings');
	await captureScreen(page, testInfo, 'onboarding-exercises');
	await moveOn(page, 'skip', 'schedule');

	// The week, a question at a time: the four days ticked are the days a week (spec Q2).
	await expect(skip(page)).toHaveCount(0);
	await answerWeek(page, { days: ['Monday', 'Tuesday', 'Thursday', 'Saturday'] });
	await captureScreen(page, testInfo, 'onboarding-schedule');
	await moveOn(page, 'continue', 'body');
	await expect(skip(page)).toHaveText('Skip, plan without it');
	await captureScreen(page, testInfo, 'onboarding-body');
	await moveOn(page, 'skip', 'review');

	// Every answer at a glance, a line each: Goals, Training and Week first (Where is not told),
	// then the rest in step order, and Not told: the steps skipped, and injuries, which has no
	// skip, with none stored (spec Q9).
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Is this right?');
	await expect(page.getByText('I’ll plan week one from this.')).toBeVisible();
	expect(await reviewKeys(page)).toEqual([
		'goals',
		'experience',
		'schedule',
		'welcome',
		'strength',
		'running',
		'muay-thai',
		'not-told'
	]);
	for (const [key, name] of [
		['goals', 'Goals First Muay Thai fight, then Valencia marathon'],
		// In the catalogue's order, whenever each was saved: the services sort experience into it
		// (toExperienceList), and the line keeps their order.
		['experience', 'Training Half / marathon, Muay Thai'],
		['schedule', 'Week Four days, about an hour'],
		['welcome', 'Name Niko · kg, km'],
		['strength', 'Lifts Week one finds them'],
		['running', 'Running Easy 5:45/km'],
		['muay-thai', 'Muay Thai 3 sessions a week'],
		['not-told', 'Not told Where you train, injuries, favourites, body weight']
	] as const) {
		await expect(reviewRow(page, key), key).toHaveAccessibleName(name);
	}
	// Each line opens its step, and Running's and Muay Thai's their own question, to come back.
	await expect(reviewRow(page, 'schedule')).toHaveAttribute(
		'href',
		'/onboarding/schedule?then=review'
	);
	await expect(reviewRow(page, 'muay-thai')).toHaveAttribute(
		'href',
		'/onboarding/specifics?then=review&q=muay-thai'
	);
	await expect(reviewRow(page, 'not-told')).toHaveAttribute(
		'href',
		'/onboarding/equipment?then=review'
	);
	await expect(next(page)).toHaveText('Start coaching');
	await expect(page.getByRole('alert')).toHaveCount(0);
	await captureScreen(page, testInfo, 'onboarding-review');
	expect(await audit(page)).toEqual([]);
	await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
	await page.waitForTimeout(400);
	expect(await audit(page)).toEqual([]);
	await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
	await next(page).click();
	await expect(page).toHaveURL('/today');

	await page.reload();
	await expect(page).toHaveURL('/today');
	expect(
		await query(
			`select name, weight_unit, distance_unit, baselines_unknown, onboarding_skipped,
			        onboarding_completed_at is not null as completed
			   from athlete_profiles`
		)
	).toEqual([
		{
			name: 'Niko',
			weight_unit: 'kg',
			distance_unit: 'km',
			baselines_unknown: true,
			onboarding_skipped: ['equipment', 'exercises', 'body'],
			completed: true
		}
	]);
	expect(await query('select count(*)::int as lifts from strength_baselines')).toEqual([
		{ lifts: 0 }
	]);
	expect(await query('select title, priority from training_goals order by priority')).toEqual([
		{ title: 'First Muay Thai fight', priority: 1 },
		{ title: 'Valencia marathon', priority: 2 }
	]);
	expect(await query('select days_per_week from schedules')).toEqual([{ days_per_week: 4 }]);
	expect(await query('select unit, easy_pace_seconds from running_profiles')).toEqual([
		{ unit: 'km', easy_pace_seconds: 345 }
	]);
	expect(await query('select sessions_per_week::float8 as n from muay_thai_profiles')).toEqual([
		{ n: 3 }
	]);

	// Finished: onboarding sends the owner to Today.
	await page.goto('/onboarding/goals');
	await expect(page).toHaveURL('/today');
	// …and Profile has nothing left to continue.
	await gotoHydrated(page, '/profile');
	await expect(page.getByTestId('section-goals')).toBeVisible();
	await expect(page.getByTestId('continue-setup')).toHaveCount(0);
	expect(errors).toEqual([]);
});

test('stopped at schedule: a new browser context picks up there, from /onboarding and from Profile', async ({
	browser,
	context,
	page,
	request
}, testInfo) => {
	test.setTimeout(90_000);
	await profileAction(request, '/onboarding/goals?/saveGoal', strengthGoal);
	await gotoHydrated(page, '/onboarding');
	await stepReady(page, 'welcome');
	await page.getByRole('textbox', { name: 'What’s your name?' }).fill('Niko');
	await moveOn(page, 'continue', 'goals');
	await moveOn(page, 'continue', 'experience');
	await setLevel(page, page.getByTestId('experience-entry'), 'Novice');
	await moveOn(page, 'continue', 'strength');
	await moveOn(page, 'skip', 'equipment');
	await moveOn(page, 'skip', 'injuries');
	await moveOn(page, 'continue', 'exercises');
	await moveOn(page, 'skip', 'schedule');

	// The owner closes the app here; later, a new browser context with the same sign-in.
	const storageState = await context.storageState();
	await context.close();
	const { defaultBrowserType: _engine, ...phone } = devices['iPhone 15 Pro'];
	const later = await browser.newContext({ ...phone, storageState });
	try {
		const again = await later.newPage();
		const errors = trackConsoleErrors(again);
		await gotoHydrated(again, '/onboarding');
		await stepReady(again, 'welcome');
		await expect(again.getByRole('heading', { level: 1 })).toHaveText('What’s your name?');
		await expect(again.getByTestId('resume-line')).toContainText('You stopped at your week');
		await expect(next(again)).toHaveText('Continue');
		// The answers so far are kept: the name, as the welcome's own field shows it.
		await expect(again.getByRole('textbox', { name: 'What’s your name?' })).toHaveValue('Niko');
		expect(await audit(again)).toEqual([]);
		await again.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
		await again.waitForTimeout(400);
		expect(await audit(again)).toEqual([]);
		await again.evaluate(() => document.documentElement.removeAttribute('data-theme'));
		await captureScreen(again, testInfo, 'onboarding-resume');

		await again.getByTestId('resume-link').click();
		await expect(again).toHaveURL('/onboarding/schedule');
		await stepReady(again, 'schedule');
		expect(await doneSteps(again)).toEqual([
			'welcome',
			'goals',
			'experience',
			'strength',
			'equipment',
			'injuries',
			'exercises'
		]);

		// Profile links to the same step, above its list, while setup is unfinished.
		await gotoHydrated(again, '/profile');
		const row = again.getByTestId('continue-setup');
		await expect(row).toContainText('Finish setting up');
		await expect(row).toContainText('Stopped at Schedule');
		await expect(row).toHaveAttribute('href', '/onboarding/schedule');
		await row.click();
		await expect(again).toHaveURL('/onboarding/schedule');
		await stepReady(again, 'schedule');
		expect(errors).toEqual([]);
	} finally {
		await later.close();
	}
});

test('a profile never set up: Profile’s row starts at the welcome', async ({ page }) => {
	await gotoHydrated(page, '/profile');
	const row = page.getByTestId('continue-setup');
	await expect(row).toHaveText('Finish setting up');
	await expect(row).toHaveAttribute('href', '/onboarding');
	await row.click();
	await expect(page).toHaveURL('/onboarding');
	await stepReady(page, 'welcome');
	await expect(page.getByTestId('resume-line')).toHaveCount(0);
});

test('the welcome asks the name alone; a tap on one of four unit pairs picks both, stored as Profile stores them', async ({
	page
}) => {
	const errors = trackConsoleErrors(page);
	// A saved time zone, which the step must keep: it sends none, as Profile's editor does.
	await query(
		`insert into athlete_profiles (owner_id, name, time_zone)
		 select id, display_name, 'America/Los_Angeles' from owners`
	);
	await gotoHydrated(page, '/onboarding');
	await stepReady(page, 'welcome');
	const name = page.getByRole('textbox', { name: 'What’s your name?' });
	await expect(name).toHaveValue('Niko Cruz');
	const line = page.getByText(/^I’ll use /);
	await expect(line).toHaveText('I’ll use kilograms and kilometres');

	// An empty name is refused on its own field, which takes the focus; the step stays.
	await name.fill('   ');
	await next(page).click();
	await expect(
		page.getByRole('alert').filter({ hasText: 'Tell your coach what to call you' })
	).toBeVisible();
	await expect(name).toHaveAttribute('aria-invalid', 'true');
	await expect(name).toBeFocused();
	await expect(page).toHaveURL('/onboarding');

	// "Which units?": four sentences, the pair in use picked.
	await name.fill('Niko');
	const change = page.getByTestId('units-change');
	await expect(change).toHaveAccessibleName('Change units');
	// From the keyboard, so every engine has Change focused (WebKit focuses no button on a click).
	await change.focus();
	await page.keyboard.press('Enter');
	const sheet = page.getByRole('dialog', { name: 'Which units?' });
	await expect(sheet).toHaveClass(/\bvisible\b/);
	await expect
		.poll(() =>
			sheet
				.locator('.sheet')
				.first()
				.evaluate((el) => el.getAnimations().length)
		)
		.toBe(0);
	const pairs = sheet.getByRole('radio');
	await expect(pairs).toHaveCount(4);
	const words = [
		'Kilograms and kilometres',
		'Pounds and miles',
		'Kilograms and miles',
		'Pounds and kilometres'
	];
	for (const [i, pair] of words.entries()) {
		await expect(pairs.nth(i)).toHaveAccessibleName(pair);
	}
	await expect(sheet.getByRole('radio', { name: 'Kilograms and kilometres' })).toBeChecked();
	expect(await audit(page)).toEqual([]);
	await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
	await page.waitForTimeout(400);
	expect(await audit(page)).toEqual([]);
	await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));

	// A tap picks both units and closes the sheet, handing the focus back to Change; the step's
	// Continue stores them.
	await sheet.getByRole('radio', { name: 'Pounds and kilometres' }).click();
	await expect(sheet).toBeHidden();
	await expect(change).toBeFocused();
	await expect(line).toHaveText('I’ll use pounds and kilometres');
	expect(await query('select weight_unit, distance_unit from athlete_profiles')).toEqual([
		{ weight_unit: 'kg', distance_unit: 'km' }
	]);
	await moveOn(page, 'continue', 'goals');
	expect(
		await query('select name, weight_unit, distance_unit, time_zone from athlete_profiles')
	).toEqual([
		{ name: 'Niko', weight_unit: 'lb', distance_unit: 'km', time_zone: 'America/Los_Angeles' }
	]);

	// The device follows, and Profile → Name and units reads the same choice in its two lists.
	await gotoHydrated(page, '/profile/appearance');
	for (const [group, unit] of [
		['Weights on this device', 'Pounds'],
		['Distances on this device', 'Kilometres']
	] as const) {
		await expect(
			page.getByRole('group', { name: group, exact: true }).getByRole('radio', { name: unit })
		).toBeChecked();
	}
	await gotoHydrated(page, '/profile/basics');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	for (const [group, unit] of [
		['Weights in', 'Pounds'],
		['Distances in', 'Kilometres']
	] as const) {
		await expect(
			page.getByRole('group', { name: group, exact: true }).getByRole('radio', { name: unit })
		).toBeChecked();
	}
	// Back at the welcome, the line says the pair stored.
	await gotoHydrated(page, '/onboarding');
	await stepReady(page, 'welcome');
	await expect(line).toHaveText('I’ll use pounds and kilometres');
	expect(errors).toEqual([]);
});

test('the progress bar marks only finished steps, and required steps have no Skip', async ({
	page
}) => {
	await gotoHydrated(page, '/onboarding/strength');
	await stepReady(page, 'strength');
	// No goal yet: no running or Muay Thai, so no specifics step; the review has no segment.
	await expect(segments(page)).toHaveCount(9);
	await expect(progress(page)).toHaveAttribute('aria-valuenow', '4');
	await expect(progress(page)).toHaveAttribute('aria-valuetext', 'Step 4 of 9: Strength baselines');
	// Steps before this one were never answered: none is done.
	expect(await doneSteps(page)).toEqual([]);
	await moveOn(page, 'skip', 'equipment');
	await expect(progress(page)).toHaveAttribute('aria-valuenow', '5');
	expect(await doneSteps(page)).toEqual(['strength']);
	// Where, then Kit: one segment, and the step is done only once its last question goes on.
	await next(page).click();
	await nextQuestion(page, 'kit');
	await expect(progress(page)).toHaveAttribute('aria-valuenow', '5');
	expect(await doneSteps(page)).toEqual(['strength']);
	await moveOn(page, 'continue', 'injuries');
	expect(await doneSteps(page)).toEqual(['strength', 'equipment']);

	// Back is a plain link to the step before, which stays done.
	await page.getByTestId('step-back').click();
	await expect(page).toHaveURL('/onboarding/equipment');
	await stepReady(page, 'equipment');
	expect(await doneSteps(page)).toEqual(['strength', 'equipment']);

	for (const step of ['welcome', 'goals', 'experience', 'schedule', 'review']) {
		await gotoHydrated(page, step === 'welcome' ? '/onboarding' : `/onboarding/${step}`);
		await stepReady(page, step);
		// Goals' Continue waits for a goal, and the week's for a day ticked: there is none yet.
		if (step === 'goals' || step === 'schedule') await expect(next(page), step).toBeDisabled();
		else await expect(next(page), step).toBeEnabled();
		await expect(skip(page), step).toHaveCount(0);
	}
	await expect(skip(page)).toHaveCount(0);
	// The review has no segment: every segment is done or ahead, and the bar says so.
	await expect(progress(page)).toHaveAttribute('aria-valuenow', '9');
	await expect(progress(page)).toHaveAttribute('aria-valuetext', 'Review');
});

test('goals: Continue waits for a goal; a crafted Continue is refused and says why, a crafted Skip changes nothing', async ({
	page,
	request
}) => {
	await gotoHydrated(page, '/onboarding/goals');
	await stepReady(page, 'goals');
	// The question is asked once, by the step's title; its lede says where to start (Paper, "Goals
	// empty"), and the body is the two ways in.
	await expect(page.getByText('What are you training for?')).toHaveCount(1);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('What are you training for?');
	await expect(page.getByText('Start with the one that matters most.')).toBeVisible();
	await expect(page.getByTestId('goal-path-event')).toHaveAccessibleName(
		'An event with a date Race, meet, fight'
	);
	await expect(page.getByTestId('goal-path-general')).toHaveAccessibleName(
		'Something to improve Stronger, faster'
	);
	await expect(page.getByTestId('goal-path-several')).toHaveCount(0);
	await expect(next(page)).toBeDisabled();
	await expect(page).toHaveURL('/onboarding/goals');

	// The server's check stays behind the disabled button.
	const progress =
		'select onboarding_step, onboarding_completed, onboarding_skipped from athlete_profiles';
	const before = await query(progress);
	const post = (action: string) =>
		request.post(`/onboarding/goals?/${action}`, {
			headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
			multipart: { payload: '[]' }
		});
	const save = await post('save');
	expect(save.status()).toBe(400);
	expect(await save.json()).toMatchObject({ type: 'failure', status: 400 });
	expect(JSON.stringify(await (await post('save')).json())).toContain(
		'Add at least one goal to continue.'
	);
	const crafted = await post('skip');
	expect(crafted.status()).toBe(400);
	expect(await crafted.json()).toMatchObject({ type: 'failure', status: 400 });
	expect(await query(progress)).toEqual(before);
});

test('goals in order: a goal opens its actions; Make it the first goal stores the order and says so; Delete this goal asks once', async ({
	page,
	request
}, testInfo) => {
	const errors = trackConsoleErrors(page);
	// Three goals, two of them of the same name: each is a line of its own.
	for (const title of ['Get stronger', 'Run a half', 'Get stronger']) {
		await profileAction(request, '/onboarding/goals?/saveGoal', { ...strengthGoal, title });
	}
	const [a, b, c] = (
		await query<{ id: string }>('select id from training_goals order by priority')
	).map((g) => g.id);
	const ranking = async () =>
		(await query<{ id: string }>('select id from training_goals order by priority')).map(
			(g) => g.id
		);
	await gotoHydrated(page, '/onboarding/goals');
	await stepReady(page, 'goals');
	await expect(page.getByText('When two compete, I plan around the first.')).toBeVisible();
	const rows = page.getByTestId('goal-row');
	await expect(rows).toHaveCount(3);
	for (const [i, name] of [
		'First Get stronger',
		'Then Run a half',
		'Then Get stronger'
	].entries()) {
		await expect(rows.nth(i)).toHaveAccessibleName(name);
		await expect(rows.nth(i)).toHaveAccessibleDescription(`Priority ${i + 1} of 3`);
	}
	await expect(page.getByTestId('add-goal')).toHaveAccessibleName('Add another goal');
	await expect(next(page)).toBeEnabled();
	await auditBothThemes(page, 'goals in order');

	// The first goal's actions: no Make it the first goal, and no status in onboarding.
	const actions = page.getByTestId('goal-actions');
	await rows.nth(0).click();
	await expect(actions.getByRole('heading', { name: 'Get stronger' })).toBeVisible();
	await expect(actions.getByTestId('goal-make-first')).toHaveCount(0);
	await expect(actions.getByTestId('goal-details')).toHaveAccessibleName('Change the details');
	await expect(actions.getByTestId('goal-delete')).toHaveAccessibleName('Delete this goal');
	for (const status of ['goal-done', 'goal-pause', 'goal-drop']) {
		await expect(actions.getByTestId(status)).toHaveCount(0);
	}
	await page.keyboard.press('Escape');
	await expect(actions).toBeHidden();

	// From the keyboard: the last goal's line, then Make it the first goal. The move is said, the
	// focus stays with the goal, now at the top, and the order is stored.
	await rows.nth(2).focus();
	await page.keyboard.press('Enter');
	const first = actions.getByTestId('goal-make-first');
	await expect(first).toHaveAccessibleName('Make it the first goal');
	// Audited once the sheet has risen: axe samples colours mid-way through a transition.
	await expect
		.poll(() => actions.locator(':scope > .sheet').evaluate((el) => el.getAnimations().length))
		.toBe(0);
	await captureScreen(page, testInfo, 'onboarding-goal-actions');
	await auditBothThemes(page, 'a goal’s actions');
	await first.focus();
	await page.keyboard.press('Enter');
	await expect(actions).toBeHidden();
	await expect(page.getByTestId('goal-order-status')).toHaveText(
		'Get stronger is now priority 1 of 3'
	);
	await expect(rows.nth(0)).toHaveAccessibleName('First Get stronger');
	await expect(page.locator(`[data-goal="${c}"]`).getByTestId('goal-row')).toBeFocused();
	await expect.poll(ranking).toEqual([c, a, b]);

	// Delete this goal asks once, in the same sheet; Keep it goes back, and Delete for good deletes.
	await rows.nth(1).click();
	await actions.getByTestId('goal-delete').click();
	await expect(actions.getByRole('heading', { name: 'Delete this goal?' })).toBeVisible();
	await expect(actions).toContainText('It can’t be undone.');
	await actions.getByTestId('goal-delete-keep').click();
	await expect(actions.getByTestId('goal-delete')).toBeFocused();
	await actions.getByTestId('goal-delete').click();
	await actions.getByTestId('goal-delete-confirm').click();
	await expect(actions).toBeHidden();
	await expect(toastWith(page, 'Goal deleted')).toBeVisible();
	await expect(rows).toHaveCount(2);
	expect(await ranking()).toEqual([c, b]);

	// Change the details opens onboarding's form for the goal, its kind kept: a general goal's lines.
	await rows.nth(1).click();
	await actions.getByTestId('goal-details').click();
	await expect(actions).toBeHidden();
	const sheet = page.getByTestId('goal-sheet');
	await expect(sheet.getByRole('heading', { name: 'What do you want to improve?' })).toBeVisible();
	await expect(sheet.getByRole('textbox', { name: 'What do you want to improve?' })).toHaveValue(
		'Run a half'
	);
	await expect(sheet.getByTestId('goal-training')).toHaveAccessibleName('Training Strength');
	await expect(sheet.getByTestId('goal-improve')).toHaveAccessibleName(
		'Improve Squat and deadlift'
	);
	await expect(sheet.getByTestId('goal-measure')).toHaveAccessibleName(
		'Measured by Top sets at RPE 8 go up'
	);
	await expect(sheet.getByTestId('goal-by')).toHaveAccessibleName('By when Add');
	await expect(sheet.getByTestId('goal-when')).toHaveCount(0);
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	expect(errors).toEqual([]);
});

test('the goal form: an unanswered line says so in place, and the goal saves once each is answered', async ({
	page
}, testInfo) => {
	await gotoHydrated(page, '/onboarding/goals');
	await stepReady(page, 'goals');
	await page.getByTestId('goal-path-general').click();
	const sheet = page.getByTestId('goal-sheet');
	const name = sheet.getByRole('textbox', { name: 'What do you want to improve?', exact: true });
	await expect(name).toBeVisible();
	// Its kind is the way in's: a general goal's lines, nothing to switch.
	await expect(sheet.getByRole('radio')).toHaveCount(0);
	for (const [line, words] of [
		['goal-training', 'Training Add'],
		['goal-improve', 'Improve Add'],
		['goal-measure', 'Measured by Add'],
		['goal-by', 'By when Add']
	] as const) {
		await expect(sheet.getByTestId(line)).toHaveAccessibleName(words);
	}

	// Saved blank: nothing is stored; the name's field and each line it needs say so.
	await sheet.getByTestId('goal-save').click();
	await expect(name).toHaveAttribute('aria-invalid', 'true');
	await expect(name).toBeFocused();
	for (const line of ['goal-training', 'goal-improve', 'goal-measure']) {
		await expect(sheet.getByTestId(line)).toHaveAttribute('aria-invalid', 'true');
	}
	await expect(sheet.getByTestId('goal-improve')).toHaveAccessibleName('Improve Needs an answer');
	await expect(sheet.getByTestId('goal-improve')).toHaveAccessibleDescription(
		'What do you want to improve?'
	);
	await expect(sheet.getByTestId('goal-by')).not.toHaveAttribute('aria-invalid', 'true');
	await expect(sheet.getByTestId('goal-sheet-error')).toHaveCount(0);
	expect(await query('select id from training_goals')).toEqual([]);
	await captureScreen(page, testInfo, 'onboarding-goal-form-errors');
	await auditBothThemes(page, 'the goal form, refused');

	await name.fill('Deadlift 200 kg');
	await answerLine(sheet, page, 'Training', (line) =>
		line.getByRole('checkbox', { name: 'Strength', exact: true }).check()
	);
	await answerLine(sheet, page, 'Improve', (line) =>
		line.getByRole('textbox', { name: 'What to improve', exact: true }).fill('Deadlift strength')
	);
	await answerLine(sheet, page, 'Measured by', (line) =>
		line.getByRole('textbox', { name: 'How it’s measured', exact: true }).fill('e1RM trend')
	);
	await expect(sheet.getByTestId('goal-improve')).toHaveAccessibleName('Improve Deadlift strength');
	await sheet.getByTestId('goal-save').click();
	await expect(sheet).toBeHidden();
	await expect(toastWith(page, 'Goal saved')).toBeVisible();
	await expect(page.getByTestId('goal-row')).toHaveAccessibleName('First Deadlift 200 kg');
	expect(
		await query(
			'select kind, title, disciplines, focus, measure, target_date, priority from training_goals'
		)
	).toEqual([
		{
			kind: 'general',
			title: 'Deadlift 200 kg',
			disciplines: ['strength'],
			focus: 'Deadlift strength',
			measure: 'e1RM trend',
			target_date: null,
			priority: 1
		}
	]);
	expect(await query('select source from training_goal_events')).toEqual([
		{ source: 'onboarding' }
	]);
});

test('strength goals only: no specifics step, and its URL goes on to the next step', async ({
	page,
	request
}) => {
	await profileAction(request, '/onboarding/goals?/saveGoal', strengthGoal);
	expect(await query('select source from training_goal_events')).toEqual([
		{ source: 'onboarding' }
	]);
	await gotoHydrated(page, '/onboarding/strength');
	await stepReady(page, 'strength');
	await expect(segments(page)).toHaveCount(9);
	await expect(page.getByTestId('step-progress').locator('[data-step="specifics"]')).toHaveCount(0);
	await page.goto('/onboarding/specifics');
	await expect(page).toHaveURL('/onboarding/equipment');
	expect((await page.goto('/onboarding/nowhere'))?.status()).toBe(404);
});

test('experience: the list ends in Add something else; a discipline added there is rated in its own sheet and stored', async ({
	page
}) => {
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/onboarding/experience');
	await stepReady(page, 'experience');
	// No goal yet, so nothing to rate: the list is its last line, the way to add one.
	const entries = page.getByTestId('experience-entry');
	await expect(entries).toHaveCount(0);
	const add = page.getByTestId('add-discipline');
	await expect(add).toHaveAccessibleName('Add something else');
	await add.click();
	const adding = page.getByRole('dialog', { name: 'What else do you train?' });
	await adding.getByRole('radio', { name: 'Muay Thai', exact: true }).click();
	await expect(adding).toBeHidden();
	// The new discipline's own sheet asks its level; closed, it hands the focus to its new row.
	const sheet = page.getByRole('dialog', { name: 'Muay Thai', exact: true });
	await sheet.getByRole('radio', { name: /^Novice\b/ }).check();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(entries).toHaveCount(1);
	await expect(entries).toHaveAccessibleName(/^Muay Thai\s*Novice/);
	await expect(entries).toBeFocused();
	await auditBothThemes(page, 'experience, a discipline added');
	await moveOn(page, 'continue', 'strength');
	expect(await query('select discipline, level from discipline_experience')).toEqual([
		{ discipline: 'muay_thai', level: 'novice' }
	]);
	expect(errors).toEqual([]);
});

test('strength: the four main lifts wait for an answer, the skip goes once a lift is in, and Profile edits what was entered', async ({
	page
}, testInfo) => {
	test.setTimeout(90_000);
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/onboarding/strength');
	await stepReady(page, 'strength');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Do you know your best lifts?');
	await expect(page.getByText('A recent heavy set is enough.')).toBeVisible();
	const lifts = page.getByTestId('baseline-lift');
	await expect(lifts).toHaveCount(4);
	for (const [i, name] of ['Back squat', 'Bench press', 'Deadlift', 'Overhead press'].entries()) {
		await expect(lifts.nth(i)).toHaveAccessibleName(`${name} Add`);
	}
	await expect(page.getByTestId('add-lift')).toHaveAccessibleName('Add another lift');
	// "I don't know my numbers" is the skip link here, not a row.
	await expect(page.getByTestId('baselines-unknown')).toHaveCount(0);
	await expect(skip(page)).toHaveText('Skip, week one will find them');
	await captureScreen(page, testInfo, 'onboarding-strength-lifts');
	await auditBothThemes(page, 'the four main lifts');

	// From the keyboard, so every engine has the row focused: a main lift opens its sheet, and left
	// as it was, Escape hands the focus back to its row, still Add, and the lift leaves the step,
	// so the skip link is back.
	const squat = lifts.nth(0);
	await squat.focus();
	await page.keyboard.press('Enter');
	const squatSheet = page.getByRole('dialog', { name: 'Back squat', exact: true });
	await expect(squatSheet.getByRole('radio', { name: 'Tested max' })).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(squatSheet).toBeHidden();
	await expect(squat).toBeFocused();
	await expect(squat).toHaveAccessibleName('Back squat Add');
	await expect(skip(page)).toBeVisible();

	// The bench from a recent set: its row says the set, and the skip link goes.
	await lifts.nth(1).click();
	const bench = page.getByRole('dialog', { name: 'Bench press', exact: true });
	await bench.getByRole('radio', { name: 'From a recent set' }).check();
	await bench.getByRole('textbox', { name: 'Weight' }).fill('100');
	await bench.getByRole('textbox', { name: 'Reps' }).fill('5');
	await page.keyboard.press('Escape');
	await expect(bench).toBeHidden();
	await expect(lifts.nth(1)).toHaveAccessibleName('Bench press 100 kg × 5');
	await expect(skip(page)).toHaveCount(0);

	// Add another lift offers every lift but the four; the one picked is listed after them, its
	// sheet open, then the focus on its new row.
	await page.getByTestId('add-lift').click();
	const adding = page.getByRole('dialog', { name: 'Add a lift' });
	for (const main of ['Back squat', 'Bench press', 'Deadlift', 'Overhead press']) {
		await expect(adding.getByRole('radio', { name: main, exact: true })).toHaveCount(0);
	}
	await adding.getByRole('radio', { name: 'Front squat', exact: true }).click();
	await expect(adding).toBeHidden();
	const front = page.getByRole('dialog', { name: 'Front squat', exact: true });
	await front.getByRole('radio', { name: 'Tested max' }).check();
	await front.getByRole('textbox', { name: '1RM' }).fill('110');
	await page.keyboard.press('Escape');
	await expect(front).toBeHidden();
	await expect(lifts).toHaveCount(5);
	await expect(lifts.nth(4)).toHaveAccessibleName('Front squat 110 kg');
	await expect(lifts.nth(4)).toBeFocused();
	await moveOn(page, 'continue', 'equipment');

	const stored = () =>
		query(
			`select lift, kind, source, set_weight::float8 as set_weight, set_reps,
			        case when source = 'set' then null else value::float8 end as max
			   from strength_baselines where superseded_at is null order by lift`
		);
	expect(await stored()).toEqual([
		{
			lift: 'bench_press',
			kind: 'estimated',
			source: 'set',
			set_weight: 100,
			set_reps: 5,
			max: null
		},
		{
			lift: 'front_squat',
			kind: 'measured',
			source: 'tested',
			set_weight: null,
			set_reps: null,
			max: 110
		}
	]);
	expect(
		await query('select baselines_unknown, onboarding_completed from athlete_profiles')
	).toEqual([{ baselines_unknown: false, onboarding_completed: ['strength'] }]);

	// Profile → Strength reads the same lifts, and edits them as its own.
	await gotoHydrated(page, '/profile/strength');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await expect(lifts).toHaveCount(2);
	const benchRow = lifts.filter({ hasText: 'Bench press' });
	await expect(benchRow).toHaveAccessibleName('Bench press 100 kg × 5');
	await expect(lifts.filter({ hasText: 'Front squat' })).toHaveAccessibleName('Front squat 110 kg');
	await benchRow.click();
	const benchAgain = page.getByRole('dialog', { name: 'Bench press', exact: true });
	await expect(benchAgain.getByRole('radio', { name: 'From a recent set' })).toBeChecked();
	await expect(benchAgain.getByRole('textbox', { name: 'Weight' })).toHaveValue('100');
	await expect(benchAgain.getByRole('textbox', { name: 'Reps' })).toHaveValue('5');
	await benchAgain.getByRole('textbox', { name: 'Reps' }).fill('6');
	await page.keyboard.press('Escape');
	await expect(benchAgain).toBeHidden();
	await page.getByTestId('save-section').click();
	await expect(toastWith(page, 'Saved')).toBeVisible();
	expect((await stored()).map(({ lift, set_reps }) => ({ lift, set_reps }))).toEqual([
		{ lift: 'bench_press', set_reps: 6 },
		{ lift: 'front_squat', set_reps: null }
	]);
	expect(errors).toEqual([]);
});

test('strength: with “I don’t know” saved the lede says so, and a lift looked at and left keeps that answer', async ({
	page,
	request
}) => {
	await profileAction(request, '/profile/strength?/save', { unknown: true, lifts: [] });
	await gotoHydrated(page, '/onboarding/strength');
	await stepReady(page, 'strength');
	const answered = page.getByText('Week one finds your numbers.');
	await expect(answered).toBeVisible();
	// The four lifts, not Profile's statement: the lede is the answer here.
	await expect(page.getByTestId('baselines-explainer')).toHaveCount(0);
	await expect(page.getByTestId('baseline-lift')).toHaveCount(4);
	await expect(skip(page)).toBeVisible();

	await page.getByTestId('baseline-lift').first().click();
	const sheet = page.getByRole('dialog', { name: 'Back squat', exact: true });
	await expect(sheet).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(skip(page)).toBeVisible();
	await expect(answered).toBeVisible();

	// Nothing changed, so Back saves nothing on its way: the answer is still "I don't know".
	await page.getByTestId('step-back').click();
	await expect(page).toHaveURL('/onboarding/experience');
	await stepReady(page, 'experience');
	expect(
		await query('select baselines_unknown, onboarding_completed from athlete_profiles')
	).toEqual([{ baselines_unknown: true, onboarding_completed: [] }]);
});

test('strength: a saved lift whose number is cleared stays, refused on its row, not set aside', async ({
	page,
	request
}) => {
	const errors = trackConsoleErrors(page);
	await profileAction(request, '/profile/strength?/save', {
		unknown: false,
		lifts: [{ lift: 'back_squat', source: 'tested', value: 140, unit: 'kg' }]
	});
	const current = () =>
		query(
			`select lift, value::float8 as value from strength_baselines where superseded_at is null`
		);
	expect(await current()).toEqual([{ lift: 'back_squat', value: 140 }]);
	await gotoHydrated(page, '/onboarding/strength');
	await stepReady(page, 'strength');
	const squat = page.getByTestId('baseline-lift').first();
	await expect(squat).toHaveAccessibleName('Back squat 140 kg');

	// Its number cleared and the sheet closed: the lift stays in the step, so the skip link does
	// not come back, and Continue refuses it on its row instead of storing no lifts.
	await squat.click();
	const sheet = page.getByRole('dialog', { name: 'Back squat', exact: true });
	await sheet.getByRole('textbox', { name: '1RM' }).fill('');
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await expect(squat).toHaveAccessibleName('Back squat Add');
	await expect(skip(page)).toHaveCount(0);
	await next(page).click();
	await expect(squat).toHaveAttribute('aria-invalid', 'true');
	await expect(page).toHaveURL('/onboarding/strength');
	expect(await current()).toEqual([{ lift: 'back_squat', value: 140 }]);

	// A number again: stored in its place.
	await squat.click();
	await sheet.getByRole('textbox', { name: '1RM' }).fill('145');
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
	await moveOn(page, 'continue', 'equipment');
	expect(await current()).toEqual([{ lift: 'back_squat', value: 145 }]);
	expect(errors).toEqual([]);
});

/** A general goal in one discipline, as its sheet saves one: it brings that discipline's parts. */
const goalIn = (discipline: string, title: string) => ({
	kind: 'general',
	title,
	disciplines: [discipline],
	focus: 'Get better at it',
	measure: 'It shows'
});

/** A number row's stepper: its sheet, typed into, then Use. */
async function tellNumber(page: Page, row: string, question: string, typed: string, use: string) {
	await page.getByTestId(row).click();
	const sheet = page.getByRole('dialog', { name: question });
	await sheet.getByRole('spinbutton').fill(typed);
	await sheet.getByRole('button', { name: use, exact: true }).click();
	await expect(sheet).toBeHidden();
}

test('running and Muay Thai: a line per number, a number only stored once used, and Profile edits what was told', async ({
	page,
	request
}, testInfo) => {
	test.setTimeout(90_000);
	const errors = trackConsoleErrors(page);
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('muay_thai', 'Fight fit'));
	await gotoHydrated(page, '/onboarding/specifics');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('How much do you run?');
	await expect(page.getByText('Roughly is fine.')).toBeVisible();
	await expect(skip(page)).toHaveText('Skip, your first runs will tell me');
	for (const [row, words] of [
		['run-week-distance', 'In a week'],
		['run-week-runs', 'Runs a week'],
		['run-longest', 'Longest run'],
		['run-pace', 'Easy pace'],
		['hr-max', 'Max heart rate'],
		['hr-resting', 'Resting heart rate'],
		['hr-threshold', 'Threshold heart rate']
	] as const) {
		await expect(page.getByTestId(row)).toHaveAccessibleName(`${words} Add`);
	}
	await expect(page.getByTestId('races-row')).toHaveAccessibleName('Add a recent race');

	// The stepper starts at a suggestion, which is not an answer: closed, the row still says Add.
	const week = page.getByTestId('run-week-distance');
	await week.click();
	const weekSheet = page.getByRole('dialog', { name: 'How far in a week?' });
	await expect(weekSheet.getByRole('spinbutton')).toHaveValue('20');
	await expect(weekSheet.getByRole('button', { name: 'Use 20 km', exact: true })).toBeVisible();
	await captureScreen(page, testInfo, 'onboarding-number-sheet');
	await page.keyboard.press('Escape');
	await expect(weekSheet).toBeHidden();
	await expect(week).toHaveAccessibleName('In a week Add');
	// Stepped and used, then "I don't know": untold again.
	await week.click();
	await weekSheet.getByRole('button', { name: 'Increase In a week' }).click();
	await weekSheet.getByRole('button', { name: 'Use 21 km', exact: true }).click();
	await expect(week).toHaveAccessibleName('In a week 21 km');
	await week.click();
	await weekSheet.getByRole('button', { name: 'I don’t know' }).click();
	await expect(weekSheet).toBeHidden();
	await expect(week).toHaveAccessibleName('In a week Add');
	await tellNumber(page, 'run-longest', 'Your longest run?', '16', 'Use 16 km');
	await tellNumber(page, 'hr-max', 'Your max heart rate?', '188', 'Use 188 bpm');
	await expect(page.getByTestId('hr-max')).toHaveAccessibleName('Max heart rate 188 bpm');

	// A recent race: Profile's Recent races, as a screen of the question.
	await page.getByTestId('races-row').click();
	await expect(page.getByRole('heading', { level: 1, name: 'Recent races' })).toBeFocused();
	await expect(page.getByTestId('sub-back')).toHaveText('Running');
	await page.getByTestId('add-race').click();
	const race = page.getByRole('dialog', { name: 'A recent race' });
	await race.getByRole('radio', { name: '10K', exact: true }).check();
	await race.getByRole('textbox', { name: 'Your time', exact: true }).fill('48.30');
	await page.keyboard.press('Escape');
	await expect(race).toBeHidden();
	await page.getByTestId('sub-back').click();
	await expect(page.getByTestId('races-row')).toHaveAccessibleName(
		/^Recent races\s*10K in 48:30\s*$/
	);

	// Continue stores Running as it stands, the step not done yet, and asks Muay Thai.
	await next(page).click();
	await nextQuestion(page, 'muay-thai');
	await expect(page).toHaveURL('/onboarding/specifics');
	await expect(page.getByText('I plan the lifting and runs around it.')).toBeVisible();
	await expect(skip(page)).toHaveText('Skip this one');
	expect(
		await query(
			`select weekly_distance, longest_run::float8 as longest, max_hr from running_profiles`
		)
	).toEqual([{ weekly_distance: null, longest: 16, max_hr: 188 }]);
	expect(await query('select distance, time_seconds from race_results')).toEqual([
		{ distance: '10k', time_seconds: 2910 }
	]);
	expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
		{ onboarding_completed: [] }
	]);
	// No fights yet reads None, never a 0.
	await tellNumber(page, 'mt-fights', 'How many fights so far?', '0', 'Use 0');
	await expect(page.getByTestId('mt-fights')).toHaveAccessibleName('Fights so far None');

	// Back is the question before, with what was told; then on, and the step is done.
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'running');
	await expect(page.getByTestId('run-longest')).toHaveAccessibleName('Longest run 16 km');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');
	await moveOn(page, 'continue', 'equipment');
	expect(await query('select fights, sessions_per_week from muay_thai_profiles')).toEqual([
		{ fights: 0, sessions_per_week: null }
	]);
	expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
		{ onboarding_completed: ['specifics'] }
	]);

	// Profile → Running and Muay Thai reads the same answers, and edits them as its own.
	await gotoHydrated(page, '/profile/specifics');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await expect(page.getByTestId('run-week')).toHaveAccessibleName(/^A usual week\s*Add\s*$/);
	await expect(page.getByTestId('run-longest')).toHaveAccessibleName(/^Longest run\s*16 km\s*$/);
	await expect(page.getByTestId('hr-max')).toHaveAccessibleName(/^Max\s*188 bpm\s*$/);
	await expect(page.getByTestId('races-row')).toHaveAccessibleName(
		/^Recent races\s*10K in 48:30\s*$/
	);
	await expect(page.getByTestId('mt-fights')).toHaveAccessibleName(/^Fights so far\s*None\s*$/);
	await page.getByTestId('run-longest').click();
	const longest = page.getByRole('dialog', { name: 'Longest run' });
	await longest.getByRole('textbox', { name: 'Longest run', exact: true }).fill('18');
	await page.keyboard.press('Escape');
	await expect(longest).toBeHidden();
	await page.getByTestId('save-section').click();
	await expect(toastWith(page, 'Saved')).toBeVisible();
	expect(
		await query('select longest_run::float8 as longest, max_hr from running_profiles')
	).toEqual([{ longest: 18, max_hr: 188 }]);
	expect(errors).toEqual([]);
});

test('running and Muay Thai: each question’s skip skips it alone, and with nothing told the step is skipped', async ({
	page,
	request
}) => {
	const errors = trackConsoleErrors(page);
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('muay_thai', 'Fight fit'));
	await gotoHydrated(page, '/onboarding/specifics');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');
	// Told, then skipped: the question goes on to Muay Thai with nothing of it kept or stored.
	await tellNumber(page, 'hr-max', 'Your max heart rate?', '188', 'Use 188 bpm');
	await skip(page).click();
	await nextQuestion(page, 'muay-thai');
	await expect(page).toHaveURL('/onboarding/specifics');
	expect(await query('select count(*)::int as n from running_profiles')).toEqual([{ n: 0 }]);
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'running');
	await expect(page.getByTestId('hr-max')).toHaveAccessibleName('Max heart rate Add');

	// Both skipped, nothing told: the step is skipped, as its one Skip did.
	await skip(page).click();
	await nextQuestion(page, 'muay-thai');
	await moveOn(page, 'skip', 'equipment');
	expect(
		await query('select onboarding_completed, onboarding_skipped from athlete_profiles')
	).toEqual([{ onboarding_completed: [], onboarding_skipped: ['specifics'] }]);
	expect(await query('select count(*)::int as n from running_profiles')).toEqual([{ n: 0 }]);
	expect(await query('select count(*)::int as n from muay_thai_profiles')).toEqual([{ n: 0 }]);
	expect(errors).toEqual([]);
});

/** A number row's sheet, then "I don't know": the row is untold again. */
async function untell(page: Page, row: string, question: string, label: string) {
	await page.getByTestId(row).click();
	const sheet = page.getByRole('dialog', { name: question });
	await sheet.getByRole('button', { name: 'I don’t know' }).click();
	await expect(sheet).toBeHidden();
	await expect(page.getByTestId(row)).toHaveAccessibleName(`${label} Add`);
}

const heartRates = () => query('select max_hr, resting_hr, threshold_hr from running_profiles');

test('running: a heart rate Continue stored is cleared by “I don’t know” on the same visit', async ({
	page,
	request
}) => {
	const errors = trackConsoleErrors(page);
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('muay_thai', 'Fight fit'));
	await gotoHydrated(page, '/onboarding/specifics');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');
	await tellNumber(page, 'hr-max', 'Your max heart rate?', '188', 'Use 188 bpm');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');
	expect(await heartRates()).toEqual([{ max_hr: 188, resting_hr: null, threshold_hr: null }]);

	// Back to Running, the rate taken back: the Continue after it stores none, and so does the last.
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'running');
	await untell(page, 'hr-max', 'Your max heart rate?', 'Max heart rate');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');
	expect(await heartRates()).toEqual([{ max_hr: null, resting_hr: null, threshold_hr: null }]);
	await moveOn(page, 'continue', 'equipment');
	expect(await heartRates()).toEqual([{ max_hr: null, resting_hr: null, threshold_hr: null }]);
	expect(errors).toEqual([]);
});

test('running: its skip, double-tapped or not, keeps what a Continue stored on this visit and drops the change since', async ({
	page,
	request
}) => {
	const errors = trackConsoleErrors(page);
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('muay_thai', 'Fight fit'));
	await gotoHydrated(page, '/onboarding/specifics');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');
	await tellNumber(page, 'run-longest', 'Your longest run?', '16', 'Use 16 km');
	await tellNumber(page, 'hr-max', 'Your max heart rate?', '188', 'Use 188 bpm');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');

	// Back, a rate taken back, then Running's skip, tapped twice: the change goes, what Continue
	// stored stays, and the second tap, where Muay Thai's skip now is, skips nothing more.
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'running');
	await untell(page, 'hr-max', 'Your max heart rate?', 'Max heart rate');
	await skip(page).dblclick();
	// Not the title's focus: the second press may focus the skip link it lands on.
	await questionShown(page, 'muay-thai');
	await expect(skip(page)).toHaveText('Skip this one');
	await expect(page).toHaveURL('/onboarding/specifics');
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'running');
	await expect(page.getByTestId('run-longest')).toHaveAccessibleName('Longest run 16 km');
	await expect(page.getByTestId('hr-max')).toHaveAccessibleName('Max heart rate 188 bpm');

	// What the skip kept is stored, and still the owner's to take back.
	await untell(page, 'hr-max', 'Your max heart rate?', 'Max heart rate');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');
	await moveOn(page, 'continue', 'equipment');
	expect(
		await query('select longest_run::float8 as longest, max_hr from running_profiles')
	).toEqual([{ longest: 16, max_hr: null }]);
	expect(
		await query('select onboarding_completed, onboarding_skipped from athlete_profiles')
	).toEqual([{ onboarding_completed: ['specifics'], onboarding_skipped: [] }]);
	expect(errors).toEqual([]);
});

test('running and Muay Thai: Muay Thai’s skip clears what only Running’s Continue carried along', async ({
	page,
	request
}) => {
	const errors = trackConsoleErrors(page);
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('muay_thai', 'Fight fit'));
	await gotoHydrated(page, '/onboarding/specifics');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');
	await tellNumber(page, 'run-longest', 'Your longest run?', '16', 'Use 16 km');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');

	// Fights told on Muay Thai, then Back: Running's next Continue posts them along with Running.
	await tellNumber(page, 'mt-fights', 'How many fights so far?', '3', 'Use 3');
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'running');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');
	expect(await query('select fights from muay_thai_profiles')).toEqual([{ fights: 3 }]);
	await expect(page.getByTestId('mt-fights')).toHaveAccessibleName('Fights so far 3');

	// Muay Thai was never answered: its skip takes the fights back, and Running's answer stays.
	await moveOn(page, 'skip', 'equipment');
	expect(await query('select fights from muay_thai_profiles')).toEqual([{ fights: null }]);
	expect(await query('select longest_run::float8 as longest from running_profiles')).toEqual([
		{ longest: 16 }
	]);
	expect(
		await query('select onboarding_completed, onboarding_skipped from athlete_profiles')
	).toEqual([{ onboarding_completed: ['specifics'], onboarding_skipped: [] }]);
	expect(errors).toEqual([]);
});

test('running and Muay Thai: fights only Running’s Continue stored, then taken back, are cleared by Finish later', async ({
	page,
	request
}) => {
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('muay_thai', 'Fight fit'));
	await gotoHydrated(page, '/onboarding/specifics');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');
	await tellNumber(page, 'run-longest', 'Your longest run?', '16', 'Use 16 km');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');

	// Fights told on Muay Thai, then Back: Running's next Continue stores them along with Running.
	await tellNumber(page, 'mt-fights', 'How many fights so far?', '3', 'Use 3');
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'running');
	await next(page).click();
	await nextQuestion(page, 'muay-thai');
	expect(await query('select fights from muay_thai_profiles')).toEqual([{ fights: 3 }]);

	// Taken back on Muay Thai, then Finish later: the server holds the 3, so the step saves.
	await untell(page, 'mt-fights', 'How many fights so far?', 'Fights so far');
	await page.getByTestId('finish-later').click();
	await expect(page).toHaveURL('/today');
	expect(await query('select fights from muay_thai_profiles')).toEqual([{ fights: null }]);
	expect(await query('select longest_run::float8 as longest from running_profiles')).toEqual([
		{ longest: 16 }
	]);
	expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
		{ onboarding_completed: [] }
	]);
});

test('running: a save refused on a line of the question under its races closes them, the line marked and focused', async ({
	page,
	request
}) => {
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
	await gotoHydrated(page, '/onboarding/specifics');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');
	await tellNumber(page, 'hr-max', 'Your max heart rate?', '160', 'Use 160 bpm');
	await tellNumber(page, 'hr-threshold', 'Your threshold heart rate?', '165', 'Use 165 bpm');
	await page.getByTestId('races-row').click();
	await expect(page.getByRole('heading', { level: 1, name: 'Recent races' })).toBeFocused();
	await next(page).click();
	const threshold = page.getByTestId('hr-threshold');
	await expect(threshold).toBeFocused();
	await expect(threshold).toHaveAttribute('aria-invalid', 'true');
	await expect(page.getByText('Threshold heart rate must be below your max')).toBeVisible();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('How much do you run?');
	await expect(page.getByTestId('sub-back')).toHaveCount(0);
	await expect(page).toHaveURL('/onboarding/specifics');
	expect(await query('select count(*)::int as n from running_profiles')).toEqual([{ n: 0 }]);
});

test('running: a number Profile saved off the stepper’s step is kept by opening its row, through its number or not', async ({
	page,
	request
}) => {
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
	await profileAction(request, '/profile/specifics?/save', {
		running: {
			unit: 'km',
			weeklyDistance: 24.5,
			runsPerWeek: null,
			longestRun: null,
			easyPaceSeconds: 347,
			races: [],
			notes: null
		},
		muayThai: null
	});
	await gotoHydrated(page, '/onboarding/specifics');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');

	// In and out of the number, nothing typed: 24.5 km stays, and − and + move it by a tenth.
	const week = page.getByTestId('run-week-distance');
	await expect(week).toHaveAccessibleName('In a week 24.5 km');
	await week.click();
	const weekSheet = page.getByRole('dialog', { name: 'How far in a week?' });
	const weekStepper = weekSheet.getByRole('spinbutton');
	await expect(weekStepper).toHaveValue('24.5');
	await weekStepper.focus();
	await page.keyboard.press('Enter');
	await expect(weekStepper).toHaveValue('24.5');
	await expect(weekSheet.getByRole('button', { name: 'Use 24.5 km', exact: true })).toBeVisible();
	await weekSheet.getByRole('button', { name: 'Increase In a week' }).click();
	await expect(weekStepper).toHaveValue('24.6');
	await weekSheet.getByRole('button', { name: 'Decrease In a week' }).click();
	await weekSheet.getByRole('button', { name: 'Decrease In a week' }).click();
	await expect(weekStepper).toHaveValue('24.4');
	await weekSheet.getByRole('button', { name: 'Close', exact: true }).click();
	await expect(weekSheet).toBeHidden();
	await expect(week).toHaveAccessibleName('In a week 24.5 km');

	// A pace to the second: through its number and Use, 5:47 a km is stored as it was.
	const pace = page.getByTestId('run-pace');
	await expect(pace).toHaveAccessibleName('Easy pace 5:47 a km');
	await pace.click();
	const paceSheet = page.getByRole('dialog', { name: 'Your easy pace?' });
	const paceStepper = paceSheet.getByRole('spinbutton');
	await expect(paceStepper).toHaveValue('5:47');
	await paceStepper.focus();
	await page.keyboard.press('Enter');
	await paceSheet.getByRole('button', { name: 'Use 5:47 a km', exact: true }).click();
	await expect(paceSheet).toBeHidden();
	await expect(pace).toHaveAccessibleName('Easy pace 5:47 a km');
	await moveOn(page, 'continue', 'equipment');
	expect(
		await query(
			'select weekly_distance::float8 as weekly, easy_pace_seconds as pace from running_profiles'
		)
	).toEqual([{ weekly: 24.5, pace: 347 }]);
});

test('equipment: Where, then Kit with the gym’s usual kit ticked, the home kit and a note; Profile reads them', async ({
	page
}, testInfo) => {
	test.setTimeout(90_000);
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/onboarding/equipment');
	await stepReady(page, 'equipment');
	await questionShown(page, 'where');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Where do you train?');
	await expect(skip(page)).toHaveText('Skip, I’ll assume a full gym');
	const gyms = page.getByTestId('gym-type').getByRole('radio');
	await expect(gyms).toHaveCount(5);
	await expect(gyms.first()).toHaveAccessibleName(/^Commercial gym\s*Racks, machines/);
	await whereYouTrain(page, /^Home or garage gym/);
	await captureScreen(page, testInfo, 'onboarding-where');
	await auditBothThemes(page, 'where you train');

	// Kit opens with a home gym's usual kit ticked, so its lede is true; no skip link.
	await next(page).click();
	await nextQuestion(page, 'kit');
	await expect(page.getByText('I’ve ticked what most gyms have.')).toBeVisible();
	await expect(skip(page)).toHaveCount(0);
	const kit = page.getByTestId('kit');
	await expect(kit.getByRole('checkbox')).toHaveCount(20);
	const ticked = kit.getByRole('checkbox', { checked: true });
	await expect(ticked).toHaveCount(3);
	for (const [i, name] of ['Barbell & plates', 'Squat rack', 'Bench'].entries()) {
		await expect(ticked.nth(i)).toHaveAccessibleName(name);
	}
	await kit.getByRole('checkbox', { name: 'Dumbbells', exact: true }).check();
	await expect(ticked).toHaveCount(4);
	await captureScreen(page, testInfo, 'onboarding-kit');
	await auditBothThemes(page, 'kit');

	// The home kit, Profile's tick list as a screen of the question.
	await page.getByTestId('home-kit-row').click();
	await expect(
		page.getByRole('heading', { level: 1, name: 'What you have at home' })
	).toBeFocused();
	await expect(page.getByTestId('sub-back')).toHaveText('What’s there');
	await page.getByTestId('home-kit').getByRole('checkbox', { name: 'Bands', exact: true }).check();
	await page.getByTestId('sub-back').click();
	await expect(page.getByTestId('home-kit-row')).toHaveAccessibleName(
		/^What you have at home\s*1 thing\s*$/
	);
	// Anything else, in a sheet: the row says the note's start.
	await page.getByTestId('equipment-notes').click();
	const note = page.getByRole('dialog', { name: 'Anything else?' });
	await note
		.getByRole('textbox', { name: /^Anything else\?/ })
		.fill('The rack only goes to 140 kg');
	await page.keyboard.press('Escape');
	await expect(note).toBeHidden();
	await expect(page.getByTestId('equipment-notes')).toHaveAccessibleName(
		/^Anything else\?\s*The rack only…\s*$/
	);
	await moveOn(page, 'continue', 'injuries');
	const stored = () =>
		query('select gym_type, equipment, home_equipment, notes from equipment_profiles');
	expect(await stored()).toEqual([
		{
			gym_type: 'home',
			equipment: ['barbell', 'squat_rack', 'bench', 'dumbbells'],
			home_equipment: ['bands'],
			notes: 'The rack only goes to 140 kg'
		}
	]);

	// Back again, the kit is what was stored: a list the owner has is not ticked over.
	await page.getByTestId('step-back').click();
	await expect(page).toHaveURL('/onboarding/equipment');
	await stepReady(page, 'equipment');
	await expect(
		page.getByTestId('gym-type').getByRole('radio', { name: /^Home or garage gym/ })
	).toBeChecked();
	await next(page).click();
	await nextQuestion(page, 'kit');
	await expect(ticked).toHaveCount(4);

	// Profile → Equipment reads the same answers.
	await gotoHydrated(page, '/profile/equipment');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await expect(page.getByTestId('gym-type')).toContainText('Home or garage gym');
	await expect(page.getByTestId('kit-row')).toContainText('4 things');
	await expect(page.getByTestId('home-kit-row')).toContainText('1 thing');
	await expect(page.getByRole('textbox', { name: /^Anything else\?/ })).toHaveValue(
		'The rack only goes to 140 kg'
	);
	expect(errors).toEqual([]);
});

test('equipment: Kit says it ticked only where it did, and Where’s skip after its Continue keeps no gym type', async ({
	page
}) => {
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/onboarding/equipment');
	await stepReady(page, 'equipment');
	await questionShown(page, 'where');
	const ticked = page.getByTestId('kit').getByRole('checkbox', { checked: true });
	const unticked = page.getByText('Tick what you can use.');
	const usual = page.getByText('I’ve ticked what most gyms have.');

	// No gym type, then No gym: Kit opens with nothing ticked, and asks for a tick.
	await next(page).click();
	await nextQuestion(page, 'kit');
	await expect(unticked).toBeVisible();
	await expect(usual).toHaveCount(0);
	await expect(page.getByTestId('kit').getByRole('checkbox')).toHaveCount(20);
	await expect(ticked).toHaveCount(0);
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'where');
	await whereYouTrain(page, /^No gym/);
	await next(page).click();
	await nextQuestion(page, 'kit');
	await expect(unticked).toBeVisible();
	await expect(ticked).toHaveCount(0);

	// A home gym: its usual kit ticked, and the lede says so.
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'where');
	await whereYouTrain(page, /^Home or garage gym/);
	await next(page).click();
	await nextQuestion(page, 'kit');
	await expect(usual).toBeVisible();
	await expect(unticked).toHaveCount(0);
	await expect(ticked).toHaveCount(3);
	const stored = () => query('select gym_type, equipment from equipment_profiles');
	expect(await stored()).toEqual([{ gym_type: 'home', equipment: [] }]);

	// Where's skip keeps nothing of the visit: the step goes back as it loaded and is saved, so
	// the plan assumes a full gym, as the link says, not the home gym Continue stored.
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'where');
	await expect(skip(page)).toHaveText('Skip, I’ll assume a full gym');
	await moveOn(page, 'skip', 'injuries');
	expect(await stored()).toEqual([{ gym_type: null, equipment: [] }]);
	expect(
		await query('select onboarding_completed, onboarding_skipped from athlete_profiles')
	).toEqual([{ onboarding_completed: ['equipment'], onboarding_skipped: [] }]);
	expect(errors).toEqual([]);
});

test('injuries: no skip, the add line last; an injury told on its own screen is stored by Continue, and Profile reads it', async ({
	page
}, testInfo) => {
	test.setTimeout(90_000);
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/onboarding/injuries');
	await stepReady(page, 'injuries');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Anything to work around?');
	await expect(page.getByText('I’ll plan around it, not through it.')).toBeVisible();
	// No skip link (spec Q9), and with none told it is just the add line (Paper, "Injuries").
	await expect(skip(page)).toHaveCount(0);
	await expect(page.getByTestId('injuries-empty')).toHaveCount(0);
	await expect(page.getByTestId('injury')).toHaveCount(0);
	const add = page.getByTestId('add-injury');
	await expect(add).toHaveText('Add an injury');
	await captureScreen(page, testInfo, 'onboarding-injuries-none');
	await auditBothThemes(page, 'injuries, none told');

	// An injury on its own screen, Profile's: where, the side and how much it limits you.
	await add.click();
	await expect(
		page.getByRole('heading', { level: 1, name: 'New injury', exact: true })
	).toBeFocused();
	await expect(page.getByTestId('sub-back')).toHaveText('Injuries');
	await pick(page, page, 'Where', 'Knee');
	await pick(page, page, 'Side', 'Left');
	await pick(page, page, 'How much it limits you', /^Mild/);
	await expect(
		page.getByRole('heading', { level: 1, name: 'Left knee', exact: true })
	).toBeVisible();
	await page.getByTestId('sub-back').click();
	const row = page.getByTestId('injury');
	await expect(row).toHaveAccessibleName(/^Left knee\s*Mild$/);
	await expect(row).toBeFocused();
	// One told: the add line under it reads Add another.
	await expect(add).toHaveText('Add another');
	await captureScreen(page, testInfo, 'onboarding-injuries-one');
	await auditBothThemes(page, 'injuries, one told');

	// Continue stores it, as Profile's Save does, and the step is done, not skipped.
	await moveOn(page, 'continue', 'exercises');
	expect(await query('select body_area, side, severity, active from injuries')).toEqual([
		{ body_area: 'knee', side: 'left', severity: 'mild', active: true }
	]);
	expect(
		await query('select onboarding_completed, onboarding_skipped from athlete_profiles')
	).toEqual([{ onboarding_completed: ['injuries'], onboarding_skipped: [] }]);

	// Profile → Injuries reads it, with its own link to add another.
	await gotoHydrated(page, '/profile/injuries');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await expect(page.getByTestId('injury')).toHaveAccessibleName(/^Left knee\s*Mild$/);
	await expect(page.getByTestId('add-injury')).toHaveText('Add an injury');
	expect(errors).toEqual([]);
});

test('exercises: More and Less lines, each added through the search and taken out by its ×, stored as Profile stores them', async ({
	page
}, testInfo) => {
	test.setTimeout(90_000);
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/onboarding/exercises');
	await stepReady(page, 'exercises');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Any favourites?');
	await expect(page.getByText('More of some, less of others.')).toBeVisible();
	await expect(skip(page)).toHaveText('Skip, no strong feelings');
	const likes = page.getByTestId('likes-row');
	const dislikes = page.getByTestId('dislikes-row');
	const addLike = page.getByTestId('add-likes');
	const addDislike = page.getByTestId('add-dislikes');
	await expect(likes).toHaveCount(0);
	await expect(dislikes).toHaveCount(0);
	await expect(addLike).toHaveText('Add one you like');
	await expect(addDislike).toHaveText('Add one to swap out');
	// Profile's note about pain is not here: the question's lede says what the list is for.
	await expect(page.getByText('Pain or an injury goes under Injuries')).toHaveCount(0);
	await auditBothThemes(page, 'favourites, none told');

	// An add line opens Profile's search as a screen of the question, asking it in Paper's words.
	const search = page.getByRole('searchbox', { name: 'Search exercises' });
	const results = page.getByTestId('exercise-results');
	await addLike.click();
	await expect(page.getByRole('heading', { level: 1, name: 'Which do you like?' })).toBeVisible();
	await expect(page.getByTestId('sub-back')).toHaveText('Favourites');
	await expect(search).toBeFocused();
	await expect(results).toHaveAttribute('aria-busy', 'false');
	await search.fill('front sq');
	await captureScreen(page, testInfo, 'onboarding-favourites-search');
	await results.getByRole('button', { name: 'Front squat', exact: true }).click();
	await expect(addLike).toBeFocused();
	// The owner's own words, kept as typed.
	await addLike.click();
	await expect(results).toHaveAttribute('aria-busy', 'false');
	await search.fill('Turkish get-up');
	await page.getByTestId('exercise-own').click();
	await expect(addLike).toBeFocused();
	await addDislike.click();
	await expect(
		page.getByRole('heading', { level: 1, name: 'Which would you swap out?' })
	).toBeVisible();
	await expect(results).toHaveAttribute('aria-busy', 'false');
	await search.fill('back squat');
	await results.getByRole('button', { name: 'Back squat', exact: true }).click();
	await expect(addDislike).toBeFocused();

	// One list: each liked a line led by More, each to swap out a line led by Less.
	await expect(likes).toHaveText([/^\s*More\s*Front squat\s*$/, /^\s*More\s*Turkish get-up\s*$/]);
	await expect(dislikes).toHaveText([/^\s*Less\s*Back squat\s*$/]);
	await captureScreen(page, testInfo, 'onboarding-favourites');
	await auditBothThemes(page, 'favourites');

	// The × takes one out, and the focus moves to the next one's.
	await page.getByRole('button', { name: 'Remove Front squat', exact: true }).click();
	await expect(likes).toHaveText([/^\s*More\s*Turkish get-up\s*$/]);
	await expect(
		page.getByRole('button', { name: 'Remove Turkish get-up', exact: true })
	).toBeFocused();

	// The same exercise in both lists, in another case, is refused by Continue pressed with a search
	// open: the search closes, so the reason shows under the list it is about.
	await addDislike.click();
	await expect(results).toHaveAttribute('aria-busy', 'false');
	await search.fill('turkish get-up');
	await page.getByTestId('exercise-own').click();
	await expect(dislikes).toHaveText([/^\s*Less\s*Back squat\s*$/, /^\s*Less\s*turkish get-up\s*$/]);
	await addDislike.click();
	await expect(search).toBeVisible();
	await next(page).click();
	await expect(search).toBeHidden();
	await expect(page).toHaveURL('/onboarding/exercises');
	const refused = page.getByTestId('section-editor').getByRole('alert');
	await expect(refused).toHaveText('Each exercise once — it can’t be liked and disliked');
	await expect(addDislike).toBeVisible();
	const [line, reason] = [(await addDislike.boundingBox())!, (await refused.boundingBox())!];
	expect(reason.y, 'the reason is under the list').toBeGreaterThanOrEqual(line.y + line.height - 1);
	// Taken out again; then the only one left in Less, whose × hands the focus to its add line.
	await page.getByRole('button', { name: 'Remove turkish get-up', exact: true }).click();
	await expect(page.getByRole('button', { name: 'Remove Back squat', exact: true })).toBeFocused();
	await page.getByRole('button', { name: 'Remove Back squat', exact: true }).click();
	await expect(dislikes).toHaveCount(0);
	await expect(addDislike).toBeFocused();
	await addDislike.click();
	await expect(results).toHaveAttribute('aria-busy', 'false');
	await search.fill('back squat');
	await results.getByRole('button', { name: 'Back squat', exact: true }).click();
	await expect(addDislike).toBeFocused();
	await expect(dislikes).toHaveText([/^\s*Less\s*Back squat\s*$/]);

	// Continue stores both lists as Profile's Save does; Profile reads them.
	await moveOn(page, 'continue', 'schedule');
	expect(
		await query('select exercise, sentiment from exercise_preferences order by exercise')
	).toEqual([
		{ exercise: 'Back squat', sentiment: 'dislike' },
		{ exercise: 'Turkish get-up', sentiment: 'like' }
	]);
	await gotoHydrated(page, '/profile/exercises');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await expect(page.getByTestId('likes').getByRole('listitem')).toHaveText(['Turkish get-up']);
	await expect(page.getByTestId('dislikes').getByRole('listitem')).toHaveText(['Back squat']);
	expect(errors).toEqual([]);
});

test('the week: which days, how long, when and what is fixed, a question each, stored as Profile stores it', async ({
	page,
	request
}, testInfo) => {
	test.setTimeout(120_000);
	const errors = trackConsoleErrors(page);
	await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('muay_thai', 'Fight fit'));
	await gotoHydrated(page, '/onboarding/schedule');
	await stepReady(page, 'schedule');
	const title = page.getByRole('heading', { level: 1 });

	// Days: the week as one tick list, Monday first. Continue waits for a day, then says how many.
	await questionShown(page, 'days');
	await expect(title).toHaveText('Which days?');
	await expect(skip(page)).toHaveCount(0);
	const week = page.getByTestId('available-days');
	await expect(week.getByRole('checkbox')).toHaveCount(7);
	await expect(week.getByRole('checkbox').first()).toHaveAccessibleName('Monday');
	await expect(next(page)).toHaveText('Continue');
	await expect(next(page)).toBeDisabled();
	await auditBothThemes(page, 'days, none ticked');
	const day = (name: string) => week.getByRole('checkbox', { name, exact: true });
	await day('Tuesday').check();
	await expect(next(page)).toHaveText('One day, continue');
	await expect(next(page)).toBeEnabled();
	await day('Thursday').check();
	await day('Saturday').check();
	await expect(next(page)).toHaveText('Three days, continue');
	await captureScreen(page, testInfo, 'onboarding-days');
	await auditBothThemes(page, 'days');

	// Stored as it stands, the step not done yet: the days a week are the days ticked.
	await next(page).click();
	await nextQuestion(page, 'length');
	await expect(page).toHaveURL('/onboarding/schedule');
	expect(await query('select days_per_week, available_days from schedules')).toEqual([
		{ days_per_week: 3, available_days: ['tue', 'thu', 'sat'] }
	]);
	expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
		{ onboarding_completed: [] }
	]);

	// Session length: one number between two rooms, the question above and Continue at the foot,
	// at the suggested hour until changed; its − and + move it by 5 minutes.
	await expect(title).toHaveText('How long is a session?');
	await expect(page.getByText('Warm-up included.')).toBeVisible();
	const minutes = page.getByRole('spinbutton', { name: 'How long is a session?', exact: true });
	await expect(minutes).toHaveValue('60');
	await expect(minutes).toHaveAttribute('aria-valuetext', '60 minutes');
	expect(await minutes.evaluate((el) => getComputedStyle(el).fontSize)).toBe('112px');
	const boxOf = async (part: Locator) => (await part.boundingBox())!;
	const question = await boxOf(page.locator('.step > .question'));
	const body = await boxOf(page.getByTestId('section-editor'));
	const actions = await boxOf(page.locator('.step > .actions'));
	const above = body.y - (question.y + question.height);
	const below = actions.y - (body.y + body.height);
	expect(above, 'room above the number').toBeGreaterThan(0);
	expect(Math.abs(above - below), `rooms ${above} and ${below}`).toBeLessThanOrEqual(2);
	await page.getByRole('button', { name: 'Increase How long is a session?', exact: true }).click();
	await expect(minutes).toHaveValue('65');
	await minutes.fill('75');
	await minutes.press('Enter');
	await expect(minutes).toHaveValue('75');
	await captureScreen(page, testInfo, 'onboarding-length');
	await auditBothThemes(page, 'session length');
	await next(page).click();
	await nextQuestion(page, 'times');
	expect(await query('select session_minutes from schedules')).toEqual([{ session_minutes: 75 }]);

	// Time of day: the same tick list, no fixed time in Paper's words.
	await expect(title).toHaveText('When in the day?');
	const times = page.getByTestId('preferred-times');
	await expect(times.getByRole('checkbox')).toHaveCount(6);
	await expect(times.getByRole('checkbox').last()).toHaveAccessibleName('It changes week to week');
	await times.getByRole('checkbox', { name: 'Evening', exact: true }).check();
	await captureScreen(page, testInfo, 'onboarding-times');
	await auditBothThemes(page, 'time of day');
	await next(page).click();
	await nextQuestion(page, 'classes');

	// Classes: the way to add one, and the note's line. A class added opens Profile's class screen.
	await expect(title).toHaveText('Anything fixed already?');
	await expect(
		page.getByText('Classes, club runs, team training. I build around them.')
	).toBeVisible();
	const add = page.getByTestId('add-commitment');
	await expect(add).toHaveAccessibleName('Add a class or fixed session');
	const other = page.getByTestId('schedule-constraints');
	await expect(other).toHaveAccessibleName('Tell me something else about your week');
	await auditBothThemes(page, 'classes, none yet');
	await add.click();
	await expect(page.getByRole('heading', { level: 1, name: 'New class' })).toBeVisible();
	await expect(page.getByTestId('sub-back')).toHaveText('Your week');
	await expect(page.getByRole('textbox', { name: 'What is it?' })).toBeFocused();
	await describeClass(page, {
		label: 'Muay Thai class',
		kind: 'Muay Thai',
		days: ['Tuesday', 'Thursday'],
		time: 'Evening'
	});
	await expect(title).toHaveText('Muay Thai class');
	await captureScreen(page, testInfo, 'onboarding-class');
	await auditBothThemes(page, 'a class');
	await page.getByTestId('sub-back').click();
	await expect(title).toHaveText('Anything fixed already?');
	const classes = page.getByTestId('commitment');
	await expect(classes).toHaveCount(1);
	await expect(classes).toHaveAccessibleName(/^Muay Thai class\s*Tue, Thu, evening\s*$/);
	// The note, in its sheet: its line then says its start.
	const note = await openSheet(page, page, 'Tell me something else about your week');
	await note
		.getByRole('textbox', { name: /^Anything else about your schedule\?/ })
		.fill('Night shifts every other week');
	await page.keyboard.press('Escape');
	await expect(note).toBeHidden();
	await expect(other).toHaveAccessibleName(
		/^Tell me something else about your week\s*Night shifts…\s*$/
	);
	await captureScreen(page, testInfo, 'onboarding-classes');
	await auditBothThemes(page, 'classes');
	await moveOn(page, 'continue', 'body');

	expect(
		await query(
			`select days_per_week, available_days, session_minutes, preferred_times, constraints
			   from schedules`
		)
	).toEqual([
		{
			days_per_week: 3,
			available_days: ['tue', 'thu', 'sat'],
			session_minutes: 75,
			preferred_times: ['evening'],
			constraints: 'Night shifts every other week'
		}
	]);
	expect(
		await query('select label, discipline, days, time_of_day from schedule_commitments')
	).toEqual([
		{
			label: 'Muay Thai class',
			discipline: 'muay_thai',
			days: ['tue', 'thu'],
			time_of_day: 'evening'
		}
	]);
	expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
		{ onboarding_completed: ['schedule'] }
	]);

	// Profile → Schedule reads the same week, its days a week the days ticked, and edits it.
	await gotoHydrated(page, '/profile/schedule');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await expect(scheduleDays(page)).toHaveValue('3');
	await expect(page.getByRole('textbox', { name: /^How long is a usual session/ })).toHaveValue(
		'75'
	);
	await expect(page.getByTestId('commitments')).toHaveAccessibleName(
		/^Classes already in your week\s*1\s*$/
	);
	expect(errors).toEqual([]);
});

test('the week: Back is the question before, and a double tap on it goes back one question only', async ({
	page,
	request
}) => {
	await profileAction(request, '/profile/schedule?/save', schedule);
	await gotoHydrated(page, '/onboarding/schedule');
	await stepReady(page, 'schedule');
	await questionShown(page, 'days');
	await expect(next(page)).toHaveText('Three days, continue');
	for (const id of ['length', 'times', 'classes']) {
		await next(page).click();
		await nextQuestion(page, id);
	}

	// Two clicks in a row on Back, from Classes: the first shows Time of day, and the second, on
	// Time of day's Back in the same place, goes nowhere. (A mouse's double click: whether a phone
	// reports a quick second tap as one is not proven here.)
	await page.getByTestId('step-back').dblclick();
	await questionShown(page, 'times');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('When in the day?');
	await expect(page).toHaveURL('/onboarding/schedule');

	// From Session length: the first shows Days, whose Back is the link to the step before; the
	// second leaves nothing.
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'length');
	await page.getByTestId('step-back').dblclick();
	await questionShown(page, 'days');
	await expect(page).toHaveURL('/onboarding/schedule');
	await expect(page.getByTestId('step-back')).toHaveAttribute('href', '/onboarding/exercises');
});

/** Five days a week on Monday to Saturday, as Profile → Schedule can store them. */
const fiveOfSix = {
	daysPerWeek: 5,
	availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
	preferredTimes: [],
	commitments: []
};
const weekDays = () => query('select days_per_week, available_days from schedules');

test('the week: Days unticked below the days a week stored, Back and Finish later store the days ticked as its number', async ({
	page,
	request
}) => {
	const week = page.getByTestId('available-days');
	for (const leave of ['step-back', 'finish-later'] as const) {
		await profileAction(request, '/profile/schedule?/save', fiveOfSix);
		await gotoHydrated(page, '/onboarding/schedule');
		await stepReady(page, 'schedule');
		await expect(next(page)).toHaveText('Six days, continue');

		// Four ticked under the five stored: leaving saves the step as an edit, the days a week
		// four, where the schema would refuse five sessions on four days.
		for (const name of ['Friday', 'Saturday']) {
			await week.getByRole('checkbox', { name, exact: true }).uncheck();
		}
		await expect(next(page)).toHaveText('Four days, continue');
		await page.getByTestId(leave).click();
		if (leave === 'step-back') {
			await expect(page).toHaveURL('/onboarding/exercises');
			await stepReady(page, 'exercises');
		} else {
			await expect(page).toHaveURL('/today');
		}
		expect(await weekDays(), leave).toEqual([
			{ days_per_week: 4, available_days: ['mon', 'tue', 'wed', 'thu'] }
		]);
		expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
			{ onboarding_completed: [] }
		]);
	}
});

test('the week: an answer an earlier Continue stored, changed back on its question, is saved by Finish later', async ({
	page,
	request
}) => {
	await profileAction(request, '/profile/schedule?/save', { ...schedule, sessionMinutes: 75 });
	const minutesStored = () => query('select session_minutes from schedules');
	await gotoHydrated(page, '/onboarding/schedule');
	await stepReady(page, 'schedule');
	await expect(next(page)).toHaveText('Three days, continue');
	await next(page).click();
	await nextQuestion(page, 'length');
	const minutes = page.getByRole('spinbutton', { name: 'How long is a session?', exact: true });
	await expect(minutes).toHaveValue('75');

	// 90 on Length, then Back: Days' next Continue stores the 90 along with the days.
	await minutes.fill('90');
	await minutes.press('Enter');
	await expect(minutes).toHaveValue('90');
	await page.getByTestId('step-back').click();
	await nextQuestion(page, 'days');
	await next(page).click();
	await nextQuestion(page, 'length');
	await expect(minutes).toHaveValue('90');
	expect(await minutesStored()).toEqual([{ session_minutes: 90 }]);

	// Stepped back to 75, then Finish later: the server holds the 90, so the step saves the 75.
	const fewer = page.getByRole('button', { name: 'Decrease How long is a session?', exact: true });
	for (const shown of ['85', '80', '75']) {
		await fewer.click();
		await expect(minutes).toHaveValue(shown);
	}
	await page.getByTestId('finish-later').click();
	await expect(page).toHaveURL('/today');
	expect(await minutesStored()).toEqual([{ session_minutes: 75 }]);
	expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
		{ onboarding_completed: [] }
	]);
});

test('the week: left as it was or with no day ticked it keeps the days stored, and Continue stores the days ticked', async ({
	page,
	request
}) => {
	await profileAction(request, '/profile/schedule?/save', fiveOfSix);
	const asProfileSaved = [
		{ days_per_week: 5, available_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] }
	];
	const week = page.getByTestId('available-days');

	// Left as it was: Back saves nothing, so Profile's five of six stay.
	await gotoHydrated(page, '/onboarding/schedule');
	await stepReady(page, 'schedule');
	await expect(next(page)).toHaveText('Six days, continue');
	await page.getByTestId('step-back').click();
	await expect(page).toHaveURL('/onboarding/exercises');
	await stepReady(page, 'exercises');
	expect(await weekDays()).toEqual(asProfileSaved);

	// Every day unticked, Days cannot go on: Finish later leaves it as stored, and saves nothing.
	await gotoHydrated(page, '/onboarding/schedule');
	await stepReady(page, 'schedule');
	for (const name of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
		await week.getByRole('checkbox', { name, exact: true }).uncheck();
	}
	await expect(next(page)).toHaveText('Continue');
	await expect(next(page)).toBeDisabled();
	await page.getByTestId('finish-later').click();
	await expect(page).toHaveURL('/today');
	expect(await weekDays()).toEqual(asProfileSaved);

	// Continue on Days, nothing changed: the days a week are the days ticked, six (spec Q2).
	await gotoHydrated(page, '/onboarding/schedule');
	await stepReady(page, 'schedule');
	await expect(next(page)).toHaveText('Six days, continue');
	await next(page).click();
	await nextQuestion(page, 'length');
	expect(await weekDays()).toEqual([
		{ days_per_week: 6, available_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] }
	]);
});

test('review: a line per answer, the lifts by name with an estimate marked, each line coming back to the review', async ({
	page,
	request
}) => {
	await profileAction(request, '/profile/basics?/save', {
		name: 'Niko',
		weightUnit: 'kg',
		distanceUnit: 'km'
	});
	await profileAction(request, '/onboarding/goals?/saveGoal', strengthGoal);
	await profileAction(request, '/profile/schedule?/save', schedule);
	await profileAction(request, '/profile/strength?/save', {
		unknown: false,
		lifts: [
			{ lift: 'weighted_pull_up', source: 'tested', value: 40, unit: 'kg' },
			{ lift: 'back_squat', source: 'set', unit: 'kg', setWeight: 100, setReps: 5, setRpe: 8 }
		]
	});
	await gotoHydrated(page, '/onboarding/review');
	await stepReady(page, 'review');
	// A strength goal only: no running or Muay Thai, so no specifics step and no line for it. The
	// lifts read in the order stored (listCurrentBaselines: when recorded, then the lift's key): one
	// save recorded both at once, so back_squat before weighted_pull_up, the estimate marked ≈.
	expect(await reviewKeys(page)).toEqual(['goals', 'schedule', 'welcome', 'strength', 'not-told']);
	await expect(reviewRow(page, 'goals')).toHaveAccessibleName('Goals Get stronger');
	await expect(reviewRow(page, 'strength')).toHaveAccessibleName(
		/^\s*Lifts Back squat ≈ \d+(\.5)?\s+kg, Weighted pull-up 40\s+kg\s*$/
	);
	await expect(reviewRow(page, 'not-told')).toHaveAccessibleName(
		'Not told Where you train, injuries, favourites, body weight'
	);
	await auditBothThemes(page, 'review');

	// A line → change → Continue: back to the review, not on to body. One more day ticked on Days,
	// then each of the week's questions goes on to the next, and the last to the review.
	const week = reviewRow(page, 'schedule');
	await expect(week).toHaveAccessibleName('Week Three days');
	await week.click();
	await expect(page).toHaveURL('/onboarding/schedule?then=review');
	await stepReady(page, 'schedule');
	await questionShown(page, 'days');
	await expect(page.getByTestId('step-back')).toHaveAttribute('href', '/onboarding/review');
	await expect(next(page)).toHaveText('Three days, continue');
	await page
		.getByTestId('available-days')
		.getByRole('checkbox', { name: 'Thursday', exact: true })
		.check();
	await expect(next(page)).toHaveText('Four days, continue');
	for (const id of ['length', 'times', 'classes']) {
		await next(page).click();
		await nextQuestion(page, id);
		await expect(page).toHaveURL('/onboarding/schedule?then=review');
	}
	await moveOn(page, 'continue', 'review');
	// Session length stored the 60 minutes it showed.
	await expect(reviewRow(page, 'schedule')).toHaveAccessibleName('Week Four days, about an hour');
	expect(await query('select days_per_week from schedules')).toEqual([{ days_per_week: 4 }]);

	// Not told opens the first step not told, and its skip comes back too.
	await reviewRow(page, 'not-told').click();
	await expect(page).toHaveURL('/onboarding/equipment?then=review');
	await stepReady(page, 'equipment');
	await moveOn(page, 'skip', 'review');
	expect(
		await query('select onboarding_completed, onboarding_skipped from athlete_profiles')
	).toEqual([{ onboarding_completed: ['schedule'], onboarding_skipped: ['equipment'] }]);

	// The name's line is an edit, not a return visit: no resume line.
	await reviewRow(page, 'welcome').click();
	await expect(page).toHaveURL('/onboarding?then=review');
	await stepReady(page, 'welcome');
	await expect(page.getByTestId('resume-line')).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('What’s your name?');
	await expect(page.getByTestId('step-back')).toHaveAttribute('href', '/onboarding/review');
});

test('review: a line opens the question it answers by ?q=, from the server’s render, which saves nothing, and Back there returns to the review', async ({
	page,
	request
}) => {
	await profileAction(request, '/onboarding/goals?/saveGoal', {
		...strengthGoal,
		title: 'Fight fit',
		disciplines: ['muay_thai', 'running']
	});
	const url = '/onboarding/specifics?then=review&q=muay-thai';
	// What opening a question could write: the step's answers, and the progress. The first page
	// load makes the profile's row (ensureProfile), with no progress in it.
	const answers = async () => ({
		running: await query('select count(*)::int as n from running_profiles'),
		muayThai: await query('select sessions_per_week::float8 as n from muay_thai_profiles')
	});
	const progress = () =>
		query('select onboarding_step, onboarding_completed, onboarding_skipped from athlete_profiles');
	const none = [{ onboarding_step: null, onboarding_completed: [], onboarding_skipped: [] }];

	// The server renders the question opened, so hydration swaps nothing in for the step's first.
	const html = await (await request.get(url)).text();
	expect(html).toContain('data-question="muay-thai"');
	expect(html).not.toContain('How much do you run?');
	await gotoHydrated(page, url);
	await stepReady(page, 'specifics');
	await questionShown(page, 'muay-thai');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('How much Muay Thai?');
	// Opening a question only shows it.
	expect(await answers()).toEqual({ running: [{ n: 0 }], muayThai: [] });
	expect(await progress()).toEqual(none);
	// Opened there from the review, Back returns to the review (spec §7); unchanged, it saves
	// nothing.
	await expect(page.getByTestId('step-back')).toHaveAttribute('href', '/onboarding/review');
	await page.getByTestId('step-back').click();
	await expect(page).toHaveURL('/onboarding/review');
	await stepReady(page, 'review');
	expect(await answers()).toEqual({ running: [{ n: 0 }], muayThai: [] });
	expect(await progress()).toEqual(none);

	// Changed there, Back saves the step first, as an edit (the step not marked done): the review
	// reads it, and its line opens the question again.
	await gotoHydrated(page, url);
	await stepReady(page, 'specifics');
	await questionShown(page, 'muay-thai');
	const sessions = page.getByTestId('mt-sessions');
	await sessions.click();
	const sessionsSheet = page.getByRole('dialog', { name: 'How many sessions a week?' });
	await sessionsSheet.getByRole('spinbutton').fill('3');
	await sessionsSheet.getByRole('button', { name: 'Use 3', exact: true }).click();
	await expect(sessionsSheet).toBeHidden();
	await expect(sessions).toHaveAccessibleName(/^Sessions a week\s*3$/);
	await page.getByTestId('step-back').click();
	await expect(page).toHaveURL('/onboarding/review');
	await stepReady(page, 'review');
	const line = reviewRow(page, 'muay-thai');
	await expect(line).toHaveAccessibleName('Muay Thai 3 sessions a week');
	expect((await answers()).muayThai).toEqual([{ n: 3 }]);
	expect(await progress()).toEqual(none);
	await line.click();
	await expect(page).toHaveURL(url);
	await stepReady(page, 'specifics');
	await questionShown(page, 'muay-thai');
	await expect(page.getByTestId('step-back')).toHaveAttribute('href', '/onboarding/review');

	// A question the step does not ask is passed over: the step opens at its first.
	await gotoHydrated(page, '/onboarding/specifics?then=review&q=days');
	await stepReady(page, 'specifics');
	await questionShown(page, 'running');
});

test('review: with no days a week the Week line is the one red line, and the button goes to Days', async ({
	page,
	request
}, testInfo) => {
	await profileAction(request, '/onboarding/goals?/saveGoal', strengthGoal);
	await gotoHydrated(page, '/onboarding/review');
	await stepReady(page, 'review');
	const week = reviewRow(page, 'schedule');
	await expect(week).toHaveAccessibleName('Week Pick your days');
	await expect(week).toHaveAttribute('data-danger', '');
	await expect(reviewRow(page, 'goals')).not.toHaveAttribute('data-danger');
	// The red line in the danger colour, and not an alert: nothing was refused.
	const danger = await page.evaluate(() => {
		const probe = document.createElement('span');
		probe.style.color = 'var(--color-danger)';
		document.body.append(probe);
		const colour = getComputedStyle(probe).color;
		probe.remove();
		return colour;
	});
	await expect(week.getByText('Pick your days', { exact: true })).toHaveCSS('color', danger);
	await expect(page.getByRole('alert')).toHaveCount(0);
	await expect(page.getByText('One thing left before I can plan.')).toBeVisible();
	await expect(next(page)).toHaveText('Pick your days');
	await expect(next(page)).toHaveAttribute('href', '/onboarding/schedule?then=review&q=days');
	await captureScreen(page, testInfo, 'onboarding-review-missing');
	await auditBothThemes(page, 'review, the week missing');

	// The button goes to Days, from where the week comes back to the review.
	await next(page).click();
	await expect(page).toHaveURL('/onboarding/schedule?then=review&q=days');
	await stepReady(page, 'schedule');
	await questionShown(page, 'days');
	await expect(page.getByTestId('step-back')).toHaveAttribute('href', '/onboarding/review');
});

test('review: Start coaching refused for a week gone since it loaded turns the Week line red and focuses the button', async ({
	page,
	request
}) => {
	await profileAction(request, '/onboarding/goals?/saveGoal', strengthGoal);
	await profileAction(request, '/profile/schedule?/save', schedule);
	await gotoHydrated(page, '/onboarding/review');
	await stepReady(page, 'review');
	const week = reviewRow(page, 'schedule');
	await expect(week).toHaveAccessibleName('Week Three days');
	await expect(next(page)).toHaveText('Start coaching');
	// Gone since the review loaded (another device, say): the server still checks.
	await query('delete from schedules');
	await next(page).click();
	// The Week line says what is missing, in the button's words, and the button goes there.
	await expect(week).toHaveAccessibleName('Week Pick your days');
	await expect(week).toHaveAttribute('data-danger', '');
	await expect(reviewRow(page, 'goals')).not.toHaveAttribute('data-danger');
	await expect(page.getByText('One thing left before I can plan.')).toBeVisible();
	await expect(next(page)).toHaveText('Pick your days');
	await expect(next(page)).toBeFocused();
	// The refusal reaches a screen reader (spec §10.1): the lede describes the focused button, so
	// its name comes with what is left.
	await expect(next(page)).toHaveAccessibleDescription('One thing left before I can plan.');
	await expect(next(page)).toHaveAttribute('href', '/onboarding/schedule?then=review&q=days');
	await expect(page).toHaveURL('/onboarding/review');
	expect(
		await query('select onboarding_completed_at is null as open from athlete_profiles')
	).toEqual([{ open: true }]);
});

/**
 * Record whether any error shows on the page from now on, even for a frame: a field marked
 * invalid, an alert or the step's error notice. Read it back with `flashed`.
 */
async function watchForErrors(page: Page) {
	await page.evaluate(() => {
		const w = window as unknown as { flashed: boolean };
		w.flashed = false;
		const seen = () =>
			document.querySelector('[aria-invalid="true"], [role="alert"], [data-testid="step-error"]');
		new MutationObserver(() => {
			if (seen()) w.flashed = true;
		}).observe(document.body, { subtree: true, childList: true, attributes: true });
	});
}
const flashed = (page: Page) =>
	page.evaluate(() => (window as unknown as { flashed: boolean }).flashed);

const experienceRows = () => query('select discipline, level, years from discipline_experience');
const completedSteps = () => query('select onboarding_completed from athlete_profiles');

test.describe('leaving a step: Back and Finish later', () => {
	test.beforeEach(async ({ request }) => {
		await profileAction(request, '/onboarding/goals?/saveGoal', strengthGoal);
	});

	test('Back keeps a changed level without marking the step done', async ({ page }) => {
		const errors = trackConsoleErrors(page);
		await gotoHydrated(page, '/onboarding/experience');
		await stepReady(page, 'experience');
		const entry = page.getByTestId('experience-entry');
		await setLevel(page, entry, 'Novice');
		await page.getByTestId('step-back').click();
		await expect(page).toHaveURL('/onboarding/goals');
		await stepReady(page, 'goals');
		expect(await experienceRows()).toEqual([
			{ discipline: 'strength', level: 'novice', years: null }
		]);
		expect(await completedSteps()).toEqual([{ onboarding_completed: [] }]);
		expect(await doneSteps(page)).toEqual([]);

		await gotoHydrated(page, '/onboarding/experience');
		await stepReady(page, 'experience');
		await expect(entry).toHaveAccessibleName(/^General strength\s*Novice/);
		expect(errors).toEqual([]);
	});

	test('a half-filled step that cannot save: Back still goes back, saves nothing and shows no error', async ({
		page
	}) => {
		await gotoHydrated(page, '/onboarding/experience');
		await stepReady(page, 'experience');
		// Years without a level: the level is required, so this entry cannot save yet.
		await page.getByTestId('experience-entry').click();
		const sheet = page.getByRole('dialog', { name: 'General strength' });
		await sheet.getByRole('textbox', { name: /^Years/ }).fill('3');
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await watchForErrors(page);
		await page.getByTestId('step-back').click();
		await expect(page).toHaveURL('/onboarding/goals');
		await stepReady(page, 'goals');
		expect(await flashed(page)).toBe(false);
		expect(await experienceRows()).toEqual([]);
		expect(await completedSteps()).toEqual([{ onboarding_completed: [] }]);
	});

	test('Finish later on a changed step goes to Today, and the change is saved', async ({
		page
	}) => {
		await gotoHydrated(page, '/onboarding/equipment');
		await stepReady(page, 'equipment');
		await whereYouTrain(page, /^Commercial gym/);
		await page.getByTestId('finish-later').click();
		await expect(page).toHaveURL('/today');
		expect(await query('select gym_type from equipment_profiles')).toEqual([
			{ gym_type: 'commercial' }
		]);
		expect(await completedSteps()).toEqual([{ onboarding_completed: [] }]);
	});

	test('opened from the review, Back saves the change and returns to the review', async ({
		page,
		request
	}) => {
		// "I don't know my numbers" told: where you train is the first thing not told.
		await profileAction(request, '/profile/strength?/save', { unknown: true, lifts: [] });
		await gotoHydrated(page, '/onboarding/review');
		await stepReady(page, 'review');
		await expect(reviewRow(page, 'equipment')).toHaveCount(0);
		await expect(reviewRow(page, 'not-told')).toHaveAccessibleName(
			'Not told Where you train, injuries, favourites, body weight'
		);
		await reviewRow(page, 'not-told').click();
		await expect(page).toHaveURL('/onboarding/equipment?then=review');
		await stepReady(page, 'equipment');
		await whereYouTrain(page, /^Commercial gym/);
		await page.getByTestId('step-back').click();
		await expect(page).toHaveURL('/onboarding/review');
		await stepReady(page, 'review');
		await expect(reviewRow(page, 'equipment')).toHaveAccessibleName('Where Commercial gym');
		await expect(reviewRow(page, 'equipment')).toHaveAttribute(
			'href',
			'/onboarding/equipment?then=review&q=where'
		);
		await expect(reviewRow(page, 'not-told')).toHaveAccessibleName(
			'Not told Injuries, favourites, body weight'
		);
		expect(await query('select gym_type from equipment_profiles')).toEqual([
			{ gym_type: 'commercial' }
		]);
		expect(await completedSteps()).toEqual([{ onboarding_completed: [] }]);
	});

	test.describe('with the service worker blocked (page.route must see every request)', () => {
		test.use({ serviceWorkers: 'block' });

		// The step before has its own Back where this one was, under the pointer the click left
		// there. Resting on it must not fetch the welcome's data: leaving the page next would
		// cancel that request, which WebKit reports as a page error.
		test('the pointer resting where Back was starts no request a page load then cancels', async ({
			page
		}) => {
			const errors = trackConsoleErrors(page);
			const welcomeData: string[] = [];
			await page.route('**/onboarding/__data.json?*', (route) => {
				welcomeData.push(route.request().url());
			});
			await gotoHydrated(page, '/onboarding/experience');
			await stepReady(page, 'experience');
			await setLevel(page, page.getByTestId('experience-entry'), 'Novice');
			await page.getByTestId('step-back').click();
			await stepReady(page, 'goals');
			const box = (await page.getByTestId('step-back').boundingBox())!;
			await page.mouse.move(box.x + box.width / 2 + 1, box.y + box.height / 2);
			await page.waitForTimeout(200); // past SvelteKit's 20 ms hover delay
			await gotoHydrated(page, '/onboarding/experience');
			await stepReady(page, 'experience');
			expect(welcomeData).toEqual([]);
			expect(errors).toEqual([]);
		});
	});
});

test.describe('with the service worker blocked (page.route must see every request)', () => {
	test.use({ serviceWorkers: 'block' });

	test('a welcome that does not load says so with Try again, its segments under the header', async ({
		page
	}) => {
		await page.route(chunkOf('src/routes/onboarding/[[step]]/steps/NameStep.svelte'), (route) =>
			route.abort()
		);
		await page.goto('/onboarding');
		const statement = page.getByTestId('editor-error');
		await expect(statement.getByRole('heading', { level: 2 })).toHaveText('This step didn’t load');
		await expect(statement).toContainText(
			'Check your connection. Everything you’ve answered so far is saved.'
		);
		await expect(statement.getByRole('button', { name: 'Try again' })).toBeVisible();
		await expect(next(page)).toHaveCount(0);
		// The statement's placement, not the Name question's: the segments 32 px under the header, as
		// on every other step, rather than the foot's 0.
		await expect(page.locator('.step[data-step="welcome"]')).not.toHaveClass(/\bfoot\b/);
		const header = (await page.locator('.step > header.top').boundingBox())!;
		const segments = (await page.getByTestId('step-progress').boundingBox())!;
		expect(Math.round(segments.y - (header.y + header.height))).toBe(32);
		expect(await audit(page)).toEqual([]);
	});

	// The server renders a step's body empty and its code takes over once it arrives. On a phone the
	// welcome's question sits at the foot, so the Name body's height is held for it (Step.svelte);
	// the goals' question sits at the top, where the body arriving under it moves nothing above it.
	test('a step’s body arrives without moving the question, the segments or Continue: the welcome and the goals', async ({
		page
	}) => {
		for (const [path, body] of [
			['/onboarding', 'src/routes/onboarding/[[step]]/steps/NameStep.svelte'],
			['/onboarding/goals', 'src/lib/ui/profile/GoalsEditor.svelte']
		] as const) {
			const chunk = chunkOf(body);
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			let asked = false;
			await page.route(chunk, async (route) => {
				asked = true;
				await held;
				await route.continue();
			});
			// Not gotoHydrated: the held chunk keeps the network busy.
			await page.goto(path, { waitUntil: 'commit' });
			await expect.poll(() => asked, `${path} asks for its body`).toBe(true);
			await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'true');
			await page.waitForFunction(() => document.fonts.status === 'loaded');
			await expectNoShift(page, {
				boxes: [
					page.locator('[data-question-title]'),
					page.getByTestId('step-progress'),
					next(page)
				],
				action: async () => {
					release();
					await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
				}
			});
			await page.unroute(chunk);
		}
	});

	test('Continue with no connection says so and stays on the step', async ({ page }) => {
		await gotoHydrated(page, '/onboarding/equipment');
		await stepReady(page, 'equipment');
		await page.route('**/onboarding/equipment?/save', (route) =>
			route.abort('internetdisconnected')
		);
		await next(page).click();
		await expect(page.getByTestId('step-error')).toHaveText(
			'Can’t reach the server. Check your connection.'
		);
		await expect(page).toHaveURL('/onboarding/equipment');
		await expect(toastWith(page, 'Saved')).toHaveCount(0);
		expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
			{ onboarding_completed: [] }
		]);
	});

	test('strength’s skip with no connection says so, and leaves the step as it was', async ({
		page,
		request
	}) => {
		await profileAction(request, '/profile/strength?/save', { unknown: false, lifts: [] });
		const progress = () =>
			query('select baselines_unknown, onboarding_completed from athlete_profiles');
		await gotoHydrated(page, '/onboarding/strength');
		await stepReady(page, 'strength');
		const asked = page.getByText('A recent heavy set is enough.');
		await expect(asked).toBeVisible();
		await page.route('**/onboarding/strength?/save', (route) =>
			route.abort('internetdisconnected')
		);
		await skip(page).click();
		const error = page.getByRole('alert').filter({ hasText: 'Can’t reach the server.' });
		await expect(error).toHaveText('Can’t reach the server. Check your connection.');
		await expect(error).toHaveAttribute('data-testid', 'step-error');
		await expect(error).toBeFocused();
		await expect(page).toHaveURL('/onboarding/strength');
		// Nothing was stored, so nothing reads as answered: the lede and the skip link as they were.
		await expect(asked).toBeVisible();
		await expect(page.getByText('Week one finds your numbers.')).toHaveCount(0);
		await expect(skip(page)).toBeEnabled();
		expect(await progress()).toEqual([{ baselines_unknown: false, onboarding_completed: [] }]);

		// Back has nothing to save on its way: the answer was taken back.
		await page.unroute('**/onboarding/strength?/save');
		await page.getByTestId('step-back').click();
		await expect(page).toHaveURL('/onboarding/experience');
		await stepReady(page, 'experience');
		expect(await progress()).toEqual([{ baselines_unknown: false, onboarding_completed: [] }]);
	});

	test('running and Muay Thai: a save refused on a Running line opens Running at it; Muay Thai’s skip that cannot save leaves it as it was', async ({
		page,
		request
	}) => {
		await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('running', 'Run further'));
		await profileAction(request, '/onboarding/goals?/saveGoal', goalIn('muay_thai', 'Fight fit'));
		// The server's own refusal of a longest run, which Muay Thai's Continue gets below: every
		// Continue before it checks Running, so only the server can refuse it there.
		const refused = await request.post('/onboarding/specifics?/save', {
			headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
			multipart: {
				payload: JSON.stringify({
					running: {
						unit: 'km',
						weeklyDistance: null,
						runsPerWeek: null,
						longestRun: 401,
						easyPaceSeconds: null,
						races: [],
						notes: null
					},
					muayThai: null
				}),
				then: 'stay'
			}
		});
		expect(refused.status()).toBe(400);
		const answer = await refused.text();
		expect(answer).toContain('Longest run between 0 and 400');
		expect(await query('select count(*)::int as n from running_profiles')).toEqual([{ n: 0 }]);

		await gotoHydrated(page, '/onboarding/specifics');
		await stepReady(page, 'specifics');
		await questionShown(page, 'running');
		await tellNumber(page, 'run-longest', 'Your longest run?', '16', 'Use 16 km');
		await next(page).click();
		await nextQuestion(page, 'muay-thai');
		await page.route('**/onboarding/specifics?/save', (route) =>
			route.fulfill({ status: 400, contentType: 'application/json', body: answer })
		);
		await next(page).click();
		await questionShown(page, 'running');
		const longest = page.getByTestId('run-longest');
		await expect(longest).toBeFocused();
		await expect(longest).toHaveAttribute('aria-invalid', 'true');
		await expect(page.getByText('Longest run between 0 and 400')).toBeVisible();
		await page.unroute('**/onboarding/specifics?/save');

		// On to Muay Thai, a fight told; its skip, with Running stored, saves the step. With no
		// connection it says so, stays, and the fight is still told: nothing reads as skipped.
		await next(page).click();
		await nextQuestion(page, 'muay-thai');
		await tellNumber(page, 'mt-fights', 'How many fights so far?', '3', 'Use 3');
		await page.route('**/onboarding/specifics?/save', (route) =>
			route.abort('internetdisconnected')
		);
		await skip(page).click();
		const error = page.getByRole('alert').filter({ hasText: 'Can’t reach the server.' });
		await expect(error).toHaveText('Can’t reach the server. Check your connection.');
		await expect(error).toBeFocused();
		await questionShown(page, 'muay-thai');
		await expect(page).toHaveURL('/onboarding/specifics');
		await expect(page.getByTestId('mt-fights')).toHaveAccessibleName('Fights so far 3');
		expect(await query('select fights from muay_thai_profiles')).toEqual([{ fights: null }]);
		expect(await query('select onboarding_completed from athlete_profiles')).toEqual([
			{ onboarding_completed: [] }
		]);
		await page.unroute('**/onboarding/specifics?/save');
	});

	test('the week: Days’ Continue that cannot save, then Back, keeps the days a week stored', async ({
		page,
		request
	}) => {
		await profileAction(request, '/profile/schedule?/save', fiveOfSix);
		await gotoHydrated(page, '/onboarding/schedule');
		await stepReady(page, 'schedule');
		await expect(next(page)).toHaveText('Six days, continue');
		await page.route('**/onboarding/schedule?/save', (route) =>
			route.abort('internetdisconnected')
		);
		await next(page).click();
		await expect(page.getByTestId('step-error')).toHaveText(
			'Can’t reach the server. Check your connection.'
		);
		await questionShown(page, 'days');
		await expect(next(page)).toHaveText('Six days, continue');

		// Back once the connection is back, nothing changed: the save that failed set nothing in the
		// step, so Back has nothing to save, and Profile's five of six stay.
		await page.unroute('**/onboarding/schedule?/save');
		await page.getByTestId('step-back').click();
		await expect(page).toHaveURL('/onboarding/exercises');
		await stepReady(page, 'exercises');
		expect(await weekDays()).toEqual([
			{ days_per_week: 5, available_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] }
		]);
	});

	test('the week: Finish later from Days with no day ticked stores the days as stored, and shows none ticked on its way', async ({
		page,
		request
	}) => {
		await profileAction(request, '/profile/schedule?/save', fiveOfSix);
		await gotoHydrated(page, '/onboarding/schedule');
		await stepReady(page, 'schedule');
		// Days' Continue stores the six ticked; Session length is changed; back on Days, every day
		// unticked, so Days cannot go on.
		await next(page).click();
		await nextQuestion(page, 'length');
		const minutes = page.getByRole('spinbutton', { name: 'How long is a session?', exact: true });
		await minutes.fill('75');
		await minutes.press('Enter');
		await expect(minutes).toHaveValue('75');
		await page.getByTestId('step-back').click();
		await nextQuestion(page, 'days');
		const week = page.getByTestId('available-days');
		const ticked = week.getByRole('checkbox', { checked: true });
		for (const name of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
			await week.getByRole('checkbox', { name, exact: true }).uncheck();
		}
		await expect(ticked).toHaveCount(0);
		await expect(next(page)).toBeDisabled();

		// Finish later saves the length, with Days as stored. While that save is on its way the
		// screen is as the owner left it: no day ticked again.
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		let asked = false;
		await page.route('**/onboarding/schedule?/save', async (route) => {
			asked = true;
			await held;
			await route.continue();
		});
		await page.getByTestId('finish-later').click();
		await expect.poll(() => asked, 'Finish later posts the step').toBe(true);
		await expect(ticked).toHaveCount(0);
		release();
		await expect(page).toHaveURL('/today');
		expect(
			await query('select days_per_week, available_days, session_minutes from schedules')
		).toEqual([
			{
				days_per_week: 6,
				available_days: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
				session_minutes: 75
			}
		]);
		await page.unroute('**/onboarding/schedule?/save');
	});
});
