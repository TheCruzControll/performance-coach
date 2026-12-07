/**
 * IndexedDB helpers for the workout specs (the M4 plan's decision 25): a spec seeds the shared kit
 * fixture (tests/fixtures/workout-day.ts) into 'pc-offline' as the app stores it, opens a workout
 * page, and reads back what the page wrote, so the screens never wait for the server chain.
 * Everything here is built on names.ts, so a spec cannot drift from what the app opens.
 *
 * gotoWorkout's sync modes, for /api/workouts/*:
 * - 'hold' (the default): left unanswered, so a spec never writes Postgres
 * - 'stub': every mutation answered 'applied', with no rows
 * - 'real': the server under test
 * A held or stubbed request is a page.route: on WebKit, use it with `serviceWorkers: 'block'`.
 */
import { expect, type Locator, type Page } from '@playwright/test';
import { TAB_CHANNEL } from '../src/lib/client/workout/channel';
import { WORKOUT_PATHS } from '../src/lib/client/workout/kinds';
import { DB_NAME, DB_VERSION, LAYOUT, STORES } from '../src/lib/client/workout/names';
import type { SessionKind } from '../src/lib/domain/training/types';
import type { Mutation, StartKit, SyncRequest, SyncResponse } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { workoutDayKits, type WorkoutDayKits } from '../tests/fixtures/workout-day';
import { boxOf, layoutWidth } from './desktop';
import { query } from './support';

/** The fixture's catalogue keys, every kind's. */
const FIXTURE_KEYS = ['back_squat', 'leg_press', 'romanian_deadlift', 'pull_up', 'plank'];

/** Today's start kits of the fixture, with exercise ids resolved by catalogue key in SQL. */
export async function workoutDay(date = new Date().toISOString().slice(0, 10)) {
	const rows = await query<{ id: string; key: string }>(
		'select id, key from exercises where owner_id is null and key = any($1)',
		[FIXTURE_KEYS]
	);
	const ids = new Map(rows.map((row) => [row.key, row.id]));
	const exerciseId = (key: string) => {
		const id = ids.get(key);
		if (!id) throw new Error(`the catalogue has no exercise '${key}'`);
		return id;
	};
	return workoutDayKits({ date, exerciseId }) satisfies WorkoutDayKits;
}

/** A workout as the store keeps it (or none), and outbox entries without their seq. */
interface Seed {
	record: Record<string, unknown> | null;
	entries: Record<string, unknown>[];
	/** Saved start kits, as Today saves them (kits store). */
	kits?: Record<string, unknown>[];
}

/**
 * Writes a seed into 'pc-offline' in one transaction, creating the database as the app declares
 * it (names.ts) when it does not exist, then posts `message` to the open tabs.
 */
async function writeDb(page: Page, seed: Seed, message: object | null) {
	await page.evaluate(
		async ({ name, version, layout, stores, seed, channel, message }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name, version);
				request.onupgradeneeded = () => {
					for (const [store, { keyPath, autoIncrement, indexes }] of Object.entries(layout)) {
						if (request.result.objectStoreNames.contains(store)) continue;
						const created = request.result.createObjectStore(store, {
							keyPath,
							autoIncrement: autoIncrement ?? false
						});
						for (const [index, options] of Object.entries(indexes ?? {})) {
							created.createIndex(index, options.keyPath, { unique: options.unique });
						}
					}
				};
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const tx = db.transaction([stores.workouts, stores.outbox, stores.kits], 'readwrite');
			if (seed.record) tx.objectStore(stores.workouts).put(seed.record);
			for (const entry of seed.entries) tx.objectStore(stores.outbox).add(entry);
			for (const kit of seed.kits ?? []) tx.objectStore(stores.kits).put(kit);
			await new Promise((resolve, reject) => {
				tx.oncomplete = resolve;
				tx.onerror = () => reject(tx.error);
			});
			db.close();
			if (message) {
				const tabs = new BroadcastChannel(channel);
				tabs.postMessage(message);
				tabs.close();
			}
		},
		{
			name: DB_NAME,
			version: DB_VERSION,
			layout: LAYOUT,
			stores: STORES,
			seed,
			channel: TAB_CHANNEL,
			message
		}
	);
}

