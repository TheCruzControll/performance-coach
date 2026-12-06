/**
 * Progress (src/routes/(app)/progress): the home is one sentence, one chart and the list of views,
 * built on the server from the overview service (screens/home.ts). On the twelve-weeks history its
 * numbers equal the SQL oracles (e2e/oracles/overview.ts) through data-value, which its How it’s
 * worked out page holds (/progress/overview/how, v2/15a: the link under the list opens it);
 * each verdict says its words and its window; each row opens its own view (v2/14f: Muay Thai,
 * Training load, Consistency and Recovery too); the period is one line that opens the period
 * sheet, whose links switch the period and Back restores it; a refetch holds the frame, dimmed;
 * the sheet's code failing to load has Try again; offline the line says so, and a switch is
 * cancelled; failed loads have a designed
 * state; a new owner and a first week are told what appears and when; the profile's units win
 * over the device's; axe is clean in both themes, the sheet open too. At a desk (v2/14g) the list
 * is the column left of the home's lead, behind a hairline, from 1024 to 1920 px, and the lead and
 * a view shorter than the list keep spec 8.2's spacing at the top of their column; a view picked
 * from it swaps the column beside it and its title, the list kept and its read not run again; Tab
 * goes period, chart, the views, Look back, How; a view whose list failed stands alone, and the
 * home is read again on the way back; a view that failed says so beside the list; nothing yet, and
 * a view in the first week, are one column.
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type Locator, type Page, type Request } from '@playwright/test';
import { addDays, daysBetween, mondayOf, weekdayOf } from '../src/lib/domain/calendar';
import { WEEKDAY_INFO } from '../src/lib/domain/profile/catalog';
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
	expectGaps,
	expectMainCentred,
	expectNoShift,
	expectNoSideScroll,
	tokenPx,
	type Part
} from './desktop';
import { figuresBetween, firstWorkoutDay, type OverviewFigures } from './oracles/overview';
import { e1rmChange } from './oracles/strength';
import { settled } from './design-workout';
import { captureScreen, gotoHydrated, ORIGIN } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const KPIS = ['tonnage', 'mileage', 'sessions', 'adherence', 'srpe_load'] as const;

/** A How figure row: the kept test id of the KPI's row (kpi-{id}). */
const tile = (page: Page, id: (typeof KPIS)[number]) => page.getByTestId(`kpi-${id}`);
/** The period line at the top: a button that opens the period sheet. */
const periodLine = (page: Page) => page.getByTestId('progress-period');
const periodSheet = (page: Page) => page.getByTestId('period-sheet');
/**
 * A period's link in the period sheet, which it opens from the line first (its code is fetched on
 * the tap) unless it is open already.
 */
async function periodLink(page: Page, name: string) {
	if (!(await periodSheet(page).isVisible())) await periodLine(page).click();
	await expect(periodSheet(page)).toBeVisible();
	return periodSheet(page).getByRole('link', { name, exact: true });
}
/** Taps a period link without JavaScript: the five links under the period line. */
const tapPeriod = (page: Page, name: string) =>
	page
		.getByRole('navigation', { name: 'Period', exact: true })
		.getByRole('link', { name, exact: true })
		.click();
const content = (page: Page) => page.getByTestId('period-content');
const valueOf = async (locator: Locator) => Number(await locator.getAttribute('data-value'));

/**
 * Follows "How it’s worked out" (the link under the home's list, or a view's) to its page: the KPI
 * figures, the verdicts and the table twins are on it. The page keeps the period the screen shows
 * (`?period=…` unless it is 12 weeks) and, once hydrated, takes a period picked in its own sheet.
 */
async function gotoHow(page: Page, view = 'overview') {
	const period = new URL(page.url()).searchParams.get('period');
	const link = page.getByTestId('how-worked-out');
	// The link leaves the default 12 weeks out of its address, so a page that names `?period=12w`
	// still leads to the bare path.
	const href = `/progress/${view}/how${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the link keeps the period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('how-title')).toBeVisible();
	await page.waitForLoadState('networkidle');
}

/**
 * Follows How's "See the numbers" row to the view's numbers page (v2/15b): the lead chart as rows
 * and every chart's table twin. Keeps the period the page shows, as How's link does, and waits for
 * it to hydrate.
 */
async function gotoNumbers(page: Page, view = 'overview') {
	const period = new URL(page.url()).searchParams.get('period');
	const link = page.getByTestId('see-numbers');
	// The row leaves the default 12 weeks out of its address.
	const href = `/progress/${view}/numbers${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the row keeps the period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('numbers-page')).toBeVisible();
	await page.waitForLoadState('networkidle');
}

/** Back from How to the screen it was opened from, loaded again and settled. */
async function leaveHow(page: Page) {
	await page.goBack();
	await expect(page.getByTestId('progress-screen')).toBeVisible();
	await expect(content(page)).toHaveAttribute('aria-busy', 'false');
}

/**
 * Where the focus lands on each of `count` Tabs from `from`: the test id of the focused element or
 * of its nearest ancestor with one, the chart's own stops read as 'chart'.
 */
async function tabsFrom(page: Page, from: Locator, count: number): Promise<string[]> {
	await from.focus();
	const stops: string[] = [];
	for (let i = 0; i < count; i++) {
		await page.keyboard.press('Tab');
		stops.push(
			await page.evaluate(() => {
				const at = document.activeElement;
				if (at?.closest('[data-testid="progress-chart"]')) return 'chart';
				return at?.closest('[data-testid]')?.getAttribute('data-testid') ?? String(at?.tagName);
			})
		);
	}
	return stops;
}

/** The test ids of the links in `list`, in order. */
const linksIn = (list: Locator) =>
	list.locator('a').evaluateAll((els) => els.map((el) => el.getAttribute('data-testid') ?? ''));

/** A column's parts (spec 8.2): its subject's line, the sentence, the chart's plot and ends. */
const SUBJECT: Part = { at: ':scope > .label', by: 'words' };
const SENTENCE: Part = { at: '[data-testid="progress-statement"]', by: 'words' };
const PLOT: Part = { at: '[data-testid="progress-chart"] [data-testid="chart-plot"]', by: 'box' };
const ENDS: Part = { at: '[data-testid="chart-ends"]', by: 'box' };

/** The period's complete weeks: `weeks` weeks ending the Sunday before this week. */
const periodOf = (seeded: SeededAnalytics, weeks: number) => ({
	from: addDays(seeded.weekStart, -7 * weeks),
	to: addDays(seeded.weekStart, -1),
	weeks
});

/**
 * The period's complete weeks a figure said "a week" counts: those from the Monday of the owner's
 * first workout on (the twelve-weeks history began 12 weeks ago, so 12 of the 26 in six months).
 */
async function weeksSinceFirst(seeded: SeededAnalytics, weeks: number) {
	const first = await firstWorkoutDay();
	if (first === null) return 0;
	return Math.min(weeks, Math.max(0, daysBetween(mondayOf(first), seeded.weekStart) / 7));
}

/**
 * Every KPI figure's data-value equals the oracle over the period's complete weeks. Goes to How
 * first (`reveal`) and stays there (`leaveHow` goes back), unless the page is How already, as one
 * without JavaScript reaches it by its link: the values are in the markup.
 */
