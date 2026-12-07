/**
 * Progress → Body weight (src/routes/(app)/progress, v2/18c): the home's Body weight row opens a
 * view with one sentence over the weight, one plain line (the trend, and the goal's line quiet
 * under it), the two newest weigh-ins and, under How it’s worked out, the figures and the table
 * twin. What each state says is the spec's (3.3, 3.4 and 4): a steady weight, nothing logged, the
 * first week, a stale weight, an empty period, a goal the weight is behind; and at a desk the view
 * is the column beside the list, picked, from 1024 to 1920 px.
 *
 * Seeded through the app (`/progress?/logWeight`, the form action the screens post to) and a goal
 * by SQL, at days counted back from the owner's today `T` (SQL, from the profile's zone). The test
 * formats its own words (never the app's words module): a weight has a no-break space before its
 * unit, a day is 'Monday 16 November'. Fixtures, by the spec's names:
 *   A, steady:      80.0 kg on each of T−20 … T−1 (the trend is exactly 80.0)
 *   B, nothing:     no weigh-in
 *   C, first week:  80.0 kg on T−2 and T−1
 *   D, stale:       80.0 kg on T−30 … T−10
 *   E, empty period: 80.0 kg on T−50 … T−40, visited over 4 weeks
 *   F, behind:      A, and a goal from T−21 at 79.0 to 78.0 by T+70 (the line today is 78.77)
 * Logging, changing and Weigh-ins (v2/18d, 18e), and the goal's sheet (18f) are not here yet.
 *
 * Serial: the owner and the history are shared by every browser and worker.
 */
import { expect, test, type APIRequestContext, type Page, type Route } from '@playwright/test';
import { addDays, mondayOf, weekdayOf, type IsoDate } from '../src/lib/domain/calendar';
import { WEEKDAY_INFO } from '../src/lib/domain/profile/catalog';
import { ANALYTICS_TZ, auditBothThemes, resetAnalytics, seedAnalytics } from './analytics-support';
import {
	BELOW_DESKTOP_WIDTH,
	DESKTOP,
	DESKTOP_WIDTHS,
	boxOf,
	expectGaps,
	expectNoSideScroll,
	type Part
} from './desktop';
import { captureScreen, gotoHydrated, profileAction, query } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const NBSP = '\u00a0';
const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

/** A weight as the screen says it: one decimal, a no-break space, the unit. */
const kg = (value: number) => `${value.toFixed(1)}${NBSP}kg`;
/** '−0.2 kg': a change with the minus sign the app writes. */
const minus = (value: number) => `\u2212${value.toFixed(1)}${NBSP}kg`;
const month = (day: IsoDate) => MONTHS[Number(day.slice(5, 7)) - 1]!;
const dayMonth = (day: IsoDate) => `${Number(day.slice(8))} ${month(day)}`;
const longDay = (day: IsoDate) => `${WEEKDAY_INFO[weekdayOf(day)].label} ${dayMonth(day)}`;
const sundayOf = (day: IsoDate) => addDays(mondayOf(day), 6);

/** The view's address, over the default period unless one is given. */
const VIEW = '/progress?view=weight';

/**
 * Start from a blank owner and say the owner's day: a weigh-in makes the profile whose zone fixes
 * it (SQL, as profile-body does), and goes again, so the fixture starts from nothing.
 */
async function ownersDay(request: APIRequestContext): Promise<IsoDate> {
	await resetAnalytics();
	await profileAction(request, '/progress?/logWeight', { value: 80, unit: 'kg' });
	const [row] = await query<{ day: string }>(
		`select (now() at time zone p.time_zone)::date::text as day from athlete_profiles p`
	);
	await query('delete from body_weight_entries');
	return row!.day as IsoDate;
}

/** 80.0 kg on each day from `T + from` to `T + to`, through the form action the screens post to. */
async function weighIns(request: APIRequestContext, day: IsoDate, from: number, to: number) {
	for (let n = from; n <= to; n++)
		await profileAction(request, '/progress?/logWeight', {
			value: 80,
			unit: 'kg',
			measuredOn: addDays(day, n)
		});
}

/** F's goal: a loss from 79.0 kg 21 days ago to 78.0 kg in 70 days, active, for the one owner. */
async function behindGoal(day: IsoDate) {
	await query(
		`insert into weight_goals (owner_id, unit, start_on, start_weight, target_weight, target_on, source)
		 select id, 'kg', $1::date, 79, 78, $2::date, 'log' from owners`,
		[addDays(day, -21), addDays(day, 70)]
	);
}

