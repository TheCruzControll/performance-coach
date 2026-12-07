/**
 * Progress → Muay Thai, Training load, Consistency and Recovery (src/routes/(app)/progress,
 * screens/muay-thai.ts, load.ts, consistency.ts and recovery.ts; they were the General tab), each
 * one sentence, one chart and its rows, then Look closer (Recovery's notes, a link to its page,
 * v2/15c) and How it's worked out (a page of its own, v2/15a), server-rendered from the general service. On the twelve-weeks history Consistency's
 * sentence, adherence rate, counts (moved included) and each week's rate, and its sessions by
 * discipline; Training load's time by discipline, last week's groups and each week's load; Muay
 * Thai's classes, minutes, hard classes and rounds; and Recovery's mean of each measure and its
 * notes equal the SQL oracles (e2e/oracles/general.ts, recovery.ts), each read through its kept
 * hook (on the page its Look closer row opens, or the How page gone to), at 12 weeks and at 4; the ratio carries its caveat and
 * its twin the typical range in words; the time and load twins name every group in the one order,
 * then the total; a note with markup prints as text; the period sheet's links (and without
 * JavaScript the links under the period line) keep the view; a new owner and a first week are
 * told what appears and when, in each view's own words; axe is clean in both themes on a phone,
 * on the How page and the Look closer page, and in a desktop window, beside the list with its own row the page
 * (v2/14g); without JavaScript the figures, the twins and the notes are in the markup, and How it's
 * worked out and the notes are followed as links.
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import { DISCIPLINE_INFO, type Discipline } from '../src/lib/domain/profile/catalog';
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
import { adherence, disciplineWeeks, muayThaiWeeks, weeklyLoad } from './oracles/general';
import { recoveryMeans } from './oracles/recovery';
import { captureScreen, gotoHydrated } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const MUAY_THAI = '/progress?view=muay-thai';
const LOAD = '/progress?view=load';
const CONSISTENCY = '/progress?view=consistency';
const RECOVERY = '/progress?view=recovery';
/** The four views by their id, as the home's rows (`row-{id}`) and the screens name them. */
const VIEWS = [
	['muay-thai', MUAY_THAI, 'muay thai'],
	['load', LOAD, 'training load'],
	['consistency', CONSISTENCY, 'consistency'],
	['recovery', RECOVERY, 'recovery']
] as const;
/** The fixture's note, and what replaces it to prove notes print as text. */
const NOTE = 'Legs heavy after the long run';
const MARKUP = '<b>Legs</b> heavy <img src=x onerror="document.title=1">';

/** A discipline's column in the stacked twins: its colour group's name. */
const COLUMN: Record<string, string> = {
	strength: 'Strength',
	powerlifting: 'Strength',
	weightlifting: 'Strength',
	hypertrophy: 'Hypertrophy',
	running: 'Running',
	distance_running: 'Running',
	muay_thai: 'Muay Thai',
	athletic: 'Conditioning',
	custom: 'Conditioning'
};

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
const tableOf = (page: Page, id: string) => page.getByTestId(id).getByTestId('chart-table');
const valueOf = async (locator: Locator) => Number(await locator.getAttribute('data-value'));

/**
 * Opens a disclosure by its own summary, its first child (the table twins inside it are
 * disclosures with summaries of their own), unless it is open already. A `<details>` opens
 * without JavaScript too.
 */
async function open(details: Locator) {
	if ((await details.getAttribute('open')) === null)
		await details.locator(':scope > summary').click();
	await expect(details).toHaveAttribute('open', '');
}

/**
 * Follows the view's "How it’s worked out" link to its page (v2/15a), over the view and the period
 * the URL names, and waits for it to hydrate (without JavaScript, for the network to settle). A
 * link, so it works without JavaScript. `leaveHow` goes back to the view.
 */
