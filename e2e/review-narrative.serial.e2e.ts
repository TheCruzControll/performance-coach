/**
 * The coach's words on a review (src/routes/(app)/progress/reviews/[[key]]/Reading.svelte,
 * POST and GET /api/reviews/narrate), with the MockProvider:
 * - a weekly and a cycle review are written up once, on opening; the write-up's numbers equal the
 *   SQL oracle; the box it arrives in never moves, and is no shorter once the words are there
 * - 'review-ungrounded': the policy's replacement shows, never the fact as the model stated it,
 *   on the phone and in a desktop window beside the reviews list
 * - the 'slow' fault: closing the page mid-run and reopening the review shows the stored
 *   write-up, with one run in the database; a second tab during the run shows the writing state,
 *   then the write-up, without a second run
 * - switched off, not launched or over budget: the designed notice, the review intact, no run; a
 *   failure: Retry, which writes it up
 * - refreshed out of date: the same page key, the live revision written up in its place
 * - Discuss opens a new conversation whose entry is weekly_review with the review's ref (SQL),
 *   listed in History
 * - axe in both themes, and the screens at 393 × 659 and 1440 × 900
 *
 * Serial: the history and the coach rows are the one owner's, which every browser shares.
 */
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { addDays, mondayOf } from '../src/lib/domain/calendar';
import { setCoachFault } from './coach-support';
import { DESKTOP, boxOf, expectNoSideScroll } from './desktop';
import { adherence } from './oracles/general';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	query,
	resetReviews,
	seedReview,
	type SeededReview
} from './review-support';
import { captureScreen, gotoHydrated, SAME_ORIGIN } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const LIST = '/progress/reviews';
/** The fact 'review-ungrounded' states (agent/provider/mock-scripts/reviews.ts UNGROUNDED_FACT). */
const UNGROUNDED_FACT = 'You squatted 312 kg for 9 reps on Tuesday.';
const UNCHECKED = 'Not checked against your data.';

const writeUp = (page: Page) => page.getByTestId('review-write-up');
/** The being-written sentence for 'week-complete' (all six sessions done; review-words.ts writingWords). */
const WRITING = 'I’m going through all six sessions. It takes about a minute, and you can leave.';
const written = (page: Page) =>
	expect(writeUp(page)).toHaveAttribute('data-state', 'written', { timeout: 30_000 });

/** Create a review through the list's form action, as a no-JS post does: its page key. */
async function create(request: APIRequestContext, seeded: SeededReview): Promise<string> {
	const form: { action: string; data: Record<string, string> } =
		seeded.review.kind === 'weekly'
			? { action: 'create', data: { weekStartsOn: seeded.review.weekStartsOn } }
			: {
					action: 'createCycle',
					data: { programId: seeded.programId!, blockLineage: seeded.review.blockLineageId }
				};
	const response = await request.post(`${LIST}?/${form.action}`, {
		// A browser's no-JS post asks for HTML; Playwright's default */* gets the action's JSON.
		headers: { ...SAME_ORIGIN, accept: 'text/html' },
		form: form.data,
		maxRedirects: 0
	});
	expect(response.status(), `creating the ${seeded.review.kind} review`).toBe(303);
	return new URL(response.headers().location!, 'https://coach.test').pathname;
}

/** Every run, with its thread's entry: one write-up is one run in its own thread. */
const runs = () =>
	query<{ status: string; from: string }>(
		`select r.status, t.entry->>'from' as from from agent_runs r
		join coach_threads t on t.id = r.thread_id order by r.started_at`
	);

/** The live weekly or cycle review's stored write-up, read in SQL. */
async function narrative(kind: 'weekly' | 'cycle'): Promise<string | null> {
	const [row] = await query<{ narrative: string | null }>(
		`select narrative from ${kind}_reviews where superseded_at is null`
	);
	return row?.narrative ?? null;
}

/** 'Completed that week: 5 sessions of 6 sessions planned.' as [completed, planned]. */
async function completedOfPlanned(page: Page, period: string): Promise<[number, number]> {
	const text = (await writeUp(page).textContent()) ?? '';
	const match = new RegExp(`Completed ${period}: (\\d+)\\D+(\\d+)`).exec(text);
	expect(match, `the write-up says what was completed ${period}`).not.toBeNull();
	return [Number(match![1]), Number(match![2])];
}

/**
 * The review opened with the 'review-ungrounded' script: the write-up shows the policy's
 * replacement, no fact block, never the fact as the model stated it, on screen or stored.
 */