/** The parts of the column the spec measures between (v2/18 3.8 and 7). */
const SENTENCE: Part = { at: '[data-testid="progress-statement"]', by: 'words' };
const PLOT: Part = { at: '[data-testid="progress-chart"] [data-testid="chart-plot"]', by: 'box' };
const ENDS: Part = { at: '[data-testid="chart-ends"]', by: 'box' };
const FIRST_ENTRY: Part = { at: '[data-testid="weigh-in"]', by: 'box' };
const LAST_ROW: Part = { at: '[data-testid="weight-rows"] li:last-child', by: 'box' };
const HOW: Part = { at: '[data-testid="how-worked-out"] > summary', by: 'box' };
const SUBJECT: Part = { at: ':scope > .label', by: 'words' };

/** Every built script, and a string only InlineHow's chunk holds (its method list's hashed class). */
const IMMUTABLE_JS = '**/_app/immutable/**/*.js';
const HOW_CHUNK_MARK = '<dl class="method svelte-';

/**
 * Holds the chunk that holds Body weight's How until `gate` resolves, then fails it (as a lost
 * connection does) or, with `serve`, lets it through; counts the asks.
 */
async function failHowChunk(page: Page, gate?: Promise<void>, serve = false) {
	const asked = { count: 0 };
	await page.route(IMMUTABLE_JS, async (route: Route) => {
		const response = await route.fetch().catch(() => null);
		if (!response) return route.abort('internetdisconnected');
		const body = await response.text();
		if (!body.includes(HOW_CHUNK_MARK)) return route.fulfill({ response, body });
		asked.count++;
		await gate;
		return serve ? route.fulfill({ response, body }) : route.abort('internetdisconnected');
	});
	return asked;
}

/** The chart's body has loaded (it is code-split): its line is drawn. */
const chartDrawn = (page: Page) => expect(page.getByTestId('line-chart')).toBeVisible();

/** Opens How it’s worked out by its own summary (each table twin inside has one too). */
async function openHow(page: Page) {
	const how = page.getByTestId('how-worked-out');
	if (!(await how.evaluate((el) => (el as HTMLDetailsElement).open)))
		await how.locator(':scope > summary').click();
}