async function gotoHow(page: Page) {
	const { searchParams } = new URL(page.url());
	const [view, period] = [searchParams.get('view'), searchParams.get('period')];
	const link = page.getByTestId('how-worked-out');
	// The link leaves the default 12 weeks out of its address.
	const href = `/progress/${view}/how${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the link keeps the view and period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('how-title')).toBeVisible();
	await page.waitForLoadState('networkidle');
}
async function leaveHow(page: Page) {
	await page.goBack();
	await expect(page.getByTestId('progress-screen')).toBeVisible();
	await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
}
/** What each Look closer page is called (Recovery's is the only one here), and its view's name in a title. */
const CLOSER_NAME: Record<string, string> = { notes: 'Your notes' };
/**
 * Follows a Look closer row (a link, v2/15c) to its page, over the view and the period the URL
 * names, and waits for it to hydrate (without JavaScript, for the network to settle). The page is
 * named by one h1 and by its title. `leaveCloser` goes back to the view.
 */
async function gotoCloser(page: Page, key: string) {
	const { searchParams } = new URL(page.url());
	const [view, period] = [searchParams.get('view')!, searchParams.get('period')];
	const link = page.getByTestId(`closer-${key}`);
	// The link leaves the default 12 weeks out of its address.
	const href = `/progress/${view}/${key}${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the row keeps the view and period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('closer-page')).toBeVisible();
	await expect(
		page.getByRole('heading', { level: 1, name: CLOSER_NAME[key]!, exact: true })
	).toHaveCount(1);
	await expect(page).toHaveTitle(
		new RegExp(`^${CLOSER_NAME[key]} · [^·]+ · Progress · Performance Coach$`)
	);
	await page.waitForLoadState('networkidle');
}
async function leaveCloser(page: Page) {
	await page.goBack();
	await expect(page.getByTestId('progress-screen')).toBeVisible();
	await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
}

/**
 * Follows How's "See the numbers" row to the view's numbers page (v2/15b), over the view and the
 * period the URL names, and waits for it to hydrate (without JavaScript, for the network to
 * settle). A link, so it works without JavaScript. The chart tables are on it.
 */
async function gotoNumbers(page: Page) {
	const { pathname, searchParams } = new URL(page.url());
	const [view, period] = [pathname.split('/')[2], searchParams.get('period')];
	const link = page.getByTestId('see-numbers');
	// The row leaves the default 12 weeks out of its address.
	const href = `/progress/${view}/numbers${period && period !== '12w' ? `?period=${period}` : ''}`;
	await expect(link, 'the row keeps the view and period shown').toHaveAttribute('href', href);
	await link.click();
	await expect(page).toHaveURL((url) => url.pathname + url.search === href);
	await expect(page.getByTestId('numbers-page')).toBeVisible();
	await page.waitForLoadState('networkidle');
}
/**
 * Reads `readHow` on the view's How page and `readNumbers` on its numbers page, then goes back to
 * the view.
 */
async function onHowAndNumbers(
	page: Page,
	readHow: () => Promise<void>,
	readNumbers: () => Promise<void>
) {
	await gotoHow(page);
	await readHow();
	await gotoNumbers(page);
	await readNumbers();
	await page.goBack();
	await expect(page.getByTestId('how-title')).toBeVisible();
	await leaveHow(page);
}
/** Reads `read` on the view's numbers page (through How), then goes back to the view. */
const onNumbers = (page: Page, read: () => Promise<void>) =>
	onHowAndNumbers(page, async () => {}, read);

/**
 * Every Look closer page the view has (Recovery's notes), in both themes at 393 px and at 320 px
 * with nothing scrolling sideways, its table twins open: what an audit reads on a view's pages
 * (How and the numbers are theirs).
 */
async function auditClosers(page: Page, label: string) {
	const keys = await page
		.locator('[data-testid^="closer-"]')
		.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')!.slice('closer-'.length)));
	for (const key of keys) {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoCloser(page, key);
		for (const twin of await page.getByTestId('chart-table').all()) await open(twin);
		await auditBothThemes(page, `${label}, ${CLOSER_NAME[key]}`);
		await expectNoSideScroll(page);
		await page.setViewportSize({ width: 320, height: 640 });
		await expectNoSideScroll(page);
		await leaveCloser(page);
	}
	await page.setViewportSize({ width: 393, height: 659 });
}

