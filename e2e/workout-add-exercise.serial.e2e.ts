/**
 * Add an exercise on /workout (ExercisePicker.svelte, a screen in the set's place since v2/11e;
 * client/workout/library.ts), against the real server:
 * - an ad-hoc strength session starts empty from the empty workout screen; its exercises come
 *   from the library cached on this device, offline too, and their sets land in Postgres with
 *   their exercise id and position once back online
 * - a planned workout adds an exercise after its plan and logs it; the search finds an alias
 *   ('RDL'); an added exercise with no sets is kept on this device across a reload
 * - an added exercise shows its last session in the set's hint once online, or 'No earlier sets
 *   on this device' offline
 * Exercises are added from the clock sheet's Add an exercise, and moved between with All exercises
 * (v2/10d).
 * - with no library on this device and offline, the picker says so; with the server unreachable,
 *   that it couldn't load
 * - an empty session says 'No exercises yet' with one Add an exercise; × and Escape return to where
 *   the screen was opened from (the clock's sheet's row, All exercises, the empty session's button)
 * - axe in both themes, the screens, and the desktop column with its keyboard and hover.
 * A spec that fails a request with page.route blocks the service worker (WebKit's page.route
 * does not see a controlled page's requests). Serial: programs, workouts and the profile are the
 * one owner's.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { DB_NAME, LIBRARY_KEY, STORES } from '../src/lib/client/workout/names';
import type { Mutation, StrengthKit, SyncResponse } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { boxOf, DESKTOP, expectNoSideScroll } from './desktop';
import { PROGRAM_TZ } from './program-support';
import { captureScreen, query, resetTrainingProfile, SAME_ORIGIN } from './support';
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

const DAY = 24 * 60 * 60 * 1000;

const main = (page: Page) => page.getByTestId('workout-main');
/** The set screen (v2/10d): its label line, its hint and Done. */
const setScreen = (page: Page) => main(page).getByTestId('set-logger');
const heading = exerciseName;
const line = (page: Page) => setScreen(page).getByTestId('exercise-line');
const hint = (page: Page) => setScreen(page).getByTestId('set-hint');
const picker = (page: Page) => page.getByTestId('exercise-picker');
const search = (page: Page) => picker(page).getByTestId('picker-search');
const options = (page: Page) => picker(page).getByTestId('picker-option');
/** The top line's × while Add an exercise (or the form after it) shows: the screen's way out. */
const closeScreen = (page: Page) => page.getByTestId('screen-close');

/** The id of the catalogue exercise with this key. */
async function exerciseId(key: string): Promise<string> {
	const [row] = await query<{ id: string }>(
		'select id from exercises where owner_id is null and key = $1',
		[key]
	);
	if (!row) throw new Error(`no catalogue exercise '${key}'`);
	return row.id;
}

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
	// Already synced: the one workout in progress on this device.
	const [row] = await query<{ client_id: string }>(
		"select client_id from workouts where status = 'in_progress'"
	);
	return row!.client_id;
}

/** Opens the picker from the empty session's button or the clock sheet's Add an exercise. */
async function openPicker(page: Page) {
	const first = main(page).getByTestId('add-first-exercise');
	if (await first.isVisible()) await first.click();
	else await (await openClock(page)).getByTestId('menu-add-exercise').click();
	await expect(picker(page)).toBeVisible();
	// Usable at once: the clock's sheet has closed (its modal dialog leaves the page inert while it
	// does, and typed words would go nowhere), so the heading has the focus.
	await expect(picker(page).getByRole('heading', { level: 1 })).toBeFocused();
}

/** Opens the picker, searches, and adds the option named `name`. */
async function add(page: Page, text: string, name: string) {
	await openPicker(page);
	await expect(search(page)).toBeEnabled();
	await search(page).fill(text);
	await options(page)
		.filter({ has: page.getByText(name, { exact: true }) })
		.click();
	await expect(picker(page)).toBeHidden();
	await expect(heading(page)).toHaveText(name);
}