/** On the app's origin (a static file), so IndexedDB is the app's, without opening the app. */
async function onOrigin(page: Page) {
	if (!page.url().startsWith('http')) await page.goto('/robots.txt');
}

const entryOf = (envelope: Mutation) => ({
	envelope,
	attempts: 0,
	failingSince: null,
	nextAt: null
});

/**
 * Start kits saved on this device, in this order, as Today saves today's (start.ts saveKits): what
 * a launch with no signal starts from. Seed before the page opens the store.
 */
export async function seedKits(page: Page, kits: readonly StartKit[]): Promise<void> {
	await onOrigin(page);
	const savedAt = Date.now();
	const saved = kits.map((kit, i) => ({ lineage: kit.plannedLineage, kit, savedAt: savedAt + i }));
	await writeDb(page, { record: null, entries: [], kits: saved }, null);
}

/**
 * A workout in progress on this device, as workout.start leaves it: its record with the kit and
 * the stopwatch running from the start, and its workout.start in the outbox. `position` is the
 * device's place in it (1, its first exercise, by default), as All exercises keeps it. Seed before
 * the page opens the store. Returns the workout's id.
 */
export async function seedWorkout(
	page: Page,
	kit: StartKit,
	{ startedMinutesAgo = 12, position = 1 }: { startedMinutesAgo?: number; position?: number } = {}
): Promise<string> {
	await onOrigin(page);
	const workoutId = crypto.randomUUID();
	const started = Date.now() - startedMinutesAgo * 60_000;
	const startedAt = new Date(started).toISOString();
	const { kind, title, sessionType, discipline, plannedSessionId, plannedLineage, programId } = kit;
	const start = createMutation('workout.start', {
		workoutId,
		at: startedAt,
		payload: { kind, title, sessionType, discipline, plannedSessionId, plannedLineage, programId }
	});
	const record = {
		id: workoutId,
		kind,
		title,
		startedAt,
		status: 'in_progress',
		finishedAt: null,
		kit,
		canonical: null,
		device: {
			position,
			drafts: {},
			rest: null,
			stopwatch: { startedAt: started, accumulatedMs: 0, runningSince: started },
			added: [],
			attached: {}
		}
	};
	await writeDb(page, { record, entries: [entryOf(start)] }, null);
	return workoutId;
}

/**
 * Makes `position` the stored workout's current exercise, as All exercises keeps it: for a page
 * that reloads into it. A workout seeded at a place takes seedWorkout's `position`.
 */
export async function setPosition(page: Page, workoutId: string, position: number) {
	await page.evaluate(
		async ({ name, store, workoutId, position }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const objects = db.transaction(store, 'readwrite').objectStore(store);
			const read = objects.get(workoutId);
			await new Promise((resolve) => (read.onsuccess = resolve));
			const record = read.result as { device: { position: number } };
			record.device.position = position;
			objects.put(record);
			await new Promise((resolve) => (objects.transaction.oncomplete = resolve));
			db.close();
		},
		{ name: DB_NAME, store: STORES.workouts, workoutId, position }
	);
}

/** Adds a mutation to the outbox and tells the open tabs, as another tab's dispatch would. */
export async function injectMutation(page: Page, mutation: Mutation): Promise<void> {
	await onOrigin(page);
	await writeDb(
		page,
		{ record: null, entries: [entryOf(mutation)] },
		{ type: 'changed', workoutId: mutation.workoutId }
	);
}

async function readStore<T>(page: Page, store: string, key?: string): Promise<T> {
	return page.evaluate(
		async ({ name, store, key }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			try {
				const objects = db.transaction(store, 'readonly').objectStore(store);
				const request = key === undefined ? objects.getAll() : objects.get(key);
				return await new Promise<T>((resolve, reject) => {
					request.onsuccess = () => resolve(request.result as T);
					request.onerror = () => reject(request.error);
				});
			} finally {
				db.close();
			}
		},
		{ name: DB_NAME, store, key }
	);
}

/** Every outbox entry, in seq order. */
export const readOutbox = (page: Page) =>
	readStore<{ seq: number; envelope: Mutation }[]>(page, STORES.outbox);

