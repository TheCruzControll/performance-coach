/**
 * Progress → Strength (src/routes/(app)/progress, screens/strength.ts), one sentence, the lead
 * lift's estimated max as one line, the key lifts as rows, then Look closer and How it's worked
 * out, server-rendered from the strength service. On the twelve-weeks history each key lift's best
 * estimated 1RM, the weekly tonnage, the shown week's hard sets per muscle group, the RPE deviation
 * and the PRs equal the SQL oracles (e2e/oracles/), with and without JavaScript: each is read
 * through its kept hook, in its row or in the Look closer disclosure that holds it, opened first;
 * the deload week's range is its scaled one; a Look closer row opens and closes from the keyboard,
 * and one left open is not open on the next view (the rows are keyed by their own key, How it's
 * worked out by the view); the period
 * sheet's links (and without JavaScript the links under the period line) keep the view, and lifts
 * open their page; a first week is told
 * that it is under way, with the week so far; axe is clean in both themes on a phone, every
 * disclosure open, and in a desktop window, where the list sits beside the view (v2/14g), its
 * Strength row the page, and Tab goes period, the list, then the view's chart, rows, Look closer
 * and How.
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import { MUSCLE_GROUP_LABEL } from '../src/lib/domain/training/vocabulary';
import { shortDate } from '../src/lib/ui/program/words';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	resetAnalytics,
	seedAnalytics,
	type SeededAnalytics
} from './analytics-support';
import {
	BELOW_DESKTOP_WIDTH,
	DESKTOP,
	DESKTOP_WIDTHS,
	boxOf,
	expectMainCentred,
	expectNoSideScroll,
	tokenPx
} from './desktop';
import { bestE1rmBetween } from './oracles/exercise';
import { hardSetsByGroup, prRows, rpeSummary, weeklyTonnage } from './oracles/strength';
import { captureScreen, gotoHydrated } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const STRENGTH = '/progress?view=strength';
/** The period line at the top: a button that opens the period sheet. */
const periodLine = (page: Page) => page.getByTestId('progress-period');
/** A period's link in the period sheet, opened from the line (its code is fetched on the tap). */
async function periodLink(page: Page, name: string) {
	const sheet = page.getByTestId('period-sheet');
	await periodLine(page).click();
	await expect(sheet).toBeVisible();
	return sheet.getByRole('link', { name, exact: true });
}
/** Taps a period link without JavaScript: the five links under the period line. */
const tapPeriod = (page: Page, name: string) =>
	page
		.getByRole('navigation', { name: 'Period', exact: true })
		.getByRole('link', { name, exact: true })
		.click();
const valueOf = async (locator: Locator) => Number(await locator.getAttribute('data-value'));
const numberIn = async (locator: Locator) =>
	parseFloat((await locator.textContent())!.replace(/,/g, ''));
const tableRows = (frame: Locator) => frame.getByTestId('chart-table').locator('tbody tr');

/**
 * Opens a disclosure by its own summary, its first child (the table twins inside it are
 * disclosures with summaries of their own), unless it is open already.
 */
async function open(details: Locator) {
	if ((await details.getAttribute('open')) === null)
		await details.locator(':scope > summary').click();
	await expect(details).toHaveAttribute('open', '');
}
/** A Look closer row: muscle-groups, volume, effort, records, all-lifts. */
const openCloser = (page: Page, key: string) => open(page.getByTestId(`closer-${key}`));
/**
 * Follows the Strength view's "How it’s worked out" link to its page (v2/15a), over the period the
 * view shows, and waits for it to hydrate.
 */
async function gotoHow(page: Page) {
	const period = new URL(page.url()).searchParams.get('period');
	const link = page.getByTestId('how-worked-out');
	// The link leaves the default 12 weeks out of its address.
	const href = `/progress/strength/how${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the link keeps the period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('how-title')).toBeVisible();
	await page.waitForLoadState('networkidle');
}

/**
 * Follows How's "See the numbers" row to the Strength numbers page (v2/15b), over the period shown,
 * and waits for it to hydrate: the lift twins are on it.
 */
async function gotoNumbers(page: Page) {
	const period = new URL(page.url()).searchParams.get('period');
	const link = page.getByTestId('see-numbers');
	// The row leaves the default 12 weeks out of its address.
	const href = `/progress/strength/numbers${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the row keeps the period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('numbers-page')).toBeVisible();
	await page.waitForLoadState('networkidle');
}

