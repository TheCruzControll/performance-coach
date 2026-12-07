/**
 * Starting a workout from /workout?start=<lineage> and ?new=run|other against the real server
 * (StartFlow.svelte, client/workout/start.ts): M3's 'workout-day' program, seeded this week, has
 * a strength session, an interval run and a Muay Thai class today. The strength session opens
 * Before you start (BeforeStart.svelte, v2/10h) and the run (v2/13g) open Before you start, which
 * starts nothing until its Start; the class starts by URL. Each shows its plan on its own route,
 * and Postgres gets the workout pinned to its planned session; the
 * loading, signed-out, conflict (A2), offline and missing (A3) states are designed, axe-clean and
 * captured, the last four one statement each (v2/11i); with no kit saved, a kit that never comes is given up on within 1.5 s; a kit saved
 * earlier starts at once, offline too, syncs later, and is replaced by the fresh kit in the
 * background; an ad-hoc run starts from the
 * empty workout screen. Serial: it stores a program, which empties the workouts. A spec that
 * holds or fails a request with page.route blocks the service worker (WebKit's page.route does
 * not see a controlled page's requests).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { KIT_REFRESH_KEY } from '../src/lib/client/workout/kit-mark';
import { DB_NAME, STORES } from '../src/lib/client/workout/names';
import type { StartKit } from '../src/lib/domain/workout';
import {
	BELOW_DESKTOP_WIDTH,
	boxOf,
	DESKTOP,
	DESKTOP_WIDTHS,
	expectNoShift,
	expectNoSideScroll,
	layoutShiftDuring,
	layoutWidth,
	tokenPx
} from './desktop';
import { PROGRAM_TZ, seedProgram, type SeededProgram, type SeededSession } from './program-support';
import { captureScreen, gotoHydrated, query, SAME_ORIGIN, signedOut } from './support';
import { beforeStart, readOutbox, startFromOverview } from './workout-support';

test.use({ timezoneId: PROGRAM_TZ });

let seeded: SeededProgram;
// The owner seeds the program, whichever test the worker runs first. The `request` fixture would
// take that test's describe's storage state, and a signed-out describe's gets a 401: the project's
// own state is the owner's session.
test.beforeAll(async ({ playwright, baseURL, extraHTTPHeaders, ignoreHTTPSErrors }, testInfo) => {
	const owner = await playwright.request.newContext({
		baseURL,
		extraHTTPHeaders,
		ignoreHTTPSErrors,
		storageState: testInfo.project.use.storageState
	});
	try {
		seeded = await seedProgram(owner, { fixture: 'workout-day', start: 'this_week' });
	} finally {
		await owner.dispose();
	}
});

/** Today's session titled `title`. */
const today = (title: string): SeededSession =>
	seeded.sessions.find((s) => s.title === title && s.date === seeded.today)!;
const strength = () => today('Lower body & pull');
const run = () => today('Intervals');
const startUrl = (session: SeededSession) => `/workout?start=${session.lineage}`;
const KIT_ROUTE = '**/api/workouts/kit**';

const loading = (page: Page) => page.getByTestId('workout-start-loading');
const conflict = (page: Page) => page.getByTestId('workout-start-conflict');

/** The workout in progress on this device, as IndexedDB holds it. */
const activeWorkout = (page: Page) =>
	page.evaluate(
		async ({ name, store }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const all = db.transaction(store, 'readonly').objectStore(store).getAll();
			const rows = await new Promise<
				{ id: string; status: string; kit: StartKit | null; startedAt: string }[]
			>((resolve) => (all.onsuccess = () => resolve(all.result)));
			db.close();
			const active = rows.find((w) => w.status === 'in_progress');
			return active ? { id: active.id, kit: active.kit, startedAt: active.startedAt } : null;
		},
		{ name: DB_NAME, store: STORES.workouts }
	);

/** How many workouts this device holds. */
async function countWorkouts({ name, store }: { name: string; store: string }) {
	const db = await new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(name);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
	const count = db.transaction(store, 'readonly').objectStore(store).count();
	const n = await new Promise<number>((resolve) => (count.onsuccess = () => resolve(count.result)));
	db.close();
	return n;
}

/** Saves a kit on this device, as Today does on idle (the store must have created the database). */
const saveKit = (page: Page, lineage: string, kit: StartKit) =>
	page.evaluate(
		async ({ name, store, lineage, kit }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const tx = db.transaction(store, 'readwrite');
			tx.objectStore(store).put({ lineage, kit, savedAt: Date.now() });
			await new Promise((resolve) => (tx.oncomplete = resolve));
			db.close();
		},
		{ name: DB_NAME, store: STORES.kits, lineage, kit }
	);

const workoutRows = (clientId: string) =>
	query<{
		status: string;
		lineage: string | null;
		session: string | null;
		session_lineage: string | null;
	}>(
		`select w.status, w.planned_lineage_id::text as lineage, w.planned_session_id::text as session,
		        p.lineage_id::text as session_lineage
		   from workouts w left join planned_sessions p on p.id = w.planned_session_id
		  where w.client_id = $1`,
		[clientId]
	);

/** Once the page's engine has flushed: the workout's row in Postgres. */
async function landed(page: Page, clientId: string, status = 'in_progress') {
	await expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);
	await expect.poll(async () => (await workoutRows(clientId))[0]?.status).toBe(status);
	return (await workoutRows(clientId))[0]!;
}