/** The period's complete weeks' Mondays, then this week's. */
const mondaysOf = (seeded: SeededAnalytics, weeks: number) =>
	Array.from({ length: weeks + 1 }, (_, i) => addDays(seeded.weekStart, -7 * (weeks - i)));
/** The period's complete weeks: `weeks` weeks ending the Sunday before this week. */
const periodOf = (seeded: SeededAnalytics, weeks: number) => ({
	from: addDays(seeded.weekStart, -7 * weeks),
	to: addDays(seeded.weekStart, -1)
});

/** A table twin's column headers after the row header, their units left off. */
async function headersOf(page: Page, id: string): Promise<string[]> {
	const headers = await tableOf(page, id).locator('thead th').allTextContents();
	return headers.slice(1).map((header) => header.replace(/\s*\(.*\)$/, '').trim());
}

/** A table twin's cells by column header ('Strength'), a row a week; '—' is null. */
async function cells(page: Page, id: string): Promise<Record<string, (number | null)[]>> {
	const headers = await headersOf(page, id);
	const rows = await tableOf(page, id)
		.locator('tbody tr')
		.evaluateAll((trs) =>
			trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent!.trim()))
		);
	return Object.fromEntries(
		headers.map((header, c) => [
			header,
			rows.map((row) => (row[c]!.startsWith('—') ? null : Number(row[c]!.replace(/,/g, ''))))
		])
	);
}

/**
 * Consistency (open on it): the sentence's sessions done of due, the period's counts as rows (moved
 * included), then on its How page the adherence rate and on its numbers page each week's rate in
 * its twin, from the oracle (gone to and left again, unless `how` is false: a page without
 * JavaScript reads them where it is, `expectAdherenceHow` and `expectAdherenceNumbers`).
 */
async function expectAdherence(page: Page, seeded: SeededAnalytics, weeks: number, how = true) {
	const mondays = mondaysOf(seeded, weeks);
	const oracle = await adherence(mondays[0]!, addDays(seeded.weekStart, -1), seeded.today);
	const sum = (key: 'completed' | 'skipped' | 'missed' | 'moved' | 'extra') =>
		oracle.reduce((total, w) => total + w[key], 0);
	const due = sum('completed') + sum('skipped') + sum('missed');
	await expect(page.getByTestId('progress-statement')).toContainText(
		`You did ${sum('completed')} of ${due} sessions`
	);
	const counts = page.getByTestId('adherence-counts');
	for (const key of ['completed', 'skipped', 'missed', 'moved', 'extra'] as const)
		expect(await valueOf(counts.locator(`[data-key="${key}"]`)), key).toBe(sum(key));
	if (how)
		await onHowAndNumbers(
			page,
			() => expectAdherenceHow(page, seeded, weeks),
			() => expectAdherenceNumbers(page, seeded, weeks)
		);
}

/** Consistency's How page: the adherence rate. */
async function expectAdherenceHow(page: Page, seeded: SeededAnalytics, weeks: number) {
	const mondays = mondaysOf(seeded, weeks);
	const oracle = await adherence(mondays[0]!, addDays(seeded.weekStart, -1), seeded.today);
	const sum = (key: 'completed' | 'skipped' | 'missed') =>
		oracle.reduce((total, w) => total + w[key], 0);
	const due = sum('completed') + sum('skipped') + sum('missed');
	expect(await valueOf(page.getByTestId('tile-adherence'))).toBeCloseTo(
		(sum('completed') * 100) / due,
		1
	);
}

/** Consistency's numbers page: each week's rate in its twin. */
async function expectAdherenceNumbers(page: Page, seeded: SeededAnalytics, weeks: number) {
	const mondays = mondaysOf(seeded, weeks);
	const oracle = await adherence(mondays[0]!, addDays(seeded.weekStart, -1), seeded.today);
	const rates = (await cells(page, 'chart-adherence'))['Adherence']!;
	expect(rates).toHaveLength(weeks + 1);
	for (const [i, monday] of mondays.slice(0, -1).entries()) {
		const pct = oracle.find((w) => w.weekStart === monday)?.pct ?? null;
		if (pct === null) expect(rates[i], `week of ${monday}`).toBeNull();
		else expect(Math.abs(rates[i]! - pct), `week of ${monday}`).toBeLessThanOrEqual(0.5);
	}
}

