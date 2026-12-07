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
 *   G, reached:     A, and a goal from T−40 at 82.0 to 80.0 by T+20
 *   H, five months: 80.0 kg on every third day from T−150 to T−3
 * Logging a weight (v2/18d): Log opens one sheet, a stepper for a day, with Which day? and An
 * earlier day as its other steps. Changing a weigh-in, deleting it (asks once) and Weigh-ins, the
 * page of every weigh-in by month (v2/18e). The goal (v2/18f): Set a goal, Goal and What next open
 * the same sheet at the goal, its day is a step of its own, a goal that moves the weight asks once
 * about the phase it suggests, and Clear the goal ends it.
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
	expectMainCentred,
	expectNoSideScroll,
	layoutWidth,
	tokenPx,
	type Part
} from './desktop';
import { captureScreen, gotoHydrated, ORIGIN, profileAction, query, toastWith } from './support';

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

/** 'Wednesday 18': a day in Which day?, with no month. */
const weekdayDate = (day: IsoDate) =>
	`${WEEKDAY_INFO[weekdayOf(day)].label} ${Number(day.slice(8))}`;
/** 'Mon 2 Nov': the coach card's words for a day (a year more when it is in another). */
const shortDay = (day: IsoDate, today: IsoDate) =>
	`${WEEKDAY_INFO[weekdayOf(day)].short} ${Number(day.slice(8))} ${month(day).slice(0, 3)}${
		day.slice(0, 4) === today.slice(0, 4) ? '' : ` ${day.slice(0, 4)}`
	}`;

/** The log sheet, by its name as a dialog (the title is for assistive tech only on this step). */
const logDialog = (page: Page) => page.getByRole('dialog', { name: 'Log your weight' });
/** The same sheet on a weigh-in, and the step where Delete asks once: each step names the dialog. */
const changeDialog = (page: Page) => page.getByRole('dialog', { name: 'Change this weigh-in' });
const askDialog = (page: Page) => page.getByRole('dialog', { name: 'Delete this weigh-in?' });