test.describe('a steady weight (A)', () => {
	let T: IsoDate;
	test.beforeAll(async ({ request }) => {
		T = await ownersDay(request);
		await weighIns(request, T, -20, -1);
	});

	test('the home’s Body weight row opens its view, titled for it', async ({ page }) => {
		await gotoHydrated(page, '/progress');
		const row = page.getByRole('link', { name: /^Body weight, 80\.0\skg$/ });
		await expect(row).toHaveAttribute('href', VIEW);
		await row.click();
		await expect(page).toHaveURL(VIEW);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'weight');
		await expect(page).toHaveTitle('Body weight · Progress · Performance Coach');
		await expect(page.getByTestId('progress-back')).toHaveText('Progress');
	});

	test.describe('How’s code', () => {
		// page.route does not see requests from a page the service worker controls on WebKit.
		test.use({ serviceWorkers: 'block' });

		test('on a page from the server, How stays as sent: an open table twin stays open, and its code is not fetched', async ({
			page
		}) => {
			const asked = await failHowChunk(page);
			await gotoHydrated(page, VIEW);
			await chartDrawn(page);
			await openHow(page);
			const twin = page.getByTestId('chart-weight').getByTestId('chart-table');
			await twin.locator(':scope > summary').click();
			await expect(twin.getByRole('table')).toBeVisible();
			await page.waitForLoadState('networkidle');
			await expect(twin.getByRole('table')).toBeVisible();
			await expect(page.getByTestId('figure-weight-trend')).toBeVisible();
			expect(asked.count, 'asks for How’s code').toBe(0);
		});

		test('after a client navigation, How is busy until its code arrives; with the code gone, opening How reloads the page, which draws How in full', async ({
			page
		}) => {
			let release!: () => void;
			const asked = await failHowChunk(page, new Promise<void>((resolve) => (release = resolve)));
			await gotoHydrated(page, '/progress');
			await page.getByRole('link', { name: /^Body weight, 80\.0\skg$/ }).click();
			await expect(page).toHaveURL(VIEW);
			const how = page.getByTestId('how-worked-out');
			const body = how.locator(':scope > .how-body');
			await expect(body).toHaveAttribute('aria-busy', 'true');
			await expect(body).toBeEmpty();
			await expect.poll(() => asked.count).toBeGreaterThan(0);
			// The code is gone (a deploy took it): the first miss is quiet, opening How is the second.
			const reloaded = page.waitForEvent('load');
			release();
			await how.locator(':scope > summary').click();
			await reloaded;
			await expect(page.getByTestId('how-worked-out')).toBeVisible();
			await openHow(page);
			await expect(page.getByTestId('figure-weight-trend')).toHaveAttribute('data-value', '80');
			await expect(page.getByTestId('chart-weight').locator('tbody tr')).toHaveCount(13);
		});
	});

	test('a steady weight: one sentence, one line, the two newest weigh-ins', async ({ page }) => {
		const first = month(sundayOf(addDays(T, -20)));
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('progress-statement')).toContainText(
			`Your weight has held at ${kg(80)} since ${first}`
		);
		await chartDrawn(page);
		const ends = page.getByTestId('chart-ends');
		await expect(ends.locator('.from')).toHaveText(`${kg(80)} in ${first}`);
		await expect(ends.locator('.to')).toHaveText(`${kg(80)} now`);
		// No goal, so no goal's line under the trend.
		await expect(page.getByTestId('line-guide')).toHaveCount(0);
		// Two entries (until Earlier entries lands with v2/18e), newest first.
		const rows = page.getByTestId('weigh-in');
		await expect(rows).toHaveCount(2);
		for (const [i, n] of [-1, -2].entries()) {
			await expect(rows.nth(i)).toContainText(longDay(addDays(T, n)));
			await expect(rows.nth(i)).toContainText(kg(80));
		}
		await expect(page.getByTestId('weight-earlier')).toHaveCount(0);
		// A phone has no period of its own here: the home changes it.
		await expect(page.getByTestId('progress-period')).toBeHidden();
		// Under How: the trend today, and the table twin, one row a week over twelve weeks.
		await expect(page.getByTestId('figure-weight-trend')).toHaveAttribute('data-value', '80');
		await expect(page.getByTestId('chart-weight').locator('tbody tr')).toHaveCount(13);

		// Spec 3.8: 40 under the top line, 36 to the plot, 28 from the line's ends to the first entry.
		await expectGaps(page.getByTestId('progress-screen'), [
			['top line to sentence', { at: '.top', by: 'box' }, SENTENCE, 40],
			['sentence to plot', SENTENCE, PLOT, 36],
			['ends to first entry', ENDS, FIRST_ENTRY, 28]
		]);
		await auditBothThemes(page, 'Body weight, no goal');
		// Nothing scrolls sideways on the narrowest phone.
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);
	});

	test('behind the goal: the plan’s weight today, and the goal’s line under the trend', async ({
		page
	}) => {
		await behindGoal(T);
		const target = month(addDays(T, 70));
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('progress-statement')).toContainText(
			`You are behind the plan for 78 by ${target}`
		);
		await chartDrawn(page);
		const ends = page.getByTestId('chart-ends');
		await expect(ends.locator('.from')).toHaveText(`The plan says ${kg(78.8)} by now`);
		await expect(ends.locator('.to')).toHaveText(`${kg(80)} now`);
		await expect(page.getByTestId('line-guide')).toHaveCount(1);
		await openHow(page);
		await expect(page.getByTestId('figure-weight-goal')).toContainText(kg(78));
		await expect(page.getByTestId('figure-weight-needed')).toContainText(minus(0.2));
		await auditBothThemes(page, 'Body weight, behind the goal');
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);
	});

	test('offline on a phone, the line says so though the view has no period button', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		await page.setViewportSize({ width: 390, height: 844 });
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('progress-period')).toBeHidden();
		await expect(page.getByTestId('progress-offline')).toHaveCount(0);
		await context.setOffline(true);
		// The one sign of it on a phone: the words stay drawn where the button is not.
		await expect(page.getByTestId('progress-offline')).toBeVisible();
		await expect(page.getByTestId('progress-offline')).toHaveText(/^Offline\./);
		await context.setOffline(false);
		await expect(page.getByTestId('progress-offline')).toHaveCount(0);
		await expect(page.getByTestId('progress-period')).toBeHidden();
	});
});