/** Starts today's strength session by URL: Before you start, its Start, then the workout's route. */
async function startStrength(page: Page) {
	await page.goto(startUrl(strength()));
	await startFromOverview(page);
	await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
	return (await activeWorkout(page))!;
}

/** The start state sits at the readable width, centred, and nothing scrolls sideways. */
async function expectReadableAndCentred(page: Page) {
	const column = await boxOf(page.getByTestId('workout-start'));
	const readable = await tokenPx(page, '--content-readable');
	expect(Math.abs(column.width - readable), `the column is ${column.width}px`).toBeLessThanOrEqual(
		1
	);
	const right = (await layoutWidth(page)) - (column.x + column.width);
	expect(Math.abs(column.x - right), `gaps ${column.x} and ${right}`).toBeLessThanOrEqual(1);
}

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

/** Holds every kit request until `release` is called; then it reaches the server. */
async function holdKits(page: Page) {
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	const requests: string[] = [];
	await page.route(KIT_ROUTE, async (route: Route) => {
		requests.push(route.request().url());
		await held;
		await route.continue();
	});
	return { release, requests };
}

const fontsLoaded = (page: Page) => page.waitForFunction(() => document.fonts.status === 'loaded');

test.describe('starting a planned session', () => {
	test('the strength session starts by URL, shows its plan, and Postgres has it in progress, pinned to its planned session', async ({
		page
	}) => {
		const { id, kit } = await startStrength(page);
		expect(kit).toMatchObject({ kind: 'strength', plannedLineage: strength().lineage });
		await expect(page.getByTestId('workout-header')).toContainText('Lower body & pull');
		// The query is gone: a reload restores the workout instead of starting another.
		expect(new URL(page.url()).search).toBe('');

		const row = await landed(page, id);
		expect(row).toEqual({
			status: 'in_progress',
			lineage: strength().lineage,
			session: kit!.plannedSessionId,
			session_lineage: strength().lineage
		});
	});

	test('a planned strength session opens Before you start: the whole session, and nothing started', async ({
		page
	}, testInfo) => {
		await page.goto(startUrl(strength()));
		const overview = beforeStart(page);
		await expect(overview).toBeVisible();
		// Read from the kit, with the workout not yet written: the query stays and nothing is stored.
		await expect(page).toHaveURL(startUrl(strength()));
		expect(await activeWorkout(page)).toBeNull();
		await expect(overview.getByRole('heading', { level: 1 })).toHaveText('Lower body & pull');
		await expect(overview).toContainText('Five exercises · about 60 min');
		// One row per exercise: its name, its sets and its load; a pair reads A1 and A2 (workout-day's
		// baseline week gives the squat's top set no weight yet).
		const rows = overview.getByRole('listitem');
		await expect(rows).toHaveCount(5);
		const row = (name: string) => rows.filter({ hasText: name });
		await expect(row('Back squat')).toContainText('1 × 5');
		await expect(row('Back squat')).toContainText('find it');
		await expect(row('Leg press')).toContainText('3 × 10');
		await expect(row('Romanian deadlift')).toContainText('3 × 8');
		await expect(row('A1 Pull-up')).toContainText('3 × 6–10');
		await expect(row('A2 Plank')).toContainText('3 × 0:45');
		// The Shell's top line gives way: this screen's own is Back and Change.
		await expect(page.getByTestId('workout-header')).toBeHidden();

		// One 44 px target each, and Start the 60 px button at the foot of the window.
		for (const id of ['before-start-back', 'change-session', 'start-workout']) {
			const box = await boxOf(overview.getByTestId(id));
			expect(box.width, `${id} wide`).toBeGreaterThanOrEqual(44);
			expect(box.height, `${id} tall`).toBeGreaterThanOrEqual(44);
		}
		const start = await boxOf(overview.getByTestId('start-workout'));
		expect(start.height).toBeGreaterThanOrEqual(59);
		await expectNoSideScroll(page);
		// Nothing moves once it shows (the swap from the skeleton is a new subtree, which scores
		// nothing): its text, its rows and its Start keep their boxes, with no layout shift.
		await expectNoShift(page, {
			action: async () => {
				await fontsLoaded(page);
				await page.waitForTimeout(500);
			},
			boxes: [
				overview.getByRole('heading', { level: 1 }),
				overview.getByRole('listitem').first(),
				overview.getByTestId('start-workout')
			]
		});
		await captureScreen(page, testInfo, 'workout-before-start');
		await audit(page, 'Before you start');

		// Start writes the one workout.start, and the workout opens at its first set.
		await overview.getByTestId('start-workout').click();
		await expect(page).toHaveURL(/\/workout$/);
		await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
		const { id } = (await activeWorkout(page))!;
		expect(await landed(page, id)).toMatchObject({ lineage: strength().lineage });
		// The one workout this device holds, written by the one Start.
		expect(await page.evaluate(countWorkouts, { name: DB_NAME, store: STORES.workouts })).toBe(1);
		expect(await workoutRows(id)).toHaveLength(1);
	});

	test('Back goes where the owner came from in the app, else to Today; Change opens the session', async ({
		page
	}) => {
		// Opened directly (a link, a reload): Back is Today.
		await page.goto(startUrl(strength()));
		const back = beforeStart(page).getByTestId('before-start-back');
		await expect(back).toHaveText(/^\s*Today\s*$/);
		await expect(back).toHaveAttribute('href', '/today');
		const change = beforeStart(page).getByTestId('change-session');
		await expect(change).toHaveText('Change');
		await expect(change).toHaveAttribute('href', `/train/session/${strength().lineage}`);
		await back.click();
		await expect(page).toHaveURL(/\/today$/);
		expect(await activeWorkout(page).catch(() => null)).toBeNull();

		// Arrived from the session's own page: Back returns to it, and Change is it again.
		const session = `/train/session/${strength().lineage}`;
		await gotoHydrated(page, session);
		await page.getByTestId('start-workout').click();
		await expect(beforeStart(page)).toBeVisible();
		await beforeStart(page).getByTestId('before-start-back').click();
		await expect(page).toHaveURL(session);
		// The overview is gone before the session's own Start is tapped, so the tap cannot land on it.
		await expect(beforeStart(page)).toHaveCount(0);
		await page.getByTestId('start-workout').click();
		await beforeStart(page).getByTestId('change-session').click();
		await expect(page).toHaveURL(session);
		await expect(page.getByTestId('session-detail')).toBeVisible();
		expect(await activeWorkout(page).catch(() => null)).toBeNull();
	});

	test('a workout in progress is answered before Before you start', async ({ page }) => {
		await page.goto(startUrl(run()));
		await startFromOverview(page, { path: /\/workout\/run$/ });
		await expect(page).toHaveURL(/\/workout\/run$/);
		await page.goto(startUrl(strength()));
		await expect(conflict(page)).toBeVisible();
		await expect(beforeStart(page)).toHaveCount(0);
		// Discard it and start this one starts what was asked for, at once: the owner has just said so.
		await page.getByTestId('start-discard').click();
		await expect(page).toHaveURL(/\/workout$/);
		await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
	});

	test('a planned run opens Before you start: three lines, and nothing started', async ({
		page
	}, testInfo) => {
		await page.goto(startUrl(run()));
		const overview = beforeStart(page);
		await expect(overview).toBeVisible();
		// Read from the kit, with the workout not yet written: the query stays and nothing is stored.
		await expect(page).toHaveURL(startUrl(run()));
		expect(await activeWorkout(page)).toBeNull();
		await expect(overview.getByRole('heading', { level: 1 })).toHaveText('Intervals');
		// The heading takes the focus as the overview replaces the skeleton, as a strength session's.
		await expect(overview.getByRole('heading', { level: 1 })).toBeFocused();
		await expect(overview).toContainText('About 38 min');
		// Fourteen segments are three lines: the warm-up, the repeat group, the cool-down.
		const lines = overview.getByRole('listitem');
		await expect(lines).toHaveCount(3);
		await expect(lines.nth(0)).toHaveText(/^\s*Warm-up\s*10 min, Zone 2\s*$/);
		await expect(lines.nth(1)).toHaveText(/^\s*6 × 400 m\s*3:45 to 4:00 per km, 1:30 recovery\s*$/);
		await expect(lines.nth(2)).toHaveText(/^\s*Cool-down\s*10 min, Zone 2\s*$/);
		// Back and Change as the strength session's: Change is the session's own page.
		await expect(overview.getByTestId('before-start-back')).toHaveAttribute('href', '/today');
		await expect(overview.getByTestId('change-session')).toHaveAttribute(
			'href',
			`/train/session/${run().lineage}`
		);
		await expect(page.getByTestId('workout-header')).toBeHidden();
		// Each line is 84 px tall.
		for (const [i, line] of (await lines.all()).entries()) {
			expect(Math.abs((await boxOf(line)).height - 84), `line ${i} is 84 px`).toBeLessThanOrEqual(
				1
			);
		}
		const start = await boxOf(overview.getByTestId('start-workout'));
		expect(start.height).toBeGreaterThanOrEqual(59);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-before-run');
		await audit(page, 'Before you start, a run');

		// Start writes the one workout.start, and the run opens at its warm-up.
		await overview.getByTestId('start-workout').click();
		await expect(page).toHaveURL(/\/workout\/run$/);
		await expect(page.getByTestId('run-xl')).toHaveText('10:00');
		const { id } = (await activeWorkout(page))!;
		expect(await landed(page, id)).toMatchObject({ lineage: run().lineage });
		expect(await page.evaluate(countWorkouts, { name: DB_NAME, store: STORES.workouts })).toBe(1);
	});

	test('the run starts on its own route with its planned segments', async ({ page }) => {
		await page.goto(startUrl(run()));
		await startFromOverview(page, { path: /\/workout\/run$/ });
		await expect(page).toHaveURL(/\/workout\/run$/);
		await expect(page.getByTestId('run-entry').getByRole('heading', { level: 2 })).toHaveText(
			'Warm-up'
		);
		// One segment is the screen (v2/13d): the warm-up's 10:00, not fourteen rows.
		await expect(page.getByTestId('run-xl')).toHaveText('10:00');
		await expect(page.getByTestId('run-segment')).toHaveCount(0);
		const { id } = (await activeWorkout(page))!;
		expect(await landed(page, id)).toMatchObject({ lineage: run().lineage });
	});

	test('the class starts on its own route with its plan', async ({ page }) => {
		const session = today('Muay Thai class');
		await page.goto(startUrl(session));
		await expect(page).toHaveURL(/\/workout\/session$/);
		// The class's live screen (v2/13f): its title and the plan's minutes and effort in one hint.
		await expect(page.getByTestId('session-label')).toHaveText(session.title);
		await expect(page.getByTestId('session-hint')).toHaveText(
			'90 min planned at effort 7. Finish when you’re out.'
		);
		const { id } = (await activeWorkout(page))!;
		expect(await landed(page, id)).toMatchObject({ lineage: session.lineage });
	});

	test('a second start while one is in progress offers Resume or Discard; Discard abandons the synced one', async ({
		page
	}, testInfo) => {
		const first = await startStrength(page);
		await landed(page, first.id);

		await page.goto(startUrl(run()));
		// One page, no sheet: the title, when it was started and what Discard does, Resume, and a link.
		await expect(conflict(page)).toBeVisible();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(conflict(page).getByRole('heading', { level: 1 })).toHaveText(
			'Lower body & pull is still going'
		);
		// The time as the page words it: the same call, made in the page.
		const time = await page.evaluate(
			(iso) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
			first.startedAt
		);
		await expect(page.getByTestId('start-conflict-sentence')).toHaveText(
			`You started it today at ${time}. Discarding keeps it in your history as abandoned, with what you logged.`
		);
		await expect(page.getByTestId('start-resume')).toHaveText('Resume lower body & pull');
		await expect(page.getByTestId('start-discard')).toHaveText('Discard it and start this one');
		await captureScreen(page, testInfo, 'workout-start-conflict');
		await audit(page, 'the conflict state');

		// While the discard is written, Resume is disabled: no second answer to the same question. It
		// is over in a moment, so a mutation observer notes it, in session storage, which survives the
		// page that replaces this one.
		await expect(page.getByTestId('start-resume')).toBeEnabled();
		await page.evaluate(() => {
			const resume = document.querySelector('[data-testid="start-resume"]')!;
			new MutationObserver(() => {
				if (resume.hasAttribute('disabled')) sessionStorage.setItem('pc:resume-disabled', '1');
			}).observe(resume, { attributes: true, attributeFilter: ['disabled'] });
		});
		await page.getByTestId('start-discard').click();
		await expect(page).toHaveURL(/\/workout\/run$/);
		expect(
			await page.evaluate(() => sessionStorage.getItem('pc:resume-disabled')),
			'Resume was disabled while the discard was written'
		).toBe('1');
		const second = (await activeWorkout(page))!;
		expect(second.id).not.toBe(first.id);
		expect(await landed(page, second.id)).toMatchObject({ lineage: run().lineage });
		expect((await workoutRows(first.id))[0]!.status).toBe('abandoned');
	});

	test('Resume goes back to the workout in progress and starts nothing', async ({ page }) => {
		const first = await startStrength(page);
		await page.goto(startUrl(run()));
		await page.getByTestId('start-resume').click();
		await expect(page).toHaveURL(/\/workout$/);
		await expect(page.getByTestId('workout-header')).toContainText('Lower body & pull');
		expect((await activeWorkout(page))!.id).toBe(first.id);
		await landed(page, first.id);
		expect(await page.evaluate(countWorkouts, { name: DB_NAME, store: STORES.workouts })).toBe(1);
	});

	test('a session no longer in the plan says so, with Today and a session of your own', async ({
		page
	}) => {
		await page.goto('/workout?start=00000000-0000-4000-8000-00000000dead');
		const missing = page.getByTestId('workout-start-missing');
		await expect(missing.getByRole('heading', { level: 1 })).toHaveText(
			'This session isn’t in your plan any more'
		);
		await expect(missing).toContainText(
			'It may have moved or changed since this link was made. Today shows what’s planned now, or log one of your own.'
		);
		await expect(missing.getByRole('link', { name: 'Go to Today' })).toHaveAttribute(
			'href',
			'/today'
		);
		await expect(missing.getByTestId('start-back')).toHaveAttribute('href', '/today');
		// One way to a session of your own: the empty page asks what kind.
		await expect(missing.getByRole('link', { name: 'Log one of your own' })).toHaveAttribute(
			'href',
			'/workout'
		);
		expect(await activeWorkout(page)).toBeNull();
		await audit(page, 'a missing session');
	});
});

