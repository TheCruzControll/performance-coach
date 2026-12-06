/**
 * The resume line ((app)/ResumeBar.svelte, resume.ts), one plain row on the tab bar's hairline: a
 * workout in progress on this device is one tap away from Today and every tab, after a reload and
 * in a new page too, and never shows on the workout pages; it returns to the same exercise, and a
 * run to /workout/run. Today offers 'Continue here' for a workout started on another device, and
 * the two devices then share their sets. A workout finished offline reads 'N changes waiting to
 * sync' until the bar's own engine has synced it. A fresh device creates no 'pc-offline' on any
 * tab, except Today and Train with sessions planned today or in the next two days (they save their
 * kits, coming-kits.ts), so a session looked at the night before starts offline. The app started
 * offline (the service worker's offline screen for /today) shows the bar, and it restores the
 * workout exactly. The bar never shifts the layout, is axe-clean in both themes, and in a desktop
 * window sits in the content column beside the rail, above the last element of every tab.
 * Onboarding is left incomplete here, so Today shows setup, which keeps the line's Resume and
 * Continue here (D13); once a plan shows, Today draws the workout in progress as its own day
 * instead (journey-strength.serial.e2e.ts).
 *
 * Serial: the tests start workouts of the one owner and store a program (resetTrainingProfile
 * empties the workouts first). A test that holds or fails a request with page.route blocks the
 * service worker (WebKit's page.route does not see a controlled page's requests).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { WORKOUT_PATHS } from '../src/lib/client/workout/kinds';
import { DB_NAME, STORES } from '../src/lib/client/workout/names';
import type { RunKit, StartKit, StrengthKit } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { boxOf, DESKTOP, expectCentredOver, expectNoShift, expectNoSideScroll } from './desktop';
import { PROGRAM_TZ, seedProgram } from './program-support';
import {
	captureScreen,
	openProfile,
	query,
	resetTrainingProfile,
	SCREENS,
	TABS,
	trackConsoleErrors
} from './support';
import { startFromKit } from './workout-start-support';
import {
	afterDone,
	enterNumbers,
	exerciseName,
	goToExercise,
	injectMutation,
	openMenu,
	openSets,
	readOutbox,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

test.use({ timezoneId: PROGRAM_TZ });

let strength: StrengthKit;
let run: RunKit;
test.beforeAll(async () => {
	const kits = await workoutDay();
	strength = adHoc(kits.strength);
	run = adHoc(kits.run);
});
test.beforeEach(async () => {
	await resetTrainingProfile();
});
test.afterAll(async () => {
	await resetTrainingProfile();
});

/** Ad hoc: the fixture's planned sessions are not in this database. */
function adHoc<K extends StartKit>(kit: K): K {
	const bare = { ...kit, plannedSessionId: null, plannedLineage: null, programId: null };
	if (bare.kind !== 'strength') return bare;
	return { ...bare, exercises: bare.exercises.map((e) => ({ ...e, plannedLineage: null })) };
}

const bar = (page: Page) => page.getByTestId('resume-bar');
const resumeLink = (page: Page) => page.getByTestId('resume-link');
const continueHere = (page: Page) => page.getByTestId('continue-here');
/** The set screen's exercise (v2/10d), and its first row in Sets so far. */
const heading = exerciseName;
const logger = (page: Page) => page.getByTestId('set-logger');
async function firstRow(page: Page) {
	await openSets(page);
	return setRows(page).first();
}
/** Minimise: the × menu's Come back to it later (v2/10d). */
async function minimise(page: Page) {
	await (await openMenu(page)).getByTestId('menu-minimise').click();
}

/** The bar has looked on `path` (it loads on idle after hydration): what it shows is settled. */
const looked = (page: Page, path: string) =>
	expect(page.locator(`[data-testid="resume-slot"][data-looked="${path}"]`)).toBeAttached({
		timeout: 10_000
	});

/**
 * Opens a screen and waits for the bar to have looked (so hydrated too); never for the network to
 * idle, which a held request or the bar's engine retrying a refused sync keeps from happening.
 */
async function openTab(page: Page, path: string) {
	await page.goto(path);
	await looked(page, path);
}

/** Every 'pc-offline' this origin has. */
const offlineDatabases = (page: Page) =>
	page.evaluate(
		async (name) => (await indexedDB.databases()).filter((db) => db.name === name).length,
		DB_NAME
	);

