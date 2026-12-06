/**
 * Progress → one lift (src/routes/(app)/progress/exercises/[id]): is this lift going up? On the
 * twelve-weeks history its best e1RM, rep maxes, PRs and each week's heaviest set equal the SQL
 * oracles (e2e/oracles/) through data-value; its sentence, chart and rows stand in one column at a
 * desk at Paper's distances; the profile's tested bench max reads as measured, apart from the
 * estimates; a period switch (through the period line's sheet) keeps the frame; the keyboard
 * scrubs the chart to a week's value; an unknown id is a 404; a failed load shows Try again;
 * offline is the designed state, and a sub-screen opens offline from what was loaded; a lift in
 * its first week waits for six weeks of data; axe is clean in both themes on a phone and a desk,
 * on the main screen and each sub-screen (Records, Sessions, How it's worked out, Week by week).
 * The lift's states that no seeded history reaches (thin, empty, no estimate) are
 * lift-render.test.ts's and lift.test.ts's.
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	resetAnalytics,
	seedAnalytics,
	type SeededAnalytics
} from './analytics-support';
import {
	BELOW_DESKTOP_WIDTH,
	boxOf,
	DESKTOP,
	DESKTOP_WIDTHS,
	expectGaps,
	expectMainCentred,
	expectNoShift,
	expectNoSideScroll,
	tokenPx
} from './desktop';
import { bestE1rmBetween, topSetsByWeek } from './oracles/exercise';
import { prRows, repMaxes } from './oracles/strength';
import { captureScreen, gotoHydrated, ORIGIN } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const SHOWS = ['how', 'numbers', 'records', 'sessions'] as const;
/** What each sub-screen draws: the test id that says it is there. */
const SCREEN_OF = {
	how: 'how-page',
	numbers: 'numbers-page',
	records: 'records-page',
	sessions: 'sessions-page'
} as const;
const pathOf = (seeded: SeededAnalytics, key: string, query = '') =>
	`/progress/exercises/${seeded.exercises[key]}${query}`;
const periodLine = (page: Page) => page.getByTestId('progress-period');
const periodSheet = (page: Page) => page.getByTestId('period-sheet');
const e1rmRow = (page: Page) => page.getByTestId('exercise-e1rm');
const content = (page: Page) => page.getByTestId('period-content');
const valueOf = async (locator: Locator) => Number(await locator.getAttribute('data-value'));

/** A period's link in the period sheet, which the line opens first (its code is fetched on the tap). */
async function pickPeriod(page: Page, name: string) {
	await periodLine(page).click();
	await expect(periodSheet(page)).toBeVisible();
	await periodSheet(page).getByRole('link', { name, exact: true }).click();
}

/** The period's complete weeks: `weeks` weeks ending the Sunday before this week. */
const periodOf = (seeded: SeededAnalytics, weeks: number) => ({
	from: addDays(seeded.weekStart, -7 * weeks),
	to: addDays(seeded.weekStart, -1)
});

async function expectBestE1rm(page: Page, seeded: SeededAnalytics, key: string, weeks: number) {
	const { from, to } = periodOf(seeded, weeks);
	const best = await bestE1rmBetween(key, from, to);
	expect(best, `${key} has estimates in ${weeks} weeks`).not.toBeNull();
	expect(await valueOf(e1rmRow(page)), `best e1RM over ${weeks} weeks`).toBeCloseTo(best!, 1);
}