/**
 * Loads the picker's code online, so it opens offline as a device with it precached does; the set
 * screen's sheets (its numbers, Sets so far: v2/10d) come from the worker's precache, so it waits
 * for the worker to control the page.
 */
async function warmPicker(page: Page) {
	await openPicker(page);
	await expect(options(page).first()).toBeVisible();
	await closeScreen(page).click();
	await expect(picker(page)).toBeHidden();
	await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
		timeout: 15_000
	});
}

const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

const setsOf = (workoutId: string) =>
	query<{ position: number; exercise_id: string; lineage: string | null; set_index: number }>(
		`select r.exercise_position as position, r.exercise_id, r.set_index,
		        r.planned_exercise_lineage_id::text as lineage
		   from set_records r join workouts w on w.id = r.workout_id
		  where w.client_id = $1 and r.deleted_at is null
		  order by r.exercise_position, r.set_index`,
		[workoutId]
	);

/** A finished ad-hoc workout yesterday with one set of `key`, through the real sync API. */
async function history(page: Page, key: string, weight: number, reps: number) {
	const workoutId = crypto.randomUUID();
	const at = (minutes: number) => new Date(Date.now() - DAY + minutes * 60_000).toISOString();
	const mutations: Mutation[] = [
		createMutation('workout.start', {
			workoutId,
			at: at(0),
			payload: {
				kind: 'strength',
				title: 'Legs',
				sessionType: 'strength',
				discipline: 'strength',
				plannedSessionId: null,
				plannedLineage: null,
				programId: null
			}
		}),
		createMutation('set.log', {
			workoutId,
			at: at(5),
			payload: {
				position: 1,
				plannedLineage: null,
				setIndex: 1,
				exerciseId: await exerciseId(key),
				reps,
				seconds: null,
				metres: null,
				weight,
				assistance: null,
				unit: 'kg',
				rpe: 8,
				missedReps: 0,
				isWarmup: false,
				isExtra: false
			}
		}),
		createMutation('workout.finish', { workoutId, at: at(30), payload: {} })
	];
	const response = await page.request.post('/api/workouts/sync', {
		headers: SAME_ORIGIN,
		data: { v: 1, mutations }
	});
	expect(response.status()).toBe(200);
	const { results } = (await response.json()) as SyncResponse;
	expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'applied']);
}

