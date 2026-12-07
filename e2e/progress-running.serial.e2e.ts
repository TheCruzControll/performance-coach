/**
 * Progress → Running (src/routes/(app)/progress, screens/running.ts), one sentence, weekly distance
 * as one bar chart, the long run, the paces and runs a week as rows, then Look closer and How it's
 * worked out, server-rendered from the running service. On the twelve-weeks history the weekly
 * mileage (its table twin in How), the longest run and the pace of each run type (intervals, tempo,
 * long, recovery: a row each, or on the page Look closer → Pace by run type opens) equal the SQL
 * oracles (e2e/oracles/) in the profile's unit, km and then mi, converted exactly, each read
 * through its kept hook, on its page when it has one; best efforts and the reported race are
 * labelled by source; the period sheet's links (and without JavaScript the links under the period line) keep
 * the view; a first week is told that it is under way, with the week so far; axe is clean in both
 * themes on a phone, on every Look closer page too, and in a desktop window, with and without JavaScript;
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
 * Opens a disclosure by its own summary, its first child (the table twins are disclosures with
 * summaries of their own), unless it is open already.
 */
async function open(details: Locator) {
	if ((await details.getAttribute('open')) === null)
		await details.locator(':scope > summary').click();
	await expect(details).toHaveAttribute('open', '');
}

/** What each Look closer page is called, in its title and its h1. */
const CLOSER_NAME: Record<string, string> = {
	efforts: 'Best efforts and races',
	'heart-rate': 'Heart rate',
	paces: 'Pace by run type'
};

/**
 * Follows a Look closer row (a link, v2/15c) to its page, over the period the view shows, and waits
 * for it to hydrate (without JavaScript the page is a document, and the wait is the network's). The
 * page is named by one h1 and by its title.
 */