/** A workout's History detail. */
const DETAIL = /\/progress\/workouts\/[0-9a-f-]{36}$/;

/**
 * After Done, online: the History detail, which Done opens itself when the server takes the
 * finish within about 300 ms (finish.ts FINISH_SYNC_WAIT_MS), else the completed state's 'View in
 * History' (a strength workout's Finished says 'See it in history', v2/10g) once the sync
 * confirms. A slower CI server takes either path; both end on the detail.
 */
export async function historyAfterDone(page: Page): Promise<void> {
	const view = page.getByTestId('workout-summary').getByTestId('view-in-history');
	const detail = () => DETAIL.test(new URL(page.url()).pathname);
	await expect
		.poll(async () => detail() || (await view.isVisible()), {
			message: 'Done opens History, or offers View in History',
			timeout: 15_000
		})
		.toBe(true);
	// Done's own navigation can win the race with the click and detach the link: the URL decides.
	if (!detail()) await view.click({ timeout: 5_000 }).catch(() => {});
	await page.waitForURL(DETAIL);
}

/** The workout in progress on this device, as the store keeps it (or undefined). */
export async function readActive(page: Page) {
	const all = await readStore<
		{ id: string; status: string; device: { stopwatch: { startedAt: number | null } } }[]
	>(page, STORES.workouts);
	return all.find((workout) => workout.status === 'in_progress');
}

/** A workout's stored record, or undefined. */
export const readWorkout = (page: Page, workoutId: string) =>
	readStore<Record<string, unknown> | undefined>(page, STORES.workouts, workoutId);

/** Safe-area insets in px, forced through the tokens (no browser here has a notch). */
export async function forceSafeArea(
	page: Page,
	insets: Partial<Record<'top' | 'right' | 'bottom' | 'left', number>>
): Promise<void> {
	await page.evaluate((sides) => {
		for (const [side, px] of Object.entries(sides)) {
			document.documentElement.style.setProperty(`--safe-${side}`, `${px}px`);
		}
	}, insets);
}

export type SyncMode = 'hold' | 'stub' | 'real';

/** Opens a kind's workout page and waits until it has restored (data-ready). */
export async function gotoWorkout(
	page: Page,
	kind: SessionKind = 'strength',
	{ sync = 'hold', search = '' }: { sync?: SyncMode; search?: string } = {}
): Promise<void> {
	if (sync === 'hold') await page.route('**/api/workouts/**', () => {});
	if (sync === 'stub') {
		await page.route('**/api/workouts/sync', (route) => {
			const { mutations } = route.request().postDataJSON() as SyncRequest;
			const body: SyncResponse = {
				v: 1,
				results: mutations.map(({ id }) => ({ id, status: 'applied' }))
			};
			return route.fulfill({ json: body });
		});
	}
	await page.goto(`${WORKOUT_PATHS[kind]}${search}`);
	await expect(page.locator('main#main[data-ready]')).toBeAttached();
}

/** Escapes `text` for a RegExp. */
const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The set screen's exercise heading (drawn on its first set, visually hidden after it). */
export const exerciseName = (page: Page) =>
	page.getByTestId('workout-main').getByTestId('set-name');

/**
 * Opens Sets so far from the set screen's dashes (v2/10d, M2): the exercise's set rows exist only
 * while it is open.
 */
export async function openSets(page: Page) {
	const sheet = page.getByTestId('sets-sheet');
	if (await sheet.isVisible()) return sheet;
	await page.getByTestId('workout-main').getByTestId('set-dashes').click();
	await expect(sheet).toBeVisible();
	return sheet;
}

/**
 * Before you start (v2/10h, and a planned run's since v2/13g): a planned strength session or run
 * opened by its link (`/workout?start=`) is read there, once, and starts nothing; Start writes
 * the workout. A class and the session of a workout already in progress never show it.
 */
export const beforeStart = (page: Page) => page.getByTestId('before-start');

/**
 * Taps Before you start's Start and waits for the workout page it opens, its query gone: `path`
 * is that page's address, `/workout` for a strength session, `/\/workout\/run$/` for a run. Every
 * helper and journey that starts a planned strength session or run goes through it.
 */
