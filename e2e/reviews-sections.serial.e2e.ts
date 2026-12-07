/**
 * The weekly review's sections, each a page of its own (src/routes/(app)/progress/reviews/[[key]]/
 * Parts.svelte, opened by `?part=`) on week-complete, the hard week: tonnage, hard sets per group,
 * mileage against the week before, average RPE, RPE against target per lift, and Muay Thai sessions,
 * minutes and rounds equal the SQL oracles; each conflict of the hard sparring's week, judged by M7's
 * evaluator, shows its why. An edit to a logged set makes the review out of date, and Refresh (busy
 * while it posts) writes its next revision, both rows kept.
 * On a phone the week in detail is a line for each section and a tap opens its page, whose numbers
 * are under 'See the numbers'; moving between a review and its parts sends no request for the server
 * load; in a desktop window the page stands in the pane beside the list. A part whose code fails to
 * load says so, with the way back (focused) and Try again. Axe in both themes, no side scroll at
 * 320 px on any page, and the screens at 393 × 659 and 1440 × 900.
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import { INTERFERENCE_RULES } from '../src/lib/domain/programming/interference';
import { CONCURRENT_RULES } from '../src/lib/domain/programming/rules/concurrent';
import { MUSCLE_GROUP_LABEL, type MuscleGroup } from '../src/lib/domain/training/vocabulary';
import { boxOf, DESKTOP, expectNoSideScroll } from './desktop';
import { muayThaiWeeks } from './oracles/general';
import { liftRpe } from './oracles/review-rpe';
import { proposalChain, weeklyReviews } from './oracles/reviews';
import { weeklyRunning } from './oracles/running';
import { hardSetsByGroup, rpeSummary, weeklyTonnage } from './oracles/strength';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	query,
	resetReviews,
	seedReview,
	weeksWrittenAfter,
	type SeededReview
} from './review-support';
import { captureScreen, gotoHydrated } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const LIST = '/progress/reviews';

let seeded: SeededReview;
const weekOf = () => (seeded.review.kind === 'weekly' ? seeded.review.weekStartsOn : '');
const reviewUrl = () => `${LIST}/w-${weekOf()}`;

const section = (page: Page, id: string) =>
	page.locator(`[data-testid="review-section"][data-section="${id}"]`);
/** A part of the review by its id in the URL (`?part=`; 'muay-thai' is the section 'muay_thai'). */
const partUrl = (part: string) => `${reviewUrl()}?part=${part}`;
const openPart = (page: Page, part: string) => gotoHydrated(page, partUrl(part));
const item = (page: Page, id: string) =>
	page.locator(`[data-testid="review-item"][data-id="${id}"]`);