/** The first day of the month `back` months before `day`'s month. */
function monthStart(day: IsoDate, back: number): IsoDate {
	const index = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 - back;
	return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

/** What a day holds, from the database: its weight and where it came from. */
const entryOn = (day: IsoDate) =>
	query<{ value: number; source: string }>(
		`select value::float8 as value, source from body_weight_entries where measured_on = $1`,
		[day]
	);
const entryCount = async () =>
	Number((await query<{ n: string }>('select count(*) as n from body_weight_entries'))[0]!.n);

/** The view's address, over the default period unless one is given. */
const VIEW = '/progress?view=weight';
/** Weigh-ins' address. */
const WEIGH_INS = '/progress/weight';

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

/** H: 80.0 kg on every third day from `T − 150` to `T − 3`, the days (newest first) it returns. */
async function everyThirdDay(request: APIRequestContext, day: IsoDate): Promise<IsoDate[]> {
	const days = Array.from({ length: 50 }, (_, k) => addDays(day, -150 + 3 * k));
	for (const measuredOn of days)
		await profileAction(request, '/progress?/logWeight', { value: 80, unit: 'kg', measuredOn });
	return days.reverse();
}

/** F's goal: a loss from 79.0 kg 21 days ago to 78.0 kg in 70 days, active, for the one owner. */
async function behindGoal(day: IsoDate) {
	await query(
		`insert into weight_goals (owner_id, unit, start_on, start_weight, target_weight, target_on, source)
		 select id, 'kg', $1::date, 79, 78, $2::date, 'log' from owners`,
		[addDays(day, -21), addDays(day, 70)]
	);
}

/** G's goal: a loss from 82.0 kg 40 days ago to 80.0 kg in 20 days, which A's 80.0 has reached. */
async function reachedGoal(day: IsoDate) {
	await query(
		`insert into weight_goals (owner_id, unit, start_on, start_weight, target_weight, target_on, source)
		 select id, 'kg', $1::date, 82, 80, $2::date, 'log' from owners`,
		[addDays(day, -40), addDays(day, 20)]
	);
}

/** The active goals, and the profile's phase and target, from the database. */
const activeGoals = () =>
	query<{ target: number; day: string }>(
		`select target_weight::float8 as target, target_on::text as day from weight_goals where status = 'active'`
	);
const profileGoal = async () =>
	(
		await query<{ phase: string | null; target: number | null }>(
			'select nutrition_phase as phase, target_weight::float8 as target from athlete_profiles'
		)
	)[0]!;

/** The weight sheet: one dialog, named for the step it is on, so it is found by its test id. */
const weightSheet = (page: Page) => page.getByTestId('weight-sheet');

/** The parts of the column the spec measures between (v2/18 3.8 and 7). */
const SENTENCE: Part = { at: '[data-testid="progress-statement"]', by: 'words' };
const PLOT: Part = { at: '[data-testid="progress-chart"] [data-testid="chart-plot"]', by: 'box' };
const ENDS: Part = { at: '[data-testid="chart-ends"]', by: 'box' };
const FIRST_ENTRY: Part = { at: '[data-testid="weigh-in"]', by: 'box' };
// The last row of the list is Earlier entries once there are more than two weigh-ins (v2/18e).
const LAST_ROW: Part = { at: '[data-testid="weight-earlier"]', by: 'box' };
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
		const row = page.getByRole('link', { name: /^\s*Body weight, 80\.0\skg\s*$/ });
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
			await page.getByRole('link', { name: /^\s*Body weight, 80\.0\skg\s*$/ }).click();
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
		// Two entries, newest first, and Earlier entries under them to the rest.
		const rows = page.getByTestId('weigh-in');
		await expect(rows).toHaveCount(2);
		for (const [i, n] of [-1, -2].entries()) {
			await expect(rows.nth(i)).toContainText(longDay(addDays(T, n)));
			await expect(rows.nth(i)).toContainText(kg(80));
		}
		const earlier = page.getByTestId('weight-earlier');
		await expect(earlier).toHaveText(/^\s*Earlier entries\s*$/);
		await expect(earlier).toHaveAttribute('href', WEIGH_INS);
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
		await expect(page.getByTestId('progress-offline')).toHaveText(/^\s*Offline\./);
		await context.setOffline(false);
		await expect(page.getByTestId('progress-offline')).toHaveCount(0);
		await expect(page.getByTestId('progress-period')).toBeHidden();
	});

	test('Log today’s weight opens one stepper at yesterday’s weight, and Save logs it for today', async ({
		page
	}) => {
		await gotoHydrated(page, VIEW);
		const log = page.getByTestId('weight-log');
		await expect(log).toHaveText(/^\s*Log today’s weight\s*$/);
		await expect(log).toHaveAttribute('aria-haspopup', 'dialog');
		// Focused as a keyboard or a mouse would have it: the sheet gives the focus back to it.
		await log.focus();
		await log.click();
		const sheet = logDialog(page);
		await expect(sheet).toBeVisible();
		await expect(sheet.getByTestId('weight-day')).toHaveText(`Today, ${longDay(T)}`);
		await expect(sheet.getByTestId('weight-day')).toHaveAccessibleName(
			`Day: Today, ${longDay(T)}, change`
		);
		await expect(sheet.getByRole('spinbutton', { name: 'Body weight' })).toHaveValue('80.0');
		await expect(sheet.getByTestId('weight-hint')).toHaveText(`Starts from yesterday’s ${kg(80)}`);
		const save = sheet.getByTestId('weight-save');
		await expect(save).toHaveText(`Save ${kg(80)}`);
		const more = sheet.getByRole('button', { name: 'Increase Body weight' });
		await more.click();
		await more.click();
		await expect(save).toHaveText(`Save ${kg(80.2)}`);
		await auditBothThemes(page, 'Log, today');
		await save.click();
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, `Logged ${kg(80.2)} for today`)).toBeVisible();
		await expect(page.getByTestId('weigh-in').first()).toContainText(longDay(T));
		await expect(page.getByTestId('weigh-in').first()).toContainText(kg(80.2));
		await expect(log).toBeFocused();
		expect(await entryCount()).toBe(21);
		expect(await entryOn(T)).toEqual([{ value: 80.2, source: 'log' }]);
	});

	test('today already has one: the hint says so, and the button replaces it', async ({ page }) => {
		await gotoHydrated(page, VIEW);
		await page.getByTestId('weight-log').click();
		const sheet = logDialog(page);
		await expect(sheet.getByRole('spinbutton', { name: 'Body weight' })).toHaveValue('80.2');
		await expect(sheet.getByTestId('weight-hint')).toHaveText(
			`Today already has ${kg(80.2)}. Saving replaces it.`
		);
		const save = sheet.getByTestId('weight-save');
		await expect(save).toHaveText(`Replace with ${kg(80.2)}`);
		const less = sheet.getByRole('button', { name: 'Decrease Body weight' });
		await less.click();
		await less.click();
		await expect(save).toHaveText(`Replace with ${kg(80)}`);
		await auditBothThemes(page, 'Log, a day that has one');
		await save.click();
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, `Replaced with ${kg(80)} for today`)).toBeVisible();
		expect(await entryCount()).toBe(21);
		expect(await entryOn(T)).toEqual([{ value: 80, source: 'log' }]);
	});

	test('Which day? lists today and the three days before it, and the day picked is logged', async ({
		page
	}) => {
		await gotoHydrated(page, VIEW);
		await page.getByTestId('weight-log').click();
		const sheet = logDialog(page);
		await sheet.getByTestId('weight-day').click();
		const days = page.getByRole('dialog', { name: 'Which day?' });
		await expect(days).toBeVisible();
		const radios = days.getByRole('radio');
		await expect(radios).toHaveCount(4);
		const words = [`Today, ${weekdayDate(T)}`, `Yesterday, ${weekdayDate(addDays(T, -1))}`];
		for (const n of [2, 3]) words.push(weekdayDate(addDays(T, -n)));
		for (const [n, text] of words.entries()) {
			// Each day has one by now: the three before today from A, today's from the test above.
			await expect(radios.nth(n)).toHaveAccessibleName(
				new RegExp(`^${text}\\s*has\\s+80\\.0\\skg\\s*$`)
			);
		}
		// The focus is on the day the log step had; an arrow moves the pick and stays on this step.
		await expect(radios.first()).toBeChecked();
		await expect(radios.first()).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expect(radios.nth(1)).toBeChecked();
		await expect(days).toBeVisible();
		await expect(days.getByTestId('weight-earlier-day')).toHaveText(/An earlier day/);
		await auditBothThemes(page, 'Which day?');
		await page.keyboard.press('Enter');
		await expect(sheet).toBeVisible();
		await expect(sheet.getByTestId('weight-day')).toHaveText(
			`Yesterday, ${longDay(addDays(T, -1))}`
		);
		await expect(sheet.getByTestId('weight-day')).toBeFocused();
		await expect(sheet.getByTestId('weight-hint')).toHaveText(
			`Yesterday already has ${kg(80)}. Saving replaces it.`
		);
		await expect(sheet.getByTestId('weight-save')).toHaveText(`Replace with ${kg(80)}`);
		// A tap picks too, and goes back: a weekday that has none is not replaced.
		await sheet.getByTestId('weight-day').click();
		await days.getByRole('radio', { name: new RegExp(`^${weekdayDate(addDays(T, -3))}`) }).click();
		await expect(sheet.getByTestId('weight-day')).toHaveText(longDay(addDays(T, -3)));
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		// Nothing was saved by picking.
		expect(await entryCount()).toBe(21);
	});

	test('the × closes the sheet, where the day line stands near it', async ({ page }) => {
		await gotoHydrated(page, VIEW);
		await page.getByTestId('weight-log').click();
		const sheet = logDialog(page);
		await expect(sheet).toBeVisible();
		// The × is 36 px in a 44 px target; the foot of it is where the day line was laid over it.
		await sheet.getByRole('button', { name: 'Close' }).click({ position: { x: 18, y: 34 } });
		await expect(sheet).toBeHidden();
		await expect(page.getByRole('dialog', { name: 'Which day?' })).toHaveCount(0);
	});

	test('the sheet does not come back by itself after Back and Forward', async ({ page }) => {
		await gotoHydrated(page, '/progress');
		await page.getByRole('link', { name: /^\s*Body weight, / }).click();
		await expect(page).toHaveURL(VIEW);
		await page.getByTestId('weight-log').click();
		await expect(logDialog(page)).toBeVisible();
		await page.goBack();
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'overview');
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await page.goForward();
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'weight');
		await expect(page.getByTestId('weight-log')).toBeVisible();
		await expect(page.getByRole('dialog')).toHaveCount(0);
	});

	test('an earlier day takes a date, and Save logs it there', async ({ page }) => {
		const far = addDays(T, -30);
		await gotoHydrated(page, VIEW);
		await page.getByTestId('weight-log').click();
		const sheet = logDialog(page);
		await sheet.getByTestId('weight-day').click();
		await page
			.getByRole('dialog', { name: 'Which day?' })
			.getByTestId('weight-earlier-day')
			.click();
		// The one dialog is named for the step it is on: this one is An earlier day.
		const earlier = page.getByRole('dialog', { name: 'An earlier day' });
		await expect(earlier).toBeVisible();
		const field = earlier.getByLabel('Day', { exact: true });
		await expect(field).toBeFocused();
		await expect(field).toHaveAttribute('max', T);
		const use = earlier.getByTestId('weight-date-use');
		await expect(use).toHaveText('Use this day');
		// A day that has not come is refused where it was typed, and the refusal goes with the typing.
		await field.fill(addDays(T, 1));
		await use.click();
		await expect(earlier.getByText('That day hasn’t come yet')).toBeVisible();
		await expect(field).toHaveAttribute('aria-invalid', 'true');
		await expect(earlier).toBeVisible();
		await field.fill(far);
		await expect(earlier.getByText('That day hasn’t come yet')).toHaveCount(0);
		await expect(use).toHaveText(`Use ${longDay(far)}`);
		await auditBothThemes(page, 'An earlier day');
		await use.click();
		await expect(sheet.getByTestId('weight-day-error')).toHaveCount(0);
		await expect(sheet.getByTestId('weight-day')).toHaveText(longDay(far));
		await expect(sheet.getByTestId('weight-day')).toBeFocused();
		// Older than every weigh-in: the stepper starts from the newest, today's.
		await expect(sheet.getByTestId('weight-hint')).toHaveText(`Starts from today’s ${kg(80)}`);
		await expect(sheet.getByTestId('weight-save')).toHaveText(`Save ${kg(80)}`);
		await sheet.getByTestId('weight-save').click();
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, `Logged ${kg(80)} for ${shortDay(far, T)}`)).toBeVisible();
		expect(await entryOn(far)).toEqual([{ value: 80, source: 'log' }]);
		expect(await entryCount()).toBe(22);
	});

	test('offline, Save says it can’t reach the server and the sheet stays', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		await gotoHydrated(page, VIEW);
		await page.getByTestId('weight-log').click();
		const sheet = logDialog(page);
		await sheet.getByRole('button', { name: 'Increase Body weight' }).click();
		await context.setOffline(true);
		await sheet.getByTestId('weight-save').click();
		await expect(sheet.getByTestId('weight-error')).toHaveText(
			'Can’t reach the server. Check your connection.'
		);
		await expect(sheet.getByTestId('weight-error')).toHaveAttribute('role', 'alert');
		await expect(sheet).toBeVisible();
		// Nothing is lost: the weight and the day are as they were, and Save is there to press again.
		await expect(sheet.getByTestId('weight-save')).toBeEnabled();
		await auditBothThemes(page, 'Log, offline');
		await context.setOffline(false);
		await sheet.getByTestId('weight-save').click();
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, /Replaced with 80\.1\skg for today/)).toBeVisible();
		expect(await entryOn(T)).toEqual([{ value: 80.1, source: 'log' }]);
	});

	test.describe('the sheet’s code', () => {
		// page.route does not see requests from a page the service worker controls on WebKit.
		test.use({ serviceWorkers: 'block' });

		test('the sheet’s code failing to load says so above the button, and Try again opens it', async ({
			page
		}) => {
			// Only the log sheet's chunk carries its words.
			let failing = true;
			await page.route(IMMUTABLE_JS, async (route: Route) => {
				const response = await route.fetch().catch(() => null);
				if (!response) return route.abort('internetdisconnected');
				const body = await response.text();
				if (failing && body.includes('Which day?')) return route.abort('internetdisconnected');
				return route.fulfill({ response, body });
			});
			await gotoHydrated(page, VIEW);
			await page.getByTestId('weight-log').click();
			const failed = page.getByTestId('weight-sheet-failed');
			await expect(failed).toBeVisible();
			await expect(failed).toContainText('Couldn’t open the log');
			await expect(failed).toHaveAttribute('role', 'alert');
			await expect(logDialog(page)).toHaveCount(0);
			// Above the button, which is still there to press.
			expect((await boxOf(failed)).y).toBeLessThan((await boxOf(page.getByTestId('weight-log'))).y);
			const retry = failed.getByRole('button', { name: 'Try again' });
			expect(
				(await boxOf(retry)).height,
				'Try again is at least 44 px tall'
			).toBeGreaterThanOrEqual(44);
			failing = false;
			await retry.click();
			// In place where the browser fetches a failed module again; Chromium keeps the failure, so
			// Progress reloads asking for the sheet (?tool=weight), which opens once its code arrives.
			await expect(logDialog(page)).toBeVisible({ timeout: 15_000 });
			await expect(failed).toHaveCount(0);
		});
	});
});