test.describe('nothing logged (B)', () => {
	test.beforeAll(async ({ request }) => {
		await ownersDay(request);
	});

	test('nothing logged: one sentence at the foot, no chart and no rows', async ({ page }) => {
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'new');
		await expect(page.getByTestId('progress-statement')).toContainText('No weight logged yet');
		await expect(page.getByTestId('weight-intro')).toHaveText(
			'Weigh in a few mornings a week, before you eat. After a week I can show you a trend.'
		);
		for (const id of ['progress-chart', 'weigh-in', 'how-worked-out'])
			await expect(page.getByTestId(id), id).toHaveCount(0);
		// At the foot of the phone's window, as Paper draws it: well below the top line, and the lead's
		// end no more than a foot's padding (40 above, 40 below) from the screen's own end.
		const sentence = await boxOf(page.getByTestId('progress-statement'));
		expect(sentence.y, 'the sentence is well down the window').toBeGreaterThan(200);
		const [screen, lead] = [
			await boxOf(page.getByTestId('progress-view')),
			await boxOf(page.getByTestId('weight-intro'))
		];
		expect(screen.y + screen.height - (lead.y + lead.height)).toBeLessThan(100);
		await auditBothThemes(page, 'Body weight, nothing logged');
		// The home has no Body weight row to open it.
		await gotoHydrated(page, '/progress');
		await expect(page.getByTestId('row-weight')).toHaveCount(0);
	});
});

test.describe('the first week (C)', () => {
	test.beforeAll(async ({ request }) => {
		const T = await ownersDay(request);
		await weighIns(request, T, -2, -1);
	});

	test('the first week counts down to a trend', async ({ page }) => {
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'first_week');
		await expect(page.getByTestId('progress-statement')).toContainText(
			'Five more days and I can show you a trend'
		);
		await expect(page.getByTestId('progress-chart')).toHaveCount(0);
		await expect(page.getByTestId('weigh-in')).toHaveCount(2);
	});
});

test.describe('a stale weight (D)', () => {
	let T: IsoDate;
	test.beforeAll(async ({ request }) => {
		T = await ownersDay(request);
		await weighIns(request, T, -30, -10);
	});

	test('a stale weight says since when, and the line stops there', async ({ page }) => {
		const last = dayMonth(addDays(T, -10));
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('progress-statement')).toContainText(
			`You haven’t weighed in since ${last}`
		);
		await expect(page.getByTestId('chart-ends').locator('.to')).toHaveText(`${kg(80)} on ${last}`);
	});
});

test.describe('an empty period (E)', () => {
	let T: IsoDate;
	test.beforeAll(async ({ request }) => {
		T = await ownersDay(request);
		await weighIns(request, T, -50, -40);
	});

	test('a period with no weigh-in looks further back', async ({ page }) => {
		await gotoHydrated(page, `${VIEW}&period=4w`);
		await expect(page.getByTestId('progress-statement')).toContainText(
			'No weigh-ins in the last 4 weeks'
		);
		await expect(page.getByTestId('weight-intro')).toContainText(
			`Your last weigh-in was ${kg(80)}, on ${dayMonth(addDays(T, -40))}.`
		);
		// The view's own link, with the default period left out as every view's.
		const longer = page.getByTestId('look-back-longer');
		await expect(longer).toHaveText('Look back over 12 weeks');
		await expect(longer).toHaveAttribute('href', VIEW);
		await longer.click();
		// Twelve weeks reach it: it is the last weigh-in, long ago, so the sentence says since when.
		await expect(page.getByTestId('progress-statement')).toContainText(
			`You haven’t weighed in since ${dayMonth(addDays(T, -40))}`
		);
	});
});

