/**
 * Progress → Running (src/routes/(app)/progress, screens/running.ts), one sentence, weekly distance
 * as one bar chart, the long run, the paces and runs a week as rows, then Look closer and How it's
 * worked out, server-rendered from the running service. On the twelve-weeks history the weekly
 * mileage (its table twin in How), the longest run and the pace of each run type (intervals, tempo,
 * long, recovery: a row each, or under Look closer → Pace by run type) equal the SQL oracles
 * (e2e/oracles/) in the profile's unit, km and then mi, converted exactly, each read through its
 * kept hook with its disclosure opened first; best efforts and the reported race are labelled by
 * source; the period sheet's links (and without JavaScript the links under the period line) keep
 * the view; a first week is told that it is under way, with the week so far; axe is clean in both
 * themes on a phone, every disclosure open, and in a desktop window, with and without JavaScript;
 * at a desk the list sits beside the view, its Running row the page (v2/14g).
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	query,
	resetAnalytics,
	seedAnalytics,
	type SeededAnalytics
} from './analytics-support';
import {
	DESKTOP,
	DESKTOP_WIDTHS,
	boxOf,
	expectMainCentred,
	expectNoSideScroll,
	tokenPx
} from './desktop';
import { effortsBetween } from './oracles/running-efforts';
import { paceByType, weeklyRunning } from './oracles/running';
import { captureScreen, gotoHydrated } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const RUNNING = '/progress?view=running';
const METRES_PER_MILE = 1609.344;
type Unit = 'km' | 'mi';
const per = (unit: Unit) => (unit === 'km' ? 1000 : METRES_PER_MILE);
/** A pace's unit as a row writes it out: '5:58 per km', '9:36 per mile'. */
const perUnit = (unit: Unit) => new RegExp(`\\bper\\s${unit === 'km' ? 'km' : 'mile'}$`);