test.describe('changing a weigh-in (A)', () => {
	let T: IsoDate;
	test.beforeAll(async ({ request }) => {
		T = await ownersDay(request);
		await weighIns(request, T, -20, -1);
	});

	test('an entry opens the same sheet with its day, and Change saves its new weight', async ({
		page
	}) => {
		const yesterday = addDays(T, -1);
		const [kept] = await query<{ id: number }>(
			'select id from body_weight_entries where measured_on = $1',
			[yesterday]
		);
		const id = kept!.id;
		await gotoHydrated(page, VIEW);
		const first = page.getByTestId('weigh-in').first();
		await expect(first).toHaveAttribute('aria-haspopup', 'dialog');
		await expect(first).toHaveAccessibleName(
			new RegExp(`^${longDay(yesterday)}, 80\\.0\\skg\\s*$`)
		);
		// Focused as a keyboard or a mouse would have it: the sheet gives the focus back to it.
		await first.focus();
		await first.click();
		const sheet = changeDialog(page);
		await expect(sheet).toBeVisible();
		// The entry keeps its day: words, not a button.
		const day = sheet.getByTestId('weight-day');
		await expect(day).toHaveText(`Yesterday, ${longDay(yesterday)}`);
		await expect(sheet.getByRole('button', { name: /^\s*Day:/ })).toHaveCount(0);
		await expect(sheet.getByRole('spinbutton', { name: 'Body weight' })).toHaveValue('80.0');
		const save = sheet.getByTestId('weight-save');
		await expect(save).toHaveText(`Change to ${kg(80)}`);
		await sheet.getByRole('button', { name: 'Increase Body weight' }).click();
		await expect(save).toHaveText(`Change to ${kg(80.1)}`);
		await expect(sheet.getByTestId('weight-delete')).toHaveText(/^\s*Delete this entry\s*$/);
		await auditBothThemes(page, 'Change a weigh-in');
		await save.click();
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, `Changed to ${kg(80.1)} for yesterday`)).toBeVisible();
		await expect(first).toContainText(kg(80.1));
		await expect(first).toBeFocused();
		expect(await entryCount()).toBe(20);
		const rows = await query<{ id: number; value: number }>(
			'select id, value::float8 as value from body_weight_entries where measured_on = $1',
			[yesterday]
		);
		expect(rows).toEqual([{ id, value: 80.1 }]);
	});

	test('Delete this entry asks once: Keep it goes back, Delete for good deletes it', async ({
		page
	}) => {
		await gotoHydrated(page, VIEW);
		const first = page.getByTestId('weigh-in').first();
		await first.focus();
		await first.click();
		const sheet = changeDialog(page);
		await sheet.getByTestId('weight-delete').click();
		// The same sheet asks: one dialog, named for the question, the focus on the safe answer.
		const ask = askDialog(page);
		await expect(ask).toBeVisible();
		await expect(changeDialog(page)).toHaveCount(0);
		await expect(ask.getByText('It can’t be undone.')).toBeVisible();
		await expect(ask.getByTestId('weight-delete-confirm')).toHaveText(/^\s*Delete for good\s*$/);
		await expect(ask.getByTestId('weight-delete-keep')).toBeFocused();
		await auditBothThemes(page, 'Delete a weigh-in asks once');
		await ask.getByTestId('weight-delete-keep').click();
		await expect(sheet).toBeVisible();
		await expect(sheet.getByTestId('weight-delete')).toBeFocused();
		expect(await entryCount()).toBe(20);
		// Again, and for good.
		await sheet.getByTestId('weight-delete').click();
		await askDialog(page).getByTestId('weight-delete-confirm').click();
		await expect(askDialog(page)).toBeHidden();
		await expect(toastWith(page, 'Weigh-in deleted')).toBeVisible();
		await expect(page.getByTestId('weigh-in').first()).toContainText(longDay(addDays(T, -2)));
		// Its row is gone: the focus is on the first.
		await expect(page.getByTestId('weigh-in').first()).toBeFocused();
		expect(await entryCount()).toBe(19);
	});

	test('a weigh-in deleted elsewhere says it is already gone', async ({ page }) => {
		const day = addDays(T, -2);
		await gotoHydrated(page, VIEW);
		const first = page.getByTestId('weigh-in').first();
		await expect(first).toContainText(longDay(day));
		await first.focus();
		await first.click();
		const sheet = changeDialog(page);
		await expect(sheet).toBeVisible();
		await query('delete from body_weight_entries where measured_on = $1', [day]);
		await sheet.getByTestId('weight-save').click();
		const error = sheet.getByTestId('weight-error');
		await expect(error).toHaveText('That weigh-in is already gone.');
		await expect(error).toHaveAttribute('role', 'alert');
		await expect(sheet).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		// Closing reads the page again: the row is gone.
		await expect(page.getByTestId('weigh-in').first()).toContainText(longDay(addDays(T, -3)));
	});
});