test.describe('the kit held or unreachable', () => {
	test.use({ serviceWorkers: 'block' });

	test('while the kit is on its way: Getting your session ready, aria-busy, then the workout', async ({
		page
	}) => {
		// Quick: with no kit saved, the request is given up on after 1.5 s (start.ts), so the kit
		// is released as soon as it is asked for; the next test holds the state for its checks.
		const { release, requests } = await holdKits(page);
		await page.goto(startUrl(strength()));
		await expect.poll(() => requests.length).toBe(1);
		release();
		await startFromOverview(page);
		await expect(page.getByTestId('set-logger')).toBeVisible();
	});

	test('while a start is on its way, nothing moves, and the state is axe-clean and captured', async ({
		page
	}, testInfo) => {
		// The same state, held as long as the checks take: an ad-hoc start waits on the owner's
		// units (GET /api/exercises) for up to 4 s, where a planned one with no kit saved gives up
		// after 1.5 s.
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		const requests: string[] = [];
		await page.route('**/api/exercises', async (route: Route) => {
			requests.push(route.request().url());
			await held;
			await route.continue();
		});
		await page.goto('/workout?new=strength');
		await expect(loading(page)).toBeVisible();
		await expect(loading(page)).toHaveAttribute('aria-busy', 'true');
		await expect(loading(page)).toHaveAttribute('role', 'status');
		await expect(loading(page)).toContainText('Getting your session ready');
		await expect.poll(() => requests.length).toBe(1);

		await fontsLoaded(page);
		const watched = [loading(page), page.getByTestId('workout-header')];
		const before = [];
		for (const box of watched) before.push(await boxOf(box));
		// An observer installed now sees the shifts of the next 500 ms: Chromium does not put
		// layout-shift entries on the performance timeline (getEntriesByType reads 0), and WebKit
		// reports none, so there only the boxes are checked.
		const reportsShift = await page.evaluate(() =>
			PerformanceObserver.supportedEntryTypes.includes('layout-shift')
		);
		const settle = () => page.waitForTimeout(500);
		const shift = reportsShift
			? await layoutShiftDuring(page, settle)
			: await settle().then(() => 0);
		await fontsLoaded(page);
		for (const [i, box] of watched.entries()) {
			const after = await boxOf(box);
			for (const key of ['x', 'y', 'width', 'height'] as const) {
				expect(Math.abs(after[key] - before[i]![key]), `${key} of ${box}`).toBeLessThanOrEqual(1);
			}
		}
		expect(shift, 'layout shift while starting').toBeLessThanOrEqual(0.01);

		await page.waitForLoadState('load');
		await captureScreen(page, testInfo, 'workout-start-loading');
		await audit(page, 'the loading state');

		release();
		await expect(page).toHaveURL(/\/workout$/);
		// An ad-hoc strength workout starts with no exercises (adhoc.ts).
		const empty = page.getByTestId('workout-no-exercises');
		await expect(empty).toBeVisible();
		await expect(empty.getByRole('heading', { name: 'No exercises yet' })).toBeVisible();
		await expect(empty).toContainText('Add one from your list. It saves on this device as you go.');
		await expect(empty.getByTestId('add-first-exercise')).toHaveText('Add an exercise');
	});

	test('with no kit saved, a kit that never comes is given up on within 1.5 s: the offline state', async ({
		page
	}) => {
		const { requests } = await holdKits(page);
		await page.goto(startUrl(strength()));
		await expect.poll(() => requests.length).toBe(1);
		// A 4 s timeout would still show the skeleton here.
		await expect(page.getByTestId('workout-start-offline')).toBeVisible({ timeout: 3_000 });
		expect(await activeWorkout(page)).toBeNull();
	});

	test('a kit saved earlier is read at once, and the fresh kit replaces it in the background once started', async ({
		page
	}) => {
		await page.goto('/workout');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		const answer = await page.request.get(`/api/workouts/kit?lineage=${strength().lineage}`);
		const fresh = (await answer.json()) as Extract<StartKit, { kind: 'strength' }>;
		// The copy saved here is older: the squat had another name when Today saved it, wherever the
		// kit names it (its slot, and another slot's alternatives: the view's names are the kit's).
		const squat = fresh.exercises[0]!.exercise.id;
		const stale = JSON.parse(JSON.stringify(fresh), (_key, value: unknown) =>
			value &&
			typeof value === 'object' &&
			'name' in value &&
			(value as { id?: unknown }).id === squat
				? { ...value, name: 'Stale squat' }
				: value
		) as typeof fresh;
		await saveKit(page, strength().lineage, stale);

		const { release, requests } = await holdKits(page);
		await page.goto(startUrl(strength()));
		// No wait on the server: Before you start reads the saved kit, and asks the server nothing.
		await expect(beforeStart(page).getByRole('listitem').first()).toContainText('Stale squat');
		expect(requests).toHaveLength(0);
		// Start writes the workout from it, and the workout page asks for the fresh kit, which is held.
		await startFromOverview(page);
		const heading = page.getByTestId('set-logger').getByTestId('set-name');
		await expect(heading).toHaveText('Stale squat');
		await expect.poll(() => requests.length).toBe(1);

		release();
		await expect(heading).toHaveText('Back squat');
		await expect
			.poll(async () => {
				const kit = (await activeWorkout(page))?.kit;
				return kit?.kind === 'strength' ? kit.exercises[0]!.exercise.name : null;
			})
			.toBe('Back squat');
		// Once: a reload asks the server no more.
		await page.reload();
		await expect(heading).toHaveText('Back squat');
		expect(requests).toHaveLength(1);
	});

	/**
	 * A workout begun from a kit saved here under another planned session's id: the plan was edited
	 * since, which the fresh kit (asked for once the workout page is up) says (kit-refresh.ts,
	 * 'replanned'). Returns the fresh kit and the workout this device holds.
	 */
	async function startFromOldPlan(page: Page) {
		await page.goto('/workout');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		const answer = await page.request.get(`/api/workouts/kit?lineage=${strength().lineage}`);
		const fresh = (await answer.json()) as Extract<StartKit, { kind: 'strength' }>;
		await saveKit(page, strength().lineage, {
			...fresh,
			plannedSessionId: '00000000-0000-4000-8000-0000000000e1'
		});
		await page.goto(startUrl(strength()));
		await startFromOverview(page);
		return { fresh, first: (await activeWorkout(page))! };
	}

	const replanned = (page: Page) => page.getByRole('dialog', { name: 'The plan changed' });

	test('the plan changed is a sheet asked once: Keep this one keeps the workout, and a reload does not ask again', async ({
		page
	}, testInfo) => {
		const { first } = await startFromOldPlan(page);
		const dialog = replanned(page);
		await expect(dialog).toBeVisible({ timeout: 15_000 });
		await expect(dialog).toContainText(
			'This session changed after this device saved it. Nothing is logged yet, so nothing is lost.'
		);
		await expect(dialog.getByTestId('replanned-use')).toHaveText(/^\s*Use the new plan\s*$/);
		await captureScreen(page, testInfo, 'workout-replanned');
		await audit(page, 'the plan changed');

		await dialog.getByTestId('replanned-keep').click();
		await expect(dialog).toBeHidden();
		// It opened by itself, so no control gets the focus back: the page's h1 does, not the body.
		await expect(page.locator('main#main h1')).toBeFocused();
		await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
		expect((await activeWorkout(page))!.id).toBe(first.id);

		// Asked once: the answer has cleared the mark, which is all the page reads before it asks the
		// server for a kit. With the mark gone, and the page past the point where it reads the mark
		// (the store is open), a reload has asked for none.
		expect(await page.evaluate((key) => sessionStorage.getItem(key), KIT_REFRESH_KEY)).toBeNull();
		const kits: string[] = [];
		await page.route(KIT_ROUTE, (route) => {
			kits.push(route.request().url());
			return route.continue();
		});
		await page.reload();
		await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(page.getByTestId('sync-status')).toBeAttached();
		await page.waitForFunction(
			() => performance.getEntriesByName('pc:store-open', 'mark').length > 0
		);
		expect(kits).toHaveLength(0);
		await expect(page.getByTestId('workout-replanned')).toHaveCount(0);
		expect((await activeWorkout(page))!.id).toBe(first.id);
	});

	test('the plan changed: Escape keeps the workout too, and the focus goes to the page’s h1', async ({
		page
	}) => {
		const { first } = await startFromOldPlan(page);
		const dialog = replanned(page);
		await expect(dialog).toBeVisible({ timeout: 15_000 });
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(page.locator('main#main h1')).toBeFocused();
		expect((await activeWorkout(page))!.id).toBe(first.id);
	});

	test('the plan changed: when the new plan could not be started, the sheet says so and the workout stays', async ({
		page
	}) => {
		const { first } = await startFromOldPlan(page);
		const dialog = replanned(page);
		await expect(dialog).toBeVisible({ timeout: 15_000 });
		// This device can no longer write: the discard is not saved, so the workout cannot be replaced.
		await page.evaluate(() => {
			IDBObjectStore.prototype.put = function () {
				throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
			};
		});
		await dialog.getByTestId('replanned-use').click();
		await expect(dialog.getByTestId('replanned-stayed')).toHaveText(
			'Couldn’t start the new plan. This workout is as you left it.'
		);
		await expect(dialog.getByRole('alert')).toHaveCount(1);
		await expect(dialog).toBeVisible();
		await expect(dialog.getByTestId('replanned-use')).toBeEnabled();
		await expect(page).not.toHaveURL(/start=/);
		expect((await activeWorkout(page))!.id).toBe(first.id);

		await dialog.getByTestId('replanned-keep').click();
		await expect(dialog).toBeHidden();
		await expect(page.locator('main#main h1')).toBeFocused();
		expect((await activeWorkout(page))!.id).toBe(first.id);
	});

	test('the plan changed: Use the new plan starts the session again from the fresh kit', async ({
		page
	}) => {
		const { fresh, first } = await startFromOldPlan(page);
		const dialog = replanned(page);
		await expect(dialog).toBeVisible({ timeout: 15_000 });
		await dialog.getByTestId('replanned-use').click();
		// The untouched workout leaves this device, and its session opens Before you start again.
		await expect(page).toHaveURL(`/workout?start=${strength().lineage}`);
		await expect(beforeStart(page)).toBeVisible();
		await startFromOverview(page);
		await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
		const second = (await activeWorkout(page))!;
		expect(second.id).not.toBe(first.id);
		expect(second.kit).toMatchObject({ plannedSessionId: fresh.plannedSessionId });
		await expect(page.getByTestId('workout-replanned')).toHaveCount(0);
	});

	test('offline with no saved kit: the designed message, with a session of your own instead', async ({
		page
	}, testInfo) => {
		await page.route(KIT_ROUTE, (route) => route.abort('internetdisconnected'));
		await page.goto(startUrl(strength()));
		const offline = page.getByTestId('workout-start-offline');
		await expect(offline.getByRole('heading', { level: 1 })).toHaveText(
			'This session isn’t on this device'
		);
		await expect(offline).toContainText(
			'There’s no signal, and it wasn’t saved here before the signal went. Log one of your own now and it syncs later.'
		);
		await expect(offline.getByRole('button', { name: 'Try again' })).toBeVisible();
		await expect(offline.getByRole('link', { name: 'Log one of your own' })).toHaveAttribute(
			'href',
			'/workout'
		);
		await expect(offline.getByTestId('start-log-own')).toBeVisible();
		expect(await activeWorkout(page)).toBeNull();
		await captureScreen(page, testInfo, 'workout-start-offline');
		await audit(page, 'offline with no kit');
	});

	test('a kit saved earlier is read and started offline, and it syncs later', async ({ page }) => {
		// The empty screen's store creates the database; the kit is saved as Today saves it.
		await page.goto('/workout');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		const answer = await page.request.get(`/api/workouts/kit?lineage=${strength().lineage}`);
		expect(answer.status()).toBe(200);
		await saveKit(page, strength().lineage, (await answer.json()) as StartKit);

		await page.route('**/api/workouts/**', (route) => route.abort('internetdisconnected'));
		await page.goto(startUrl(strength()));
		// Before you start opens from the saved kit with the network gone, and Start writes the
		// workout all the same.
		await expect(beforeStart(page).getByRole('listitem')).toHaveCount(5);
		await startFromOverview(page);
		await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
		const { id } = (await activeWorkout(page))!;
		await expect
			.poll(async () => (await readOutbox(page)).map((e) => e.envelope.type))
			.toEqual(['workout.start']);
		expect(await workoutRows(id)).toEqual([]);

		// Back online: the page's engine sends it.
		await page.unroute('**/api/workouts/**');
		await page.evaluate(() => window.dispatchEvent(new Event('online')));
		expect(await landed(page, id)).toMatchObject({ lineage: strength().lineage });
	});
});

