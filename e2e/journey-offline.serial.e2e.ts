/**
 * The brief's journeys 2 and 3 end to end, with exact Postgres counts after each phase (brief
 * acceptance 2): sets logged, edited and deleted offline survive a reload, reconnecting syncs them
 * once with their final values, replays (from the outbox or straight through the API) create no
 * duplicates, a whole workout (started, every set of two exercises logged, finished) done with
 * the network off lands once with exactly those sets (on the iPhone viewport, Next between the
 * exercises, and in a 1440 × 900 window, the side list), two tabs logging alternately share every
 * set, and a failed sync recovers: a 500 then a pass, an answer lost after the commit, and a
 * refused change discarded with nothing left.
 *
 * The reload offline needs the service worker's precache, and Playwright emulates offline for
 * service-worker traffic only in Chromium, so that step runs there alone; WebKit runs everything
 * else with the worker blocked (its page.route does not see a controlled page's requests, and its
 * offline emulation does not reach the worker). Each test asserts only its own workout's rows,
 * by client id. Serial: it writes workouts of the one owner.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type BrowserContext, type Page, type TestInfo } from '@playwright/test';
import { SYNC_URL } from '../src/lib/client/workout/sync';
import type {
	Mutation,
	MutationPayloads,
	StrengthKit,
	SyncRequest,
	SyncResponse
} from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { DESKTOP } from './desktop';
import { captureScreen, query, SAME_ORIGIN } from './support';
import {
	afterDone,
	closeSheet,
	enterNumbers,
	exerciseName,
	gotoWorkout,
	goToExercise,
	injectMutation,
	openClock,
	openSets,
	readOutbox,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	const { strength } = await workoutDay();
	// Ad hoc: the fixture's planned session is not in this database.
	kit = { ...strength, plannedLineage: null, plannedSessionId: null, programId: null };
	kit.exercises = kit.exercises.map((e) => ({ ...e, plannedLineage: null }));
});

/** Pages whose HTML holds the owner's data: never in Cache Storage. */
const DYNAMIC_PAGES = ['/', '/today', '/train', '/progress', '/profile', '/coach'];
/** The build under test's prerendered pages (the same HTML for everyone). */
const PRERENDERED = path.resolve(import.meta.dirname, '../.svelte-kit/output/prerendered/pages');
type ManifestChunk = { file: string; css?: string[]; imports?: string[] };
/**
 * The sheets the edit takes, each fetched on intent (v2/10d): All exercises (back to the squat),
 * Sets so far (its rows) and the set editor.
 */
const SHEETS = [
	'src/routes/workout/ExercisesSheet.svelte',
	'src/routes/workout/SetsSheet.svelte',
	'src/routes/workout/SetEditor.svelte'
];
/**
 * The sheets' lazy chunks and every stylesheet Vite's preload waits for before importing them
 * (their own and, recursively, their imports'), from the client build's Vite manifest.
 */
function editorAssets() {
	const manifest = JSON.parse(
		readFileSync(
			path.resolve(import.meta.dirname, '../.svelte-kit/output/client/.vite/manifest.json'),
			'utf8'
		)
	) as Record<string, ManifestChunk>;
	const css = new Set<string>();
	const seen = new Set<string>();
	const walk = (key: string) => {
		if (seen.has(key)) return;
		seen.add(key);
		const chunk = manifest[key]!;
		for (const file of chunk.css ?? []) css.add(`/${file}`);
		for (const imported of chunk.imports ?? []) walk(imported);
	};
	for (const sheet of SHEETS) walk(sheet);
	return { js: SHEETS.map((sheet) => `/${manifest[sheet]!.file}`), css: [...css] };
}

/** The set rows, in Sets so far (open it first: openSets). */
const rows = setRows;
const heading = exerciseName;
/** The set screen's label line: 'Back squat · set 2 of 4'. */
const label = (page: Page) => page.getByTestId('workout-main').getByTestId('exercise-line');
const editor = (page: Page) => page.getByTestId('set-editor');
const pill = (page: Page) => page.getByTestId('sync-pill');
const issue = (page: Page) => page.getByTestId('sync-sheet').getByTestId('sync-issue');
const complete = async (page: Page, effort?: number) => {
	await page.getByTestId('workout-main').getByTestId('complete-set').click();
	await afterDone(page, { effort });
};
const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);
const editSet = (page: Page, index: number) =>
	rows(page)
		.nth(index)
		.getByRole('button', { name: /^Edit set/ })
		.click();

