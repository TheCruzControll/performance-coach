/**
 * Progress → Reviews (src/routes/(app)/progress/reviews/[[key]]): reviews write themselves, so on
 * week-complete the first load writes the week's review (once: a second load writes nothing) and
 * lists it, and its planned against completed, adherence and trend words equal the SQL oracle and
 * the stored snapshot, with or without JavaScript. With `pc-test-fail=reviews-write` the write
 * fails and the due week is a row that writes when tapped; its states: pending (aria-busy, a
 * second tap posts nothing: one row), refused (not ready, with the date), a 500 with Try again that
 * recovers, and offline (disabled). A week still running is the list's note, not a row
 * (week-almost-complete). The empty list (no program), a bad key (404), a failed load with Try
 * again, the designed offline state, the desktop list column at spec 12.3's positions, axe in both
 * themes and the screens at 393 × 659 and 1440 × 900.
 *
 * Each load writes the block's review (when due) and at most one week (review-support's
 * weeksWrittenAfter). On a Sunday every session of this week is logged, so the first load writes
 * this week's review and the block's, and last week is a 'Not reviewed' row until the next load
 * that succeeds (a reload, the redirect after a tap) writes it; on any other day the first load
 * writes last week's. The tests count the loads they make and read the shape that count leaves.
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import { BELOW_DESKTOP_WIDTH, DESKTOP, DESKTOP_WIDTHS, boxOf, expectNoSideScroll } from './desktop';
import { adherence } from './oracles/general';
import { weeklyReviews } from './oracles/reviews';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	dueWeek,
	isSunday,
	query,
	resetReviews,
	reviewRowsAfter,
	seedReview,
	weeksWrittenAfter,
	type SeededReview
} from './review-support';
import { captureScreen, gotoHydrated, ORIGIN } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const LIST = '/progress/reviews';
const NOT_REVIEWABLE =
	'Your review is ready after Sunday, or once every session is done or skipped';
/** The note's first sentence, while this week has no review and is not due. */
const THIS_WEEK_NOTE =
	'This week’s review will be ready on Sunday, or as soon as every session is done or skipped';

const weekOf = (seeded: SeededReview) =>
	seeded.review.kind === 'weekly' ? seeded.review.weekStartsOn : '';
/** The row that writes a week's review when tapped (the list has no Create button). */
const createFor = (page: Page, week: string) =>
	page.locator(`[data-testid="review-create"]:has(input[value="${week}"])`);
const createButton = (page: Page, week: string) => createFor(page, week).getByRole('button');
/** A written week's row. */
const rowOf = (page: Page, week: string) =>
	page.locator(`[data-key="w-${week}"] [data-testid="review-row"]`);
/** Every review the loads write (a Sunday's second load, a weekday's first): the list once settled. */
const SETTLED = 2;
const writtenRows = (seeded: SeededReview) => reviewRowsAfter(seeded, SETTLED);
/** This week's Monday and last week's (the week seeded to review). */
const weeksOf = (seeded: SeededReview) => [seeded.weekStart, weekOf(seeded)];
/** After `loads` successful loads, each week is stored once if the loads wrote it, else not at all. */
async function expectStored(seeded: SeededReview, loads: number) {
	const written = weeksWrittenAfter(seeded, loads);
	for (const week of weeksOf(seeded)) {
		expect(await weeklyReviews(week), `${week} after ${loads} load(s)`).toHaveLength(
			written.includes(week) ? 1 : 0
		);
	}
}
/**
 * Last week's review after `loads` successful loads: written already (read its row), or, on a
 * Sunday's first load, a 'Not reviewed' row that writes when tapped and opens it. So what follows
 * reads the week seeded to review, whichever load wrote it.
 */