/** A figure's canonical value (data-value). */
async function figure(scope: Locator, label: string): Promise<number> {
	const value = await scope.locator(`[data-label="${label}"]`).getAttribute('data-value');
	expect(value, label).not.toBeNull();
	return Number(value);
}
/** A chart's table-twin row by its label (server-rendered with its frame): its cells, as text. */
async function tableRow(scope: Locator, label: string): Promise<string[]> {
	const row = scope.getByTestId('chart-table').locator('tr', {
		has: scope.page().locator(`th[scope="row"]`, {
			hasText: new RegExp(`^${label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
		})
	});
	await expect(row, label).toHaveCount(1);
	return (await row.locator('td').allTextContents()).map((t) => t.trim());
}

/**
 * Open the week's review from the list, whose first load after the seed (this is it) wrote it. On a
 * Sunday that load wrote this week's review and the block's instead (every session of this week is
 * logged) and only the next load writes last week's, so it is a 'Not reviewed' row that writes when
 * tapped, and opens it.
 */
async function createReview(page: Page) {
	await gotoHydrated(page, LIST);
	const row = page.locator(`[data-key="w-${weekOf()}"]`);
	if (!weeksWrittenAfter(seeded, 1).includes(weekOf())) {
		await expect(
			page.locator(`[data-key="w-${seeded.weekStart}"] [data-testid="review-row"]`)
		).toHaveCount(1);
		await row.getByTestId('review-create').getByRole('button').click();
	} else {
		await row.getByTestId('review-row').click();
	}
	await expect(page).toHaveURL(new RegExp(`${reviewUrl()}$`));
}

test.beforeAll(async ({ request }) => {
	seeded = await seedReview(request, 'week-complete');
});

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

test('the sections’ figures equal the oracles', async ({ page }) => {
	await createReview(page);
	const week = weekOf();
	const sunday = addDays(week, 6);
	const before = addDays(week, -7);

	// Volume: tonnage this week and the week before, and hard sets per group.
	const tonnage = await weeklyTonnage(seeded.today);
	const kgOf = (start: string) => tonnage.find((w) => w.weekStart === start)?.tonnageKg ?? 0;
	await openPart(page, 'volume');
	const volume = item(page, 'volume:tonnage');
	expect(await figure(volume, 'This week')).toBeCloseTo(kgOf(week), 1);
	expect(await figure(volume, 'The week before')).toBeCloseTo(kgOf(before), 1);
	const groups = (await hardSetsByGroup(seeded.today)).filter((g) => g.weekStart === week);
	expect(groups.length, 'the week has hard sets').toBeGreaterThan(0);
	for (const { group, hardSets } of groups) {
		const line = item(page, `volume:sets:${group}`);
		const done = (await line.count())
			? await figure(line, 'Done')
			: Number(
					(await tableRow(section(page, 'volume'), MUSCLE_GROUP_LABEL[group as MuscleGroup]))[0]
				);
		expect(done, group).toBeCloseTo(hardSets, 1);
	}

	// Running: distance this week and the week before.
	await openPart(page, 'running');
	const running = await weeklyRunning(seeded.today);
	const metresOf = (start: string) => running.find((w) => w.weekStart === start)?.metres ?? 0;
	const mileage = item(page, 'running:mileage');
	expect(await figure(mileage, 'Done')).toBeCloseTo(metresOf(week), 0);
	expect(await figure(mileage, 'The week before')).toBeCloseTo(metresOf(before), 0);

	// RPE: the week's average, and each lift's actual, target and difference.
	await openPart(page, 'rpe');
	const rpe = await rpeSummary(week, sunday);
	expect(await figure(item(page, 'rpe:average'), 'Mean')).toBeCloseTo(rpe.meanRpe!, 1);
	const lifts = await liftRpe(week, sunday);
	expect(
		lifts.some((l) => l.deviation < 0),
		'bench under target'
	).toBe(true);
	for (const lift of lifts) {
		const [actual, target, difference, status] = await tableRow(section(page, 'rpe'), lift.name);
		expect(Number(actual), `${lift.key} actual`).toBeCloseTo(lift.actual, 1);
		expect(Number(target), `${lift.key} target`).toBeCloseTo(lift.target, 1);
		expect(Number(difference!.replace('−', '-')), `${lift.key} difference`).toBeCloseTo(
			lift.deviation,
			1
		);
		expect(status).toBe(
			lift.deviation < -0.5 ? 'Easier' : lift.deviation > 0.5 ? 'Harder' : 'On target'
		);
	}

	// Muay Thai: sessions, minutes and rounds.
	await openPart(page, 'muay-thai');
	const thai = (await muayThaiWeeks(seeded.today)).find((w) => w.weekStart === week)!;
	const load = item(page, 'muay_thai:load');
	expect(await figure(load, 'Sessions')).toBe(thai.sessions);
	expect((await figure(load, 'Time')) / 60).toBeCloseTo(thai.minutes, 1);
	expect(await figure(load, 'Rounds')).toBe(thai.rounds + thai.sparringRounds);
});

test('the hard sparring’s conflict shows its why', async ({ page }) => {
	await openPart(page, 'conflicts');
	const conflicts = section(page, 'conflicts');
	// The week as performed, judged by M7's evaluator on the load logged: heavy squats on Monday
	// before Tuesday's hard class and Thursday's heavy deadlifts before Friday's hard sparring (M3's
	// rules, as M6 listed them), each also a residual-fatigue conflict, then the hard-day cap, the
	// legs still tired for Saturday's long run, and three hard days in a row.
	await expect(conflicts.getByTestId('review-item')).toHaveCount(7);
	const rows = [
		[
			'conflicts:1:heavy_lower_before_hard',
			'Strength A on Monday, then Muay Thai class on Tuesday'
		],
		['conflicts:4:heavy_lower_before_hard', 'Strength B on Thursday, then Sparring on Friday']
	] as const;
	for (const [id, where] of rows) {
		const rule = id.split(':')[2] as keyof typeof INTERFERENCE_RULES;
		await expect(item(page, id).getByTestId('item-words'), id).toHaveText(
			`${where}. ${INTERFERENCE_RULES[rule].why}`
		);
	}
	const m7 = [
		'conflicts:2:concurrent.residual_fatigue_before_hard',
		'conflicts:3:concurrent.hard_days_cap',
		'conflicts:5:concurrent.residual_fatigue_before_hard',
		'conflicts:6:concurrent.residual_fatigue_before_hard',
		'conflicts:7:concurrent.three_hard_days'
	] as const;
	for (const id of m7) {
		const rule = id.split('.')[1] as keyof typeof CONCURRENT_RULES;
		await expect(item(page, id).getByTestId('item-words'), id).toHaveText(
			new RegExp(`\\. ${CONCURRENT_RULES[rule].why.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`)
		);
	}
	// The page says how many, and what the first is.
	await expect(conflicts.getByTestId('section-verdict')).toHaveText('7 clashes');
	await expect(conflicts.getByTestId('section-words')).toHaveText(/ and 6 more\s*$/);
});

test('on a phone each section is a line of the week in detail, and a tap opens its page', async ({
	page
}, testInfo) => {
	await page.setViewportSize({ width: 393, height: 659 });
	await gotoHydrated(page, reviewUrl());
	// The review holds no section: a row leads to the week in detail.
	await expect(page.getByTestId('review-section')).toHaveCount(0);
	const requests: string[] = [];
	page.on('request', (request) => requests.push(request.url()));
	await page.getByTestId('review-detail-row').click();
	await expect(page).toHaveURL(new RegExp(`${reviewUrl()}\\?part=detail$`));
	await expect(page).toHaveTitle(
		/^The week in detail · Week of \d+ \w+( \d{4})? · Performance Coach$/
	);
	const week = page.getByRole('heading', { level: 2, name: 'The week' });
	await expect(week).toBeFocused();
	// A line for each section the week has, in order, each a link to its own page.
	const lines = page.getByTestId('detail-line');
	await expect(lines.first()).toBeVisible();
	const parts = await lines.evaluateAll((all) => all.map((li) => li.getAttribute('data-part')));
	expect(parts).toEqual(
		expect.arrayContaining(['sessions', 'trends', 'rpe', 'volume', 'running', 'muay-thai'])
	);
	expect(parts.at(-2)).toBe('conflicts');
	expect(parts.at(-1)).toBe('prs');
	await expect(page.getByTestId('part-back')).toHaveText('Review');
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'review-parts-phone');

	await lines.filter({ hasText: 'Running' }).getByRole('link').click();
	await expect(page).toHaveURL(new RegExp(`${reviewUrl()}\\?part=running$`));
	await expect(page).toHaveTitle(/^Running · Week of /);
	await expect(page.getByTestId('section-verdict')).toBeFocused();
	await expect(item(page, 'running:mileage')).toBeVisible();
	await expect(page.getByTestId('part-back')).toHaveText('The week');
	await expectNoSideScroll(page);

	// A chart's numbers are one tap away, in a table, and no chart is drawn.
	await page.getByTestId('part-back').click();
	await page.getByTestId('detail-line').filter({ hasText: 'Hard sets' }).getByRole('link').click();
	await expect(page).toHaveURL(new RegExp(`${reviewUrl()}\\?part=volume$`));
	const numbers = section(page, 'volume').getByTestId('chart-table');
	await expect(numbers.getByText('See the numbers')).toBeVisible();
	await expect(numbers.getByRole('table')).toBeHidden();
	await numbers.getByText('See the numbers').click();
	await expect(numbers.getByRole('table')).toBeVisible();
	await expect(page.getByTestId('chart-plot')).toHaveCount(0);
	await auditBothThemes(page, 'Weekly review part');

	// Back through the week to the review, on the same document: no request for the server load.
	await page.getByTestId('part-back').click();
	await expect(page).toHaveURL(new RegExp(`${reviewUrl()}\\?part=detail$`));
	await page.getByTestId('part-back').click();
	await expect(page).toHaveURL(new RegExp(`${reviewUrl()}$`));
	await expect(page.getByRole('heading', { level: 2, name: /^Week of / })).toBeFocused();
	expect(
		requests.filter((url) => url.includes('__data.json')),
		'moving between a review and its parts reads nothing on the server'
	).toEqual([]);
});

/** Open every disclosure of the page (a chart's numbers, how a trend is worked out). */
async function openDisclosures(page: Page) {
	for (const summary of await page.locator('main summary').all()) await summary.click();
}

test('every page of the review scrolls nowhere sideways at 320 px', async ({ page }) => {
	await page.setViewportSize({ width: 320, height: 640 });
	await openPart(page, 'detail');
	const parts = await page
		.getByTestId('detail-line')
		.evaluateAll((all) => all.map((li) => li.getAttribute('data-part')!));
	expect(parts.length, 'the week has lines').toBeGreaterThan(3);
	await expectNoSideScroll(page);
	for (const part of parts) {
		await openPart(page, part);
		await openDisclosures(page);
		await expectNoSideScroll(page);
	}
});

test('axe is clean in both themes on the week in detail, Sessions, and Trends with its method open', async ({
	page
}) => {
	await page.setViewportSize({ width: 393, height: 659 });
	await openPart(page, 'detail');
	await auditBothThemes(page, 'Weekly review, the week in detail');
	await openPart(page, 'sessions');
	await expect(page.getByTestId('review-adherence-words')).toBeVisible();
	await auditBothThemes(page, 'Weekly review, Sessions');
	await openPart(page, 'trends');
	await openDisclosures(page);
	await auditBothThemes(page, 'Weekly review, Trends');
});

test('an unknown part, a part the review has not and a part on the list are the 404 page', async ({
	page
}) => {
	for (const url of [partUrl('nope'), partUrl('goals'), `${LIST}?part=detail`]) {
		const response = await page.goto(url);
		expect(response?.status(), url).toBe(404);
		await expect(page.getByTestId('error-view')).toHaveAttribute('data-kind', 'not-found');
	}
});

test.describe('in a desktop window', () => {
	test.use({ ...DESKTOP });

	test('a part stands in the pane beside the list, nothing scrolls sideways', async ({
		page
	}, testInfo) => {
		await openPart(page, 'detail');
		const detail = page.getByTestId('review-part');
		await expect(detail).toBeVisible();
		await expect(page.getByTestId('reviews-list')).toBeVisible();
		// The list keeps the week's row open beside its page.
		await expect(
			page.locator(`[data-key="w-${weekOf()}"] [data-testid="review-row"]`)
		).toHaveAttribute('aria-current', 'page');
		const [list, pane, lines] = await Promise.all([
			boxOf(page.getByTestId('reviews-list')),
			boxOf(detail),
			boxOf(page.getByTestId('detail-lines'))
		]);
		expect(pane.x, 'the page is beside the list').toBeGreaterThan(list.x + list.width);
		// Its first line is the pane's top, 48 from the column's, and its lines are the column's width.
		const main = await boxOf(page.locator('main#main'));
		const back = await boxOf(page.getByTestId('part-back'));
		expect(
			Math.abs(back.y + back.height / 2 - (main.y + 48 + 11)),
			'the back link'
		).toBeLessThanOrEqual(2);
		expect(lines.y, 'the lines are below the title').toBeGreaterThan(back.y + back.height);
		await expectNoSideScroll(page);

		// A section's page beside the list too, its items in full.
		await openPart(page, 'running');
		await expect(section(page, 'running')).toBeVisible();
		await expect(item(page, 'running:mileage')).toBeVisible();
		await expect(page.getByTestId('reviews-list')).toBeVisible();
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Weekly review part, desktop');
		await captureScreen(page, testInfo, 'review-parts-desktop');
	});
});

test.describe('a part whose code fails to load', () => {
	// page.route sees requests from a page the service worker controls only when it is blocked.
	test.use({ ...DESKTOP, serviceWorkers: 'block' });

	test('says so with the way back and Try again, and Try again opens it', async ({ page }) => {
		let failing = true;
		await page.route('**/_app/immutable/**/*.js', async (route) => {
			const response = await route.fetch().catch(() => null);
			if (!response) return route.abort('internetdisconnected');
			const body = await response.text();
			// The parts' chunk: only a part loads the words of its numbers' disclosure.
			if (failing && body.includes('See the numbers')) return route.abort('internetdisconnected');
			return route.fulfill({ response, body });
		});
		await gotoHydrated(page, reviewUrl());
		await page.getByTestId('review-detail-row').click();
		const failed = page.getByTestId('review-part-error');
		await expect(failed).toBeVisible();
		await expect(failed.getByRole('alert')).toContainText(
			'Couldn’t open this. Check your connection, then try again.'
		);
		await expect(failed.getByTestId('part-back')).toHaveText('Review');
		await expect(page.getByTestId('review-part')).toHaveCount(0);
		// The page has no heading to take the focus, so its way back does: never the document.
		await expect(failed.getByTestId('part-back')).toBeFocused();
		// At the pane's top, 48 from the column's, as a part's own back link is.
		const [main, back] = await Promise.all([
			boxOf(page.locator('main#main')),
			boxOf(failed.getByTestId('part-back'))
		]);
		expect(
			Math.abs(back.y + back.height / 2 - (main.y + 48 + 11)),
			'the back link'
		).toBeLessThanOrEqual(2);
		await auditBothThemes(page, 'Weekly review, a part that did not load');

		failing = false;
		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(page.getByTestId('review-part')).toBeVisible({ timeout: 15_000 });
		await expect(page.getByTestId('review-part-error')).toHaveCount(0);
	});
});

test.describe('out of date', () => {
	// page.route sees requests from a page the service worker controls only when it is blocked.
	test.use({ serviceWorkers: 'block' });

	test('an edit to a logged set makes it stale; Refresh writes the next revision and keeps both', async ({
		page
	}) => {
		const week = weekOf();
		const [first] = await weeklyReviews(week);
		expect(first, 'created above').toBeDefined();
		// Edit one of the week's logged sets, as editing its RPE in History does.
		await query(
			`update set_records set rpe = 9, updated_at = now() where id = (
				select s.id from set_records s
				join workouts w on w.id = s.workout_id
				join athlete_profiles p on p.owner_id = s.owner_id
				where w.status = 'completed' and w.deleted_at is null and s.deleted_at is null
					and not s.is_warmup and not s.is_skipped
					and (s.performed_at at time zone p.time_zone)::date between $1::date and $2::date
				order by s.performed_at, s.id limit 1)`,
			[week, addDays(week, 6)]
		);

		await gotoHydrated(page, reviewUrl());
		const stale = page.getByTestId('review-stale');
		await expect(stale).toContainText('You’ve logged 1 change since this was written.');
		// Refresh is the review's foot, or 'Refresh it' inside this line while a decision is open: one
		// control either way, so it is found on the whole page.
		const refresh = page.getByTestId('review-refresh');

		let posts = 0;
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(
			(url) => url.pathname === reviewUrl() && url.search === '?/refresh',
			async (route) => {
				posts += 1;
				await held;
				await route.continue();
			}
		);
		await refresh.click();
		await expect(refresh).toHaveAttribute('aria-busy', 'true');
		await refresh.dispatchEvent('click');
		release();
		await expect(stale).toHaveCount(0);
		expect(posts).toBe(1);

		const rows = await weeklyReviews(week);
		expect(rows.map((r) => [r.revision, r.live])).toEqual([
			[1, false],
			[2, true]
		]);
		expect(rows[0]!.supersededBy).toBe(rows[1]!.id);
		if (rows[0]!.proposalId) {
			const { chain } = await proposalChain(rows[0]!.proposalId);
			expect(chain[0]).toMatchObject({
				status: 'superseded',
				supersededReason: 'review_refreshed'
			});
		}
		await expect(page.getByTestId('review-summary')).toHaveText(rows[1]!.summary);
	});
});
