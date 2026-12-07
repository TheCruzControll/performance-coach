/**
 * A class or other session on /workout/session against the real server (sync 'real'), in focus
 * mode (v2/13f): the fixture's Muay Thai class, seeded as an ad-hoc workout, is its live screen
 * (the title, the class clock, one hint, Finish and Something hurts); Finish, or the × menu's
 * Finish workout, is How was it?: the duration's stepper, the effort question inline, then What
 * kind and the metrics as rows, each opening its sheet, and Add a note under Save; Save is the one
 * way to save and ends the class, stored in Postgres with its minutes, effort and metrics. An
 * ad-hoc conditioning session takes a metric of the owner's own; a refused other.log on a planned
 * class is fixed from the sync sheet; a reload restores what was changed but not saved, on the
 * live screen. Each test asserts only its own workout's rows, by client id. Serial, with the
 * other workout specs that write Postgres (the refused change's test stores a program, which
 * empties the workouts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { CustomMetric } from '../src/lib/domain/training/types';
import type { OtherKit } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { BELOW_DESKTOP_WIDTH, boxOf, DESKTOP, DESKTOP_WIDTHS, expectNoSideScroll } from './desktop';
import { layoutWidth } from './desktop';
import { seedProgram } from './program-support';
import { captureScreen, query } from './support';
import {
	expectFocusColumn,
	gotoWorkout,
	historyAfterDone,
	injectMutation,
	openMenu,
	readOutbox,
	readWorkout,
	seedWorkout,
	workoutDay
} from './workout-support';

let planned: OtherKit;
let kit: OtherKit;
test.beforeAll(async () => {
	planned = (await workoutDay()).other;
	// Ad hoc: the fixture's planned session is not in this database.
	kit = { ...planned, plannedLineage: null, plannedSessionId: null, programId: null };
});

/** The live screen (F7). */
const entry = (page: Page) => page.getByTestId('session-entry');
/** How was it? (F8). */
const after = (page: Page) => page.getByTestId('session-after');
const stepper = (scope: Locator, testId: string) =>
	scope.getByTestId(testId).getByRole('spinbutton');
/** The session's title: the top line's heading, visually hidden. */
const title = (page: Page) => page.getByTestId('workout-header').getByRole('heading', { level: 1 });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const effortGroup = (page: Page) => page.getByTestId('effort');
const effortRadio = (page: Page, n: string) =>
	effortGroup(page).getByRole('radio', { name: n, exact: true });
const save = (page: Page) => page.getByTestId('save-session');
const pill = (page: Page) => page.getByTestId('sync-pill');
const OWN_HINT = 'The clock is all there is to do. Finish when you’re out.';
const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

async function type(field: Locator, text: string) {
	await field.click();
	await field.fill(text);
	await field.press('Enter');
}

/** Closes the open sheets, the top one first, back to the page. */
async function closeSheets(page: Page) {
	const open = page.locator('dialog[open]');
	for (let n = await open.count(); n > 0; n--) {
		await page.keyboard.press('Escape');
		await expect(open).toHaveCount(n - 1);
	}
}

/** Effort `n`, picked on the page: a pick applies at once. */
async function effort(page: Page, n: string) {
	await effortRadio(page, n).check();
	await expect(effortRadio(page, n)).toBeChecked();
}

/** A metric's own sheet, opened from its row on the page: its control (MetricField). */
async function metric(page: Page, key: string) {
	await page.getByTestId(`keep-${key}`).click();
	const field = page.getByTestId(`metric-${key}`);
	await expect(field).toBeVisible();
	return field;
}

/** The note's sheet, opened from the link under Save. */
async function notesSheet(page: Page) {
	await page.getByTestId('session-note').click();
	await expect(sheet(page, 'A note about this session')).toBeVisible();
	return sheet(page, 'A note about this session');
}

/** Opens the session page against the real server, the store connected. */
async function open(page: Page) {
	await gotoWorkout(page, 'other', { sync: 'real' });
	await expect(page.locator('main#main[data-store]')).toBeAttached();
}

