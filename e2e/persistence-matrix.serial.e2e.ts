/**
 * The PRD §18 persistence cases M4's journeys leave open, on an iPhone viewport in both engines,
 * each with the mechanism it really uses (journey-offline.serial.e2e.ts covers network loss,
 * syncing, duplicates and failed-sync recovery):
 * 1. A real browser crash: the browser runs on a profile in its own temporary directory, and
 *    every process carrying that directory is killed with SIGKILL (persistence-support.ts crash),
 *    so no pagehide, unload or shutdown runs; context.close() would fire pagehide, so it is never
 *    the crash. Relaunched on the same profile, the workout resumes and syncs exactly once. A
 *    second case does the same in a 1440 × 900 Desktop Chrome window (Chromium only), where All
 *    exercises (the side list's interim home, v2/10d) and the resting screen resume too.
 * 2. A page closed while its sync request is held: reopened, the outbox replays.
 * 3. The network flapping while a backlog flushes, at counted requests, never on timers.
 * 4. An app update: a byte-different service worker installs mid-workout and takes over once the
 *    app is reopened, the workout intact throughout.
 * 5. A reload of /workout offline, on WebKit too.
 * Where an engine cannot do what a case needs, the case records the gap and its reason (an
 * annotation and a log line) instead of passing on a weaker mechanism. Every case prints its
 * counts and its mechanism. Each asserts only its own workout's rows, by client id. Serial: it
 * writes workouts of the one owner.
 */