async function expectKpis(page: Page, seeded: SeededAnalytics, weeks: number, reveal = true) {
	if (reveal) await gotoHow(page);
	const { from, to } = periodOf(seeded, weeks);
	const o = await figuresBetween(from, to, seeded.today);
	expect(await valueOf(tile(page, 'tonnage')), `tonnage over ${weeks} weeks`).toBeCloseTo(
		o.tonnageKg,
		1
	);
	expect(
		await valueOf(tile(page, 'mileage')),
		'mileage: the mean week since the first workout'
	).toBeCloseTo(o.metres / (await weeksSinceFirst(seeded, weeks)), 0);
	expect(await valueOf(tile(page, 'sessions')), 'sessions').toBe(o.sessions);
	expect(await valueOf(tile(page, 'srpe_load')), 'session-RPE load').toBeCloseTo(o.loadAu, 0);
	expect(await valueOf(tile(page, 'adherence')), 'adherence').toBeCloseTo(o.adherencePct!, 1);
	return o;
}

/**
 * What does not fit in each figure row: a name, value or change cut off, past the row's edge, or
 * over another cell. Empty when all fit.
 */
async function rowMisfits(page: Page): Promise<string[]> {
	const misfits: string[] = [];
	for (const id of KPIS) {
		const found = await tile(page, id).evaluate((el) => {
			const out: string[] = [];
			const box = el.getBoundingClientRect();
			const cells = [...el.querySelectorAll<HTMLElement>('.name, .value, .change')];
			for (const cell of cells) {
				if (cell.getBoundingClientRect().right > box.right + 0.5)
					out.push(`'${cell.textContent}' overflows the row`);
				if (cell.scrollWidth > cell.clientWidth + 0.5) out.push(`'${cell.textContent}' is cut`);
			}
			for (const [i, a] of cells.entries())
				for (const b of cells.slice(i + 1)) {
					const [p, q] = [a.getBoundingClientRect(), b.getBoundingClientRect()];
					if (p.left < q.right && q.left < p.right && p.top < q.bottom && q.top < p.bottom)
						out.push(`'${a.textContent}' overlaps '${b.textContent}'`);
				}
			return out;
		});
		misfits.push(...found.map((words) => `${id}: ${words}`));
	}
	return misfits;
}

/**
 * Each of the latest strength workout's stats, under Every set and number (opened first: a closed
 * disclosure has no box to measure), keeps its value inside its row.
 */
async function expectWorkoutStatsFit(page: Page) {
	await gotoHydrated(page, '/progress/workouts');
	await page
		.getByTestId('workout-row')
		.filter({ hasText: /\d+ sets/ })
		.first()
		.click();
	const numbers = page.getByTestId('workout-numbers');
	await numbers.locator('summary').click();
	await expect(numbers).toHaveAttribute('open', '');
	const stats = page.getByTestId('workout-stats');
	await expect(stats).toBeVisible();
	await expect(stats).toContainText('Volume');
	const misfits = await stats.locator(':scope > *').evaluateAll((els) =>
		els.flatMap((el) => {
			const value = el.querySelector('.value') as HTMLElement;
			const style = getComputedStyle(el);
			const right = el.getBoundingClientRect().right - parseFloat(style.paddingRight) + 0.5;
			const range = document.createRange();
			range.selectNodeContents(value);
			const over = range.getBoundingClientRect().right - right;
			return over > 0 ? [`'${value.textContent}' overflows by ${over.toFixed(1)} px`] : [];
		})
	);
	expect(misfits).toEqual([]);
}

/** '6,200 kg', or what a figure says for nothing. */
const kg = (value: number) =>
	value === 0
		? /(0\s+kg|nothing)/
		: `${value.toLocaleString('en-US', { maximumFractionDigits: 1 })} kg`;