interface SetRow {
	id: string;
	set_index: number;
	reps: number | null;
	weight: number | null;
	deleted: boolean;
}

/** Every set row Postgres holds for the workout with this client id, deleted ones included. */
const setsOf = (workoutId: string) =>
	query<SetRow>(
		`select r.client_mutation_id as id, r.set_index, r.reps, r.weight::float8 as weight,
		        r.deleted_at is not null as deleted
		   from set_records r join workouts w on w.id = r.workout_id
		  where w.client_id = $1
		  order by r.exercise_position, r.set_index, r.client_mutation_id`,
		[workoutId]
	);

const workoutCount = async (workoutId: string) =>
	(
		await query<{ n: number }>('select count(*)::int as n from workouts where client_id = $1', [
			workoutId
		])
	)[0]!.n;

/** The outbox's mutations of one type, in order. */
async function queued<T extends Mutation['type']>(page: Page, type: T) {
	return (await readOutbox(page))
		.map((entry) => entry.envelope)
		.filter((m): m is Extract<Mutation, { type: T }> => m.type === type);
}

/** Opens /workout against the real server, the store connected. */
async function open(page: Page) {
	await gotoWorkout(page, 'strength', { sync: 'real' });
	await expect(page.locator('main#main[data-store]')).toBeAttached();
}

/** A seeded workout whose start has synced, open on the page: its client id. */
async function syncedWorkout(page: Page) {
	const workoutId = await seedWorkout(page, kit);
	await open(page);
	await synced(page);
	expect(await workoutCount(workoutId)).toBe(1);
	return workoutId;
}

/** Every HTML document in Cache Storage, by path and query. */
const cachedHtml = (page: Page) =>
	page.evaluate(async () => {
		const found: string[] = [];
		for (const key of await caches.keys()) {
			const cache = await caches.open(key);
			for (const request of await cache.keys()) {
				const response = await cache.match(request);
				if (!response?.headers.get('content-type')?.includes('text/html')) continue;
				const url = new URL(request.url);
				found.push(url.pathname + url.search);
			}
		}
		return found;
	});

/** The prerendered pages' paths ('/workout' for workout.html, '/' for index.html). */
function prerenderedPaths(dir = PRERENDERED, prefix = ''): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
		if (entry.isDirectory())
			return prerenderedPaths(path.join(dir, entry.name), `${prefix}/${entry.name}`);
		if (!entry.name.endsWith('.html')) return [];
		const name = entry.name.slice(0, -'.html'.length);
		return [name === 'index' ? prefix || '/' : `${prefix}/${name}`];
	});
}

/** What differs between a phone and a desktop window in the whole offline workout. */
interface WholeWorkoutWindow {
	/** Checks what this window shows of exercise `i` (from 0) once its `sets` sets are all logged. */
	logged(page: Page, i: number, name: string, sets: number): Promise<void>;
	/** The name of the finished workout's screenshot. */
	screen: string;
}

const ON_A_PHONE: WholeWorkoutWindow = {
	async logged(page, _i, name, sets) {
		// Sets so far lists every set done, as the device holds them.
		await goToExercise(page, name);
		await openSets(page);
		await expect(rows(page)).toHaveCount(sets);
		for (let set = 0; set < sets; set += 1)
			await expect(rows(page).nth(set)).toHaveAttribute('data-state', 'done');
		await closeSheet(page, 'sets-sheet');
	},
	screen: 'offline-whole-workout-done'
};

const IN_A_DESKTOP_WINDOW: WholeWorkoutWindow = {
	async logged(page, i, _name, sets) {
		// All exercises (the clock sheet's row, where the side list's rows went in v2/10d) counts the
		// sets logged offline, as the device holds them.
		await (await openClock(page)).getByTestId('menu-exercises').click();
		const list = page.getByTestId('workout-side');
		await expect(list.getByRole('listitem').nth(i)).toContainText(`${sets} of ${sets} sets`);
		await closeSheet(page, 'workout-side');
	},
	screen: 'offline-whole-workout-done-desktop'
};

/**
 * A whole workout with the network off, from its start to Done: every set of two exercises of the
 * kit, each set's load typed in, then synced once; Postgres holds exactly those sets, and the
 * whole batch sent again is every change a duplicate. `layout` moves between the exercises.
 */