/** The oracle's weeks of one Monday, added up by column: sessions or minutes by group. */
async function byColumn(today: string, monday: string, key: 'sessions' | 'minutes') {
	const out: Record<string, number> = {};
	for (const w of (await disciplineWeeks(today)).filter((w) => w.weekStart === monday))
		out[COLUMN[w.discipline]!] = (out[COLUMN[w.discipline]!] ?? 0) + w[key];
	return out;
}

/** Consistency's sessions twin, on its numbers page: sessions by discipline, a row a week (this week last). */
async function expectSessions(page: Page, seeded: SeededAnalytics, weeks: number) {
	const sessions = await cells(page, 'chart-sessions');
	for (const [i, monday] of mondaysOf(seeded, weeks).entries())
		for (const [column, count] of Object.entries(await byColumn(seeded.today, monday, 'sessions')))
			expect(sessions[column]?.[i] ?? 0, `${column} sessions, week of ${monday}`).toBe(count);
}

/**
 * Training load (open on it): last week's time by group as rows, largest first, at most four; then
 * on its numbers page (gone to and left again unless `how` is false: `expectTimeNumbers` reads it
 * where it is) the time twin, minutes by discipline a week.
 */
async function expectTime(page: Page, seeded: SeededAnalytics, weeks: number, how = true) {
	const lastWeek = addDays(seeded.weekStart, -7);
	const done = (await disciplineWeeks(seeded.today)).filter((w) => w.weekStart === lastWeek);
	const groups = page.locator('[data-testid^="row-time-"]');
	const shown = await groups.evaluateAll((rows) =>
		rows.map((row) => ({
			group: row.getAttribute('data-group')!,
			seconds: Number(row.getAttribute('data-value'))
		}))
	);
	expect(shown.length, 'last week’s groups are rows').toBeGreaterThan(0);
	expect(shown.length).toBeLessThanOrEqual(4);
	expect(shown.map((g) => g.seconds)).toEqual(shown.map((g) => g.seconds).sort((a, b) => b - a));
	for (const { group, seconds } of shown) {
		const minutes = done
			.filter((w) => DISCIPLINE_INFO[w.discipline as Discipline].tone === group)
			.reduce((n, w) => n + w.minutes, 0);
		expect(Math.abs(seconds / 60 - minutes), `${group} last week`).toBeLessThanOrEqual(0.5);
	}

	if (how) await onNumbers(page, () => expectTimeNumbers(page, seeded, weeks));
}

/** Training load's numbers page: the time twin, minutes by discipline a week. */
async function expectTimeNumbers(page: Page, seeded: SeededAnalytics, weeks: number) {
	const minutes = await cells(page, 'chart-time');
	for (const [i, monday] of mondaysOf(seeded, weeks).entries())
		for (const [column, total] of Object.entries(await byColumn(seeded.today, monday, 'minutes')))
			expect(
				Math.abs((minutes[column]?.[i] ?? 0) - total),
				`${column} minutes, week of ${monday}`
			).toBeLessThanOrEqual(0.5);
}

/** Training load's load twin, on its numbers page: each week's session-RPE load, the twin's Total. */
async function expectLoad(page: Page, seeded: SeededAnalytics, weeks: number) {
	const oracle = await weeklyLoad(seeded.today);
	const totals = (await cells(page, 'chart-load'))['Total']!;
	for (const [i, monday] of mondaysOf(seeded, weeks).entries()) {
		const au = oracle.find((w) => w.weekStart === monday)?.loadAu ?? 0;
		expect(Math.abs((totals[i] ?? 0) - au), `load, week of ${monday}`).toBeLessThanOrEqual(0.1);
	}
}

