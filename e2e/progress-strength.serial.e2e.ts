/**
 * Progress → Strength (src/routes/(app)/progress, screens/strength.ts), one sentence, the lead
 * lift's estimated max as one line, the key lifts as rows, then Look closer and How it's worked
 * out, server-rendered from the strength service. On the twelve-weeks history each key lift's best
 * estimated 1RM, the weekly tonnage, the shown week's hard sets per muscle group, the RPE deviation
 * and the PRs equal the SQL oracles (e2e/oracles/), with and without JavaScript: each is read
 * through its kept hook, in its row or on the page its Look closer row opens (v2/15c: a link, not
 * a disclosure); the deload week's range is its scaled one; a Look closer row opens its page from
 * the keyboard and Back returns to it, each page says its sentence and is titled by its name;
 * All lifts lists every lift of the period, alphabetical, and one search finds one (v2/15e); the
 * period sheet's links (and without JavaScript the links under the period line) keep the view, and
 * lifts open their page; a first week is told
 * that it is under way, with the week so far; axe is clean in both themes on a phone, on every
 * Look closer page too, and in a desktop window, where the list sits beside the view (v2/14g), its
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
	expectGaps,
	expectMainCentred,
	expectNoSideScroll,
	tokenPx
} from './desktop';
import { bestE1rmBetween } from './oracles/exercise';
import { hardSetsByGroup, prRows, rpeSummary, weeklyTonnage } from './oracles/strength';
import { captureScreen, gotoHydrated, ORIGIN } from './support';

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
 * Opens a disclosure by its own summary, its first child (the table twins are disclosures with
 * summaries of their own), unless it is open already.
 */
async function open(details: Locator) {
	if ((await details.getAttribute('open')) === null)
		await details.locator(':scope > summary').click();
	await expect(details).toHaveAttribute('open', '');
}

/** The page a Look closer row opens: its key, but All lifts' `all-lifts` is `lifts`. */
const detailOf = (key: string) => (key === 'all-lifts' ? 'lifts' : key);
/** What each page is called, in its title and its h1 (visually hidden but for Lifts'). */
const CLOSER_NAME: Record<string, string> = {
	'muscle-groups': 'Muscle groups',
	volume: 'Weekly volume',
	effort: 'Effort',
	records: 'New records',
	'all-lifts': 'Lifts'
};

/**
 * Follows a Look closer row (a link, v2/15c) to its page, over the period the view shows, and waits
 * for it to hydrate (without JavaScript the page is a document, and the wait is the network's).
 * The page is named by one h1 and by its title.
 */