async function wholeWorkoutOffline(
	page: Page,
	context: BrowserContext,
	testInfo: TestInfo,
	layout: WholeWorkoutWindow
) {
	// Two exercises of the kit, every planned set of each, each set's load typed in.
	const whole: StrengthKit = { ...kit, exercises: kit.exercises.slice(0, 2) };
	const LOADS: Record<string, number> = { back_squat: 100, leg_press: 150 };
	const plan = whole.exercises.map((e) => ({
		key: e.exercise.key,
		name: e.exercise.name,
		sets: e.sets.length,
		load: LOADS[e.exercise.key!]!
	}));
	expect(plan.map((e) => [e.key, e.sets])).toEqual([
		['back_squat', 4],
		['leg_press', 3]
	]);
	const total = plan.reduce((n, e) => n + e.sets, 0);
	/** The effort each set's rest takes (the last set starts none): the finish's session RPE. */
	const EFFORT = 7;

	// The app once online, so its worker has installed and precached the shell; then the
	// network goes, before anything of the workout exists.
	await page.goto('/profile');
	await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
		timeout: 15_000
	});
	await context.setOffline(true);
	await page.waitForFunction(() => !navigator.onLine);

	// 1. Started offline: the workout and its workout.start on this device alone (seedWorkout:
	// as workout.start leaves them), opened from the precache.
	const workoutId = await seedWorkout(page, whole);
	await page.goto('/workout');
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(page.getByTestId('offline-state')).toHaveCount(0);

	// 2. Every set of both exercises: the flow moves on to the next once one is done (v2/10d).
	for (const [i, exercise] of plan.entries()) {
		await goToExercise(page, exercise.name);
		await expect(heading(page)).toHaveText(exercise.name);
		for (let set = 1; set <= exercise.sets; set += 1) {
			await expect(label(page)).toContainText(`set ${set} of ${exercise.sets}`);
			await enterNumbers(page, { load: String(exercise.load) });
			await complete(page, EFFORT);
		}
		const next = plan[i + 1];
		if (next) await expect(heading(page)).toHaveText(next.name);
		// The last set starts no rest: That was the last set (v2/10g, L1).
		else await expect(page.getByTestId('last-set')).toContainText('That was the last set');
		await layout.logged(page, i, exercise.name, exercise.sets);
	}

	// 3. Finished offline: no planned set is open, so Done (v2/10g, F1) says none is; Finish keeps
	// the workout on this device, with the sets' average effort as its session RPE.
	await page.getByTestId('workout-menu-button').click();
	await page.getByTestId('workout-menu').getByTestId('menu-finish').click();
	const sheet = page.getByTestId('finish-sheet');
	await expect(sheet.getByTestId('workout-summary')).toBeVisible();
	await expect(sheet, 'every planned set is logged').not.toContainText('still open');
	await expect(
		sheet.getByTestId('finish-fact').filter({ hasText: 'Average effort' })
	).toContainText(`${EFFORT} of 10`);
	await sheet.getByTestId('finish-done').click();
	const summary = page.getByTestId('workout-summary');
	const saved = summary.getByTestId('summary-saved-here');
	await expect(saved).toContainText(`${whole.title} · saved on this device`);
	await expect(saved).toContainText('It’ll reach your history when you’re back online.');
	await captureScreen(page, testInfo, layout.screen);

	await expect
		.poll(async () => (await readOutbox(page)).at(-1)?.envelope.type)
		.toBe('workout.finish');
	const batch = (await readOutbox(page)).map((e) => e.envelope);
	const types = batch.map((m) => m.type);
	expect(types[0]).toBe('workout.start');
	// Each set's log, then the effort its rest took (a set.edit of it), but the last set's: it
	// starts no rest.
	expect(types.filter((type) => type.startsWith('set.'))).toEqual(
		Array.from({ length: total }, (_, i) =>
			i < total - 1 ? ['set.log', 'set.edit'] : ['set.log']
		).flat()
	);
	const logs = await queued(page, 'set.log');
	expect(await workoutCount(workoutId), 'nothing reaches Postgres offline').toBe(0);

	// 4. Online: the outbox empties, and Postgres holds the workout once, completed, with exactly
	// the sets logged, each once, in order, with the values typed in.
	await context.setOffline(false);
	await synced(page);
	await expect(summary.getByTestId('view-in-history')).toBeVisible({ timeout: 15_000 });
	expect(
		await query(
			`select status, session_rpe::float8 as rpe, finished_at is not null as finished
			   from workouts where client_id = $1`,
			[workoutId]
		)
	).toEqual([{ status: 'completed', rpe: 7, finished: true }]);
	const stored = () =>
		query<{
			id: string;
			key: string;
			position: number;
			set_index: number;
			reps: number | null;
			weight: number | null;
			deleted: boolean;
			skipped: boolean;
		}>(
			`select r.client_mutation_id as id, x.key, r.exercise_position as position, r.set_index,
			        r.reps, r.weight::float8 as weight, r.deleted_at is not null as deleted,
			        r.is_skipped as skipped
			   from set_records r
			   join workouts w on w.id = r.workout_id
			   join exercises x on x.id = r.exercise_id
			  where w.client_id = $1
			  order by r.exercise_position, r.set_index, r.client_mutation_id`,
			[workoutId]
		);
	const expected = logs.map((log) => ({
		id: log.entityId,
		key: plan[log.payload.position - 1]!.key,
		position: log.payload.position,
		set_index: log.payload.setIndex,
		reps: log.payload.reps,
		weight: log.payload.weight,
		deleted: false,
		skipped: false
	}));
	expect(
		expected.map((s) => [s.key, s.set_index, s.weight]),
		'the sets logged, as typed in'
	).toEqual(plan.flatMap((e) => Array.from({ length: e.sets }, (_, i) => [e.key, i + 1, e.load])));
	expect(await stored()).toEqual(expected);
	/** The sync ledger's applied mutations of this workout, by type. */
	const ledger = () =>
		query<{ type: string; n: number }>(
			`select type, count(*)::int as n from sync_mutations
			  where workout_client_id = $1 group by type order by type`,
			[workoutId]
		);
	const applied = [...Map.groupBy(types, (type) => type)]
		.map(([type, all]) => ({ type, n: all.length }))
		.sort((a, b) => a.type.localeCompare(b.type));
	expect(await ledger()).toEqual(applied);

	// 5. The whole offline batch again, straight through the API: every change a duplicate, and
	// Postgres unchanged.
	const response = await page.request.post(SYNC_URL, {
		headers: SAME_ORIGIN,
		data: { v: 1, mutations: batch } satisfies SyncRequest
	});
	expect(response.status()).toBe(200);
	const { results } = (await response.json()) as SyncResponse;
	expect(results.map((r) => [r.id, r.status])).toEqual(batch.map((m) => [m.id, 'duplicate']));
	expect(await stored()).toEqual(expected);
	expect(await ledger()).toEqual(applied);
	expect(await workoutCount(workoutId)).toBe(1);
}

