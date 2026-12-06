/**
 * A session's detail and Changes (History) in a desktop window (docs/design-system.md, Responsive
 * layout → Screens). The session is one readable column (Instrument v2, v2/08a3; the week beside
 * it is v2/08c): its title and line, its rows, Change at the top right, and each edit sheet opens
 * as a centred dialog. Changes is split: the list in its column, the change picked beside it
 * behind a hairline, which stays in the URL. Every designed state keeps its frame: not found, a
 * failed load, offline, an older version, a tapped line loading, 'no changes yet' and a failed
 * 'Show older changes'. Serial: programs are the one owner's (e2e/program-support.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import {
	BELOW_DESKTOP_WIDTH,
	DESKTOP,
	DESKTOP_WIDTHS,
	boxOf,
	expectMainCentred,
	expectNoShift,
	expectNoSideScroll,
	layoutWidth,
	tokenPx
} from './desktop';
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
	resetTrainingProfile,
	SAME_ORIGIN,
	toastWith,
	trackConsoleErrors
} from './support';

test.use({ ...DESKTOP, timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

const THEMES = ['dark', 'light'] as const;
type Theme = (typeof THEMES)[number];

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const cards = (page: Page) => page.getByTestId('session-card');
/** An exercise's row, by its name; a run's part or a class's metric. */
const exercise = (page: Page, name: string) =>
	page.getByTestId('exercise').filter({ has: page.getByText(name, { exact: true }) });
const facts = (page: Page) => page.getByTestId('session-row');
const list = (page: Page) => page.getByTestId('history-list');
const versions = (page: Page) => page.getByTestId('version');
/** A change's line, by its version: its name ends ', version n'. */
const versionLink = (page: Page, n: number) =>
	page.locator(`[data-testid="version-link"][aria-label$=", version ${n}"]`);
const save = (dialog: Locator) => dialog.getByTestId('edit-save');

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
 * axe (WCAG 2.1 A/AA) and a screenshot of the page as it stands, in each theme, switched in place
 * so a state that is hard to reach again (a failed load, offline, a held request) is checked in
 * both.
 */