/** Whether this device holds the exercise library. */
const libraryCached = (page: Page) =>
	page.evaluate(
		async ({ name, store, key }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const get = db.transaction(store, 'readonly').objectStore(store).get(key);
			const found = await new Promise<boolean>((resolve) => {
				get.onsuccess = () => resolve(get.result !== undefined);
			});
			db.close();
			return found;
		},
		{ name: DB_NAME, store: STORES.library, key: LIBRARY_KEY }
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

test.describe('ad hoc', () => {
	test('a strength session of your own is built and logged offline, and syncs once back online', async ({
		page,
		context
	}, testInfo) => {
		const workoutId = await startAdHocStrength(page);
		await audit(page, 'the empty session');
		expect(await libraryCached(page)).toBe(true);
		await warmPicker(page);

		await offline(context, true);
		await openPicker(page);
		await search(page).fill('goblet');
		await expect(options(page).first()).toHaveText(/Goblet squat/);
		await captureScreen(page, testInfo, 'workout-add-exercise');
		await audit(page, 'the picker');
		await options(page).first().click();
		await expect(heading(page)).toHaveText('Goblet squat');
		await expect(hint(page)).toHaveText('No earlier sets on this device');

		// A weight on the exercise's 2.5 kg step: a typed weight snaps to it (NumberStepper).
		await enterNumbers(page, { load: '25', amount: '10' });
		await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page);
		await expect(line(page)).toHaveText(/^\s*Goblet squat · set 2/);
		await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page);
		await openSets(page);
		// An added exercise's rows are its logged sets alone.
		await expect(setRows(page)).toHaveCount(2);
		await expect(setRows(page).filter({ hasText: '25 kg × 10 reps' })).toHaveCount(2);
		await expect
			.poll(async () => (await readOutbox(page)).map((e) => e.envelope.type))
			.toEqual(expect.arrayContaining(['set.log', 'set.log']));

		await offline(context, false);
		await synced(page);
		const goblet = await exerciseId('goblet_squat');
		expect(await setsOf(workoutId)).toEqual([
			{ position: 1, exercise_id: goblet, set_index: 1, lineage: null },
			{ position: 1, exercise_id: goblet, set_index: 2, lineage: null }
		]);
	});

	test('an empty session says so, with one Add an exercise: a screen that × returns from (v2/11e)', async ({
		page
	}) => {
		await startAdHocStrength(page);
		const empty = main(page).getByTestId('workout-no-exercises');
		await expect(empty.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
		await expect(empty).toContainText('Add one from your list. It saves on this device as you go.');
		await expect(empty.getByRole('button')).toHaveCount(1);
		const add = empty.getByTestId('add-first-exercise');
		await expect(add).toHaveText('Add an exercise');
		expect((await boxOf(add)).height).toBeGreaterThanOrEqual(44);
		await add.click();
		await expect(picker(page)).toBeVisible();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Add an exercise');
		await closeScreen(page).click();
		await expect(picker(page)).toBeHidden();
		await expect(add).toBeFocused();
	});

	test('an added exercise shows its last session once online', async ({ page }) => {
		await history(page, 'goblet_squat', 24, 10);
		await startAdHocStrength(page);
		await add(page, 'goblet', 'Goblet squat');
		await expect(hint(page)).toHaveText(/^\s*(Yesterday|Earlier today|Last time) 24 kg × 10\s*$/);
	});

	test('an added exercise with no sets is kept on this device across a reload', async ({
		page
	}) => {
		await startAdHocStrength(page);
		await add(page, 'goblet', 'Goblet squat');
		await add(page, 'RDL', 'Romanian deadlift');
		// Device state only: nothing is sent for an exercise until its first set.
		expect((await readOutbox(page)).map((e) => e.envelope.type)).not.toContain('exercise.add');

		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await expect(line(page)).toContainText('Exercise 2 of 2');
		await goToExercise(page, 'Goblet squat');
	});
});