test.describe('signed out', () => {
	test.use({ storageState: signedOut });

	test('Sign in to start this workout; after signing in, the URL returns and the session starts', async ({
		page
	}, testInfo) => {
		const url = startUrl(strength());
		await page.goto(url);
		const state = page.getByTestId('workout-start-signed-out');
		await expect(state.getByRole('heading', { level: 1 })).toHaveText('Signed out on this device');
		// The statement's is the page's one h1: the top line draws none beside it.
		await expect(page.locator('main#main h1')).toHaveCount(1);
		await expect(state).toContainText('Sign in and this workout starts straight away.');
		const signIn = state.getByRole('link', { name: 'Sign in' });
		await expect(signIn).toHaveAttribute('href', `/?next=${encodeURIComponent(url)}`);
		expect(await activeWorkout(page).catch(() => null)).toBeNull();
		await captureScreen(page, testInfo, 'workout-start-signed-out');
		await audit(page, 'signed out');

		await signIn.click();
		await expect(page).toHaveURL(`/?next=${encodeURIComponent(url)}`);
		// Signed in (the passkey ceremony is auth.e2e's): the sign-in page returns to the start URL.
		const minted = await page.request.post('/api/test-support/session', { headers: SAME_ORIGIN });
		expect(minted.status()).toBe(200);
		await page.reload();
		// Before you start, then Start.
		await startFromOverview(page);
		await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText('Back squat');
		const { id } = (await activeWorkout(page))!;
		expect(await landed(page, id)).toMatchObject({ lineage: strength().lineage });
	});
});

