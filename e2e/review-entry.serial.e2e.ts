/**
 * A review to do on Today and Progress (m6 review-entry-points; Instrument v2, v2/06b, v2/17b):
 * when a week completes, Today's one line under the day reads 'Last week · Review ready' and opens
 * Progress → Reviews, which writes it on load (reviews write themselves); when a block completes,
 * the block is Today's day ('Done'), its button the review's create form, Review the block.
 * Progress's home writes the due review on load (v2/17h), so its Reviews row reads 'One to read' on
 * the first view; a finished block's review is the home's whole screen once on a device, until
 * Later or Read the review.
 *
 * - week-complete: Today's line, under the day, with Start still above the tab bar on a 393 × 659
 *   phone; it opens the reviews list, which has written the review and lists it, Ready. Once
 *   reviewed, no line. The list's row that writes a review whose write failed
 *   (`pc-test-fail=reviews-write`): pending (aria-busy, a second tap posts nothing: one row), a 500
 *   with Try again that recovers, offline (disabled, Chromium). On a Sunday the block's last week is
 *   done too and Today offers the block instead (block-end covers it), so these skip.
 * - block-end: Today's day is the block; Review the block creates and opens its review, and Today
 *   then leaves it to Progress, whose Overview reads 'See your review'. A 500 is the day's one
 *   red line, and its button reads Try again.
 * - A program that started this week, mid-week with sessions to come: no review on Today.
 * - Progress, a week: the home has written the review, and the Reviews row opens it; no full screen.
 * - Progress, a block (v2/17h): its review is the whole screen once (statement, lead, Read the
 *   review, Later, the tab bar kept), Later hides it on this device and lands on the home (with and
 *   without JavaScript; a failed post keeps it with one red line; offline Later is disabled), Read
 *   the review opens it and hides it after; at a desk it is one readable column.
 * - On a phone and in a desktop window: in the day's column, nothing scrolls sideways, axe clean
 *   in both themes, the screens captured; on Progress at a desk the Reviews row sits in the list's
 *   column, beside the home's lead (v2/14g).
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import {
	expect,
	test,
	type APIRequestContext,
	type BrowserContext,
	type Page
} from '@playwright/test';
import { weekdayOf } from '../src/lib/domain/calendar';
import { DESKTOP, boxOf, expectNoSideScroll } from './desktop';
import { cycleReviews, weeklyReviews } from './oracles/reviews';
import { seedProgram } from './program-support';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	query,
	resetReviews,
	seedReview,
	type ReviewScenario,
	type SeededReview
} from './review-support';
import { captureScreen, gotoHydrated, ORIGIN } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const LIST = '/progress/reviews';
const SUNDAY = 'On a Sunday the block’s last week is done too: Today offers the block instead';
const OVERVIEW = '/progress';
/** TEST ONLY: while it is set, the creates a reviews load asks for fail, so the due week is a row. */
const failWrites = (context: BrowserContext) =>
	context.addCookies([{ name: 'pc-test-fail', value: 'reviews-write', url: ORIGIN }]);

const weekOf = (seeded: SeededReview) =>
	seeded.review.kind === 'weekly' ? seeded.review.weekStartsOn : '';
const isSunday = (seeded: SeededReview) => weekdayOf(seeded.today) === 'sun';
const promptOf = (page: Page) => page.getByTestId('review-prompt');
/**
 * The reviews list's row that writes the seeded week's review, when its write failed: its form and
 * its submit (ReviewList). The list puts the cycle reviews before the weeks, so the row is found by
 * its week.
 */
const listCreate = (page: Page, seeded: SeededReview) =>
	page.locator(
		`[data-testid="review-create"]:has(input[name="weekStartsOn"][value="${weekOf(seeded)}"])`
	);