async function openLastWeek(page: Page, seeded: SeededReview, loads: number) {
	const week = weekOf(seeded);
	if (weeksWrittenAfter(seeded, loads).includes(week)) {
		await expect(createFor(page, week)).toHaveCount(0);
		await expect(rowOf(page, week)).toHaveCount(1);
		return;
	}
	await expect(createFor(page, week)).toHaveAttribute('data-state', 'not_reviewed');
	await createButton(page, week).click();
	await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
	expect(await weeklyReviews(week), 'tapped once').toHaveLength(1);
}
/** The write's POST, from the list (?/create). */
const isCreate = (url: URL) => url.pathname === LIST && url.search === '?/create';

/** TEST ONLY: while it is set, the creates a load asks for fail (recorded), so the due week is a row. */
const failWrites = (context: BrowserContext) =>
	context.addCookies([{ name: 'pc-test-fail', value: 'reviews-write', url: ORIGIN }]);
const stopFailingWrites = (context: BrowserContext) =>
	context.clearCookies({ name: 'pc-test-fail' });

interface StoredFinding {
	id: string;
	section: string;
	metricId: string | null;
	verdict: { words: string };
	/** A trend's first figure is its change: signed value, unsigned words ('9.5 kg'). */
	figures: { value: number | null; words: string }[];
}

/** The live review's stored summary and snapshot (adherence and findings), read in SQL. */
async function storedReview(week: string) {
	const [row] = await query<{
		summary: string;
		snapshot: { adherence: { pct: number | null }; brief: { findings: StoredFinding[] } };
	}>(
		`select summary, snapshot from weekly_reviews
		where week_starts_on = $1::date and superseded_at is null`,
		[week]
	);
	return row!;
}

/**
 * Adherence on the review (the page it is on), then planned against completed on its Sessions page
 * and the trends on its Trends page, equal the oracle and the snapshot. `open` visits a part's
 * address (hydrated, or as the server sent it).
 */
async function expectFigures(
	page: Page,
	seeded: SeededReview,
	open: (path: string) => Promise<unknown>
) {
	const week = weekOf(seeded);
	const [oracle] = await adherence(week, addDays(week, 6), seeded.today);
	const stored = await storedReview(week);
	expect(oracle, 'the week plans sessions').toBeDefined();
	await expect(page.getByTestId('review-summary')).toHaveText(stored.summary);
	const pct = Number(await page.getByTestId('review-adherence').getAttribute('data-value'));
	expect(pct, 'adherence: the oracle').toBeCloseTo(oracle!.pct!, 1);
	expect(pct, 'adherence: the snapshot').toBeCloseTo(stored.snapshot.adherence.pct!, 1);

	// Planned, completed, skipped and missed are the Sessions page's rows.
	await open(`${LIST}/w-${week}?part=sessions`);
	for (const [label, value] of [
		['planned', oracle!.planned],
		['completed', oracle!.completed],
		['skipped', oracle!.skipped],
		['missed', oracle!.missed]
	] as const) {
		await expect(page.getByTestId(`review-count-${label}`), label).toHaveAttribute(
			'data-value',
			String(value)
		);
	}

	// Every trend the review stored, in its words, on the Trends page.
	await open(`${LIST}/w-${week}?part=trends`);
	const trends = stored.snapshot.brief.findings.filter(
		(f) => f.section === 'verdicts' && f.metricId !== null
	);
	expect(trends.length, 'the hard week has trends').toBeGreaterThan(0);
	await expect(page.getByTestId('review-trend')).toHaveCount(trends.length);
	for (const trend of trends) {
		const item = page.locator(`[data-testid="review-trend"][data-id="${trend.id}"]`);
		await expect(item.getByTestId('trend-words')).toContainText(trend.verdict.words);
		// The change in plain words, which way and how much: never '9.5 kg along the trend'.
		const change = trend.figures[0];
		if (change?.value)
			await expect(item.getByTestId('trend-words')).toContainText(
				`${change.value > 0 ? 'Up' : 'Down'} ${change.words} so far`
			);
		await expect(item.getByTestId('trend-words')).not.toContainText('along the trend');
		await expect(item.getByTestId('verdict')).toBeVisible();
	}
}