/** Open Progress's home, then follow its Strength row (a client navigation). */
async function navigateToStrength(page: Page) {
	await gotoHydrated(page, '/progress');
	await page.getByTestId('row-strength').click();
	await expect(page).toHaveURL(/\/progress\?view=strength$/);
}

/** The period's complete weeks: `weeks` weeks ending the Sunday before this week. */
const periodOf = (seeded: SeededAnalytics, weeks: number) => ({
	from: addDays(seeded.weekStart, -7 * weeks),
	to: addDays(seeded.weekStart, -1)
});

const keyOf = (seeded: SeededAnalytics, id: string) =>
	Object.entries(seeded.exercises).find(([, exercise]) => exercise === id)![0];

/**
 * Each key lift's best estimated 1RM equals the oracle's over the period's complete weeks: the
 * first five are the screen's rows, a sixth sits under All lifts, each with its best-e1rm value.
 */
async function expectBestE1rms(page: Page, seeded: SeededAnalytics, weeks: number) {
	const { from, to } = periodOf(seeded, weeks);
	await expect(page.getByTestId('key-lift').first()).toBeVisible();
	const lifts = await page.getByTestId('key-lift').all();
	expect(lifts.length, 'key lifts are listed').toBeGreaterThan(0);
	expect(lifts.length).toBeLessThanOrEqual(6);
	for (const lift of lifts) {
		const key = keyOf(seeded, (await lift.getAttribute('data-exercise'))!);
		const best = await bestE1rmBetween(key, from, to);
		expect(await valueOf(lift.getByTestId('best-e1rm')), `${key} over ${weeks} weeks`).toBeCloseTo(
			best!,
			1
		);
	}
}

/**
 * The tonnage table twin, under Look closer → Weekly volume (opened first, unless the page has no
 * JavaScript: the twin is in the markup): the period's complete weeks, then this week so far.
 */
async function expectTonnage(page: Page, seeded: SeededAnalytics, weeks: number, reveal = true) {
	if (reveal) await openCloser(page, 'volume');
	const oracle = (await weeklyTonnage(seeded.today)).slice(-(weeks + 1));
	const rows = tableRows(page.getByTestId('chart-tonnage'));
	await expect(rows).toHaveCount(weeks + 1);
	await expect(rows.last()).toHaveAttribute('data-in-progress', 'true');
	for (const [i, week] of oracle.entries()) {
		const cell = rows.nth(i).locator('td').first();
		expect(await numberIn(cell), `tonnage, week of ${week.weekStart}`).toBeCloseTo(
			week.tonnageKg,
			-1
		);
	}
}

/** The shown (last complete) week's hard sets per group, under Look closer → Muscle groups. */
async function expectGroups(page: Page, seeded: SeededAnalytics, reveal = true) {
	if (reveal) await openCloser(page, 'muscle-groups');
	const week = addDays(seeded.weekStart, -7);
	const oracle = (await hardSetsByGroup(seeded.today)).filter((row) => row.weekStart === week);
	const rows = tableRows(page.getByTestId('chart-groups'));
	expect(await rows.count(), 'the major groups are judged').toBeGreaterThan(0);
	for (const row of await rows.all()) {
		const label = (await row.locator('th').textContent())!.trim();
		const group = Object.entries(MUSCLE_GROUP_LABEL).find(([, name]) => name === label)![0];
		const expected = oracle.find((o) => o.group === group)?.hardSets ?? 0;
		expect(await numberIn(row.locator('td').first()), `${label} hard sets`).toBeCloseTo(
			expected,
			1
		);
	}
}