async function ungroundedWriteUp(page: Page, request: APIRequestContext, url: string) {
	await setCoachFault(request, 'none', { script: 'review-ungrounded' });
	await gotoHydrated(page, url);
	await written(page);
	const blocks = writeUp(page).getByTestId('answer-block');
	await expect(blocks.filter({ hasText: UNCHECKED })).toHaveCount(1);
	await expect(writeUp(page).locator('[data-kind="fact"]')).toHaveCount(0);
	// The replacement's words are a note's: no kind word in front of the model's fact (v2/19b).
	await expect(page.locator('main')).not.toContainText(`Fact ${UNGROUNDED_FACT}`);
	expect(await narrative('weekly')).not.toContain(`Fact: ${UNGROUNDED_FACT}`);
}

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

test.describe('a weekly review', () => {
	let seeded: SeededReview;
	let url: string;

	test.beforeEach(async ({ request }) => {
		seeded = await seedReview(request, 'week-complete');
		url = await create(request, seeded);
	});

	test('is written up once on opening, its numbers the review’s, in a box that never moves', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, url);
		const before = await boxOf(writeUp(page));
		await written(page);
		await expect(writeUp(page).getByTestId('answer-block').first()).toBeVisible();
		const after = await boxOf(writeUp(page));
		// The reading holds six lines of room from the first paint: it never moves, and, once the
		// words are there, it is no shorter (it grows only when they are longer than the room).
		expect(after.y, 'the reading moved').toBeCloseTo(before.y, 0);
		expect(after.height, 'the reading shrank').toBeGreaterThanOrEqual(before.height - 1);

		const week = seeded.review.kind === 'weekly' ? seeded.review.weekStartsOn : '';
		const [oracle] = await adherence(week, addDays(week, 6), seeded.today);
		expect(await completedOfPlanned(page, 'that week')).toEqual([
			oracle!.completed,
			oracle!.planned
		]);
		// To the week in detail and back, on the same document: the words are still there, and the
		// reading asks for nothing again (it starts from the view it had).
		const narrates: string[] = [];
		page.on('request', (request) => {
			if (request.url().includes('/api/reviews/narrate')) narrates.push(request.method());
		});
		await page.getByTestId('review-detail-row').click();
		await expect(page).toHaveURL(/\?part=detail$/);
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(new RegExp(`${url}$`));
		await written(page);
		expect(narrates, 'back from a part, the write-up is not asked for again').toEqual([]);

		// The counts are the Sessions page's (spec v2/17 9.3); opening it asks the coach for nothing.
		await gotoHydrated(page, `${url}?part=sessions`);
		await expect(page.getByTestId('review-count-completed')).toHaveAttribute(
			'data-value',
			String(oracle!.completed)
		);
		expect(await runs()).toEqual([{ status: 'completed', from: 'weekly_review_writeup' }]);
		expect(await narrative('weekly')).toMatch(/^Note: Here is your week/);

		// Reopened: the stored write-up, no second run.
		await gotoHydrated(page, url);
		await written(page);
		expect(await runs()).toHaveLength(1);

		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'review-write-up');
		await auditBothThemes(page, 'the weekly review’s write-up');
	});

	test('Discuss opens a new conversation about the review, listed in History', async ({ page }) => {
		await gotoHydrated(page, url);
		await written(page);
		// The foot's link, or the last row when the foot holds a decision: one control either way.
		await page.getByTestId('review-discuss').click();
		await expect(page).toHaveURL(/\/coach\?/);
		const ask = new URL(page.url());
		const key = url.split('/').at(-1)!;
		expect(ask.searchParams.get('from')).toBe('weekly_review');
		expect(ask.searchParams.get('ref')).toBe(`review:${key}`);
		await expect(page.getByTestId('context-chip')).toHaveText(/From your weekly review/);
		const composer = page.getByRole('form', { name: 'Message your coach' });
		await expect(composer.getByRole('textbox', { name: 'Message' })).toHaveValue(
			'Can we go through my weekly review?'
		);

		await composer.getByRole('button', { name: 'Send' }).click();
		await expect(page.getByTestId('owner-message')).toContainText('Can we go through my weekly');
		await expect(composer.getByRole('button', { name: 'Send' })).toBeVisible({ timeout: 30_000 });
		const [thread] = await query<{ id: string; entry: unknown }>(
			`select id::text, entry from coach_threads order by created_at desc limit 1`
		);
		expect(thread!.entry).toEqual({ from: 'weekly_review', ref: { type: 'review', id: key } });
		// Conversations are listed in History.
		await gotoHydrated(page, '/coach/history');
		await expect(
			page.getByTestId('thread-row').and(page.locator(`a[href="/coach/${thread!.id}"]`))
		).toBeVisible();
	});

	test('an ungrounded fact shows as the policy’s replacement, never as stated', async ({
		page,
		request
	}) => {
		await ungroundedWriteUp(page, request, url);
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('an ungrounded fact beside the reviews list: the policy’s replacement shows in the review’s column, never the fact as stated', async ({
			page,
			request
		}, testInfo) => {
			await ungroundedWriteUp(page, request, url);
			// From 1024 px the list stays beside the review, this one current, and the write-up
			// with the replacement sits in the review's column (docs/design-system.md, Screens →
			// Reviews).
			const list = await boxOf(page.getByRole('region', { name: 'Reviews' }));
			const review = await boxOf(page.getByTestId('weekly-review'));
			const box = await boxOf(writeUp(page));
			expect(Math.abs(list.y - review.y), 'one row').toBeLessThan(2);
			expect(review.x, 'the review beside the list').toBeGreaterThan(list.x + list.width);
			expect(box.x).toBeGreaterThanOrEqual(review.x - 1);
			expect(box.x + box.width).toBeLessThanOrEqual(review.x + review.width + 1);
			const current = page.locator('[data-testid="review-row"][aria-current="page"]');
			await expect(current).toHaveCount(1);
			await expect(current).toHaveAttribute('href', url);
			await expectNoSideScroll(page);
			await captureScreen(page, testInfo, 'review-write-up-ungrounded-desktop');
		});
	});

	test('closed mid-run, the write-up is stored all the same, and reopening shows it', async ({
		browser,
		request
	}) => {
		await setCoachFault(request, 'slow');
		const context = await browser.newContext();
		const page = await context.newPage();
		// Not gotoHydrated: its networkidle would wait out the write-up's request, so the whole run.
		await page.goto(url);
		await expect(writeUp(page)).toHaveAttribute('data-state', 'writing');
		await expect.poll(async () => (await runs()).length, { timeout: 15_000 }).toBe(1);
		await context.close();

		// The run outlives the page that asked for it.
		await expect.poll(() => narrative('weekly'), { timeout: 30_000 }).not.toBeNull();
		const reopened = await browser.newPage();
		await gotoHydrated(reopened, url);
		await written(reopened);
		const stored = (await narrative('weekly'))!;
		await expect(writeUp(reopened)).toContainText(stored.split('\n\n')[0]!.replace(/^\w+: /, ''));
		expect(await runs()).toEqual([{ status: 'completed', from: 'weekly_review_writeup' }]);
		await reopened.close();
	});

	test('a second tab during the run waits for the same write-up, with no second run', async ({
		browser,
		request
	}) => {
		await setCoachFault(request, 'slow');
		const first = await browser.newPage();
		await first.goto(url); // not gotoHydrated, as above: it would wait the run out
		await expect.poll(async () => (await runs()).length, { timeout: 15_000 }).toBe(1);

		const second = await browser.newPage();
		await second.goto(url);
		await expect(writeUp(second)).toHaveAttribute('data-state', 'writing');
		await expect(writeUp(second)).toContainText(WRITING);
		await written(first);
		await written(second);
		expect(await runs()).toHaveLength(1);
		await first.close();
		await second.close();
	});

	for (const [fault, words] of [
		['disabled', 'The coach is off for now'],
		['not_launched', 'Your coach is getting ready'],
		['budget', 'Today’s coach budget is used up']
	] as const) {
		test(`${fault}: the designed notice, the review intact, nothing run`, async ({
			page,
			request
		}) => {
			await setCoachFault(request, fault);
			const before = (await runs()).length;
			await gotoHydrated(page, url);
			const notice = writeUp(page).getByTestId('write-up-notice');
			await expect(notice).toContainText(words, { timeout: 15_000 });
			await expect(notice).toContainText('The numbers are here');
			await expect(page.getByTestId('write-up-retry')).toHaveCount(0);
			await expect(page.getByTestId('review-statement')).toBeVisible();
			await expect(page.getByTestId('review-adherence')).toBeVisible();
			await expect(page.getByTestId('review-detail-row')).toBeVisible();
			expect(await runs()).toHaveLength(before);
			expect(await narrative('weekly')).toBeNull();
		});
	}

	test('a failure says so with Retry, which writes it up', async ({ page, request }, testInfo) => {
		await setCoachFault(request, 'error');
		await gotoHydrated(page, url);
		const notice = writeUp(page).getByTestId('write-up-notice');
		await expect(notice).toContainText('I couldn’t write this one', { timeout: 30_000 });
		await expect(notice).toContainText('Your week is safe and the numbers are here');
		await captureScreen(page, testInfo, 'review-write-up-failed');
		await auditBothThemes(page, 'the write-up’s failure');

		await setCoachFault(request, 'none');
		// Try again is the review's own: the foot's, or the end of the notice when the foot holds a
		// decision (so it is not inside the reading).
		await page.getByTestId('write-up-retry').click();
		// The control that was pressed goes with the notice, in the foot or inline: the reading, which
		// says what is happening, takes the focus (spec 6.3), never the body.
		await expect(writeUp(page)).toBeFocused();
		await written(page);
		expect(await narrative('weekly')).not.toBeNull();
	});

	test.describe('on a 320 px phone', () => {
		test.use({ viewport: { width: 320, height: 640 } });

		test('the being-written sentence fits, then the words replace it', async ({
			page,
			request
		}) => {
			await setCoachFault(request, 'slow');
			await page.goto(url); // not gotoHydrated: it would wait the run out
			await expect(writeUp(page)).toHaveAttribute('data-state', 'writing');
			await expect(writeUp(page)).toContainText(WRITING);
			await expectNoSideScroll(page);
			await written(page);
			await expectNoSideScroll(page);
		});

		// The other notices (spec 6.3), those with no action and the rate limit's: one paragraph in the
		// column, the rows below it intact.
		for (const [fault, words] of [
			['disabled', 'The coach is off for now'],
			['not_launched', 'Your coach is getting ready'],
			['budget', 'Today’s coach budget is used up'],
			['rate_limited', 'too many questions in a short time']
		] as const) {
			test(`${fault}: its notice fits the column`, async ({ page, request }) => {
				await setCoachFault(request, fault);
				await gotoHydrated(page, url);
				const notice = writeUp(page).getByTestId('write-up-notice');
				await expect(notice).toContainText(words, { timeout: 15_000 });
				const box = await boxOf(notice);
				expect(box.x, 'the notice inside the column').toBeGreaterThanOrEqual(0);
				expect(box.x + box.width, 'the notice inside the column').toBeLessThanOrEqual(320);
				await expect(page.getByTestId('review-adherence')).toBeVisible();
				await expectNoSideScroll(page);
			});
		}

		test('a failure and its Try again fit', async ({ page, request }) => {
			await setCoachFault(request, 'error');
			await gotoHydrated(page, url);
			await expect(writeUp(page).getByTestId('write-up-notice')).toContainText(
				'I couldn’t write this one',
				{ timeout: 30_000 }
			);
			const retry = await boxOf(page.getByTestId('write-up-retry'));
			expect(retry.x, 'Try again inside the column').toBeGreaterThanOrEqual(0);
			expect(retry.x + retry.width, 'Try again inside the column').toBeLessThanOrEqual(320);
			await expectNoSideScroll(page);
		});
	});

	test('refreshed, the live revision is written up in its place', async ({ page }) => {
		await gotoHydrated(page, url);
		await written(page);
		const week = seeded.review.kind === 'weekly' ? seeded.review.weekStartsOn : '';
		// Edit one of the week's logged sets, so the review is out of date.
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
		await gotoHydrated(page, url);
		await written(page);
		await expect(page.getByTestId('review-stale')).toContainText('You’ve logged');
		await page.getByTestId('review-refresh').click();
		await expect(page.getByTestId('review-stale')).toHaveCount(0);
		// The same page key, a new revision: its own write-up, asked for once.
		await expect.poll(() => narrative('weekly'), { timeout: 30_000 }).not.toBeNull();
		await written(page);
		expect(await runs()).toHaveLength(2);
	});
});