/** A period's link in the period sheet, opened from the line (its code is fetched on the tap). */
async function periodLink(page: Page, name: string) {
	const sheet = page.getByTestId('period-sheet');
	await page.getByTestId('progress-period').click();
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
/** '5:42 per km' → 342. */
const secondsOf = (text: string) => {
	const [, m, s] = /(\d+):(\d\d)/.exec(text)!;
	return Number(m) * 60 + Number(s);
};

/**
 * Opens a disclosure by its own summary, its first child (the table twins inside it are
 * disclosures with summaries of their own), unless it is open already.
 */
async function open(details: Locator) {
	if ((await details.getAttribute('open')) === null)
		await details.locator(':scope > summary').click();
	await expect(details).toHaveAttribute('open', '');
}
/** A Look closer row: efforts, heart-rate, paces. */
const openCloser = (page: Page, key: string) => open(page.getByTestId(`closer-${key}`));

/**
 * Follows the Running view's "How it’s worked out" link to its page (v2/15a), over the period the
 * view shows, and waits for it to hydrate. `leaveHow` goes back to the view.
 */
async function gotoHow(page: Page) {
	const period = new URL(page.url()).searchParams.get('period');
	const link = page.getByTestId('how-worked-out');
	// The link leaves the default 12 weeks out of its address.
	const href = `/progress/running/how${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the link keeps the period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('how-title')).toBeVisible();
	await page.waitForLoadState('networkidle');
}
async function leaveHow(page: Page) {
	await page.goBack();
	await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'running');
	await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
}
/** Reads `read` on the view's How page, then goes back to the view. */
async function onHow(page: Page, read: () => Promise<void>) {
	await gotoHow(page);
	await read();
	await leaveHow(page);
}
/**
 * Follows How's "See the numbers" row to the view's numbers page (v2/15b), over the period shown,
 * and waits for it to hydrate: the chart tables are on it.
 */
async function gotoNumbers(page: Page) {
	const period = new URL(page.url()).searchParams.get('period');
	const link = page.getByTestId('see-numbers');
	// The row leaves the default 12 weeks out of its address.
	const href = `/progress/running/numbers${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the row keeps the period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('numbers-page')).toBeVisible();
	await page.waitForLoadState('networkidle');
}
/** Reads `read` on the view's numbers page (through How), then goes back to the view. */
async function onNumbers(page: Page, read: () => Promise<void>) {
	await gotoHow(page);
	await gotoNumbers(page);
	await read();
	await page.goBack();
	await expect(page.getByTestId('how-title')).toBeVisible();
	await leaveHow(page);
}

/** The period's complete weeks: `weeks` weeks ending the Sunday before this week. */
const periodOf = (seeded: SeededAnalytics, weeks: number) => ({
	from: addDays(seeded.weekStart, -7 * weeks),
	to: addDays(seeded.weekStart, -1)
});

/**
 * The mileage table twin, on the view's numbers page (gone to through How and left after, unless
 * the page has no JavaScript and is on it already: the twin is in the markup): the period's
 * complete weeks, then this week so far, in `unit`.
 */
async function expectMileage(
	page: Page,
	seeded: SeededAnalytics,
	weeks: number,
	unit: Unit,
	reveal = true
) {
	const read = async () => {
		const oracle = (await weeklyRunning(seeded.today)).slice(-(weeks + 1));
		const frame = page.getByTestId('chart-mileage');
		await expect(frame.getByTestId('chart-table').locator('thead')).toContainText(`(${unit})`);
		const rows = tableRows(frame);
		await expect(rows).toHaveCount(weeks + 1);
		await expect(rows.last()).toHaveAttribute('data-in-progress', 'true');
		for (const [i, week] of oracle.entries()) {
			const shown = await numberIn(rows.nth(i).locator('td').first());
			const expected = week.metres / per(unit);
			expect(Math.abs(shown - expected), `mileage, week of ${week.weekStart}`).toBeLessThanOrEqual(
				0.05 + 1e-9
			);
		}
	};
	if (reveal) await onNumbers(page, read);
	else await read();
}

/**
 * Each run type's pace over the period's complete weeks, in s/km behind it and `unit` on it: a
 * row's, or under Look closer → Pace by run type (opened first with JavaScript), each found once.
 */
async function expectPaces(
	page: Page,
	seeded: SeededAnalytics,
	weeks: number,
	unit: Unit,
	reveal = true
) {
	if (reveal && (await page.getByTestId('closer-paces').count()) > 0)
		await openCloser(page, 'paces');
	const { from, to } = periodOf(seeded, weeks);
	const oracle = await paceByType(from, to);
	const types = page.getByTestId('pace-type');
	for (const type of ['interval_run', 'tempo_run', 'long_run'])
		await expect(types.and(page.locator(`[data-type="${type}"]`))).toHaveCount(1);
	for (const row of oracle) {
		const pace = types.and(page.locator(`[data-type="${row.sessionType}"]`)).getByTestId('pace');
		expect(await valueOf(pace), `${row.sessionType} s/km`).toBeCloseTo(row.secondsPerKm, 3);
		const text = (await pace.textContent())!.trim();
		expect(text).toMatch(perUnit(unit));
		const expected = (row.secondsPerKm * per(unit)) / 1000;
		expect(Math.abs(secondsOf(text) - expected), `${row.sessionType} pace`).toBeLessThanOrEqual(
			0.5 + 1e-6
		);
	}
	// How pace is worked out is on the How page: gone to here, or by the caller without JavaScript.
	if (reveal) await onHow(page, () => expectPaceMethod(page, unit));
}

/** How pace is worked out, on the How page. */
const expectPaceMethod = (page: Page, unit: Unit) =>
	expect(page.getByTestId('running-pace')).toContainText(`min/${unit} (lower is faster)`);

/** The longest run of the period's complete weeks, in metres behind it and `unit` on it. */
async function expectLongest(page: Page, seeded: SeededAnalytics, weeks: number, unit: Unit) {
	const complete = (await weeklyRunning(seeded.today)).slice(-(weeks + 1), -1);
	const metres = Math.max(...complete.map((w) => w.longestMetres));
	const shown = page.getByTestId('longest-run');
	expect(await valueOf(shown)).toBeCloseTo(metres, 1);
	await expect(shown).toHaveText(
		`${(Math.round((metres / per(unit)) * 10) / 10).toLocaleString('en-US')} ${unit}`
	);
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

	test('mileage, the longest run and pace by type equal the oracles in km', async ({ page }) => {
		await gotoHydrated(page, '/progress');
		await page.getByTestId('row-running').click();
		await expect(page).toHaveURL(/\/progress\?view=running$/);
		const screen = page.getByTestId('progress-screen');
		await expect(screen).toHaveAttribute('data-view', 'running');
		await expect(screen).toHaveAttribute('data-stage', 'history');
		await expect(page.getByTestId('progress-statement')).toBeVisible();

		await expectMileage(page, seeded, 12, 'km');
		await expectPaces(page, seeded, 12, 'km');
		await expectLongest(page, seeded, 12, 'km');
		// The plan stays beside each week's distance in its twin, and heart rate is given by run type.
		await onNumbers(page, () =>
			expect(
				page.getByTestId('chart-mileage').getByTestId('chart-table').locator('thead')
			).toContainText('Planned')
		);
		await openCloser(page, 'heart-rate');
		await expect(page.getByTestId('running-hr')).toContainText('Long run');
	});

	test('a mile owner sees the same figures converted exactly', async ({ page }) => {
		await query(`update athlete_profiles set distance_unit = 'mi'`);
		try {
			await gotoHydrated(page, RUNNING);
			await expectMileage(page, seeded, 12, 'mi');
			await expectPaces(page, seeded, 12, 'mi');
			await expectLongest(page, seeded, 12, 'mi');
			await onHow(page, () => expect(page.getByTestId('tile-mileage')).toContainText(' mi'));
		} finally {
			await query(`update athlete_profiles set distance_unit = 'km'`);
		}
	});

	test('best efforts and the reported race are labelled by their source', async ({ page }) => {
		await gotoHydrated(page, RUNNING);
		await openCloser(page, 'efforts');
		const oracle = await effortsBetween(periodOf(seeded, 12).from, seeded.today);
		expect(oracle.some((e) => e.source === 'reported')).toBe(true);
		expect(oracle.some((e) => e.source === 'best_effort')).toBe(true);
		const items = page.getByTestId('effort');
		await expect(items).toHaveCount(oracle.length);
		for (const e of oracle) {
			const label = e.source === 'reported' ? 'Reported' : 'Best effort';
			const item = items.and(page.locator(`[data-label="${label}"][data-value="${e.seconds}"]`));
			await expect(item, `${e.distance} ${label}`).toHaveCount(1);
			if (e.eventName) await expect(item).toContainText(e.eventName);
		}
		await expect(items.filter({ hasText: 'Riverside 10K' })).toContainText('10K · Reported');
	});

	test('a period link keeps the view and the figures follow', async ({ page }) => {
		await gotoHydrated(page, RUNNING);
		await (await periodLink(page, 'Last 4 weeks')).click();
		await expect(page).toHaveURL(/\/progress\?view=running&period=4w$/);
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expectMileage(page, seeded, 4, 'km');
		await expectPaces(page, seeded, 4, 'km');
		// Week 8's race is before the last 4 weeks.
		await expect(
			page.getByTestId('effort').and(page.locator('[data-label="Reported"]'))
		).toHaveCount(0);

		await page.goBack();
		await expect(page).toHaveURL(/\/progress\?view=running$/);
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expectMileage(page, seeded, 12, 'km');
	});

	test('axe is clean in both themes, every disclosure open; the phone screen is captured, and 320 px fits', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, RUNNING);
		await captureScreen(page, testInfo, 'progress-running-phone');
		await openEverything(page);
		await auditBothThemes(page, 'Progress running');
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);

		// Its How it’s worked out page, in both themes, and at 320 px.
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHow(page);
		await auditBothThemes(page, 'Progress running, how it’s worked out');
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);

		// Its numbers page, the same.
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoNumbers(page);
		// Every twin open too: the tables are the page's body.
		for (const twin of await page.getByTestId('chart-table').all()) await open(twin);
		await auditBothThemes(page, 'Progress running, as numbers');
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('beside the list, its Running row the page: the rows stack, one under another, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, RUNNING);
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-layout', 'split');
			await expectMainCentred(page, await tokenPx(page, '--content-profile'));
			const list = page.getByTestId('progress-list');
			const view = page.getByTestId('progress-view');
			await expect(list.getByTestId('row-running')).toHaveAttribute('aria-current', 'page');
			await expect(list.locator('[aria-current="page"]')).toHaveCount(1);
			const [first, second] = [
				await boxOf(page.getByTestId('progress-rows').locator('li').nth(0)),
				await boxOf(page.getByTestId('progress-rows').locator('li').nth(1))
			];
			expect(second.y, 'the second row is under the first').toBeGreaterThanOrEqual(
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
			await page.setViewportSize(DESKTOP.viewport);
			await auditBothThemes(page, 'Progress running, desktop');
			await captureScreen(page, testInfo, 'progress-running-desktop');
		});
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('the server renders the figures and the table twins hold the oracle values', async ({
			page
		}) => {
			await page.goto(RUNNING);
			// The disclosures are closed, and the view's figures are in the markup.
			await expectPaces(page, seeded, 12, 'km', false);
			await expect(page.getByTestId('progress-chart').getByTestId('chart-no-js')).toHaveText(
				'Chart needs JavaScript'
			);
			// How it’s worked out is a link, and its "See the numbers" row another: followed without
			// JavaScript, the numbers page holds the twins in the markup.
			await page.getByTestId('how-worked-out').click();
			await expect(page).toHaveURL(/\/progress\/running\/how$/);
			await expectPaceMethod(page, 'km');
			await gotoNumbers(page);
			await expectMileage(page, seeded, 12, 'km', false);
			// The period links on the page keep its path.
			await tapPeriod(page, 'Last 4 weeks');
			await expect(page).toHaveURL(/\/progress\/running\/numbers\?period=4w$/);
			await expectMileage(page, seeded, 4, 'km', false);
		});
	});
});

