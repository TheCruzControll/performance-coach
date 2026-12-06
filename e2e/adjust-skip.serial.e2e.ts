/**
 * Adjusting and skipping a planned session (src/routes/(app)/train/session/[key], EditSheetHost,
 * AdjustSheet and SkipSheet): the last owner edits in the UI.
 * - Adjust is one stepper and rows (v2/08b2), shaped by discipline: an exercise's weight, sets,
 *   reps, effort and rest; a run segment's repeats, distance, time, paces and effort; a class's
 *   length and effort. Tapping a row makes it the stepper; Save says what it saves; Add a reason
 *   takes the reason in a step of its own. A value out of range is shown on its stepper,
 *   announced, and nothing is posted; a stale version is 'Your plan changed' with Load the latest.
 * - Skip takes an optional reason; the session then shows its designed skipped state, and Train
 *   shows it Skipped on its day.
 * Each saves the next version with its decision; a reload keeps it. Save is busy while it posts;
 * Close and Escape return focus to what opened the sheet, and after a skip, which takes Change
 * away, to Back. Both are opened from Change (ChangeSheet, v2/08a2): a session's Change, or an
 * exercise's row (v2/08a3), which opens the menu on that exercise.
 *
 * The program is seeded next week (PROGRAM_TZ), so every one of its days is ahead on any weekday.
 * Serial: programs are the one owner's (e2e/program-support.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { weekdayOf } from '../src/lib/domain/calendar';
import { WEEKDAY_INFO } from '../src/lib/domain/profile/catalog';
import { DESKTOP, expectNoSideScroll } from './desktop';
import {
	expectDialogOverPanel,
	expectRightPanel,
	lineDay,
	lineName,
	PROGRAM_TZ,
	seedProgram,
	sessionLine,
	type SeededProgram,
	type SeededSession
} from './program-support';
import {
	captureScreen,
	gotoHydrated,
	query,
	resetTrainingProfile,
	SAME_ORIGIN,
	toastWith,
	trackConsoleErrors
} from './support';

test.use({ timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

const CLIENT = path.resolve(import.meta.dirname, '../.svelte-kit/output/client');
const ADJUST_SHEET = 'src/lib/ui/program/AdjustSheet.svelte';

/** A module's chunk in the build under test (`_app/immutable/chunks/….js`), from Vite's manifest. */
function chunkFile(source: string): string {
	const manifest = JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8')) as Record<
		string,
		{ file: string } | undefined
	>;
	const chunk = manifest[source];
	if (!chunk) throw new Error(`${source} is not in the build under test`);
	return chunk.file;
}

/**
 * Adjust's sheet, titled by its exercise ('Barbell row') or, for a run or a class, by its stepper's
 * question ('How far instead'): the one edit sheet open.
 */
const adjustSheet = (page: Page) => page.getByTestId('edit-sheet');
/** A field of Adjust's that is not the stepper: a row with its value, which makes it the stepper. */
const field = (page: Page, key: string) => adjustSheet(page).getByTestId(`adjust-row-${key}`);
/** Skip's sheet, titled by its session ('Skip Saturday’s run'): the one edit sheet open. */
const skipSheet = (page: Page) => page.getByTestId('edit-sheet');
/** Skip's own reason field (Paper, "Skip it"). */
const skipReason = (page: Page) => skipSheet(page).getByLabel(/^Why, if you want to say/);
const saveIn = (sheet: ReturnType<Page['getByTestId']>) => sheet.getByTestId('edit-save');
const stepper = (page: Page, name: string) =>
	adjustSheet(page).getByRole('spinbutton', { name, exact: true });
/** Change, the session's one menu (ChangeSheet), and an exercise's row, which opens it on that exercise. */
const changeButton = (page: Page) => page.getByTestId('change-session');
const exercise = (page: Page, name: string) =>
	page.getByTestId('exercise').filter({ has: page.getByText(name, { exact: true }) });
const menu = (page: Page) => page.getByTestId('change-sheet');
const menuRow = (page: Page, testId: string) => menu(page).getByTestId(testId);
/** A run's part or a class's metric, and the line under the title, which says its length. */
const facts = (page: Page) => page.getByTestId('session-row');
const when = (page: Page) => page.getByTestId('session-when');
/** A date's weekday, as Skip's title names a day other than today. */
const weekday = (date: string) => WEEKDAY_INFO[weekdayOf(date)].label;
/** A colour token's computed value, as a property set to it reads. */
const tokenColour = (page: Page, token: string) =>
	page.evaluate((name) => {
		const probe = document.createElement('span');
		probe.style.color = `var(${name})`;
		document.body.append(probe);
		const value = getComputedStyle(probe).color;
		probe.remove();
		return value;
	}, token);

/** Open Change, the session's menu, and wait for its rows. */
async function openMenu(page: Page) {
	await changeButton(page).click();
	await expect(menuRow(page, 'move-session')).toBeVisible();
}

/**
 * Open Adjust on an exercise (its row, then the menu's Adjust row), or on the session (a run, a
 * class: Change, then Adjust), and wait for its steppers.
 */