import {
	devices,
	expect,
	test,
	type BrowserContextOptions,
	type Page,
	type PlaywrightWorkerArgs,
	type PlaywrightWorkerOptions,
	type Route,
	type TestInfo
} from '@playwright/test';
import { SYNC_URL } from '../src/lib/client/workout/sync';
import type { Mutation, StrengthKit, SyncRequest, SyncResponse } from '../src/lib/domain/workout';
import { boxOf, DESKTOP } from './desktop';
import {
	adHoc,
	crash,
	firstExerciseSet,
	profile,
	serveOlderWorker,
	setsOf,
	workoutCount
} from './persistence-support';
import {
	afterDone,
	closeSheet,
	exerciseName,
	expectFocusColumn,
	gotoWorkout,
	goToExercise,
	injectMutation,
	openClock,
	openSets,
	readOutbox,
	readWorkout,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
/** The first exercise's planned sets: a set beyond them is an extra one, after Add a set. */
let planned: number;
test.beforeAll(async () => {
	kit = adHoc((await workoutDay()).strength);
	planned = kit.exercises[0]!.sets.length;
});

const rows = setRows;
const heading = exerciseName;
/** The first exercise's name: its extra sets are added there. */
const first = () => kit.exercises[0]!.exercise.name;
const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

/** The outbox's set.log mutations, in order. */
const queuedSets = async (page: Page) =>
	(await readOutbox(page))
		.map((entry) => entry.envelope)
		.filter((m): m is Extract<Mutation, { type: 'set.log' }> => m.type === 'set.log');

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

/**
 * Logs sets `from` to `from + count - 1` of the first exercise with Done, each rest ended with
 * Start next set. Its planned sets done, the flow moves on (v2/10d): an extra set is asked for on
 * the first exercise again, from its state's Add a set. With `keepRest`, the last set's rest is
 * kept: its resting screen stays, the whole screen (v2/10b), for a crash to interrupt.
 */
async function logSets(page: Page, count: number, from = 1, { keepRest = false } = {}) {
	for (let set = from; set < from + count; set += 1) {
		const extra = set > planned;
		if (extra) {
			await goToExercise(page, first());
			await page.getByTestId('exercise-state').getByTestId('add-set').click();
			await expect(page.getByTestId('exercise-line')).toContainText('extra set');
		}
		await page.getByTestId('workout-main').getByTestId('complete-set').click();
		if (keepRest && set === from + count - 1) {
			await expect(page.getByTestId('rest-timer')).toBeVisible();
			return;
		}
		await afterDone(page);
	}
	await expectStates(page, from + count - 1);
}

/**
 * The first exercise's first `count` rows, in Sets so far: done, then extra; `total` rows in all
 * when given.
 */
async function expectStates(page: Page, count: number, total?: number) {
	await goToExercise(page, first());
	await openSets(page);
	if (total !== undefined) await expect(rows(page)).toHaveCount(total);
	for (const [i, state] of statesAfter(count).entries()) {
		await expect(rows(page).nth(i)).toHaveAttribute('data-state', state);
	}
	await closeSheet(page, 'sets-sheet');
}

/**
 * Sets so far, a logged row's editor (on its hover) and All exercises are each fetched on intent
 * (StrengthView.svelte). The worker is blocked here, so nothing is precached: they are fetched
 * online, by opening them as the owner would, before the sets logged offline. Offline, a sheet
 * not fetched yet would fail to load, and the page would read 'App updated'
 * (journey-offline.serial.e2e.ts loads them ahead for the same reason).
 */
async function fetchHoverChunks(page: Page) {
	await openSets(page);
	await rows(page)
		.first()
		.getByRole('button', { name: /^Edit set/ })
		.hover();
	await closeSheet(page, 'sets-sheet');
	await (await openClock(page)).getByTestId('menu-exercises').click();
	// Open before Escape: the sheet's chunk is fetched now, and an Escape that comes first is lost.
	await expect(page.getByTestId('workout-side')).toBeVisible();
	await closeSheet(page, 'workout-side');
	await page.mouse.move(0, 0);
	await page.waitForLoadState('networkidle');
}

/** The row states the first exercise shows after `count` sets. */
const statesAfter = (count: number) =>
	Array.from({ length: count }, (_, i) => (i < planned ? 'done' : 'extra'));

/** What a case printed: an annotation on the test and a line in the log. */
function report(testInfo: TestInfo, type: string, description: string) {
	testInfo.annotations.push({ type, description });
	console.log(`persistence-matrix [${testInfo.project.name}] ${type}: ${description}`);
}

/** Records an engine gap with its reason, then skips the rest of the case. */
function gap(testInfo: TestInfo, reason: string): never {
	report(testInfo, 'gap', reason);
	test.skip(true, reason);
	throw new Error('unreachable: test.skip throws');
}

/** The service worker registration's workers, by state. */
const workers = (page: Page) =>
	page.evaluate(async () => {
		const registration = await navigator.serviceWorker.getRegistration();
		return {
			installing: registration?.installing?.state ?? null,
			waiting: registration?.waiting?.state ?? null,
			active: registration?.active?.state ?? null
		};
	});

/** The fixtures a crash case launches its own browser with. */
type Launcher = Pick<
	PlaywrightWorkerArgs & PlaywrightWorkerOptions,
	'playwright' | 'browserName' | 'launchOptions'
>;

/**
 * The browser is killed with SIGKILL after 3 sets online and 3 offline, then relaunched on its
 * profile: the workout resumes with its exercise, 6 sets and rest timer (and whatever `resumed`
 * checks of this window), and syncs exactly 6 rows. `browserWindow` is the context the browser
 * opens with each time: the project's iPhone, or a desktop window.
 */
async function crashMidWorkout(
	{ playwright, browserName, launchOptions }: Launcher,
	browserWindow: BrowserContextOptions,
	testInfo: TestInfo,
	resumed: (page: Page, exercise: string) => Promise<void> = async () => {}
) {
	const browser = profile(playwright[browserName], {
		...launchOptions,
		...browserWindow,
		// The crash is the point here, not the precache; WebKit's page.route and offline
		// emulation need the worker blocked anyway (journey-offline.serial.e2e.ts).
		serviceWorkers: 'block'
	});
	try {
		let context = await browser.launch();
		let page = context.pages()[0] ?? (await context.newPage());
		const workoutId = await syncedWorkout(page);

		await logSets(page, 3);
		await synced(page);
		expect(await setsOf(workoutId)).toHaveLength(3);
		await fetchHoverChunks(page);
		await context.setOffline(true);
		await page.waitForFunction(() => !navigator.onLine);
		// Read before the 6th set: its rest is kept, and its resting screen takes the card's place.
		const exercise = (await heading(page).textContent())!.trim();
		await logSets(page, 3, 4, { keepRest: true });
		// Written to IndexedDB, rest timer included, before the crash.
		await expect.poll(async () => (await queuedSets(page)).length).toBe(3);
		const record = (await readWorkout(page, workoutId)) as {
			device: { rest: unknown; position: number };
		};
		expect(record.device.rest, 'the 6th set started the rest timer').not.toBeNull();
		await expect(page.getByTestId('rest-timer')).toBeVisible();

		const killed = await crash(context, browser.dir);
		if (killed.length === 0) {
			await context.close();
			const reason = `no ${browserName} process carries the profile directory on its command line, so it cannot be killed by it`;
			expect(browserName, reason).toBe('webkit');
			gap(testInfo, reason);
		}

		context = await browser.launch();
		page = context.pages()[0] ?? (await context.newPage());
		await open(page);
		// The rest the kill interrupted is back, from its timestamps: the resting screen.
		await expect(page.getByTestId('rest-timer')).toBeVisible();
		const reopened = (await readWorkout(page, workoutId)) as {
			device: { rest: unknown; position: number };
		};
		expect(reopened.device.rest, 'the same rest, from its timestamps').toEqual(record.device.rest);
		// On the 6th set's exercise, where the kill left it: an extra set never moves on by itself.
		expect(reopened.device.position, 'the same exercise').toBe(record.device.position);
		await resumed(page, exercise);
		// Its rest's Next row names the exercise after it, and Start next set ends the rest and goes
		// there (6.3); the exercise keeps its 6 sets.
		await expect(page.getByTestId('rest-next')).not.toContainText(exercise);
		await page.getByTestId('start-next').click();
		await expect(page.getByTestId('rest-timer')).toHaveCount(0);
		await expect(heading(page)).not.toHaveText(exercise);
		await expectStates(page, 6, 6);

		await synced(page);
		const sets = await setsOf(workoutId);
		expect(sets.map((s) => [s.set_index, s.deleted])).toEqual(
			[1, 2, 3, 4, 5, 6].map((i) => [i, false])
		);
		expect(new Set(sets.map((s) => s.id)).size).toBe(6);
		expect(await workoutCount(workoutId)).toBe(1);
		report(
			testInfo,
			'crash',
			`SIGKILL to ${killed.length} process(es) whose command line carries the profile directory (not CDP Browser.crash); after the relaunch: 6 sets on screen, the rest timer restored, ${sets.length} rows`
		);
		await context.close();
	} finally {
		browser.remove();
	}
}

test.describe('a browser crash and reopen', () => {
	test('the browser is killed with SIGKILL after 3 sets online and 3 offline: relaunched on its profile, the workout resumes with its exercise, 6 sets and rest timer, and syncs exactly 6 rows', async ({
		playwright,
		browserName,
		launchOptions,
		baseURL,
		viewport,
		userAgent,
		deviceScaleFactor,
		isMobile,
		hasTouch,
		colorScheme
	}, testInfo) => {
		// Two browser launches and a crash: the default 30 s is too tight on a slow CI leg.
		test.slow();
		await crashMidWorkout(
			{ playwright, browserName, launchOptions },
			{ baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, colorScheme },
			testInfo
		);
	});

	test.describe('in a desktop window', () => {
		// The desktop-chromium project's window: Desktop Chrome at 1440 × 900, a mouse and no touch.
		test.use({ ...DESKTOP, userAgent: devices['Desktop Chrome'].userAgent });

		test('killed with SIGKILL mid-workout in a 1440 × 900 window and relaunched: the resting screen heads the main column, All exercises marks the exercise with its planned sets done, and it syncs exactly 6 rows', async ({
			playwright,
			browserName,
			launchOptions,
			baseURL,
			viewport,
			userAgent,
			deviceScaleFactor,
			isMobile,
			hasTouch,
			colorScheme,
			contextOptions
		}, testInfo) => {
			test.skip(
				browserName !== 'chromium',
				'the desktop window is Chrome: there is no desktop WebKit project (docs/testing.md)'
			);
			test.slow();
			await crashMidWorkout(
				{ playwright, browserName, launchOptions },
				{
					// The screen size: DESKTOP passes it through contextOptions.
					...contextOptions,
					baseURL,
					viewport,
					userAgent,
					deviceScaleFactor,
					isMobile,
					hasTouch,
					colorScheme
				},
				testInfo,
				async (page, exercise) => {
					// The rest the kill interrupted is the resting screen (v2/10b), the whole column.
					const rest = await boxOf(page.getByTestId('rest-timer'));
					const main = await boxOf(page.getByTestId('workout-main'));
					expect(
						Math.abs(rest.y - main.y),
						'the resting screen first in the main column'
					).toBeLessThanOrEqual(1);
					// The desk's 390 px column, centred both ways (v2/10e).
					await expectFocusColumn(page, page.getByTestId('rest-timer'));
					// All exercises (the clock sheet's, the side list's home since v2/10d) marks the resumed
					// exercise current, with its planned sets done (extra sets never count).
					await (await openClock(page)).getByTestId('menu-exercises').click();
					const current = page.getByTestId('workout-side').locator('[aria-current="step"]');
					await expect(current).toContainText(exercise);
					await expect(current).toContainText(`${planned} of ${planned} sets`);
					await closeSheet(page, 'workout-side');
				}
			);
		});
	});
});

test.describe('the network during a sync', () => {
	// Held, dropped and failed requests are page routes: on WebKit only without a service worker.
	test.use({ serviceWorkers: 'block' });

	test('a page closed while its sync request is held: reopened, the sets replay, one row per set', async ({
		page,
		context
	}, testInfo) => {
		const workoutId = await syncedWorkout(page);
		/** Every sync request the closing page sent, held unanswered: their mutation counts. */
		const held: number[] = [];
		await context.route(`**${SYNC_URL}`, (route) => {
			held.push((route.request().postDataJSON() as SyncRequest).mutations.length);
		});

		await logSets(page, 2);
		await expect.poll(async () => (await queuedSets(page)).length).toBe(2);
		await expect.poll(() => held.length).toBeGreaterThan(0);
		const logs = await queuedSets(page);
		// Closing fires pagehide, whose keepalive send goes to the same route; a browser may still
		// deliver it once the page is gone, so the replay is proven by the reopened page's request.
		await page.close();
		const beforeReopen = (await setsOf(workoutId)).length;

		await context.unrouteAll({ behavior: 'ignoreErrors' });
		/** The reopened page's sync requests, by their set.log ids: the replay, whatever landed first. */
		const replayed: string[][] = [];
		await context.route(`**${SYNC_URL}`, (route) => {
			const { mutations } = route.request().postDataJSON() as SyncRequest;
			replayed.push(mutations.filter((m) => m.type === 'set.log').map((m) => m.id));
			return route.continue();
		});
		const reopened = await context.newPage();
		await open(reopened);
		await synced(reopened);
		expect(replayed[0], 'the reopened page resent both sets').toEqual(logs.map((log) => log.id));
		const sets = await setsOf(workoutId);
		expect(sets.map((s) => [s.id, s.set_index, s.deleted])).toEqual(
			logs.map((log, i) => [log.entityId, i + 1, false])
		);
		expect(await workoutCount(workoutId)).toBe(1);
		report(
			testInfo,
			'closed mid-sync',
			`${held.length} request(s) held while the page closed (${held.join(', ')} changes), ${beforeReopen} rows before reopening, ${replayed.length} replay request(s), ${sets.length} rows after`
		);
		await reopened.close();
	});

	test('the network drops at 10 counted steps of a 20-set flush, before and after the server commits: 20 rows in order, none duplicated', async ({
		page,
		context
	}, testInfo) => {
		// Ten drops and ten reconnects, each waited for.
		test.slow();
		const workoutId = await syncedWorkout(page);
		const sets = Array.from({ length: 20 }, (_, i) => firstExerciseSet(kit, workoutId, i + 1));
		/** The sets queued offline before the flush; the rest are logged while it is under way. */
		const BACKLOG = 4;
		/** Logged while each of the first dropped requests is out, so the next batch carries them too. */
		const PER_DROP = 2;
		const FLAPS = 10;
		await context.setOffline(true);
		await page.waitForFunction(() => !navigator.onLine);
		for (const set of sets.slice(0, BACKLOG)) await injectMutation(page, set);
		let queued = BACKLOG;

		/** Each request's size, and every answer the server gave with what it had committed before. */
		const batches: number[] = [];
		const answers: { id: string; status: string; committedBefore: boolean }[] = [];
		const committed = new Set<string>();
		let dropped = 0;
		await context.route(`**${SYNC_URL}`, async (route) => {
			const { mutations } = route.request().postDataJSON() as SyncRequest;
			batches.push(mutations.length);
			// Counted requests, alternately dropped before and after the server commits.
			const when = dropped >= FLAPS ? null : dropped % 2 === 0 ? 'before commit' : 'after commit';
			if (when) {
				for (let i = 0; i < PER_DROP && queued < sets.length; i += 1) {
					await injectMutation(page, sets[queued++]!);
				}
			}
			if (when === 'before commit') return drop(route);
			const response = await route.fetch();
			const { results } = (await response.json()) as SyncResponse;
			for (const { id, status } of results) {
				answers.push({ id, status, committedBefore: committed.has(id) });
			}
			for (const { id } of results) committed.add(id);
			if (when === 'after commit') return drop(route);
			return route.fulfill({ response });
		});
		/** The network goes, the request with it; once the page has seen it, it comes back. */
		async function drop(route: Route) {
			dropped += 1;
			await route.abort('internetdisconnected');
			await context.setOffline(true);
			await page.waitForFunction(() => !navigator.onLine);
			await context.setOffline(false);
		}

		await context.setOffline(false);
		await expect.poll(() => dropped, { timeout: 30_000 }).toBe(FLAPS);
		expect(queued).toBe(sets.length);
		await synced(page);

		const rowsNow = await setsOf(workoutId);
		expect(rowsNow.map((s) => [s.id, s.set_index, s.deleted])).toEqual(
			sets.map((set, i) => [set.entityId, i + 1, false])
		);
		expect(await workoutCount(workoutId)).toBe(1);
		const ids = (status: string) => answers.filter((a) => a.status === status).map((a) => a.id);
		expect(ids('applied'), 'applied once each, in outbox order').toEqual(sets.map((s) => s.id));
		expect(
			answers.filter((a) => (a.status === 'duplicate') !== a.committedBefore),
			'duplicate exactly for the resends of sets already committed'
		).toEqual([]);
		expect(Math.max(...batches), 'later batches carry the backlog together').toBe(sets.length);
		expect(ids('duplicate').length).toBeGreaterThan(0);
		report(
			testInfo,
			'network flaps',
			`context.setOffline at ${dropped} counted requests (${FLAPS / 2} before the commit, ${FLAPS / 2} after); batches of ${batches.join(', ')} sets; ${ids('applied').length} applied, ${ids('duplicate').length} duplicate answers, ${rowsNow.length} rows`
		);
	});
});

test.describe('an app update mid-workout', () => {
	// The service worker is the point here: allowed on both engines.
	test.use({ serviceWorkers: 'allow' });

	test('a byte-different service worker installs mid-workout: the workout stays intact, and once the app is reopened the new worker is active and the workout carries on', async ({
		page,
		context,
		browserName
	}, testInfo) => {
		test.slow();
		// The worker that installs first is the deployment before this one; the server's own
		// script, byte-different, is the update.
		const served = await serveOlderWorker(context);
		const workoutId = await syncedWorkout(page);
		await expect
			.poll(async () => (await workers(page)).active, { timeout: 15_000 })
			.toBe('activated');
		if (served() === 0) {
			const reason = `${browserName}'s service worker script fetch never reached context.route, so no byte-different worker could be installed first`;
			expect(browserName, reason).toBe('webkit');
			gap(testInfo, reason);
		}
		await logSets(page, 2);
		await synced(page);
		const exercise = (await heading(page).textContent())!.trim();

		const failed = await page.evaluate(async () => {
			const registration = await navigator.serviceWorker.ready;
			return registration.update().then(
				() => null,
				(error: unknown) => String(error)
			);
		});
		expect(failed).toBeNull();
		await expect
			.poll(async () => (await workers(page)).waiting, { timeout: 15_000 })
			.toBe('installed');

		// Mid-workout the page keeps its worker, and the workout goes on.
		await expectStates(page, 2);
		await logSets(page, 1, 3);
		await synced(page);

		// The app is left and opened again: with no page left on the old worker, the new one
		// activates. A navigation that reached the old worker before it let go is opened again
		// (counted, at most three times).
		let opens = 0;
		do {
			opens += 1;
			await page.goto('about:blank');
			await open(page);
		} while ((await workers(page)).waiting !== null && opens < 3);
		await expect
			.poll(() => workers(page), { timeout: 15_000 })
			.toEqual({ installing: null, waiting: null, active: 'activated' });
		await expect(heading(page)).toHaveText(exercise);
		await expectStates(page, 3);
		await logSets(page, 1, 4);
		await synced(page);
		const sets = await setsOf(workoutId);
		expect(sets.map((s) => [s.set_index, s.deleted])).toEqual([1, 2, 3, 4].map((i) => [i, false]));
		report(
			testInfo,
			'app update',
			`context.route served the first install's script ${served()} time(s) with a comment appended, the update check the server's own; the new worker installed mid-workout and was active after ${opens} reopen(s); ${sets.length} rows`
		);
	});
});

test.describe('an offline reload', () => {
	// Chromium keeps its service worker for the reload offline; WebKit blocks it (see the test).
	test.use({
		serviceWorkers: async ({ browserName }, use) =>
			use(browserName === 'chromium' ? 'allow' : 'block')
	});

	test('a reload of /workout offline restores the workout from IndexedDB, and reconnecting syncs it once', async ({
		page,
		context,
		browserName
	}, testInfo) => {
		const workoutId = await syncedWorkout(page);
		const withWorker = browserName === 'chromium';
		if (withWorker) {
			await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
				timeout: 15_000
			});
		}
		await logSets(page, 2);
		await synced(page);
		const exercise = (await heading(page).textContent())!.trim();

		if (withWorker) {
			await context.setOffline(true);
			await page.waitForFunction(() => !navigator.onLine);
		} else {
			report(
				testInfo,
				'gap',
				"Playwright's offline emulation does not reach WebKit's service worker, so WebKit reloads without it and with every /api request aborted: the IndexedDB restore is proven, the precached offline shell only on Chromium"
			);
			await page.route('**/api/**', (route) => route.abort('internetdisconnected'));
		}
		await logSets(page, 1, 3);
		await expect.poll(async () => (await queuedSets(page)).length).toBe(1);

		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(heading(page)).toHaveText(exercise);
		await expectStates(page, 3);
		expect(await queuedSets(page)).toHaveLength(1);
		expect(await setsOf(workoutId), 'the offline set stayed on the device').toHaveLength(2);

		if (withWorker) {
			await context.setOffline(false);
		} else {
			await page.unroute('**/api/**');
			// The network is back: what 'online' does, at once.
			await page.evaluate(() => window.dispatchEvent(new Event('online')));
		}
		await synced(page);
		const sets = await setsOf(workoutId);
		expect(sets.map((s) => [s.set_index, s.deleted])).toEqual([1, 2, 3].map((i) => [i, false]));
		report(
			testInfo,
			'offline reload',
			`${withWorker ? 'context.setOffline, the precached /workout' : 'every /api request aborted, no service worker'}; 3 sets restored, ${sets.length} rows after reconnecting`
		);
	});
});
