/**
 * The next block from a block review (src/routes/(app)/progress/reviews/[[key]]: NextBlock and its
 * sheets, Parts' What changes page; once planned, the review says so as rows of its facts):
 * what changes and why on a page of its own, the picks that travel in the URL, and one Start that
 * plans it as a new program version.
 *
 * - block-end (the block ends this Sunday, so only 'Next Monday' is on offer): the review has one
 *   amber, Start, with Not now under it, and a row to What changes; that page says how long the block
 *   is and when it starts, each significant change with its why one tap away, the starting loads
 *   read as estimated and week 1; Start lands on the plan overview with the toast, the plan lists the
 *   new block's weeks as planned and Train opens on its week 1; the old version and its outline stay
 *   in History; a rotated exercise kept (a tap on its row of the Exercises page, in the URL) is
 *   planned; a second tap while the first is on its way posts nothing (one version); a profile
 *   changed since the preview refreshes it, and Try again starts the fresh one (on the phone, in a
 *   desktop window beside the reviews list, and after the review was loaded whole)
 * - block-end-late (ended weeks ago): two starts on offer, so Start opens a sheet; 'This week' says it
 *   starts today, the lived-through weeks read as an unplanned bridge and the next block's dates
 *   follow it; its row starts this week, which plans the bridge and the block from this Monday
 * - a block with an easier week (an advanced lifter, whose season deloads after three weeks, so the
 *   next four-week block ends on one on any day): the Easier week row opens its sheet, whose
 *   Skip it and Move it to week 1 are in the URL, said above Start, posted, and planned
 * - offline, Start is disabled and says why; without JavaScript Start posts the start the rules chose;
 *   with its posting code failing to load a row of the sheet still posts the start it names
 * - axe in both themes, and the screens at 393 × 659 and 1440 × 900
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type Page } from '@playwright/test';
import { addDays, daysBetween, mondayOf } from '../src/lib/domain/calendar';
import { longDate } from '../src/lib/ui/program/words';
import { boxOf, DESKTOP, expectNoSideScroll } from './desktop';
import { cycleReviews, programVersions } from './oracles/reviews';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	query,
	resetReviews,
	seedReview,
	type SeededReview
} from './review-support';
import { captureScreen, gotoHydrated, toastWith } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const LIST = '/progress/reviews';
const PLAN = '/train/plan';

/** The review's row to what changes, while the next block is to decide. */
const card = (page: Page) => page.getByTestId('next-cycle');
const start = (page: Page) => page.getByTestId('next-cycle-start-block');
/** The What changes page. */
const preview = (page: Page) => page.getByTestId('next-cycle-preview');
/**
 * A swap row names its replacement ('Swap for X') only when an `exercise_rotated` decision names
 * one. In this seed bench stalls and is rotated, but no `exercise_rotated` decision names its
 * replacement, so its row says 'Swap it' (spec v2/17 9.6's fallback). Either way the row is a swap,
 * which is what these tests read ('Swap for' is pinned by block-pages.test.ts).
 */
const SWAP = /Swap (for|it)/;
/** The Start form: the server's, until Start's code takes its place (`data-live`). */
const form = (page: Page) => page.getByTestId('next-cycle-form');
const isStart = (url: URL) => url.pathname.startsWith(LIST) && url.search === '?/startCycle';

/** The review's first row of the list, a block's: the list wrote it when it loaded. */
const blockRow = (page: Page) =>
	page.locator('[data-key^="c-"] [data-testid="review-row"]').first();

/**
 * Open the seeded block's review from the list, which wrote it when it loaded (the newest block's
 * first), and wait for Start's code: until it arrives the server's own form is there, which posts
 * as it is.
 */
async function createReview(page: Page) {
	await gotoHydrated(page, LIST);
	await blockRow(page).click();
	await expect(page.getByTestId('cycle-review')).toBeVisible();
	await expect(card(page)).toHaveAttribute('data-state', 'open');
	await expect(form(page)).toHaveAttribute('data-live', '');
}

const lineageOf = (seeded: SeededReview) =>
	seeded.review.kind === 'cycle' ? seeded.review.blockLineageId : '';

/** The seeded block's review, as the list wrote it. */
const reviewUrl = async (seeded: SeededReview) =>
	`${LIST}/c-${(await cycleReviews(lineageOf(seeded)))[0]!.id}`;