async function openAdjust(page: Page, exerciseName?: string) {
	if (exerciseName) {
		await exercise(page, exerciseName).click();
		await menuRow(page, 'adjust-exercise').click();
	} else {
		await openMenu(page);
		await menuRow(page, 'adjust-session').click();
	}
	await expect(adjustSheet(page).getByRole('spinbutton').first()).toBeVisible();
}

async function openSkip(page: Page) {
	await openMenu(page);
	await menuRow(page, 'skip-session').click();
	await expect(skipReason(page)).toBeVisible();
}

function versionCount() {
	return query<{ n: number }>('select count(*)::int as n from program_versions').then(
		([row]) => row!.n
	);
}

/** The decisions the owner's edits recorded, oldest first. */
function ownerDecisions() {
	return query<{ number: number; kind: string; why: string }>(
		`select v.number, d.kind, d.why
		   from programming_decisions d join program_versions v on v.id = d.version_id
		  where d.decided_by = 'owner'
		  order by d.id`
	);
}

/** The lineage of the exercise named `name` in the session `session` (what `?exercise=` carries). */
async function exerciseLineage(session: string, name: string) {
	const [row] = await query<{ lineage: string }>(
		`select pe.lineage_id::text as lineage
		   from planned_sessions s
		   join planned_exercises pe on pe.session_id = s.id
		   join exercises x on x.id = pe.exercise_id
		  where s.lineage_id = $1 and x.name = $2
		  limit 1`,
		[session, name]
	);
	return row!.lineage;
}

/**
 * Adjust a run's segment through the screen's own action, as another tab of the app would: version
 * 2, with the values `change` gives.
 */
async function adjustSegmentThroughAction(
	request: APIRequestContext,
	lineage: string,
	change: Record<string, number>
) {
	const response = await request.post(`/train/session/${lineage}?/adjustSegment`, {
		headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
		multipart: { payload: JSON.stringify({ sessionLineage: lineage, version: 1, ...change }) }
	});
	expect(await response.json()).toMatchObject({ type: 'success' });
}

/** Skip a session through the screen's own action, as another tab of the app would. */
async function skipThroughAction(request: APIRequestContext, lineage: string) {
	const response = await request.post(`/train/session/${lineage}?/skip`, {
		headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
		multipart: { payload: JSON.stringify({ sessionLineage: lineage, version: 1 }) }
	});
	expect(await response.json()).toMatchObject({ type: 'success' });
}

async function axe(page: Page, label: string) {
	await page.evaluate(() => document.fonts.ready);
	await page.waitForTimeout(500); // the sheet's rise settles: contrast on final colours
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	const found = violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
	expect(found, `axe, ${label}`).toEqual([]);
}

