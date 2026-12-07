/**
 * The block review (src/routes/(app)/progress/reviews/[[key]]/CycleReview.svelte), on block-end:
 * - the running block is not reviewable yet (week-almost-complete): the list's note says when its
 *   review comes; the finished block's review is written when the list loads, and when that write
 *   fails (`pc-test-fail=reviews-write`) its row writes it when tapped: busy while it posts, a
 *   second tap posts nothing, and it opens /progress/reviews/c-<id>
 * - the review is a statement, the coach's words and facts as rows (Sessions, the lift with the
 *   most sessions), with a row to the block in detail, whose lines each open a page (`?part=`); each
 *   lift's estimated 1RM change over the block equals the strength oracle over the block's dates;
 *   planned against achieved hard sets per group equal the hard-set oracle and the stored snapshot;
 *   the block's planned, completed, skipped and missed sessions (`?part=sessions`) equal the
 *   adherence oracle
 * - the effectiveness page says each exercise's stored words in its table, leading to Keep or Rotate
 * - an earlier cycle's row on the list opens that review, read-only
 * - without JavaScript, every page of /progress/reviews/c-<id> renders on the server: goal
 *   progress, the figures and each chart's table twin with the oracle values
 * - Start loads after hydration (CycleReview): until its code arrives the server's own form is
 *   the foot, and nothing above it or in it moves, nor the focus it had, as the live one takes its
 *   place
 * - axe in both themes, and the screens at 393 × 659 and 1440 × 900
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import { METRICS } from '../src/lib/domain/analytics/metrics';
import { addDays } from '../src/lib/domain/calendar';
import { boxOf, DESKTOP, expectNoSideScroll } from './desktop';
import { adherence } from './oracles/general';
import { cycleReviews } from './oracles/reviews';
import { e1rmChange, hardSetsByGroup } from './oracles/strength';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	query,
	resetReviews,
	seedReview,
	type SeededReview
} from './review-support';
import { captureScreen, gotoHydrated, holdChunks, ORIGIN } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const LIST = '/progress/reviews';
const cycleCreate = (page: Page) =>
	page.locator('[data-testid="review-create"]:has(input[name="blockLineage"])');
const isCreateCycle = (url: URL) => url.pathname === LIST && url.search === '?/createCycle';
const section = (page: Page, id: string) =>
	page.locator(`[data-testid="review-section"][data-section="${id}"]`);
const item = (page: Page, id: string) =>
	page.locator(`[data-testid="review-item"][data-id="${id}"]`);
/** Start, loaded by the review after hydration: its failure line is in this chunk and no other. */
const START_CHUNK = /next-cycle-failure/;

/** A figure's canonical value (data-value), read whether or not its section is open. */
async function figure(scope: Locator, label: string): Promise<number> {
	const value = await scope.locator(`[data-label="${label}"]`).getAttribute('data-value');
	expect(value, label).not.toBeNull();
	return Number(value);
}

interface StoredCycle {
	id: string;
	snapshot: {
		block: { from: string; to: string };
		volume: { group: string; planned: number | null; achieved: number }[];
		brief: { findings: { id: string; label: string; verdict: { words: string } }[] };
	};
}

/** The live review of the seeded block, read in SQL. */
async function stored(seeded: SeededReview): Promise<StoredCycle> {
	const lineage = seeded.review.kind === 'cycle' ? seeded.review.blockLineageId : '';
	const [row] = await query<StoredCycle>(
		`select id::text, snapshot from cycle_reviews
		where block_lineage_id = $1::uuid and superseded_at is null`,
		[lineage]
	);
	return row!;
}

let seeded: SeededReview;
const reviewUrl = async () => `${LIST}/c-${(await stored(seeded)).id}`;
/** A page of the review, opened (`?part=`). */
const partUrl = async (part: string) => `${await reviewUrl()}?part=${part}`;
/** How a test opens a part: hydrated, or, with no JavaScript, as the server sent it. */
type Open = (url: string) => Promise<unknown>;