/** The current version's blocks, in order, read in SQL. */
async function blocksOf(programId: string, number: number) {
	return query<{ phase: string; name: string; startsOn: string; endsOn: string; outline: boolean }>(
		`select b.phase, b.name, to_char(b.starts_on, 'YYYY-MM-DD') as "startsOn",
			to_char(b.ends_on, 'YYYY-MM-DD') as "endsOn", b.outline
		from program_versions v
		join program_version_blocks vb on vb.version_id = v.id
		join program_blocks b on b.id = vb.block_id
		where v.program_id = $1::uuid and v.number = $2 order by b.position`,
		[programId, number]
	);
}

/**
 * The review open, the schedule changed under its preview, then Start: the preview is refreshed
 * and says so, nothing is applied, and Try again starts the fresh one (version 2). `refused`
 * checks the page while the refreshed notice shows, before Try again.
 */
async function startOnAChangedProfile(
	page: Page,
	seeded: SeededReview,
	refused: () => Promise<void> = async () => {}
) {
	const fingerprint = page.locator('input[name^="fingerprint:"]');
	const before = await fingerprint.inputValue();
	await query(
		`update schedules set days_per_week = 5, available_days = '{mon,tue,wed,thu,sat}',
			session_minutes = 75`
	);
	await start(page).click();
	await expect(page.getByTestId('next-cycle-failure')).toContainText('has been refreshed');
	await expect(fingerprint).not.toHaveValue(before);
	expect(await programVersions(seeded.programId!)).toHaveLength(1);
	await expect(start(page)).toHaveText('Try again');
	await refused();
	await start(page).click();
	await expect(page).toHaveURL(/\/train\/plan$/);
	expect(await programVersions(seeded.programId!)).toHaveLength(2);
}

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