test.describe('the goal (A)', () => {
	let T: IsoDate;
	test.beforeAll(async ({ request }) => {
		T = await ownersDay(request);
		await weighIns(request, T, -20, -1);
	});

	test('Set a goal opens the goal sheet at today’s trend, and a loss asks once about a cut', async ({
		page
	}) => {
		const by = addDays(T, 84);
		await gotoHydrated(page, VIEW);
		// No goal: no Goal in the top line, and the row under the entries sets one.
		await expect(page.getByTestId('weight-goal-link')).toHaveCount(0);
		const row = page.getByTestId('weight-goal-row');
		await expect(row).toContainText('Set a goal');
		await expect(row).toContainText('A weight and a date');
		await expect(row).toHaveAttribute('aria-haspopup', 'dialog');
		await row.focus();
		await row.click();
		const sheet = weightSheet(page);
		await expect(sheet).toBeVisible();
		await expect(sheet).toHaveAccessibleName('Your goal');
		const stepper = sheet.getByRole('spinbutton', { name: 'Goal weight' });
		await expect(stepper).toHaveValue('80.0');
		const byRow = sheet.getByTestId('weight-goal-by');
		await expect(byRow).toContainText('By');
		await expect(byRow).toContainText(longDay(by));
		const rate = sheet.getByTestId('weight-goal-rate');
		await expect(rate).toHaveText('That holds you where you are.');
		// No goal to clear yet.
		await expect(sheet.getByTestId('weight-goal-clear')).toHaveCount(0);
		await stepper.fill('78');
		await stepper.press('Enter');
		await expect(rate).toHaveText(`That is about ${kg(0.2)} a week from here.`);
		// Enter commits the number and saves nothing.
		await expect(sheet).toHaveAccessibleName('Your goal');
		await auditBothThemes(page, 'Your goal');

		await sheet.getByTestId('weight-goal-save').click();
		// The goal is saved; the same sheet asks once about the phase it suggests.
		await expect(sheet).toHaveAccessibleName('Switch to a cut?');
		await expect(sheet.getByTestId('weight-phase-words')).toHaveText(
			`This goal means losing ${kg(2)}, and you haven’t said how you’re eating. If you switch, your next plan is built for a cut.`
		);
		const change = sheet.getByTestId('weight-phase-switch');
		await expect(change).toHaveText(/^\s*Switch to a cut\s*$/);
		await expect(change).toBeFocused();
		await expect(sheet.getByTestId('weight-phase-keep')).toHaveText(/^\s*Not now\s*$/);
		await auditBothThemes(page, 'Switch to a cut?');
		await change.click();
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, 'Goal saved. You’re on a cut now')).toBeVisible();

		await expect(page.getByTestId('progress-statement')).toContainText(
			`You are on course for 78 by ${month(by)}`
		);
		const goal = page.getByTestId('weight-goal-link');
		await expect(goal).toHaveText(/^\s*Goal\s*$/);
		await expect(goal).toHaveAccessibleName(`Goal, ${kg(78)} by ${dayMonth(by)}`);
		await expect(page.getByTestId('weight-goal-row')).toHaveCount(0);
		// Set a goal went with the goal: the focus is on Goal, which is where the top line ends.
		await expect(goal).toBeFocused();
		const [box, back, screen] = [
			await boxOf(goal),
			await boxOf(page.getByTestId('progress-back')),
			await boxOf(page.getByTestId('progress-screen'))
		];
		expect(
			Math.abs(box.x + box.width - (screen.x + screen.width)),
			'Goal ends the line'
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs(box.y + box.height / 2 - (back.y + back.height / 2)),
			'Goal is on the top line'
		).toBeLessThanOrEqual(1);
		expect(box.height, 'Goal is a 44 px target').toBeGreaterThanOrEqual(44);
		expect(box.width, 'Goal is 44 px wide too').toBeGreaterThanOrEqual(44);
		expect(await activeGoals()).toEqual([{ target: 78, day: by }]);
		expect(await profileGoal()).toEqual({ phase: 'cut', target: 78 });
	});

	test('Keep holding my weight leaves the phase as it was', async ({ page }) => {
		await query('delete from weight_goals');
		await query(`update athlete_profiles set nutrition_phase = 'maintenance'`);
		await gotoHydrated(page, VIEW);
		await page.getByTestId('weight-goal-row').click();
		const sheet = weightSheet(page);
		const stepper = sheet.getByRole('spinbutton', { name: 'Goal weight' });
		await stepper.fill('78');
		await stepper.press('Enter');
		await sheet.getByTestId('weight-goal-save').click();
		await expect(sheet).toHaveAccessibleName('Switch to a cut?');
		await expect(sheet.getByTestId('weight-phase-words')).toHaveText(
			`This goal means losing ${kg(2)}, and you’re eating to hold your weight. If you switch, your next plan is built for a cut.`
		);
		const keep = sheet.getByTestId('weight-phase-keep');
		await expect(keep).toHaveText(/^\s*Keep holding my weight\s*$/);
		await keep.click();
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, /^\s*Goal saved\s*$/)).toBeVisible();
		expect(await activeGoals()).toEqual([{ target: 78, day: addDays(T, 84) }]);
		expect((await profileGoal()).phase).toBe('maintenance');

		// Keep, then Switch, which the sliding sheet carries under the finger: the sheet is closing,
		// so the second tap posts nothing and the phase stays as the owner chose.
		const phaseWrites: string[] = [];
		page.on('request', (request) => {
			if (request.method() === 'POST' && request.url().includes('/setPhase'))
				phaseWrites.push(request.url());
		});
		await gotoHydrated(page, VIEW);
		await page.getByTestId('weight-goal-link').click();
		await sheet.getByTestId('weight-goal-save').click();
		await expect(sheet).toHaveAccessibleName('Switch to a cut?');
		await sheet.evaluate((dialog) => {
			for (const id of ['weight-phase-keep', 'weight-phase-switch'])
				dialog.querySelector<HTMLElement>(`[data-testid="${id}"]`)!.click();
		});
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, /^\s*Goal saved\s*$/)).toBeVisible();
		expect(phaseWrites).toEqual([]);
		expect((await profileGoal()).phase).toBe('maintenance');
		expect(await activeGoals()).toEqual([{ target: 78, day: addDays(T, 84) }]);
	});

	test('closing the phase question keeps the goal and leaves the phase as it was', async ({
		page
	}) => {
		const sheet = weightSheet(page);
		for (const close of ['Escape', 'the ×'] as const) {
			await gotoHydrated(page, VIEW);
			await page.getByTestId('weight-goal-link').click();
			await sheet.getByTestId('weight-goal-save').click();
			await expect(sheet).toHaveAccessibleName('Switch to a cut?');
			if (close === 'Escape') await page.keyboard.press('Escape');
			else await sheet.getByRole('button', { name: 'Close', exact: true }).click();
			await expect(sheet, close).toBeHidden();
			// Spec 5.6: as Keep does, the goal is saved and said, and the phase is not written.
			await expect(toastWith(page, /^\s*Goal saved\s*$/), close).toBeVisible();
			expect((await profileGoal()).phase, close).toBe('maintenance');
			expect(await activeGoals(), close).toEqual([{ target: 78, day: addDays(T, 84) }]);
		}
	});

	test('By opens a date, and the day picked is the goal’s day', async ({ page }) => {
		await gotoHydrated(page, VIEW);
		// The goal set above: Goal opens the sheet at its own weight and day.
		await page.getByTestId('weight-goal-link').click();
		const sheet = weightSheet(page);
		await expect(sheet).toHaveAccessibleName('Your goal');
		await expect(sheet.getByRole('spinbutton', { name: 'Goal weight' })).toHaveValue('78.0');
		const byRow = sheet.getByTestId('weight-goal-by');
		await expect(byRow).toContainText(longDay(addDays(T, 84)));
		await expect(byRow).toHaveAttribute('aria-haspopup', 'dialog');
		await byRow.click();
		await expect(sheet).toHaveAccessibleName('By when?');
		const field = sheet.getByLabel('Goal day', { exact: true });
		await expect(field).toBeFocused();
		await expect(field).toHaveAttribute('min', addDays(T, 1));
		await expect(field).toHaveValue(addDays(T, 84));
		const use = sheet.getByTestId('weight-date-use');
		// Today is refused where it was typed.
		await field.fill(T);
		await use.click();
		await expect(sheet.getByText('Pick a day after today')).toBeVisible();
		await expect(sheet).toHaveAccessibleName('By when?');
		await field.fill(addDays(T, 70));
		await expect(sheet.getByText('Pick a day after today')).toHaveCount(0);
		await expect(use).toHaveText(`Use ${longDay(addDays(T, 70))}`);
		await auditBothThemes(page, 'By when?');
		await use.click();
		await expect(sheet).toHaveAccessibleName('Your goal');
		await expect(byRow).toContainText(longDay(addDays(T, 70)));
		await expect(byRow).toBeFocused();
		await expect(sheet.getByTestId('weight-goal-rate')).toHaveText(
			`That is about ${kg(0.2)} a week from here.`
		);
		// Closed without Save goal: the goal is as it was.
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		expect(await activeGoals()).toEqual([{ target: 78, day: addDays(T, 84) }]);
	});

	test('a goal reached says so, and What next opens the goal sheet to hold there', async ({
		page
	}) => {
		await query('delete from weight_goals');
		await reachedGoal(T);
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('progress-statement')).toContainText(
			'You reached 80, two weeks early'
		);
		await expect(page.getByTestId('weight-goal-link')).toBeVisible();
		const row = page.getByTestId('weight-goal-row');
		await expect(row).toContainText('What next');
		await expect(row).toContainText('Hold here or a new goal');
		await row.click();
		const sheet = weightSheet(page);
		await expect(sheet).toHaveAccessibleName('Your goal');
		// At today's trend, not the goal's 80.0 by its day: twelve weeks on.
		await expect(sheet.getByRole('spinbutton', { name: 'Goal weight' })).toHaveValue('80.0');
		await expect(sheet.getByTestId('weight-goal-by')).toContainText(longDay(addDays(T, 84)));
		await expect(sheet.getByTestId('weight-goal-rate')).toHaveText('That holds you where you are.');
		await expect(sheet.getByTestId('weight-goal-clear')).toBeVisible();
		await sheet.getByTestId('weight-goal-save').click();
		// A goal that holds the weight suggests no phase: no question.
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, /^\s*Goal saved\s*$/)).toBeVisible();
		await expect(page.getByTestId('progress-statement')).toContainText(
			'You are holding at 80, as planned'
		);
		expect(await activeGoals()).toEqual([{ target: 80, day: addDays(T, 84) }]);
	});

	test('Clear the goal ends it, and the sentence is the weight’s own again', async ({ page }) => {
		const first = month(sundayOf(addDays(T, -20)));
		await query('delete from weight_goals');
		await behindGoal(T);
		await gotoHydrated(page, VIEW);
		await expect(page.getByTestId('weight-goal-row')).toHaveCount(0);
		await page.getByTestId('weight-goal-link').click();
		const sheet = weightSheet(page);
		const clear = sheet.getByTestId('weight-goal-clear');
		await expect(clear).toHaveText(/^\s*Clear the goal\s*$/);
		await clear.click();
		await expect(sheet).toBeHidden();
		await expect(toastWith(page, 'Goal cleared')).toBeVisible();
		await expect(page.getByTestId('progress-statement')).toContainText(
			`Your weight has held at ${kg(80)} since ${first}`
		);
		await expect(page.getByTestId('weight-goal-link')).toHaveCount(0);
		const row = page.getByTestId('weight-goal-row');
		await expect(row).toContainText('Set a goal');
		// Goal went with the goal: the focus is on the row that sets one.
		await expect(row).toBeFocused();
		expect(await activeGoals()).toEqual([]);
		expect((await profileGoal()).target).toBeNull();
	});
});

