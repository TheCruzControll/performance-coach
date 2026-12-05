/**
 * A planned session (src/routes/(app)/train/session/[key]): exactly what to do, server-rendered
 * and addressed by lineage. Instrument v2 (v2/08a3): its title, one line, then one plain row per
 * exercise, run part or metric, and one action at the foot. A week-1 strength session's rows say
 * each exercise's sets and load ('find it' while it is found), and each row opens its words in
 * Change: its top set, back-offs and what to record; a run is its parts in the owner's unit;
 * Muay Thai is its evening class, effort and metrics. ?v=1 is an older version, read-only, whose
 * exercises still open their words. The tapped card on Train is busy while the session loads,
 * and Back returns to the same week and day. Not-found, failed-load and offline states are
 * designed. Serial: programs are the one owner's (e2e/program-support.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import { BASELINE_INSTRUCTION } from '../src/lib/domain/training/describe';
import { LOCAL_DATABASE_URLS } from '../src/lib/server/db/migrate';
import { createDatabase, createPool } from '../src/lib/server/db/client';
import { skipSession } from '../src/lib/server/services/programs/edits';
import { longDate } from '../src/lib/ui/program/words';
import { boxOf, DESKTOP, expectMainCentred, expectNoSideScroll, tokenPx } from './desktop';
import {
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
	trackConsoleErrors
} from './support';

test.use({ timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

/** Count layout shifts that no input explains (CLS), where the browser reports them. */
async function watchShifts(page: Page) {
	await page.addInitScript(() => {
		const shifts: number[] = [];
		Object.assign(window, { __shifts: shifts });
		if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return;
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries() as (PerformanceEntry & {
				value: number;
				hadRecentInput: boolean;
			})[]) {
				if (!entry.hadRecentInput) shifts.push(entry.value);
			}
		}).observe({ type: 'layout-shift', buffered: true });
	});
}
const shifts = (page: Page) =>
	page.evaluate(() => (window as unknown as { __shifts: number[] }).__shifts);