/**
 * Muay Thai (open on it): its classes, minutes and rounds (sparring included) as rows, over the
 * period's complete weeks; every class is rated 7, so every class is a hard one.
 */
async function expectMuayThai(page: Page, seeded: SeededAnalytics, weeks: number) {
	const complete = new Set(mondaysOf(seeded, weeks).slice(0, -1));
	const oracle = (await muayThaiWeeks(seeded.today)).filter((w) => complete.has(w.weekStart));
	const count = (key: string) =>
		valueOf(page.getByTestId('mt-count').and(page.locator(`[data-key="${key}"]`)));
	const sessions = oracle.reduce((n, w) => n + w.sessions, 0);
	expect(await count('sessions')).toBe(sessions);
	expect(await count('hard')).toBe(sessions);
	expect(await count('rounds')).toBe(oracle.reduce((n, w) => n + w.rounds + w.sparringRounds, 0));
	expect(await count('minutes')).toBeCloseTo(
		oracle.reduce((n, w) => n + w.minutes, 0),
		6
	);
}

/** Recovery (open on it): each measure's mean over the period's complete weeks, and the notes. */
async function expectRecovery(page: Page, seeded: SeededAnalytics, weeks: number) {
	const { from, to } = periodOf(seeded, weeks);
	const oracle = await recoveryMeans(from, to);
	for (const id of ['energy', 'sleep', 'soreness', 'stress'] as const)
		expect(await valueOf(page.getByTestId(`row-recovery-${id}`)), id).toBeCloseTo(oracle[id]!, 2);
	// Your notes counts the check-ins, the written notes among them listed under it.
	const notes = (await recoveryMeans(from, seeded.today)).notes;
	await expect(page.getByTestId('closer-notes')).toContainText(
		`${notes} ${notes === 1 ? 'check-in' : 'check-ins'}`
	);
}

/** Opens a view from the home's row of it, a client navigation, and finds its history. */
async function fromHome(page: Page, id: (typeof VIEWS)[number][0]) {
	await gotoHydrated(page, '/progress');
	await page.getByTestId(`row-${id}`).click();
	await expect(page).toHaveURL(new RegExp(`/progress\\?view=${id}$`));
	const screen = page.getByTestId('progress-screen');
	await expect(screen).toHaveAttribute('data-view', id);
	await expect(screen).toHaveAttribute('data-stage', 'history');
	await expect(page.getByTestId('progress-chart')).toBeVisible();
}