test.describe('a planned workout', () => {
	test('adds an exercise after its plan and logs it', async ({ page, request }) => {
		const { workoutId, kit } = await startFromKit(page, request);
		const exercises = (kit as StrengthKit).exercises;
		const last = Math.max(...exercises.map((e) => e.position));
		await add(page, 'goblet', 'Goblet squat');
		await expect(line(page)).toContainText(
			`Exercise ${exercises.length + 1} of ${exercises.length + 1}`
		);
		// Its set has What happened?, which holds Something hurts and Skip this exercise: the
		// exercise sheet does not offer them a second time.
		await line(page).click();
		const actions = page.getByTestId('exercise-actions-sheet');
		await expect(actions).toBeVisible();
		for (const gone of ['action-pain', 'action-skip'])
			await expect(actions.getByTestId(gone), gone).toHaveCount(0);
		await closeSheet(page, 'exercise-actions-sheet');
		await enterNumbers(page, { load: '20', amount: '12' });
		await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page);
		await synced(page);
		const goblet = await exerciseId('goblet_squat');
		expect((await setsOf(workoutId)).filter((s) => s.exercise_id === goblet)).toEqual([
			{ position: last + 1, exercise_id: goblet, set_index: 1, lineage: null }
		]);
	});

	test('the clock’s Add an exercise is a screen with its heading, field and title; × and Escape return to the clock (v2/11e)', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		const clock = page.getByTestId('workout-clock');
		const title = page.getByRole('heading', { level: 1 });
		for (const leave of ['×', 'Escape']) {
			const sheet = await openClock(page);
			await sheet.getByTestId('menu-add-exercise').click();
			await expect(sheet).toBeHidden();
			await expect(picker(page)).toBeVisible();
			// Not retrying: the picker draws only once the clock's dialog has closed (`dialogsClosed`),
			// so no dialog is open at the moment it shows.
			expect(await page.locator('dialog[open]').count()).toBe(0);
			// The page's one h1 is the screen's, and it has the focus; the field follows it.
			await expect(title).toHaveCount(1);
			await expect(title).toHaveText('Add an exercise');
			await expect(title).toBeFocused();
			await expect(page).toHaveTitle('Add an exercise · Performance Coach');
			await expect(search(page)).toHaveAttribute('placeholder', 'Name, or short name like RDL');
			// The top line holds the × alone: no clock and no workout menu.
			await expect(closeScreen(page)).toHaveAccessibleName('Close');
			await expect(clock).toHaveCount(0);
			await expect(page.getByTestId('workout-menu-button')).toHaveCount(0);
			await expect(options(page).first().locator('.line')).toBeVisible();
			if (leave === '×') await closeScreen(page).click();
			else await page.keyboard.press('Escape');
			await expect(picker(page)).toBeHidden();
			await expect(page).toHaveTitle('Workout · Performance Coach');
			await expect(clock, `the focus back on the clock after ${leave}`).toBeFocused();
		}
	});

	test('from All exercises, × returns to it, and adding ends on the new exercise’s set (v2/11e)', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		const list = await openAllExercises(page);
		const add = list.getByTestId('exercise-list-add');
		await expect(add).not.toHaveAttribute('aria-haspopup', /.*/);
		await add.click();
		await expect(picker(page)).toBeVisible();
		await expect(list).toBeHidden();
		await closeScreen(page).click();
		await expect(list).toBeVisible();
		await expect(add).toBeFocused();

		await add.click();
		await search(page).fill('goblet');
		await options(page)
			.filter({ has: page.getByText('Goblet squat', { exact: true }) })
			.click();
		await expect(picker(page)).toBeHidden();
		await expect(list).toBeHidden();
		await expect(heading(page)).toHaveText('Goblet squat');
		const again = await openAllExercises(page);
		await expect(again.getByTestId('exercise-row').last()).toContainText('Goblet squat');
	});

	test('the search finds an exercise by its alias', async ({ page, request }) => {
		await startFromKit(page, request);
		await openPicker(page);
		await search(page).fill('RDL');
		await expect(options(page).first()).toHaveText(/^\s*Romanian deadlift/);
		await search(page).fill('zzzz');
		await expect(picker(page).getByTestId('picker-none')).toHaveText('Nothing called zzzz.');
		await expect(picker(page).getByTestId('picker-add-own')).toHaveText(
			/^\s*Add zzzz as my own\s*$/
		);
		// Nothing typed lists the library again, with Add my own under it.
		await search(page).fill('');
		await expect(options(page).first()).toBeVisible();
		await expect(picker(page).getByTestId('picker-add-own')).toHaveText(/^\s*Add my own\s*$/);
	});
});