/** Finish on the live screen: How was it? comes, with its heading focused. */
async function toAfter(page: Page) {
	await page.getByTestId('class-finish').click();
	await expect(after(page)).toBeVisible();
	await expect(after(page).getByRole('heading', { name: 'How was it?' })).toBeFocused();
}

/** The live screen, then How was it?: the page as Save is reached. */
async function openAfter(page: Page) {
	await open(page);
	await toAfter(page);
}

/** The workout's stored finish. */
const finishOf = async (workoutId: string) =>
	(
		await query<{ status: string; seconds: number | null; rpe: number | null }>(
			`select status, duration_s as seconds, session_rpe::float8 as rpe
			   from workouts where client_id = $1`,
			[workoutId]
		)
	)[0];

const recordOf = async (workoutId: string) =>
	query<{
		id: string;
		kind: string;
		minutes: number;
		rpe: number | null;
		metrics: CustomMetric[];
		notes: string | null;
	}>(
		`select w.id::text as id, o.kind, o.duration_minutes as minutes, o.rpe::float8 as rpe,
		        o.metrics, o.notes
		   from other_session_records o join workouts w on w.id = o.workout_id
		  where w.client_id = $1`,
		[workoutId]
	);

/** axe in both themes: the page as it is, then in the light theme. */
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

const ROUNDS = { key: 'rounds', label: 'Rounds', unit: null } as const;
const SPARRED = { key: 'sparred', label: 'Sparred', unit: null } as const;