test.describe('twelve weeks', () => {
	let seeded: SeededAnalytics;

	test.beforeAll(async ({ request }) => {
		seeded = await seedAnalytics(request, 'twelve-weeks');
	});

	test('adherence, sessions and minutes by discipline, load and Muay Thai equal the oracles', async ({
		page
	}) => {
		await fromHome(page, 'consistency');
		await expectAdherence(page, seeded, 12);
		// Every complete week has a session.
		await expect(page.getByTestId('progress-statement')).toContainText('and trained every week');
		await onHowAndNumbers(
			page,
			() => expect(page.getByTestId('adherence-so-far')).toContainText('This week so far:'),
			() => expectSessions(page, seeded, 12)
		);

		await fromHome(page, 'load');
		await expectTime(page, seeded, 12);
		await onNumbers(page, () => expectLoad(page, seeded, 12));

		await fromHome(page, 'muay-thai');
		await expectMuayThai(page, seeded, 12);
		// One class each week, each 90 minutes at RPE 7: the effort holds.
		await expect(page.getByTestId('progress-statement')).toContainText('One class a week');

		await fromHome(page, 'recovery');
		await expectRecovery(page, seeded, 12);
	});

	test('the acute:chronic ratio carries its caveat in words, with today’s ratio', async ({
		page
	}) => {
		await gotoHydrated(page, LOAD);
		// Where this week sits against the owner's usual is a row, the ratio behind it.
		const usual = page.getByTestId('acwr-current');
		expect(await valueOf(usual)).toBeGreaterThan(0);
		await expect(usual).toContainText('Against your usual');
		await expect(usual).toContainText(/(Below|Within|Above) the typical range|A sharp rise/);
		const ratio = await valueOf(usual);
		await gotoHow(page);
		await expect(page.getByTestId('acwr-caveat')).toBeVisible();
		await expect(page.getByTestId('acwr-caveat')).toContainText('not an injury predictor');
		await expect(page.getByTestId('acwr-caveat')).toContainText('rules of thumb');
		expect(await valueOf(page.getByTestId('figure-acwr'))).toBeCloseTo(ratio, 2);
		// A table shades nothing: the typical range is said above the ratio's twin, on the numbers.
		await gotoNumbers(page);
		await expect(page.getByTestId('chart-acwr')).toContainText('Typical range 0.8 to 1.3');
	});

	test('the time and load twins name every group in the one order, then the total', async ({
		page
	}) => {
		await gotoHydrated(page, LOAD);
		await gotoHow(page);
		// The load in AU is a figure of its own, on How; the twins are on the numbers.
		await expect(page.getByTestId('tile-load')).toContainText('Training load in AU');
		await gotoNumbers(page);
		for (const id of ['chart-time', 'chart-load'])
			expect(await headersOf(page, id), id).toEqual(['Strength', 'Muay Thai', 'Running', 'Total']);
	});

	test('a note with markup prints as text, never as markup', async ({ page }) => {
		await query(`update recovery_notes set note = $1 where note = $2`, [MARKUP, NOTE]);
		try {
			await gotoHydrated(page, RECOVERY);
			await gotoCloser(page, 'notes');
			await expect(page).toHaveURL(/\/progress\/recovery\/notes$/);
			// The sentence counts the check-ins over the period; each note has its day under it.
			await expect(page.getByTestId('detail-statement')).toHaveText(
				/check-ins in the last 12 weeks\s*$/
			);
			const note = page.getByTestId('recovery-note').filter({ hasText: 'heavy' });
			await expect(note).toContainText(MARKUP);
			await expect(note.locator('b, img')).toHaveCount(0);
			await expect(page).not.toHaveTitle('1');
		} finally {
			await query(`update recovery_notes set note = $1 where note = $2`, [NOTE, MARKUP]);
		}
	});

	test('a period link keeps the view and the figures follow', async ({ page }) => {
		await gotoHydrated(page, CONSISTENCY);
		await (await periodLink(page, 'Last 4 weeks')).click();
		await expect(page).toHaveURL(/\/progress\?view=consistency&period=4w$/);
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expectAdherence(page, seeded, 4);
		await onNumbers(page, () => expectSessions(page, seeded, 4));

		await page.goBack();
		await expect(page).toHaveURL(/\/progress\?view=consistency$/);
		// Back changes the URL before the 12 weeks load: wait for them to be the period shown.
		await expect(periodLine(page)).toHaveAccessibleName('Last 12 weeks, change');
		await expect(page.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		await expectAdherence(page, seeded, 12);

		// The other three views read the same 4 weeks.
		await gotoHydrated(page, `${LOAD}&period=4w`);
		await expectTime(page, seeded, 4);
		await onNumbers(page, () => expectLoad(page, seeded, 4));
		await gotoHydrated(page, `${MUAY_THAI}&period=4w`);
		await expectMuayThai(page, seeded, 4);
		await gotoHydrated(page, `${RECOVERY}&period=4w`);
		await expectRecovery(page, seeded, 4);
	});

	test('axe is clean in both themes; the phone screen is captured, and 320 px fits', async ({
		page
	}, testInfo) => {
		// Four views, each with its closers, How and numbers, in both themes: 25 s on a quiet runner.
		test.slow();
		for (const [id, url, name] of VIEWS) {
			await page.setViewportSize({ width: 393, height: 659 });
			await gotoHydrated(page, url);
			await captureScreen(page, testInfo, `progress-${id}-phone`);
			await auditBothThemes(page, `Progress ${name}`);
			await expectNoSideScroll(page);
			await page.setViewportSize({ width: 320, height: 640 });
			await expectNoSideScroll(page);

			// Its Look closer pages, the same (Recovery's notes).
			await auditClosers(page, `Progress ${name}`);
			await page.setViewportSize({ width: 320, height: 640 });

			// Its How it’s worked out page, in both themes and at 320 px.
			await gotoHow(page);
			await auditBothThemes(page, `Progress ${name}, how it’s worked out`);
			await expectNoSideScroll(page);
			await page.setViewportSize({ width: 393, height: 659 });
			await expectNoSideScroll(page);

			// Its numbers page, its table twins open, the same.
			await gotoNumbers(page);
			for (const twin of await page.getByTestId('chart-table').all()) await open(twin);
			await auditBothThemes(page, `Progress ${name}, as numbers`);
			await expectNoSideScroll(page);
			await page.setViewportSize({ width: 320, height: 640 });
			await expectNoSideScroll(page);
		}
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('beside the list, each its own row the page: the rows stack, one under another, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			for (const [id, url, name] of VIEWS) {
				await gotoHydrated(page, url);
				await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-layout', 'split');
				await expectMainCentred(page, await tokenPx(page, '--content-profile'));
				const list = page.getByTestId('progress-list');
				const view = page.getByTestId('progress-view');
				await expect(list.getByTestId(`row-${id}`)).toHaveAttribute('aria-current', 'page');
				await expect(list.locator('[aria-current="page"]')).toHaveCount(1);
				const rows = page.getByTestId('progress-rows').locator('li');
				const [first, second] = [await boxOf(rows.nth(0)), await boxOf(rows.nth(1))];
				expect(second.y, `${name}: the second row is under the first`).toBeGreaterThanOrEqual(
					first.y + first.height - 1
				);
				for (const width of DESKTOP_WIDTHS) {
					await page.setViewportSize({ width, height: 900 });
					const [l, v] = [await boxOf(list), await boxOf(view)];
					expect(
						v.x,
						`${name} at ${width} px: the view sits right of the list`
					).toBeGreaterThanOrEqual(l.x + l.width);
					await expectNoSideScroll(page);
				}
				await page.setViewportSize(DESKTOP.viewport);
				await auditBothThemes(page, `Progress ${name}, desktop`);
				await captureScreen(page, testInfo, `progress-${id}-desktop`);
			}
		});
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('the server renders the figures and the table twins hold the oracle values', async ({
			page
		}) => {
			// The figures are in the markup, and How it’s worked out is a link to its page, where the
			// caveat is, and its "See the numbers" row another, where the twins are.
			await page.goto(CONSISTENCY);
			await expectAdherence(page, seeded, 12, false);
			await expect(page.getByTestId('progress-chart').getByTestId('chart-no-js')).toHaveText(
				'Chart needs JavaScript'
			);
			await gotoHow(page);
			await expectAdherenceHow(page, seeded, 12);
			await gotoNumbers(page);
			await expectAdherenceNumbers(page, seeded, 12);
			await expectSessions(page, seeded, 12);
			await page.goto(LOAD);
			await expectTime(page, seeded, 12, false);
			await gotoHow(page);
			await expect(page.getByTestId('acwr-caveat')).toBeVisible();
			await gotoNumbers(page);
			await expectTimeNumbers(page, seeded, 12);
			await expectLoad(page, seeded, 12);
			await page.goto(MUAY_THAI);
			await expectMuayThai(page, seeded, 12);
			await page.goto(RECOVERY);
			await expectRecovery(page, seeded, 12);
			// Its notes row is a link: followed without JavaScript, its page lists the written notes.
			await gotoCloser(page, 'notes');
			await expect(page.getByTestId('recovery-note').filter({ hasText: NOTE })).toHaveCount(1);

			await page.goto(CONSISTENCY);
			await tapPeriod(page, 'Last 4 weeks');
			await expect(page).toHaveURL(/\/progress\?view=consistency&period=4w$/);
			await expectAdherence(page, seeded, 4, false);
			// Its How page at 4 weeks has the adherence rate in the markup, and its numbers page each
			// week's rate; the period links on each keep its path.
			await gotoHow(page);
			await expect(page).toHaveURL(/\/progress\/consistency\/how\?period=4w$/);
			await expectAdherenceHow(page, seeded, 4);
			await tapPeriod(page, 'Last 12 weeks');
			await expect(page).toHaveURL(/\/progress\/consistency\/how\?period=12w$/);
			await expectAdherenceHow(page, seeded, 12);
			await gotoNumbers(page);
			await expect(page).toHaveURL(/\/progress\/consistency\/numbers$/);
			await expectAdherenceNumbers(page, seeded, 12);
			await tapPeriod(page, 'Last 4 weeks');
			await expect(page).toHaveURL(/\/progress\/consistency\/numbers\?period=4w$/);
			await expectAdherenceNumbers(page, seeded, 4);
		});
	});
});