export async function startFromOverview(
	page: Page,
	{ timeout = 15_000, path = /\/workout$/ }: { timeout?: number; path?: RegExp } = {}
) {
	const overview = beforeStart(page);
	await expect(overview).toBeVisible({ timeout });
	await overview.getByTestId('start-workout').click();
	await expect(page).toHaveURL(path, { timeout });
}

/**
 * Opens the workout page of a planned session of any kind from its link: a strength session or a
 * run is read in Before you start and its Start is tapped; a class starts at once, on its own
 * route. Waits for whichever comes and returns the page's path (`/workout`, `/workout/run` or
 * `/workout/session`). Never use it for a link whose session is already in progress.
 */
export async function arriveAtWorkout(page: Page): Promise<string> {
	await expect
		.poll(
			async () =>
				(await beforeStart(page).isVisible()) ||
				/^\/workout\/(run|session)$/.test(new URL(page.url()).pathname),
			{ message: 'Before you start, or the run or class page' }
		)
		.toBe(true);
	// The kind is not known before it is read: a strength session or a run.
	if (await beforeStart(page).isVisible()) {
		await startFromOverview(page, { path: /\/workout(\/run)?$/ });
	}
	return new URL(page.url()).pathname;
}

/** The exercise's set rows, in Sets so far. */
export const setRows = (page: Page) => page.getByTestId('sets-sheet').getByTestId('set');

/** Closes the sheet `testId` with Escape, and waits for it to go. */
export async function closeSheet(page: Page, testId: string) {
	const sheet = page.getByTestId(testId);
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
}

/**
 * Changes the set's numbers (v2/10d, N1): taps the XL numeral, types `load` into the load's
 * stepper and `amount` into the amount's, each as given, and takes them with Use (a timed set's
 * Log, which logs it).
 */
export async function enterNumbers(
	page: Page,
	{ load, amount }: { load?: string; amount?: string }
): Promise<void> {
	await page.getByTestId('workout-main').getByTestId('set-xl').click();
	const sheet = page.getByTestId('stepper-sheet');
	await expect(sheet).toBeVisible();
	for (const [testId, value] of [
		['edit-xl', load],
		['edit-m', amount]
	] as const) {
		if (value === undefined) continue;
		const field = sheet.getByTestId(testId).getByRole('spinbutton');
		await field.click();
		await field.fill(value);
		await field.press('Enter');
	}
	await sheet.getByTestId('use-numbers').click();
	await expect(sheet).toBeHidden();
}

/** The × menu's sheet (A6, Leaving), opened. */
export async function openMenu(page: Page) {
	await page.getByTestId('workout-menu-button').click();
	const menu = page.getByTestId('workout-menu');
	await expect(menu).toBeVisible();
	return menu;
}

/**
 * Finish from the × (v2/11b): Leaving's Finish here, then Finish workout when planned sets are
 * still open (S9, Finish here?), then Done. A workout with every planned set logged or skipped
 * goes to Done at once.
 */
export async function finishFromLeaving(page: Page) {
	const menu = await openMenu(page);
	await menu.getByTestId('menu-finish').click();
	const early = menu.getByTestId('finish-early-go');
	const done = page.getByTestId('finish-sheet');
	await expect(early.or(done)).toBeVisible();
	if (await early.isVisible()) await early.click();
	await expect(done).toBeVisible();
}

/**
 * The clock's sheet (v2/11a, A9), opened: the top line's clock opens it, running or paused, with
 * All exercises, Add an exercise, the clock's and the rest's rows, and Rest and sounds.
 */
export async function openClock(page: Page) {
	await page.getByTestId('workout-clock').click();
	const sheet = page.getByTestId('clock-sheet');
	await expect(sheet).toBeVisible();
	return sheet;
}

/**
 * All exercises (v2/11d), opened from the clock's sheet: a screen beside the set, with the top
 * line's way back instead of the × and the clock. The clock's sheet keeps the page modal through
 * its closing motion, so this waits for it to settle before the screen is touched (an Escape that
 * came first would be the sheet's, and a click would land on the dialog).
 */