test.describe('block-end', () => {
	let seeded: SeededReview;

	test.beforeEach(async ({ request }) => {
		seeded = await seedReview(request, 'block-end');
		// Bench at one load all block: stalled, so the rules rotate it.
		await query(`update set_records set weight = 80 where exercise_id = $1::uuid`, [
			seeded.exercises.bench_press
		]);
	});

	test('start: the plan overview lists the planned weeks, Train opens on week 1, History keeps the old version', async ({
		page
	}) => {
		await createReview(page);
		const end = seeded.review.kind === 'cycle' ? seeded.review.blockEndsOn : '';
		// The review has one amber, in the foot, and Not now under it; one start on offer, so no sheet.
		await expect(start(page)).toHaveText(/^\s*Start .+ on Monday\s*$/);
		await expect(page.getByTestId('next-cycle-not-now')).toHaveAttribute('href', LIST);
		await expect(page.getByTestId('next-cycle-start')).toHaveCount(0);
		await expect(page.getByTestId('start-sheet')).toHaveCount(0);

		// What changes is a page of its own, one row away, saying how long and when.
		await page.getByTestId('next-cycle-preview-row').click();
		await expect(page).toHaveURL(/\?part=next$/);
		await expect(preview(page)).toBeVisible();
		await expect(preview(page).locator('.subline')).toContainText(
			`starting ${longDate(addDays(end, 1))}`
		);
		// Loads from the block's e1RMs read as estimated, and every change explains itself.
		await expect(preview(page).getByTestId('next-cycle-loads')).toContainText('Estimated');
		const changes = preview(page).getByTestId('next-cycle-change');
		expect(await changes.count(), 'the rotated bench press is a change').toBeGreaterThan(0);
		const first = changes.first();
		await expect(first.locator('.why')).toBeHidden();
		await first.locator('summary').click();
		await expect(first.locator('.why')).toBeVisible();
		await expect(first.locator('.why')).not.toBeEmpty();
		// Week 1, as the week's lines, under its own disclosure.
		await preview(page).getByTestId('next-cycle-week').locator('summary').click();
		await expect(
			preview(page).getByTestId('next-cycle-week').getByTestId('session-card').first()
		).toBeVisible();
		// Whether this next block has an easier week depends on the day the test runs (the rules end a
		// block on one when it is seeded on a Sunday), so only the advanced lifter's describe reads it.
		await expectNoSideScroll(page);

		// Back to the review, and Start.
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/c-[0-9a-f-]{36}$`));
		await expect(form(page)).toHaveAttribute('data-live', '');
		await start(page).click();
		await expect(page).toHaveURL(new RegExp(`${PLAN}$`));
		await expect(toastWith(page, 'Next block planned · version 2')).toBeVisible();
		const versions = await programVersions(seeded.programId!);
		expect(versions.map((v) => [v.number, v.current, v.generator])).toEqual([
			[1, false, versions[0]!.generator],
			[2, true, 'next-block/3+perfo-programming/12']
		]);
		expect((await cycleReviews(lineageOf(seeded)))[0]!.nextVersionNumber).toBe(2);

		// The whole plan: the block lived through now, the new one ahead of it.
		const phases = page.getByTestId('plan-phases').getByRole('listitem');
		await expect(phases.nth(0)).toHaveAttribute('data-state', 'now');
		await expect(phases.nth(1)).toHaveAttribute('data-state', 'ahead');
		// Train on the new block's week 1 (the phases are not links), its days holding sessions.
		const begun = seeded.review.kind === 'cycle' ? seeded.review.blockStartsOn : '';
		await gotoHydrated(page, `/train?week=${daysBetween(begun, addDays(end, 1)) / 7 + 1}`);
		await expect(page.getByTestId('week-lines').getByTestId('session-card').first()).toBeVisible();

		// History: version 1 read-only, with its outline block; the review's row links to version 2.
		await gotoHydrated(page, '/train/history/1');
		await expect(page.getByTestId('older-version')).toBeVisible();
		const [, outline] = await blocksOf(seeded.programId!, 1);
		expect(outline).toMatchObject({ outline: true });
		await gotoHydrated(page, await reviewUrl(seeded));
		// Planned: the review's facts say so as rows, the link to the plan the last.
		await expect(card(page)).toHaveAttribute('data-state', 'applied');
		await expect(card(page)).toContainText('Planned, version 2');
		await expect(page.getByTestId('next-cycle-link')).toHaveText('See it in your plan');
		await expect(page.getByTestId('next-cycle-link')).toHaveAttribute('href', '/train/history/2');
		await expect(start(page)).toHaveCount(0);
		await expect(page.getByTestId('next-cycle-preview-row')).toHaveCount(0);
	});

	test('a rotated exercise kept is planned', async ({ page }) => {
		await createReview(page);
		// Exercises: the swap is a row that keeps it anyway, and the pick is in the URL.
		await page.getByTestId('review-detail-row').click();
		await page.locator('[data-testid="detail-line"][data-part="effectiveness"] a').click();
		await expect(page).toHaveURL(/\?part=effectiveness$/);
		const bench = page.getByTestId('next-cycle-keep').filter({ hasText: 'Bench press' });
		await expect(bench).toContainText(SWAP);
		await expect(page.getByTestId('section-words')).toContainText('Tap it to keep it anyway');
		await bench.getByRole('link').click();
		await expect(bench).toContainText('Stays, your pick');
		await expect(bench).toHaveAttribute('data-kept', '');
		await expect(page).toHaveURL(/\?part=effectiveness&keep=[0-9a-f-]{36}$/);
		// The tap stayed on the page: the row keeps the focus, the heading did not take it.
		await expect(bench.getByRole('link')).toBeFocused();
		// The pick goes with every link back, to the review's Start.
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(/\?part=detail&keep=[0-9a-f-]{36}$/);
		await page.getByTestId('part-back').click();
		await expect(page.getByTestId('cycle-review')).toBeVisible();
		await expect(page).toHaveURL(new RegExp(`${LIST}/c-[0-9a-f-]{36}\\?keep=[0-9a-f-]{36}$`));
		await expect(form(page)).toHaveAttribute('data-live', '');
		await expect(page.locator('input[name="keep"]')).toHaveCount(1);
		await start(page).click();
		await expect(page).toHaveURL(/\/train\/plan$/);
		const [row] = await query<{ dislikes: string[]; createdBy: string }>(
			`select input_snapshot->'dislikes' as dislikes, created_by as "createdBy"
			from program_versions where program_id = $1::uuid and number = 2`,
			[seeded.programId]
		);
		expect(row!.createdBy).toBe('owner');
		expect(row!.dislikes).not.toContain('bench_press');
	});

	test('a second tap on a kept exercise lets it rotate again', async ({ page }) => {
		await createReview(page);
		await page.getByTestId('review-detail-row').click();
		await page.locator('[data-testid="detail-line"][data-part="effectiveness"] a').click();
		const bench = page.getByTestId('next-cycle-keep').filter({ hasText: 'Bench press' });
		await bench.getByRole('link').click();
		await expect(bench).toContainText('Stays, your pick');
		await bench.getByRole('link').click();
		await expect(bench).toContainText(SWAP);
		await expect(bench).not.toHaveAttribute('data-kept', '');
		await expect(page).toHaveURL(/\?part=effectiveness$/);
	});

	test('a profile changed since the preview refreshes it, and Try again starts the fresh one', async ({
		page
	}) => {
		await createReview(page);
		await startOnAChangedProfile(page, seeded);
	});

	test('a start refused after the review was loaded whole says so, and Try again starts the fresh one', async ({
		page
	}) => {
		// A document opened on the review, not a client navigation to it: Start's code is fetched by
		// the view after hydration, and the refusal reloads the data where that code already stands.
		await gotoHydrated(page, LIST);
		await gotoHydrated(page, await reviewUrl(seeded));
		await expect(page.getByTestId('cycle-review')).toBeVisible();
		await expect(form(page)).toHaveAttribute('data-live', '');
		await startOnAChangedProfile(page, seeded);
	});

	test('offline: Start is disabled and says why, and is the same Start once back online', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		await createReview(page);
		await expect(page.getByTestId('next-cycle-offline')).toHaveCount(0);
		await context.setOffline(true);
		await expect(start(page)).toBeDisabled();
		await expect(page.getByTestId('next-cycle-offline')).toHaveText(
			'You’re offline. Start it once you’re back online.'
		);
		await context.setOffline(false);
		await expect(start(page)).toBeEnabled();
		await expect(page.getByTestId('next-cycle-offline')).toHaveCount(0);
		expect(await programVersions(seeded.programId!)).toHaveLength(1);
	});

	test.describe('without JavaScript', () => {
		test.use({ javaScriptEnabled: false });

		test('Start posts the start the rules chose, from the server’s own form', async ({ page }) => {
			await page.goto(LIST);
			await blockRow(page).click();
			await expect(page).toHaveURL(new RegExp(`${LIST}/c-[0-9a-f-]{36}$`));
			// The server's form: the same amber, and Not now under it.
			await expect(start(page)).toHaveText(/^\s*Start .+ on Monday\s*$/);
			await expect(page.getByTestId('next-cycle-not-now')).toBeVisible();
			await expect(form(page)).not.toHaveAttribute('data-live', '');
			// What changes is a link, and so is each pick.
			await page.getByTestId('next-cycle-preview-row').click();
			await expect(preview(page)).toBeVisible();
			await page.getByTestId('part-back').click();
			await start(page).click();
			await expect(page).toHaveURL(new RegExp(`${PLAN}$`));
			expect(await programVersions(seeded.programId!)).toHaveLength(2);
		});
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('pending: aria-busy, and a second tap posts nothing (one version)', async ({ page }) => {
			await createReview(page);
			let posts = 0;
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(isStart, async (route) => {
				posts += 1;
				await held;
				await route.continue();
			});
			await start(page).click();
			await expect(start(page)).toHaveAttribute('aria-busy', 'true');
			// Busy, not disabled: the button keeps the focus.
			await expect(start(page)).toBeEnabled();
			await expect(page.locator('form#next-cycle-form[aria-busy="true"]')).toHaveCount(1);
			await start(page).dispatchEvent('click');
			await form(page).evaluate((el: HTMLFormElement) => el.requestSubmit());
			release();
			await expect(page).toHaveURL(/\/train\/plan$/);
			expect(posts).toBe(1);
			expect(await programVersions(seeded.programId!)).toHaveLength(2);
		});
	});

	test('on a phone: axe is clean on the review and on the page of what changes, and the screens are captured', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await createReview(page);
		await expectNoSideScroll(page);
		await start(page).scrollIntoViewIfNeeded();
		await auditBothThemes(page, 'Block review, Start');
		await captureScreen(page, testInfo, 'next-cycle-phone');
		await page.getByTestId('next-cycle-preview-row').click();
		await expect(preview(page)).toBeVisible();
		await preview(page).getByTestId('next-cycle-change').first().locator('summary').click();
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'What changes next block');
		await captureScreen(page, testInfo, 'next-cycle-what-changes-phone');
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('the foot in the review column, nothing scrolls sideways', async ({ page }, testInfo) => {
			await createReview(page);
			await expect(start(page)).toBeVisible();
			await expectNoSideScroll(page);
			// Paper 13: Start is 260 wide, 40 under the last row, Not now centred under it.
			const [button, review, facts, notNow] = [
				await boxOf(start(page)),
				await boxOf(page.getByTestId('cycle-review')),
				await boxOf(page.getByTestId('review-facts')),
				await boxOf(page.getByTestId('next-cycle-not-now'))
			];
			expect(button.width).toBeCloseTo(260, 0);
			expect(button.x).toBeGreaterThanOrEqual(review.x - 1);
			expect(Math.abs(button.y - (facts.y + facts.height) - 40)).toBeLessThan(5);
			expect(Math.abs(notNow.x + notNow.width / 2 - (button.x + button.width / 2))).toBeLessThan(2);
			await start(page).hover();
			await auditBothThemes(page, 'Block review, Start, desktop');
			await captureScreen(page, testInfo, 'next-cycle-desktop');
		});

		test('a profile changed since the preview, beside the reviews list: the refreshed notice sits in the review’s column, and Try again starts the fresh one', async ({
			page
		}, testInfo) => {
			await createReview(page);
			await startOnAChangedProfile(page, seeded, async () => {
				// From 1024 px the list stays beside the review, this one current, and the notice
				// that says the preview was refreshed sits in the review's column, by its Try again
				// (docs/design-system.md, Screens → Reviews).
				const list = await boxOf(page.getByRole('region', { name: 'Reviews' }));
				const review = await boxOf(page.getByTestId('cycle-review'));
				const notice = await boxOf(page.getByTestId('next-cycle-failure'));
				expect(Math.abs(list.y - review.y), 'one row').toBeLessThan(2);
				expect(review.x, 'the review beside the list').toBeGreaterThan(list.x + list.width);
				expect(notice.x).toBeGreaterThanOrEqual(review.x - 1);
				expect(notice.x + notice.width).toBeLessThanOrEqual(review.x + review.width + 1);
				const current = page.locator('[data-testid="review-row"][aria-current="page"]');
				await expect(current).toHaveCount(1);
				await expect(current).toHaveAttribute('href', new URL(page.url()).pathname);
				await expectNoSideScroll(page);
				await captureScreen(page, testInfo, 'next-cycle-refreshed-desktop');
			});
		});
	});
});

/**
 * A block whose next block plans an easier week, on any day. The rules plan it from the season's
 * cadence (rules/deload.ts CADENCE: an advanced lifter deloads after three loading weeks), not from
 * a regressed lift: a block-end lift is prescribed as a working set, never a main lift's top set,
 * so no squat regression could plan one. The owner's strength, running and Muay Thai experience is
 * set to advanced before the review is first written, as tests/integration/reviews/next-cycle.test.ts
 * does, and the four-week next block is three loading weeks and a deload, whatever the date (the
 * fixture has no event, so no taper holds the deload back). Without it the next block has one only
 * when the test runs on a Sunday, which is why no other test here asserts for or against one.
 */
test.describe('block-end, an advanced lifter', () => {
	let seeded: SeededReview;

	test.beforeEach(async ({ request }) => {
		seeded = await seedReview(request, 'block-end');
		await query(
			`insert into discipline_experience (owner_id, discipline, level)
			select o.id, d, 'advanced' from owners o, unnest(array['strength', 'running', 'muay_thai']) d
			on conflict (owner_id, discipline, custom_label) do update set level = 'advanced'`
		);
	});

	/** The next block's week kinds, in order, from the version Start planned. */
	async function plannedKinds() {
		const end = seeded.review.kind === 'cycle' ? seeded.review.blockEndsOn : '';
		const rows = await query<{ kind: string }>(
			`select w.kind from program_versions v
			join program_version_weeks vw on vw.version_id = v.id
			join program_weeks w on w.id = vw.week_id
			where v.program_id = $1::uuid and v.number = 2
				and w.starts_on > $2::date and w.starts_on <= $2::date + 28
			order by w.starts_on`,
			[seeded.programId, end]
		);
		return rows.map((r) => r.kind);
	}

	/** To the What changes page and its Easier week row, whose sheet is open. */
	async function openSheet(page: Page) {
		await createReview(page);
		await page.getByTestId('next-cycle-preview-row').click();
		await expect(preview(page)).toBeVisible();
		const row = preview(page).getByTestId('next-cycle-deload');
		// Four weeks, the easier one the last.
		await expect(row).toHaveText(/Easier week\s*Week 4/);
		await row.click();
		const sheet = page.getByTestId('easier-sheet');
		await expect(sheet).toBeVisible();
		await expect(sheet.getByRole('heading', { level: 2 })).toHaveText('When is the easier week?');
		const places = sheet.getByTestId('next-cycle-deload-place');
		await expect(places).toHaveCount(3);
		// As planned is the one chosen.
		await expect(places.first()).toHaveAttribute('data-value', 'planned');
		await expect(places.first()).toContainText(', chosen');
		return { row, sheet, places };
	}

	test('skipped: the sheet’s Skip it is in the URL, says Skipped, and the block is planned without it', async ({
		page
	}, testInfo) => {
		const { row, sheet, places } = await openSheet(page);
		await auditBothThemes(page, 'What changes, the easier week’s sheet');
		await captureScreen(page, testInfo, 'next-cycle-easier-week-phone');
		await places.nth(2).getByRole('link').click();
		await expect(page).toHaveURL(/\?part=next&deload=none$/);
		await expect(sheet).toBeHidden();
		await expect(row).toHaveText(/Easier week\s*Skipped/);
		// Back to the review: Start says what it will post, and posts it.
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/c-[0-9a-f-]{36}\\?deload=none$`));
		await expect(form(page)).toHaveAttribute('data-live', '');
		await expect(page.getByTestId('next-cycle-picks')).toHaveText('Easier week: Skipped');
		await expect(page.locator('input[name="deload"]')).toHaveValue('none');
		await start(page).click();
		await expect(page).toHaveURL(/\/train\/plan$/);
		const kinds = await plannedKinds();
		expect(kinds.length, 'the next block is planned').toBeGreaterThan(0);
		expect(kinds, 'no easier week planned').not.toContain('deload');
	});

	test('moved: Move it to week 1 is planned as the block’s first week', async ({ page }) => {
		const { row, places } = await openSheet(page);
		await expect(places.nth(1)).toContainText('Move it to week 1');
		await places.nth(1).getByRole('link').click();
		await expect(page).toHaveURL(/\?part=next&deload=first$/);
		await expect(row).toHaveText(/Easier week\s*Week 1/);
		await page.getByTestId('part-back').click();
		await expect(form(page)).toHaveAttribute('data-live', '');
		await expect(page.getByTestId('next-cycle-picks')).toHaveText('Easier week: Week 1');
		await start(page).click();
		await expect(page).toHaveURL(/\/train\/plan$/);
		const kinds = await plannedKinds();
		expect(kinds[0], 'the easier week opens the block').toBe('deload');
		expect(kinds.slice(1)).not.toContain('deload');
	});
});

