/**
 * A planned session (src/routes/(app)/train/session/[key]): exactly what to do, server-rendered
 * and addressed by lineage. Instrument v2 (v2/08a3): its title, one line, then one plain row per
 * exercise, run part or metric, and one action at the foot. A week-1 strength session's rows say
 * each exercise's sets and load ('find it' while it is found), one sentence says how its loads
 * are found and 'What a baseline week is for' opens the why in place; each row opens its words in
 * Change: its summary, its top set, back-offs and what to record; a run is its parts in the
 * owner's unit; Muay Thai is its evening class, effort and metrics. Each state says so in one
 * sentence (v2/08a4): ?v=1 is an older version, read-only, whose exercises still open their
 * words, with the way to the current one; a skipped session is what it was, with the way to
 * Changes; a passed one stays as planned. The tapped card on Train is busy while the session
 * loads, and Back returns to the same week and day. Not-found, failed-load (the layout's and the
 * screen's own) and offline states are designed. Serial: programs are the one owner's
 * (e2e/program-support.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import { BASELINE_INSTRUCTION } from '../src/lib/domain/training/describe';
import { LOCAL_DATABASE_URLS } from '../src/lib/server/db/migrate';
import { createDatabase, createPool } from '../src/lib/server/db/client';
import { skipSession } from '../src/lib/server/services/programs/edits';
import { BASELINE_CALLOUT } from '../src/lib/ui/program/session-words';
import { longDate } from '../src/lib/ui/program/words';
import { boxOf, DESKTOP, expectMainCentred, expectNoSideScroll } from './desktop';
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

/** axe on `path` in the dark and the light theme, after `prepare` (opening a disclosure). */
async function auditThemes(page: Page, path: string, prepare?: () => Promise<void>) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await gotoHydrated(page, path);
		await prepare?.();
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
 * Every animation the theme's switch started (the colour transitions) has finished, so contrast
 * is read on the final colours. Endless ones (a spinner) never finish, and are left out.
 */