export async function openAllExercises(page: Page) {
	const sheet = await openClock(page);
	await sheet.getByTestId('menu-exercises').click();
	await expect(sheet).toBeHidden();
	const list = page.getByTestId('workout-side');
	await expect(list).toBeVisible();
	return list;
}

/**
 * Goes to exercise `name` (v2/10d, v2/11d): All exercises, then its row. Its set screen (or its
 * state, when it has no set at hand) is then the screen.
 */
export async function goToExercise(page: Page, name: string) {
	const current = exerciseName(page);
	const shown = (await current.count()) > 0 ? (await current.textContent())?.trim() : null;
	if (shown?.endsWith(name)) return;
	const list = await openAllExercises(page);
	await list
		.getByTestId('exercise-row')
		.filter({ has: page.getByTestId('exercise-row-name').getByText(name, { exact: true }) })
		.click();
	await expect(list).toBeHidden();
	await expect(current).toHaveText(new RegExp(`${literal(name)}\\s*$`));
}

/**
 * After a set's Done (v2/10b): when the resting screen shows, it checks the effort the set gets
 * (`effort`, when given) and taps Start next set, then waits for the resting screen to go, so the
 * next set's screen is there. With no rest (auto-start off, a superset's partner, or the last set),
 * it does nothing.
 * It reads the screen the Done leads to, never the one before it: a Done tapped before the store
 * opened is written as it opens (ActiveWorkout.write), so it waits for the store first; once it is
 * open a Done is written in its tap, and the screen it leads to (the resting screen, the next set,
 * the exercise's state, or That was the last set, v2/10g) is waited for.
 */
export async function afterDone(page: Page, { effort }: { effort?: number } = {}) {
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	const resting = page.getByTestId('rest-timer');
	await expect(
		resting
			.or(page.getByTestId('set-logger'))
			.or(page.getByTestId('exercise-done'))
			.or(page.getByTestId('last-set'))
			.first()
	).toBeVisible();
	if (!(await resting.isVisible())) return;
	if (effort !== undefined) {
		const pick = resting.getByRole('radio', { name: String(effort), exact: true });
		await pick.check();
		await expect(pick).toBeChecked();
	}
	await page.getByTestId('start-next').click();
	await expect(resting, 'Start next set ends the rest').toHaveCount(0);
}

/**
 * At a desk (v2/10e, spec 3.1): `screen`, a strength screen or its prepainted set, is the focus
 * column of Paper 11 "Workout" › Centre. It is 24.375rem wide (390 px at the default text size)
 * and centred across the window, each within 1 px. With `down` (the default) it is centred down
 * the room under the top line too, less the 2.5rem (40 px) Paper keeps at the room's foot: the
 * room above it and the room under it differ by 1 px at most. A screen taller than its room starts
 * under the top line and the page scrolls: pass `down: false`, which checks only that it does not
 * start above the top line. Read with the page unscrolled.
 */
export async function expectFocusColumn(
	page: Page,
	screen: Locator,
	{ down = true }: { down?: boolean } = {}
): Promise<void> {
	const rem = await page.evaluate(() =>
		parseFloat(getComputedStyle(document.documentElement).fontSize)
	);
	const column = await boxOf(screen);
	const line = await boxOf(page.getByTestId('workout-header'));
	const width = await layoutWidth(page);
	const problems: string[] = [];
	if (Math.abs(column.width - 24.375 * rem) > 1) {
		problems.push(`the column is ${column.width}px wide, not ${24.375 * rem}px`);
	}
	const across = column.x - (width - column.x - column.width);
	if (Math.abs(across) > 1) problems.push(`the column is ${across.toFixed(1)}px off centre across`);
	const above = column.y - (line.y + line.height);
	if (above < -1) problems.push(`the column starts ${-above}px above the top line's foot`);
	if (down) {
		const under = page.viewportSize()!.height - 2.5 * rem - (column.y + column.height);
		if (Math.abs(above - under) > 1) {
			problems.push(
				`the column has ${above.toFixed(1)}px of room above it and ${under.toFixed(1)}px under it`
			);
		}
	}
	expect(problems, `${screen} in the focus column`).toEqual([]);
}