async function auditBothThemes(
	page: Page,
	testInfo: Parameters<typeof captureScreen>[1],
	name: string
) {
	await page.waitForFunction(() => document.fonts.status === 'loaded');
	for (const theme of THEMES) {
		await page.evaluate((t: Theme) => {
			if (t === 'dark') delete document.documentElement.dataset.theme;
			else document.documentElement.dataset.theme = t;
		}, theme);
		await coloursSettled(page);
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		expect(
			violations.flatMap((v) =>
				v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
			),
			`axe, ${name}, ${theme}`
		).toEqual([]);
		await captureScreen(
			page,
			testInfo,
			`train-detail-desktop-${name}${theme === 'light' ? '-light' : ''}`
		);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

/** `right` starts at or right of `left`'s right edge, and they overlap vertically. */
async function expectRightOf(right: Locator, left: Locator) {
	const [a, b] = [await boxOf(left), await boxOf(right)];
	expect(b.x, `${right} starts right of ${left}`).toBeGreaterThanOrEqual(a.x + a.width - 1);
	expect(b.y < a.y + a.height && a.y < b.y + b.height, `${right} and ${left} share a row`).toBe(
		true
	);
}

/** `below` starts under `above`'s bottom edge. */
async function expectBelow(below: Locator, above: Locator) {
	const [a, b] = [await boxOf(above), await boxOf(below)];
	expect(b.y, `${below} starts under ${above}`).toBeGreaterThanOrEqual(a.y + a.height - 1);
}

/** The change's column stands behind a 1 px hairline at its left, its words 56 px in (Paper). */
async function expectHairlineColumn(page: Page) {
	const detail = page.getByTestId('version-detail');
	const style = await detail.evaluate((el) => {
		const s = getComputedStyle(el);
		return { width: s.borderLeftWidth, line: s.borderLeftStyle, inset: s.paddingLeft };
	});
	expect(style).toEqual({ width: '1px', line: 'solid', inset: '56px' });
}

/**
 * A readable screen (the session, a 404, an error, offline): the readable column, centred beside
 * the rail.
 */
async function expectReadable(page: Page) {
	await expectMainCentred(page, await tokenPx(page, '--content-readable'));
	await expectNoSideScroll(page);
}

/** The sheet's visible panel is centred in the window, at most 32rem wide, with no handle. */
async function expectCentredDialog(page: Page, dialog: Locator) {
	await expect(dialog).toBeVisible();
	const panel = dialog.locator('.sheet');
	await expect
		.poll(() => panel.evaluate((el) => el.getAnimations().length), { message: 'opened' })
		.toBe(0);
	const box = await boxOf(panel);
	const off = box.x + box.width / 2 - (await layoutWidth(page)) / 2;
	expect(Math.abs(off), `the dialog is ${off.toFixed(1)}px off the window's centre`).toBeLessThan(
		1.5
	);
	expect(box.width, 'at most 32rem wide').toBeLessThanOrEqual(32 * 16 + 1);
	await expect(dialog.locator('.handle')).toBeHidden();
}

/** Move a session through the session screen's own action, as the Move sheet posts it. */
async function moveThroughAction(
	request: APIRequestContext,
	lineage: string,
	toDate: string,
	version: number
) {
	const response = await request.post(`/train/session/${lineage}?/move`, {
		headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
		multipart: { payload: JSON.stringify({ sessionLineage: lineage, toDate, version }) }
	});
	expect(await response.json()).toMatchObject({ type: 'success' });
}

/** Hold every request `matches` names until `release` is called. */
async function hold(page: Page, matches: string | ((url: URL) => boolean)) {
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route(matches, async (route) => {
		await held;
		await route.continue();
	});
	return release;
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

	test('a strength session: one readable column, Change at its top right, nothing moving as it loads', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		// Server-rendered in its final layout: nothing moves while it hydrates and Swap's
		// alternatives stream in.
		await page.goto(open(titled('Full body')), { waitUntil: 'domcontentloaded' });
		await page.waitForFunction(() => document.fonts.status === 'loaded');
		const rows = page.getByTestId('session-rows');
		const change = page.getByTestId('change-session');
		await expectNoShift(page, {
			boxes: [change, rows, page.getByTestId('start-workout')],
			action: () => page.waitForLoadState('networkidle')
		});
		await expectReadable(page);
		await expect(rows.getByTestId('exercise')).toHaveCount(4);
		// A baseline week: its sentence under the rows, and its why one row away, under that.
		await expect(page.getByTestId('session-lead')).toBeVisible();
		await expectBelow(page.getByTestId('baseline-callout'), page.getByTestId('session-lead'));
		// Change ends the top line, level with Back, at the column's right edge.
		const [back, top, column] = [
			await boxOf(page.getByTestId('back-to-train')),
			await boxOf(change),
			await boxOf(page.getByTestId('session-detail'))
		];
		expect(Math.abs(back.y + back.height / 2 - (top.y + top.height / 2))).toBeLessThanOrEqual(1);
		expect(Math.abs(top.x + top.width - (column.x + column.width))).toBeLessThanOrEqual(1);

		// Hover and focus: Change brightens; Tab goes from Change to the first exercise's row,
		// whose name dims under the pointer.
		const colour = (locator: Locator) => () => locator.evaluate((el) => getComputedStyle(el).color);
		const resting = await colour(change)();
		await change.hover();
		await expect.poll(colour(change), { message: 'a hover state' }).not.toBe(resting);
		await page.mouse.move(5, 5);
		await change.focus();
		const power = exercise(page, 'Power clean');
		await page.keyboard.press('Tab');
		await expect(power).toBeFocused();
		expect(await power.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		expect(await power.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
		const name = power.getByTestId('exercise-name');
		const named = await colour(name)();
		await power.hover();
		await expect.poll(colour(name), { message: 'a row’s hover state' }).not.toBe(named);
		await page.mouse.move(5, 5);
		await auditBothThemes(page, testInfo, 'strength');

		for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
			if (width >= DESKTOP_WIDTHS[0]) await expectReadable(page);
		}
		expect(errors).toEqual([]);
	});

	test('an interval run: its parts as rows in the readable column', async ({ page }, testInfo) => {
		await gotoHydrated(page, open(titled('Intervals')));
		await expectReadable(page);
		// Warm-up, the repeat group's two parts, cool-down, then the effort.
		await expect(facts(page)).toHaveCount(5);
		await expect(facts(page).nth(1)).toContainText('6 × 400 m');
		await auditBothThemes(page, testInfo, 'run');
	});

	test('a Muay Thai class: its effort and metrics as rows in the readable column', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, open(titled('Muay Thai class')));
		await expectReadable(page);
		await expect(facts(page)).toHaveCount(5);
		await auditBothThemes(page, testInfo, 'muay-thai');
	});

	test('each edit sheet opens as a centred dialog and saves a new version', async ({ page }) => {
		const full = titled('Full body');
		await gotoHydrated(page, open(full));

		const move = page.getByRole('dialog', { name: 'Move the session to' });
		await page.getByTestId('change-session').click();
		await page.getByTestId('change-sheet').getByTestId('move-session').click();
		await expectCentredDialog(page, move);
		// Wednesday (the week's third day), by its weekday.
		await move.getByRole('radio', { name: /^Wednesday\b/ }).check();
		await save(move).click();
		await expect(toastWith(page, 'Moved to Wednesday · version 2')).toBeVisible();
		await expect(move).toBeHidden();

		const swap = page.getByRole('dialog', { name: 'Swap back squat for' });
		await exercise(page, 'Back squat').click();
		await page.getByTestId('change-sheet').getByTestId('swap-exercise').click();
		await expectCentredDialog(page, swap);
		await swap.getByRole('radio').first().check();
		await save(swap).click();
		await expect(toastWith(page, /this session only · version 3/)).toBeVisible();
		await expect(swap).toBeHidden();

		// Adjust, titled by its stepper's question ('How far instead'): the one edit sheet open. The
		// repeats are a row until tapped.
		const adjust = page.getByTestId('edit-sheet');
		await gotoHydrated(page, open(titled('Intervals')));
		await page.getByTestId('change-session').click();
		await page.getByTestId('change-sheet').getByTestId('adjust-session').click();
		await expectCentredDialog(page, adjust);
		await expect(adjust).toHaveAccessibleName('How far instead');
		await adjust.getByTestId('adjust-row-repeats').click();
		await adjust.getByRole('button', { name: 'Decrease Repeats' }).click();
		await save(adjust).click();
		await expect(toastWith(page, 'Adjusted Intervals · version 4')).toBeVisible();
		await expect(facts(page).nth(1)).toContainText('5 × 400 m');

		// Skip's sheet, titled by its day and kind ('Skip {weekday}’s run'): the one edit sheet open.
		const skip = page.getByTestId('edit-sheet');
		await gotoHydrated(page, open(titled('Easy run')));
		await page.getByTestId('change-session').click();
		await page.getByTestId('change-sheet').getByTestId('skip-session').click();
		await expectCentredDialog(page, skip);
		await save(skip).click();
		await expect(toastWith(page, 'Skipped Easy run · version 5')).toBeVisible();
		await expect(page.getByTestId('session-skipped')).toBeVisible();
		await expectReadable(page);
	});

	test('an unknown session or version is the 404 page, centred in the readable column', async ({
		page
	}, testInfo) => {
		for (const [path, name] of [
			[`/train/session/${crypto.randomUUID()}`, 'session-404'],
			['/train/history/999', 'history-404']
		] as const) {
			const response = await page.goto(path);
			expect(response?.status(), path).toBe(404);
			await expect(page.getByTestId('error-view')).toHaveAttribute('data-kind', 'not-found');
			await expectReadable(page);
			await auditBothThemes(page, testInfo, name);
		}
	});

	test('?v=1 says it is an older version above its rows, linking to the current one', async ({
		page,
		request
	}, testInfo) => {
		const full = titled('Full body');
		await moveThroughAction(request, full.lineage, addDays(seeded.weekStart, 2), 1);
		await gotoHydrated(page, `${open(full)}?v=1`);
		const banner = page.getByTestId('older-version');
		await expect(banner).toHaveText('Version 1 of your plan, as it was then.');
		const [bannerBox, rows] = [await boxOf(banner), await boxOf(page.getByTestId('session-rows'))];
		expect(Math.abs(bannerBox.x - rows.x), 'across the column').toBeLessThanOrEqual(1);
		expect(Math.abs(bannerBox.width - rows.width), 'its full width').toBeLessThanOrEqual(1);
		await expectBelow(page.getByTestId('session-rows'), banner);
		// The way to the current version is the row under the rows.
		const current = page.getByTestId('current-version');
		await expectBelow(current, page.getByTestId('session-rows'));
		await expectReadable(page);
		await auditBothThemes(page, testInfo, 'older-version');

		await current.click();
		await expect(page).toHaveURL(new RegExp(`${open(full)}$`));
		await expect(banner).toHaveCount(0);
		await expectReadable(page);
	});

	test.describe('with the network in the test’s hands', () => {
		// page.route never sees a request from a page the service worker controls on WebKit.
		test.use({ serviceWorkers: 'block' });

		test.afterEach(async ({ page }) => {
			await page.unrouteAll({ behavior: 'ignoreErrors' });
		});

		test('a tapped card is busy while its session loads, on Train and in History’s week', async ({
			page,
			request
		}, testInfo) => {
			const full = titled('Full body');
			await gotoHydrated(page, '/train?week=2');
			const easy = sessionLine(page, 'Easy run', addDays(seeded.weekStart, 10));
			let release = await hold(page, '**/train/session/*/__data.json*');
			await easy.click();
			await expect(easy).toHaveAttribute('aria-busy', 'true');
			await auditBothThemes(page, testInfo, 'train-pending');
			release();
			await expect(heading(page)).toHaveText('Easy run');
			await expectReadable(page);
			await page.unrouteAll({ behavior: 'wait' });

			await moveThroughAction(request, full.lineage, addDays(seeded.weekStart, 2), 1);
			// The week as it was before version 2's move: version 1's, opening at version 1.
			await gotoHydrated(page, '/train/history/2?week');
			const card = cards(page).filter({ hasText: 'Full body' });
			await expect(card).toHaveAttribute('href', `${open(full)}?v=1`);
			release = await hold(page, '**/train/session/*/__data.json*');
			await card.click();
			await expect(card).toHaveAttribute('aria-busy', 'true');
			await auditBothThemes(page, testInfo, 'history-pending');
			release();
			await expect(page.getByTestId('older-version')).toContainText('Version 1 of your plan');
			await expectReadable(page);
		});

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
			await expect(error).toContainText('Something went wrong');
			await expectReadable(page);
			await auditBothThemes(page, testInfo, 'session-error');

			await page.unrouteAll({ behavior: 'ignoreErrors' });
			await error.getByRole('button', { name: 'Try again' }).click();
			await expect(page.getByTestId('session-detail')).toBeVisible();
			await expectReadable(page);
		});
	});

	test.describe('offline', () => {
		test.use({ serviceWorkers: 'block' });

		test('opening a session offline shows the designed offline state, never a 500', async ({
			page,
			context
		}, testInfo) => {
			await gotoHydrated(page, '/train');
			await context.setOffline(true);
			await cards(page).first().click();
			await expect(page.getByTestId('offline-state')).toBeVisible();
			await expect(page.locator('body')).not.toContainText(/internal error/i);
			await expectReadable(page);
			await auditBothThemes(page, testInfo, 'offline');
			await context.setOffline(false);
		});
	});

	test.describe('Changes, changed twice', () => {
		test.beforeEach(async ({ request }) => {
			const full = titled('Full body').lineage;
			await moveThroughAction(request, full, addDays(seeded.weekStart, 2), 1);
			await moveThroughAction(request, full, addDays(seeded.weekStart, 4), 2);
		});

		const MOVED = 'Moved Full body from Mon to Wed';
		/** The change's title, by its version. */
		const titleOf = (n: number) => (n === 1 ? 'Plan created' : MOVED);

		test('the list sits in its column, the change picked beside it, which stays in the URL', async ({
			page
		}, testInfo) => {
			const errors = trackConsoleErrors(page);
			await gotoHydrated(page, '/train/history');
			await expectMainCentred(page, await tokenPx(page, '--content-wide'));
			// No change picked: its column is empty (Paper).
			await expect(page.getByTestId('version-detail')).toHaveCount(0);
			expect((await boxOf(list(page))).width).toBeLessThanOrEqual(
				(await tokenPx(page, '--content-list')) + 1
			);
			const before = await boxOf(list(page));

			// Picking a line keeps the list where it was, the line marked as the page shown.
			for (const n of [2, 1]) {
				await versionLink(page, n).click();
				await expect(page).toHaveURL(new RegExp(`/train/history/${n}$`));
				await expect(heading(page)).toHaveText(titleOf(n));
				await expect(versionLink(page, n)).toHaveAttribute('aria-current', 'page');
				await expect(
					page.getByTestId('version-link').and(page.locator('[aria-current]'))
				).toHaveCount(1);
				const after = await boxOf(list(page));
				for (const key of ['x', 'y', 'width'] as const) {
					expect(Math.abs(after[key] - before[key]), `the list's ${key} stays`).toBeLessThanOrEqual(
						1
					);
				}
				await expectRightOf(page.getByTestId('version-detail'), list(page));
				await expectHairlineColumn(page);
			}
			await expect(page.getByTestId('older-version')).toBeVisible();

			// Back, forward and reload keep the change picked.
			await page.goBack();
			await expect(page).toHaveURL(/\/train\/history\/2$/);
			await expect(heading(page)).toHaveText(MOVED);
			await expect(versionLink(page, 2)).toHaveAttribute('aria-current', 'page');
			await page.goForward();
			await expect(heading(page)).toHaveText('Plan created');
			await page.reload();
			await page.waitForLoadState('networkidle');
			await expect(heading(page)).toHaveText('Plan created');
			await expect(versionLink(page, 1)).toHaveAttribute('aria-current', 'page');
			await expect(versions(page)).toHaveCount(3);

			// From the keyboard: Tab reaches the next version, with a focus ring, and Enter opens it.
			await versionLink(page, 3).focus();
			await page.keyboard.press('Tab');
			const link = versionLink(page, 2);
			await expect(link).toBeFocused();
			expect(await link.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
			expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
			await page.keyboard.press('Enter');
			await expect(heading(page)).toHaveText(MOVED);
			await expectRightOf(page.getByTestId('version-detail'), list(page));

			// The × closes the change: the list alone again, where it was.
			await page.getByTestId('close-change').click();
			await expect(page).toHaveURL(/\/train\/history$/);
			await expect(page.getByTestId('version-detail')).toHaveCount(0);
			await page.goBack();
			await expect(heading(page)).toHaveText(MOVED);

			for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
				await page.setViewportSize({ width, height: 900 });
				await expectNoSideScroll(page);
			}
			// Below 1024 px the change stands alone, as on a phone.
			await expect(list(page)).toBeHidden();
			await page.setViewportSize(DESKTOP.viewport);
			await auditBothThemes(page, testInfo, 'history');
			expect(errors).toEqual([]);
		});
	});

	test('with only version 1, ‘no changes yet’ sits under the list, in its column', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, '/train/history');
		const empty = page.getByTestId('history-empty');
		await expect(empty).toContainText('Every move, swap and skip is kept here');
		await expect(versions(page)).toHaveCount(1);
		await expectBelow(empty, list(page));
		expect(Math.abs((await boxOf(empty)).x - (await boxOf(list(page))).x)).toBeLessThanOrEqual(1);
		await expectMainCentred(page, await tokenPx(page, '--content-wide'));
		await expectNoSideScroll(page);
		await auditBothThemes(page, testInfo, 'history-empty');
	});

	test.describe('22 versions', () => {
		// page.route never sees a request from a page the service worker controls on WebKit.
		test.use({ serviceWorkers: 'block' });

		test.beforeEach(async ({ request }) => {
			const full = titled('Full body').lineage;
			for (let n = 1; n <= 21; n++) {
				await moveThroughAction(
					request,
					full,
					n % 2 ? addDays(seeded.weekStart, 2) : seeded.weekStart,
					n
				);
			}
		});

		test.afterEach(async ({ page }) => {
			await page.unrouteAll({ behavior: 'ignoreErrors' });
		});

		/** 'Show older changes': the route's load for the next page, ?before=<cursor>. */
		const isOlder = (url: URL) =>
			url.pathname === '/train/history/__data.json' && url.searchParams.has('before');

		test('older versions load in place, and picking one keeps them; a failure says so under the list', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, '/train/history/22');
			await expect(versions(page)).toHaveCount(20);
			const older = page.getByTestId('show-older');
			await expectBelow(older, versions(page).last());

			// The load's own soft failure, once: a 200 whose page data is { state: 'error' }, as
			// when the database read fails (devalue's flattened form, in place of the real node's).
			await page.route(
				isOlder,
				async (route) => {
					const response = await route.fetch();
					const body = (await response.json()) as { nodes: { data: unknown }[] };
					body.nodes.at(-1)!.data = [{ state: 1 }, 'error'];
					await route.fulfill({ response, json: body });
				},
				{ times: 1 }
			);
			await older.click();
			const failed = page.getByTestId('older-failed');
			await expect(failed).toContainText('Couldn’t load older changes');
			const [box, column] = [await boxOf(failed), await boxOf(list(page))];
			expect(box.x + box.width, 'inside the list’s column').toBeLessThanOrEqual(
				column.x + column.width + 1
			);
			await expectBelow(failed, older);
			await expectNoSideScroll(page);
			await auditBothThemes(page, testInfo, 'older-failed');

			await failed.getByRole('button', { name: 'Try again' }).click();
			await expect(versions(page)).toHaveCount(22);
			await expect(failed).toHaveCount(0);
			await expect(versionLink(page, 22)).toHaveAttribute('aria-current', 'page');

			// Version 1, from the page loaded in place: the list keeps every page.
			await versionLink(page, 1).click();
			await expect(heading(page)).toHaveText('Plan created');
			await expect(versions(page)).toHaveCount(22);
			await expect(versionLink(page, 1)).toHaveAttribute('aria-current', 'page');
			await page.goBack();
			await expect(versionLink(page, 22)).toHaveAttribute('aria-current', 'page');
			await expect(versions(page)).toHaveCount(22);
			await page.goForward();
			await expect(heading(page)).toHaveText('Plan created');
			await expect(versions(page)).toHaveCount(22);
		});
	});
});