/** The figures on the pages equal the oracles: lifts, hard sets and the block's sessions. */
async function expectFigures(page: Page, open: Open) {
	const review = await stored(seeded);
	const { from, to } = review.snapshot.block;

	// Each lift's estimated 1RM over the block, its first and last session and the change.
	await open(await partUrl('strength'));
	const lifts = Object.entries(seeded.exercises);
	expect(lifts.length, 'the block lifts').toBeGreaterThan(0);
	for (const [key, id] of lifts) {
		const oracle = await e1rmChange(key, from, to);
		const line = item(page, `progression:${id}`);
		if (!oracle) {
			await expect(line, key).toHaveCount(0);
			continue;
		}
		expect(await figure(line, 'First session'), key).toBeCloseTo(oracle.first, 1);
		expect(await figure(line, 'Last session'), key).toBeCloseTo(oracle.last, 1);
		expect(await figure(line, 'Change'), key).toBeCloseTo(oracle.change, 1);
	}

	// Hard sets per group: achieved over the block equals the oracle, planned the snapshot's.
	await open(await partUrl('volume'));
	const weeks = (await hardSetsByGroup(to)).filter((w) => w.weekStart >= from && w.weekStart <= to);
	const groups = [...new Set(review.snapshot.volume.map((r) => r.group))];
	expect(groups.length, 'the block has hard sets').toBeGreaterThan(0);
	for (const group of groups) {
		const line = item(page, `volume:sets:${group}`);
		const achieved = weeks.filter((w) => w.group === group).reduce((n, w) => n + w.hardSets, 0);
		expect(await figure(line, 'Achieved'), group).toBeCloseTo(achieved, 1);
		const rows = review.snapshot.volume.filter((r) => r.group === group);
		if (rows.some((r) => r.planned !== null))
			expect(await figure(line, 'Planned'), group).toBeCloseTo(
				rows.reduce((n, r) => n + (r.planned ?? 0), 0),
				1
			);
	}

	// The block's sessions: planned, completed, skipped and missed.
	await open(await partUrl('sessions'));
	const oracle = await adherence(from, to, seeded.today);
	for (const label of ['planned', 'completed', 'skipped', 'missed'] as const) {
		const total = oracle.reduce((n, w) => n + w[label], 0);
		await expect(page.getByTestId(`review-count-${label}`), label).toHaveAttribute(
			'data-value',
			String(total)
		);
	}
}

/** The effectiveness page: each exercise's stored words in its table, then Keep or Rotate. */
async function expectEffectiveness(page: Page, open: Open) {
	await open(await partUrl('effectiveness'));
	const findings = (await stored(seeded)).snapshot.brief.findings.filter((f) =>
		f.id.startsWith('effectiveness:')
	);
	expect(findings.length, 'the block judged its exercises').toBeGreaterThan(0);
	const table = section(page, 'effectiveness').getByTestId('chart-table');
	for (const f of findings) {
		const row = table.locator('tr', { has: page.locator('th[scope="row"]', { hasText: f.label }) });
		const cells = (await row.locator('td').allTextContents()).map((t) => t.trim());
		expect(cells[0], f.label).toBe(f.verdict.words);
		expect(cells[1], f.label).toMatch(/^(Keep|Rotate)\b/);
	}
	// Each exercise is a row of the page itself, the ones to swap first: it says what happens next.
	await expect(
		page.locator('[data-exercise]'),
		'a row for each exercise the block judged'
	).toHaveCount(findings.length);
}

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

test('a running block: Create says when it is ready, and why', async ({ page, request }) => {
	const running = await seedReview(request, 'week-almost-complete');
	await gotoHydrated(page, LIST);
	// No Create: the block still running is not a row, and the note says when its review comes.
	await expect(cycleCreate(page)).toHaveCount(0);
	const ends = new Date(`${addDays(running.weekStart, 6)}T00:00:00Z`).toLocaleDateString('en-GB', {
		day: 'numeric',
		month: 'long',
		timeZone: 'UTC'
	});
	await expect(page.getByTestId('reviews-note')).toContainText(
		`Base’s review comes when the block ends, on Sunday ${ends}`
	);
	expect(await query(`select id from cycle_reviews`)).toHaveLength(0);
});