/** Moves the device to exercise `position`, as Next does. */
async function setPosition(page: Page, workoutId: string, position: number) {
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

/** A workout finished on this device: its workout.finish queued and its record completed. */
async function finishHere(page: Page, workoutId: string) {
	await injectMutation(
		page,
		createMutation('workout.finish', { workoutId, at: new Date().toISOString(), payload: {} })
	);
	await page.evaluate(
		async ({ name, store, workoutId }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const objects = db.transaction(store, 'readwrite').objectStore(store);
			const read = objects.get(workoutId);
			await new Promise((resolve) => (read.onsuccess = resolve));
			objects.put({ ...read.result, status: 'completed', finishedAt: new Date().toISOString() });
			await new Promise((resolve) => (objects.transaction.oncomplete = resolve));
			db.close();
		},
		{ name: DB_NAME, store: STORES.workouts, workoutId }
	);
}

/** A set.log of the strength kit's exercise at `position`, as this device's logger queues it. */
const firstSetOf = (workoutId: string, position: number) => {
	const slot = strength.exercises[position - 1]!;
	return createMutation('set.log', {
		workoutId,
		at: new Date().toISOString(),
		payload: {
			position,
			exerciseId: slot.exercise.id,
			plannedLineage: null,
			setIndex: 1,
			reps: 5,
			seconds: null,
			metres: null,
			weight: 100,
			assistance: null,
			unit: 'kg',
			rpe: 8,
			missedReps: 0,
			isWarmup: false,
			isExtra: false
		}
	});
};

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

/**
 * Scrolled to the bottom, the screen's content (everything in flow in <main>, so its last element
 * too) ends above the bar.
 */
async function expectClearOfBar(page: Page, what: string) {
	await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
	const [content, chrome] = [await boxOf(page.locator('main#main')), await boxOf(bar(page))];
	expect(content.y + content.height, `${what}: the content ends above the bar`).toBeLessThanOrEqual(
		chrome.y + 1
	);
}

/** A second device: a new browser context with the same sign-in and window. */
async function otherDevice(browser: Browser, page: Page) {
	const context = await browser.newContext({
		storageState: await page.context().storageState(),
		viewport: page.viewportSize(),
		timezoneId: PROGRAM_TZ,
		serviceWorkers: 'block'
	});
	return { context, page: await context.newPage() };
}

test.describe('a workout in progress on this device', () => {
	test('Minimise: Today shows the resume line, and so do Train, Progress, Coach and Profile, never the workout pages', async ({
		page,
		request
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		const { kit } = await startFromKit(page, request);
		const second = (kit as StrengthKit).exercises[1]!.exercise.name;
		await goToExercise(page, second);
		await expect(bar(page)).toHaveCount(0); // never on the workout pages

		await minimise(page);
		await expect(page).toHaveURL(/\/today$/);
		await expect(bar(page)).toBeVisible({ timeout: 10_000 });
		await expect(bar(page)).toContainText(`Resume ${kit.title}`);
		await expect(page.getByTestId('resume-title')).toHaveText(kit.title);
		// The words come first: the time, the pill and the chevron never squeeze them out.
		await expect(resumeLink(page)).toBeVisible();
		await expect(page.getByTestId('resume-title')).toBeVisible();
		expect(
			(await boxOf(resumeLink(page))).width,
			'the words keep their room'
		).toBeGreaterThanOrEqual(120);
		// One plain line on the canvas, no card, sitting on the tab bar's hairline.
		await expect(bar(page)).toHaveCSS('border-top-width', '0px');
		await expect(bar(page)).toHaveCSS('border-radius', '0px');
		const canvas = await page.evaluate(
			() => getComputedStyle(document.documentElement).backgroundColor
		);
		await expect(bar(page)).toHaveCSS('background-color', canvas);
		const nav = page.getByRole('navigation', { name: 'Primary' });
		await expect
			.poll(async () => {
				const [line, tabs] = [await boxOf(bar(page)), await boxOf(nav)];
				return Math.abs(line.y + line.height - tabs.y);
			}, 'the line’s bottom on the tab bar’s top')
			.toBeLessThanOrEqual(1);
		await expect(bar(page).getByTestId('stopwatch')).toHaveText(/\d+:\d\d/);
		await expect(bar(page).getByTestId('sync-pill')).toHaveText('Saved');
		await captureScreen(page, testInfo, 'today-resume');
		await audit(page, 'Today with the resume bar');

		for (const tab of TABS.slice(1)) {
			await page
				.getByRole('navigation', { name: 'Primary' })
				.getByRole('link', { name: tab.label })
				.click();
			await expect(page).toHaveURL(new RegExp(`${tab.path}$`));
			await looked(page, tab.path);
			await expect(bar(page), tab.label).toBeVisible();
			await expectClearOfBar(page, tab.label);
		}
		// Profile is the last screen of the walk: opened from Today's avatar, as the owner does.
		await openProfile(page);
		await expect(bar(page)).toBeVisible();
		await expectClearOfBar(page, 'Profile');

		// A reload, and a new page in the same context, still show it.
		await page.reload();
		await looked(page, '/profile');
		await expect(bar(page)).toBeVisible();
		const another = await page.context().newPage();
		await openTab(another, '/train');
		await expect(bar(another)).toBeVisible();
		await another.close();

		// Back to the same exercise.
		await resumeLink(page).click();
		await expect(page).toHaveURL(/\/workout$/);
		await expect(heading(page)).toHaveText(second);
		await expect(bar(page)).toHaveCount(0);
		expect(errors).toEqual([]);
	});

	test('the bar appears without moving anything on the screen', async ({ page }) => {
		await openTab(page, '/today');
		await expect(bar(page)).toHaveCount(0);
		await seedWorkout(page, strength);
		const title = page.getByRole('heading', { level: 1 });
		const nav = page.getByRole('navigation', { name: 'Primary' });
		await expectNoShift(page, {
			boxes: [title, nav],
			action: async () => {
				// Back to the app: the bar looks again and finds the workout.
				await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
				await expect(bar(page)).toBeVisible();
			}
		});
	});

	test.describe('with the server held', () => {
		test.use({ serviceWorkers: 'block' });

		test('a run returns to /workout/run', async ({ page }) => {
			await page.route('**/api/workouts/**', () => {});
			await seedWorkout(page, run);
			await openTab(page, '/today');
			await expect(resumeLink(page)).toHaveAttribute('href', WORKOUT_PATHS.run);
			await expect(page.getByTestId('resume-title')).toHaveText(run.title);
			await resumeLink(page).click();
			await expect(page).toHaveURL(/\/workout\/run$/);
			await expect(page.locator('main#main[data-ready]')).toBeAttached();
		});

		test("a workout finished offline is 'waiting to sync' until the bar's engine syncs it", async ({
			page
		}) => {
			await page.route('**/api/workouts/sync', (route) => route.abort('internetdisconnected'));
			const workoutId = await seedWorkout(page, strength);
			await finishHere(page, workoutId);

			await openTab(page, '/train');
			await expect(resumeLink(page)).toContainText('2 changes waiting to sync');
			await resumeLink(page).click();
			await expect(page).toHaveURL(/\/progress\/workouts$/);
			// History's own badge, not the bar's 'N changes waiting to sync' below <main>.
			await expect(page.locator('main#main').getByText('Waiting to sync')).toBeVisible();
			await expect(bar(page)).toBeVisible();

			// The network is back: the bar's engine sends both changes from History.
			await page.unroute('**/api/workouts/sync');
			await page.evaluate(() => window.dispatchEvent(new Event('online')));
			await expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);
			await expect(bar(page)).toHaveCount(0);
			const rows = await query<{ status: string }>(
				'select status from workouts where client_id = $1',
				[workoutId]
			);
			expect(rows).toEqual([{ status: 'completed' }]);
			await page.reload();
			await expect(page.getByText('Waiting to sync')).toHaveCount(0);
			await expect(page.getByTestId('workout-row')).toContainText(strength.title);
		});
	});
});

test.describe('another device', () => {
	test('Today offers Continue here; this device shows its sets and logs one, which the first then shows', async ({
		page,
		request,
		browser
	}, testInfo) => {
		const { kit, workoutId } = await startFromKit(page, request);
		const first = kit.kind === 'strength' ? kit.exercises[0]!.exercise.name : '';

		const other = await otherDevice(browser, page);
		try {
			await openTab(other.page, '/today');
			await expect(bar(other.page)).toContainText(/in progress on another device/i);
			await expect(other.page.getByTestId('resume-title')).toHaveText(kit.title);
			await captureScreen(other.page, testInfo, 'today-continue-here');
			await audit(other.page, 'Today offering Continue here');
			// Only Today asks.
			await other.page
				.getByRole('navigation', { name: 'Primary' })
				.getByRole('link', { name: 'Train' })
				.click();
			await looked(other.page, '/train');
			await expect(bar(other.page)).toHaveCount(0);
			await other.page.goBack();
			await looked(other.page, '/today');

			await continueHere(other.page).click();
			await expect(other.page).toHaveURL(/\/workout$/);
			await expect(heading(other.page)).toHaveText(first);
			await expect(other.page.locator('main#main[data-store]')).toBeAttached();

			// This device logs the first set, and it lands.
			await enterNumbers(other.page, { load: '100' });
			await logger(other.page).getByTestId('complete-set').click();
			await afterDone(other.page);
			await expect(await firstRow(other.page)).toHaveAttribute('data-state', 'done');
			await expect.poll(() => readOutbox(other.page), { timeout: 15_000 }).toEqual([]);
			const landed = await query<{ n: number }>(
				`select count(*)::int as n from set_records s join workouts w on w.id = s.workout_id
				  where w.client_id = $1`,
				[workoutId]
			);
			expect(landed).toEqual([{ n: 1 }]);
		} finally {
			await other.context.close();
		}

		// The first device comes back to its workout: it shows the other device's set.
		await minimise(page);
		await looked(page, '/today');
		await resumeLink(page).click();
		await expect(page).toHaveURL(/\/workout$/);
		await expect(heading(page)).toHaveText(first);
		await expect(await firstRow(page)).toHaveAttribute('data-state', 'done');
	});
});

test.describe('a fresh device', () => {
	/** Train's idle pass has run: 'saved' with the coming days' kits, 'none' with none to save. */
	const trainKits = (page: Page, kits: 'saved' | 'none') =>
		expect(page.locator(`[data-testid="train-week"][data-kits="${kits}"]`)).toBeAttached({
			timeout: 10_000
		});

	/** Every tab but Today and Train, through the navigation. */
	async function visitOtherTabs(page: Page) {
		for (const tab of TABS.slice(2)) {
			await page
				.getByRole('navigation', { name: 'Primary' })
				.getByRole('link', { name: tab.label })
				.click();
			await looked(page, tab.path);
			await expect(bar(page)).toHaveCount(0);
		}
	}

	/** The kits saved on this device, as [plan date, title], oldest first. */
	const savedKits = (page: Page) =>
		page.evaluate(
			async ({ name, store }) => {
				const db = await new Promise<IDBDatabase>((resolve, reject) => {
					const request = indexedDB.open(name);
					request.onsuccess = () => resolve(request.result);
					request.onerror = () => reject(request.error);
				});
				const read = db.transaction(store).objectStore(store).getAll();
				await new Promise((resolve) => (read.onsuccess = resolve));
				db.close();
				return (read.result as { kit: StartKit; savedAt: number }[])
					.sort((a, b) => a.savedAt - b.savedAt)
					.map(({ kit }) => [kit.date, kit.title]);
			},
			{ name: DB_NAME, store: STORES.kits }
		);

	/** The device's calendar day, `ahead` days on, as the program's timezone dates a session. */
	const dayOn = (page: Page, ahead: number) =>
		page.evaluate((ahead) => {
			const d = new Date();
			d.setDate(d.getDate() + ahead);
			const pad = (n: number) => String(n).padStart(2, '0');
			return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
		}, ahead);

	test("with no program, visiting every tab creates no 'pc-offline' database", async ({ page }) => {
		await query('update athlete_profiles set onboarding_completed_at = now()');
		await openTab(page, '/today');
		await openTab(page, '/train');
		// Its idle pass has run, with nothing to save.
		await trainKits(page, 'none');
		await visitOtherTabs(page);
		expect(await offlineDatabases(page)).toBe(0);
	});

	test("on a rest day, Today saves the coming days' sessions, for a start offline tomorrow", async ({
		page,
		request
	}) => {
		await seedProgram(request, { fixture: 'today-rest', start: 'this_week' });
		await query('update athlete_profiles set onboarding_completed_at = now()');
		await openTab(page, '/today');
		await expect(page.getByTestId('today-day')).toHaveAttribute('data-state', 'rest');
		await expect(page.locator('[data-testid="today-plan"][data-kits="saved"]')).toBeAttached({
			timeout: 10_000
		});
		const [today, last] = [await dayOn(page, 0), await dayOn(page, 2)];
		const saved = await savedKits(page);
		expect(saved.length).toBeGreaterThan(0);
		for (const [date] of saved) {
			expect(date! > today && date! <= last, `${date} after ${today}, by ${last}`).toBe(true);
		}
	});

	test("on a workout day, Train creates it too, keeping today's sessions ready", async ({
		page,
		request
	}) => {
		await seedProgram(request, { fixture: 'workout-day', start: 'this_week' });
		await query('update athlete_profiles set onboarding_completed_at = now()');
		// With sessions to do, every tab but Today and Train still leaves the store alone.
		await openTab(page, TABS[2].path);
		await visitOtherTabs(page);
		expect(await offlineDatabases(page)).toBe(0);
		await openTab(page, '/train');
		await trainKits(page, 'saved');
		expect(await offlineDatabases(page)).toBe(1);
		const today = await dayOn(page, 0);
		const todays = (await savedKits(page)).filter(([date]) => date === today);
		expect(todays).toHaveLength(3);
		await page
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: 'Today' })
			.click();
		await expect(page.locator('[data-testid="today-plan"][data-kits="saved"]')).toBeAttached({
			timeout: 10_000
		});
		expect(await offlineDatabases(page)).toBe(1);
	});
});