/** axe on `path` in the dark and the light theme. */
async function auditThemes(page: Page, path: string) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await gotoHydrated(page, path);
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(400); // entrance transitions settle: contrast on final colours
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe, ${theme}`).toEqual([]);
	}
}

/**
 * Version 2 of the seeded program, with `lineage` skipped, through the owner's skip edit as the
 * session screen's Skip (m3/45) will call it: no route makes a version yet.
 */
async function skipInVersion2(lineage: string, today: string) {
	const pool = createPool(process.env.E2E_DATABASE_URL || LOCAL_DATABASE_URLS.e2e, { max: 1 });
	try {
		const [owner] = await query<{ id: string }>('select id from owners');
		const at = { version: 1, today };
		await skipSession(owner!.id, { sessionLineage: lineage }, at, { db: createDatabase(pool) });
	} finally {
		await pool.end();
	}
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
/** The line under the title: its day, time of day, status, what it is and its length. */
const when = (page: Page) => page.getByTestId('session-when');
const cards = (page: Page) => page.getByTestId('session-card');
/** An exercise's row, by its name. */
const exercise = (page: Page, name: string) =>
	page.getByTestId('exercise').filter({ has: page.getByText(name, { exact: true }) });
/** A run's part or a class's metric: its label and its value. */
const facts = (page: Page) => page.getByTestId('session-row');
/** Change, open on an exercise's step: its summary and detail lines. */
const step = (page: Page) => page.getByTestId('change-sheet');

/** Open the exercise's step from its row, check `lines` are in it, and close it to the row. */
async function expectInStep(page: Page, name: string, lines: string[]) {
	await exercise(page, name).click();
	for (const line of [name, ...lines]) await expect(step(page)).toContainText(line);
	await page.keyboard.press('Escape');
	await expect(step(page)).toBeHidden();
	await expect(exercise(page, name)).toBeFocused();
}

test.describe('a program that starts next week', () => {
	let seeded: SeededProgram;
	/** The `n`th session titled `title` in version 1 (week order). */
	const titled = (title: string, n = 0): SeededSession =>
		seeded.sessions.filter((s) => s.title === title)[n]!;
	const open = (session: SeededSession) => `/train/session/${session.lineage}`;

	test.beforeEach(async ({ request }) => {
		seeded = await seedProgram(request, { fixture: 'hybrid', start: 'next_week' });
	});

	test('a week-1 strength session works up to its top sets, with back-offs and what to record', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await watchShifts(page);
		const strength = titled('Full body');
		await gotoHydrated(page, open(strength));

		await expect(heading(page)).toHaveText('Full body');
		await expect(when(page)).toHaveText(
			`${longDate(strength.date)} · Morning · week 1 · about 60 min`
		);
		await expect(page.getByTestId('baseline-callout')).toContainText(BASELINE_INSTRUCTION);
		// One row per exercise: its name, its main sets and its load. A measured 1RM gives a load;
		// a load not yet known is found in the baseline week ('find it'), never invented.
		await expect(page.getByTestId('exercise-name')).toHaveText([
			'Power clean',
			'Back squat',
			'Bench press',
			'Barbell row'
		]);
		await expect(page.getByTestId('exercise')).toHaveText([
			/^\s*Power clean\s*4 × 3\s*find it\s*$/,
			/^\s*Back squat\s*1 × 5\s*find it\s*$/,
			/^\s*Bench press\s*3 × 5\s*70 kg\s*$/,
			/^\s*Barbell row\s*3 × 8–10\s*find it\s*$/
		]);
		await expect(page.getByTestId('start-workout')).toHaveText('Start it today');
		await captureScreen(page, testInfo, 'session-strength');
		expect(await shifts(page), 'layout shifts no input explains').toEqual([]);

		// Each row's targets: 60 px rows; Back and Change 44 × 44 at least.
		for (const row of await page.getByTestId('exercise').all()) {
			expect((await boxOf(row)).height, 'an exercise row').toBeGreaterThanOrEqual(60);
		}
		for (const target of [page.getByTestId('back-to-train'), page.getByTestId('change-session')]) {
			const box = await boxOf(target);
			expect(Math.min(box.width, box.height), `${target}`).toBeGreaterThanOrEqual(44);
		}

		// The rest of an exercise is one tap away, in Change's step for it: the squat's top set
		// works up to its target and says what to record, then its back-off; the bench says what
		// its load is a share of; an accessory its rest and tempo.
		await expectInStep(page, 'Back squat', [
			'1 set of 5',
			'Back-off · 2 × 5 @ RPE 7 · 72 % of your week-1 estimate · Rest 2:00',
			'Rest 3:00',
			BASELINE_INSTRUCTION
		]);
		await expectInStep(page, 'Bench press', ['3 sets of 5 at 70 kg', '70 % of your measured 1RM']);
		await expectInStep(page, 'Barbell row', ['3 sets of 8–10', 'Rest 1:30', 'Tempo 2010']);
		expect(errors).toEqual([]);

		// Nothing scrolls sideways on the narrowest phone.
		const phone = page.viewportSize()!;
		await page.setViewportSize({ width: 320, height: phone.height });
		await expectNoSideScroll(page);
		await page.setViewportSize(phone);
		await auditThemes(page, open(strength));
	});

	test('a run is its warm-up, grouped repeats and cool-down, paced in the owner’s unit', async ({
		page
	}, testInfo) => {
		await watchShifts(page);
		await query(`update athlete_profiles set distance_unit = 'mi'`);
		const run = titled('Intervals');
		await gotoHydrated(page, open(run));

		await expect(heading(page)).toHaveText('Intervals');
		await expect(when(page)).toHaveText(`${longDate(run.date)} · Morning · about 45 min`);
		// A row per part, the repeat group's work part as '6 × 400 m' and what follows it
		// 'Between', each part's pace (in miles) and effort under its value; then the effort.
		await expect(facts(page)).toHaveText([
			/^\s*Warm-up\s*10 min\s*RPE 3\s*$/,
			/^\s*Interval\s*6 × 400 m\s*6:02 to 6:26 per mi\s*$/,
			/^\s*Between\s*1:30\s*RPE 2\s*$/,
			/^\s*Cool-down\s*10 min\s*Zone 2\s*$/,
			/^\s*Effort\s*Hard · RPE 7\s*$/
		]);
		const weight = (n: number) =>
			facts(page)
				.nth(n)
				.evaluate((row) => getComputedStyle(row.querySelector('.value')!).fontWeight);
		expect(await weight(1), 'the repeat group’s work part').toBe('600');
		expect(await weight(2), 'what follows it').toBe('400');
		await expect(page.getByTestId('exercise')).toHaveCount(0);
		await expect(page.getByTestId('baseline-callout')).toHaveCount(0);
		await captureScreen(page, testInfo, 'session-run');

		expect(await shifts(page), 'layout shifts no input explains').toEqual([]);
		await auditThemes(page, open(run));
	});

	test('the Muay Thai class is its evening, its duration, its target RPE and its metrics', async ({
		page
	}, testInfo) => {
		await watchShifts(page);
		const thai = titled('Muay Thai class');
		await gotoHydrated(page, open(thai));

		await expect(heading(page)).toHaveText('Muay Thai class');
		await expect(when(page)).toHaveText(`${longDate(thai.date)} · Evening · 90 min`);
		// The title carries the discipline: no 'Muay Thai · Class' chip.
		await expect(page.getByTestId('session-detail')).not.toContainText('Muay Thai · Class');
		await expect(facts(page)).toHaveText([
			/^\s*Effort\s*Hard · RPE 7\s*$/,
			/^\s*Rounds\s*6\s*$/,
			/^\s*Round length\s*3 min\s*$/,
			/^\s*Sparring\s*No\s*$/,
			/^\s*Focus\s*Teeps and checks\s*$/
		]);
		await expect(page.getByTestId('exercise')).toHaveCount(0);
		await captureScreen(page, testInfo, 'session-muay-thai');

		expect(await shifts(page), 'layout shifts no input explains').toEqual([]);
		await auditThemes(page, open(thai));
	});

	test('an unknown or malformed session or version is the 404 page, in the shell', async ({
		page
	}) => {
		const strength = open(titled('Full body'));
		for (const path of [
			`/train/session/${crypto.randomUUID()}`,
			'/train/session/sample',
			`${strength}?v=abc`,
			`${strength}?v=9`
		]) {
			const response = await page.goto(path);
			expect(response?.status(), path).toBe(404);
			await expect(page.getByTestId('error-view'), path).toHaveAttribute('data-kind', 'not-found');
			await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
		}
	});

	test('?v=1 is the older version, read-only, with the way to the current one', async ({
		page
	}) => {
		const strength = titled('Full body');
		await skipInVersion2(strength.lineage, seeded.today);

		await gotoHydrated(page, `${open(strength)}?v=1`);
		const banner = page.getByTestId('older-version');
		await expect(banner).toContainText('Older version · read-only');
		await expect(banner).toContainText('Version 1 of your plan');
		await expect(page.getByTestId('session-status')).toHaveCount(0); // planned, in version 1
		await expect(page.getByTestId('change-session')).toHaveCount(0);

		// Its exercises still open their words, read-only: Change's step stays open, with no edit.
		await exercise(page, 'Back squat').click();
		await expect(step(page)).toContainText('1 set of 5');
		await expect(step(page)).toContainText(BASELINE_INSTRUCTION);
		await page.waitForTimeout(500); // past the sheet's rise: a step that closed itself is gone
		await expect(step(page)).toBeVisible();
		await expect(step(page).getByTestId('adjust-exercise')).toHaveCount(0);
		await expect(step(page).getByTestId('swap-exercise')).toHaveCount(0);
		await page.keyboard.press('Escape');
		await expect(step(page)).toBeHidden();
		await expect(exercise(page, 'Back squat')).toBeFocused();
		await expect(page).toHaveURL(new RegExp(`${open(strength)}\\?v=1$`));

		await banner.getByTestId('current-version').click();
		await expect(page).toHaveURL(new RegExp(`${open(strength)}$`));
		await expect(page.getByTestId('older-version')).toHaveCount(0);
		await expect(page.getByTestId('session-status')).toHaveText('skipped');
	});

	test.describe('with the network in the test’s hands', () => {
		// page.route never sees a request from a page the service worker controls on WebKit, even
		// one the worker leaves to the network (__data.json), and the worker takes control of Train
		// during gotoHydrated (clients.claim). Chromium routes that request either way.
		test.use({ serviceWorkers: 'block' });

		test('the tapped line is busy until its session renders; Back returns to the same week', async ({
			page
		}) => {
			await gotoHydrated(page, '/train?week=2');
			const thursday = addDays(seeded.weekStart, 10);
			const easy = sessionLine(page, 'Easy run', thursday);
			const thai = sessionLine(page, 'Muay Thai class', thursday);
			await expect(easy).toHaveAttribute('href', open(titled('Easy run', 1)));

			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route('**/train/session/*/__data.json*', async (route) => {
				await held;
				await route.continue();
			});
			await easy.click();
			await expect(easy).toHaveAttribute('aria-busy', 'true');
			await expect(thai).not.toHaveAttribute('aria-busy');
			release();
			await expect(heading(page)).toHaveText('Easy run');
			await expect(page).toHaveURL(new RegExp(`${open(titled('Easy run', 1))}$`));
			await page.unrouteAll({ behavior: 'ignoreErrors' });

			// The browser's Back (an iPhone's swipe): the week the owner was on.
			await page.goBack();
			await expect(page).toHaveURL(/\/train\?week=2$/);
			await expect(easy).toBeVisible();

			// The screen's own Back does the same.
			await easy.click();
			await expect(heading(page)).toHaveText('Easy run');
			await page.getByTestId('back-to-train').click();
			await expect(page).toHaveURL(/\/train\?week=2$/);
			await expect(easy).toBeVisible();
			await expect(easy).not.toHaveAttribute('aria-busy');
		});

		// A session whose data request fails (500) is the (app) layout's error view, inside the shell,
		// as SvelteKit renders a failed client navigation. The screen's own error, for a server read
		// that fails, is the load's fail-soft payload (tests/integration/training/session-load.test.ts).
		test('a session whose data fails to load shows the designed error, whose Try again loads it', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, '/train');
			await page.route('**/train/session/*/__data.json*', (route) =>
				route.fulfill({
					status: 500,
					contentType: 'application/json',
					body: JSON.stringify({ message: 'Something went wrong on our side.', requestId: 'e2e' })
				})
			);
			await cards(page).first().click();
			const error = page.getByTestId('error-view');
			await expect(error).toBeVisible();
			await expect(error).toContainText('Something went wrong');
			await expect(page).toHaveURL(/\/train\/session\//);
			await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
			await captureScreen(page, testInfo, 'session-error');

			await page.unrouteAll({ behavior: 'ignoreErrors' });
			await error.getByRole('button', { name: 'Try again' }).click();
			await expect(heading(page)).toHaveText('Full body');
		});
	});

	test.describe('offline', () => {
		// The page's own requests, which every engine can take offline (WebKit cannot take a
		// service worker's); offline.e2e.ts covers the shell under the service worker on Chromium.
		test.use({ serviceWorkers: 'block' });

		test('opening a session offline shows the designed offline state, never a 500', async ({
			page,
			context
		}) => {
			await gotoHydrated(page, '/train');
			await context.setOffline(true);
			await cards(page).first().click();
			await expect(page.getByTestId('offline-state')).toBeVisible();
			await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
			await expect(page.locator('body')).not.toContainText(/internal error/i);
			await context.setOffline(false);
		});
	});

	test.describe('on a desktop window', () => {
		test.use(DESKTOP);

		// The session is a readable screen until the desk's split (v2/08c): one column, centred
		// beside the rail. train-detail-desktop.serial.e2e.ts lays out its states.
		test('the session sits centred in the readable column, with hover and focus states', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, open(titled('Full body')));
			await expectMainCentred(page, await tokenPx(page, '--content-readable'));
			await expectNoSideScroll(page);

			// Back has a hover state for the mouse, and a focus ring from the keyboard, where Tab
			// reaches it first after the rail.
			const back = page.getByTestId('back-to-train');
			const colour = () => back.evaluate((a) => getComputedStyle(a).color);
			const resting = await colour();
			await back.hover();
			await expect.poll(colour).not.toBe(resting);
			await page.mouse.move(720, 880);
			for (let i = 0; i < 10 && !(await back.evaluate((a) => a === document.activeElement)); i++) {
				await page.keyboard.press('Tab');
			}
			await expect(back).toBeFocused();
			expect(await back.evaluate((a) => a.matches(':focus-visible'))).toBe(true);
			expect(await back.evaluate((a) => getComputedStyle(a).outlineStyle)).not.toBe('none');
			await captureScreen(page, testInfo, 'session-strength-desktop');
		});
	});
});