test.describe('before any history', () => {
	test.afterAll(async () => {
		await resetAnalytics();
	});

	test('with no plan: what appears and when, and no chart', async ({ page, request }) => {
		await seedAnalytics(request, 'new-user');
		const nothing = {
			'muay-thai': ['No Muay Thai yet', 'Log a class and it shows here.'],
			load: ['Nothing logged yet', 'Finish a session and it shows here.'],
			consistency: ['Nothing logged yet', 'Finish a session and it shows here.'],
			recovery: ['No recovery notes yet', 'energy and stress show here by week.']
		} as const;
		for (const [id, url] of VIEWS) {
			await gotoHydrated(page, url);
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'new');
			const [statement, lead] = nothing[id];
			await expect(page.getByRole('heading', { name: statement })).toBeVisible();
			await expect(page.getByTestId(`${id}-intro`)).toContainText(lead);
			await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		}
		// Consistency says what its rate needs, on its How page.
		await gotoHydrated(page, CONSISTENCY);
		await auditBothThemes(page, 'Progress consistency, no plan');
		await gotoHow(page);
		await expect(page.getByTestId('general-no-plan')).toContainText('Adherence needs a plan');
		await auditBothThemes(page, 'Progress consistency, no plan, how it’s worked out');
	});

	test('in the first week: the week so far, and no chart', async ({ page, request }) => {
		// The fixture logs the week up to yesterday, and on a Monday today's first session too.
		const seeded = await seedAnalytics(request, 'first-week');
		for (const [id, url] of [
			['consistency', CONSISTENCY],
			['load', LOAD]
		] as const) {
			await gotoHydrated(page, url);
			await expect(page.getByTestId('chart-plot'), id).toHaveCount(0);
			await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-stage', 'first_week');
			await expect(
				page.getByRole('heading', { name: 'Your first week of training is under way' })
			).toBeVisible();
		}
		// Training load counts the week's sessions so far.
		expect(await valueOf(page.getByTestId('row-sessions-so-far'))).toBeGreaterThan(0);

		await gotoHydrated(page, CONSISTENCY);
		await expect(page.getByTestId('row-done-so-far')).toBeVisible();
		await auditBothThemes(page, 'Progress consistency, first week');
		await gotoHow(page);
		await expect(page.getByTestId('tile-sessions').getByTestId('so-far')).toContainText(
			'This week so far:'
		);
		await expect(page.getByTestId('adherence-so-far')).toContainText('done');
		await auditBothThemes(page, 'Progress consistency, first week, how it’s worked out');

		// Tuesday's class is logged from Wednesday; there are no recovery notes this week.
		await gotoHydrated(page, MUAY_THAI);
		if (seeded.today <= addDays(seeded.weekStart, 1)) {
			await expect(page.getByRole('heading', { name: 'No Muay Thai yet' })).toBeVisible();
		} else {
			await expect(
				page.getByRole('heading', { name: 'Your first week of Muay Thai is under way' })
			).toBeVisible();
			expect(await valueOf(page.getByTestId('row-classes-so-far'))).toBe(1);
		}
		await gotoHydrated(page, RECOVERY);
		await expect(page.getByRole('heading', { name: 'No recovery notes yet' })).toBeVisible();
	});
});