test.describe('the app started offline', () => {
	// Playwright emulates offline for service-worker traffic only in Chromium.
	test.skip(({ browserName }) => browserName !== 'chromium', 'offline emulation is Chromium-only');

	test('the offline screen for /today shows the resume line, which restores the workout exactly', async ({
		page,
		context
	}, testInfo) => {
		await openTab(page, '/today');
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		// The device goes offline before the bar could send anything: the workout is seeded then.
		await context.setOffline(true);
		const workoutId = await seedWorkout(page, strength, { startedMinutesAgo: 23 });
		await setPosition(page, workoutId, 2);
		await injectMutation(page, firstSetOf(workoutId, 2));

		await page.goto('/today');
		await expect(page.getByTestId('offline-state')).toBeVisible();
		await looked(page, '/today');
		await expect(resumeLink(page)).toContainText(`Resume ${strength.title}`);
		// The stopwatch's text starts with the space after its icon.
		await expect(bar(page).getByTestId('stopwatch')).toHaveText(/^\s*2[3-9]:\d\d$/);
		await expect(bar(page).getByTestId('sync-pill')).toHaveText('Offline · 2 pending');
		await captureScreen(page, testInfo, 'offline-resume');
		await audit(page, 'the offline screen with the resume bar');

		await resumeLink(page).click();
		await expect(page).toHaveURL(/\/workout$/);
		await expect(heading(page)).toHaveText(strength.exercises[1]!.exercise.name);
		await expect(await firstRow(page)).toHaveAttribute('data-state', 'done');
		await expect(page.getByTestId('workout-header').getByTestId('stopwatch')).toHaveText(
			/^\s*2[3-9]:\d\d$/
		);
		await context.setOffline(false);
	});
});

