/**
 * Add my own exercise on /workout (CustomExerciseSheet.svelte, a screen in the set's place since
 * v2/11e and still a sheet for Fix; custom-exercise.ts, library.ts addCustomExercise, actions.ts
 * replaceWithOwn, fix/exercises.ts), against the real server:
 * - offline, in an ad-hoc strength session, an exercise of the owner's own is created from the
 *   picker and logged; back online, Postgres holds it under the device's id, with its sets
 * - a time-measured one asks how long one bout lasts, and its sets log seconds
 * - with bodyweight only, the power clean's nothing-fits state offers it, and it replaces the
 *   power clean for this session (an owner's choice)
 * - a catalogue name is refused in the form, before anything is sent
 * - a name the owner retired is refused by the server; Fix reopens the form, and renamed it lands
 *   once under the device's id, with its sets
 * - after a reload, the picker finds it by name
 * - nothing matching the search names the form, and × and Escape return to the picker with its
 *   search kept
 * - axe in both themes, the screens, and the desktop column by keyboard, with hover and focus.
 * Serial: programs, workouts, exercises and the profile are the one owner's.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import type { CustomExercise } from '../src/lib/domain/training/types';
import type { SyncResponse } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { boxOf, DESKTOP, expectNoSideScroll } from './desktop';
import { PROGRAM_TZ } from './program-support';
import {
	captureScreen,
	pick,
	profileAction,
	query,
	resetTrainingProfile,
	SAME_ORIGIN
} from './support';
import {
	afterDone,
	closeSheet,
	enterNumbers,
	exerciseName,
	goToExercise,
	openAllExercises,
	openClock,
	openSets,
	readOutbox,
	setRows
} from './workout-support';
import { startFromKit } from './workout-start-support';

test.use({ timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

const main = (page: Page) => page.getByTestId('workout-main');
/** The set screen (v2/10d), named by its exercise. */
const setScreen = (page: Page) => main(page).getByTestId('set-logger');
const heading = exerciseName;
const picker = (page: Page) => page.getByTestId('exercise-picker');
const search = (page: Page) => picker(page).getByTestId('picker-search');
const options = (page: Page) => picker(page).getByTestId('picker-option');
// The open form: the screen beside the set, or the sync sheet's Fix, which is a sheet.
const form = (page: Page) => page.getByTestId('custom-exercise').filter({ visible: true });
/** The top line's × while the picker or the form shows: the screen's way out. */
const closeScreen = (page: Page) => page.getByTestId('screen-close');
const sheet = (page: Page) => page.getByTestId('exercise-actions-sheet');

/** Starts a strength session of the owner's own from the empty workout screen. */
async function startAdHocStrength(page: Page): Promise<string> {
	await page.goto('/workout');
	await page.getByTestId('workout-empty').getByTestId('adhoc-strength').click();
	await expect(page).toHaveURL(/\/workout$/);
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(main(page).getByTestId('workout-no-exercises')).toBeVisible();
	const [entry] = await readOutbox(page);
	const id = entry?.envelope.workoutId;
	if (id) return id;
	const [row] = await query<{ client_id: string }>(
		"select client_id from workouts where status = 'in_progress'"
	);
	return row!.client_id;
}

/** Opens the picker from the empty session's button or the clock sheet's Add an exercise (v2/10d, v2/11a). */
async function openPicker(page: Page) {
	const first = main(page).getByTestId('add-first-exercise');
	if (await first.isVisible()) await first.click();
	else await (await openClock(page)).getByTestId('menu-add-exercise').click();
	await expect(picker(page)).toBeVisible();
	// Usable at once: the clock's sheet has closed (its modal dialog leaves the page inert while it
	// does, and typed words would go nowhere), so the heading has the focus.
	await expect(picker(page).getByRole('heading', { level: 1 })).toBeFocused();
}

/** Opens the form from the picker. */
async function openForm(page: Page, text = '') {
	await openPicker(page);
	await expect(search(page)).toBeEnabled();
	if (text) await search(page).fill(text);
	await picker(page).getByTestId('picker-add-own').click();
	await expect(form(page)).toBeVisible();
	await expect(picker(page)).toBeHidden();
}

/** The question each of the form's rows asks, which titles the sheet it opens. */
const QUESTION = {
	'custom-measure': 'Measured in',
	'custom-load': 'Load',
	'custom-pattern': 'Movement'
} as const;

/** Answers one of the form's rows: its sheet opens, the answer is picked and the sheet closes. */
const choose = (page: Page, group: keyof typeof QUESTION, label: string) =>
	pick(form(page), page, QUESTION[group], label);