async function coloursSettled(page: Page) {
	await expect
		.poll(
			() =>
				page.evaluate(() =>
					document
						.getAnimations()
						.every(
							(a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity
						)
				),
			{ message: 'the theme’s colour transitions have finished' }
		)
		.toBe(true);
}

/**
 * axe on the page as it stands, in the dark and the light theme switched in place: a state a
 * reload would not bring back (a failed load).
 */
async function auditInPlace(page: Page, label: string) {
	await page.evaluate(() => document.fonts.ready);
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate((t) => {
			if (t === 'light') document.documentElement.dataset.theme = t;
			else delete document.documentElement.dataset.theme;
		}, theme);
		await coloursSettled(page);
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe, ${label}, ${theme}`).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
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
/** A line of the step whose whole text is `words`: its summary, word for word. */
const stepLine = (page: Page, words: string) => step(page).getByText(words, { exact: true });

/**
 * Open the exercise's step from its row, check its summary reads `summary` word for word and
 * `lines` are in it, and close it to the row.
 */
async function expectInStep(page: Page, name: string, summary: string, lines: string[]) {
	await exercise(page, name).click();
	await expect(stepLine(page, summary)).toBeVisible();
	for (const line of [name, ...lines]) await expect(step(page)).toContainText(line);
	await page.keyboard.press('Escape');
	await expect(step(page)).toBeHidden();
	await expect(exercise(page, name)).toBeFocused();
}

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

/** The sentence under a baseline week's strength rows, while its loads are found. */
const BASELINE_LEAD = 'No weights yet. Work up to each lift’s target effort, and log it.';
/** A baseline week's why: a disclosure under the rows, and its row. */
const baseline = (page: Page) => page.getByTestId('baseline-callout');
const baselineRow = (page: Page) => baseline(page).getByText('What a baseline week is for');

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
		// One sentence says how a baseline week's loads are found; its why is one row away, shut.
		await expect(page.getByTestId('session-lead')).toHaveText(BASELINE_LEAD);
		await expect(baselineRow(page)).toBeVisible();
		await expect(baseline(page)).not.toHaveAttribute('open');
		await expect(baseline(page).getByText(BASELINE_CALLOUT.lead)).toBeHidden();
		await expect(page.getByText('Find your starting weights')).toHaveCount(0);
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

		// The rest of an exercise is one tap away, in Change's step for it: its summary, with its
		// target RPE; the squat's top set works up to its target and says what to record, then its
		// back-off; the bench says what its load is a share of; an accessory its rest and tempo.
		await expectInStep(page, 'Back squat', '1 set of 5, RPE 7', [
			'Back-off · 2 × 5 @ RPE 7 · 72 % of your week-1 estimate · Rest 2:00',
			'Rest 3:00',
			BASELINE_INSTRUCTION
		]);
		await expectInStep(page, 'Bench press', '3 sets of 5 at 70 kg, RPE 7', [
			'70 % of your measured 1RM'
		]);
		await expectInStep(page, 'Barbell row', '3 sets of 8–10, RPE 7', ['Rest 1:30', 'Tempo 2010']);
		expect(errors).toEqual([]);

		// What a baseline week is for opens in place: why it sets the loads, then how, step by step.
		await baselineRow(page).click();
		await expect(baseline(page)).toHaveAttribute('open', '');
		await expect(baseline(page).getByText(BASELINE_CALLOUT.lead)).toBeVisible();
		await expect(baseline(page).getByRole('listitem')).toHaveText([...BASELINE_CALLOUT.points]);
		expect((await boxOf(baselineRow(page))).height, 'its row').toBeGreaterThanOrEqual(44);
		await baselineRow(page).click();
		await expect(baseline(page)).not.toHaveAttribute('open');

		// Nothing scrolls sideways on the narrowest phone.
		const phone = page.viewportSize()!;
		await page.setViewportSize({ width: 320, height: phone.height });
		await expectNoSideScroll(page);
		await page.setViewportSize(phone);
		// axe with the why open, so its words are checked too.
		await auditThemes(page, open(strength), () => baselineRow(page).click());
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
		// One sentence above the rows says which version it is; no other sentence, and no action.
		await expect(page.getByTestId('older-version')).toHaveText(
			'Version 1 of your plan, as it was then.'
		);
		await expect(page.getByTestId('session-lead')).toHaveCount(0);
		await expect(page.getByTestId('session-status')).toHaveCount(0); // planned, in version 1
		await expect(page.getByTestId('change-session')).toHaveCount(0);
		await expect(page.getByTestId('start-workout')).toHaveCount(0);
		await expect(page.getByTestId('exercise')).toHaveCount(4);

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
		await auditThemes(page, `${open(strength)}?v=1`);

		// The way to the current version is the row under the rows.
		const current = page.getByTestId('current-version');
		await expect(current).toHaveText('See the current version');
		await current.click();
		await expect(page).toHaveURL(new RegExp(`${open(strength)}$`));
		await expect(page.getByTestId('older-version')).toHaveCount(0);

		// Skipped in version 2: the title steps back, one sentence above the rows says it stays as
		// it was, the rows are what it was, and its one row goes to Changes. No Change, no Start.
		await expect(page.getByTestId('session-status')).toHaveText('skipped');
		await expect(page.getByTestId('session-skipped')).toHaveText(
			'It stays in the plan as it was. A skipped session can’t be moved or changed.'
		);
		expect(await heading(page).evaluate((el) => getComputedStyle(el).color), 'its title').toBe(
			await tokenColour(page, '--color-text-tertiary')
		);
		await expect(page.getByTestId('exercise')).toHaveCount(0);
		await expect(facts(page)).toHaveText([/^\s*It was\s*Morning · week 1 · about 60 min\s*$/]);
		const changes = page.getByRole('link', { name: 'See it in Changes' });
		await expect(changes).toHaveAttribute('href', '/train/history');
		expect((await boxOf(changes)).height, 'a 60 px row').toBeGreaterThanOrEqual(60);
		await expect(page.getByTestId('session-lead')).toHaveCount(0);
		await expect(page.getByTestId('change-session')).toHaveCount(0);
		await expect(page.getByTestId('start-workout')).toHaveCount(0);
		await expect(page.getByTestId('baseline-callout')).toHaveCount(0);
		// The skipped page is the only state with the tertiary title.
		await auditThemes(page, open(strength));

		// Arriving with ?edit=exercise for one of its exercises (a reload's URL) opens nothing: the
		// page draws no row for it, so Change's code is never even fetched.
		const [squat] = await query<{ lineage: string }>(
			`select pe.lineage_id::text as lineage
			   from planned_sessions s
			   join planned_exercises pe on pe.session_id = s.id
			   join exercises x on x.id = pe.exercise_id
			  where s.lineage_id = $1 and x.name = 'Back squat'
			  limit 1`,
			[strength.lineage]
		);
		await gotoHydrated(page, `${open(strength)}?edit=exercise&exercise=${squat!.lineage}`);
		await expect(page.getByTestId('session-skipped')).toBeVisible();
		await expect(step(page)).toHaveCount(0);
		await expect(page.getByRole('dialog')).toHaveCount(0);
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

		// The screen's own error: the load's read fails soft, a 200 whose page data is
		// { state: 'error' } with SESSION_ERROR's words (detail.server.ts), in devalue's flattened
		// form in place of the real node's. A run's data streams nothing, so it is one JSON body.
		test('a session whose read fails says so in one statement at the foot, and Try again loads it', async ({
			page
		}, testInfo) => {
			const title = 'Couldn’t load this session';
			const lead = 'Your plan is safe. Check your connection, then try again.';
			await gotoHydrated(page, '/train?week=2');
			const easy = sessionLine(page, 'Easy run', addDays(seeded.weekStart, 10));
			// The read fails twice: on the way in, and on the first Try again.
			await page.route(
				'**/train/session/*/__data.json*',
				async (route) => {
					const response = await route.fetch();
					const body = (await response.json()) as { nodes: { data: unknown }[] };
					const error = { title: 3, description: 4 };
					body.nodes.at(-1)!.data = [{ state: 1, error: 2 }, 'error', error, title, lead];
					await route.fulfill({ response, json: body });
				},
				{ times: 2 }
			);
			await easy.click();

			// One statement, the page's heading, its lead and Try again; Back stays, Change does not.
			// The tab's title, which the route announcer reads, is the error's.
			const failed = page.getByTestId('session-error');
			await expect(failed.getByRole('heading', { level: 1 })).toHaveText(title);
			await expect(page).toHaveTitle(`${title} · Train · Performance Coach`);
			await expect(failed).toContainText(lead);
			await expect(page.getByTestId('back-to-train')).toBeVisible();
			await expect(page.getByTestId('change-session')).toHaveCount(0);
			await expect(page.getByTestId('session-rows')).toHaveCount(0);
			const retry = page.getByTestId('session-retry');
			await expect(retry).toHaveText('Try again');
			expect((await boxOf(retry)).height, 'a 44 px target').toBeGreaterThanOrEqual(44);
			// At the column's foot: under the statement, nothing but the window's end and the tab bar.
			expect((await boxOf(failed)).y, 'below the top line').toBeGreaterThan(
				(await boxOf(page.getByTestId('back-to-train'))).y + 100
			);
			await captureScreen(page, testInfo, 'session-load-failed');
			await auditInPlace(page, 'the failed load');

			// Failing again, Try again is ready again, and has the focus back.
			await retry.focus();
			const reloaded = page.waitForResponse((r) => r.url().includes('/__data.json'));
			await retry.press('Enter');
			await reloaded;
			await expect(retry).not.toHaveAttribute('aria-busy', 'true');
			await expect(retry).toBeEnabled();
			await expect(retry).toBeFocused();
			await expect(failed.getByRole('heading', { level: 1 })).toHaveText(title);

			// Loaded: the session in its place, its title with the focus, and the tab's title its own.
			await page.unrouteAll({ behavior: 'ignoreErrors' });
			await retry.click();
			await expect(heading(page)).toHaveText('Easy run');
			await expect(page.getByTestId('session-error')).toHaveCount(0);
			await expect(heading(page)).toBeFocused();
			await expect(page).toHaveTitle('Easy run · Train · Performance Coach');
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

		// From 1024 px the session sits beside its week (v2/08c), in a measure of its own: <main>
		// 65.5 rem, centred beside the rail. Back is not drawn there: the rail is the way back.
		// train-detail-desktop.serial.e2e.ts lays out its columns and states.
		test('the session sits beside its week in its own measure, with hover and focus states', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, open(titled('Full body')));
			await expectMainCentred(page, 65.5 * 16);
			await expectNoSideScroll(page);
			await expect(page.getByTestId('session-week')).toBeVisible();
			await expect(page.getByTestId('back-to-train')).toBeHidden();

			// Change has a hover state for the mouse, and a focus ring from the keyboard, where Tab
			// reaches it after the rail and the week.
			const change = page.getByTestId('change-session');
			const colour = () => change.evaluate((el) => getComputedStyle(el).color);
			const resting = await colour();
			await change.hover();
			await expect.poll(colour).not.toBe(resting);
			await page.mouse.move(720, 880);
			for (
				let i = 0;
				i < 24 && !(await change.evaluate((el) => el === document.activeElement));
				i++
			) {
				await page.keyboard.press('Tab');
			}
			await expect(change).toBeFocused();
			expect(await change.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
			expect(await change.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');
			await captureScreen(page, testInfo, 'session-strength-desktop');
		});
	});
});

test.describe('a program that started last week', () => {
	test('a session whose day has passed stays as planned: one sentence, no Change, Start it today', async ({
		page,
		request
	}, testInfo) => {
		const seeded = await seedProgram(request, { fixture: 'one-week', start: 'last_week' });
		const full = seeded.sessions.find((s) => s.title === 'Full body')!;
		const path = `/train/session/${full.lineage}`;
		await gotoHydrated(page, path);

		await expect(heading(page)).toHaveText('Full body');
		await expect(page.getByTestId('exercise')).toHaveCount(4);
		// Its day has passed: that sentence, in place of the baseline week's, and no Change. Its
		// why is still a row away, and it can still be done today, quietly.
		await expect(page.getByTestId('session-lead')).toHaveText(
			'Its day has passed, so it stays as it was planned.'
		);
		await expect(page.getByTestId('change-session')).toHaveCount(0);
		await expect(baselineRow(page)).toBeVisible();
		await expect(page.getByTestId('start-workout')).toHaveText('Start it today');
		await expect(page.getByTestId('older-version')).toHaveCount(0);
		await expect(page.getByTestId('session-skipped')).toHaveCount(0);
		await captureScreen(page, testInfo, 'session-passed');
		await auditThemes(page, path);
	});
});