test.describe('week-complete', () => {
	let seeded: SeededReview;

	test.beforeAll(async ({ request }) => {
		seeded = await seedReview(request, 'week-complete');
	});

	test('no review yet: the designed empty list, the week to review, and a bad key is a 404', async ({
		page
	}) => {
		// The week is due, so the first load writes its review and lists it as a review: no Create,
		// no empty state. The second load writes the next week due: on a Sunday the first wrote this
		// week's with the block's and the second writes last week's; on any other day the first wrote
		// last week's and the second writes nothing.
		const week = weekOf(seeded);
		const due = dueWeek(seeded);
		const sunday = isSunday(seeded);
		await expectStored(seeded, 0);
		// Load 1.
		await gotoHydrated(page, LIST);
		await expect(page.getByTestId('review-row')).toHaveCount(reviewRowsAfter(seeded, 1));
		await expect(page.getByTestId('reviews-empty')).toHaveCount(0);
		await expect(createFor(page, week)).toHaveCount(sunday ? 1 : 0);
		await expect(page.getByTestId('reviews-failed')).toHaveCount(0);
		await expect(page.getByTestId('reviews-subline')).toHaveText(
			sunday ? 'Base is ready to read' : 'Last week is ready to read'
		);
		if (sunday) {
			await expect(page.locator('[data-key^="c-"] [data-testid="review-row"]')).toContainText(
				'Ready'
			);
			await expect(rowOf(page, due)).toHaveCount(1);
		} else {
			await expect(rowOf(page, due)).toContainText('Ready');
		}
		await expectStored(seeded, 1);
		// Load 2: nothing on a weekday, last week's on a Sunday (no row to tap now).
		await page.reload();
		await expect(page.getByTestId('review-row')).toHaveCount(reviewRowsAfter(seeded, 2));
		await expect(createFor(page, week)).toHaveCount(0);
		await expect(rowOf(page, week)).toHaveCount(1);
		await expectStored(seeded, 2);

		for (const key of ['w-not-a-week', `w-${addDays(weekOf(seeded), 1)}`, 'x-1']) {
			const response = await page.goto(`${LIST}/${key}`);
			expect(response?.status(), key).toBe(404);
			await expect(page.getByTestId('error-view')).toHaveAttribute('data-kind', 'not-found');
		}
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('Create is busy while it posts, a second tap posts nothing, and it opens the review', async ({
			page,
			context,
			request
		}) => {
			// A week not written yet: seeded again, and its write fails when the list loads.
			seeded = await seedReview(request, 'week-complete');
			const week = dueWeek(seeded);
			await failWrites(context);
			await gotoHydrated(page, LIST);
			await stopFailingWrites(context);
			const row = createFor(page, week);
			await expect(row).toHaveAttribute('data-state', 'due');
			await expect(page.getByTestId('review-row')).toHaveCount(0);
			expect(await weeklyReviews(week)).toHaveLength(0);

			let posts = 0;
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(isCreate, async (route) => {
				posts += 1;
				await held;
				await route.continue();
			});
			const button = createButton(page, week);
			// A week from the year before names its year ('Week of 29 December 2025').
			await expect(button).toHaveAccessibleName(/^Week of \d+ \w+( \d{4})?, Not written yet$/);
			await button.click();
			await expect(button).toHaveAttribute('aria-busy', 'true');
			await expect(button).toBeDisabled();
			await expect(button).toContainText('Writing…');
			// A second tap, and a second submit of the form itself, post nothing.
			await button.dispatchEvent('click');
			await row.evaluate((form: HTMLFormElement) => form.requestSubmit());
			release();

			await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
			await expect(page.getByRole('heading', { level: 2, name: /^Week of / })).toBeVisible();
			expect(posts).toBe(1);
			const rows = await weeklyReviews(week);
			expect(rows.filter((r) => r.live)).toHaveLength(1);
			expect(rows).toHaveLength(1);
			// The list now holds it, shown beside (or above) the review.
			await expect(rowOf(page, week)).toBeAttached();
			// The tap wrote the due week in place of the load that failed; the load after its redirect
			// was the next one, which writes the block's review and, on a Sunday, last week's. Nothing
			// is left to tap: what follows reads last week's review, written once.
			await expectStored(seeded, 2);
			await openLastWeek(page, seeded, 2);
		});
	});

	test('the review’s planned against completed, adherence and trends equal the oracle and the snapshot', async ({
		page
	}) => {
		await gotoHydrated(page, `${LIST}/w-${weekOf(seeded)}`);
		await expect(page.getByTestId('review-write-up')).toBeAttached();
		await expectFigures(page, seeded, (path) => gotoHydrated(page, path));
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('the server renders the summary, the figures and the verdict words', async ({ page }) => {
			await page.goto(`${LIST}/w-${weekOf(seeded)}`);
			await expectFigures(page, seeded, (path) => page.goto(path));
		});
	});

	test('a failed load shows Retry inside the screen, and Retry recovers', async ({
		page,
		context
	}) => {
		await context.addCookies([{ name: 'pc-test-fail', value: 'reviews', url: ORIGIN }]);
		await gotoHydrated(page, LIST);
		const failed = page.getByTestId('reviews-failed');
		await expect(failed).toContainText('Your reviews didn’t load');
		await expect(failed).toContainText('Your training is safe. Try again in a moment.');
		await expect(page.getByTestId('error-view')).toHaveCount(0);
		await expect(page.getByTestId('back-to-progress')).toBeVisible();
		await auditBothThemes(page, 'Reviews, not loaded');

		// Still failing: the button stays where the focus is (enabled, busy while it works), so a
		// keyboard user presses it again from the same place.
		const retry = failed.getByRole('button', { name: 'Try again' });
		await retry.focus();
		const again = page.waitForResponse((r) => r.url().includes('__data.json'));
		await page.keyboard.press('Enter');
		await again;
		await expect(retry).toBeFocused();
		await expect(retry).toBeEnabled();
		await expect(failed).toBeVisible();

		// It loads: the failed state is gone and the focus goes to the title, not the page.
		await context.clearCookies({ name: 'pc-test-fail' });
		await retry.focus();
		await page.keyboard.press('Enter');
		await expect(failed).toHaveCount(0);
		await expect(page.getByRole('heading', { level: 1, name: 'Reviews' })).toBeFocused();
		await expect(page.getByTestId('review-row')).toHaveCount(writtenRows(seeded));
	});

	test('offline: Create is disabled, and a client navigation here is the designed offline state', async ({
		page,
		context,
		browserName,
		request
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		// A week not written yet, so its row is on the list.
		seeded = await seedReview(request, 'week-complete');
		await failWrites(context);
		await gotoHydrated(page, LIST);
		await stopFailingWrites(context);
		// Going offline while the service worker installs would fail its install, and no worker
		// would control /progress below: let it take control first.
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		const create = page.getByTestId('review-create').first();
		await expect(create).toBeVisible();
		await context.setOffline(true);
		await expect(create.getByRole('button')).toBeDisabled();
		await expect(create.getByTestId('create-offline')).toHaveText('Offline');
		await context.setOffline(false);
		await expect(create.getByRole('button')).toBeEnabled();

		// A load writes it (the write no longer fails); then Progress's Reviews row opens it.
		await gotoHydrated(page, LIST);
		await expect(createFor(page, dueWeek(seeded))).toHaveCount(0);
		// That load was the first that succeeded: on a Sunday last week is still a row that writes
		// when tapped.
		await openLastWeek(page, seeded, 1);
		await gotoHydrated(page, '/progress');
		// When the list also wrote the block's review (the last week of a block, a Sunday), Progress
		// offers it once, as the whole screen (v2/17h): Later leaves the home, whose row this test is
		// about. Read from the screen, not from the weekday, and waited out (the home is back, its row
		// drawn) before the device goes offline, so the post does not race the network going away.
		const ready = page.getByTestId('review-ready');
		const row = page.getByTestId('reviews-row');
		await expect(ready.or(row)).toBeVisible();
		if (await ready.isVisible()) {
			await page.getByTestId('review-ready-later').click();
			await expect(ready).toHaveCount(0);
		}
		await expect(row).toBeVisible();
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		await context.setOffline(true);
		// Progress's Reviews row opens the review to read (spec v2/14 4.4): the week's, or, on a
		// Sunday, the block's, whose last week is this one and whose review the list wrote too. Either
		// is this route, so either is a client navigation here.
		const review = isSunday(seeded) ? new RegExp(`^${LIST}/c-`) : `${LIST}/w-${weekOf(seeded)}`;
		await expect(page.getByTestId('reviews-row')).toHaveAttribute('href', review);
		await page.getByTestId('reviews-row').click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/[cw]-`));
		await expect(page.getByTestId('offline-state')).toBeVisible();
		await expect(page.locator('body')).not.toContainText(/500|internal error/i);
		await context.setOffline(false);
	});

	test('on a phone: the review alone, back to the list; axe is clean and the screen is captured', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, `${LIST}/w-${weekOf(seeded)}`);
		await expect(page.getByTestId('weekly-review')).toBeVisible();
		await expect(page.getByTestId('reviews-list')).toBeHidden();
		await expect(page.getByTestId('review-row').first()).toBeHidden();
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Weekly review');
		await captureScreen(page, testInfo, 'reviews-phone');

		await page.getByTestId('back-to-reviews').click();
		await expect(page).toHaveURL(new RegExp(`${LIST}$`));
		await expect(page.getByTestId('reviews-list')).toBeVisible();
		await expect(page.getByTestId('review-row')).toHaveCount(writtenRows(seeded));
		await expect(page.getByTestId('review-row').first()).toBeVisible();
		await expect(page.getByRole('heading', { level: 1, name: 'Reviews' })).toBeVisible();
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Reviews list');
	});

	// Spec v2/17 6.1: the title, a statement, the coach's words and the facts as rows, top to bottom.
	for (const [width, height] of [
		[393, 659],
		[320, 640]
	] as const) {
		test(`on a phone ${width} wide the review reads top to bottom: title, statement, reading, facts`, async ({
			page
		}) => {
			await page.setViewportSize({ width, height });
			const week = weekOf(seeded);
			await gotoHydrated(page, `${LIST}/w-${week}`);
			const [oracle] = await adherence(week, addDays(week, 6), seeded.today);
			const stored = await storedReview(week);

			const title = page.getByRole('heading', { level: 2, name: /^Week of / });
			const [top, statement, reading, facts] = [
				title,
				page.getByTestId('review-statement'),
				page.getByTestId('review-write-up'),
				page.getByTestId('review-facts')
			];
			for (const part of [top, statement, reading, facts]) await expect(part).toBeVisible();
			const boxes = await Promise.all([top, statement, reading, facts].map((part) => boxOf(part)));
			// Each part starts below the one before it (a row of the title and the way back is first).
			for (const [above, below] of [
				[0, 1],
				[1, 2],
				[2, 3]
			] as const)
				expect(boxes[below]!.y, `part ${below} below part ${above}`).toBeGreaterThanOrEqual(
					boxes[above]!.y + boxes[above]!.height - 1
				);
			// The back link is on the same line as the title, before it.
			const back = await boxOf(page.getByTestId('back-to-reviews'));
			expect(back.x).toBeLessThan(boxes[0]!.x);
			expect(
				Math.abs(back.y + back.height / 2 - (boxes[0]!.y + boxes[0]!.height / 2))
			).toBeLessThan(boxes[0]!.height);

			// What the week came to is a paragraph, not a heading, and the stored summary stays its
			// description for assistive technology.
			await expect(statement).not.toHaveText('');
			expect(await statement.evaluate((el) => el.tagName)).toBe('P');
			await expect(page.getByTestId('weekly-review')).toHaveAttribute(
				'aria-describedby',
				'review-summary'
			);
			await expect(page.getByTestId('review-summary')).toHaveText(stored.summary);

			// The facts: Sessions says its counts and, to a screen reader, its percentage.
			await expect(page.getByTestId('review-adherence')).toContainText(
				`${oracle!.completed} of ${oracle!.planned}`
			);
			await expect(page.getByTestId('review-adherence')).toContainText('%');
			await expect(page.getByTestId('review-records')).toContainText('Records');
			// A hairline under every row of the list but its last.
			const lines = await facts
				.locator(':scope > li > *')
				.evaluateAll((rows) => rows.map((row) => getComputedStyle(row).borderBottomColor));
			expect(lines.length).toBeGreaterThanOrEqual(2);
			for (const [at, colour] of lines.entries())
				expect(colour === 'rgba(0, 0, 0, 0)', `row ${at} of ${lines.length}`).toBe(
					at === lines.length - 1
				);
			await expect(page.getByTestId('review-discuss')).toBeVisible();
			await expectNoSideScroll(page);
		});
	}

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('the list beside the review, nothing scrolls sideways', async ({ page }, testInfo) => {
			await gotoHydrated(page, `${LIST}/w-${weekOf(seeded)}`);
			const list = await boxOf(page.getByRole('region', { name: 'Reviews' }));
			const review = await boxOf(page.getByTestId('weekly-review'));
			expect(Math.abs(list.y - review.y), 'one row').toBeLessThan(2);
			expect(review.x).toBeGreaterThan(list.x + list.width);
			await expect(rowOf(page, weekOf(seeded))).toHaveAttribute('aria-current', 'page');
			await expectNoSideScroll(page);
			await auditBothThemes(page, 'Weekly review, desktop');
			await captureScreen(page, testInfo, 'reviews-desktop');
		});

		// Spec v2/17 12.3, the list's half (the pane's rows are v2/17c's): x and y, relative to the
		// column's top and left, at 1440 × 900, ±2 px. The back link's 44 px box starts 37 px down, so
		// its text (22 px of it) starts at 48; the title 40 below that text, the subline 8 under the
		// title, the first row 32 under the subline.
		test('the list column: the back link, the title, the subline and the rows at Paper’s positions', async ({
			page
		}) => {
			await gotoHydrated(page, LIST);
			const main = await boxOf(page.locator('main#main'));
			const [link, title, subline, row] = await Promise.all([
				boxOf(page.getByTestId('back-to-progress')),
				boxOf(page.getByRole('heading', { level: 1, name: 'Reviews' })),
				boxOf(page.getByTestId('reviews-subline')),
				boxOf(page.getByTestId('review-row').first())
			]);
			const near = (actual: number, expected: number, what: string) =>
				expect(
					Math.abs(actual - expected),
					`${what}: ${actual} against ${expected}`
				).toBeLessThanOrEqual(2);
			near(link.y - main.y, 48 - 11, 'the back link’s box');
			near(title.y - main.y, 110, 'the title');
			near(subline.y - main.y, 162, 'the subline');
			near(row.y - main.y, 220, 'the first row');
			near(row.height, 60, 'a row');
			// One left edge for the link, the title, the subline and the rows; 400 wide.
			for (const box of [title, subline, row]) near(box.x, link.x, 'the list’s left edge');
			near(row.width, 400, 'the list column');
			// No pane, no hairline column text: the review's column is empty and starts 56 px on.
			const pane = await boxOf(page.locator('.pane'));
			near(pane.x - (row.x + row.width), 56, 'the gap to the review column');
			const hairline = await page
				.locator('.pane')
				.evaluate((el) => getComputedStyle(el).borderLeftWidth);
			expect(hairline).toBe('1px');
		});

		// Spec v2/17 12.3, the pane's half: x and y at 1440 × 900, ±2 px, relative to the column's
		// top and left. The title is the pane's first line, at 48; the statement's text 40 below
		// it (its box starts at the title's foot, the 40 being its padding), the reading 24 under
		// the statement, the first fact 32 under the reading.
		test('the review’s pane: the title, the statement, the reading and the first fact at Paper’s positions', async ({
			page
		}) => {
			await gotoHydrated(page, `${LIST}/w-${weekOf(seeded)}`);
			// Written, so the reading's height is final.
			await expect(page.getByTestId('review-write-up')).toHaveAttribute('data-state', 'written', {
				timeout: 30_000
			});
			const main = await boxOf(page.locator('main#main'));
			const [pane, label, statement, reading, fact] = await Promise.all([
				boxOf(page.locator('.pane')),
				boxOf(page.getByRole('heading', { level: 2, name: /^Week of / })),
				boxOf(page.getByTestId('review-statement')),
				boxOf(page.getByTestId('review-write-up')),
				boxOf(page.getByTestId('review-adherence'))
			]);
			const near = (actual: number, expected: number, what: string) =>
				expect(
					Math.abs(actual - expected),
					`${what}: ${actual} against ${expected}`
				).toBeLessThanOrEqual(2);
			near(label.y - main.y, 48, 'the title');
			near(statement.y - main.y + 40, 110, 'the statement’s text');
			// The statement's box ends 24 under its text; the reading follows it.
			near(reading.y - (statement.y + statement.height), 0, 'the reading under the statement');
			near(fact.y - (reading.y + reading.height), 32, 'the first fact under the reading');
			// One left edge, 56 px inside the hairline; the rows are the column's 520.
			for (const box of [label, statement, reading, fact])
				near(box.x - pane.x, 57, 'the left edge');
			near(fact.width, 520, 'the rows');
			expect(statement.width, 'the statement’s measure').toBeLessThanOrEqual(481);
			expect(reading.width, 'the reading’s measure').toBeLessThanOrEqual(481);
			// The way back is the list's own at a desk.
			await expect(page.getByTestId('back-to-reviews')).toBeHidden();
			await expectNoSideScroll(page);
		});

		test('nothing scrolls sideways from 1024 px to 1920 px, nor at 1023', async ({ page }) => {
			for (const width of [BELOW_DESKTOP_WIDTH, ...DESKTOP_WIDTHS]) {
				await page.setViewportSize({ width, height: 900 });
				for (const path of [LIST, `${LIST}/w-${weekOf(seeded)}`]) {
					await gotoHydrated(page, path);
					await expectNoSideScroll(page);
				}
			}
		});
	});
});

test.describe('a create that fails', () => {
	let seeded: SeededReview;

	test.beforeEach(async ({ request }) => {
		// A week not written yet each time: seeded again, and the list's own write made to fail.
		seeded = await seedReview(request, 'week-complete');
	});

	// page.route sees requests from a page the service worker controls only when it is blocked.
	test.use({ serviceWorkers: 'block' });

	test('a 500 shows Retry, and Retry resends and opens the review', async ({ page, context }) => {
		const week = dueWeek(seeded);
		await failWrites(context);
		await gotoHydrated(page, LIST);
		await stopFailingWrites(context);
		await page.route(isCreate, (route) =>
			route.fulfill({ status: 500, contentType: 'application/json', body: '{"type":"error"}' })
		);
		await createButton(page, week).click();
		const failure = createFor(page, week).getByTestId('create-failed');
		await expect(failure).toContainText('Couldn’t write this review');
		await expect(failure).toHaveAttribute('role', 'alert');
		await expect(createButton(page, week)).toContainText('Try again');
		await expect(createButton(page, week)).toBeEnabled();
		await expect(page.getByTestId('error-view')).toHaveCount(0);
		expect(await weeklyReviews(week)).toHaveLength(0);
		await auditBothThemes(page, 'A review that did not write');

		await page.unrouteAll({ behavior: 'wait' });
		await createButton(page, week).click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
		expect(await weeklyReviews(week)).toHaveLength(1);
	});

	test('a refusal says when the week will be ready, and writes nothing', async ({
		page,
		context
	}) => {
		const week = dueWeek(seeded);
		await failWrites(context);
		await gotoHydrated(page, LIST);
		await stopFailingWrites(context);
		// The server's answer to a week that is not reviewable yet (SvelteKit's action response).
		const data = JSON.stringify([
			{ reason: 1, weekStartsOn: 2, ready: 3 },
			'not_reviewable',
			week,
			'Ready Wed 4 Nov'
		]);
		await page.route(isCreate, (route) =>
			route.fulfill({
				status: 200,
				contentType: 'application/json',
				body: JSON.stringify({ type: 'failure', status: 409, data })
			})
		);
		await createButton(page, week).click();
		await expect(createButton(page, week)).toContainText('Not ready');
		const refusal = createFor(page, week).getByTestId('create-refused');
		await expect(refusal).toHaveText(`${NOT_REVIEWABLE} · Ready Wed 4 Nov`);
		// Said aloud: it appears under a button that has just been disabled, with nothing focused.
		await expect(refusal).toHaveAttribute('role', 'status');
		await expect(page).toHaveURL(new RegExp(`${LIST}$`));
		expect(await weeklyReviews(week)).toHaveLength(0);
		await auditBothThemes(page, 'A review that is not ready');
	});

	test.describe('at a desk', () => {
		test.use({ ...DESKTOP });

		test('a keyboard write keeps the focus in the list, on the written week’s row', async ({
			page,
			context
		}) => {
			const week = dueWeek(seeded);
			await failWrites(context);
			await gotoHydrated(page, LIST);
			await stopFailingWrites(context);
			await createButton(page, week).focus();
			await page.keyboard.press('Enter');
			await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
			// The row was a button and is a link now; the navigation did not leave the focus on the page.
			await expect(rowOf(page, week)).toBeFocused();
			await expect(rowOf(page, week)).toHaveAttribute('aria-current', 'page');
		});
	});
});

test.describe('week-almost-complete', () => {
	let seeded: SeededReview;

	test.beforeAll(async ({ request }) => {
		seeded = await seedReview(request, 'week-almost-complete');
	});

	test.afterAll(async ({ request }) => {
		await resetReviews(request);
	});

	test('this week is not reviewable yet: Create says when it will be, and nothing is written', async ({
		page
	}) => {
		const thisWeek = seeded.weekStart;
		await gotoHydrated(page, LIST);
		await expect(page.locator(`[data-key="w-${thisWeek}"]`)).toHaveCount(0);
		await expect(createFor(page, thisWeek)).toHaveCount(0);
		// The block this week ends is still running: the note's second sentence says when it comes.
		const ends = new Date(`${addDays(thisWeek, 6)}T00:00:00Z`).toLocaleDateString('en-GB', {
			day: 'numeric',
			month: 'long',
			timeZone: 'UTC'
		});
		await expect(page.getByTestId('reviews-note')).toHaveText(
			`${THIS_WEEK_NOTE}. Base’s review comes when the block ends, on Sunday ${ends}`
		);
		expect(await weeklyReviews(thisWeek)).toHaveLength(0);
		await auditBothThemes(page, 'Reviews, this week running');
	});
});

test.describe('nothing to review yet', () => {
	test.beforeAll(async ({ request }) => {
		// No program and no review: nothing is due, so nothing is written.
		await resetReviews(request);
	});

	test('the empty list says when the first review comes, and nothing is offered to press', async ({
		page
	}) => {
		await gotoHydrated(page, LIST);
		await expect(page.getByTestId('reviews-empty')).toHaveText('No reviews yet');
		await expect(page.getByTestId('reviews')).toContainText(
			'I’ll write the first one on Sunday, or sooner if every session this week is done or skipped'
		);
		await expect(page.getByTestId('review-row')).toHaveCount(0);
		await expect(page.getByTestId('review-create')).toHaveCount(0);
		await expect(page.getByTestId('back-to-progress')).toBeVisible();
		await expect(page.getByRole('heading', { level: 1, name: 'Reviews' })).toBeAttached();
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'No reviews yet');
	});
});