test.describe('block-end-late', () => {
	test('this week: starts today after an unplanned bridge, and a row of the sheet starts it, creating both', async ({
		page,
		request
	}, testInfo) => {
		const seeded = await seedReview(request, 'block-end-late');
		if (seeded.review.kind !== 'cycle') throw new Error('a cycle review');
		const { blockStartsOn, blockEndsOn } = seeded.review;
		const thisMonday = mondayOf(seeded.today);
		const next = addDays(blockEndsOn, 1);
		const k = daysBetween(next, thisMonday) / 7;
		const from = daysBetween(blockStartsOn, next) / 7 + 1;
		const bridge = (weeks: number) =>
			weeks === 1
				? `Week ${from} stays unplanned`
				: `Weeks ${from}–${from + weeks - 1} stay unplanned`;

		await createReview(page);
		// Two starts on offer: the amber says the rules' own, today, and opens the sheet.
		await expect(start(page)).toHaveText(/^\s*Start .+ today\s*$/);
		await expect(page.getByTestId('start-sheet')).toHaveCount(0);
		// The page of what changes is the default start's: this week, with its bridge.
		await page.getByTestId('next-cycle-preview-row').click();
		await expect(preview(page).locator('.subline')).toContainText('starting today');
		await expect(preview(page).getByTestId('next-cycle-bridge')).toHaveText(bridge(k));
		await page.getByTestId('part-back').click();
		await expect(form(page)).toHaveAttribute('data-live', '');

		await start(page).click();
		const sheet = page.getByTestId('start-sheet');
		await expect(sheet).toBeVisible();
		await expect(sheet.getByRole('heading', { level: 2 })).toHaveText(
			/^\s*When should .+ start\?\s*$/
		);
		const rows = sheet.getByTestId('next-cycle-start');
		await expect(rows).toHaveCount(2);
		const thisWeek = sheet.locator('[data-testid="next-cycle-start"][data-start="this_week"]');
		const nextMonday = sheet.locator('[data-testid="next-cycle-start"][data-start="next_monday"]');
		// The rules' own first, saying today; what a late start costs under each row.
		await expect(rows.first()).toHaveAttribute('data-start', 'this_week');
		await expect(thisWeek).toContainText('Today, ');
		await expect(thisWeek).toContainText(bridge(k));
		// Next Monday's: one more unplanned week, and the block a week later.
		await expect(nextMonday).toContainText('Next Monday, ');
		await expect(nextMonday).toContainText(bridge(k + 1));
		await expect(sheet.getByTestId('start-note')).toHaveText(
			'Your plan gets a new version. Earlier versions stay in History.'
		);
		await auditBothThemes(page, 'Next block, the start sheet');
		await captureScreen(page, testInfo, 'next-cycle-late');

		// Escape closes it and plans nothing; the focus is back on Start.
		await page.keyboard.press('Escape');
		await expect(sheet).toBeHidden();
		await expect(start(page)).toBeFocused();
		expect(await programVersions(seeded.programId!)).toHaveLength(1);

		// A row starts that block, from this Monday.
		await start(page).click();
		await expect(sheet).toBeVisible();
		await thisWeek.click();
		await expect(page).toHaveURL(/\/train\/plan$/);
		const blocks = await blocksOf(seeded.programId!, 2);
		expect(blocks.slice(1, 3)).toMatchObject([
			{ phase: 'transition', startsOn: next, endsOn: addDays(thisMonday, -1) },
			{ outline: false, startsOn: thisMonday }
		]);
	});

	test.describe('with the posting code failing to load', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('a row of the sheet still starts the block it names, posted as the form is', async ({
			page,
			request
		}) => {
			const seeded = await seedReview(request, 'block-end-late');
			if (seeded.review.kind !== 'cycle') throw new Error('a cycle review');
			const thisMonday = mondayOf(seeded.today);
			const next = addDays(seeded.review.blockEndsOn, 1);
			await createReview(page);
			// The module that posts in place (next-week-actions.svelte.ts) is the one that does not load.
			let aborted = 0;
			await page.route('**/_app/immutable/**/*.js', async (route) => {
				const response = await route.fetch();
				const body = await response.text();
				if (/keepTitle/.test(body)) {
					aborted += 1;
					return route.abort();
				}
				await route.fulfill({ response, body });
			});
			await start(page).click();
			// The form's own start is this week's; the row says next Monday, and that is the one posted
			// (the sheet's rows are controls named start as well, so the form's `start` is not one element).
			await page.locator('[data-testid="next-cycle-start"][data-start="next_monday"]').click();
			await expect(page).toHaveURL(/\/train\/plan$/);
			// The post did not go in place: the module was refused, so the form posted as it was.
			expect(aborted, 'the posting code was refused').toBeGreaterThan(0);
			const blocks = await blocksOf(seeded.programId!, 2);
			expect(blocks.slice(1, 3)).toMatchObject([
				{ phase: 'transition', startsOn: next, endsOn: addDays(thisMonday, 6) },
				{ outline: false, startsOn: addDays(thisMonday, 7) }
			]);
		});
	});

	test('next Monday: its row starts the block a week later, with one more unplanned week', async ({
		page,
		request
	}) => {
		const seeded = await seedReview(request, 'block-end-late');
		if (seeded.review.kind !== 'cycle') throw new Error('a cycle review');
		const thisMonday = mondayOf(seeded.today);
		const next = addDays(seeded.review.blockEndsOn, 1);
		await createReview(page);
		await start(page).click();
		await page.locator('[data-testid="next-cycle-start"][data-start="next_monday"]').click();
		await expect(page).toHaveURL(/\/train\/plan$/);
		const blocks = await blocksOf(seeded.programId!, 2);
		expect(blocks.slice(1, 3)).toMatchObject([
			{ phase: 'transition', startsOn: next, endsOn: addDays(thisMonday, 6) },
			{ outline: false, startsOn: addDays(thisMonday, 7) }
		]);
	});
});