test.describe('ad hoc', () => {
	test('a run of your own starts from the empty workout screen, linked to no plan, in the profile’s units', async ({
		page
	}) => {
		// This device's display units differ from the training profile's: the profile's win.
		const { units } = (await (await page.request.get('/api/exercises')).json()) as {
			units: { weight: 'kg' | 'lb'; distance: 'km' | 'mi' };
		};
		const device = {
			units: units.weight === 'kg' ? 'lb' : 'kg',
			distance: units.distance === 'km' ? 'mi' : 'km'
		};
		await page.addInitScript((prefs) => {
			localStorage.setItem('pc:prefs:v1', JSON.stringify(prefs));
		}, device);
		await page.goto('/workout');
		const empty = page.getByTestId('workout-empty');
		await empty.getByTestId('adhoc-other').click();
		await expect(empty.getByTestId('adhoc-kind-class')).toHaveAttribute(
			'href',
			'/workout?new=other&kind=class'
		);
		await page.goBack();
		await empty.getByTestId('adhoc-run').click();
		await expect(page).toHaveURL(/\/workout\/run$/);
		await expect(page.getByTestId('workout-header')).toContainText('Run');
		await expect(page.getByTestId('run-entry')).toBeVisible();
		// No plan: one segment of your own, which asks for its distance.
		await expect(page.getByTestId('run-entry').getByRole('heading', { level: 2 })).toHaveText(
			'Easy'
		);
		await expect(page.getByTestId('run-hint')).toHaveText('Done asks for the distance.');
		const { id, kit } = (await activeWorkout(page))!;
		expect(kit).toMatchObject({
			kind: 'run',
			plannedSessionId: null,
			run: { segments: [] },
			units
		});
		expect(await landed(page, id)).toEqual({
			status: 'in_progress',
			lineage: null,
			session: null,
			session_lineage: null
		});
	});

	test('a session of your own started as its kind is titled by it and starts as that type', async ({
		page
	}) => {
		await page.goto('/workout?new=other&kind=pad_work');
		await expect(page).toHaveURL(/\/workout\/session$/);
		await expect(page.getByTestId('workout-header').getByRole('heading', { level: 1 })).toHaveText(
			'Pad work'
		);
		await expect(page.getByTestId('session-hint')).toHaveText(
			'The clock is all there is to do. Finish when you’re out.'
		);
		// Finish is How was it?, whose What kind is the kind it started as.
		await page.getByTestId('class-finish').click();
		await expect(page.getByTestId('session-kind')).toContainText('Pad work');
		const { id, kit } = (await activeWorkout(page))!;
		expect(kit).toMatchObject({
			kind: 'other',
			title: 'Pad work',
			plannedSessionId: null,
			other: { kind: 'pad_work', durationMinutes: 60 }
		});
		expect(await landed(page, id)).toMatchObject({ status: 'in_progress', lineage: null });
	});
});