async function gotoCloser(page: Page, key: string) {
	const period = new URL(page.url()).searchParams.get('period');
	const link = page.getByTestId(`closer-${key}`);
	// The link leaves the default 12 weeks out of its address.
	const href = `/progress/strength/${detailOf(key)}${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the row keeps the period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('closer-page')).toBeVisible();
	await expect(
		page.getByRole('heading', { level: 1, name: CLOSER_NAME[key]!, exact: true })
	).toHaveCount(1);
	await expect(page).toHaveTitle(`${CLOSER_NAME[key]} · Strength · Progress · Performance Coach`);
	await page.waitForLoadState('networkidle');
}
/** Goes back from a page to the Strength view. */
async function leaveCloser(page: Page) {
	await page.goBack();
	await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'strength');
	await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
}
/** Reads `read` on a Look closer's page, then goes back to the view. */
async function onCloser(page: Page, key: string, read: () => Promise<void>) {
	await gotoCloser(page, key);
	await read();
	await leaveCloser(page);
}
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
 * first five are the screen's rows, a sixth is on the Lifts page (expectLifts), each with its
 * best-e1rm value.
 */
async function expectBestE1rms(page: Page, seeded: SeededAnalytics, weeks: number, most = 5) {
	const { from, to } = periodOf(seeded, weeks);
	await expect(page.getByTestId('key-lift').first()).toBeVisible();
	const lifts = await page.getByTestId('key-lift').all();
	expect(lifts.length, 'key lifts are listed').toBeGreaterThan(0);
	expect(lifts.length).toBeLessThanOrEqual(most);
	for (const lift of lifts) {
		const key = keyOf(seeded, (await lift.getAttribute('data-exercise'))!);
		const best = await bestE1rmBetween(key, from, to);
		expect(await valueOf(lift.getByTestId('best-e1rm')), `${key} over ${weeks} weeks`).toBeCloseTo(
			best!,
			1
		);
	}
}

/** Every lift's row on the Lifts page: a key lift's and another's. */
const liftRows = (page: Page) =>
	page.locator('[data-testid="key-lift"], [data-testid="other-lift"]');

/** A lift row's name, as drawn. */
const nameOf = async (row: Locator) => (await row.locator('.name').textContent())!.trim();

/**
 * The Lifts page (All lifts' row, when the period has a sixth key lift or another lift): every lift
 * of the period is a row linking to its page, and a lift with an estimate says its best, which equals
 * the oracle's, a sixth key lift's as a row's does.
 */
async function expectLifts(page: Page, seeded: SeededAnalytics, weeks: number) {
	if ((await page.getByTestId('closer-all-lifts').count()) === 0) return;
	await onCloser(page, 'all-lifts', async () => {
		const { from, to } = periodOf(seeded, weeks);
		await expect(page.getByTestId('lifts-title')).toHaveText('Lifts');
		const rows = await liftRows(page).all();
		expect(rows.length, 'the period has lifts').toBeGreaterThan(0);
		for (const lift of rows) {
			await expect(lift).toHaveAttribute('href', /^\/progress\/exercises\/[^/?]+\?from=lifts/);
			// A lift done without a load has no estimate to check (its row says its sessions).
			if ((await lift.getAttribute('data-value')) === null) continue;
			const key = keyOf(seeded, (await lift.getAttribute('data-exercise'))!);
			const best = await bestE1rmBetween(key, from, to);
			expect(await valueOf(lift), `${key} over ${weeks} weeks`).toBeCloseTo(best!, 1);
			if ((await lift.getAttribute('data-testid')) === 'key-lift')
				expect(await valueOf(lift.getByTestId('best-e1rm')), `${key}, a sixth lift`).toBeCloseTo(
					best!,
					1
				);
		}
	});
}

/**
 * The tonnage table twin, on Weekly volume's page (gone to from its row and left after): the
 * period's complete weeks, then this week so far.
 */
async function expectTonnage(page: Page, seeded: SeededAnalytics, weeks: number) {
	await onCloser(page, 'volume', async () => {
		const oracle = (await weeklyTonnage(seeded.today)).slice(-(weeks + 1));
		const rows = tableRows(page.getByTestId('chart-tonnage'));
		await expect(rows).toHaveCount(weeks + 1);
		await expect(rows.last()).toHaveAttribute('data-in-progress', 'true');
		// Its sentence is about the hard sets a week, the figure beside tonnage on this page.
		await expect(page.getByTestId('detail-statement')).toHaveText(
			/^\s*(You do (a steady )?[\d.,]+ hard sets? a week|No hard sets in these weeks)/
		);
		for (const [i, week] of oracle.entries()) {
			const cell = rows.nth(i).locator('td').first();
			expect(await numberIn(cell), `tonnage, week of ${week.weekStart}`).toBeCloseTo(
				week.tonnageKg,
				-1
			);
		}
	});
}

/**
 * The shown (last complete) week's hard sets per group, on Muscle groups' page: each `group` row is
 * the oracle's hard sets for it (as the twin's rows are), and the sentence names every low group, or
 * counts them when there are three or more.
 */
async function expectGroups(page: Page, seeded: SeededAnalytics) {
	await onCloser(page, 'muscle-groups', async () => {
		const week = addDays(seeded.weekStart, -7);
		const oracle = (await hardSetsByGroup(seeded.today)).filter((row) => row.weekStart === week);
		const hardSets = (group: string) => oracle.find((o) => o.group === group)?.hardSets ?? 0;
		const rows = tableRows(page.getByTestId('chart-groups'));
		expect(await rows.count(), 'the major groups are judged').toBeGreaterThan(0);
		for (const row of await rows.all()) {
			const label = (await row.locator('th').textContent())!.trim();
			const group = Object.entries(MUSCLE_GROUP_LABEL).find(([, name]) => name === label)![0];
			expect(await numberIn(row.locator('td').first()), `${label} hard sets`).toBeCloseTo(
				hardSets(group),
				1
			);
		}
		// The rows say the same: one per judged group, each its week's hard sets and its status.
		const groups = page.getByTestId('group');
		await expect(groups).toHaveCount(await rows.count());
		await expect(page.getByText('Hard sets last week', { exact: true })).toBeVisible();
		const low: string[] = [];
		for (const row of await groups.all()) {
			const group = (await row.getAttribute('data-group'))!;
			expect(await valueOf(row), `${group} hard sets`).toBeCloseTo(hardSets(group), 1);
			expect(['below', 'within', 'above']).toContain(await row.getAttribute('data-status'));
			if ((await row.getAttribute('data-status')) === 'below')
				low.push(MUSCLE_GROUP_LABEL[group as keyof typeof MUSCLE_GROUP_LABEL]);
		}
		const statement = page.getByTestId('detail-statement');
		await expect(statement).toBeVisible();
		if (low.length === 0) await expect(statement).not.toContainText('less work than');
		else if (low.length >= 3) await expect(statement).toContainText('groups get less work than');
		else
			for (const name of low) {
				// A group's name mid-sentence: its first letter lowered ('Glutes & hips' is 'glutes & hips').
				await expect(statement).toContainText(name.charAt(0).toLowerCase() + name.slice(1));
			}
	});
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

	test('lifts, tonnage, muscle groups, RPE and PRs equal the oracles', async ({ page }) => {
		await navigateToStrength(page);
		const screen = page.getByTestId('progress-screen');
		await expect(screen).toHaveAttribute('data-view', 'strength');
		await expect(screen).toHaveAttribute('data-stage', 'history');
		await expect(page.getByTestId('progress-statement')).toBeVisible();

		await expectBestE1rms(page, seeded, 12);
		await expectTonnage(page, seeded, 12);
		await expectGroups(page, seeded);

		await onCloser(page, 'effort', async () => {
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
			// The sentence says how far the sets sit from their plan, in the words of one of the three.
			await expect(page.getByTestId('detail-statement')).toHaveText(
				/^\s*(Your sets feel (as hard as planned|a little off what was planned|well off what was planned)|Effort is judged once a planned set has an RPE)\s*$/
			);
		});

		// Every record of the period and this week, against all earlier training.
		await gotoCloser(page, 'records');
		const { from } = periodOf(seeded, 12);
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
		// Its sentence counts them: every record of the period, in words up to ten and digits after.
		const COUNT = ['One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
		const n = records.length;
		const said =
			n === 0 ? 'No new record' : `${COUNT[n - 1] ?? n} new ${n === 1 ? 'record' : 'records'}`;
		await expect(page.getByTestId('detail-statement')).toHaveText(`${said} in the last 12 weeks`);
		await leaveCloser(page);

		// The Lifts page holds a sixth key lift, and every lift of the period beyond the five.
		await expectLifts(page, seeded, 12);
	});

	test('the deload week’s range is the full range scaled by its volume', async ({ page }) => {
		await gotoHydrated(page, STRENGTH);
		await gotoCloser(page, 'muscle-groups');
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

	test('a Look closer row opens its page from the keyboard, and Back returns to it', async ({
		page
	}) => {
		await gotoHydrated(page, STRENGTH);
		const volume = page.getByTestId('closer-volume');
		// The row is a link: Tab reaches it from the last lift's row, and Enter follows it (no
		// disclosure, no Space).
		await expect(volume).toHaveAttribute('href', '/progress/strength/volume');
		await page.getByTestId('key-lift').last().focus();
		for (let tabs = 0; tabs < 40; tabs++) {
			if (await volume.evaluate((el) => el === document.activeElement)) break;
			await page.keyboard.press('Tab');
		}
		await expect(volume, 'Tab reaches the row').toBeFocused();
		await page.keyboard.press('Enter');
		await expect(page).toHaveURL(/\/progress\/strength\/volume$/);
		await expect(page.getByRole('heading', { level: 1, name: 'Weekly volume' })).toHaveCount(1);
		await expect(page.getByTestId('tile-tonnage')).toBeVisible();
		// Back lands on the view with the row it came from in view, not at the top of it.
		await page.goBack();
		await expect(page).toHaveURL(/\/progress\?view=strength$/);
		await expect(page.getByTestId('closer-volume')).toBeInViewport();
	});

	test('each page is titled by its name, and says its sentence', async ({ page }) => {
		await gotoHydrated(page, STRENGTH);
		const keys = ['muscle-groups', 'volume', 'effort', 'records'];
		for (const key of keys) {
			await gotoCloser(page, key);
			// A sentence of its own, not its row's title again.
			const statement = page.getByTestId('detail-statement');
			await expect(statement).toBeVisible();
			await expect(statement).not.toHaveText(CLOSER_NAME[key]!);
			await expect(page.getByTestId('progress-back')).toHaveText(/Strength/);
			await leaveCloser(page);
		}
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

	test('All lifts lists every lift of the period, alphabetical, and one search finds one', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress/strength/lifts');
		const { from, to } = periodOf(seeded, 12);
		await expect(page.getByRole('heading', { level: 1, name: 'Lifts', exact: true })).toHaveCount(
			1
		);
		await expect(page.getByTestId('lifts-title')).toHaveText('Lifts');
		await expect(page).toHaveTitle('Lifts · Strength · Progress · Performance Coach');
		await expect(page.getByTestId('progress-back')).toHaveText(/Strength/);
		await expect(page.getByTestId('progress-back')).toHaveAttribute(
			'href',
			'/progress?view=strength'
		);

		// Every lift of the period, alphabetical, each a link to its page; the best of one with an
		// estimate is the oracle's, a key lift's and another's alike.
		const rows = liftRows(page);
		const names = await Promise.all((await rows.all()).map(nameOf));
		expect(names.length, 'the period has lifts').toBeGreaterThan(2);
		expect(names).toEqual(names.toSorted((a, b) => a.localeCompare(b)));
		let estimated = 0;
		for (const lift of await rows.all()) {
			await expect(lift).toHaveAttribute('href', /^\/progress\/exercises\/[^/?]+\?from=lifts$/);
			if ((await lift.getAttribute('data-value')) === null) continue;
			estimated++;
			const key = keyOf(seeded, (await lift.getAttribute('data-exercise'))!);
			expect(await valueOf(lift), key).toBeCloseTo((await bestE1rmBetween(key, from, to))!, 1);
		}
		expect(estimated, 'lifts with an estimate').toBeGreaterThan(0);
		await expect(page.getByTestId('lifts-count')).toHaveText(`${names.length} lifts`);

		// The field: 56 px, its icon 18 px from its start inside it, the text starting 48 px in.
		const field = page.getByTestId('lift-search');
		await expect(field).toHaveRole('searchbox');
		await expect(field).toHaveAccessibleName('Search lifts');
		await expect(field).toHaveAttribute('placeholder', 'Search lifts');
		const box = await boxOf(field);
		expect(Math.round(box.height)).toBe(56);
		await expect(field).toHaveCSS('padding-left', '48px');
		// The icon is in the box beside the input (an XPath name test cannot match an SVG element).
		const icon = await boxOf(field.locator('xpath=following-sibling::*[1]').locator('svg'));
		expect(Math.round(icon.width)).toBe(18);
		expect(Math.abs(icon.x - (box.x + 18))).toBeLessThanOrEqual(1);
		expect(Math.abs(icon.y + icon.height / 2 - (box.y + box.height / 2))).toBeLessThanOrEqual(1);

		// Typing filters as it goes: case aside, and the status says how many are left.
		const squats = names.filter((name) => name.toLowerCase().includes('squ'));
		expect(squats.length, 'the history has a squat').toBeGreaterThan(0);
		await field.pressSequentially('SQU');
		await expect(rows).toHaveCount(squats.length);
		expect(await Promise.all((await rows.all()).map(nameOf))).toEqual(squats);
		await expect(page.getByTestId('lifts-count')).toHaveText(
			`${squats.length} ${squats.length === 1 ? 'lift' : 'lifts'}`
		);
		await expect(page.getByTestId('lifts-none')).toHaveCount(0);
		// Enter does nothing more: no form, no request, the page where it was.
		await field.press('Enter');
		await expect(page).toHaveURL(/\/progress\/strength\/lifts$/);
		await expect(rows).toHaveCount(squats.length);

		// A word no lift has: the rows give way to what was looked for, and a way to look wider.
		await field.fill('zzz');
		await expect(rows).toHaveCount(0);
		await expect(page.getByTestId('lifts-none')).toHaveText(
			'No lift called “zzz” in the last 12 weeks'
		);
		await expect(page.getByTestId('lifts-count')).toHaveText('No lifts');
		await expect(page.getByTestId('lifts-look-back')).toHaveAttribute(
			'href',
			'/progress/strength/lifts?period=all'
		);
		await expect(page.getByTestId('lifts-look-back')).toContainText('Look back over everything');
		await auditBothThemes(page, 'Progress strength, All lifts, no match');

		// Clearing it brings every lift back.
		await field.fill('');
		await expect(rows).toHaveCount(names.length);
		await expect(page.getByTestId('lifts-none')).toHaveCount(0);
	});

	test('the search is the page’s alone: a period switch and Back start it empty', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress/strength/lifts');
		const field = page.getByTestId('lift-search');
		await field.fill('squ');
		await (await periodLink(page, 'Last 4 weeks')).click();
		await expect(page).toHaveURL(/\/progress\/strength\/lifts\?period=4w$/);
		// The sheet stays a modal while it slides away, and the page behind it is inert till then.
		await expect(page.getByTestId('period-sheet')).toBeHidden();
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expect(field).toHaveValue('');
		// Each lift opens its page over this period, and Back returns to the list, not to the search.
		await field.fill('squ');
		const lift = liftRows(page).first();
		await expect(lift).toHaveAttribute('href', /\?from=lifts&period=4w$/);
		await lift.click();
		await expect(page).toHaveURL(/\/progress\/exercises\/[^/?]+\?from=lifts&period=4w$/);
		await page.goBack();
		await expect(page).toHaveURL(/\/progress\/strength\/lifts\?period=4w$/);
		await expect(page.getByTestId('lift-search')).toHaveValue('');
		// Over everything, a search that finds nothing has no wider period to offer.
		await (await periodLink(page, 'Everything')).click();
		await expect(page).toHaveURL(/\/progress\/strength\/lifts\?period=all$/);
		await expect(page.getByTestId('period-sheet')).toBeHidden();
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await page.getByTestId('lift-search').fill('zzz');
		await expect(page.getByTestId('lifts-none')).toHaveText(
			'No lift called “zzz” in everything you’ve logged'
		);
		await expect(page.getByTestId('lifts-look-back')).toHaveCount(0);
	});

	test('a Look back row hands the focus to the new page’s title, not the body', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress/strength/lifts?period=4w');
		await page.getByTestId('lift-search').fill('zzz');
		await page.getByTestId('lifts-look-back').click();
		await expect(page).toHaveURL(/\/progress\/strength\/lifts\?period=all$/);
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expect(page.getByTestId('lifts-title')).toBeFocused();
		await expect(page.getByTestId('lift-search')).toHaveValue('');
	});

	test('a page whose read fails is clean in both themes, and Try again brings it back', async ({
		page,
		context
	}) => {
		await context.addCookies([{ name: 'pc-test-fail', value: 'progress-view', url: ORIGIN }]);
		try {
			await gotoHydrated(page, '/progress/strength/lifts');
			const failed = page.getByTestId('progress-failed');
			await expect(failed).toContainText('Your progress didn’t load');
			await expect(page).toHaveTitle('Lifts · Strength · Progress · Performance Coach');
			await auditBothThemes(page, 'Progress strength, All lifts, did not load');
			await expectNoSideScroll(page);
		} finally {
			await context.clearCookies({ name: 'pc-test-fail' });
		}
		await page.getByTestId('progress-retry').click();
		await expect(page.getByTestId('progress-failed')).toHaveCount(0);
		await expect(page.getByTestId('lifts-title')).toBeVisible();
	});

	test('axe is clean in both themes, on every Look closer page too; the phone screen is captured, and 320 px fits', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, STRENGTH);
		await captureScreen(page, testInfo, 'progress-strength-phone');
		await auditBothThemes(page, 'Progress strength');
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);

		// Each Look closer row's page, the same.
		await auditClosers(page, 'Progress strength');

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
			const closers = await ids(page.getByTestId('progress-look-closer').locator(':scope > a'));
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

		test('the list switches the view, and How and Look closer follow it to the new view', async ({
			page
		}) => {
			await gotoHydrated(page, STRENGTH);
			await expect(page.getByTestId('how-worked-out')).toHaveAttribute(
				'href',
				'/progress/strength/how'
			);
			await expect(page.getByTestId('closer-volume')).toHaveAttribute(
				'href',
				'/progress/strength/volume'
			);
			// A client navigation to Running, from the list beside the view: the same screen takes
			// Running's data, and its links must not keep Strength's (a list keyed by place would).
			await page.getByTestId('progress-list').getByTestId('row-running').click();
			await expect(page).toHaveURL(/\/progress\?view=running$/);
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'running');
			await expect(page.getByTestId('how-worked-out')).toHaveAttribute(
				'href',
				'/progress/running/how'
			);
			await expect(page.getByTestId('closer-volume')).toHaveCount(0);
			const closers = page.locator('[data-testid^="closer-"]');
			expect(await closers.count(), 'Running has Look closer rows').toBeGreaterThan(0);
			for (const closer of await closers.all())
				await expect(closer).toHaveAttribute('href', /^\/progress\/running\/[a-z-]+$/);
			if ((await page.getByTestId('closer-efforts').count()) > 0)
				await expect(page.getByTestId('closer-efforts')).toHaveAttribute(
					'href',
					'/progress/running/efforts'
				);
		});

		test('All lifts is one readable column: the title, the field and the rows 40, 28 and 16 px apart, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, '/progress/strength/lifts');
			const detail = page.getByTestId('progress-detail');
			// No list beside it, and the back link shows at a desk.
			await expect(detail).not.toHaveAttribute('data-layout', /./);
			await expectMainCentred(page, await tokenPx(page, '--content-readable'));
			await expect(page.getByTestId('progress-back')).toBeVisible();
			// The top line starts 48 px down (Today's rule); then 40 to the title, 28 to the field, 16
			// to the first row, which is 60 tall.
			await expect(detail.locator('.top')).toHaveCSS('margin-top', '48px');
			await expectGaps(detail, [
				[
					'top line to title',
					{ at: '.top', by: 'box' },
					{ at: '[data-testid="lifts-title"]', by: 'words' },
					40
				],
				[
					'title to field',
					{ at: '[data-testid="lifts-title"]', by: 'words' },
					{ at: '[data-testid="lift-search"]', by: 'box' },
					28
				],
				[
					'field to first row',
					{ at: '[data-testid="lift-search"]', by: 'box' },
					{ at: '[data-testid="lifts-rows"] li', by: 'box' },
					16
				]
			]);
			const row = await boxOf(liftRows(page).first());
			expect(Math.round(row.height)).toBe(60);
			for (const width of DESKTOP_WIDTHS) {
				await page.setViewportSize({ width, height: 900 });
				await expectNoSideScroll(page);
			}
			await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: 900 });
			await expectNoSideScroll(page);
			await page.setViewportSize(DESKTOP.viewport);
			await auditBothThemes(page, 'Progress strength, All lifts, desktop');
			await captureScreen(page, testInfo, 'progress-lifts-desktop');
		});
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('the server renders the figures and the table twins hold the oracle values', async ({
			page
		}) => {
			await page.goto(STRENGTH);
			// Each Look closer row is a link: followed without JavaScript, its page holds the figures and
			// twins in the markup.
			await expectBestE1rms(page, seeded, 12);
			await expectTonnage(page, seeded, 12);
			await expectGroups(page, seeded);
			await expect(page.getByTestId('progress-chart').getByTestId('chart-no-js')).toHaveText(
				'Chart needs JavaScript'
			);
			await tapPeriod(page, 'Last 4 weeks');
			await expect(page).toHaveURL(/\/progress\?view=strength&period=4w$/);
			await expectTonnage(page, seeded, 4);
		});

		test('All lifts has its field and every row, and the field filters nothing', async ({
			page
		}) => {
			await page.goto('/progress/strength/lifts');
			const rows = liftRows(page);
			const lifts = await rows.count();
			expect(lifts, 'every lift of the period is in the markup').toBeGreaterThan(0);
			const field = page.getByTestId('lift-search');
			await expect(field).toBeVisible();
			await field.fill('zzz');
			await expect(rows).toHaveCount(lifts);
			await expect(page.getByTestId('lifts-none')).toHaveCount(0);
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
		// The week so far is said under the volume figures, on Look closer → Weekly volume's page; the
		// other pages the view has no closer for say the view's own words.
		await gotoCloser(page, 'volume');
		await expect(page.getByTestId('tile-tonnage').getByTestId('so-far')).toContainText(
			'This week so far:'
		);
		await leaveCloser(page);
		await page.goto('/progress/strength/muscle-groups');
		await expect(page.getByTestId('detail-statement')).toHaveText(
			'Your first week of lifting is under way'
		);
		await expect(page.getByTestId('detail-empty')).toHaveAttribute(
			'href',
			'/progress?view=strength'
		);
		await expect(page).toHaveTitle('Muscle groups · Strength · Progress · Performance Coach');
		// A page the view has no closer for is clean in both themes: its sentence, lead and way back.
		await auditBothThemes(page, 'Progress strength, muscle groups, first week');
		// All lifts says the view's own words too, with no search, and the week's lifts under them.
		await page.goto('/progress/strength/lifts');
		await expect(page.getByTestId('detail-statement')).toHaveText(
			'Your first week of lifting is under way'
		);
		await expect(page.getByTestId('lift-search')).toHaveCount(0);
		await expect(page.getByTestId('lifts-rows')).toBeVisible();
		expect(await liftRows(page).count(), 'the week so far has lifts').toBeGreaterThan(0);
		await expect(page.getByTestId('detail-empty')).toHaveAttribute(
			'href',
			'/progress?view=strength'
		);
		await auditBothThemes(page, 'Progress strength, All lifts, first week');
		await gotoHydrated(page, STRENGTH);
		await auditBothThemes(page, 'Progress strength, first week');
	});
});