test.describe('a new runner', () => {
	test.afterAll(async () => {
		await resetAnalytics();
	});

	test('in the first week: what appears and when, the week so far, and no chart', async ({
		page,
		request
	}) => {
		const seeded = await seedAnalytics(request, 'first-week');
		await gotoHydrated(page, RUNNING);
		await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		const screen = page.getByTestId('progress-screen');
		// The fixture logs up to yesterday: the week's first run is Tuesday's intervals.
		if (seeded.today <= addDays(seeded.weekStart, 1)) {
			await expect(screen).toHaveAttribute('data-stage', 'new');
			await expect(page.getByRole('heading', { name: 'No runs yet' })).toBeVisible();
			await expect(page.getByTestId('running-intro')).toContainText(
				'Log a run and your distance and pace show here.'
			);
			return;
		}
		await expect(screen).toHaveAttribute('data-stage', 'first_week');
		await expect(
			page.getByRole('heading', { name: 'Your first week of running is under way' })
		).toBeVisible();
		await auditBothThemes(page, 'Progress running, first week');
		// The week so far is said under the distance figure, on the How page.
		await gotoHow(page);
		await expect(page.getByTestId('tile-mileage').getByTestId('so-far')).toContainText(
			'This week so far:'
		);
		await auditBothThemes(page, 'Progress running, first week, how it’s worked out');
	});
});