test.describe('a cycle review', () => {
	let seeded: SeededReview;
	let url: string;

	test.beforeAll(async ({ request }) => {
		seeded = await seedReview(request, 'block-end');
		url = await create(request, seeded);
	});

	test('is written up on opening, from its last week’s figures', async ({ page }) => {
		await gotoHydrated(page, url);
		await written(page);
		// The mock reads the last complete week before today (mock-scripts/reviews.ts).
		const week = mondayOf(addDays(seeded.today, -7));
		const [oracle] = await adherence(week, addDays(week, 6), seeded.today);
		expect(await completedOfPlanned(page, 'in its last week')).toEqual([
			oracle!.completed,
			oracle!.planned
		]);
		expect(await runs()).toEqual([{ status: 'completed', from: 'cycle_review_writeup' }]);
		await expect(page.getByTestId('review-discuss')).toHaveAttribute(
			'href',
			/from=cycle_review&ref=review%3Ac-/
		);
	});

	test.describe('on a desktop window', () => {
		test.use({ ...DESKTOP });

		test('the write-up sits in the review’s column, with no side scroll', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, url);
			await written(page);
			const review = await boxOf(page.getByTestId('cycle-review'));
			const box = await boxOf(writeUp(page));
			expect(box.x).toBeGreaterThanOrEqual(review.x - 1);
			expect(box.x + box.width).toBeLessThanOrEqual(review.x + review.width + 1);
			await expectNoSideScroll(page);
			await captureScreen(page, testInfo, 'review-write-up-desktop');
		});
	});
});