test.describe('journey 2: offline logging, reconnect sync and replays', () => {
	// Chromium keeps its service worker for the reload offline; WebKit blocks it (see the header).
	test.use({
		serviceWorkers: async ({ browserName }, use) =>
			use(browserName === 'chromium' ? 'allow' : 'block')
	});

	test('four sets logged offline, one edited and one deleted: they survive a reload, sync once with the final values, and every replay is a duplicate', async ({
		page,
		context,
		browserName
	}) => {
		// Several waits of up to 15 s each: the default 30 s is too tight on a slow CI leg.
		test.slow();
		const workoutId = await syncedWorkout(page);
		const withWorker = browserName === 'chromium';
		if (withWorker) {
			await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
				timeout: 15_000
			});
		}

		// The editor is fetched on a row's first intent; without the worker's precache (WebKit) that
		// fetch would fail offline. Vite's preload first waits for the editor's stylesheets and skips
		// one only when a <link rel=stylesheet> for it is already in the document, so link each and
		// await its load, then import the chunk so the app's import resolves from the module map.
		await page.evaluate(async ({ js: chunks, css }) => {
			for (const href of css) {
				const link = document.createElement('link');
				link.rel = 'stylesheet';
				link.href = href;
				const loaded = new Promise((resolve, reject) => {
					link.addEventListener('load', resolve);
					link.addEventListener('error', () => reject(new Error(`stylesheet ${href} failed`)));
				});
				document.head.append(link);
				await loaded;
			}
			for (const js of chunks) await import(js);
		}, editorAssets());

		// 1. Offline mid-workout: four sets, set 2 edited to 4 reps, set 4 deleted.
		await context.setOffline(true);
		await page.waitForFunction(() => !navigator.onLine);
		for (let set = 0; set < 4; set += 1) await complete(page);
		// The squat done, the flow is on the leg press (v2/10d): its rows are back in Sets so far.
		await goToExercise(page, 'Back squat');
		await openSets(page);
		await expect(rows(page)).toHaveCount(4);
		for (let set = 0; set < 4; set += 1) {
			await expect(rows(page).nth(set)).toHaveAttribute('data-state', 'done');
		}
		await editSet(page, 1);
		const amount = editor(page).getByTestId('edit-amount').getByRole('spinbutton');
		await amount.click();
		await amount.fill('4');
		await amount.press('Enter');
		await editor(page).getByTestId('save-set').click();
		await expect(editor(page)).toBeHidden();
		await expect(rows(page).nth(1)).toContainText('× 4 reps');
		await editSet(page, 3);
		await editor(page).getByTestId('delete-set').click();
		await editor(page).getByTestId('confirm-delete').click();
		await expect(editor(page)).toBeHidden();
		await expect(rows(page).nth(3)).not.toHaveAttribute('data-state', 'done');

		await expect
			.poll(async () => (await readOutbox(page)).map((e) => e.envelope.type))
			.toEqual(['set.log', 'set.log', 'set.log', 'set.log', 'set.edit', 'set.delete']);
		await expect(pill(page)).toHaveText('Offline · 6 pending');
		const batch = (await readOutbox(page)).map((e) => e.envelope);
		const logs = await queued(page, 'set.log');
		expect(logs).toHaveLength(4);
		expect(await setsOf(workoutId), 'nothing reaches Postgres offline').toEqual([]);

		// 2. A reload offline: the precached shell serves /workout, with every set.
		if (withWorker) {
			await page.reload();
			await expect(page.locator('main#main[data-store]')).toBeAttached();
			await openSets(page);
			for (let set = 0; set < 3; set += 1) {
				await expect(rows(page).nth(set)).toHaveAttribute('data-state', 'done');
			}
			await expect(rows(page).nth(1)).toContainText('× 4 reps');
			await expect(rows(page).nth(3)).not.toHaveAttribute('data-state', 'done');
			expect((await readOutbox(page)).map((e) => e.envelope)).toEqual(batch);
		}

		// 3. Online: the outbox empties, one row per set, with the final values.
		await context.setOffline(false);
		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		const expected: SetRow[] = logs.map((log, i) => ({
			id: log.entityId,
			set_index: i + 1,
			reps: i === 1 ? 4 : log.payload.reps,
			weight: log.payload.weight,
			deleted: i === 3
		}));
		expect(await setsOf(workoutId)).toEqual(expected);
		expect(await workoutCount(workoutId)).toBe(1);

		// 4. An already-synced mutation back in the outbox: answered, removed, still one row.
		await injectMutation(page, logs[0]!);
		await synced(page);
		expect(await setsOf(workoutId)).toEqual(expected);

		// 5. The same batch straight through the API: every result is a duplicate.
		const response = await page.request.post(SYNC_URL, {
			headers: SAME_ORIGIN,
			data: { v: 1, mutations: batch } satisfies SyncRequest
		});
		expect(response.status()).toBe(200);
		const { results } = (await response.json()) as SyncResponse;
		expect(results.map((r) => [r.id, r.status])).toEqual(batch.map((m) => [m.id, 'duplicate']));
		expect(await setsOf(workoutId)).toEqual(expected);

		// 7. Cache Storage holds no dynamic HTML, after the app's pages were opened.
		if (withWorker) {
			for (const visit of ['/today', '/profile', '/workout']) await page.goto(visit);
			await expect(page.locator('main#main[data-ready]')).toBeAttached();
			const html = await cachedHtml(page);
			const prerendered = prerenderedPaths();
			expect(html).toContain('/workout');
			expect(prerendered).toContain('/workout');
			expect(
				html.filter((p) => !prerendered.includes(p)),
				'only prerendered HTML'
			).toEqual([]);
			for (const dynamic of DYNAMIC_PAGES) expect(html).not.toContain(dynamic);
		}
	});

	test('a whole workout with the network off, from its start to Done: every set of two exercises, then synced once, and Postgres holds exactly those sets', async ({
		page,
		context,
		browserName
	}, testInfo) => {
		// The workout page is opened offline from the worker's precache, and Playwright's offline
		// emulation reaches the worker only in Chromium (see the header).
		test.skip(
			browserName !== 'chromium',
			'offline emulation of the service worker is Chromium-only'
		);
		test.slow();
		await wholeWorkoutOffline(page, context, testInfo, ON_A_PHONE);
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('a whole workout with the network off in a 1440 × 900 window, moved through from the side list: every set synced once, and Postgres holds exactly those sets', async ({
			page,
			context,
			browserName
		}, testInfo) => {
			// As on the phone: opened offline from the precache, which only Chromium emulates.
			test.skip(
				browserName !== 'chromium',
				'offline emulation of the service worker is Chromium-only'
			);
			test.slow();
			await wholeWorkoutOffline(page, context, testInfo, IN_A_DESKTOP_WINDOW);
		});
	});

	test('two tabs logging alternately: one row per set, and both tabs show every set', async ({
		page,
		context
	}) => {
		const workoutId = await syncedWorkout(page);
		const other = await context.newPage();
		await open(other);
		const tabs = [page, other, page, other];

		for (const [i, tab] of tabs.entries()) {
			// The tab about to log has seen the set before it, from the other tab: its set at hand
			// is the next one.
			await expect(label(tab)).toContainText(`set ${i + 1} of 4`);
			await complete(tab);
		}
		for (const tab of [page, other]) {
			await goToExercise(tab, 'Back squat');
			await openSets(tab);
			for (let set = 0; set < 4; set += 1) {
				await expect(rows(tab).nth(set)).toHaveAttribute('data-state', 'done');
			}
		}

		await synced(page);
		await synced(other);
		const sets = await setsOf(workoutId);
		expect(sets.map((s) => [s.set_index, s.deleted])).toEqual([
			[1, false],
			[2, false],
			[3, false],
			[4, false]
		]);
		expect(new Set(sets.map((s) => s.id)).size).toBe(4);
		await other.close();
	});
});