async function gotoCloser(page: Page, key: string) {
	const period = new URL(page.url()).searchParams.get('period');
	const link = page.getByTestId(`closer-${key}`);
	// The link leaves the default 12 weeks out of its address.
	const href = `/progress/running/${key}${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the row keeps the period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('closer-page')).toBeVisible();
	await expect(
		page.getByRole('heading', { level: 1, name: CLOSER_NAME[key]!, exact: true })
	).toHaveCount(1);
	await expect(page).toHaveTitle(`${CLOSER_NAME[key]} · Running · Progress · Performance Coach`);
	await page.waitForLoadState('networkidle');
}
/** Goes back from a page to the Running view. */
async function leaveCloser(page: Page) {
	await page.goBack();
	await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'running');
	await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
}
/** Reads `read` on a Look closer's page, then goes back to the view. */
async function onCloser(page: Page, key: string, read: () => Promise<void>) {
	await gotoCloser(page, key);
	await read();
	await leaveCloser(page);
}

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
 * row's on the view, or on the page Look closer → Pace by run type opens, each found once. With
 * `reveal`, How's page is gone to for the method too.
 */
async function expectPaces(
	page: Page,
	seeded: SeededAnalytics,
	weeks: number,
	unit: Unit,
	reveal = true
) {
	const { from, to } = periodOf(seeded, weeks);
	const oracle = await paceByType(from, to);
	/** The paces on the page shown, by run type: their s/km and their words. */
	const readPaces = async () => {
		const paces = new Map<string, { seconds: number; text: string }>();
		for (const row of await page.getByTestId('pace-type').all()) {
			const pace = row.getByTestId('pace');
			paces.set((await row.getAttribute('data-type'))!, {
				seconds: await valueOf(pace),
				text: (await pace.textContent())!.trim()
			});
		}
		return paces;
	};
	const paces = await readPaces();
	if ((await page.getByTestId('closer-paces').count()) > 0)
		await onCloser(page, 'paces', async () => {
			for (const [type, pace] of await readPaces()) {
				expect(paces.has(type), `${type} is on the view or on the page, not both`).toBe(false);
				paces.set(type, pace);
			}
		});
	for (const type of ['interval_run', 'tempo_run', 'long_run'])
		expect(paces.has(type), `${type} is found once`).toBe(true);
	for (const row of oracle) {
		const pace = paces.get(row.sessionType)!;
		expect(pace.seconds, `${row.sessionType} s/km`).toBeCloseTo(row.secondsPerKm, 3);
		expect(pace.text).toMatch(perUnit(unit));
		const expected = (row.secondsPerKm * per(unit)) / 1000;
		expect(
			Math.abs(secondsOf(pace.text) - expected),
			`${row.sessionType} pace`
		).toBeLessThanOrEqual(0.5 + 1e-6);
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

/**
 * Every Look closer page, in both themes at 393 px and at 320 px with nothing scrolling sideways:
 * what an audit reads on a view's pages (How and the numbers are theirs).
 */
async function auditClosers(page: Page, label: string) {
	const keys = await page
		.locator('[data-testid^="closer-"]')
		.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!.slice('closer-'.length)));
	expect(keys.length, 'the view has Look closer rows').toBeGreaterThan(0);
	for (const key of keys) {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoCloser(page, key);
		await auditBothThemes(page, `${label}, ${CLOSER_NAME[key]}`);
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);
		await leaveCloser(page);
	}
	await page.setViewportSize({ width: 393, height: 659 });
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
		await onCloser(page, 'heart-rate', () =>
			expect(page.getByTestId('running-hr')).toContainText('Long run')
		);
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
		await gotoCloser(page, 'efforts');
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
		await expect(items.filter({ hasText: 'Riverside 10K' })).toContainText('10K race');
		// The sentence says the newest of them, by day.
		await expect(page.getByTestId('detail-statement')).toHaveText(/^\s*(Your fastest |You raced )/);
		// The newest effort is the one row in 600, and its day is the third column.
		const newestDay = oracle
			.flatMap((e) => (e.day ? [e.day] : []))
			.sort()
			.at(-1)!;
		const newest = oracle.filter((e) => e.day === newestDay).map((e) => String(e.seconds));
		const strong = page.locator('[data-testid="effort"].strong');
		await expect(strong).toHaveCount(1);
		expect(newest).toContain(await strong.getAttribute('data-value'));
		await expect(strong.locator('.name')).toHaveCSS('font-weight', '600');
		// Longest run and the race line (a tertiary note) close the page.
		await expect(page.getByTestId('efforts-longest')).toBeVisible();
	});

	test('the page’s own way back returns the view to the row it was opened from', async ({
		page
	}) => {
		await gotoHydrated(page, RUNNING);
		const row = page.getByTestId('closer-efforts');
		await row.scrollIntoViewIfNeeded();
		await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
		const before = await page.evaluate(() => window.scrollY);
		expect(before, 'the view is taller than the window').toBeGreaterThan(0);
		await row.click();
		await expect(page).toHaveURL(/\/progress\/running\/efforts$/);
		// The URL changes before the page commits; the way back is read once it has.
		await expect(page.getByTestId('closer-page')).toBeVisible();
		await page.waitForLoadState('networkidle');
		const entries = await page.evaluate(() => history.length);
		// The link, not the browser's Back: it goes where the link says, and keeps the view where it was.
		await page.getByTestId('progress-back').click();
		await expect(page).toHaveURL(/\/progress\?view=running$/);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'running');
		await expect(page.getByTestId('closer-efforts')).toBeInViewport();
		await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(before - 4);
		// It went back an entry: the history did not grow.
		expect(await page.evaluate(() => history.length)).toBe(entries);
	});

	test.describe('with the view’s data held', () => {
		// page.route does not see a request a service worker answers.
		test.use({ serviceWorkers: 'block' });

		test('a second tap on the way back does not step back past the view', async ({ page }) => {
			// An entry before the view, so a second history.back() would have somewhere to go.
			await gotoHydrated(page, '/today');
			await gotoHydrated(page, RUNNING);
			await page.getByTestId('closer-efforts').click();
			await expect(page).toHaveURL(/\/progress\/running\/efforts$/);
			await expect(page.getByTestId('closer-page')).toBeVisible();
			let release!: () => void;
			const held = new Promise<void>((done) => (release = done));
			await page.route('**/progress/__data.json*', async (route) => {
				await held;
				await route.continue();
			});
			const back = page.getByTestId('progress-back');
			await back.click();
			// The URL moves at once; the page stays drawn until the view's data lands. A tap now
			// lands on the held screen's cover, but a held Enter still clicks the focused link.
			await expect(page).toHaveURL(/\/progress\?view=running$/);
			await back.dispatchEvent('click');
			release();
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'running');
			await page.waitForLoadState('networkidle');
			await expect(page).toHaveURL(/\/progress\?view=running$/);
		});
	});

	test('the page’s way back is a link when it was not opened from the view', async ({ page }) => {
		// A deep link has no view before it: the link goes there, as it does without JavaScript.
		await gotoHydrated(page, '/progress/running/efforts');
		await page.getByTestId('progress-back').click();
		await expect(page).toHaveURL(/\/progress\?view=running$/);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'running');
	});

	test('a period link keeps the view and the figures follow', async ({ page }) => {
		await gotoHydrated(page, RUNNING);
		await (await periodLink(page, 'Last 4 weeks')).click();
		await expect(page).toHaveURL(/\/progress\?view=running&period=4w$/);
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expectMileage(page, seeded, 4, 'km');
		await expectPaces(page, seeded, 4, 'km');
		// Week 8's race is before the last 4 weeks: not on Best efforts' page for them, if it has one.
		if ((await page.getByTestId('closer-efforts').count()) > 0)
			await onCloser(page, 'efforts', () =>
				expect(page.getByTestId('effort').and(page.locator('[data-label="Reported"]'))).toHaveCount(
					0
				)
			);

		await page.goBack();
		await expect(page).toHaveURL(/\/progress\?view=running$/);
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expectMileage(page, seeded, 12, 'km');
	});

	test('axe is clean in both themes, on every Look closer page too; the phone screen is captured, and 320 px fits', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, RUNNING);
		await captureScreen(page, testInfo, 'progress-running-phone');
		await auditBothThemes(page, 'Progress running');
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);

		// Each Look closer row's page, the same.
		await auditClosers(page, 'Progress running');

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
			// The view's figures are in the markup, and each Look closer row is a link to a page that
			// holds the rest.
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