/** Fills the form: the name, how it is measured and loaded, and its movement. */
async function fill(
	page: Page,
	{
		name,
		measure,
		load,
		pattern
	}: { name: string; measure: string; load: string; pattern?: string }
) {
	await form(page).getByTestId('custom-name').fill(name);
	await choose(page, 'custom-measure', measure);
	await choose(page, 'custom-load', load);
	if (pattern) await choose(page, 'custom-pattern', pattern);
}

/** Logs `count` sets with Done; Sets so far then lists them (an added exercise's rows). */
async function logSets(page: Page, count: number) {
	for (let i = 1; i <= count; i++) {
		await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page);
	}
	await expectRows(page, count);
}

async function expectRows(page: Page, count: number) {
	await openSets(page);
	await expect(setRows(page)).toHaveCount(count);
	await closeSheet(page, 'sets-sheet');
}

const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

/** The owner's exercise of this name, as Postgres holds it. */
const ownExercise = (name: string) =>
	query<{
		id: string;
		measure: string;
		load_type: string;
		pattern: string;
		default_seconds: number | null;
		retired: boolean;
	}>(
		`select id, measure, load_type, pattern, default_seconds, retired_at is not null as retired
		   from exercises where owner_id is not null and name = $1`,
		[name]
	);

const setsOn = (exerciseId: string) =>
	query<{ reps: number | null; seconds: number | null; weight: number | null }>(
		`select reps, seconds, weight::float as weight from set_records
		  where exercise_id = $1 and deleted_at is null order by set_index`,
		[exerciseId]
	);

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

const offline = (context: BrowserContext, on: boolean) => context.setOffline(on);

/**
 * Loads the picker's and the form's code online, as a device with them precached has them; the set
 * screen's sheets (its numbers, Sets so far: v2/10d) come from the worker's precache, so it waits
 * for the worker to control the page.
 */
async function warm(page: Page) {
	await openForm(page);
	// × goes back to the picker it came from, and again to the set.
	await closeScreen(page).click();
	await expect(form(page)).toBeHidden();
	await expect(picker(page)).toBeVisible();
	await closeScreen(page).click();
	await expect(picker(page)).toBeHidden();
	await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
		timeout: 15_000
	});
}