test.describe('twelve weeks', () => {
	let seeded: SeededAnalytics;

	test.beforeAll(async ({ request }) => {
		seeded = await seedAnalytics(request, 'twelve-weeks');
	});

	test('the KPI tiles equal the oracles, the week so far set against the same days of last week', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress');
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'history');
		await expectKpis(page, seeded, 12);

		// This week so far (Monday to today) against Monday to the same weekday last week.
		const thisWeek = await figuresBetween(seeded.weekStart, seeded.today, seeded.today);
		const lastWeek: OverviewFigures = await figuresBetween(
			addDays(seeded.weekStart, -7),
			addDays(seeded.today, -7),
			seeded.today
		);
		const soFar = tile(page, 'tonnage').getByTestId('so-far');
		const day = WEEKDAY_INFO[weekdayOf(seeded.today)].label;
		await expect(soFar).toContainText('This week so far:');
		await expect(soFar).toContainText(kg(thisWeek.tonnageKg));
		await expect(soFar).toContainText(`by ${day} last week`);
		if (lastWeek.tonnageKg > 0) await expect(soFar).toContainText(kg(lastWeek.tonnageKg));
	});

	test('each verdict says its words and its window, at 12 weeks and at 4', async ({ page }) => {
		await gotoHydrated(page, '/progress');
		await gotoHow(page);
		// A number and its unit never part: a non-breaking space joins them.
		await expect(tile(page, 'tonnage').locator('.value')).toHaveText(/\d\u00a0kg/);
		const strength = page.locator('[data-testid="verdict-card"][data-area="strength"]');
		await expect(strength).toContainText('Trend over the last 12 weeks');
		await expect(
			page.locator('[data-testid="evidence"]').filter({ hasText: 'Back squat' })
		).toContainText('Real improvement');
		// A measure named in training jargon says under its name what it means.
		const load = page.locator('[data-testid="evidence"]').filter({ hasText: 'Training load' });
		await expect(load).toContainText('Minutes × how hard each session felt, added up');
		await expect(page.getByText('not judged')).toHaveCount(0);
		await expect(tile(page, 'mileage').getByTestId('verdict')).toHaveText('Real improvement');

		// The period is picked on the How page itself, through its own sheet, and the page keeps it.
		await (await periodLink(page, 'Last 4 weeks')).click();
		await expect(page).toHaveURL(/\/progress\/overview\/how\?period=4w$/);
		await expect(content(page)).toHaveAttribute('aria-busy', 'false');
		await expect(periodLine(page)).toHaveAccessibleName('Last 4 weeks, change');
		await expect(tile(page, 'mileage').getByTestId('verdict')).toHaveText(
			'Real improvement over the last 12 weeks'
		);
		await expect(strength).toContainText('Trend over the last 12 weeks');
		await expect(page.getByTestId('overview-context')).toContainText(
			'Last 4 weeks · Compared with the 4 weeks before · Trend over the last 12 weeks'
		);
		// The trends' window is said once: the rising lift's sentence names it, so no caption repeats it.
		await gotoHydrated(page, '/progress?period=4w');
		await expect(page.getByTestId('progress-statement')).toContainText('over the last 12 weeks');
		await expect(page.getByTestId('progress-window')).toHaveCount(0);
	});

	test('each row opens its own view, and none is a dead link', async ({ page }) => {
		await gotoHydrated(page, '/progress');
		const rows = page.locator('[data-testid^="row-"]');
		await expect(rows.first()).toBeVisible();
		const hrefs = await rows.evaluateAll((els) =>
			els.map((el) => ({
				testid: el.getAttribute('data-testid') ?? '',
				href: el.getAttribute('href')
			}))
		);
		const views = hrefs.map(({ testid }) => testid.slice('row-'.length));
		// Twelve weeks of hybrid training: every view has a row.
		for (const view of ['strength', 'running', 'muay-thai', 'load', 'consistency', 'recovery'])
			expect(views, 'the home lists its views').toContain(view);
		for (const { testid, href } of hrefs)
			expect(href, `${testid} opens its own view`).toBe(
				`/progress?view=${testid.slice('row-'.length)}`
			);
		const last = views.at(-1)!;
		await rows.last().click();
		await expect(page).toHaveURL(new RegExp(`/progress\\?view=${last}$`));
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', last);
	});

	// One test per width, so each stays well inside the 30 s timeout (the pair took 20.8 s on CI).
	for (const [width, height] of [
		[393, 659],
		[320, 640]
	] as const) {
		test(`every view has its How it’s worked out page: a link with the period, a title of its own, one column at ${width} px`, async ({
			page
		}) => {
			const views = [
				['overview', 'Progress', '/progress', 'Progress'],
				['strength', 'Strength', '/progress?view=strength', 'Strength'],
				['running', 'Running', '/progress?view=running', 'Running'],
				['muay-thai', 'Muay Thai', '/progress?view=muay-thai', 'Muay Thai'],
				['load', 'Training load', '/progress?view=load', 'Training load'],
				['consistency', 'Consistency', '/progress?view=consistency', 'Consistency'],
				['recovery', 'Recovery', '/progress?view=recovery', 'Recovery']
			] as const;
			await page.setViewportSize({ width, height });
			for (const [id, label, url, back] of views) {
				await gotoHydrated(page, url);
				const link = page.getByTestId('how-worked-out');
				await expect(link, `${id}: the How link`).toHaveText('How it’s worked out');
				expect(
					(await boxOf(link)).height,
					`${id}: the How link is a full target`
				).toBeGreaterThanOrEqual(44);
				await expect(link).toHaveAttribute('href', `/progress/${id}/how`);
				await gotoHow(page, id);
				// Its own title, its one h1, its method in terms, and the figures under it.
				await expect(page).toHaveTitle(
					`How it’s worked out · ${id === 'overview' ? '' : `${label} · `}Progress · Performance Coach`
				);
				await expect(page.getByRole('heading', { level: 1 })).toHaveText(
					'How the numbers are worked out'
				);
				expect(await page.locator('dt').count(), `${id}: the method`).toBeGreaterThan(0);
				await expect(page.getByTestId('progress-detail')).toHaveAttribute('data-view', id);
				await expect(page.getByTestId('progress-detail')).toHaveAttribute('data-detail', 'how');
				await expectNoSideScroll(page);
				// The way back is the view, then Back on the view.
				const toView = page.getByTestId('progress-back');
				await expect(toView).toContainText(back);
				await expect(toView).toHaveAttribute('href', url);
				await toView.click();
				await expect(page).toHaveURL(new RegExp(`${url.replace('?', '\\?')}$`));
				await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', id);
			}
		});
	}

	test('every view has its chart as numbers: a row under How, a page titled by its rows, its way back is How', async ({
		page
	}) => {
		await page.setViewportSize({ width: 393, height: 659 });
		const views = [
			['overview', 'Progress'],
			['strength', 'Strength'],
			['running', 'Running'],
			['muay-thai', 'Muay Thai'],
			['load', 'Training load'],
			['consistency', 'Consistency'],
			['recovery', 'Recovery']
		] as const;
		for (const [id, label] of views) {
			await gotoHydrated(page, `/progress/${id}/how`);
			// Under How's last part: a full 60 px row with a hairline over it, a link to the numbers.
			const row = page.getByTestId('see-numbers');
			await expect(row, `${id}: the row`).toContainText('See the numbers');
			expect((await boxOf(row)).height, `${id}: the row is 60 px`).toBeGreaterThanOrEqual(60);
			expect(await row.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe('1px');
			// No twin is left on How: the chart tables are the numbers'.
			await expect(page.getByTestId('chart-table'), `${id}: no twin on How`).toHaveCount(0);
			await gotoNumbers(page, id);
			// Titled by its rows ("Week by week"), or "As numbers" for a screen with no chart.
			const named = (await page.getByTestId('numbers-title').textContent())!.trim();
			expect(named, `${id}: its title`).toMatch(/^(Week by week|As numbers)$/);
			await expect(page).toHaveTitle(
				`${named} · ${id === 'overview' ? '' : `${label} · `}Progress · Performance Coach`
			);
			await expect(page.getByRole('heading', { level: 1 })).toHaveText(named);
			await expect(page.getByTestId('progress-detail')).toHaveAttribute('data-view', id);
			await expect(page.getByTestId('progress-detail')).toHaveAttribute('data-detail', 'numbers');
			await expectNoSideScroll(page);
			// Every chart's table is here, each closed, under its label.
			await expect(page.getByTestId('numbers-twins')).toContainText('Every chart’s numbers');
			await expect(page.getByTestId('chart-table').first()).not.toHaveAttribute('open', /.*/);
			// The way back is its How.
			const toHow = page.getByTestId('progress-back');
			await expect(toHow).toContainText('How it’s worked out');
			await expect(toHow).toHaveAttribute('href', `/progress/${id}/how`);
			await toHow.click();
			await expect(page.getByTestId('how-title')).toBeVisible();
		}
	});

	test('a chart as numbers lists the lead’s weeks newest first, this week first', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress/overview/numbers');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Week by week');
		await expect(page.getByTestId('numbers-title')).toHaveText('Week by week');
		const rows = page.getByTestId('numbers-row');
		await expect(rows.first()).toHaveAttribute('data-in-progress', 'true');
		await expect(rows.first()).toContainText('This week');
		// The row of the week in progress is set apart: 600, against the rest.
		const weights = await rows.evaluateAll((els) =>
			els.slice(0, 2).map((el) => getComputedStyle(el.querySelector('.name')!).fontWeight)
		);
		expect(Number(weights[0]), 'this week is semibold').toBeGreaterThanOrEqual(600);
		expect(Number(weights[1]), 'last week is not').toBeLessThan(600);
		// Last week's Monday as "{d} {Month}", its number the twin's cell for that week.
		const last = rows.nth(1);
		await expect(last).not.toHaveAttribute('data-in-progress', /.*/);
		const monday = new Date(`${addDays(seeded.weekStart, -7)}T00:00:00Z`).toLocaleDateString(
			'en-GB',
			{ day: 'numeric', month: 'long', timeZone: 'UTC' }
		);
		// The name is the date; the screen reader's words after it ("26 October, 16 km") are hidden.
		await expect(last.locator('.name')).toHaveText(new RegExp(`^${monday}\\b`));
		const twin = page.getByTestId('numbers-twins').getByTestId('chart-table').first();
		const twinRows = twin.locator('tbody tr');
		const cell = (await twinRows
			.nth((await twinRows.count()) - 2)
			.locator('td')
			.first()
			.textContent())!.trim();
		const shown = await last.getAttribute('data-value');
		if (shown === null) {
			// A row with no number is a gap: a week with no value (the twin's cell is '—') or a sum's
			// zero, a week off (its cell is '0'). Either says so in the row's words.
			expect(cell, 'a gap week is no data or a week off').toMatch(/^(—|0(\.0+)?\s*$)/);
			await expect(last).toContainText(/\bNo\b|Nothing/);
		} else expect(Number(shown)).toBeCloseTo(parseFloat(cell.replace(/,/g, '')), 1);
	});

	test('the How page keeps the period on its link and on its way back', async ({ page }) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, '/progress?view=strength&period=4w');
		await expect(page.getByTestId('how-worked-out')).toHaveAttribute(
			'href',
			'/progress/strength/how?period=4w'
		);
		await gotoHow(page, 'strength');
		await expect(periodLine(page)).toHaveAccessibleName('Last 4 weeks, change');
		await expect(page.getByTestId('progress-back')).toHaveAttribute(
			'href',
			'/progress?view=strength&period=4w'
		);
	});

	test('a page that does not exist behind a view is a 404, and one whose read failed says so and recovers', async ({
		page,
		context
	}) => {
		for (const path of [
			'/progress/nothing/how',
			'/progress/general/how',
			'/progress/strength/nothing',
			'/progress/strength/How',
			'/progress/strength/Numbers',
			'/progress/running/muscle-groups'
		])
			expect((await page.request.get(path)).status(), path).toBe(404);
		expect((await page.request.get('/progress/strength/how')).status()).toBe(200);
		expect((await page.request.get('/progress/strength/numbers')).status()).toBe(200);

		// The read fails (the test cookie): the page says so, keeps its title, and Try again recovers.
		await context.addCookies([{ name: 'pc-test-fail', value: 'progress-view', url: ORIGIN }]);
		// A numbers page whose read failed is titled by its view, not 'As numbers' as if it had no chart.
		await gotoHydrated(page, '/progress/strength/numbers');
		await expect(page.getByTestId('progress-failed')).toBeVisible();
		await expect(page).toHaveTitle('Strength · Progress · Performance Coach');
		await gotoHydrated(page, '/progress/strength/how');
		const failed = page.getByTestId('progress-failed');
		await expect(failed).toContainText('Your progress didn’t load');
		await expect(failed).toContainText('Your training is safe. Try again in a moment.');
		await expect(page).toHaveTitle('How it’s worked out · Strength · Progress · Performance Coach');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('How it’s worked out');
		await expect(page.getByTestId('progress-back')).toBeVisible();
		await expect(page.getByTestId('how-title')).toHaveCount(0);
		const retry = page.getByTestId('progress-retry');
		await expect(retry).toHaveRole('button');
		await expect(retry).toHaveText('Try again');
		await context.clearCookies({ name: 'pc-test-fail' });
		await retry.click();
		await expect(failed).toHaveCount(0);
		await expect(page.getByTestId('how-title')).toBeVisible();
	});

	test('a period link updates the numbers and the URL, and Back restores them', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress');
		// The line names the period shown, and says it changes it.
		await expect(periodLine(page)).toHaveAccessibleName('Last 12 weeks, change');
		await (await periodLink(page, 'Last 4 weeks')).click();
		await expect(page).toHaveURL(/\/progress\?period=4w$/);
		// The sheet goes as the navigation starts, and the focus goes back to the line.
		await expect(periodSheet(page)).toBeHidden();
		await expect(periodLine(page)).toBeFocused();
		await expect(content(page)).toHaveAttribute('aria-busy', 'false');
		await expect(periodLine(page)).toHaveAccessibleName('Last 4 weeks, change');
		await expectKpis(page, seeded, 4);
		await leaveHow(page);
		await expect(page).toHaveURL(/\/progress\?period=4w$/);

		// Reopened, the sheet marks the period shown, which closes it and goes nowhere.
		const shown = await periodLink(page, 'Last 4 weeks');
		await expect(shown).toHaveAttribute('aria-current', 'page');
		await shown.click();
		await expect(periodSheet(page)).toBeHidden();
		await expect(page).toHaveURL(/\/progress\?period=4w$/);

		await page.goBack();
		await expect(page).toHaveURL(/\/progress$/);
		await expect(periodLine(page)).toHaveAccessibleName('Last 12 weeks, change');
		await expect(content(page)).toHaveAttribute('aria-busy', 'false');
		await expectKpis(page, seeded, 12);
	});

	test('the period sheet: five periods in 60 px rows, the one shown checked, axe clean in both themes', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, '/progress');
		// The line is a full target, though it is drawn as words.
		const line = await boxOf(periodLine(page));
		expect(line.height, 'the period line is 44 px tall').toBeGreaterThanOrEqual(44);
		expect(line.width, 'the period line is 44 px wide').toBeGreaterThanOrEqual(44);
		await periodLink(page, 'Last 12 weeks');
		const sheet = periodSheet(page);
		await expect(sheet.getByRole('heading', { name: 'Look back over' })).toBeVisible();
		const links = sheet.getByRole('navigation', { name: 'Period', exact: true }).getByRole('link');
		const names = [
			'Last 4 weeks',
			'Last 12 weeks',
			'Last 6 months',
			'A year, the last 12 months',
			'Everything'
		];
		await expect(links).toHaveCount(names.length);
		for (const [i, name] of names.entries()) {
			await expect(links.nth(i)).toHaveAccessibleName(name);
			expect(Math.round((await boxOf(links.nth(i))).height), `${name} is 60 px tall`).toBe(60);
		}
		await expect(links.nth(1)).toHaveAttribute('aria-current', 'page');
		await expect(links.nth(1).locator('svg')).toHaveCount(1);
		await expect(links.nth(0).locator('svg')).toHaveCount(0);

		// The sheet has risen and its colours settled before the audit reads them: BottomSheet starts
		// its rise a frame after it opens, with the class `visible`.
		await expect(sheet).toHaveClass(/(^|\s)visible(\s|$)/);
		await settled(sheet);
		await expect
			.poll(() =>
				page.evaluate(() =>
					document
						.getAnimations()
						.every(
							(a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity
						)
				)
			)
			.toBe(true);
		await auditBothThemes(page, 'Progress, the period sheet');
		await captureScreen(page, testInfo, 'progress-period-sheet-phone');

		// Escape closes it, and the focus is back on the line.
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(periodLine(page)).toBeFocused();
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		// A chunk can still be on its way when a test ends: unroute first, so a handler whose
		// response is disposed with the page cannot fail a passed test.
		test.afterEach(async ({ page }) => {
			await page.unrouteAll({ behavior: 'ignoreErrors' });
		});

		test('a refetch holds the frame, dimmed and busy, and nothing shifts', async ({ page }) => {
			await gotoHydrated(page, '/progress');
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route('**/__data.json*', async (route) => {
				await held;
				await route.continue();
			});
			// The sheet opens first: the action is the tap on a period in it.
			const link = await periodLink(page, 'Last 6 months');
			await expectNoShift(page, {
				boxes: [
					periodLine(page),
					page.getByTestId('progress-statement'),
					page.getByTestId('progress-views')
				],
				action: async () => {
					await link.click();
					await expect(content(page)).toHaveAttribute('aria-busy', 'true');
				}
			});
			// Dimmed after a beat and inert, and a screen reader is told.
			await expect(content(page)).toHaveAttribute('inert');
			await expect
				.poll(() =>
					content(page)
						.locator(':scope > *')
						.first()
						.evaluate((el) => getComputedStyle(el).opacity)
				)
				.toBe('0.55');
			await expect(
				page.locator('[role="status"]').filter({ hasText: 'Loading the period…' })
			).toHaveCount(1);
			release();
			await expect(page).toHaveURL(/period=26w$/);
			await expect(content(page)).toHaveAttribute('aria-busy', 'false');
			await expectKpis(page, seeded, 26);
		});

		test('the sheet’s code failing to load says so under the line, and Try again opens it', async ({
			page
		}) => {
			// Only the period sheet's chunk carries its test id.
			let failing = true;
			await page.route('**/_app/immutable/**/*.js', async (route) => {
				const response = await route.fetch().catch(() => null);
				if (!response) return route.abort('internetdisconnected');
				const body = await response.text();
				if (failing && body.includes('period-sheet')) return route.abort('internetdisconnected');
				return route.fulfill({ response, body });
			});
			await gotoHydrated(page, '/progress');
			await periodLine(page).click();
			const failed = page.getByRole('alert').filter({ hasText: 'Couldn’t open the periods' });
			await expect(failed).toBeVisible();
			await expect(periodSheet(page)).toHaveCount(0);
			const retry = failed.getByRole('button', { name: 'Try again' });
			expect(
				(await boxOf(retry)).height,
				'Try again is at least 44 px tall'
			).toBeGreaterThanOrEqual(44);

			failing = false;
			await retry.click();
			// In place where the browser fetches a failed module again; Chromium keeps the failure, so
			// Progress reloads asking for the sheet (?tool=period), which opens once its code arrives.
			await expect(periodSheet(page)).toBeVisible({ timeout: 15_000 });
			await expect(failed).toHaveCount(0);
			await expect(
				periodSheet(page).getByRole('link', { name: 'Last 12 weeks', exact: true })
			).toHaveAttribute('aria-current', 'page');
			await periodSheet(page).getByRole('button', { name: 'Close' }).click();
			await expect(periodSheet(page)).toBeHidden();
			await expect(page).toHaveURL(/\/progress$/);
			// The line held the focus as the sheet was asked for, so the sheet gives it back there.
			await expect(periodLine(page)).toBeFocused();
		});

		test('the period shown, picked while another loads, goes back to it: the late one never lands', async ({
			page
		}) => {
			await gotoHydrated(page, '/progress');
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route('**/__data.json*', async (route) => {
				if (route.request().url().includes('period=4w')) await held;
				await route.continue();
			});
			await (await periodLink(page, 'Last 4 weeks')).click();
			await expect(content(page)).toHaveAttribute('aria-busy', 'true');
			await expect(periodSheet(page)).toBeHidden();

			// Reopened while 4 weeks loads, the sheet still marks 12 weeks; tapped, it is the way back.
			const shown = await periodLink(page, 'Last 12 weeks');
			await expect(shown).toHaveAttribute('aria-current', 'page');
			await shown.click();
			await expect(periodSheet(page)).toBeHidden();
			await expect(page).toHaveURL(/\/progress\?period=12w$/);
			await expect(content(page)).toHaveAttribute('aria-busy', 'false');

			// Released, the held request finishes, or fails when the router has dropped it: either way
			// its answer has had its chance to land.
			const isLate = (request: Request) => request.url().includes('period=4w');
			const late = Promise.race([
				page.waitForEvent('requestfinished', isLate),
				page.waitForEvent('requestfailed', isLate)
			]);
			release();
			await late;
			// The late response has had its chance to land: for half a second after it, the address and
			// the line stay on 12 weeks. A state seen once that is not theirs is kept, so the poll fails
			// on a landing even if something put the 12 weeks back.
			const kept = '/progress?period=12w · Last 12 weeks, change';
			const until = Date.now() + 500;
			let landed: string | undefined;
			await expect
				.poll(
					async () => {
						const now = await page.evaluate(
							() =>
								`${location.pathname}${location.search} · ${document
									.querySelector('[data-testid="progress-period"]')
									?.getAttribute('aria-label')}`
						);
						if (now !== kept) landed ??= now;
						return landed ?? (Date.now() >= until ? now : 'holding');
					},
					{ message: 'the late 4 weeks never land', intervals: [50], timeout: 5_000 }
				)
				.toBe(kept);
			await expectKpis(page, seeded, 12);
		});
	});

	test('arriving with ?tool=period opens the sheet, and a pick leaves no ?tool=period for Back', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress?tool=period');
		await expect(periodSheet(page)).toBeVisible();
		await (await periodLink(page, 'Last 4 weeks')).click();
		await expect(page).toHaveURL(/\/progress\?period=4w$/);
		await expect(periodSheet(page)).toBeHidden();
		await expect(periodLine(page)).toBeFocused();
		await expect(content(page)).toHaveAttribute('aria-busy', 'false');

		await page.goBack();
		await expect(page).toHaveURL(/\/progress$/);
		await expect(periodLine(page)).toHaveAccessibleName('Last 12 weeks, change');
		await expect(periodSheet(page)).toBeHidden();
	});

	test('offline, the period line says so, and a pick in the open sheet and a view tap are cancelled: the URL and numbers stay', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		await gotoHydrated(page, '/progress');
		// What the screen says now: its sentence and its views' rows (How is a page, not on it).
		const said = async () => ({
			statement: await page.getByTestId('progress-statement').textContent(),
			views: await page.getByTestId('progress-views').innerText()
		});
		const before = await said();
		expect(before.views).not.toBe('');
		// The sheet open as the connection goes.
		const link = await periodLink(page, 'Last 4 weeks');
		await context.setOffline(true);
		// The line is words, not a control: nothing to open.
		await expect(page.getByTestId('progress-offline')).toHaveText(
			'Offline. Showing the last 12 weeks as loaded'
		);
		await expect(periodLine(page)).toHaveCount(0);
		// A pick is cancelled; the sheet closes, and its button gone, the words take the focus.
		await link.click();
		await expect(periodSheet(page)).toBeHidden();
		await expect(page.getByTestId('progress-offline')).toBeFocused();
		await expect(page).toHaveURL(/\/progress$/);
		await page.getByTestId('row-strength').click();
		await expect(page).toHaveURL(/\/progress$/);
		expect(await said()).toEqual(before);
		await context.setOffline(false);
		await expect(page.getByTestId('progress-offline')).toHaveCount(0);
		await expect(periodLine(page)).toHaveAccessibleName('Last 12 weeks, change');
	});

	test('a failed load shows Retry inside the screen, and Retry recovers', async ({
		page,
		context
	}) => {
		await context.addCookies([{ name: 'pc-test-fail', value: 'progress', url: ORIGIN }]);
		await gotoHydrated(page, '/progress');
		const failed = page.getByTestId('progress-failed');
		await expect(failed).toContainText('Your progress didn’t load');
		await expect(page.getByRole('heading', { level: 1, name: 'Progress' })).toBeVisible();
		await expect(page.getByTestId('error-view')).toHaveCount(0);

		// Try again is the button itself (S5), not a wrapper around it.
		const retry = page.getByTestId('progress-retry');
		await expect(retry).toHaveRole('button');
		await expect(retry).toHaveText('Try again');
		await context.clearCookies({ name: 'pc-test-fail' });
		await retry.click();
		await expect(failed).toHaveCount(0);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'history');
		await expectKpis(page, seeded, 12);
	});

	test('the profile’s units win: the device set to lb, the profile in kg, Progress shows kg', async ({
		page
	}) => {
		await page.addInitScript(() =>
			localStorage.setItem('pc:prefs:v1', '{"theme":"dark","units":"lb","distance":"mi"}')
		);
		await gotoHydrated(page, '/progress');
		await gotoHow(page);
		await expect(tile(page, 'tonnage')).toContainText(' kg');
		await expect(tile(page, 'tonnage')).not.toContainText(' lb');
		await expect(tile(page, 'mileage')).toContainText(' km');
		await expect(tile(page, 'mileage')).not.toContainText(' mi');
	});

	test('the server links the view’s stylesheet, render-blocking', async ({ page }) => {
		const response = await page.request.get('/progress');
		expect(response.ok()).toBe(true);
		const html = await response.text();
		const hrefs = [...html.matchAll(/<link\b[^>]*>/g)]
			.map(([tag]) => tag)
			.filter((tag) => /\brel="stylesheet"/.test(tag))
			.map((tag) => /\bhref="([^"]+)"/.exec(tag)![1]!);
		const sheets: string[] = [];
		for (const href of hrefs) {
			const sheet = await page.request.get(new URL(href, `${ORIGIN}/progress`).pathname);
			sheets.push(await sheet.text());
		}
		expect(sheets.some((css) => css.includes('pc-progress-screen'))).toBe(true);
		expect(html).toContain('pc-progress-screen');
	});

	test('axe is clean in both themes, and the phone screen is captured', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, '/progress');
		await auditBothThemes(page, 'Progress overview');
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'progress-overview-phone');
	});

	test('on a phone, labels, values and verdicts stay inside their tiles, and the workout’s stats in theirs', async ({
		page
	}) => {
		await page.setViewportSize({ width: 393, height: 852 });
		await gotoHydrated(page, '/progress');
		await expectKpis(page, seeded, 12);
		await page.waitForFunction(() => document.fonts.status === 'loaded');
		expect(await rowMisfits(page)).toEqual([]);
		await expectWorkoutStatsFit(page);
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('tiles, chart totals and the workout’s stats neither overlap nor overflow', async ({
			page
		}) => {
			await gotoHydrated(page, '/progress');
			await expectKpis(page, seeded, 12);
			await page.waitForFunction(() => document.fonts.status === 'loaded');
			expect(await rowMisfits(page)).toEqual([]);
			await expectWorkoutStatsFit(page);
		});

		test('How it’s worked out is one readable column with its back link, its figures stacked, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, '/progress');
			await gotoHow(page);
			const detail = page.getByTestId('progress-detail');
			await expect(detail).not.toHaveAttribute('data-layout', /./);
			await expectMainCentred(page, await tokenPx(page, '--content-readable'));
			// The top line starts 48 px down (Today's rule), and the back link shows at a desk, to
			// Progress over the same period.
			const back = page.getByTestId('progress-back');
			await expect(back).toBeVisible();
			await expect(back).toHaveAttribute('href', '/progress');
			await expect(back).toContainText('Progress');
			await expect(detail.locator('.top')).toHaveCSS('margin-top', '48px');
			await expect(page.getByRole('heading', { level: 1 })).toHaveText(
				'How the numbers are worked out'
			);
			// Its figures stack in the column, one under another.
			const boxes = [];
			for (const id of KPIS) boxes.push(await boxOf(tile(page, id)));
			for (const [i, box] of boxes.entries())
				if (i > 0)
					expect(box.y, `${KPIS[i]} is under the one before`).toBeGreaterThan(
						boxes[i - 1]!.y + boxes[i - 1]!.height - 1
					);
			for (const width of DESKTOP_WIDTHS) {
				await page.setViewportSize({ width, height: 900 });
				await expectNoSideScroll(page);
			}
			await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
			await expectNoSideScroll(page);
			await page.setViewportSize(DESKTOP.viewport);
			await auditBothThemes(page, 'Progress, how it’s worked out, desktop');
			await captureScreen(page, testInfo, 'progress-how-desktop');
		});

		test('the list sits left of the lead behind a hairline, from 1024 to 1920 px, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, '/progress');
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-layout', 'split');
			await expectMainCentred(page, await tokenPx(page, '--content-profile'));
			const list = page.getByTestId('progress-list');
			const lead = page.getByTestId('progress-lead');
			await expect(lead).toHaveCSS('border-left-style', 'solid');
			await expect(lead).toHaveCSS('border-left-width', '1px');
			// The list's column: the period line over the title, the subline, the views, Look back,
			// then the How link under them (D16).
			const title = await boxOf(page.getByRole('heading', { level: 1, name: 'Progress' }));
			const period = await boxOf(periodLine(page));
			expect(period.y + period.height, 'the period line sits over the title').toBeLessThanOrEqual(
				title.y
			);
			await expect(page.getByTestId('progress-subline')).toBeVisible();
			const how = await boxOf(page.getByTestId('how-worked-out'));
			const lookBack = await boxOf(page.getByTestId('progress-look-back'));
			expect(how.y, 'How sits under Look back').toBeGreaterThanOrEqual(
				lookBack.y + lookBack.height - 1
			);
			expect(Math.abs(how.x - lookBack.x), 'How is in the list’s column').toBeLessThanOrEqual(1);
			expect(how.height, 'the How link is a full target').toBeGreaterThanOrEqual(44);
			// The lead: the chart's last weeks under it, newest first, four at most.
			const recent = page.getByTestId('recent-week');
			await expect(recent.first()).toBeVisible();
			expect(await recent.count()).toBeLessThanOrEqual(4);
			await expect(recent.first()).toContainText('Week of ');
			// The list's column is the taller one (its last row is the How link, below the lead's last
			// week), so the lead's grid is stretched to it: the gaps below only prove the lead's
			// `align-content: start` while that holds. Say so, so a shorter list cannot make them pass
			// without testing it (the recovery test below guards the same rule from the other side).
			const last = await boxOf(recent.last());
			expect(how.y + how.height, 'the list’s column is the taller').toBeGreaterThan(
				last.y + last.height
			);
			// The lead keeps 8.2's spacing at its top all the same: 40 from its subject to the
			// sentence and on to the chart, 28 from the chart's ends to its last weeks.
			await expect(lead.getByTestId('progress-window')).toHaveCount(0);
			await expectGaps(lead, [
				['subject to sentence', SUBJECT, SENTENCE, 40],
				['sentence to chart', SENTENCE, PLOT, 40],
				[
					'chart’s ends to its last weeks',
					ENDS,
					{ at: '[data-testid="recent-week"]', by: 'box' },
					28
				]
			]);
			for (const width of DESKTOP_WIDTHS) {
				await page.setViewportSize({ width, height: 900 });
				const [l, r] = [await boxOf(list), await boxOf(lead)];
				expect(r.x, `${width} px: the lead sits right of the list`).toBeGreaterThanOrEqual(
					l.x + l.width
				);
				await expectNoSideScroll(page);
			}
			// Just below a desk, one column: the list under the lead, its subline and recent weeks not drawn.
			await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
			await expectNoSideScroll(page);
			expect((await boxOf(list)).y).toBeGreaterThan((await boxOf(lead)).y);
			await expect(page.getByTestId('progress-subline')).toBeHidden();
			await expect(recent.first()).toBeHidden();
			await page.setViewportSize(DESKTOP.viewport);
			await auditBothThemes(page, 'Progress overview, desktop');
			await captureScreen(page, testInfo, 'progress-overview-desktop');
		});

		test('Tab goes from the period to the chart, the views, Look back, then How', async ({
			page
		}) => {
			await gotoHydrated(page, '/progress');
			// The chart's body is code-split: its one stop is there once it has loaded.
			await expect(
				page
					.getByTestId('progress-chart')
					.locator('[data-testid="line-chart"], [data-testid="bar-chart"]')
			).toBeVisible();
			const views = await linksIn(page.getByTestId('progress-views'));
			expect(views.length, 'the views are links').toBeGreaterThan(0);
			const order = ['chart', ...views, 'workout-history-row', 'reviews-row', 'how-worked-out'];
			expect(await tabsFrom(page, periodLine(page), order.length)).toEqual(order);
		});

		test('a view whose list did not load stands alone with its back link, and the home is read again on the way back', async ({
			page,
			context
		}) => {
			// The layout's read of the home fails, the page's read of the view does not (load.ts).
			await context.addCookies([{ name: 'pc-test-fail', value: 'progress-home', url: ORIGIN }]);
			await gotoHydrated(page, '/progress?view=strength');
			const screen = page.getByTestId('progress-screen');
			await expect(page.getByTestId('progress-view')).toBeVisible();
			await expect(screen).not.toHaveAttribute('data-layout', /./);
			await expectMainCentred(page, await tokenPx(page, '--content-readable'));
			await expect(page.getByTestId('progress-list')).toHaveCount(0);
			await expect(page.getByTestId('progress-failed')).toHaveCount(0);
			const back = page.getByTestId('progress-back');
			await expect(back).toBeVisible();

			// The read works again: back on the home it is read anew, and never says it did not load.
			await context.clearCookies({ name: 'pc-test-fail' });
			await page.evaluate(() => {
				const seen = { failed: false };
				new MutationObserver(() => {
					if (document.querySelector('[data-testid="progress-failed"]')) seen.failed = true;
				}).observe(document.body, { childList: true, subtree: true });
				Object.assign(window, { failedSeen: seen });
			});
			await back.click();
			await expect(page).toHaveURL(/\/progress$/);
			await expect(page.getByTestId('progress-lead')).toBeVisible();
			await expect(screen).toHaveAttribute('data-layout', 'split');
			await expect(page.getByTestId('progress-list')).toBeVisible();
			const failedSeen = await page.evaluate(
				() => (window as unknown as { failedSeen: { failed: boolean } }).failedSeen.failed
			);
			expect(failedSeen, 'the home never said it did not load').toBe(false);
		});

		test('a view that did not load says so in its column, beside the list, which stays', async ({
			page,
			context
		}) => {
			// The page's read of the view fails, the layout's read of the home does not (load.ts).
			await context.addCookies([{ name: 'pc-test-fail', value: 'progress-view', url: ORIGIN }]);
			await gotoHydrated(page, '/progress?view=running');
			const failed = page.getByTestId('progress-failed');
			await expect(failed).toContainText('Your progress didn’t load');
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-layout', 'split');
			const list = page.getByTestId('progress-list');
			await expect(list).toBeVisible();
			await expect(list.getByTestId('row-running')).toHaveAttribute('aria-current', 'page');
			const [l, f] = [await boxOf(list), await boxOf(failed)];
			expect(f.x, 'the failed view is the column right of the list').toBeGreaterThanOrEqual(
				l.x + l.width
			);
			await expect(failed).toHaveCSS('border-left-width', '1px');
			await expectNoSideScroll(page);

			await context.clearCookies({ name: 'pc-test-fail' });
			await page.getByTestId('progress-retry').click();
			await expect(failed).toHaveCount(0);
			await expect(page.getByTestId('progress-view')).toBeVisible();
			await expect(list.getByTestId('row-running')).toHaveAttribute('aria-current', 'page');
		});

		test.describe('with the requests seen', () => {
			// page.waitForResponse sees a page's own data requests when no service worker serves them.
			test.use({ serviceWorkers: 'block' });

			test('a view picked from the list swaps the column beside it: the list stays, its read not run again', async ({
				page
			}) => {
				await gotoHydrated(page, '/progress');
				await expect(page).toHaveTitle('Progress · Performance Coach');
				const list = page.getByTestId('progress-list');
				// The nodes of each data request's answer, read by the route that fetches it and hands the
				// page the same answer: the browser's own buffer of a response (what `response.json()`
				// reads) is dropped once a navigation follows, even when it is read as the answer lands.
				type Nodes = ({ type: string } | null)[];
				const waiting: { search: string; resolve: (nodes: Nodes) => void }[] = [];
				await page.route(/\/__data\.json/, async (route) => {
					const response = await route.fetch();
					const nodes = ((await response.json()) as { nodes: Nodes }).nodes;
					for (const wait of waiting.filter((w) => route.request().url().includes(w.search)))
						wait.resolve(nodes);
					await route.fulfill({ response });
				});
				const dataFor = (search: string) =>
					new Promise<Nodes>((resolve, reject) => {
						const timer = setTimeout(
							() => reject(new Error(`no data request for ${search}`)),
							20_000
						);
						waiting.push({
							search,
							resolve: (nodes) => {
								clearTimeout(timer);
								resolve(nodes);
							}
						});
					});
				// Every data request from here: picking a view asks for one, and never the home after it.
				const asked: string[] = [];
				page.on('request', (request) => {
					if (new URL(request.url()).pathname === '/progress/__data.json')
						asked.push(request.url());
				});
				const running = dataFor('view=running');
				await expectNoShift(page, {
					boxes: [
						periodLine(page),
						page.getByRole('heading', { level: 1, name: 'Progress' }),
						list.getByTestId('row-strength'),
						page.getByTestId('reviews-row')
					],
					action: async () => {
						await list.getByTestId('row-running').click();
						await expect(page.getByTestId('progress-screen')).toHaveAttribute(
							'data-view',
							'running'
						);
					}
				});
				// The data request carries the page's load alone: the layout's, the list, is skipped.
				const nodes = await running;
				expect(nodes.at(-1)?.type, 'the view’s own load').toBe('data');
				expect(
					nodes.slice(0, -1).map((node) => node?.type ?? 'none'),
					'the layouts are not run again'
				).not.toContain('data');
				// Frames after the view landed (expectNoShift waits for them), when a read of the home
				// would have been asked for: none was, on the same day (home-read.ts).
				expect(asked, 'one data request, the view’s').toHaveLength(1);
				await expect(list.getByTestId('row-running')).toHaveAttribute('aria-current', 'page');
				await expect(list.locator('[aria-current="page"]')).toHaveCount(1);
				await expect(page.getByTestId('progress-view')).toBeVisible();
				await expect(page.getByTestId('progress-back')).toBeHidden();
				// The view's own title, which SvelteKit's announcer reads on the switch.
				await expect(page).toHaveTitle('Running · Progress · Performance Coach');

				// Another period is another list: the layout's read runs with it.
				const later = dataFor('period=4w');
				await (await periodLink(page, 'Last 4 weeks')).click();
				await expect(page).toHaveURL(/\/progress\?view=running&period=4w$/);
				const again = await later;
				expect(again.at(-2)?.type, 'the list’s load, for the new period').toBe('data');
				await expect(list.getByTestId('row-running')).toHaveAttribute('aria-current', 'page');
			});
		});
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('the server renders the numbers, verdicts and table twins, and period links navigate', async ({
			page
		}) => {
			await page.goto('/progress?period=4w');
			await expect(page.getByTestId('progress-chart').getByTestId('chart-no-js')).toHaveText(
				'Chart needs JavaScript'
			);
			// How it’s worked out is a link: without JavaScript it is followed as one.
			await page.getByTestId('how-worked-out').click();
			await expect(page).toHaveURL(/\/progress\/overview\/how\?period=4w$/);
			await expectKpis(page, seeded, 4, false);
			await expect(tile(page, 'mileage').getByTestId('verdict')).toHaveText(
				'Real improvement over the last 12 weeks'
			);
			// Its "See the numbers" row is another: the table twins are on that page.
			await gotoNumbers(page);

			// Each table twin holds its values: 4 complete weeks and this one, so far.
			const load = page.getByTestId('chart-load');
			const rows = load.getByTestId('chart-table').locator('tbody tr');
			await expect(rows).toHaveCount(5);
			await expect(rows.last()).toHaveAttribute('data-in-progress', 'true');
			const lastWeek = periodOf(seeded, 1);
			const { loadAu } = await figuresBetween(lastWeek.from, lastWeek.to, seeded.today);
			const total = await rows.nth(3).locator('td').last().textContent();
			expect(Number(total!.replace(/,/g, ''))).toBeCloseTo(loadAu, 0);
			for (const lift of await page.getByTestId('chart-lift').all()) {
				await expect(lift.getByTestId('chart-table').locator('tbody tr')).toHaveCount(5);
			}
			// The squat's last complete week is that week's one session's best e1RM (kg profile).
			const squat = page.getByTestId('chart-lift').filter({ hasText: /squat/i });
			const best = await e1rmChange('back_squat', lastWeek.from, lastWeek.to);
			const cell = squat.getByTestId('chart-table').locator('tbody tr').nth(3).locator('td');
			expect(parseFloat((await cell.textContent())!.replace(/,/g, ''))).toBeCloseTo(best!.last, 0);

			// The period links on the page keep its path, on the numbers and on How.
			await tapPeriod(page, 'Last 12 weeks');
			await expect(page).toHaveURL(/\/progress\/overview\/numbers\?period=12w$/);
			await expect(page.getByTestId('numbers-row').first()).toHaveAttribute(
				'data-in-progress',
				'true'
			);
			await page.getByTestId('progress-back').click();
			await expect(page).toHaveURL(/\/progress\/overview\/how$/);
			await expectKpis(page, seeded, 12, false);
		});
	});
});