test.describe('on a desktop window', () => {
	test.use({ ...DESKTOP, serviceWorkers: 'block' });

	test('every state centred at the readable width; the conflict page’s Resume and Discard have hover and focus states', async ({
		page
	}, testInfo) => {
		const { release } = await holdKits(page);
		await page.goto(startUrl(strength()));
		await expect(loading(page)).toBeVisible();
		await expectReadableAndCentred(page);
		release();
		// Before you start: the readable column, centred, with no rail; its Start is 260 px wide, at
		// the start of the column, with hover and focus states.
		await expect(beforeStart(page)).toBeVisible();
		await expectReadableAndCentred(page);
		await expectNoSideScroll(page);
		const overviewStart = beforeStart(page).getByTestId('start-workout');
		const startBox = await boxOf(overviewStart);
		expect(Math.abs(startBox.width - 260)).toBeLessThanOrEqual(1);
		expect(startBox.height).toBeGreaterThanOrEqual(59);
		const column = await boxOf(beforeStart(page));
		expect(startBox.x - column.x).toBeLessThanOrEqual(40);
		const paint = () => overviewStart.evaluate((el) => getComputedStyle(el).backgroundColor);
		const resting = await paint();
		await overviewStart.hover();
		await expect.poll(paint).not.toBe(resting);
		await page.mouse.move(0, 0);
		await overviewStart.focus();
		await expect(overviewStart).toHaveCSS('outline-style', 'solid');
		await startFromOverview(page);
		await expect(page.getByTestId('set-logger')).toBeVisible();

		await page.goto(startUrl(run()));
		// A page, not a dialog: at the readable width, centred, read from the top.
		await expect(conflict(page)).toBeVisible();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expectReadableAndCentred(page);

		const resume = page.getByTestId('start-resume');
		const discard = page.getByTestId('start-discard');
		expect((await boxOf(resume)).height).toBeGreaterThanOrEqual(44);
		// Resume is a filled button, the link changes its colour.
		const paintOf = (button: Locator, property: 'backgroundColor' | 'color') => () =>
			button.evaluate((el, key) => getComputedStyle(el)[key], property);
		for (const [button, property] of [
			[resume, 'backgroundColor'],
			[discard, 'color']
		] as const) {
			const before = await paintOf(button, property)();
			await button.hover();
			await expect.poll(paintOf(button, property)).not.toBe(before);
		}
		await page.mouse.move(0, 0);
		// By keyboard: the heading has the focus, Tab reaches Resume and the link, each with a ring.
		const reached = new Set<string>();
		for (let i = 0; i < 6 && reached.size < 2; i++) {
			await page.keyboard.press('Tab');
			const focused = await page.evaluate(() => {
				const el = document.activeElement as HTMLElement | null;
				const ring =
					!!el && el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none';
				return { id: el?.getAttribute('data-testid') ?? '', ring };
			});
			if (['start-resume', 'start-discard'].includes(focused.id)) {
				reached.add(focused.id);
				expect(focused.ring, `${focused.id} shows its focus ring`).toBe(true);
			}
		}
		expect([...reached].sort()).toEqual(['start-discard', 'start-resume']);
		await captureScreen(page, testInfo, 'desktop-workout-start-conflict');
		await audit(page, 'the conflict state on a desktop');
		await expectNoSideScroll(page);
		for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
		}
	});

	test('the offline state sits at the readable width too, its actions with focus rings', async ({
		page
	}) => {
		await page.route(KIT_ROUTE, (route) => route.abort('internetdisconnected'));
		await page.goto(startUrl(strength()));
		const offline = page.getByTestId('workout-start-offline');
		await expect(offline).toBeVisible();
		await expectReadableAndCentred(page);
		await expectNoSideScroll(page);
		const logOwn = offline.getByTestId('start-log-own');
		await logOwn.focus();
		expect(await logOwn.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
	});
});

test.describe('signed out, on a desktop window', () => {
	test.use({ ...DESKTOP, storageState: signedOut });

	test('Sign in to start this workout sits at the readable width', async ({ page }) => {
		await page.goto(startUrl(strength()));
		await expect(page.getByTestId('workout-start-signed-out')).toBeVisible();
		await expectReadableAndCentred(page);
		await expectNoSideScroll(page);
		const signIn = page.getByTestId('start-sign-in');
		await signIn.focus();
		expect(await signIn.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
	});
});