/** Progress's Reviews row (ProgressList): its answer and its link. */
const reviewsRow = (page: Page) => page.getByTestId('reviews-row');
const day = (page: Page) => page.getByTestId('today-day');
/** Today's one line for a week to review. */
const reviewLine = (page: Page) => page.locator('[data-testid="today-line"][data-kind="review"]');
/** Today's button for a block to review: its create form's submit. */
const reviewBlock = (page: Page) => day(page).getByTestId('review-block');
/** The write row's POST: the reviews screen's own action. */
const isCreate = (url: URL) => url.pathname === LIST && url.search === '?/create';
/** Review the block's POST from Today: the reviews screen's cycle action. */
const isCreateCycle = (url: URL) => url.pathname === LIST && url.search === '?/createCycle';
/** Today shows the plan, and so the prompt, only once onboarding is complete. */
const onboard = () => query('update athlete_profiles set onboarding_completed_at = now()');
/** Seed `scenario` (seedReview), with onboarding complete. */
async function seedOnboarded(request: APIRequestContext, scenario: ReviewScenario) {
	const seeded = await seedReview(request, scenario);
	await onboard();
	return seeded;
}

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

test.describe('week-complete, on Today', () => {
	let seeded: SeededReview;

	test.beforeAll(async ({ request }) => {
		seeded = await seedOnboarded(request, 'week-complete');
	});

	test('the week’s review is one line under the day, Start stays above the tab bar, and the line opens the list that creates it', async ({
		page
	}, testInfo) => {
		test.skip(isSunday(seeded), SUNDAY);
		// The phone's window (the iPhone 15 Pro's): with the prompt gone, Start clears the tab bar.
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, '/today');
		await expect(day(page)).toHaveAttribute('data-state', 'session');
		await expect(promptOf(page)).toHaveCount(0);
		const line = reviewLine(page);
		await expect(line).toHaveAccessibleName('Last week, Review ready');
		await expect(line).toContainText('Last week');
		await expect(line).toContainText('Review ready');
		await expect(line).toHaveAttribute('href', LIST);
		// Under the day, which stands at the column's foot, with its one Start.
		const [dayBox, lineBox] = [await boxOf(day(page)), await boxOf(line)];
		expect(lineBox.y).toBeGreaterThanOrEqual(dayBox.y + dayBox.height - 1);
		const start = day(page).getByTestId('start-workout');
		await expect(start).toHaveText('Start');
		const startBox = await boxOf(start);
		const tabBar = await boxOf(page.getByRole('navigation', { name: 'Primary' }));
		expect(startBox.y + startBox.height, 'Start ends at or above the tab bar').toBeLessThanOrEqual(
			tabBar.y
		);
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Today, a week to review');
		await captureScreen(page, testInfo, 'review-entry-today-phone');

		// The line opens the reviews list, which writes the week's review on load and lists it, ready
		// to read: no Create to press. The row opens it.
		expect(await weeklyReviews(weekOf(seeded))).toHaveLength(0);
		await line.click();
		await expect(page).toHaveURL(new RegExp(`${LIST}$`));
		const row = page.locator(`[data-key="w-${weekOf(seeded)}"] [data-testid="review-row"]`);
		await expect(row).toContainText('Ready');
		await expect(listCreate(page, seeded)).toHaveCount(0);
		expect(await weeklyReviews(weekOf(seeded))).toHaveLength(1);
		await row.click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/w-${weekOf(seeded)}$`));
		expect(await weeklyReviews(weekOf(seeded))).toHaveLength(1);

		// Reviewed: nothing on Today; Progress → Reviews lists it.
		await gotoHydrated(page, '/today');
		await expect(day(page)).toHaveAttribute('data-state', 'session');
		await expect(reviewLine(page)).toHaveCount(0);
		await expect(promptOf(page)).toHaveCount(0);
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('the line sits in the day’s column, under it, with nothing beside it', async ({
			page,
			request
		}, testInfo) => {
			// The phone's test above wrote the review: start again from none.
			seeded = await seedOnboarded(request, 'week-complete');
			test.skip(isSunday(seeded), SUNDAY);
			await gotoHydrated(page, '/today');
			const line = reviewLine(page);
			await expect(line).toBeVisible();
			const [dayBox, lineBox] = [await boxOf(day(page)), await boxOf(line)];
			expect(Math.abs(lineBox.x - dayBox.x), 'the day’s column').toBeLessThan(2);
			expect(lineBox.width, 'within the 560 px column').toBeLessThanOrEqual(561);
			expect(lineBox.y).toBeGreaterThanOrEqual(dayBox.y + dayBox.height - 1);
			// The goals and This week left Today's side column (v2/06a): nothing sits beside it.
			await expect(page.getByTestId('today-side')).toHaveCount(0);
			await expect(promptOf(page)).toHaveCount(0);
			await line.hover();
			await expectNoSideScroll(page);
			await auditBothThemes(page, 'Today, a week to review, desktop');
			await captureScreen(page, testInfo, 'review-entry-today-desktop');
		});
	});

	test('offline: the reviews list’s Create is disabled, with You’re offline', async ({
		page,
		context,
		browserName,
		request
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		seeded = await seedOnboarded(request, 'week-complete');
		test.skip(isSunday(seeded), SUNDAY);
		await failWrites(context);
		await gotoHydrated(page, LIST);
		// Going offline while the service worker installs would fail its install: let it take
		// control first.
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		await expect(listCreate(page, seeded).getByRole('button')).toBeEnabled();
		await context.setOffline(true);
		await expect(listCreate(page, seeded).getByRole('button')).toBeDisabled();
		await expect(listCreate(page, seeded).getByTestId('create-offline')).toHaveText('Offline');
		await context.setOffline(false);
		await expect(listCreate(page, seeded).getByRole('button')).toBeEnabled();
		expect(await weeklyReviews(weekOf(seeded))).toHaveLength(0);
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('a 500 shows Try again inside the list’s create row, and Try again resends and opens the review', async ({
			page,
			context
		}) => {
			test.skip(isSunday(seeded), SUNDAY);
			const week = weekOf(seeded);
			await failWrites(context);
			await gotoHydrated(page, LIST);
			await page.route(isCreate, (route) =>
				route.fulfill({ status: 500, contentType: 'application/json', body: '{"type":"error"}' })
			);
			await listCreate(page, seeded).getByRole('button').click();
			await expect(listCreate(page, seeded).getByTestId('create-failed')).toContainText(
				'Couldn’t write this review'
			);
			await expect(listCreate(page, seeded).getByRole('button')).toContainText('Try again');
			await expect(page.getByTestId('error-view')).toHaveCount(0);
			await expect(page).toHaveURL(new RegExp(`${LIST}$`));
			expect(await weeklyReviews(week)).toHaveLength(0);

			await page.unrouteAll({ behavior: 'wait' });
			await listCreate(page, seeded).getByRole('button').click();
			await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
			expect(await weeklyReviews(week)).toHaveLength(1);
		});

		test('the list’s Create is busy while it posts, a second tap posts nothing, it opens the review, and Progress then reads One to read', async ({
			page,
			context,
			request
		}) => {
			// The Try again test above wrote the review: start again from none.
			seeded = await seedOnboarded(request, 'week-complete');
			test.skip(isSunday(seeded), SUNDAY);
			const week = weekOf(seeded);
			await failWrites(context);
			await gotoHydrated(page, LIST);
			let posts = 0;
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(isCreate, async (route) => {
				posts += 1;
				await held;
				await route.continue();
			});
			const button = listCreate(page, seeded).getByRole('button');
			await button.click();
			await expect(button).toHaveAttribute('aria-busy', 'true');
			await expect(button).toBeDisabled();
			// A second tap, and a second submit of the form itself, post nothing.
			await button.dispatchEvent('click');
			await listCreate(page, seeded).evaluate((form: HTMLFormElement) => form.requestSubmit());
			release();

			await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
			await expect(page.getByRole('heading', { level: 2, name: /^Week of / })).toBeVisible();
			expect(posts).toBe(1);
			const rows = await weeklyReviews(week);
			expect(rows).toHaveLength(1);
			expect(rows.filter((r) => r.live)).toHaveLength(1);

			await gotoHydrated(page, OVERVIEW);
			await expect(reviewsRow(page)).toContainText('One to read');
			// Reviewed: Today shows no line for it.
			await gotoHydrated(page, '/today');
			await expect(reviewLine(page)).toHaveCount(0);
			await gotoHydrated(page, OVERVIEW);
			await reviewsRow(page).click();
			await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
		});
	});
});

test.describe('block-end, on Today', () => {
	let seeded: SeededReview;

	test.beforeAll(async ({ request }) => {
		seeded = await seedOnboarded(request, 'block-end');
	});

	test('the block is the day: Review the block creates and opens its review, then Today leaves it to Progress', async ({
		page
	}, testInfo) => {
		const target = seeded.review;
		if (target.kind !== 'cycle') throw new Error('block-end reviews a block');
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, '/today');
		await expect(day(page)).toHaveAttribute('data-state', 'block-end');
		await expect(promptOf(page)).toHaveCount(0);
		await expect(page.getByTestId('today-title')).toHaveText('Done');
		// The fixture's block: Base, four weeks.
		await expect(page.getByTestId('today-when')).toHaveText('Four weeks of Base');
		await expect(page.getByTestId('today-coach')).toHaveText(
			/^\s*Let’s look at what it built, then I’ll (set up \S.* with you|plan what comes next with you)\.\s*$/
		);
		await expect(reviewBlock(page)).toHaveText('Review the block');
		await expect(reviewBlock(page)).toHaveAccessibleName('Review the block');
		await expect(day(page).locator('input[name="blockLineage"]')).toHaveValue(
			target.blockLineageId
		);
		await expect(day(page).getByTestId('start-workout')).toHaveCount(0);
		// Its button above the tab bar on the phone.
		const button = await boxOf(reviewBlock(page));
		const tabBar = await boxOf(page.getByRole('navigation', { name: 'Primary' }));
		expect(button.y + button.height).toBeLessThanOrEqual(tabBar.y);
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Today, a block to review');
		await captureScreen(page, testInfo, 'review-entry-today-block-phone');

		await reviewBlock(page).click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/c-[0-9a-f-]{36}$`));
		const rows = await cycleReviews(target.blockLineageId);
		expect(rows.filter((r) => r.live)).toHaveLength(1);

		// Reviewed: no longer 'due', so Today's day is the plan's again, and Overview reads it.
		await gotoHydrated(page, '/today');
		await expect(day(page)).not.toHaveAttribute('data-state', 'block-end');
		await expect(reviewBlock(page)).toHaveCount(0);
		await gotoHydrated(page, OVERVIEW);
		await expect(reviewsRow(page)).toContainText('One to read');
		await expect(reviewsRow(page)).toHaveAttribute('href', `${LIST}/c-${rows[0]!.id}`);
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('the block’s day in the readable column, Review the block 260 px wide', async ({
			page,
			request
		}, testInfo) => {
			// The phone's test above wrote the review: start again from none.
			seeded = await seedOnboarded(request, 'block-end');
			await gotoHydrated(page, '/today');
			await expect(day(page)).toHaveAttribute('data-state', 'block-end');
			const [dayBox, button] = [await boxOf(day(page)), await boxOf(reviewBlock(page))];
			expect(dayBox.width).toBeLessThanOrEqual(561);
			expect(Math.abs(button.width - 260), 'Review the block, 260 px').toBeLessThanOrEqual(1);
			await reviewBlock(page).hover();
			await expectNoSideScroll(page);
			await auditBothThemes(page, 'Today, a block to review, desktop');
			await captureScreen(page, testInfo, 'review-entry-today-block-desktop');
		});
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('a 500 is the day’s one red line, and its button reads Try again', async ({
			page,
			request
		}) => {
			// The phone's test above wrote the review: start again from none.
			seeded = await seedOnboarded(request, 'block-end');
			const target = seeded.review;
			if (target.kind !== 'cycle') throw new Error('block-end reviews a block');
			await gotoHydrated(page, '/today');
			await expect(day(page)).toHaveAttribute('data-state', 'block-end');
			await page.route(isCreateCycle, (route) =>
				route.fulfill({ status: 500, contentType: 'application/json', body: '{"type":"error"}' })
			);
			await reviewBlock(page).click();
			const coach = page.getByTestId('today-coach');
			await expect(coach).toHaveText(
				'Couldn’t create this review. Your training is safe: try again.'
			);
			await expect(coach).toHaveAttribute('data-danger', 'true');
			await expect(coach).toHaveAttribute('role', 'status');
			await expect(reviewBlock(page)).toHaveText('Try again');
			await expect(page.getByTestId('error-view')).toHaveCount(0);
			await expect(page).toHaveURL(/\/today$/);
			const rows = await cycleReviews(target.blockLineageId);
			expect(rows.filter((r) => r.live)).toHaveLength(0);
		});
	});
});