test.describe('logging an other session', () => {
	test('the class: 90 min, RPE 8, rounds 6, sparred yes, and Postgres has those metrics', async ({
		page
	}, testInfo) => {
		const workoutId = await seedWorkout(page, kit);
		await open(page);
		await expect(title(page)).toHaveText('Muay Thai class');

		// The live screen (F7): the title, the class clock, one hint, and the two ways out.
		await expect(page).toHaveTitle('Muay Thai class · Session · Performance Coach');
		await expect(page.getByTestId('session-label')).toHaveText('Muay Thai class');
		await expect(page.getByTestId('stopwatch')).toHaveAccessibleName(/^Class time, 12:\d\d$/);
		await expect(page.getByTestId('session-hint')).toHaveText(OWN_HINT);
		await expect(page.getByTestId('class-finish')).toHaveText('Finish');
		await expect(page.getByTestId('session-hurts')).toHaveText('Something hurts');
		await expect(after(page)).toHaveCount(0);
		await expect(page.getByTestId('save-session')).toHaveCount(0);
		await captureScreen(page, testInfo, 'workout-muay-thai-live');
		await audit(page, 'the live class');

		// Finish is How was it? (F8): the top line's way back, and the focus on its heading.
		await toAfter(page);
		await expect(after(page).getByRole('heading', { level: 2 })).toHaveText('How was it?');
		await expect(page).toHaveTitle('How was it? · Session · Performance Coach');
		await expect(page.getByTestId('keep-going')).toHaveText(/^\s*Workout\s*$/);
		await expect(page.getByTestId('session-kind')).toContainText('Class');
		// The stopwatch's minutes until changed: the workout started 12 minutes ago.
		await expect(stepper(after(page), 'session-duration')).toHaveValue(/^1[23]$/);
		// The effort question is on the page, none picked, and Leave it out waits for a pick.
		await expect(page.getByTestId('effort-clear')).toBeHidden();
		await expect(effortGroup(page).getByRole('radio')).toHaveCount(10);
		await expect(effortGroup(page).getByRole('radio', { checked: true })).toHaveCount(0);
		await expect(effortGroup(page)).toContainText('How hard was it?');
		// A session of your own: the fixture's metrics are rows with their values, and the last row
		// is the one that adds another.
		await expect(page.getByTestId('keep-rounds')).toContainText('6');
		await expect(page.getByTestId('keep-sparred')).toContainText('No');
		await expect(page.getByTestId('add-metric')).toContainText('Add something to track');
		await expect((await metric(page, 'rounds')).getByRole('spinbutton')).toHaveValue('6');
		await audit(page, 'a metric’s sheet over How was it?');
		await closeSheets(page);
		// Save ends the class whatever was changed: it is there, enabled, with no status word.
		await expect(save(page)).toHaveText('Save class');
		await expect(save(page)).toBeEnabled();
		await expect(page.getByTestId('session-status')).toHaveCount(0);

		// What kind is a pick: a tap picks and closes, and the row says it.
		await page.getByTestId('session-kind').click();
		await sheet(page, 'What kind').getByRole('radio', { name: 'Sparring' }).click();
		await expect(sheet(page, 'What kind')).toBeHidden();
		await expect(page.getByTestId('session-kind')).toContainText('Sparring');
		await expect(save(page)).toHaveText('Save session');
		await page.getByTestId('session-kind').click();
		await sheet(page, 'What kind').getByRole('radio', { name: 'Class' }).click();
		await expect(page.getByTestId('session-kind')).toContainText('Class');
		await expect(save(page)).toHaveText('Save class');

		await type(stepper(after(page), 'session-duration'), '90');
		await effort(page, '8');
		// Leave it out takes the pick back; a pick again.
		await page.getByTestId('effort-clear').click();
		await expect(effortGroup(page).getByRole('radio', { checked: true })).toHaveCount(0);
		await effort(page, '8');
		await audit(page, 'the effort question on the page');
		await (await metric(page, 'sparred')).getByRole('switch', { name: 'Sparred' }).check();
		await closeSheets(page);
		await expect(page.getByTestId('keep-sparred')).toContainText('Yes');
		await captureScreen(page, testInfo, 'workout-muay-thai');

		// Nothing has been sent but the workout's start: the values are a draft until Save.
		await synced(page);
		expect(await recordOf(workoutId)).toEqual([]);
		await save(page).click();
		await historyAfterDone(page);
		// Finished, or History's detail, never the screen it came from.
		await expect(page).not.toHaveTitle(/^How was it\?/);

		await synced(page);
		expect(await recordOf(workoutId)).toEqual([
			{
				id: expect.any(String),
				kind: 'class',
				minutes: 90,
				rpe: 8,
				metrics: [
					{ ...ROUNDS, value: 6 },
					{ ...SPARRED, value: true }
				],
				notes: null
			}
		]);
		// Save finished the class with its 90 minutes and its effort: not the stopwatch's.
		expect(await finishOf(workoutId)).toEqual({ status: 'completed', seconds: 5400, rpe: 8 });
	});

	test('an ad-hoc conditioning session with a metric of the owner’s own: Bike calories 120', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, {
			...kit,
			title: 'Conditioning',
			sessionType: 'conditioning',
			discipline: 'athletic',
			other: { kind: 'conditioning', durationMinutes: 30, targetRpe: null, metrics: [] }
		});
		await open(page);
		// A session of your own: the clock is all there is to do, and no lighter format to swap to.
		await expect(page.getByTestId('session-hint')).toHaveText(OWN_HINT);
		await toAfter(page);
		// It has no metrics yet, and one way to add: its quiet last row.
		await expect(after(page).locator('[data-testid^="keep-"]')).toHaveCount(0);
		await page.getByTestId('add-metric').click();
		const adding = sheet(page, 'Add something to track');
		await expect(adding).toContainText('Name it once and pick number, yes or no, or a few words.');
		// A name it cannot use is said at the field, and nothing is added.
		await adding.getByTestId('confirm-metric').click();
		await expect(adding).toContainText('Name the metric');
		await adding.getByTestId('metric-name').fill('Bike calories');
		await adding.getByTestId('confirm-metric').click();
		await expect(adding).toBeHidden();
		await page.getByTestId('keep-bike_calories').click();
		// A fraction typed into a new metric (it starts at 0, a whole number) is kept, not rounded.
		const calories = page.getByTestId('metric-bike_calories');
		await type(calories.getByRole('spinbutton'), '120.5');
		await expect(calories.getByRole('spinbutton')).toHaveValue('120.5');
		await closeSheets(page);
		await expect(page.getByTestId('keep-bike_calories')).toContainText('120.5');
		await expect(save(page)).toHaveText('Save session');
		await save(page).click();
		await historyAfterDone(page);

		await synced(page);
		expect(await recordOf(workoutId)).toEqual([
			expect.objectContaining({
				kind: 'conditioning',
				metrics: [{ key: 'bike_calories', label: 'Bike calories', unit: null, value: 120.5 }]
			})
		]);
		expect((await finishOf(workoutId))?.status).toBe('completed');
	});

	test('a reload restores what was changed and not saved, and nothing was sent', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, kit);
		await openAfter(page);
		await synced(page);
		const drafted = () => readWorkout(page, workoutId).then((w) => w?.device);
		await effort(page, '6');
		await (await metric(page, 'sparred')).getByRole('switch', { name: 'Sparred' }).check();
		await closeSheets(page);
		await expect(page.getByTestId('session-note')).toHaveText('Add a note');
		await (await notesSheet(page)).getByTestId('session-notes').fill('Clinch work');
		await page.getByTestId('save-note').click();
		await expect(sheet(page, 'A note about this session')).toBeHidden();
		await expect(page.getByTestId('session-note')).toHaveText('Change the note');
		// Typed and still focused: no Enter, no blur, yet each number is kept as it is typed.
		await (await metric(page, 'rounds')).getByRole('spinbutton').fill('5');
		await expect.poll(drafted).toMatchObject({
			session: {
				metrics: expect.arrayContaining([expect.objectContaining({ key: 'rounds', value: 5 })])
			}
		});
		// A reload on How was it? is the live screen again.
		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(entry(page)).toBeVisible();
		await expect(after(page)).toHaveCount(0);
		await toAfter(page);
		await stepper(after(page), 'session-duration').fill('75');
		await expect.poll(drafted).toMatchObject({ session: { durationMinutes: 75 } });

		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await expect(entry(page)).toBeVisible();
		await toAfter(page);
		await expect(stepper(after(page), 'session-duration')).toHaveValue('75');
		await expect(effortRadio(page, '6')).toBeChecked();
		await expect((await metric(page, 'rounds')).getByRole('spinbutton')).toHaveValue('5');
		await closeSheets(page);
		await expect(
			(await metric(page, 'sparred')).getByRole('switch', { name: 'Sparred' })
		).toBeChecked();
		await closeSheets(page);
		await expect(page.getByTestId('session-note')).toHaveText('Change the note');
		const noting = await notesSheet(page);
		await expect(noting.getByTestId('session-notes')).toHaveValue('Clinch work');
		await closeSheets(page);
		expect(await readOutbox(page)).toEqual([]);
		expect(await recordOf(workoutId)).toEqual([]);
	});

	test('Leave it out takes a picked effort back: Save sends none, and Postgres has the effort null', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, kit);
		await openAfter(page);
		await type(stepper(after(page), 'session-duration'), '90');
		await effort(page, '8');
		await page.getByTestId('effort-clear').click();
		await expect(effortGroup(page).getByRole('radio', { checked: true })).toHaveCount(0);
		await save(page).click();
		await historyAfterDone(page);

		await synced(page);
		expect((await recordOf(workoutId)).map((r) => [r.minutes, r.rpe])).toEqual([[90, null]]);
		expect(await finishOf(workoutId)).toEqual({ status: 'completed', seconds: 5400, rpe: null });
	});

	test('a typed note dismissed with Escape or Close is not kept, here or on the server', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, kit);
		await openAfter(page);
		const link = page.getByTestId('session-note');

		await (await notesSheet(page)).getByTestId('session-notes').fill('Dropped by Escape');
		await page.keyboard.press('Escape');
		await expect(sheet(page, 'A note about this session')).toBeHidden();
		await expect(link).toHaveText('Add a note');
		await expect((await notesSheet(page)).getByTestId('session-notes')).toHaveValue('');

		await sheet(page, 'A note about this session')
			.getByTestId('session-notes')
			.fill('Dropped by Close');
		await sheet(page, 'A note about this session').getByRole('button', { name: 'Close' }).click();
		await expect(sheet(page, 'A note about this session')).toBeHidden();
		await expect(link).toHaveText('Add a note');
		await expect((await notesSheet(page)).getByTestId('session-notes')).toHaveValue('');
		await closeSheets(page);

		await type(stepper(after(page), 'session-duration'), '90');
		await save(page).click();
		await historyAfterDone(page);
		await synced(page);
		expect(await recordOf(workoutId)).toEqual([expect.objectContaining({ notes: null })]);
	});

	test('the note’s sheet gives the focus back to Add a note, after Save note and after Escape', async ({
		page
	}) => {
		await seedWorkout(page, kit);
		await openAfter(page);
		const link = page.getByTestId('session-note');

		await (await notesSheet(page)).getByTestId('session-notes').fill('Clinch work');
		await page.getByTestId('save-note').click();
		await expect(sheet(page, 'A note about this session')).toBeHidden();
		await expect(link).toBeFocused();

		await link.click();
		await expect(sheet(page, 'A note about this session')).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(sheet(page, 'A note about this session')).toBeHidden();
		await expect(link).toBeFocused();
	});

	test('a saved note reaches the server once: one record with the note, one other.log, one finish', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, kit);
		await openAfter(page);
		await synced(page);
		await type(stepper(after(page), 'session-duration'), '90');
		await (await notesSheet(page)).getByTestId('session-notes').fill('Clinch work');
		await page.getByTestId('save-note').click();
		// The note is a draft until Save: nothing has been sent, or waits to be.
		await expect(sheet(page, 'A note about this session')).toBeHidden();
		expect(await readOutbox(page)).toEqual([]);
		expect(await recordOf(workoutId)).toEqual([]);
		await save(page).click();
		await historyAfterDone(page);
		await synced(page);

		expect(await recordOf(workoutId)).toEqual([
			expect.objectContaining({ minutes: 90, notes: 'Clinch work' })
		]);
		const sent = await query<{ type: string; n: number }>(
			`select type, count(*)::int as n from sync_mutations
			  where workout_client_id = $1 and type in ('other.log', 'workout.finish')
			  group by type order by type`,
			[workoutId]
		);
		expect(sent).toEqual([
			{ type: 'other.log', n: 1 },
			{ type: 'workout.finish', n: 1 }
		]);
	});

	test('Something hurts reports the pain and goes to How was it?; Save then ends the class', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, kit);
		await open(page);
		await page.getByTestId('session-hurts').click();
		const pain = page.getByTestId('pain-sheet');
		await expect(pain).toBeVisible();
		await pain.getByTestId('pain-end').click();
		await expect(pain).toBeHidden();
		await expect(after(page)).toBeVisible();
		// No dialog is left holding the page, and the heading has the focus.
		await expect(after(page).getByRole('heading', { name: 'How was it?' })).toBeFocused();
		await type(stepper(after(page), 'session-duration'), '40');
		await save(page).click();
		await historyAfterDone(page);

		await synced(page);
		const [reports] = await query<{ n: number }>(
			`select count(*)::int as n from pain_reports p join workouts w on w.id = p.workout_id
			  where w.client_id = $1`,
			[workoutId]
		);
		expect(reports!.n).toBe(1);
		expect(await finishOf(workoutId)).toEqual({ status: 'completed', seconds: 2400, rpe: null });
	});

	test('the × menu has Swap to a lighter session and Ask the coach; its Finish workout is How was it?, and Back is the clock', async ({
		page
	}) => {
		await seedWorkout(page, kit);
		await open(page);
		const menu = await openMenu(page);
		await expect(menu.getByTestId('menu-ask-coach')).toHaveAttribute('href', /^\/coach\?ask=/);
		// Swap opens What happened? at its options: Muay Thai's class steps down to technique,
		// which sets What kind (a draft, as any change).
		await menu.getByTestId('menu-swap').click();
		const swap = sheet(page, 'What happened?');
		await expect(swap.getByTestId('session-swap')).toBeVisible();
		await swap.getByTestId('session-swap-option').filter({ hasText: 'Technical' }).click();
		await expect(swap).toBeHidden();
		await expect(entry(page)).toBeVisible();
		await expect(page.getByTestId('class-finish')).toBeVisible();

		const again = await openMenu(page);
		await again.getByTestId('menu-finish').click();
		await expect(after(page)).toBeVisible();
		await expect(page).toHaveTitle('How was it? · Session · Performance Coach');
		await expect(after(page).getByRole('heading', { name: 'How was it?' })).toBeFocused();
		await expect(page.getByTestId('session-kind')).toContainText('Technical');
		// Its way back is in the ×'s place, and the menu is not there.
		await expect(page.getByTestId('workout-menu-button')).toHaveCount(0);
		await page.getByTestId('keep-going').click();
		await expect(entry(page)).toBeVisible();
		await expect(page).toHaveTitle('Muay Thai class · Session · Performance Coach');
		await expect(page.getByTestId('class-finish')).toBeFocused();
		// The values changed there are the draft: Finish shows them again.
		await toAfter(page);
		await expect(page.getByTestId('session-kind')).toContainText('Technical');
	});

	test('the × menu pauses the class clock, the hint says where it resumes, and Resume starts it again', async ({
		page
	}) => {
		await seedWorkout(page, kit);
		await open(page);
		const clock = page.getByTestId('stopwatch');
		await expect(clock).toHaveAccessibleName(/^Class time, 12:\d\d$/);
		await expect(page.getByTestId('session-hint')).toHaveText(OWN_HINT);

		// Pause: the clock stops and the hint says the × menu resumes it.
		const menu = await openMenu(page);
		await expect(menu.getByTestId('menu-pause')).toHaveText('Pause the clock');
		await menu.getByTestId('menu-pause').click();
		await expect(menu).toBeHidden();
		await expect(clock).toHaveAccessibleName(/^Class time, 12:\d\d, paused$/);
		await expect(page.getByTestId('session-hint')).toHaveText('Paused. The × menu resumes it.');
		const stopped = await clock.getAttribute('aria-label');
		await page.waitForTimeout(1500);
		expect(await clock.getAttribute('aria-label'), 'a paused clock stands still').toBe(stopped);

		// The promise is kept: the menu has Resume, and the hint is the plan's again.
		const again = await openMenu(page);
		await expect(again.getByTestId('menu-pause')).toHaveText('Resume the clock');
		await again.getByTestId('menu-pause').click();
		await expect(again).toBeHidden();
		await expect(clock).toHaveAccessibleName(/^Class time, 12:\d\d$/);
		await expect(page.getByTestId('session-hint')).toHaveText(OWN_HINT);
	});

	test('discarding the class from the × menu leaves the page’s own title in the tab', async ({
		page
	}) => {
		await seedWorkout(page, kit);
		await open(page);
		await expect(page).toHaveTitle('Muay Thai class · Session · Performance Coach');
		const menu = await openMenu(page);
		await menu.getByTestId('menu-discard').click();
		await page.getByTestId('confirm-discard').click();
		await expect(page.getByTestId('workout-empty')).toBeVisible();
		await expect(page).toHaveTitle('Session · Performance Coach');
	});

	test('a refused other.log on a planned class: Fix opens the fields with the error at that metric, and the corrected change lands once', async ({
		page,
		request
	}) => {
		const seeded = await seedProgram(request, { fixture: 'today', start: 'this_week' });
		const lineage = seeded.sessions.find((s) => s.title === 'Muay Thai class')!.lineage;
		const [session] = await query<{ id: string; metrics: CustomMetric[] }>(
			`select s.id, d.metrics from planned_sessions s
			   join planned_session_details d on d.session_id = s.id
			  where s.lineage_id = $1`,
			[lineage]
		);
		const workoutId = await seedWorkout(page, {
			...planned,
			plannedSessionId: session!.id,
			plannedLineage: lineage,
			programId: seeded.programId,
			other: { ...planned.other, metrics: session!.metrics }
		});
		await open(page);
		await synced(page);
		const rounds = session!.metrics.find((m) => m.key === 'rounds')!;
		const bad = createMutation('other.log', {
			workoutId,
			at: new Date().toISOString(),
			payload: {
				kind: 'class',
				durationMinutes: 90,
				rpe: 8,
				metrics: [rounds, { key: 'kicks', label: 'Kicks', unit: null, value: 40 }],
				notes: null
			}
		});
		await injectMutation(page, bad);

		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		const issue = page.getByTestId('sync-sheet').getByTestId('sync-issue');
		// The change and why are the dialog's sentence (v2/12c).
		await expect(page.getByTestId('sync-sheet')).toHaveAccessibleDescription(
			/^Session details\. .*Metric: Kicks is not one of this session’s metrics/
		);
		await issue.getByTestId('fix-change').click();

		const fix = page.getByTestId('other-fix');
		await expect(fix.getByTestId('fix-reason')).toContainText('Kicks is not one of');
		await expect(fix.getByTestId('fix-reason')).toContainText('Not sent. ');
		await expect(fix.getByTestId('save-fix')).toHaveText('Save and send');
		await expect(fix.getByTestId('metric-kicks')).toContainText(
			'Kicks is not one of this session’s metrics'
		);
		// A metric the plan has stays; only the one it lacks can go.
		await expect(fix.getByTestId('metric-rounds').getByTestId('remove-metric')).toHaveCount(0);
		await audit(page, 'the Fix editor');
		await fix.getByTestId('metric-kicks').getByTestId('remove-metric').click();
		await fix.getByTestId('save-fix').click();

		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		expect(await recordOf(workoutId)).toEqual([
			expect.objectContaining({ kind: 'class', minutes: 90, rpe: 8, metrics: [rounds] })
		]);
		const ledger = await query(`select 1 from sync_mutations where mutation_id = $1`, [bad.id]);
		expect(ledger).toHaveLength(1);
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('the live screen is the 390 px column, Finish where Paper puts it; How was it? by keyboard, with hover and focus states', async ({
		page
	}, testInfo) => {
		await seedWorkout(page, kit);
		await open(page);
		// The sync word is no button once everything is saved, so the Tab order below is the screen's.
		await synced(page);

		// The column: 390 px, centred across the layout and down the room under the top line (Paper 13;
		// the scrollbar's gutter is not the window's, so the layout's width is measured). Finish is the
		// first thing of its foot: 72 px, then 20 + the 22 px link + 40 to the column's foot (Paper's
		// 594 to 676), so where it sits follows from the column's measured height H, centred in the
		// room (spec 12.1: top 84 + (776 - H) / 2; Finish 522 to 594 when the hint wraps to two lines).
		await expectFocusColumn(page, entry(page));
		const live = await boxOf(entry(page));
		expect(
			Math.abs(live.x - ((await layoutWidth(page)) - 390) / 2),
			`the column starts ${live.x}px in, not at the centre less half its width`
		).toBeLessThanOrEqual(1);
		expect(Math.abs(live.width - 390), 'the column is 390 px wide').toBeLessThanOrEqual(1);
		const finish = await boxOf(page.getByTestId('class-finish'));
		// Paper's Finish y 522 is for a hint of two lines; each more line makes the column taller by
		// its height and moves Finish down by half of it (the column stays centred, Finish keeps its
		// distance from the foot). The lines are the text's own boxes, not a computed line-height. The
		// hints are a grid that stacks the hidden other state's words with the shown ones in one cell,
		// so the cell is as tall as the one with more lines (the grid stretches both to it): count both.
		const hint = await page.getByTestId('session-hint').evaluate((el) => {
			const measure = (p: Element) => {
				const range = document.createRange();
				range.selectNodeContents(p);
				const tops = new Set([...range.getClientRects()].map((r) => Math.round(r.top)));
				return { lines: tops.size, height: p.getBoundingClientRect().height };
			};
			return [...el.parentElement!.children]
				.map(measure)
				.reduce((a, b) => (b.lines > a.lines ? b : a));
		});
		expect(hint.lines, 'the hint is on at least one line').toBeGreaterThanOrEqual(1);
		const paper = 522 + ((hint.lines - 2) * (hint.height / hint.lines)) / 2;
		expect(
			Math.abs(finish.y - paper),
			`Finish is ${finish.y}px down, not ${paper} (Paper's 522 for a hint of two lines; ${hint.lines} here)`
		).toBeLessThanOrEqual(1);
		const footer = live.y + live.height - (finish.y + finish.height);
		expect(
			Math.abs(footer - 82),
			`Finish ends ${footer}px above the column's foot, not 82`
		).toBeLessThanOrEqual(1);
		expect(Math.abs(finish.height - 72), 'Finish is 72 px tall').toBeLessThanOrEqual(1);
		for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
		}
		await page.setViewportSize(DESKTOP.viewport);
		await captureScreen(page, testInfo, 'desktop-workout-muay-thai-live');
		await audit(page, 'the live class on a desktop');

		// Finish by keyboard: it is the first stop, Something hurts the second, both with a ring.
		const finishButton = page.getByTestId('class-finish');
		await page.getByTestId('workout-menu-button').focus();
		await page.keyboard.press('Tab');
		await expect(finishButton).toBeFocused();
		expect(await finishButton.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
		await page.keyboard.press('Tab');
		await expect(page.getByTestId('session-hurts')).toBeFocused();
		await page.keyboard.press('Shift+Tab');
		await expect(finishButton).toBeFocused();
		// Hover tints Finish.
		await page.mouse.move(0, 0);
		const fill = () => finishButton.evaluate((el) => getComputedStyle(el).backgroundColor);
		const resting = await fill();
		await finishButton.hover();
		await expect.poll(fill).not.toBe(resting);
		await page.keyboard.press('Enter');
		await expect(after(page)).toBeVisible();

		await expectFocusColumn(page, after(page), { down: false });
		const main = await boxOf(after(page));
		expect(Math.abs(main.width - 390), `the column is ${main.width}px`).toBeLessThanOrEqual(1);
		const right = (await layoutWidth(page)) - (main.x + main.width);
		expect(Math.abs(main.x - right), `gaps ${main.x} and ${right}`).toBeLessThanOrEqual(1);
		for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
		}
		await page.setViewportSize(DESKTOP.viewport);

		// The duration by keyboard: arrows nudge a minute, PageUp five, and minutes typed.
		const minutes = stepper(after(page), 'session-duration');
		await minutes.focus();
		expect(await minutes.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
		const from = Number(await minutes.getAttribute('aria-valuenow'));
		await minutes.press('ArrowUp');
		await expect(minutes).toHaveAttribute('aria-valuenow', String(from + 1));
		await minutes.press('PageUp');
		await expect(minutes).toHaveAttribute('aria-valuenow', String(from + 6));
		const rounds = (await metric(page, 'rounds')).getByRole('spinbutton');
		await rounds.focus();
		await rounds.press('ArrowUp');
		await expect(rounds).toHaveAttribute('aria-valuenow', '7');
		await closeSheets(page);

		// The Toggle, in its sheet: Space flips it.
		const sparred = (await metric(page, 'sparred')).getByRole('switch', { name: 'Sparred' });
		await sparred.focus();
		await page.keyboard.press('Space');
		await expect(sparred).toBeChecked();
		await closeSheets(page);

		// Effort by keyboard: its radios are one Tab stop and the arrows move the pick.
		const seven = effortRadio(page, '7');
		await seven.check();
		await seven.press('ArrowRight');
		await expect(effortRadio(page, '8')).toBeChecked();
		await expect(effortRadio(page, '8')).toBeFocused();

		// What kind by keyboard: Enter opens its sheet, a centred dialog; Escape gives the focus
		// back to the row.
		const kindRow = page.getByTestId('session-kind');
		await kindRow.focus();
		await page.keyboard.press('Enter');
		const kinds = sheet(page, 'What kind');
		await expect(kinds).toBeVisible();
		const panel = await boxOf(kinds.locator('.sheet'));
		expect(panel.width).toBeLessThanOrEqual(481);
		await page.keyboard.press('Escape');
		await expect(kinds).toBeHidden();
		await expect(kindRow).toBeFocused();

		// Hover tints a row.
		await page.mouse.move(0, 0);
		const background = () => kindRow.evaluate((el) => getComputedStyle(el).backgroundColor);
		const rowResting = await background();
		await kindRow.hover();
		await expect.poll(background).not.toBe(rowResting);
		expect((await boxOf(kindRow)).height).toBeGreaterThanOrEqual(44);

		await captureScreen(page, testInfo, 'desktop-workout-muay-thai');
		await audit(page, 'How was it? on a desktop');

		// Save by keyboard ends the class.
		await save(page).focus();
		await page.keyboard.press('Enter');
		await historyAfterDone(page);
	});
});