test.describe('block-end', () => {
	test.beforeAll(async ({ request }) => {
		seeded = await seedReview(request, 'block-end');
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('Create is busy while it posts, a second tap posts nothing, and it opens the review', async ({
			page,
			context
		}) => {
			// The block is due and its write fails on this load: the row writes it when tapped.
			await context.addCookies([{ name: 'pc-test-fail', value: 'reviews-write', url: ORIGIN }]);
			await gotoHydrated(page, LIST);
			await context.clearCookies({ name: 'pc-test-fail' });
			let posts = 0;
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(isCreateCycle, async (route) => {
				posts += 1;
				await held;
				await route.continue();
			});
			const form = cycleCreate(page);
			await expect(form).toHaveAttribute('data-state', 'due');
			const button = form.getByRole('button');
			await button.click();
			await expect(button).toHaveAttribute('aria-busy', 'true');
			await expect(button).toContainText('Writing…');
			await button.dispatchEvent('click');
			release();

			await expect(page.getByTestId('cycle-review')).toBeVisible();
			expect(posts).toBe(1);
			const lineage = seeded.review.kind === 'cycle' ? seeded.review.blockLineageId : '';
			const rows = await cycleReviews(lineage);
			expect(rows).toHaveLength(1);
			await expect(page).toHaveURL(new RegExp(`${LIST}/c-${rows[0]!.id}$`));
			await expect(page.getByTestId('review-summary')).toHaveText(rows[0]!.summary);
		});
	});

	test('its figures equal the oracles, and the effectiveness table leads to Keep or Rotate', async ({
		page
	}) => {
		await gotoHydrated(page, await reviewUrl());
		// The review itself: what the block came to, the coach's words and the facts as rows.
		await expect(page.getByTestId('review-statement')).toContainText('Base is done');
		await expect(page.getByTestId('review-write-up')).toBeAttached();
		const review = await stored(seeded);
		const oracle = await adherence(
			review.snapshot.block.from,
			review.snapshot.block.to,
			seeded.today
		);
		const [done, planned] = ['completed', 'planned'].map((k) =>
			oracle.reduce((n, w) => n + w[k as 'completed' | 'planned'], 0)
		);
		await expect(page.getByTestId('review-adherence')).toContainText(`${done} of ${planned}`);
		await expect(page.getByTestId('review-lead-lift')).toBeAttached();
		await expect(section(page, 'goals')).toHaveCount(0);
		const open: Open = (url) => gotoHydrated(page, url);
		await expectFigures(page, open);
		await expectEffectiveness(page, open);
		await open(await partUrl('goals'));
		await expect(section(page, 'goals').getByTestId('section-verdict')).not.toBeEmpty();
	});

	test('an earlier cycle’s link opens that review, read-only', async ({ page }) => {
		const current = await stored(seeded);
		const { from, to } = current.snapshot.block;
		// An earlier block's review, written before M6: it reads as its summary alone.
		const [older] = await query<{ id: string }>(
			`insert into cycle_reviews (owner_id, program_id, block_lineage_id, snapshot, summary,
				block_starts_on, block_ends_on)
			select owner_id, program_id, gen_random_uuid(), '{}'::jsonb, 'An earlier block.',
				$2::date, $3::date
			from cycle_reviews where id = $1::uuid returning id::text`,
			[current.id, addDays(from, -28), addDays(to, -28)]
		);
		// An earlier block is a row of the list, which stays beside the review at a desk.
		await gotoHydrated(page, LIST);
		const link = page.locator(`[data-key="c-${older!.id}"] [data-testid="review-row"]`);
		await expect(link).toHaveCount(1);
		await link.click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/c-${older!.id}$`));
		const review = page.getByTestId('cycle-review');
		await expect(review.getByTestId('review-statement')).toHaveText('An earlier block.');
		await expect(review.locator('form, button')).toHaveCount(0);
		await expect(review.getByTestId('review-detail-row')).toHaveCount(0);
	});

	test.describe('without JavaScript', () => {
		test.use({ ...DESKTOP, javaScriptEnabled: false });

		test('the server renders goal progress, the figures and each chart’s table twin', async ({
			page
		}) => {
			const open: Open = (url) => page.goto(url);
			await open(await partUrl('goals'));
			await expect(section(page, 'goals').getByTestId('section-verdict')).not.toBeEmpty();
			await expectFigures(page, open);
			await expectEffectiveness(page, open);
			// Each lift's chart: its table twin, the first and last session in the profile's kg.
			const { from, to } = (await stored(seeded)).snapshot.block;
			await open(await partUrl('strength'));
			const strength = section(page, 'strength');
			for (const key of Object.keys(seeded.exercises)) {
				const oracle = await e1rmChange(key, from, to);
				if (!oracle) continue;
				const twin = strength.getByTestId('chart-table').filter({ hasText: 'estimated 1RM' });
				await expect(twin.first()).toBeAttached();
				const cells = await strength.getByTestId('chart-table').locator('td').allTextContents();
				expect(cells.map((c) => parseFloat(c))).toEqual(
					expect.arrayContaining([
						Math.round(oracle.first * 10) / 10,
						Math.round(oracle.last * 10) / 10
					])
				);
			}
			await open(await partUrl('volume'));
			const volume = section(page, 'volume').getByTestId('chart-table');
			await expect(volume).toContainText('Hard sets a week by muscle group');
			// The block in detail is a link for each section, as the review's row to it is.
			await open(await reviewUrl());
			await page.getByTestId('review-detail-row').click();
			await expect(page.getByTestId('detail-line')).not.toHaveCount(0);
		});
	});

	test.describe('while the next block’s code loads', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('the server’s Start stands until its code arrives, and the live one takes its place where nothing moves', async ({
			page
		}) => {
			await page.setViewportSize({ width: 393, height: 659 });
			const { start: held } = await holdChunks(page, { start: START_CHUNK });
			// Not gotoHydrated: the held chunk keeps the network busy.
			await page.goto(await reviewUrl(), { waitUntil: 'commit' });
			await expect.poll(held.seen, 'the page asks for Start').toBe(true);
			// Until its code arrives: the server's own form, Start and Not now, posting as it is.
			const form = page.getByTestId('next-cycle-form');
			const amber = page.getByTestId('next-cycle-start-block');
			await expect(form).toBeVisible();
			await expect(form).not.toHaveAttribute('data-live', '');
			await expect(amber).toBeEnabled();
			await expect(page.getByTestId('next-cycle-not-now')).toBeVisible();
			const words = (await amber.textContent())!.trim();
			expect(words, 'Start says when').toMatch(/^Start .+ (on \w+|today)$/);
			// The reading is written, so its height is final, and the fonts are in.
			await expect(page.getByTestId('review-write-up')).toHaveAttribute('data-state', 'written', {
				timeout: 30_000
			});
			await page.waitForFunction(() => document.fonts.status === 'loaded');
			// A keyboard user has already reached it: the focus must survive the swap.
			await amber.focus();
			const [statement, sessions, start, notNow] = [
				await boxOf(page.getByTestId('review-statement')),
				await boxOf(page.getByTestId('review-adherence')),
				await boxOf(amber),
				await boxOf(page.getByTestId('next-cycle-not-now'))
			];
			held.release();

			// The live form takes its place: the same words, and the focus where it was.
			await expect(form).toHaveAttribute('data-live', '');
			await expect(amber).toHaveText(words);
			await expect(amber).toBeEnabled();
			await expect(amber).toBeFocused();
			// Nothing above Start, nor Start and Not now themselves, moved as it replaced the server's.
			const settled = [
				['the statement', statement, await boxOf(page.getByTestId('review-statement'))],
				['the Sessions row', sessions, await boxOf(page.getByTestId('review-adherence'))],
				['Start', start, await boxOf(amber)],
				['Not now', notNow, await boxOf(page.getByTestId('next-cycle-not-now'))]
			] as const;
			for (const [name, before, after] of settled)
				expect(after.y, `${name} moved`).toBeCloseTo(before.y, 0);
		});
	});

	test('on a phone: the review reads top to bottom, a row opens the block in detail and each line its page; axe is clean and the screens captured', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		const review = await reviewUrl();
		await gotoHydrated(page, review);
		await expect(page.getByTestId('cycle-review')).toBeVisible();
		await expect(page.getByTestId('reviews-list')).toBeHidden();
		const title = page.getByRole('heading', { level: 2, name: 'Base block' });
		const [top, statement, reading, facts] = [
			title,
			page.getByTestId('review-statement'),
			page.getByTestId('review-write-up'),
			page.getByTestId('review-facts')
		];
		for (const part of [top, statement, reading, facts]) await expect(part).toBeVisible();
		const boxes = await Promise.all([top, statement, reading, facts].map((part) => boxOf(part)));
		for (const [above, below] of [
			[0, 1],
			[1, 2],
			[2, 3]
		] as const)
			expect(boxes[below]!.y, `part ${below} below part ${above}`).toBeGreaterThanOrEqual(
				boxes[above]!.y + boxes[above]!.height - 1
			);
		// The review holds no section and no chart: a row leads to the block in detail.
		await expect(page.getByTestId('review-section')).toHaveCount(0);
		await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		// A hairline under every row of the facts but its last.
		const lines = await facts
			.locator(':scope > li > *')
			.evaluateAll((rows) => rows.map((row) => getComputedStyle(row).borderBottomColor));
		expect(lines.length).toBeGreaterThanOrEqual(2);
		for (const [at, colour] of lines.entries())
			expect(colour === 'rgba(0, 0, 0, 0)', `row ${at} of ${lines.length}`).toBe(
				at === lines.length - 1
			);
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Block review');
		await captureScreen(page, testInfo, 'cycle-review-phone');

		// The block in detail: a line for each section, each a link to its page.
		const requests: string[] = [];
		page.on('request', (request) => requests.push(request.url()));
		await page.getByTestId('review-detail-row').click();
		await expect(page).toHaveURL(new RegExp(`${review}\\?part=detail$`));
		await expect(page).toHaveTitle('The block in detail · Base block · Performance Coach');
		await expect(page.getByRole('heading', { level: 2, name: 'Base', exact: true })).toBeFocused();
		const lines2 = page.getByTestId('detail-line');
		const parts = await lines2.evaluateAll((all) => all.map((li) => li.getAttribute('data-part')));
		expect(parts).toEqual([
			'sessions',
			'goals',
			'strength',
			'endurance',
			'fatigue',
			'volume',
			'effectiveness',
			'adherence'
		]);
		await expect(page.getByTestId('part-back')).toHaveText('Review');
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Block in detail');
		await captureScreen(page, testInfo, 'cycle-review-detail-phone');

		await lines2.filter({ hasText: 'Goals' }).getByRole('link').click();
		await expect(page).toHaveURL(new RegExp(`${review}\\?part=goals$`));
		await expect(page).toHaveTitle('Goals · Base block · Performance Coach');
		await expect(page.getByTestId('section-verdict')).toBeFocused();
		await expect(page.getByTestId('part-back')).toHaveText('Base');
		await auditBothThemes(page, 'Block goals');

		await page.getByTestId('part-back').click();
		await lines2.filter({ hasText: 'Exercises' }).getByRole('link').click();
		await expect(page).toHaveURL(new RegExp(`${review}\\?part=effectiveness$`));
		await expect(page).toHaveTitle('Exercises · Base block · Performance Coach');
		await expect(page.locator('[data-exercise]').first()).toBeVisible();
		// The effectiveness table is one tap away, and no chart is drawn.
		const numbers = section(page, 'effectiveness').getByTestId('chart-table');
		await numbers.getByText('See the numbers').click();
		await expect(numbers.getByRole('table')).toBeVisible();
		await expect(page.getByTestId('chart-plot')).toHaveCount(0);
		await auditBothThemes(page, 'Block exercises');
		await captureScreen(page, testInfo, 'cycle-review-exercises-phone');

		// Back through the block to the review, on the same document: no request for the server load.
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(new RegExp(`${review}\\?part=detail$`));
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(new RegExp(`${review}$`));
		await expect(page.getByRole('heading', { level: 2, name: 'Base block' })).toBeFocused();
		expect(
			requests.filter((url) => url.includes('__data.json')),
			'moving between a review and its parts reads nothing on the server'
		).toEqual([]);
	});

	test('on a phone 320 wide nothing scrolls sideways on the review or any of its pages', async ({
		page
	}) => {
		await page.setViewportSize({ width: 320, height: 640 });
		for (const url of [
			await reviewUrl(),
			...['detail', 'sessions', 'goals', 'strength', 'endurance', 'fatigue', 'volume'].map(partUrl),
			await partUrl('effectiveness'),
			await partUrl('adherence')
		]) {
			await gotoHydrated(page, await url);
			await expectNoSideScroll(page);
		}
	});

	test('an unknown part is the 404 page, and the next block’s page is a page of the review while it is to decide', async ({
		page
	}) => {
		for (const part of ['trends', 'unknown']) {
			const response = await page.goto(await partUrl(part));
			expect(response?.status(), part).toBe(404);
		}
		// While the next block is still to decide, What changes is a page of the review.
		const open = await page.goto(await partUrl('next'));
		expect(open?.status(), 'next, while it is to decide').toBe(200);
		await expect(page.getByTestId('next-cycle-preview')).toBeVisible();
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('the list beside the review, every section in full, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, await reviewUrl());
			const list = await boxOf(page.getByRole('region', { name: 'Reviews' }));
			const review = await boxOf(page.getByTestId('cycle-review'));
			expect(Math.abs(list.y - review.y), 'one row').toBeLessThan(2);
			expect(review.x, 'the review beside the list').toBeGreaterThan(list.x + list.width);
			const current = page.locator('[data-testid="review-row"][aria-current="page"]');
			await expect(current).toHaveCount(1);
			await expect(current).toHaveAttribute('href', new URL(page.url()).pathname);
			await expectNoSideScroll(page);
			await auditBothThemes(page, 'Block review, desktop');
			await captureScreen(page, testInfo, 'cycle-review-desktop');

			// "Every section in full" is a line for each section of the block in detail, beside the
			// list, and its page in the same pane.
			await page.getByTestId('review-detail-row').click();
			await expect(page.getByTestId('detail-line')).toHaveCount(8);
			await expect(page.getByTestId('reviews-list')).toBeVisible();
			await expect(current).toHaveCount(1);
			await expectNoSideScroll(page);
			await captureScreen(page, testInfo, 'cycle-review-detail-desktop');
			for (const id of ['goals', 'strength', 'endurance', 'fatigue', 'volume', 'effectiveness']) {
				await page
					.locator(`[data-testid="detail-line"][data-part="${id}"]`)
					.getByRole('link')
					.click();
				await expect(section(page, id), id).toBeVisible();
				// The ACWR, when the block had enough history for one, carries its caveat in view.
				if (id === 'fatigue' && (await item(page, 'fatigue:acwr').count()))
					await expect(item(page, 'fatigue:acwr')).toContainText(METRICS.acwr.caveat!);
				await page.getByTestId('part-back').click();
			}
		});

		// Spec v2/17 12.3, the pane's half: x and y at 1440 × 900, ±2 px, relative to the column's top
		// and left. The title is the pane's first line, at 48; the statement's text 40 below it, the
		// reading 24 under the statement, the first fact 32 under the reading.
		test('the review’s pane: the title, the statement, the reading and the first fact at Paper’s positions', async ({
			page
		}) => {
			await gotoHydrated(page, await reviewUrl());
			// Written, so the reading's height is final.
			await expect(page.getByTestId('review-write-up')).toHaveAttribute('data-state', 'written', {
				timeout: 30_000
			});
			const main = await boxOf(page.locator('main#main'));
			const [pane, label, statement, reading, fact] = await Promise.all([
				boxOf(page.locator('.pane')),
				boxOf(page.getByRole('heading', { level: 2, name: 'Base block' })),
				boxOf(page.getByTestId('review-statement')),
				boxOf(page.getByTestId('review-write-up')),
				boxOf(page.getByTestId('review-adherence'))
			]);
			const near = (actual: number, expected: number, what: string) =>
				expect(
					Math.abs(actual - expected),
					`${what}: ${actual} against ${expected}`
				).toBeLessThanOrEqual(2);
			near(label.y - main.y, 48, 'the title');
			near(statement.y - main.y + 40, 110, 'the statement’s text');
			near(reading.y - (statement.y + statement.height), 0, 'the reading under the statement');
			near(fact.y - (reading.y + reading.height), 32, 'the first fact under the reading');
			for (const box of [label, statement, reading, fact])
				near(box.x - pane.x, 57, 'the left edge');
			near(fact.width, 520, 'the rows');
			expect(statement.width, 'the statement’s measure').toBeLessThanOrEqual(481);
			expect(reading.width, 'the reading’s measure').toBeLessThanOrEqual(481);
			await expect(page.getByTestId('back-to-reviews')).toBeHidden();
			await expectNoSideScroll(page);
		});
	});
});

/**
 * Its own review, last in the file: Start decides the review, which the desktop tests above read
 * open (the foot with its amber, Not now under it).
 */
test.describe('block-end, once started', () => {
	test.beforeAll(async ({ request }) => {
		seeded = await seedReview(request, 'block-end');
	});

	test('the next block’s page is the 404 page once the block has started', async ({ page }) => {
		// The list writes the finished block's review when it loads, so visit it before reading the id.
		await gotoHydrated(page, LIST);
		await gotoHydrated(page, await reviewUrl());
		await expect(page.getByTestId('next-cycle-form')).toHaveAttribute('data-live', '');
		await page.getByTestId('next-cycle-start-block').click();
		await expect(page).toHaveURL(/\/train\/plan$/);
		// Nothing is left to change: the page is gone.
		const gone = await page.goto(await partUrl('next'));
		expect(gone?.status(), 'next, once it has started').toBe(404);
	});
});