test.describe('a history with no recovery notes', () => {
	test.beforeAll(async ({ request }) => {
		// The review fixtures' block: three weeks of lifting, runs and Muay Thai, and no note.
		await seedAnalytics(request, 'week-complete');
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('a view shorter than the list keeps its spacing at the top of its column', async ({
			page
		}) => {
			await gotoHydrated(page, '/progress?view=recovery');
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-layout', 'split');
			const view = page.getByTestId('progress-view');
			const lead: Part = { at: '[data-testid="recovery-intro"] > .state-lead', by: 'words' };
			await expect(page.getByTestId('progress-statement')).toContainText('No recovery notes yet');
			await expect(view.getByTestId('recovery-intro')).toBeVisible();
			const how = await boxOf(view.getByTestId('how-worked-out'));
			const list = await boxOf(page.getByTestId('progress-list'));
			expect(how.y + how.height, 'the view is shorter than the list').toBeLessThan(
				list.y + list.height
			);
			// 40 from the view's name to its sentence (8.2); the state's line and How each 36 under the
			// one before, as on a phone.
			await expectGaps(view, [
				['name to sentence', SUBJECT, SENTENCE, 40],
				['sentence to its line', SENTENCE, lead, 36],
				['line to How', lead, { at: '[data-testid="how-worked-out"]', by: 'box' }, 36]
			]);
		});
	});
});