test.describe('in a desktop window', () => {
	test.use({ ...DESKTOP, serviceWorkers: 'block' });

	/** The colour of the line's words. */
	const wordsColour = (link: Locator) =>
		link.locator('.text').evaluate((el) => getComputedStyle(el).color);

	test('the bar sits in the content column beside the rail, clear of every tab’s last element, with hover and focus states', async ({
		page
	}, testInfo) => {
		await page.route('**/api/workouts/**', () => {});
		await seedWorkout(page, strength);
		const rail = page.getByRole('navigation', { name: 'Primary' });

		for (const tab of SCREENS) {
			await openTab(page, tab.path);
			await expect(bar(page), tab.label).toBeVisible();
			// It rises into place over 240 ms from 4 px lower, and is visible from its first frame:
			// measure it once settled.
			await bar(page).evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
			await expectCentredOver(page, bar(page), page.locator('main#main'));
			const [railBox, barBox] = [await boxOf(rail), await boxOf(bar(page))];
			expect(barBox.x, `${tab.label}: the bar is inset by the rail`).toBeGreaterThan(
				railBox.x + railBox.width
			);
			await expectNoSideScroll(page);
			await expectClearOfBar(page, tab.label);
		}

		await openTab(page, '/today');
		await captureScreen(page, testInfo, 'desktop-today-resume');
		const link = resumeLink(page);
		await page.mouse.move(0, 0);
		const rest = await wordsColour(link);
		await link.hover();
		await expect.poll(() => wordsColour(link), 'the words on hover').not.toBe(rest);
		await page.mouse.move(0, 0);
		await expect.poll(() => wordsColour(link)).toBe(rest);
		await link.focus();
		await expect(link).toHaveCSS('outline-style', 'solid');
	});

	test('the bar appears without moving anything, on the rail layout too', async ({ page }) => {
		await openTab(page, '/today');
		await seedWorkout(page, strength);
		await expectNoShift(page, {
			boxes: [
				page.getByRole('heading', { level: 1 }),
				page.getByRole('navigation', { name: 'Primary' })
			],
			action: async () => {
				await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
				await expect(bar(page)).toBeVisible();
			}
		});
	});
});