test.describe('with the library blocked', () => {
	test.use({ serviceWorkers: 'block' });

	test('the picker says it could not load, and offline that the list is not on this device', async ({
		page,
		context
	}, testInfo) => {
		await page.route('**/api/exercises', (route) => route.abort('internetdisconnected'));
		await startAdHocStrength(page);
		expect(await libraryCached(page)).toBe(false);

		await openPicker(page);
		await expect(picker(page).getByTestId('picker-failed')).toContainText(
			'Your exercise list couldn’t load. The server didn’t answer.'
		);
		// No Add my own without the list: the form checks its name against it.
		await expect(picker(page).getByTestId('picker-add-own')).toHaveCount(0);
		// × returns to where it was opened from: the empty session's button.
		await closeScreen(page).click();
		await expect(picker(page)).toBeHidden();
		await expect(main(page).getByTestId('add-first-exercise')).toBeFocused();

		await offline(context, true);
		await openPicker(page);
		const none = picker(page).getByTestId('picker-no-library');
		await expect(none).toContainText(
			'Your exercise list isn’t on this device yet. Connect once to download it. After that, adding an exercise works offline too.'
		);
		await expect(none.getByRole('button', { name: 'Try again' })).toBeVisible();
		await captureScreen(page, testInfo, 'workout-add-exercise-no-library');
		await audit(page, 'no library');

		// Back online with the library reachable: Try again lists it.
		await offline(context, false);
		await page.unroute('**/api/exercises');
		await none.getByRole('button', { name: 'Try again' }).click();
		await expect(options(page).first()).toBeVisible();
		// The row that had the focus is gone with the failure: the search takes it, ready to type.
		await expect(search(page)).toBeFocused();
	});
});

test.describe('desktop', () => {
	test.use(DESKTOP);

	test('the picker is a screen: search and results by keyboard, with hover and focus states', async ({
		page,
		request
	}, testInfo) => {
		await startFromKit(page, request);
		// The clock sheet's Add an exercise (v2/10d: no side list; v2/11a: the clock's).
		const sheet = await openClock(page);
		await sheet.getByTestId('menu-add-exercise').click();
		await expect(sheet).toBeHidden();
		// A screen, not a dialog: the 390 px column from the top, its heading 40 under the top line.
		await expect(picker(page)).toBeVisible();
		await expect(page.locator('dialog[open]')).toHaveCount(0);
		const title = page.getByRole('heading', { level: 1, name: 'Add an exercise' });
		await expect(title).toBeFocused();
		const [line, heading40, column, close] = await Promise.all([
			boxOf(page.getByTestId('workout-header')),
			boxOf(title),
			boxOf(page.getByTestId('workout-main')),
			boxOf(closeScreen(page))
		]);
		expect(Math.abs(heading40.y - (line.y + line.height) - 40)).toBeLessThanOrEqual(1);
		expect(Math.abs(column.width - 390)).toBeLessThanOrEqual(1);
		// The × where the workout's own sits: its 16 px glyph 48 px in, in a 44 px box.
		expect(Math.abs(close.x + close.width / 2 - (48 + 8))).toBeLessThanOrEqual(1);

		// Tab goes from the heading to the field, which the keyboard then fills.
		await page.keyboard.press('Tab');
		await expect(search(page)).toBeFocused();
		await page.keyboard.type('squat');
		await expect(options(page).first()).toBeVisible();
		const count = await options(page).count();
		expect(count).toBeGreaterThan(2);
		await page.keyboard.press('ArrowDown');
		await expect(options(page).first()).toBeFocused();
		await expect(options(page).first()).toHaveCSS('outline-style', 'solid');
		await page.keyboard.press('ArrowDown');
		await expect(options(page).nth(1)).toBeFocused();
		await page.keyboard.press('End');
		await expect(options(page).nth(count - 1)).toBeFocused();
		await page.keyboard.press('Home');
		await expect(options(page).first()).toBeFocused();
		await page.keyboard.press('ArrowUp');
		await expect(search(page)).toBeFocused();

		// Hover tints an option's row.
		const second = options(page).nth(1);
		const before = await second.evaluate((el) => getComputedStyle(el).backgroundColor);
		await second.hover();
		await expect
			.poll(() => second.evaluate((el) => getComputedStyle(el).backgroundColor))
			.not.toBe(before);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-add-exercise-desktop');

		// Enter in the search adds the first result.
		const first = (await options(page)
			.first()
			.locator('.words > span')
			.first()
			.textContent())!.trim();
		await search(page).focus();
		await page.keyboard.press('Enter');
		await expect(picker(page)).toBeHidden();
		await expect(heading(page)).toHaveText(first);
		const list = await openAllExercises(page);
		await expect(list.locator('[aria-current]')).toContainText(first);
	});
});