test.describe('a program that starts next week', () => {
	let seeded: SeededProgram;
	/** The `n`th session titled `title` in version 1 (week order). */
	const titled = (title: string, n = 0): SeededSession =>
		seeded.sessions.filter((s) => s.title === title)[n]!;
	const open = (session: SeededSession) => `/train/session/${session.lineage}`;
	/** Train's line for the session, on its day. */
	async function trainCard(page: Page, session: SeededSession) {
		await gotoHydrated(page, '/train');
		return sessionLine(page, session.title, session.date);
	}

	test.beforeEach(async ({ request }) => {
		seeded = await seedProgram(request, { fixture: 'hybrid', start: 'next_week' });
	});

	test('strength: 3 → 4 sets at RPE 7 → 7.5 updates the exercise, as version 2 with its decision', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		const full = titled('Full body');
		await gotoHydrated(page, open(full));
		await expect(exercise(page, 'Barbell row')).toContainText('3 × 8–10');
		await openAdjust(page, 'Barbell row');
		// Titled by the exercise; a set with no load opens on Sets, 'Planned 3' under it, and every
		// other field a row with its value.
		await expect(adjustSheet(page)).toHaveAccessibleName('Barbell row');
		await expect(adjustSheet(page).getByRole('spinbutton')).toHaveCount(1);
		await expect(stepper(page, 'Sets')).toHaveAttribute('aria-valuenow', '3');
		await expect(adjustSheet(page).getByText('Planned 3', { exact: true })).toBeVisible();
		await expect(field(page, 'targetRpe')).toHaveAccessibleName(/^Effort\s+RPE 7$/);
		await expect(saveIn(adjustSheet(page))).toHaveText('Save');

		await adjustSheet(page).getByRole('button', { name: 'Increase Sets' }).click();
		await expect(stepper(page, 'Sets')).toHaveAttribute('aria-valuenow', '4');
		await expect(saveIn(adjustSheet(page))).toHaveText('Save 4 sets');
		// The Effort row becomes the stepper, its input focused; Sets keeps its step as a row.
		await field(page, 'targetRpe').click();
		await expect(stepper(page, 'Target RPE')).toBeFocused();
		await expect(stepper(page, 'Target RPE')).toHaveAttribute('aria-valuenow', '7');
		await expect(field(page, 'sets')).toHaveAccessibleName(/^Sets\s+4$/);
		await adjustSheet(page).getByRole('button', { name: 'Increase Target RPE' }).click();
		await expect(stepper(page, 'Target RPE')).toHaveAttribute('aria-valuenow', '7.5');
		await expect(saveIn(adjustSheet(page))).toHaveText('Save changes');
		await captureScreen(page, testInfo, 'session-adjust');
		// The reason in a step of its own, the steppers kept under it.
		await adjustSheet(page).getByRole('button', { name: 'Add a reason' }).click();
		await expect(adjustSheet(page)).toHaveAccessibleName('Why');
		await adjustSheet(page)
			.getByLabel(/^Kept with the change/)
			.fill('Feeling strong');

		await saveIn(adjustSheet(page)).click();
		await expect(toastWith(page, 'Adjusted Barbell row · version 2')).toBeVisible();
		await expect(adjustSheet(page)).toBeHidden();
		await expect(exercise(page, 'Barbell row')).toBeFocused();
		await expect(exercise(page, 'Barbell row')).toContainText('4 × 8–10');

		const decisions = await ownerDecisions();
		expect(decisions).toHaveLength(1);
		expect(decisions[0]).toMatchObject({ number: 2, kind: 'prescription_adjusted' });
		expect(decisions[0]!.why).toContain('Feeling strong');

		await gotoHydrated(page, open(full));
		await expect(exercise(page, 'Barbell row')).toContainText('4 × 8–10');
		// The RPE is not on the row (a baseline week's row says 'find it'): the exercise's step
		// says it, in its summary, word for word.
		await exercise(page, 'Barbell row').click();
		await expect(menu(page).getByText('4 sets of 8–10, RPE 7.5', { exact: true })).toBeVisible();
		expect(errors).toEqual([]);
	});

	test('strength: a set’s weight, reps and rest, and a range’s two ends, each step and save', async ({
		page
	}) => {
		await gotoHydrated(page, open(titled('Full body')));
		// A loaded set opens on its weight, a share of its 1RM, which steps by half a percent.
		await openAdjust(page, 'Bench press');
		await expect(stepper(page, 'Load')).toHaveValue('70');
		await expect(adjustSheet(page).getByText('Planned 70% of 1RM', { exact: true })).toBeVisible();
		await adjustSheet(page).getByRole('button', { name: 'Increase Load' }).click();
		await expect(saveIn(adjustSheet(page))).toHaveText('Save 70.5% of 1RM');
		await field(page, 'repsMin').click();
		await adjustSheet(page).getByRole('button', { name: 'Increase Reps' }).click();
		await field(page, 'restSeconds').click();
		await adjustSheet(page).getByRole('button', { name: 'Increase Rest' }).click();
		await expect(saveIn(adjustSheet(page))).toHaveText('Save changes');
		await saveIn(adjustSheet(page)).click();
		await expect(toastWith(page, 'Adjusted Bench press · version 2')).toBeVisible();
		await expect(exercise(page, 'Bench press')).toContainText('3 × 6');

		// Read back from the stored prescription.
		await openAdjust(page, 'Bench press');
		await expect(stepper(page, 'Load')).toHaveValue('70.5');
		await expect(field(page, 'repsMin')).toHaveAccessibleName(/^Reps\s+6$/);
		await expect(field(page, 'restSeconds')).toHaveAccessibleName(/^Rest\s+2:15$/);
		// Closed, then the menu: Escape once the sheet has gone and handed the focus back, since an
		// Escape while it is still closing is the closing sheet's own.
		await adjustSheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(adjustSheet(page)).toBeHidden();
		await expect(menuRow(page, 'adjust-exercise')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(menu(page)).toBeHidden();

		// A range's two ends, each its own field.
		await openAdjust(page, 'Barbell row');
		await field(page, 'repsMin').click();
		await adjustSheet(page).getByRole('button', { name: 'Increase Reps, at least' }).click();
		await expect(saveIn(adjustSheet(page))).toHaveText('Save at least 9 reps');
		await field(page, 'repsMax').click();
		await adjustSheet(page).getByRole('button', { name: 'Increase Reps, at most' }).click();
		await saveIn(adjustSheet(page)).click();
		await expect(toastWith(page, 'Adjusted Barbell row · version 3')).toBeVisible();
		await expect(exercise(page, 'Barbell row')).toContainText('3 × 9–11');
	});

	test('run: a part’s distance, paces, time and effort each step and save', async ({ page }) => {
		await gotoHydrated(page, open(titled('Intervals')));
		// The repeated part opens on its distance; its paces are rows, each stepping by a second.
		await openAdjust(page);
		await adjustSheet(page).getByRole('button', { name: 'Increase Distance' }).click();
		await expect(saveIn(adjustSheet(page))).toHaveText('Run 450 m instead');
		await field(page, 'paceMinSecondsPerKm').click();
		await expect(adjustSheet(page)).toHaveAccessibleName('How fast instead');
		await adjustSheet(page).getByRole('button', { name: 'Increase Pace, fastest' }).click();
		await field(page, 'paceMaxSecondsPerKm').click();
		await adjustSheet(page).getByRole('button', { name: 'Increase Pace, slowest' }).click();
		await saveIn(adjustSheet(page)).click();
		await expect(toastWith(page, 'Adjusted Intervals · version 2')).toBeVisible();
		await expect(facts(page).nth(1)).toContainText('6 × 450 m');
		await expect(facts(page).nth(1)).toContainText('3:46 to 4:01 per km');

		// The warm-up, picked: its time leads, stepping by 30 s from 10 min, then its effort.
		await openAdjust(page);
		await adjustSheet(page)
			.getByRole('group', { name: 'Segment' })
			.getByRole('radio')
			.first()
			.check();
		await expect(adjustSheet(page)).toHaveAccessibleName('How long instead');
		await adjustSheet(page).getByRole('button', { name: 'Increase Duration' }).click();
		await expect(saveIn(adjustSheet(page))).toHaveText('Run 10:30 instead');
		await field(page, 'targetRpe').click();
		await expect(adjustSheet(page)).toHaveAccessibleName('How hard instead');
		await adjustSheet(page).getByRole('button', { name: 'Increase Target RPE' }).click();
		await saveIn(adjustSheet(page)).click();
		await expect(toastWith(page, 'Adjusted Intervals · version 3')).toBeVisible();
		await expect(facts(page).nth(0)).toContainText('10:30');
		await expect(facts(page).nth(0)).toContainText('RPE 3.5');
	});

	test('run: the intervals’ repeats 6 → 5 change the whole repeat group and the run’s minutes', async ({
		page
	}, testInfo) => {
		const intervals = titled('Intervals');
		await gotoHydrated(page, open(intervals));
		await expect(facts(page).nth(1)).toContainText('6 × 400 m');
		const minutes = await when(page).textContent();
		await openAdjust(page);

		// Its segments to pick from; the repeat group's first is picked, with its repeats.
		const segments = adjustSheet(page).getByRole('group', { name: 'Segment' }).getByRole('radio');
		await expect(segments).toHaveCount(4);
		await expect(segments.nth(1)).toBeChecked();
		await expect(segments.nth(1)).toHaveAccessibleName(/^6 × Interval 400 m/);
		// It opens on the distance, asked as a question; the repeats and paces are rows.
		await expect(adjustSheet(page)).toHaveAccessibleName('How far instead');
		await expect(stepper(page, 'Distance')).toHaveAttribute('aria-valuenow', '400');
		await expect(field(page, 'paceMinSecondsPerKm')).toHaveAccessibleName(
			/^Fastest pace\s+3:45 per km$/
		);
		await field(page, 'repeats').click();
		await expect(adjustSheet(page)).toHaveAccessibleName('How many times instead');
		await expect(stepper(page, 'Repeats')).toHaveAttribute('aria-valuenow', '6');
		await adjustSheet(page).getByRole('button', { name: 'Decrease Repeats' }).click();
		await expect(saveIn(adjustSheet(page))).toHaveText('Save 5 times');
		await expect(field(page, 'distanceMetres')).toHaveAccessibleName(/^Distance\s+400 m$/);
		await captureScreen(page, testInfo, 'session-adjust-run');

		await saveIn(adjustSheet(page)).click();
		await expect(toastWith(page, 'Adjusted Intervals · version 2')).toBeVisible();
		await expect(facts(page).nth(1)).toContainText('5 × 400 m');
		await expect(when(page)).not.toHaveText(minutes!);
		expect(await ownerDecisions()).toMatchObject([{ number: 2, kind: 'prescription_adjusted' }]);

		await gotoHydrated(page, open(intervals));
		await expect(facts(page).nth(1)).toContainText('5 × 400 m');
	});

	test('Muay Thai: 90 → 60 min at RPE 7.5 updates the detail and Train’s card', async ({
		page
	}) => {
		const thai = titled('Muay Thai class');
		await gotoHydrated(page, open(thai));
		await openAdjust(page);
		// Its length is the stepper, asked as a question; its effort is a row.
		await expect(adjustSheet(page)).toHaveAccessibleName('How long instead');
		await expect(adjustSheet(page).getByRole('spinbutton')).toHaveCount(1);
		await expect(field(page, 'targetRpe')).toHaveAccessibleName(/^Effort\s+RPE 7$/);
		await stepper(page, 'Duration').fill('60');
		await stepper(page, 'Duration').press('Enter');
		await expect(stepper(page, 'Duration')).toHaveAttribute('aria-valuenow', '60');
		await expect(saveIn(adjustSheet(page))).toHaveText('Save 60 min');
		// Its effort, a row until tapped, steps too.
		await field(page, 'targetRpe').click();
		await expect(adjustSheet(page)).toHaveAccessibleName('How hard instead');
		await adjustSheet(page).getByRole('button', { name: 'Increase Target RPE' }).click();
		await expect(field(page, 'durationMinutes')).toHaveAccessibleName(/^Length\s+60 min$/);
		await expect(saveIn(adjustSheet(page))).toHaveText('Save changes');
		await saveIn(adjustSheet(page)).click();
		await expect(toastWith(page, 'Adjusted Muay Thai class · version 2')).toBeVisible();
		await expect(when(page)).toContainText('Evening · 60 min');
		await expect(facts(page).first()).toContainText('Hard · RPE 7.5');
		expect(await ownerDecisions()).toMatchObject([{ number: 2, kind: 'prescription_adjusted' }]);

		await expect(await trainCard(page, thai)).toHaveAttribute(
			'aria-label',
			lineName(thai.date, [lineDay(thai.date, seeded.today), 'Muay Thai class', '60 min'])
		);
		await gotoHydrated(page, open(thai));
		await expect(when(page)).toContainText('Evening · 60 min');
	});

	test('a load the planner set at 72.5 % reads so, stays so when only looked at, and steps by half a percent; a number typed is kept when another row is tapped', async ({
		page
	}) => {
		// Week 2's bench press is 2.5 % up on week 1's: 72.5 % of its 1RM.
		await gotoHydrated(page, open(titled('Full body', 1)));
		await openAdjust(page, 'Bench press');
		await expect(stepper(page, 'Load')).toHaveValue('72.5');
		await expect(
			adjustSheet(page).getByText('Planned 72.5% of 1RM', { exact: true })
		).toBeVisible();
		// Its row tapped only to look at it, then another: as stored, and nothing to save.
		await field(page, 'sets').click();
		await field(page, 'loadValue').click();
		await expect(stepper(page, 'Load')).toBeFocused();
		await field(page, 'sets').click();
		await expect(field(page, 'loadValue')).toHaveAccessibleName(/^Weight\s+72\.5% of 1RM$/);
		await expect(saveIn(adjustSheet(page))).toHaveText('Save');
		// Stepped from it by half a percent: one up is 73 %, two down from there 72 %.
		await field(page, 'loadValue').click();
		await adjustSheet(page).getByRole('button', { name: 'Increase Load' }).click();
		await expect(saveIn(adjustSheet(page))).toHaveText('Save 73% of 1RM');
		await adjustSheet(page).getByRole('button', { name: 'Decrease Load' }).click();
		await adjustSheet(page).getByRole('button', { name: 'Decrease Load' }).click();
		await expect(saveIn(adjustSheet(page))).toHaveText('Save 72% of 1RM');
		// A number typed, then another row tapped with the focus left in the number (iOS Safari
		// does not focus a tapped button): the weight keeps what was typed, and Sets is untouched.
		await stepper(page, 'Load').fill('75');
		await field(page, 'sets').dispatchEvent('click');
		await expect(stepper(page, 'Sets')).toBeFocused();
		await expect(stepper(page, 'Sets')).toHaveAttribute('aria-valuenow', '3');
		await expect(field(page, 'loadValue')).toHaveAccessibleName(/^Weight\s+75% of 1RM$/);
		await expect(saveIn(adjustSheet(page))).toHaveText('Save 75% of 1RM');
		await saveIn(adjustSheet(page)).click();
		await expect(toastWith(page, 'Adjusted Bench press · version 2')).toBeVisible();
	});

	// NumberStepper commits only what was typed (PR 758), so a number only looked at is never read
	// back on blur and rounded to its step.
	test('a distance between its steps, only looked at, is posted as stored, and Save says nothing has changed', async ({
		page,
		request
	}) => {
		// A mile repeat, as another tab's Adjust stores it: 1609 m, between Distance's 100 m steps.
		const intervals = titled('Intervals');
		await adjustSegmentThroughAction(request, intervals.lineage, {
			position: 2,
			distanceMetres: 1609
		});
		await gotoHydrated(page, open(intervals));
		await openAdjust(page);
		await expect(stepper(page, 'Distance')).toHaveAttribute('aria-valuenow', '1609');
		await expect(adjustSheet(page).getByText('Planned 1.61 km', { exact: true })).toBeVisible();
		// Another row, then the distance's own row tapped only to look at it, then left again.
		await field(page, 'repeats').click();
		await field(page, 'distanceMetres').click();
		await expect(stepper(page, 'Distance')).toBeFocused();
		await field(page, 'repeats').click();
		await expect(field(page, 'distanceMetres')).toHaveAccessibleName(/^Distance\s+1\.61 km$/);
		await expect(saveIn(adjustSheet(page))).toHaveText('Save');
		// Saved so, it posts the distance as stored, which the service finds unchanged.
		await saveIn(adjustSheet(page)).click();
		await expect(adjustSheet(page).getByTestId('adjust-failure')).toHaveText('Nothing has changed');
		expect(await versionCount()).toBe(2);
	});

	test('skip with a reason: the designed skipped state, and Skipped on Train’s day', async ({
		page
	}, testInfo) => {
		const easy = titled('Easy run');
		await gotoHydrated(page, open(easy));
		await openSkip(page);
		// Titled by its day and kind; one sentence, the reason's field, and a quiet Skip it with no
		// Add a reason (Paper, "Skip it").
		await expect(skipSheet(page)).toHaveAccessibleName(`Skip ${weekday(easy.date)}’s run`);
		await expect(skipSheet(page).getByTestId('skip-form')).toContainText(
			'The rest of the week stays as it is. A skipped session can’t be moved or changed afterwards.'
		);
		await expect(skipReason(page)).toHaveAttribute('placeholder', 'Sick, travelling, too sore');
		await expect(saveIn(skipSheet(page))).toHaveText('Skip it');
		expect(
			await saveIn(skipSheet(page)).evaluate((el) => getComputedStyle(el).backgroundColor),
			'a quiet button, never amber'
		).toBe(await tokenColour(page, '--color-surface-2'));
		await expect(skipSheet(page).getByRole('button', { name: 'Add a reason' })).toHaveCount(0);
		await skipReason(page).fill('Travelling');
		await saveIn(skipSheet(page)).click();
		await expect(toastWith(page, 'Skipped Easy run · version 2')).toBeVisible();
		await expect(skipSheet(page)).toBeHidden();

		// One sentence above the rows, 'It was' for the rows, and the way to the why in Changes.
		await expect(page.getByTestId('session-skipped')).toHaveText(
			'It stays in the plan as it was. A skipped session can’t be moved or changed.'
		);
		await expect(facts(page)).toHaveText([/^\s*It was\s*Morning · about 30 min\s*$/]);
		await expect(page.getByRole('link', { name: 'See it in Changes' })).toHaveAttribute(
			'href',
			'/train/history'
		);
		await expect(page.getByTestId('session-status')).toHaveText('skipped');
		// Nothing left to change or start: no Change and no action at all.
		await expect(changeButton(page)).toHaveCount(0);
		await expect(page.getByTestId('start-workout')).toHaveCount(0);
		await captureScreen(page, testInfo, 'session-skipped');

		const decisions = await ownerDecisions();
		expect(decisions).toMatchObject([{ number: 2, kind: 'session_skipped' }]);
		expect(decisions[0]!.why).toContain('Travelling');
		expect(
			await query<{ number: number; status: string }>(
				`select v.number, s.status
				   from planned_sessions s
				   join program_version_weeks vw on vw.week_id = s.week_id
				   join program_versions v on v.id = vw.version_id
				  where s.lineage_id = $1
				  order by v.number`,
				[easy.lineage]
			)
		).toEqual([
			{ number: 1, status: 'planned' },
			{ number: 2, status: 'skipped' }
		]);

		const line = await trainCard(page, easy);
		await expect(line).toContainText('Skipped');
		await expect(line).toHaveAttribute('data-status', 'skipped');
		await gotoHydrated(page, open(easy));
		await expect(page.getByTestId('session-skipped')).toBeVisible();
	});

	test('Adjust left open while another tab skips the session: Load the latest closes it onto the skipped state', async ({
		page,
		request
	}) => {
		const full = titled('Full body');
		// The refused save answers 409, which the browser logs against the action it posted to.
		const refused: string[] = [];
		const errors = trackConsoleErrors(page, (msg) => {
			const at = new URL(msg.location().url || 'about:blank');
			const ours =
				msg.text().startsWith('Failed to load resource') &&
				msg.text().includes('409') &&
				`${at.pathname}${at.search}` === `${open(full)}?/adjust`;
			if (ours) refused.push(msg.text());
			return ours;
		});
		await gotoHydrated(page, open(full));
		await openAdjust(page, 'Barbell row');
		await skipThroughAction(request, full.lineage);

		await adjustSheet(page).getByRole('button', { name: 'Increase Sets' }).click();
		await saveIn(adjustSheet(page)).click();
		// The host says it, in place of the steppers: one sentence and a quiet Load the latest.
		await expect(adjustSheet(page)).toHaveAccessibleName('Your plan changed');
		await expect(adjustSheet(page).getByTestId('adjust-conflict')).toHaveText(
			'It changed after you opened this session, so nothing was adjusted. Load the latest and try again.'
		);
		await expect(saveIn(adjustSheet(page))).toHaveText('Load the latest');
		await saveIn(adjustSheet(page)).click();

		await expect(adjustSheet(page)).toBeHidden();
		await expect(page.getByTestId('session-skipped')).toBeVisible();
		expect(await versionCount()).toBe(2);
		expect(refused).toHaveLength(1);
		expect(errors).toEqual([]);
	});

	test('Close and Escape return focus to Adjust and to Skip', async ({ page }) => {
		await gotoHydrated(page, open(titled('Full body')));
		await openAdjust(page, 'Bench press');
		await adjustSheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(adjustSheet(page)).toBeHidden();
		// The menu's Adjust row, which the menu is still open on; Escape closes the menu, to Change.
		await expect(menuRow(page, 'adjust-exercise')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(menu(page)).toBeHidden();
		await expect(exercise(page, 'Bench press')).toBeFocused();

		await openSkip(page);
		await page.keyboard.press('Escape');
		await expect(skipSheet(page)).toBeHidden();
		await expect(menuRow(page, 'skip-session')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(menu(page)).toBeHidden();
		await expect(changeButton(page)).toBeFocused();

		await gotoHydrated(page, open(titled('Intervals')));
		await openAdjust(page);
		await page.keyboard.press('Escape');
		await expect(menuRow(page, 'adjust-session')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(changeButton(page)).toBeFocused();

		// Arriving with ?edit= (the reload after a chunk failed twice), the same: Adjust opens over
		// the exercise's step; its Close returns focus to its row in the menu, and Escape on the menu
		// to the exercise's row on the page.
		const full = titled('Full body');
		const bench = await exerciseLineage(full.lineage, 'Bench press');
		await gotoHydrated(page, `${open(full)}?edit=adjust&exercise=${bench}`);
		await expect(adjustSheet(page).getByRole('spinbutton').first()).toBeVisible();
		await expect(adjustSheet(page)).toContainText('Bench press');
		await adjustSheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(adjustSheet(page)).toBeHidden();
		await expect(menuRow(page, 'adjust-exercise')).toBeFocused();
		await page.keyboard.press('Escape');
		await expect(menu(page)).toBeHidden();
		await expect(exercise(page, 'Bench press')).toBeFocused();
		await expect(page).toHaveURL(new RegExp(`${open(full)}$`));
		expect(await versionCount()).toBe(1);
	});

	test('every sheet and the skipped state pass axe in dark and light', async ({
		page,
		request
	}) => {
		const easy = titled('Easy run');
		await skipThroughAction(request, easy.lineage);
		const variants: [string, SeededSession, () => Promise<void>][] = [
			[
				'strength, a row made the stepper',
				titled('Full body'),
				async () => {
					await openAdjust(page, 'Back squat');
					await field(page, 'targetRpe').click();
					await expect(stepper(page, 'Target RPE')).toBeFocused();
				}
			],
			['run', titled('Intervals'), () => openAdjust(page)],
			['class', titled('Muay Thai class'), () => openAdjust(page)],
			['skip', titled('Intervals'), () => openSkip(page)],
			['skipped', easy, () => expect(page.getByTestId('session-skipped')).toBeVisible()]
		];
		for (const theme of ['dark', 'light'] as const) {
			await gotoHydrated(page, open(easy));
			await page.evaluate(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			for (const [name, session, show] of variants) {
				await gotoHydrated(page, open(session));
				await show();
				await axe(page, `${name}, ${theme}`);
			}
		}
	});

	// A test of its own: beside the sheets' audits above, the menu's ran that test past its 30 s.
	test('the Change menu’s three steps pass axe in dark and light', async ({ page }) => {
		const full = open(titled('Full body'));
		for (const theme of ['dark', 'light'] as const) {
			await gotoHydrated(page, full);
			await page.evaluate(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await gotoHydrated(page, full);
			await openMenu(page);
			await axe(page, `menu, ${theme}`);
			// The pick step, in place in the same sheet.
			await menuRow(page, 'pick-exercise').click();
			await expect(menuRow(page, 'pick-row').first()).toBeVisible();
			await axe(page, `pick step, ${theme}`);
			// The exercise step, from the exercise's own Change.
			await page.keyboard.press('Escape');
			await expect(menu(page)).toBeHidden();
			await exercise(page, 'Bench press').click();
			await expect(menuRow(page, 'adjust-exercise')).toBeVisible();
			await axe(page, `exercise step, ${theme}`);
		}
	});

	test.describe('with the network in the test’s hands', () => {
		// page.route never sees a request from a page the service worker controls on WebKit.
		test.use({ serviceWorkers: 'block' });

		test('an RPE of 11 is shown on its stepper, announced, and nothing is posted', async ({
			page
		}) => {
			const posts: string[] = [];
			page.on('request', (r) => r.method() === 'POST' && posts.push(r.url()));
			await gotoHydrated(page, open(titled('Full body')));
			await openAdjust(page, 'Barbell row');
			await field(page, 'targetRpe').click();
			await stepper(page, 'Target RPE').fill('11');
			await stepper(page, 'Target RPE').press('Tab');
			// Another row made the stepper: the refused value's field is the stepper again, with its
			// error in place of 'Planned', announced and focused.
			await field(page, 'sets').click();
			await expect(field(page, 'targetRpe')).toHaveAccessibleName(/^Effort\s+RPE 11$/);
			await saveIn(adjustSheet(page)).click();

			await expect(stepper(page, 'Target RPE')).toHaveAttribute('aria-invalid', 'true');
			await expect(adjustSheet(page).getByRole('alert')).toHaveText('RPE 5 to 10, in half steps');
			await expect(adjustSheet(page).getByText(/^Planned /)).toHaveCount(0);
			await expect(stepper(page, 'Target RPE')).toBeFocused();
			expect(posts).toEqual([]);
			expect(await versionCount()).toBe(1);

			// Fixed, the error goes, and the adjustment saves.
			await stepper(page, 'Target RPE').fill('8');
			await stepper(page, 'Target RPE').press('Tab');
			await expect(stepper(page, 'Target RPE')).not.toHaveAttribute('aria-invalid', 'true');
			await saveIn(adjustSheet(page)).click();
			await expect(toastWith(page, 'Adjusted Barbell row · version 2')).toBeVisible();
		});

		test('Save is busy while an adjustment or a skip posts, and a second tap posts nothing', async ({
			page
		}) => {
			let posts = 0;
			let release!: () => void;
			let held = new Promise<void>((resolve) => (release = resolve));
			await page.route(
				(url) => url.search === '?/adjustDetails' || url.search === '?/skip',
				async (route) => {
					posts += 1;
					await held;
					await route.continue();
				}
			);
			const thai = titled('Muay Thai class');
			await gotoHydrated(page, open(thai));
			await openAdjust(page);
			await adjustSheet(page).getByRole('button', { name: 'Decrease Duration' }).click();
			const saveAdjust = saveIn(adjustSheet(page));
			await saveAdjust.click();
			await expect(saveAdjust).toHaveAttribute('aria-busy', 'true');
			await expect(saveAdjust).toBeDisabled();
			await saveAdjust.click({ force: true });
			release();
			await expect(toastWith(page, 'Adjusted Muay Thai class · version 2')).toBeVisible();
			await expect(changeButton(page)).toBeFocused();
			expect(posts).toBe(1);

			held = new Promise<void>((resolve) => (release = resolve));
			await openSkip(page);
			const saveSkip = saveIn(skipSheet(page));
			await saveSkip.click();
			await expect(saveSkip).toHaveAttribute('aria-busy', 'true');
			await expect(saveSkip).toBeDisabled();
			await saveSkip.click({ force: true });
			release();
			await expect(toastWith(page, 'Skipped Muay Thai class · version 3')).toBeVisible();
			await page.unrouteAll({ behavior: 'ignoreErrors' });
			expect(posts).toBe(2);
			expect(await versionCount()).toBe(3);
		});

		test('while Adjust’s code is on its way it is titled by its question, and its loading line passes axe in dark and light', async ({
			page
		}) => {
			const chunk = `**/${chunkFile(ADJUST_SHEET)}`;
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(chunk, async (route) => {
				await held;
				await route.continue();
			});
			await gotoHydrated(page, open(titled('Intervals')));
			await openMenu(page);
			await menuRow(page, 'adjust-session').click();
			// Its title from the first: the question of the field it opens on, before its code is here.
			await expect(adjustSheet(page)).toHaveAccessibleName('How far instead');
			await expect(adjustSheet(page).getByTestId('edit-sheet-loading')).toHaveText(
				'Getting it ready…'
			);
			for (const theme of ['dark', 'light'] as const) {
				await page.evaluate((t) => {
					if (t === 'light') document.documentElement.dataset.theme = t;
					else delete document.documentElement.dataset.theme;
				}, theme);
				await axe(page, `Adjust loading, ${theme}`);
			}
			release();
			await expect(stepper(page, 'Distance')).toBeVisible();
			await expect(adjustSheet(page)).toHaveAccessibleName('How far instead');
			await page.evaluate(() => delete document.documentElement.dataset.theme);
		});

		test('after a skip, focus stays on Change while the reload is slow, then goes to Back when Change goes', async ({
			page
		}) => {
			const easy = titled('Easy run');
			await gotoHydrated(page, open(easy));
			await openSkip(page);
			// The reload after the save (invalidateAll), held well past the menu's closing.
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(`**/train/session/${easy.lineage}/__data.json*`, async (route) => {
				await held;
				await route.continue();
			});
			await saveIn(skipSheet(page)).click();
			await expect(toastWith(page, 'Skipped Easy run · version 2')).toBeVisible();
			await expect(menu(page)).toBeHidden();
			// The menu hands the focus back to Change, which the held reload has not yet taken away;
			// held on past the look the page takes 500 ms after the menu closes, so only Change
			// leaving the page can move the focus on.
			await expect(changeButton(page)).toBeFocused();
			await page.waitForTimeout(1000);
			await expect(changeButton(page)).toBeFocused();

			release();
			await expect(page.getByTestId('session-skipped')).toBeVisible();
			await expect(changeButton(page)).toHaveCount(0);
			await expect(page.getByTestId('back-to-train')).toBeFocused();
			await page.unrouteAll({ behavior: 'ignoreErrors' });
		});
	});

	test.describe('on a desktop window', () => {
		test.use(DESKTOP);

		test('Adjust and Skip have hover and focus states, and the sheet opens with nothing scrolling sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, open(titled('Intervals')));
			const change = changeButton(page);
			const colour = () => change.evaluate((el) => getComputedStyle(el).color);
			const resting = await colour();
			await change.hover();
			await expect.poll(colour).not.toBe(resting);
			await page.mouse.move(720, 880);

			// From the keyboard: Change takes focus with a ring, and Enter opens the menu.
			await change.focus();
			await page.keyboard.press('Shift+Tab');
			await page.keyboard.press('Tab');
			await expect(change).toBeFocused();
			expect(await change.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
			expect(await change.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');

			// Change is the right-hand panel (v2/08c); Adjust a centred dialog over it.
			await page.keyboard.press('Enter');
			await expectRightPanel(menu(page));
			await expectNoSideScroll(page);
			await menuRow(page, 'adjust-session').click();
			await expect(adjustSheet(page).getByRole('spinbutton').first()).toBeVisible();
			await expectDialogOverPanel(page, adjustSheet(page), menu(page));
			await expectNoSideScroll(page);
			await captureScreen(page, testInfo, 'session-adjust-desktop');
		});
	});
});