test.describe('from the picker', () => {
	test('offline in an ad-hoc session: created, logged, and in Postgres under the device’s id once online', async ({
		page,
		context
	}, testInfo) => {
		await startAdHocStrength(page);
		await warm(page);

		await offline(context, true);
		await openForm(page);
		await fill(page, {
			name: 'Sandbag shouldering',
			measure: 'Reps',
			load: 'Added weight',
			pattern: 'Hinge'
		});
		await expect(form(page).getByTestId('custom-more-toggle')).toContainText(
			'Glutes, Hamstrings · No equipment'
		);
		await captureScreen(page, testInfo, 'workout-custom-exercise');
		await audit(page, 'the form');
		await form(page).getByTestId('custom-save').click();
		await expect(form(page)).toBeHidden();
		await expect(heading(page)).toHaveText('Sandbag shouldering');

		await enterNumbers(page, { load: '40', amount: '5' });
		await logSets(page, 2);
		const created = (await readOutbox(page)).find((e) => e.envelope.type === 'exercise.create')!;
		expect(created.envelope.id).toBe(created.envelope.entityId);

		await offline(context, false);
		await synced(page);
		const [row] = await ownExercise('Sandbag shouldering');
		expect(row).toMatchObject({
			id: created.envelope.entityId,
			measure: 'reps',
			load_type: 'external',
			pattern: 'hinge',
			retired: false
		});
		expect(await setsOn(row!.id)).toEqual([
			{ reps: 5, seconds: null, weight: 40 },
			{ reps: 5, seconds: null, weight: 40 }
		]);

		// After a reload, the picker finds it by name.
		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await openPicker(page);
		await search(page).fill('sandbag');
		await expect(options(page).first()).toHaveText(/Sandbag shouldering/);
	});

	test('a time-measured exercise asks how long one bout lasts, and its sets log seconds', async ({
		page
	}) => {
		await startAdHocStrength(page);
		// The search that found nothing becomes its name.
		await openForm(page, 'Bulgarian bag spin');
		await expect(form(page).getByTestId('custom-name')).toHaveValue('Bulgarian bag spin');
		await expect(form(page).getByTestId('custom-seconds')).toHaveCount(0);
		await fill(page, { name: 'Bulgarian bag spin', measure: 'Time', load: 'Added weight' });
		const seconds = form(page).getByTestId('custom-seconds');
		await expect(seconds).toContainText('0:30');
		await seconds.click();
		const bout = page.getByRole('dialog', { name: 'How long is one bout or hold?' });
		// A bout always has a length: nothing to say "I don’t know" to.
		await expect(bout.getByRole('button', { name: 'I don’t know' })).toHaveCount(0);
		// A bare number is seconds, and any whole second counts: 47 is off the stepper's 5 s steps.
		await bout.getByRole('spinbutton').fill('47');
		await bout.getByRole('button', { name: 'Use 0:47' }).click();
		await expect(bout).toBeHidden();
		await expect(seconds).toContainText('0:47');
		await choose(page, 'custom-pattern', 'Rotation');
		await form(page).getByTestId('custom-save').click();
		await expect(heading(page)).toHaveText('Bulgarian bag spin');

		// A multiple of the exercise's 2.5 kg increment, which the stepper snaps to. A timed set's
		// numbers log it (N1's Log 0:40), since nothing was held.
		await enterNumbers(page, { load: '12.5', amount: '40' });
		await afterDone(page);
		await expectRows(page, 1);
		await synced(page);
		const [row] = await ownExercise('Bulgarian bag spin');
		expect(row).toMatchObject({ measure: 'time', pattern: 'rotation', default_seconds: 47 });
		expect(await setsOn(row!.id)).toEqual([{ reps: null, seconds: 40, weight: 12.5 }]);
	});

	test('nothing called yoke walk: the row names it, the form starts with it, × and Escape return to the search, and it joins All exercises (v2/11e)', async ({
		page
	}) => {
		await startAdHocStrength(page);
		await openPicker(page);
		await search(page).fill('yoke walk');
		await expect(picker(page).getByTestId('picker-none')).toHaveText('Nothing called yoke walk.');
		const own = picker(page).getByTestId('picker-add-own');
		await expect(own).toHaveText(/^\s*Add yoke walk as my own\s*$/);

		for (const leave of ['×', 'Escape']) {
			await own.click();
			await expect(form(page)).toBeVisible();
			await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your own exercise');
			await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
			await expect(form(page).getByTestId('custom-name')).toHaveValue('yoke walk');
			if (leave === '×') await closeScreen(page).click();
			else await page.keyboard.press('Escape');
			// Back to the picker it came from: its search kept, the row that opened the form focused.
			await expect(form(page)).toBeHidden();
			await expect(picker(page)).toBeVisible();
			await expect(search(page)).toHaveValue('yoke walk');
			await expect(own, `the focus back on the row after ${leave}`).toBeFocused();
		}

		await own.click();
		await choose(page, 'custom-measure', 'Distance');
		await expect(form(page).getByTestId('custom-measure')).toContainText('Distance');
		await choose(page, 'custom-load', 'Added weight');
		await choose(page, 'custom-pattern', 'Carry');
		await form(page).getByTestId('custom-save').click();
		await expect(form(page)).toBeHidden();
		await expect(picker(page)).toBeHidden();
		await expect(heading(page)).toHaveText('yoke walk');

		const list = await openAllExercises(page);
		await expect(
			list.getByTestId('exercise-row-name').filter({ hasText: 'yoke walk' })
		).toHaveCount(1);
		await synced(page);
		const [row] = await ownExercise('yoke walk');
		expect(row).toMatchObject({ measure: 'distance', load_type: 'external', pattern: 'carry' });
	});

	test('a catalogue name is refused in the form, before anything is sent', async ({ page }) => {
		await startAdHocStrength(page);
		await openForm(page);
		await fill(page, {
			name: 'Back squat',
			measure: 'Reps',
			load: 'Added weight',
			pattern: 'Squat'
		});
		await form(page).getByTestId('custom-save').click();
		await expect(form(page).getByTestId('custom-name')).toHaveAccessibleDescription(
			'Already in the library as Back squat'
		);
		// The first row that is wrong takes the focus.
		await expect(form(page).getByTestId('custom-name')).toBeFocused();
		await expect(form(page)).toBeVisible();
		// The session's own start may sync meanwhile; no exercise is queued or stored.
		const queued = (await readOutbox(page)).filter((e) => e.envelope.type === 'exercise.create');
		expect(queued).toEqual([]);
		expect(await ownExercise('Back squat')).toEqual([]);
	});
});