test.describe('twelve weeks', () => {
	let seeded: SeededAnalytics;

	test.beforeAll(async ({ request }) => {
		seeded = await seedAnalytics(request, 'twelve-weeks');
	});

	test('the best e1RM, the rep maxes and the PRs equal the oracles', async ({ page }) => {
		await gotoHydrated(page, pathOf(seeded, 'back_squat'));
		await expect(page.getByRole('heading', { level: 1, name: 'Back squat' })).toBeVisible();
		await expect(page).toHaveTitle('Back squat · Progress · Performance Coach');
		await expect(page.getByTestId('exercise-detail')).toHaveAttribute('data-state', 'ready');
		await expectBestE1rm(page, seeded, 'back_squat', 12);

		// How it's worked out says the verdict in its words.
		await page.getByTestId('how-worked-out').click();
		await expect(page).toHaveURL(/\?show=how$/);
		await expect(page).toHaveTitle(
			'How it’s worked out · Back squat · Progress · Performance Coach'
		);
		await expect(page.getByTestId('exercise-detail').getByTestId('verdict').first()).toHaveText(
			'Real improvement'
		);

		// All records: one row for each rep count with a record, each the heaviest working weight.
		await gotoHydrated(page, pathOf(seeded, 'back_squat', '?show=records'));
		await expect(page).toHaveTitle('Records · Back squat · Progress · Performance Coach');
		await expect(page.getByRole('heading', { level: 1, name: 'Records' })).toBeVisible();
		const rows = page.getByTestId('rep-max');
		const maxes = await repMaxes('back_squat');
		expect(maxes.length).toBeGreaterThan(0);
		await expect(rows).toHaveCount(maxes.length);
		for (const { reps, weightKg } of maxes) {
			const one = page.locator(`[data-testid="rep-max"][data-reps="${reps}"]`);
			await expect(one, `a ${reps}-rep row`).toHaveCount(1);
			expect(await valueOf(one), `${reps}-rep max`).toBeCloseTo(weightKg, 1);
		}

		// Every e1RM and session-volume PR, newest first, each with the record it beat.
		const prs = await prRows('back_squat');
		for (const kind of ['e1rm', 'volume'] as const) {
			const expected = prs.filter((pr) => pr.kind === kind).toReversed();
			const items = page.getByTestId(`pr-${kind}`);
			await expect(items).toHaveCount(expected.length);
			for (const [i, pr] of expected.entries()) {
				expect(await valueOf(items.nth(i)), `${kind} PR on ${pr.day}`).toBeCloseTo(pr.value, 1);
				await expect(items.nth(i)).toContainText(', was ');
			}
		}

		// Sessions with this lift open their workout: the link names it by its client id, so the
		// detail opens, not 'Nothing here'.
		await page.getByTestId('lift-sessions').click();
		await expect(page).toHaveURL(/\?show=sessions$/);
		await expect(page).toHaveTitle('Sessions · Back squat · Progress · Performance Coach');
		const recent = page.getByTestId('recent-session');
		await expect(recent.first()).toHaveAttribute('href', /\/progress\/workouts\/[0-9a-f-]{36}$/);
		await recent.first().click();
		await expect(page.getByTestId('workout-detail')).toBeVisible();
		await expect(page.getByRole('heading', { name: 'Nothing here' })).toHaveCount(0);
	});

	test('each week’s heaviest set equals the oracle’s, this week first', async ({ page }) => {
		await gotoHydrated(page, pathOf(seeded, 'back_squat', '?show=numbers'));
		await expect(page).toHaveTitle('Week by week · Back squat · Progress · Performance Coach');
		await expect(page.getByRole('heading', { level: 1, name: 'Week by week' })).toBeVisible();
		const from = addDays(seeded.weekStart, -7 * 12);
		const oracle = (await topSetsByWeek('back_squat')).filter(
			({ week }) => week >= from && week <= seeded.weekStart
		);
		expect(oracle.length, 'back squat has heaviest sets in the 12 weeks').toBeGreaterThan(0);

		// One row for each of the 12 complete weeks and this week, this week first and in 600.
		const rows = page.getByTestId('top-set');
		await expect(rows).toHaveCount(13);
		await expect(rows.first()).toContainText('This week');
		await expect(rows.first()).toHaveAttribute('data-week', seeded.weekStart);
		const weights = await rows.evaluateAll((els) =>
			els.slice(0, 2).map((el) => getComputedStyle(el.querySelector('.name')!).fontWeight)
		);
		expect(Number(weights[0]), 'this week is semibold').toBeGreaterThanOrEqual(600);
		expect(Number(weights[1]), 'last week is not').toBeLessThan(600);
		// Those with a set carry its load and reps; the others say there was none.
		await expect(page.locator('[data-testid="top-set"][data-value]')).toHaveCount(oracle.length);
		for (const { week, weightKg, reps } of oracle) {
			const one = page.locator(`[data-testid="top-set"][data-week="${week}"]`);
			expect(await valueOf(one), `the heaviest set of the week of ${week}`).toBeCloseTo(
				weightKg,
				1
			);
			await expect(one).toHaveAttribute('data-reps', String(reps));
		}
	});

	test('the profile’s tested bench max reads as measured, apart from the estimates', async ({
		page
	}) => {
		await gotoHydrated(page, pathOf(seeded, 'bench_press', '?show=how'));
		const marker = page.locator('[data-testid="max-marker"][data-kind="measured"]');
		await expect(marker).toContainText('100 kg');
		await expect(marker).toContainText('Measured');
		expect(await valueOf(marker)).toBeCloseTo(100, 1);

		// The estimates' table twin keeps the profile's max as its own column, under Week by week.
		await gotoHydrated(page, pathOf(seeded, 'bench_press', '?show=numbers'));
		const chart = page.getByTestId('chart-e1rm');
		await expect(chart).toContainText('estimated 1RM');
		const twin = chart.getByTestId('chart-table');
		await expect(twin.locator('thead')).toContainText('Profile 1RM');
		await expect(twin.locator('td', { hasText: '100, measured' })).toHaveCount(1);
		// A plain chart is one series: the profile's max is not drawn on it.
		await gotoHydrated(page, pathOf(seeded, 'bench_press'));
		await expect(page.getByTestId('progress-chart').getByTestId('line-chart')).toBeVisible();
		await expect(page.getByTestId('line-legend')).toHaveCount(0);
	});

	test('the keyboard scrubs the chart to a week, its value the oracle’s', async ({ page }) => {
		await gotoHydrated(page, pathOf(seeded, 'back_squat'));
		const chart = page.getByTestId('progress-chart');
		const body = chart.getByTestId('line-chart');
		await body.focus();
		// The plain line draws complete weeks: its last point is last week.
		await page.keyboard.press('End');
		const tip = chart.getByTestId('line-tooltip');
		await expect(tip).toHaveAttribute('data-shown', '');
		const lastWeek = periodOf(seeded, 1);
		const best = await bestE1rmBetween('back_squat', lastWeek.from, lastWeek.to);
		const value = await tip.locator('.tip-value').first().textContent();
		expect(parseFloat(value!.replace(/,/g, ''))).toBeCloseTo(best!, 0);
		// The live line says the week and the series: 'Week of 23 Nov: Estimated 1RM 157 kg.'
		await expect(chart.getByTestId('line-live')).toContainText('Estimated 1RM');
	});

	test('a sub-screen is a link, and the way back leads out of it', async ({ page }) => {
		await gotoHydrated(page, pathOf(seeded, 'back_squat'));
		const back = page.getByTestId('progress-back');
		await expect(back).toContainText('Strength');
		await expect(back).toHaveAttribute('href', '/progress?view=strength');
		await expect(page.getByTestId('all-records')).toHaveAttribute(
			'href',
			pathOf(seeded, 'back_squat', '?show=records')
		);
		await expect(page.getByTestId('how-worked-out')).toHaveAttribute(
			'href',
			pathOf(seeded, 'back_squat', '?show=how')
		);
		// How → Week by week → back to How → back to the lift; Records → Sessions → back to Records.
		await page.getByTestId('how-worked-out').click();
		await page.getByTestId('see-numbers').click();
		await expect(page).toHaveURL(/\?show=numbers$/);
		await page.getByTestId('progress-back').click();
		await expect(page).toHaveURL(/\?show=how$/);
		await page.getByTestId('progress-back').click();
		await expect(page).toHaveURL(new RegExp(`${pathOf(seeded, 'back_squat')}$`));
		await page.getByTestId('all-records').click();
		await page.getByTestId('lift-sessions').click();
		await expect(page).toHaveURL(/\?show=sessions$/);
		await page.getByTestId('progress-back').click();
		await expect(page).toHaveURL(/\?show=records$/);
		// Records and Sessions are all-time: no period line.
		await expect(periodLine(page)).toHaveCount(0);
	});

	test('a lift opened from All lifts goes back to it from its main screen, and keeps that', async ({
		page
	}) => {
		await gotoHydrated(page, pathOf(seeded, 'back_squat', '?from=lifts'));
		await expect(page.getByTestId('progress-back')).toContainText('Lifts');
		await expect(page.getByTestId('progress-back')).toHaveAttribute(
			'href',
			'/progress/strength/lifts'
		);
		await page.getByTestId('how-worked-out').click();
		await expect(page).toHaveURL(/\?from=lifts&show=how$/);
		await expect(page.getByTestId('progress-back')).toHaveAttribute(
			'href',
			pathOf(seeded, 'back_squat', '?from=lifts')
		);
		// And from the main screen, the way back opens the Lifts page it came from.
		await gotoHydrated(page, pathOf(seeded, 'back_squat', '?from=lifts'));
		await page.getByTestId('progress-back').click();
		await expect(page).toHaveURL(/\/progress\/strength\/lifts$/);
		const lifts = page.getByTestId('progress-detail');
		await expect(lifts).toHaveAttribute('data-view', 'strength');
		await expect(lifts).toHaveAttribute('data-detail', 'lifts');
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test.afterEach(async ({ page }) => {
			await page.unrouteAll({ behavior: 'ignoreErrors' });
		});

		test('opening each sub-screen and coming back sends no data request', async ({ page }) => {
			await gotoHydrated(page, pathOf(seeded, 'back_squat'));
			// A sub-screen is the page at another ?show=, which the server load is not run for (the load
			// reads the period alone). Only the lift's own data request is counted: the body preloads on
			// hover (app.html), so the link a screen puts under the still mouse (a session, the main
			// screen's Strength) fetches its own page's data, which is not what this says.
			const own = `${pathOf(seeded, 'back_squat')}/__data.json`;
			const data: string[] = [];
			page.on('request', (request) => {
				if (new URL(request.url()).pathname === own) data.push(request.url());
			});
			await page.getByTestId('all-records').click();
			await expect(page.getByTestId('records-page')).toBeVisible();
			await page.getByTestId('lift-sessions').click();
			await expect(page.getByTestId('sessions-page')).toBeVisible();
			await page.getByTestId('progress-back').click();
			await expect(page.getByTestId('records-page')).toBeVisible();
			await page.getByTestId('progress-back').click();
			await expect(page.getByTestId('exercise-detail')).toHaveAttribute('data-show', 'main');
			await page.getByTestId('how-worked-out').click();
			await expect(page.getByTestId('how-page')).toBeVisible();
			await page.getByTestId('see-numbers').click();
			await expect(page.getByTestId('numbers-page')).toBeVisible();
			expect(data, 'a sub-screen asks the server for nothing').toEqual([]);
		});

		test('a period switch keeps the frame, dimmed and busy, then shows the period', async ({
			page
		}) => {
			await gotoHydrated(page, pathOf(seeded, 'back_squat'));
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route('**/__data.json*', async (route) => {
				await held;
				await route.continue();
			});
			await expectNoShift(page, {
				boxes: [periodLine(page), page.getByTestId('progress-statement')],
				action: async () => {
					await pickPeriod(page, 'Last 4 weeks');
					await expect(content(page)).toHaveAttribute('aria-busy', 'true');
				}
			});
			release();
			await expect(page).toHaveURL(/period=4w$/);
			await expect(content(page)).toHaveAttribute('aria-busy', 'false');
			await expect(periodLine(page)).toHaveAccessibleName('Last 4 weeks, change');
			await expectBestE1rm(page, seeded, 'back_squat', 4);
			await page.goBack();
			await expect(periodLine(page)).toHaveAccessibleName('Last 12 weeks, change');
			await expectBestE1rm(page, seeded, 'back_squat', 12);
		});
	});

	test('an unknown id is the 404 page in the shell', async ({ page }) => {
		const response = await page.goto(`/progress/exercises/${crypto.randomUUID()}`);
		expect(response?.status()).toBe(404);
		await expect(page.getByTestId('error-view')).toHaveAttribute('data-kind', 'not-found');
		await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
	});

	test('a failed load shows Try again inside the screen, and Try again recovers', async ({
		page,
		context
	}) => {
		await context.addCookies([{ name: 'pc-test-fail', value: 'progress-exercise', url: ORIGIN }]);
		await gotoHydrated(page, pathOf(seeded, 'back_squat'));
		const failed = page.getByTestId('exercise-failed');
		await expect(failed).toContainText('This lift didn’t load');
		// Its title and its h1 say the same, and the top line keeps its way back and the period.
		await expect(page).toHaveTitle('Exercise · Progress · Performance Coach');
		await expect(page.getByRole('heading', { level: 1, name: 'Exercise' })).toBeAttached();
		await expect(page.getByTestId('progress-back')).toContainText('Strength');
		await expect(periodLine(page)).toBeVisible();
		await expect(page.getByTestId('error-view')).toHaveCount(0);
		await auditBothThemes(page, 'Exercise detail, failed');

		// Try again while it still fails: the screen is as it was, and Try again keeps the focus.
		const retry = failed.getByRole('button', { name: 'Try again' });
		await retry.click();
		await expect(retry).not.toHaveAttribute('aria-busy', 'true');
		await expect(failed).toContainText('This lift didn’t load');
		await expect(retry).toBeFocused();

		// Once it loads the box is gone, and the lift's own heading takes the focus.
		await context.clearCookies({ name: 'pc-test-fail' });
		await retry.click();
		await expect(failed).toHaveCount(0);
		await expect(page.getByRole('heading', { level: 1, name: 'Back squat' })).toBeFocused();
		await expectBestE1rm(page, seeded, 'back_squat', 12);
	});

	test('offline, a client navigation here is the designed offline state, and online loads it', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		await gotoHydrated(page, '/progress');
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		// Nothing links here from the overview yet (exercise-trends-link): a link the router takes.
		await page.evaluate(
			(href) => {
				const link = Object.assign(document.createElement('a'), { href, textContent: 'Squat' });
				link.dataset.testid = 'to-exercise';
				document.querySelector('main')!.append(link);
			},
			pathOf(seeded, 'back_squat')
		);
		await context.setOffline(true);
		await page.getByTestId('to-exercise').click();
		await expect(page).toHaveURL(new RegExp(`${pathOf(seeded, 'back_squat')}$`));
		await expect(page.getByTestId('offline-state')).toBeVisible();
		await expect(page.locator('body')).not.toContainText(/500|internal error/i);

		await context.setOffline(false);
		await expect(page.getByTestId('offline-state')).toHaveCount(0, { timeout: 15_000 });
		await expect(page.getByRole('heading', { level: 1, name: 'Back squat' })).toBeVisible();
		await expect(e1rmRow(page)).toBeVisible();
	});

	test('offline, a loaded lift opens its sub-screens, and a period switch is cancelled', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		await gotoHydrated(page, pathOf(seeded, 'back_squat'));
		await context.setOffline(true);
		await page.getByTestId('all-records').click();
		await expect(page).toHaveURL(/\?show=records$/);
		await expect(page.getByTestId('records-page')).toBeVisible();
		await expect(page.getByTestId('offline-state')).toHaveCount(0);
		await page.getByTestId('progress-back').click();
		await expect(page.getByTestId('exercise-detail')).toHaveAttribute('data-state', 'ready');
		// A period switch needs the server: it is cancelled, and the line says what is still shown.
		await page.evaluate(() => {
			const link = Object.assign(document.createElement('a'), {
				href: `${location.pathname}?period=4w`,
				textContent: '4 weeks'
			});
			link.dataset.testid = 'to-four';
			document.querySelector('main')!.append(link);
		});
		await page.getByTestId('to-four').click();
		await expect(page.getByTestId('progress-offline')).toContainText(
			'Offline. Showing the last 12 weeks as loaded'
		);
		await expect(page).not.toHaveURL(/period=4w/);
		await context.setOffline(false);
	});

	test('axe is clean in both themes on the lift and each sub-screen, and the phone screen is captured', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, pathOf(seeded, 'bench_press'));
		await expect(page.getByTestId('progress-chart').getByTestId('line-chart')).toBeVisible();
		await auditBothThemes(page, 'Exercise detail');
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'progress-exercise-phone');
		for (const show of SHOWS) {
			await gotoHydrated(page, pathOf(seeded, 'bench_press', `?show=${show}`));
			await expect(page.getByTestId('exercise-detail')).toHaveAttribute('data-show', show);
			await expect(page.getByTestId(SCREEN_OF[show])).toBeVisible();
			await auditBothThemes(page, `Exercise detail, ${show}`);
			await expectNoSideScroll(page);
			await page.setViewportSize({ width: 320, height: 640 });
			await expectNoSideScroll(page);
			await page.setViewportSize({ width: 393, height: 659 });
		}
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('one column: the top line 48 px down, the name, sentence, chart and rows stacked at Paper’s distances, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, pathOf(seeded, 'back_squat'));
			const detail = page.getByTestId('exercise-detail');
			await expect(detail).not.toHaveAttribute('data-layout', /./);
			await expectMainCentred(page, await tokenPx(page, '--content-readable'));
			await expect(page.getByTestId('progress-chart').getByTestId('line-chart')).toBeVisible();

			// The top line starts 48 px down; the lift's name 40 under it, the sentence 40 under that,
			// the plot 40 under the sentence, the first row 28 under the chart's ends. (The ends stand
			// below the plot as every plain chart's do: docs/known-issues.md, the plain chart's ends.)
			const main = await boxOf(page.locator('main#main'));
			const top = await boxOf(detail.locator('.top'));
			expect(Math.abs(top.y - main.y - 48), 'the top line is 48 px down').toBeLessThanOrEqual(1);
			const label = detail.locator('.label');
			await expect(label).toHaveText('Back squat');
			await expect(label).toHaveAttribute('aria-hidden', 'true');
			await expectGaps(detail, [
				['top line to name', { at: '.top', by: 'box' }, { at: '.label', by: 'words' }, 40],
				[
					'name to sentence',
					{ at: '.label', by: 'words' },
					{ at: '[data-testid="progress-statement"]', by: 'words' },
					40
				],
				[
					'sentence to plot',
					{ at: '[data-testid="progress-statement"]', by: 'words' },
					{ at: '[data-testid="chart-plot"]', by: 'box' },
					40
				],
				[
					'chart’s ends to first row',
					{ at: '[data-testid="chart-ends"]', by: 'box' },
					{ at: '[data-testid="lift-rows"] li', by: 'box' },
					28
				]
			]);
			// The plot is 180 tall, the sentence no wider than 480, and each row 60 tall with the next
			// at its foot (the hairline between them is the row's own pixel).
			const plot = await boxOf(page.getByTestId('chart-plot'));
			expect(Math.abs(plot.height - 180), 'the plot is 180 px tall').toBeLessThanOrEqual(1);
			const sentence = await boxOf(page.getByTestId('progress-statement'));
			expect(sentence.width, 'the sentence is at most 480 px wide').toBeLessThanOrEqual(481);
			const items = detail.getByTestId('lift-rows').locator('li');
			const count = await items.count();
			expect(count, 'Best set, Estimated max and Last lifted').toBeGreaterThanOrEqual(3);
			let foot: number | null = null;
			for (let i = 0; i < count; i++) {
				const item = await boxOf(items.nth(i));
				const row = await boxOf(items.nth(i).locator('.row'));
				expect(Math.abs(row.height - 60), `row ${i + 1} is 60 px tall`).toBeLessThanOrEqual(1);
				if (foot !== null)
					expect(
						Math.abs(item.y - foot),
						`row ${i + 1} starts where the one above ends`
					).toBeLessThanOrEqual(1);
				foot = item.y + item.height;
			}
			// All records is a row of the same list, 60 tall.
			expect((await boxOf(page.getByTestId('all-records'))).height).toBeGreaterThanOrEqual(60);

			for (const width of DESKTOP_WIDTHS) {
				await page.setViewportSize({ width, height: 900 });
				await expectNoSideScroll(page);
			}
			await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
			await expectNoSideScroll(page);
			await page.setViewportSize(DESKTOP.viewport);
			await auditBothThemes(page, 'Exercise detail, desktop');
			await captureScreen(page, testInfo, 'progress-exercise-desktop');
		});

		test('each sub-screen is one readable column with its back link, nothing scrolls sideways', async ({
			page
		}) => {
			for (const show of SHOWS) {
				await gotoHydrated(page, pathOf(seeded, 'back_squat', `?show=${show}`));
				await expect(page.getByTestId(SCREEN_OF[show])).toBeVisible();
				await expectMainCentred(page, await tokenPx(page, '--content-readable'));
				await expect(page.getByTestId('progress-back')).toBeVisible();
				await expect(page.locator('.top').first()).toHaveCSS('margin-top', '48px');
				for (const width of DESKTOP_WIDTHS) {
					await page.setViewportSize({ width, height: 900 });
					await expectNoSideScroll(page);
				}
				await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
				await expectNoSideScroll(page);
				await page.setViewportSize(DESKTOP.viewport);
			}
		});
	});
});

test.describe('a first week', () => {
	test.afterAll(async () => {
		await resetAnalytics();
	});

	test('trends wait for six weeks of the lift, with what there is shown', async ({
		page,
		request
	}) => {
		const seeded = await seedAnalytics(request, 'first-week');
		await gotoHydrated(page, pathOf(seeded, 'back_squat'));
		await expect(page.getByTestId('exercise-detail')).toHaveAttribute('data-state', 'new');
		await expect(page.getByTestId('progress-statement')).toHaveText(/has a trend$/);
		await expect(page.getByTestId('lift-lead')).toContainText('I wait for six weeks');
		await expect(page.getByTestId('progress-chart')).toHaveCount(0);
		await expect(page.getByTestId('best-set')).toBeVisible();
		await auditBothThemes(page, 'Exercise detail, first week');

		// Its records are there from the first session: one row for each rep count with a record.
		await gotoHydrated(page, pathOf(seeded, 'back_squat', '?show=records'));
		const maxes = await repMaxes('back_squat');
		await expect(page.getByTestId('rep-max')).toHaveCount(maxes.length);
		await auditBothThemes(page, 'Exercise detail, first week, records');
	});
});