const SQUAT = 'back_squat';
const refused = (workoutId: string) => {
	const slot = kit.exercises.find((e) => e.exercise.key === SQUAT)!;
	return createMutation('set.log', {
		workoutId,
		at: new Date().toISOString(),
		payload: {
			position: slot.position,
			exerciseId: slot.exercise.id,
			plannedLineage: null,
			setIndex: 1,
			reps: 5,
			seconds: null,
			metres: null,
			weight: 1001,
			assistance: null,
			unit: 'kg',
			rpe: 8,
			missedReps: 0,
			isWarmup: false,
			isExtra: false
		} satisfies MutationPayloads['set.log']
	});
};

test.describe('journey 3: a failed sync recovers', () => {
	// page.route fails and drops answers: on WebKit only without a service worker.
	test.use({ serviceWorkers: 'block' });

	test('the sync answers 500, then 200: retried, and the sets land once', async ({ page }) => {
		let sent = 0;
		await page.route(`**${SYNC_URL}`, (route) =>
			++sent <= 2
				? route.fulfill({ status: 500, json: { error: 'unavailable' } })
				: route.continue()
		);
		const workoutId = await seedWorkout(page, kit);
		await open(page);
		await complete(page);
		await complete(page);
		// Two sets done: the third is the set at hand.
		await expect(label(page)).toContainText('set 3 of 4');

		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		expect(sent).toBeGreaterThanOrEqual(3);
		expect(await workoutCount(workoutId)).toBe(1);
		expect((await setsOf(workoutId)).map((s) => [s.set_index, s.deleted])).toEqual([
			[1, false],
			[2, false]
		]);
	});

	test('an answer lost after the server committed: answered duplicate on the resend, one row', async ({
		page
	}) => {
		const workoutId = await syncedWorkout(page);
		const answers: string[][] = [];
		await page.route(`**${SYNC_URL}`, async (route) => {
			const response = await route.fetch();
			const { results } = (await response.json()) as SyncResponse;
			answers.push(results.map((r) => r.status));
			return answers.length === 1 ? route.abort() : route.fulfill({ response });
		});
		await complete(page);

		await synced(page);
		expect(answers).toEqual([['applied'], ['duplicate']]);
		expect((await setsOf(workoutId)).map((s) => [s.set_index, s.deleted])).toEqual([[1, false]]);
	});

	test('a permanently invalid change is shown with its reason, then discarded: nothing in Postgres', async ({
		page
	}) => {
		const workoutId = await syncedWorkout(page);
		const bad = refused(workoutId);
		await injectMutation(page, bad);

		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		await expect(issue(page)).toHaveCount(1);
		await expect(issue(page)).toContainText('Weight: Up to 1000 kg');
		await issue(page).getByTestId('discard-change').click();
		await issue(page).getByTestId('confirm-discard').click();

		await expect(issue(page)).toHaveCount(0);
		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		expect(await setsOf(workoutId)).toEqual([]);
		await expect
			.poll(() => query('select type from sync_mutations where mutation_id = $1', [bad.id]))
			.toEqual([{ type: 'discarded' }]);
	});
});