test.describe('when nothing fits', () => {
	test('with bodyweight only, it replaces the power clean for this session', async ({
		page,
		request
	}) => {
		await profileAction(request, '/profile/equipment?/save', {
			gymType: 'none',
			equipment: [],
			homeEquipment: [],
			notes: null
		});
		const { workoutId } = await startFromKit(page, request, {
			fixture: 'hybrid',
			pick: (p) => p.sessions.find((s) => s.title === 'Full body')
		});
		await goToExercise(page, 'Power clean');
		await setScreen(page).getByTestId('exercise-line').click();
		await sheet(page).getByTestId('action-machine_unavailable').click();
		await expect(
			sheet(page).getByRole('heading', { name: 'Nothing fits right now' })
		).toBeVisible();
		await sheet(page).getByTestId('empty-add-own').click();

		await expect(form(page)).toBeVisible();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your own exercise');
		await expect(page).toHaveTitle('Your own exercise · Performance Coach');
		// It replaces the power clean: Use it instead, and the movement comes from the power clean.
		await expect(form(page).getByTestId('custom-save')).toHaveText('Use it instead');
		await expect(form(page).getByTestId('custom-pattern')).toContainText('Olympic lift');
		await form(page).getByTestId('custom-name').fill('Jump squat to stand');
		await choose(page, 'custom-measure', 'Reps');
		await choose(page, 'custom-load', 'Bodyweight');
		await form(page).getByTestId('custom-save').click();
		await expect(heading(page)).toHaveText('Jump squat to stand');

		await synced(page);
		const [row] = await ownExercise('Jump squat to stand');
		expect(row).toMatchObject({ load_type: 'bodyweight', pattern: 'olympic' });
		const swaps = await query<{ reason: string; to_id: string }>(
			`select s.reason, s.to_exercise_id as to_id
			   from workout_substitutions s join workouts w on w.id = s.workout_id
			  where w.client_id = $1 and s.deleted_at is null`,
			[workoutId]
		);
		expect(swaps).toEqual([{ reason: 'owner_choice', to_id: row!.id }]);
	});
});

test.describe('a name the owner retired', () => {
	test('the server refuses it, the sync sheet says why, and Fix renames it under the same id', async ({
		page
	}, testInfo) => {
		test.setTimeout(90_000);
		// Created through the service, then retired.
		const exercise: CustomExercise = {
			name: 'Sandbag carry',
			aliases: [],
			pattern: 'carry',
			primaryMuscles: ['forearms'],
			secondaryMuscles: [],
			equipment: [],
			substitutionGroup: null,
			skillLevel: 'beginner',
			repMin: null,
			repMax: null,
			defaultSeconds: null,
			unilateral: false,
			measure: 'distance',
			loadType: 'external',
			tags: [],
			disciplines: []
		};
		// In a session of its own, ended at once, so nothing else is in progress.
		const workoutId = crypto.randomUUID();
		const at = new Date(Date.now() - 60 * 60_000).toISOString();
		const seed = createMutation('exercise.create', { workoutId, at, payload: exercise });
		const mutations = [
			createMutation('workout.start', {
				workoutId,
				at,
				payload: {
					kind: 'strength',
					title: 'Strongman',
					sessionType: 'strength',
					discipline: 'strength',
					plannedSessionId: null,
					plannedLineage: null,
					programId: null
				}
			}),
			seed,
			createMutation('workout.abandon', { workoutId, at, payload: {} })
		];
		const response = await page.request.post('/api/workouts/sync', {
			headers: SAME_ORIGIN,
			data: { v: 1, mutations }
		});
		expect(response.status()).toBe(200);
		const { results } = (await response.json()) as SyncResponse;
		expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'applied']);
		await query('update exercises set retired_at = now() where id = $1', [seed.entityId]);

		await startAdHocStrength(page);
		await openForm(page);
		await fill(page, {
			name: 'Sandbag carry',
			measure: 'Reps',
			load: 'Added weight',
			pattern: 'Carry'
		});
		await form(page).getByTestId('custom-save').click();
		await expect(heading(page)).toHaveText('Sandbag carry');
		await enterNumbers(page, { load: '30', amount: '8' });
		await logSets(page, 1);
		const created = (await readOutbox(page)).find((e) => e.envelope.type === 'exercise.create')!;

		const pill = page.getByTestId('sync-pill');
		await expect(pill).toHaveText(/needs attention/, { timeout: 15_000 });
		await pill.click();
		// The change and why are the dialog's sentence (v2/12c).
		await expect(page.getByTestId('sync-sheet')).toHaveAccessibleDescription(
			/^Sandbag carry · New exercise\. .*You removed Sandbag carry from your exercises earlier/
		);
		const issue = page.getByTestId('sync-sheet').getByTestId('sync-issue');
		await issue.getByTestId('fix-change').click();

		await expect(form(page)).toBeVisible();
		await expect(form(page).getByTestId('custom-exercise-problem')).toBeVisible();
		await expect(form(page).getByTestId('custom-exercise-problem')).toContainText('Not sent. ');
		await expect(form(page).getByTestId('custom-name')).toHaveValue('Sandbag carry');
		await captureScreen(page, testInfo, 'workout-custom-exercise-fix');
		await form(page).getByTestId('custom-name').fill('Sandbag bear-hug carry');
		await form(page).getByTestId('custom-save').click();
		await expect(form(page)).toBeHidden();

		// The set waited on the exercise, and backs off before it is sent again.
		await expect.poll(() => readOutbox(page), { timeout: 45_000 }).toEqual([]);
		const rows = await ownExercise('Sandbag bear-hug carry');
		expect(rows).toEqual([expect.objectContaining({ id: created.envelope.entityId })]);
		expect(await setsOn(created.envelope.entityId)).toEqual([
			{ reps: 8, seconds: null, weight: 30 }
		]);
		// The retired one stays retired, under its own id.
		expect(await ownExercise('Sandbag carry')).toEqual([
			expect.objectContaining({ id: seed.entityId, retired: true })
		]);
	});
});