test.describe('a new owner', () => {
	test.afterAll(async () => {
		await resetAnalytics();
	});

	test('with nothing logged: what appears and when, and no ghost chart', async ({
		page,
		request
	}) => {
		await seedAnalytics(request, 'new-user');
		await gotoHydrated(page, '/progress');
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'new');
		await expect(page.getByTestId('progress-statement')).toHaveText('Nothing to read yet');
		await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		await expect(page.locator('svg.ghost-chart')).toHaveCount(0);
		await auditBothThemes(page, 'Progress, new owner');
		// What appears and when is on its How page: the timeline of the first weeks.
		await gotoHow(page);
		const timeline = page.locator('[data-testid^="timeline-"]');
		await expect(timeline).toHaveCount(6);
		await expect(page.getByTestId('how-page')).toContainText('Personal records');
		await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		await expect(page.locator('svg.ghost-chart')).toHaveCount(0);
		await auditBothThemes(page, 'Progress, new owner, how it’s worked out');
	});

	test('in the first week: the week so far, and when totals and trends arrive', async ({
		page,
		request
	}) => {
		// The fixture logs the week up to yesterday, and on a Monday today's first session: every day
		// of the week has something logged.
		await seedAnalytics(request, 'first-week');
		await gotoHydrated(page, '/progress');
		await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'first_week');
		await expect(page.getByRole('heading', { name: 'Your first week is under way' })).toBeVisible();
		await gotoHow(page);
		await expect(page.getByTestId('timeline-verdicts')).toContainText('Trend verdicts');
		await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		await expect(tile(page, 'sessions').getByTestId('so-far')).toContainText('This week so far:');
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('nothing yet is one column, its sentence well down it, axe clean in both themes', async ({
			page,
			request
		}, testInfo) => {
			await seedAnalytics(request, 'new-user');
			await gotoHydrated(page, '/progress');
			const screen = page.getByTestId('progress-screen');
			await expect(screen).toHaveAttribute('data-stage', 'new');
			await expect(screen).not.toHaveAttribute('data-layout', /./);
			await expectMainCentred(page, await tokenPx(page, '--content-readable'));
			await expect(page.getByTestId('progress-statement')).toHaveText('Nothing to read yet');
			await expect(page.getByTestId('progress-statement')).toHaveCSS('padding-top', '272px');
			await expect(page.getByTestId('progress-subline')).toHaveCount(0);
			await expect(page.getByTestId('progress-list')).toBeVisible();
			for (const width of DESKTOP_WIDTHS) {
				await page.setViewportSize({ width, height: 900 });
				await expectNoSideScroll(page);
			}
			await page.setViewportSize(DESKTOP.viewport);
			await auditBothThemes(page, 'Progress, new owner, desktop');
			await captureScreen(page, testInfo, 'progress-new-desktop');
		});

		test('a view opened in the first week is one column, with its back link and no list', async ({
			page,
			request
		}) => {
			// The home is in a state (the first week), which stands in for the views' rows.
			await seedAnalytics(request, 'first-week');
			await gotoHydrated(page, '/progress?view=strength');
			await expect(page.getByTestId('progress-view')).toBeVisible();
			await expect(page.getByTestId('progress-screen')).not.toHaveAttribute('data-layout', /./);
			await expectMainCentred(page, await tokenPx(page, '--content-readable'));
			await expect(page.getByTestId('progress-back')).toBeVisible();
			await expect(page.getByTestId('progress-list')).toHaveCount(0);
			await expectNoSideScroll(page);
		});
	});
});