test.describe('in a desktop window', () => {
	test.use({ ...DESKTOP });
	let T: IsoDate;
	test.beforeAll(async ({ request }) => {
		// A history of training, so the list of views is beside the view; then F, over it.
		const seeded = await seedAnalytics(request, 'twelve-weeks');
		T = seeded.today as IsoDate;
		await weighIns(request, T, -20, -1);
		await behindGoal(T);
	});

	test('at a desk Body weight sits beside the list, picked, from 1024 to 1920 px', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, VIEW);
		await chartDrawn(page);
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-layout', 'split');
		const list = page.getByTestId('progress-list');
		const column = page.getByTestId('progress-view');
		await expect(list.getByTestId('row-weight')).toHaveAttribute('aria-current', 'page');
		// The period is the list's line at a desk, as every view's.
		await expect(page.getByTestId('progress-period')).toBeVisible();
		await expect(page.getByTestId('progress-back')).toBeHidden();
		await expect(column.locator(':scope > .label')).toHaveText('Body weight');

		// Spec 7: 40 from the name to the sentence and on to the plot, 28 from the line's ends to the
		// first entry, 36 from the last row to How's summary.
		await expectGaps(column, [
			['name to sentence', SUBJECT, SENTENCE, 40],
			['sentence to plot', SENTENCE, PLOT, 40],
			['ends to first entry', ENDS, FIRST_ENTRY, 28],
			['last row to How', LAST_ROW, HOW, 36]
		]);

		for (const width of DESKTOP_WIDTHS) {
			await page.setViewportSize({ width, height: 900 });
			const [l, r] = [await boxOf(list), await boxOf(column)];
			expect(r.x, `${width} px: the column sits right of the list`).toBeGreaterThanOrEqual(
				l.x + l.width
			);
			await expectNoSideScroll(page);
		}
		// Just below a desk, one column: nothing scrolls sideways.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
		await expectNoSideScroll(page);
		await page.setViewportSize(DESKTOP.viewport);
		await auditBothThemes(page, 'Body weight, desktop');
		await captureScreen(page, testInfo, 'progress-weight-desktop');
	});

	test.describe('How’s code', () => {
		// page.route does not see requests from a page the service worker controls on WebKit.
		test.use({ serviceWorkers: 'block' });

		test('after a period change, How is busy and holds none of the last period’s rows until its code arrives, then shows the new period in full', async ({
			page
		}) => {
			let release!: () => void;
			const asked = await failHowChunk(
				page,
				new Promise<void>((resolve) => (release = resolve)),
				true
			);
			await gotoHydrated(page, VIEW);
			await chartDrawn(page);
			await openHow(page);
			const how = page.getByTestId('how-worked-out');
			const body = how.locator(':scope > .how-body');
			// The page from the server holds How as sent: twelve weeks, a row a week, and no fetch.
			await expect(body.locator('tbody tr')).toHaveCount(13);
			await expect(body).not.toHaveAttribute('aria-busy', 'true');
			expect(asked.count, 'asks for How’s code').toBe(0);

			await page.getByTestId('progress-period').click();
			await page
				.getByTestId('period-sheet')
				.getByRole('link', { name: 'Last 4 weeks', exact: true })
				.click();
			await expect(page).toHaveURL(`${VIEW}&period=4w`);
			// The chart is the new period's, and How is waiting for its code: none of the old rows or
			// figures stay under it.
			await expect(body).toHaveAttribute('aria-busy', 'true');
			await expect(body).toBeEmpty();
			await expect(body.locator('tr')).toHaveCount(0);
			await expect.poll(() => asked.count).toBeGreaterThan(0);

			release();
			await expect(body).not.toHaveAttribute('aria-busy', 'true');
			await openHow(page);
			await expect(page.getByTestId('figure-weight-trend')).toBeVisible();
			// What the server draws for that period is what the browser now draws.
			const served = await page.context().newPage();
			await gotoHydrated(served, `${VIEW}&period=4w`);
			await openHow(served);
			const expected = await served.getByTestId('chart-weight').locator('tbody tr').count();
			expect(expected).toBeGreaterThan(0);
			await expect(body.locator('tbody tr')).toHaveCount(expected);
		});
	});

	test('with training and no weigh-in, the sentence stays at the top of the column: W5 stands at the foot on a phone only', async ({
		page
	}) => {
		await query('delete from weight_goals');
		await query('delete from body_weight_entries');
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('progress-statement')).toContainText('No weight logged yet');
		const [column, sentence] = [
			await boxOf(page.getByTestId('progress-view')),
			await boxOf(page.getByTestId('progress-statement'))
		];
		// The column is as tall as the list beside it: pushed to its foot the sentence would be far
		// lower than the name, the 40 gap and the padding above it.
		expect(sentence.y - column.y, 'the sentence is at the top of the column').toBeLessThan(200);
	});
});