test.describe('desktop', () => {
	test.use(DESKTOP);

	test('the form is a screen, usable by keyboard, with hover and focus states', async ({
		page
	}, testInfo) => {
		await startAdHocStrength(page);
		await openForm(page);
		// A screen, not a dialog: the 390 px column from the top, its heading 40 under the top line.
		await expect(page.locator('dialog[open]')).toHaveCount(0);
		const title = page.getByRole('heading', { level: 1, name: 'Your own exercise' });
		await expect(title).toBeFocused();
		const [line, heading40, column] = await Promise.all([
			boxOf(page.getByTestId('workout-header')),
			boxOf(title),
			boxOf(page.getByTestId('workout-main'))
		]);
		expect(Math.abs(heading40.y - (line.y + line.height) - 40)).toBeLessThanOrEqual(1);
		expect(Math.abs(column.width - 390)).toBeLessThanOrEqual(1);

		// Tab goes from the heading to the name, then down the rows.
		await page.keyboard.press('Tab');
		const name = form(page).getByTestId('custom-name');
		await expect(name).toBeFocused();
		await page.keyboard.type('Sandbag shouldering');
		await page.keyboard.press('Tab');
		const measure = form(page).getByTestId('custom-measure');
		await expect(measure).toBeFocused();
		await expect(measure).toHaveCSS('outline-style', 'solid');
		await page.keyboard.press('Enter');
		const sheet = page.getByRole('dialog', { name: 'Measured in' });
		await expect(sheet).toBeVisible();
		await sheet.getByRole('radio', { name: 'Reps', exact: true }).click();
		await expect(sheet).toBeHidden();
		await expect(measure).toContainText('Reps');
		await expect(measure).toBeFocused();

		// Hover tints a row.
		const load = form(page).getByTestId('custom-load');
		const paint = () => load.evaluate((el) => getComputedStyle(el).backgroundColor);
		const before = await paint();
		await load.hover();
		await expect.poll(paint).not.toBe(before);
		await choose(page, 'custom-load', 'Added weight');
		await choose(page, 'custom-pattern', 'Hinge');

		const more = form(page).getByTestId('custom-more-toggle');
		// By keyboard, as the rows above: a script's focus() after mouse taps draws no ring.
		await page.keyboard.press('Tab');
		await expect(more).toBeFocused();
		await expect(more).toHaveCSS('outline-style', 'solid');
		await page.keyboard.press('Enter');
		const gear = page.getByRole('dialog', { name: 'Muscles and gear' });
		await expect(gear.getByLabel('Glutes')).toBeChecked();
		await page.keyboard.press('Escape');
		await expect(gear).toBeHidden();
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-custom-exercise-desktop');

		// Add it is the column's full width.
		const save = form(page).getByTestId('custom-save');
		expect(Math.abs((await boxOf(save)).width - (column.width - 56))).toBeLessThanOrEqual(2);
		await save.focus();
		await page.keyboard.press('Enter');
		await expect(form(page)).toBeHidden();
		await expect(heading(page)).toHaveText('Sandbag shouldering');
	});
});