test.describe('Weigh-ins (H)', () => {
	let T: IsoDate;
	let days: IsoDate[];
	/** The calendar months (newest first) that hold a weigh-in in the last `months` months. */
	const monthsShown = (months: number) => [
		...new Set(days.filter((d) => d >= monthStart(T, months - 1)).map((d) => d.slice(0, 7)))
	];
	test.beforeAll(async ({ request }) => {
		T = await ownersDay(request);
		days = await everyThirdDay(request, T);
	});

	test('Earlier entries opens Weigh-ins: each day and its weight by month, newest first', async ({
		page
	}) => {
		await gotoHydrated(page, VIEW);
		const earlier = page.getByTestId('weight-earlier');
		await expect(earlier).toHaveText(/^\s*Earlier entries\s*$/);
		await earlier.click();
		await expect(page).toHaveURL(WEIGH_INS);
		await expect(page).toHaveTitle('Weigh-ins · Progress · Performance Coach');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Weigh-ins');
		const back = page.getByTestId('back-to-weight');
		await expect(back).toHaveText(/^\s*Body weight\s*$/);
		await expect(back).toHaveAttribute('href', VIEW);

		// Three calendar months, the month of today and the two before it (the 1st to 3rd has none of
		// its own: the newest weigh-in is three days back), newest first.
		const months = page.getByTestId('weigh-ins-month');
		const expected = monthsShown(3);
		await expect(months).toHaveCount(expected.length);
		await expect(
			months.evaluateAll((els) => els.map((el) => el.getAttribute('data-month')))
		).resolves.toEqual(expected);
		for (const [i, month] of expected.entries()) {
			const mine = days.filter((d) => d.startsWith(month) && d >= monthStart(T, 2));
			const group = months.nth(i);
			await expect(group.locator('.label')).toHaveText(
				new RegExp(`^${MONTHS[Number(month.slice(5)) - 1]}(\\s\\d{4})?$`)
			);
			const rows = group.getByTestId('weigh-in');
			await expect(rows).toHaveCount(mine.length);
			// Newest first, each a weekday and a date, and its weight.
			await expect(rows.first()).toContainText(weekdayDate(mine[0]!));
			await expect(rows.first()).toContainText(kg(80));
			await expect(rows.last()).toContainText(weekdayDate(mine.at(-1)!));
		}

		// Show older ends the last month's list: quiet, no chevron, three months further.
		const older = page.getByTestId('weigh-ins-older');
		await expect(older).toHaveText(/^\s*Show older\s*$/);
		await expect(months.last().locator('li').last().getByTestId('weigh-ins-older')).toBeVisible();
		await expect(older.locator('svg')).toHaveCount(0);
		await auditBothThemes(page, 'Weigh-ins');
		const before = await page.getByTestId('weigh-in').count();
		await older.click();
		await expect(page).toHaveURL(`${WEIGH_INS}?months=6`);
		await expect(months).toHaveCount(monthsShown(6).length);
		// The first row it brought has the focus.
		await expect(page.getByTestId('weigh-in').nth(before)).toBeFocused();
		// Nothing is older than T−150: six months reach it, so there is no Show older.
		await expect(page.getByTestId('weigh-in')).toHaveCount(days.length);
		await expect(page.getByTestId('weigh-ins-older')).toHaveCount(0);
		// The way back to Body weight.
		await back.click();
		await expect(page).toHaveURL(VIEW);
	});

	test('a weigh-in on Weigh-ins opens the same sheet, and its change shows at once', async ({
		page
	}) => {
		const newest = days[0]!;
		await gotoHydrated(page, WEIGH_INS);
		const first = page.getByTestId('weigh-in').first();
		await expect(first).toHaveAttribute('aria-haspopup', 'dialog');
		await first.focus();
		await first.click();
		const sheet = changeDialog(page);
		await expect(sheet).toBeVisible();
		await expect(sheet.getByTestId('weight-day')).toHaveText(longDay(newest));
		const save = sheet.getByTestId('weight-save');
		await expect(save).toHaveText(`Change to ${kg(80)}`);
		await sheet.getByRole('button', { name: 'Increase Body weight' }).click();
		await expect(save).toHaveText(`Change to ${kg(80.1)}`);
		await auditBothThemes(page, 'Weigh-ins, change a weigh-in');
		await save.click();
		await expect(sheet).toBeHidden();
		await expect(
			toastWith(page, `Changed to ${kg(80.1)} for ${shortDay(newest, T)}`)
		).toBeVisible();
		await expect(first).toContainText(kg(80.1));
		await expect(first).toBeFocused();
		expect(await entryOn(newest)).toEqual([{ value: 80.1, source: 'log' }]);
		// Delete asks once here too, and the focus goes to the first row that is left.
		await first.click();
		await changeDialog(page).getByTestId('weight-delete').click();
		await askDialog(page).getByTestId('weight-delete-confirm').click();
		await expect(toastWith(page, 'Weigh-in deleted')).toBeVisible();
		await expect(page.getByTestId('weigh-in').first()).toContainText(weekdayDate(days[1]!));
		await expect(page.getByTestId('weigh-in').first()).toBeFocused();
		expect(await entryCount()).toBe(days.length - 1);
	});

	test('Weigh-ins that did not load say so, and Try again recovers', async ({ page, context }) => {
		await context.addCookies([{ name: 'pc-test-fail', value: 'progress-weigh-ins', url: ORIGIN }]);
		try {
			await gotoHydrated(page, WEIGH_INS);
			const failed = page.getByTestId('weigh-ins-failed');
			await expect(failed).toContainText('Your weigh-ins didn’t load');
			await expect(failed).toContainText('They’re safe. Try again in a moment.');
			await expect(page.getByTestId('weigh-ins-month')).toHaveCount(0);
			await expect(page.getByTestId('back-to-weight')).toBeVisible();
			await auditBothThemes(page, 'Weigh-ins, did not load');
		} finally {
			await context.clearCookies({ name: 'pc-test-fail' });
		}
		await page.getByTestId('weigh-ins-retry').click();
		await expect(page.getByTestId('weigh-ins-failed')).toHaveCount(0);
		await expect(page.getByTestId('weigh-in').first()).toBeVisible();
		// Try again went with the failure: the focus is on the first row, not the way back.
		await expect(page.getByTestId('weigh-in').first()).toBeFocused();
	});

	test.describe('the sheet’s code', () => {
		// page.route does not see requests the service worker answers.
		test.use({ serviceWorkers: 'block' });

		test('the sheet’s code failing to load says so above the list', async ({ page }) => {
			// Only the sheet's chunk carries its words.
			await page.route(IMMUTABLE_JS, async (route: Route) => {
				const response = await route.fetch().catch(() => null);
				if (!response) return route.abort('internetdisconnected');
				const body = await response.text();
				if (body.includes('Change this weigh-in')) return route.abort('internetdisconnected');
				return route.fulfill({ response, body });
			});
			await gotoHydrated(page, WEIGH_INS);
			await page.getByTestId('weigh-in').first().click();
			const failed = page.getByTestId('weight-sheet-failed');
			await expect(failed).toContainText('Couldn’t open that weigh-in');
			await expect(failed).toHaveAttribute('role', 'alert');
			await expect(changeDialog(page)).toHaveCount(0);
			await expect(failed.getByRole('button', { name: 'Try again' })).toBeVisible();
		});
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
		// At the foot of the phone's window, as Paper draws it: well below the top line, the button 40
		// under the lead, and the screen's own end no more than a foot's padding (40) under the button.
		const sentence = await boxOf(page.getByTestId('progress-statement'));
		expect(sentence.y, 'the sentence is well down the window').toBeGreaterThan(200);
		const [screen, lead, log] = [
			await boxOf(page.getByTestId('progress-view')),
			await boxOf(page.getByTestId('weight-intro')),
			await boxOf(page.getByTestId('weight-log'))
		];
		expect(
			Math.abs(log.y - (lead.y + lead.height) - 40),
			'the button is 40 under the lead'
		).toBeLessThanOrEqual(1);
		expect(
			screen.y + screen.height - (log.y + log.height),
			'the button ends a foot’s padding above the screen’s end'
		).toBeLessThan(50);
		await auditBothThemes(page, 'Body weight, nothing logged');
		// The home has no Body weight row to open it.
		await gotoHydrated(page, '/progress');
		await expect(page.getByTestId('row-weight')).toHaveCount(0);
	});

	test('the first weigh-in starts the stepper at 70.0 kg', async ({ page }) => {
		await gotoHydrated(page, VIEW);
		const log = page.getByTestId('weight-log');
		await expect(log).toHaveText(/^\s*Log your first weight\s*$/);
		await log.click();
		const sheet = logDialog(page);
		await expect(sheet.getByRole('spinbutton', { name: 'Body weight' })).toHaveValue('70.0');
		await expect(sheet.getByTestId('weight-hint')).toHaveCount(0);
		await expect(sheet.getByTestId('weight-save')).toHaveText(`Save ${kg(70)}`);
		await auditBothThemes(page, 'Log, the first weigh-in');
		await sheet.getByTestId('weight-save').click();
		await expect(sheet).toBeHidden();
		await expect(page.getByTestId('progress-statement')).toContainText(
			'Seven more days and I can show you a trend'
		);
		await expect(page.getByTestId('weight-log')).toHaveText(/^\s*Log today’s weight\s*$/);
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

	test('at a desk Goal is at the column’s top right and opens the goal dialog', async ({
		page
	}) => {
		await gotoHydrated(page, VIEW);
		await chartDrawn(page);
		const column = page.getByTestId('progress-view');
		const goal = page.getByTestId('weight-goal-link');
		await expect(goal).toBeVisible();
		await expect(goal).toHaveAccessibleName(`Goal, ${kg(78)} by ${dayMonth(addDays(T, 70))}`);
		// The end of the column's name line: its right edge is the column's, its centre the name's.
		const [box, name, col] = [
			await boxOf(goal),
			await boxOf(column.locator(':scope > .label')),
			await boxOf(column)
		];
		expect(
			Math.abs(box.x + box.width - (col.x + col.width)),
			'Goal ends the column'
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs(box.y + box.height / 2 - (name.y + name.height / 2)),
			'Goal is on the name line'
		).toBeLessThanOrEqual(1);
		await expectGaps(column, [['name to sentence', SUBJECT, SENTENCE, 40]]);
		// The focus meets it after the list beside the column, and before the column's chart.
		expect(
			await page.evaluate(() => {
				const at = (id: string) => document.querySelector(`[data-testid="${id}"]`)!;
				const g = at('weight-goal-link');
				return (
					!!(at('progress-list').compareDocumentPosition(g) & Node.DOCUMENT_POSITION_FOLLOWING) &&
					!!(g.compareDocumentPosition(at('progress-view')) & Node.DOCUMENT_POSITION_FOLLOWING)
				);
			}),
			'Goal comes after the list and before the column'
		).toBe(true);

		await goal.click();
		const dialog = weightSheet(page);
		await expect(dialog).toHaveAccessibleName('Your goal');
		const sheet = dialog.locator(':scope > .sheet');
		await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
		expect(
			Math.abs((await boxOf(sheet)).width - 480),
			'the dialog is 480 wide'
		).toBeLessThanOrEqual(1);
		await auditBothThemes(page, 'Your goal, at a desk');
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(goal).toBeFocused();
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

	test('at a desk the log sheet is a 480 px dialog in the middle of the window', async ({
		page
	}) => {
		await gotoHydrated(page, VIEW);
		await chartDrawn(page);
		const log = page.getByTestId('weight-log');
		const LOG: Part = { at: '[data-testid="weight-log"]', by: 'box' };
		// Log is 260 wide at the content's left edge, 40 under How's summary.
		const [button, sentence] = [
			await boxOf(log),
			await boxOf(page.getByTestId('progress-statement'))
		];
		expect(button.width, 'Log is 260 wide').toBeCloseTo(260, 0);
		expect(
			Math.abs(button.x - sentence.x),
			'Log is at the content’s left edge'
		).toBeLessThanOrEqual(1);
		await expectGaps(page.getByTestId('progress-view'), [['How to Log', HOW, LOG, 40]]);

		await log.click();
		const dialog = logDialog(page);
		await expect(dialog).toBeVisible();
		const sheet = page.getByTestId('weight-sheet').locator(':scope > .sheet');
		// The sheet has finished coming in before it is measured.
		await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
		const box = await boxOf(sheet);
		// The window less the scrollbar's gutter, which headless Chromium reserves without drawing.
		const window = { width: await layoutWidth(page), height: page.viewportSize()!.height };
		expect(Math.abs(box.width - 480), 'the dialog is 480 wide').toBeLessThanOrEqual(1);
		expect(
			Math.abs(box.x + box.width / 2 - window.width / 2),
			'centred across the window'
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs(box.y + box.height / 2 - window.height / 2),
			'centred down the window'
		).toBeLessThanOrEqual(1);
		await expect(sheet.locator('.handle')).toBeHidden();
		await auditBothThemes(page, 'Log, at a desk');
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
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

test.describe('Weigh-ins at a desk (H)', () => {
	test.use({ ...DESKTOP });
	test.beforeAll(async ({ request }) => {
		const T = await ownersDay(request);
		await everyThirdDay(request, T);
	});

	test('at a desk Weigh-ins is one readable column with its back link', async ({ page }) => {
		await gotoHydrated(page, WEIGH_INS);
		await expect(page.getByTestId('weigh-ins')).toBeVisible();
		// No list beside it: one column, with no split layout anywhere in it.
		await expect(page.locator('main#main [data-layout]')).toHaveCount(0);
		await expectMainCentred(page, await tokenPx(page, '--content-readable'));
		await expect(page.getByTestId('back-to-weight')).toBeVisible();
		for (const width of DESKTOP_WIDTHS) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
		}
		await page.setViewportSize(DESKTOP.viewport);
		await auditBothThemes(page, 'Weigh-ins, desktop');
	});
});