/** Every Look closer row, open: what an audit reads with them shown (How is a page of its own). */
async function openEverything(page: Page) {
	for (const closer of await page.locator('[data-testid^="closer-"]').all()) await open(closer);
}

test.describe('twelve weeks', () => {
	let seeded: SeededAnalytics;

	test.beforeAll(async ({ request }) => {
		seeded = await seedAnalytics(request, 'twelve-weeks');
	});

	test('lifts, tonnage, muscle groups, RPE and PRs equal the oracles', async ({ page }) => {
		await navigateToStrength(page);
		const screen = page.getByTestId('progress-screen');
		await expect(screen).toHaveAttribute('data-view', 'strength');
		await expect(screen).toHaveAttribute('data-stage', 'history');
		await expect(page.getByTestId('progress-statement')).toBeVisible();

		await expectBestE1rms(page, seeded, 12);
		await expectTonnage(page, seeded, 12);
		await expectGroups(page, seeded);

		await openCloser(page, 'effort');
		const { from, to } = periodOf(seeded, 12);
		const rpe = await rpeSummary(from, to);
		expect(await valueOf(page.getByTestId('tile-rpe-deviation')), 'RPE deviation').toBeCloseTo(
			rpe.deviation!,
			1
		);
		expect(await valueOf(page.getByTestId('tile-avg-rpe')), 'average RPE').toBeCloseTo(
			rpe.meanRpe!,
			1
		);

		// Every record of the period and this week, against all earlier training.
		await openCloser(page, 'records');
		const records = [];
		for (const key of Object.keys(seeded.exercises))
			records.push(...(await prRows(key)).filter((pr) => pr.day >= from && pr.day <= seeded.today));
		const items = page.getByTestId('strength-pr');
		await expect(items).toHaveCount(Math.min(8, records.length));
		if (records.length > 8)
			await expect(page.getByTestId('strength-pr-total')).toContainText(`of ${records.length}`);
		const values = records.map((pr) => pr.value);
		for (const item of await items.all()) {
			const value = await valueOf(item);
			expect(
				values.some((v) => Math.abs(v - value) < 0.05),
				`PR ${value}`
			).toBe(true);
		}
		await expect(items.filter({ hasText: 'Estimated 1RM' }).first()).toContainText('Estimated');
	});

	test('the deload week’s range is the full range scaled by its volume', async ({ page }) => {
		await gotoHydrated(page, STRENGTH);
		await openCloser(page, 'muscle-groups');
		const range = async (week: string) => {
			const label = `Week of ${shortDate(week).split(' ').slice(1).join(' ')}`;
			const row = tableRows(page.getByTestId('range-weeks')).filter({
				has: page.locator('th', { hasText: new RegExp(`^${label}$`) })
			});
			await expect(row).toHaveCount(1);
			const text = (await row.locator('td').first().textContent())!;
			const [, low, high] = /([\d.]+)–([\d.]+) sets/.exec(text)!;
			return { row, low: Number(low), high: Number(high) };
		};
		// Weeks 4 and 8 of the history are deloads at 60 %; week 12 is a full week.
		const full = await range(addDays(seeded.weekStart, -7));
		const deload = await range(addDays(seeded.weekStart, -35));
		expect(deload.low).toBeCloseTo(full.low * 0.6, 1);
		expect(deload.high).toBeCloseTo(full.high * 0.6, 1);
		await expect(deload.row).toContainText('60 % volume');
		await expect(full.row).not.toContainText('% volume');
		// The shown week's range names its source beside the groups.
		await expect(page.getByTestId('strength-groups')).toContainText(
			'From the profile this block was planned with'
		);
	});

	test('a Look closer row opens and closes from the keyboard', async ({ page }) => {
		await gotoHydrated(page, STRENGTH);
		const volume = page.getByTestId('closer-volume');
		const summary = volume.locator(':scope > summary');
		await summary.focus();
		await expect(summary).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(volume).toHaveAttribute('open', '');
		await expect(page.getByTestId('tile-tonnage')).toBeVisible();
		await page.keyboard.press('Space');
		await expect(volume).not.toHaveAttribute('open', '');
	});

	test('a Look closer row left open is not open on the next view: each row is its own closer', async ({
		page
	}) => {
		await gotoHydrated(page, STRENGTH);
		const closers = page.locator('[data-testid^="closer-"]');
		const first = closers.first();
		const key = await first.getAttribute('data-testid');
		await open(first);
		// A link inside the app goes to Running without leaving the page, as the list beside a view
		// will (v2/14g): the same screen takes Running's data. A row kept by its place, not its key,
		// would keep the first row's `open` for Running's own first row.
		await page.evaluate(() => {
			const link = document.createElement('a');
			link.href = '/progress?view=running';
			link.textContent = 'Running';
			link.dataset.testid = 'to-running';
			document.querySelector('[data-testid="progress-screen"]')!.append(link);
		});
		await page.getByTestId('to-running').click();
		await expect(page).toHaveURL(/\/progress\?view=running$/);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'running');
		// The page was not loaded again: the link is still where it was put.
		await expect(page.getByTestId('to-running')).toHaveCount(1);
		await expect(page.getByTestId(key!)).toHaveCount(0);
		await expect(closers.first()).toBeVisible();
		await expect(page.locator('[data-testid^="closer-"][open]')).toHaveCount(0);
		// How it’s worked out is a link to the view's own page, which the same screen now points at.
		await expect(page.getByTestId('how-worked-out')).toHaveAttribute(
			'href',
			'/progress/running/how'
		);
	});

	test('a period link keeps the view, and a lift opens its page', async ({ page }) => {
		await gotoHydrated(page, STRENGTH);
		await (await periodLink(page, 'Last 4 weeks')).click();
		await expect(page).toHaveURL(/\/progress\?view=strength&period=4w$/);
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expectBestE1rms(page, seeded, 4);
		await expectTonnage(page, seeded, 4);

		await page.goBack();
		await expect(page).toHaveURL(/\/progress\?view=strength$/);
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expectTonnage(page, seeded, 12);

		// A lift's row is the link to its page.
		await page.getByTestId('key-lift').filter({ hasText: 'Back squat' }).first().click();
		await expect(page).toHaveURL(new RegExp(`/progress/exercises/${seeded.exercises.back_squat}$`));
		await expect(page.getByTestId('exercise-detail')).toBeVisible();
	});

	test('axe is clean in both themes, every disclosure open; the phone screen is captured, and 320 px fits', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, STRENGTH);
		await captureScreen(page, testInfo, 'progress-strength-phone');
		await openEverything(page);
		await auditBothThemes(page, 'Progress strength');
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);

		// Its How it’s worked out page, in both themes, and at 320 px.
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHow(page);
		await auditBothThemes(page, 'Progress strength, how it’s worked out');
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);

		// Its numbers page, the same.
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoNumbers(page);
		// Every twin open too: the tables are the page's body.
		for (const twin of await page.getByTestId('chart-table').all()) await open(twin);
		await auditBothThemes(page, 'Progress strength, as numbers');
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('beside the list, its Strength row the page: the lifts are rows, one under another, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, STRENGTH);
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-layout', 'split');
			await expectMainCentred(page, await tokenPx(page, '--content-profile'));
			const list = page.getByTestId('progress-list');
			const view = page.getByTestId('progress-view');
			await expect(list.getByTestId('row-strength')).toHaveAttribute('aria-current', 'page');
			await expect(list.locator('[aria-current="page"]')).toHaveCount(1);
			await expect(view).toHaveCSS('border-left-style', 'solid');
			// The list is the way between views here: the back link is a phone's.
			await expect(page.getByTestId('progress-back')).toBeHidden();
			await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
			const lifts = await page.getByTestId('key-lift').all();
			const [first, second] = [await boxOf(lifts[0]!), await boxOf(lifts[1]!)];
			expect(second.y, 'the second lift is under the first').toBeGreaterThanOrEqual(
				first.y + first.height - 1
			);
			for (const width of DESKTOP_WIDTHS) {
				await page.setViewportSize({ width, height: 900 });
				const [l, v] = [await boxOf(list), await boxOf(view)];
				expect(v.x, `${width} px: the view sits right of the list`).toBeGreaterThanOrEqual(
					l.x + l.width
				);
				await expectNoSideScroll(page);
			}
			// Just below a desk the view stands alone, its way back at the top, as on a phone.
			await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
			await expect(list).toBeHidden();
			await expect(page.getByTestId('progress-back')).toBeVisible();
			await expectNoSideScroll(page);
			await page.setViewportSize(DESKTOP.viewport);
			await auditBothThemes(page, 'Progress strength, desktop');
			await captureScreen(page, testInfo, 'progress-strength-desktop');
		});

		test('Tab goes from the period to the list, then the chart, the lifts, Look closer and How', async ({
			page
		}) => {
			await gotoHydrated(page, STRENGTH);
			await expect(
				page
					.getByTestId('progress-chart')
					.locator('[data-testid="line-chart"], [data-testid="bar-chart"]')
			).toBeVisible();
			const ids = (locator: Locator) =>
				locator.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid') ?? ''));
			const views = await ids(page.getByTestId('progress-views').locator('a'));
			const lifts = await ids(page.getByTestId('progress-rows').locator('a'));
			const closers = await ids(
				page.getByTestId('progress-look-closer').locator(':scope > details')
			);
			expect(lifts.length, 'the lifts are links').toBeGreaterThan(0);
			const order = [
				...views,
				'workout-history-row',
				'reviews-row',
				'chart',
				...lifts,
				...closers,
				'how-worked-out'
			];
			await periodLine(page).focus();
			const stops: string[] = [];
			for (let i = 0; i < order.length; i++) {
				await page.keyboard.press('Tab');
				stops.push(
					await page.evaluate(() => {
						const at = document.activeElement;
						if (at?.closest('[data-testid="progress-chart"]')) return 'chart';
						return at?.closest('[data-testid]')?.getAttribute('data-testid') ?? String(at?.tagName);
					})
				);
			}
			expect(stops).toEqual(order);
		});
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('the server renders the figures and the table twins hold the oracle values', async ({
			page
		}) => {
			await page.goto(STRENGTH);
			// The disclosures are closed, and their figures and twins are in the markup.
			await expectBestE1rms(page, seeded, 12);
			await expectTonnage(page, seeded, 12, false);
			await expectGroups(page, seeded, false);
			await expect(page.getByTestId('progress-chart').getByTestId('chart-no-js')).toHaveText(
				'Chart needs JavaScript'
			);
			await tapPeriod(page, 'Last 4 weeks');
			await expect(page).toHaveURL(/\/progress\?view=strength&period=4w$/);
			await expectTonnage(page, seeded, 4, false);
		});
	});
});

test.describe('a new lifter', () => {
	test.afterAll(async () => {
		await resetAnalytics();
	});

	test('in the first week: what appears and when, the week so far, and no chart', async ({
		page,
		request
	}) => {
		// The fixture logs the week up to yesterday, and on a Monday today's Strength A too.
		await seedAnalytics(request, 'first-week');
		await gotoHydrated(page, STRENGTH);
		await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'first_week');
		await expect(
			page.getByRole('heading', { name: 'Your first week of lifting is under way' })
		).toBeVisible();
		await expect(page.getByTestId('strength-intro')).toContainText('Here is the week so far.');
		// A week with sets has a count of hard sets, 0 or more, never "no data" (v2/14e review).
		await expect(page.getByTestId('row-hard-sets-so-far')).toHaveAttribute(
			'data-value',
			/^\d+(\.\d+)?$/
		);
		// The week so far is said under the volume figures, in Look closer → Weekly volume.
		await openCloser(page, 'volume');
		await expect(page.getByTestId('tile-tonnage').getByTestId('so-far')).toContainText(
			'This week so far:'
		);
		await auditBothThemes(page, 'Progress strength, first week');
	});
});