/** P1 (ReviewReady): a finished block's review, Progress's whole screen once on a device. */
const ready = (page: Page) => page.getByTestId('review-ready');
const readyRead = (page: Page) => page.getByTestId('review-ready-read');
const readyLater = (page: Page) => page.getByTestId('review-ready-later');
/** The home's own boxes, none of which are drawn behind the whole screen. */
const homeBoxes = (page: Page) =>
	page.getByTestId('progress-lead').or(page.getByTestId('progress-list'));
/** Later's POST: the home's own action. */
const isLater = (url: URL) => url.pathname === '/progress' && url.search.includes('/later');

test.describe('block-end, on Progress', () => {
	let seeded: SeededReview;

	test.beforeAll(async ({ request }) => {
		seeded = await seedOnboarded(request, 'block-end');
	});

	/** The seeded block's lineage (a block-end review is the block's). */
	const lineage = () => {
		const target = seeded.review;
		if (target.kind !== 'cycle') throw new Error('block-end reviews a block');
		return target.blockLineageId;
	};

	test('a finished block’s review is Progress’s whole screen once, and Later hides it on this device', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, '/progress');
		// The home wrote the block's review on load; Today did not.
		const rows = await cycleReviews(lineage());
		expect(rows.filter((r) => r.live)).toHaveLength(1);
		await expect(ready(page)).toBeVisible();
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-ready', '');
		await expect(page.getByTestId('review-ready-statement')).toHaveText(
			'Base is finished. Your review is ready'
		);
		await expect(ready(page)).toContainText(
			/Four weeks(, \S+ of \S+ sessions?| of Base)\. Here’s what it built, and what I’d change for \S/
		);
		// The home's period line, list and rows are not drawn behind it; its page title is still there.
		await expect(homeBoxes(page)).toHaveCount(0);
		await expect(reviewsRow(page)).toHaveCount(0);
		await expect(page.getByTestId('progress-period')).toHaveCount(0);
		await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeAttached();
		// Two ways out, above the tab bar, which stays.
		const tabBar = page.getByRole('navigation', { name: 'Primary' });
		await expect(tabBar).toBeVisible();
		await expect(readyRead(page)).toHaveAccessibleName('Read the review');
		await expect(readyRead(page)).toHaveAttribute('href', `${LIST}/c-${rows[0]!.id}`);
		await expect(readyLater(page)).toHaveAccessibleName('Later');
		const [read, later, tabs] = [
			await boxOf(readyRead(page)),
			await boxOf(readyLater(page)),
			await boxOf(tabBar)
		];
		expect(read.y + read.height, 'Read the review above Later').toBeLessThanOrEqual(later.y);
		expect(later.y + later.height, 'Later above the tab bar').toBeLessThanOrEqual(tabs.y);
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Progress, a finished block’s review');
		await captureScreen(page, testInfo, 'review-entry-progress-ready-phone');

		// Later: this device has dealt with it, and the home is as it was.
		await readyLater(page).click();
		await expect(ready(page)).toHaveCount(0);
		await expect(page.getByTestId('progress-lead')).toBeVisible();
		await expect(page).toHaveURL(/\/progress$/);
		await expect(reviewsRow(page)).toContainText('One to read');
		await expect(reviewsRow(page)).toHaveAttribute('href', `${LIST}/c-${rows[0]!.id}`);
		await gotoHydrated(page, '/progress');
		await expect(page.getByTestId('progress-lead')).toBeVisible();
		await expect(ready(page)).toHaveCount(0);
		expect((await cycleReviews(lineage())).filter((r) => r.live)).toHaveLength(1);
	});

	test('Read the review opens it, and Progress is the home after it', async ({ page }) => {
		await gotoHydrated(page, '/progress');
		await expect(ready(page)).toBeVisible();
		const href = await readyRead(page).getAttribute('href');
		await readyRead(page).click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/c-[0-9a-f-]{36}$`));
		expect(page.url()).toContain(href!);
		await expect(page.getByTestId('cycle-review')).toBeVisible();
		await gotoHydrated(page, '/progress');
		await expect(page.getByTestId('progress-lead')).toBeVisible();
		await expect(ready(page)).toHaveCount(0);
		await expect(reviewsRow(page)).toContainText('One to read');
	});

	test('the screen shows again on a device that has not dealt with it: the cookie is per device', async ({
		page,
		context
	}) => {
		await gotoHydrated(page, '/progress');
		await readyLater(page).click();
		await expect(ready(page)).toHaveCount(0);
		await context.clearCookies({ name: 'pc-review-seen' });
		await gotoHydrated(page, '/progress');
		await expect(ready(page)).toBeVisible();
	});

	test('the full screen is never drawn beside a view: a view is its own page while the review waits', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress?view=strength');
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-page', 'view');
		await expect(ready(page)).toHaveCount(0);
		await expect(page.getByTestId('progress-screen')).not.toHaveAttribute('data-ready', '');
		// The home it came from still offers it.
		await gotoHydrated(page, '/progress');
		await expect(ready(page)).toBeVisible();
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('one readable column, Read the review 260 px wide, no list beside it', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, '/progress');
			await expect(ready(page)).toBeVisible();
			await expect(page.getByTestId('progress-screen')).not.toHaveAttribute('data-layout', 'split');
			await expect(homeBoxes(page)).toHaveCount(0);
			const [column, read] = [await boxOf(ready(page)), await boxOf(readyRead(page))];
			expect(column.width).toBeLessThanOrEqual(561);
			expect(Math.abs(read.width - 260), 'Read the review, 260 px').toBeLessThanOrEqual(1);
			await readyRead(page).hover();
			await expectNoSideScroll(page);
			await auditBothThemes(page, 'Progress, a finished block’s review, desktop');
			await captureScreen(page, testInfo, 'review-entry-progress-ready-desktop');
		});
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('Later posts and lands on the home, and the period is kept', async ({ page }) => {
			await page.goto('/progress?period=26w');
			await expect(ready(page)).toBeVisible();
			await readyLater(page).click();
			await expect(page).toHaveURL(/\/progress\?period=26w$/);
			await expect(page.getByTestId('progress-lead')).toBeVisible();
			await expect(ready(page)).toHaveCount(0);
		});
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('a Later that fails keeps the screen with one red line, and pressing it again hides the screen', async ({
			page
		}) => {
			await gotoHydrated(page, '/progress');
			await expect(ready(page)).toBeVisible();
			await page.route(isLater, (route) => route.abort());
			await readyLater(page).click();
			const failure = page.getByTestId('review-ready-failure');
			await expect(failure).toHaveText('Couldn’t save that. Try again.');
			await expect(failure).toHaveAttribute('role', 'alert');
			await expect(ready(page)).toBeVisible();
			await expect(page.getByTestId('error-view')).toHaveCount(0);
			await expect(readyLater(page)).toBeEnabled();

			await page.unrouteAll({ behavior: 'wait' });
			await readyLater(page).click();
			await expect(ready(page)).toHaveCount(0);
			await expect(page.getByTestId('progress-lead')).toBeVisible();
		});

		test('a Later in flight is busy and enabled, and a second press posts nothing', async ({
			page
		}) => {
			await gotoHydrated(page, '/progress');
			await expect(ready(page)).toBeVisible();
			let posts = 0;
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(isLater, async (route) => {
				posts += 1;
				await held;
				await route.continue();
			});
			await readyLater(page).click();
			await expect(readyLater(page)).toHaveAttribute('aria-busy', 'true');
			await expect(readyLater(page)).toBeEnabled();
			// A second press, and a second submit of the form itself, post nothing.
			await readyLater(page).dispatchEvent('click');
			await readyLater(page).evaluate((button) =>
				(button.closest('form') as HTMLFormElement).requestSubmit()
			);
			release();
			await expect(ready(page)).toHaveCount(0);
			await expect(page.getByTestId('progress-lead')).toBeVisible();
			expect(posts).toBe(1);
		});

		test('a failed Later says nothing once the device is offline, and says it again online', async ({
			page,
			context,
			browserName
		}) => {
			test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
			await gotoHydrated(page, '/progress');
			await expect(ready(page)).toBeVisible();
			await page.route(isLater, (route) => route.abort());
			await readyLater(page).click();
			const failure = page.getByTestId('review-ready-failure');
			await expect(failure).toBeVisible();
			// Offline is a disabled Later and no line (spec 10.1), even after a failed press.
			await context.setOffline(true);
			await expect(readyLater(page)).toBeDisabled();
			await expect(failure).toHaveCount(0);
			await context.setOffline(false);
			await expect(readyLater(page)).toBeEnabled();
			await expect(failure).toBeVisible();
		});
	});

	test('offline, Later is disabled and says nothing', async ({ page, context, browserName }) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		await gotoHydrated(page, '/progress');
		await expect(ready(page)).toBeVisible();
		// Going offline while the service worker installs would fail its install: let it take control.
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		await expect(readyLater(page)).toBeEnabled();
		await context.setOffline(true);
		await expect(readyLater(page)).toBeDisabled();
		await expect(page.getByRole('alert').filter({ hasText: 'Couldn’t save' })).toHaveCount(0);
		await context.setOffline(false);
		await expect(readyLater(page)).toBeEnabled();
	});
});

test('mid-week, with sessions to come in a program that started this week: no review on Today', async ({
	page,
	request
}) => {
	// The review fixture writes a complete training profile; the program then replaces its own.
	await seedReview(request, 'week-complete');
	await seedProgram(request, { fixture: 'today', start: 'this_week' });
	await onboard();
	await gotoHydrated(page, '/today');
	await expect(day(page)).toHaveAttribute('data-state', 'session');
	await expect(promptOf(page)).toHaveCount(0);
	await expect(reviewLine(page)).toHaveCount(0);
	await expect(page.getByTestId('review-block')).toHaveCount(0);
});

test.describe('week-complete, on Progress', () => {
	let seeded: SeededReview;

	test.beforeAll(async ({ request }) => {
		seeded = await seedOnboarded(request, 'week-complete');
	});

	test('the Reviews row says Ready to review, creates the review from the list, then reads One to read', async ({
		page
	}, testInfo) => {
		test.skip(isSunday(seeded), SUNDAY);
		await gotoHydrated(page, '/progress');
		// The home wrote the week's review on load (v2/17h), so the row reads One to read on the
		// first view; a week's review is never the whole screen.
		await expect(reviewsRow(page)).toContainText('One to read');
		await expect(reviewsRow(page)).toHaveAttribute('href', `${LIST}/w-${weekOf(seeded)}`);
		await expect(page.getByTestId('review-ready')).toHaveCount(0);
		await expect(page.getByTestId('progress-lead')).toBeVisible();
		expect(await weeklyReviews(weekOf(seeded))).toHaveLength(1);
		await auditBothThemes(page, 'Progress, a week to read');
		await captureScreen(page, testInfo, 'review-entry-progress-phone');

		// The list shows the same review, Ready; the home's row opens it.
		await gotoHydrated(page, LIST);
		await expect(listCreate(page, seeded)).toHaveCount(0);
		await expect(
			page
				.locator(`[data-key="w-${weekOf(seeded)}"] [data-testid="review-row"]`)
				.filter({ hasText: 'Ready' })
		).toBeVisible();
		await gotoHydrated(page, '/progress');
		await reviewsRow(page).click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/w-${weekOf(seeded)}$`));
		expect(await weeklyReviews(weekOf(seeded))).toHaveLength(1);
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('the Reviews row sits in the list’s column, beside the home’s lead, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			test.skip(isSunday(seeded), SUNDAY);
			await gotoHydrated(page, '/progress');
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-layout', 'split');
			const row = await boxOf(reviewsRow(page));
			const list = await boxOf(page.getByTestId('progress-list'));
			const lead = await boxOf(page.getByTestId('progress-lead'));
			expect(Math.abs(row.x - list.x), 'the row starts the list’s column').toBeLessThan(2);
			expect(row.x + row.width, 'the row ends in it').toBeLessThanOrEqual(list.x + list.width + 1);
			expect(lead.x, 'the lead is the column beside it').toBeGreaterThanOrEqual(
				list.x + list.width
			);
			await expectNoSideScroll(page);
			await auditBothThemes(page, 'Progress, a review to read, desktop');
			await captureScreen(page, testInfo, 'review-entry-progress-desktop');
		});
	});
});
