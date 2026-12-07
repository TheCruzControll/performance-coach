/**
 * The weekly loop (PRD §19 'weekly review' and 'generate next week'; M6 journey-weekly-review),
 * end to end through real screens only, on an iPhone and in a desktop window:
 * 1. From journey-week (today's evening easy run is the week's last session to log), Today →
 *    Start workout → the run logged on /workout/run and finished (M4's screens).
 * 2. Today now offers this week's review, as the one line under the day ('This week · Review
 *    ready'), to Progress → Reviews, whose list has already written it: its row opens it. Adherence
 *    equals the SQL oracle, and the coach's write-up (the MockProvider) says the same; planned
 *    against completed are the Sessions page of the week in detail.
 * 3. One bench change at its half step, the other bench change left out, the rest kept, each
 *    through its own sheet; Change next week.
 * 4. Train's next week: the notice with every applied why; the halved session at 86.25 kg, the
 *    left-out one still at 85 kg.
 * 5. History: version 2 with every why (the review's own decision included), current; version 1
 *    still viewable, read-only. History has no link to the review: Train's notice carries it,
 *    and it leads back to the review, which reads applied.
 * 6. History's Past proposals: the applied revision, 'Accepted', and its page labelled 'Weekly review'.
 * The reviews oracle (e2e/oracles/reviews.ts) counts the versions and reads the proposal chain.
 * Then review-aged (decided late in the week): the passed changes are rows that open nothing,
 * Change next week applies the rest, and Train's notice lists only those. Every step is captured.
 *
 * Serial: the history is the one owner's, which every browser and worker shares. No request is
 * held or faked, so the service worker stays on.
 */
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import { addDays, mondayOf } from '../src/lib/domain/calendar';
import { seedAnalytics } from './analytics-support';
import { DESKTOP, expectNoSideScroll, isDesktopPage } from './desktop';
import { changeRows, pickInSheet, rowsOffering } from './next-week-support';
import { adherence } from './oracles/general';
import { programVersions, proposalChain, weeklyReviews } from './oracles/reviews';
import { ANALYTICS_TZ, query, resetReviews, type ReviewTarget } from './review-support';
import { captureScreen, gotoHydrated, toastWith } from './support';
import { readOutbox, startFromOverview } from './workout-support';

test.use({ timezoneId: ANALYTICS_TZ });
// Whole journeys through a workout, the review, Train, History and the inbox: past the default.
test.describe.configure({ mode: 'serial', timeout: 240_000 });

const LIST = '/progress/reviews';
const INBOX = '/coach/proposals';
const HALF = 'Half step, 86.25 kg';

interface Seeded {
	programId: string;
	today: string;
	review: Extract<ReviewTarget, { kind: 'weekly' }>;
	lineages: { pending?: string; benchMonday: string; benchThursday: string };
}

/**
 * Reset, then seed `fixture` (journey-week.ts, or review-aged.ts's review-aged), with onboarding
 * complete: Today shows the plan only then, and no earlier spec is relied on to have done it.
 */
async function seed(request: APIRequestContext, fixture: 'journey-week' | 'review-aged') {
	await resetReviews(request);
	const seeded = (await seedAnalytics(request, fixture)) as unknown as Seeded;
	await query('update athlete_profiles set onboarding_completed_at = now()');
	return seeded;
}

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

/** Today's day: the first session to do, with its one Start. */
const todayDay = (page: Page) => page.getByTestId('today-day');
/** Today's one line for a week to review, to Progress → Reviews. */
const reviewLine = (page: Page) => page.locator('[data-testid="today-line"][data-kind="review"]');
const card = (page: Page) => page.getByTestId('review-next-week');
const items = changeRows;
/** A change whose session has passed is a static row: it has no button to open a sheet. */
const passedItems = (page: Page) => items(page).filter({ hasNot: page.getByRole('button') });
const notice = (page: Page) => page.getByTestId('review-notice');
/** Train's week note, the sheet the week's one line opens, holding the review's notice. */
async function openNotice(page: Page) {
	if (!(await notice(page).isVisible())) await page.getByTestId('week-line').click();
	await expect(notice(page)).toBeVisible();
}
const writeUp = (page: Page) => page.getByTestId('review-write-up');
const pageOf = (s: Seeded) => `${LIST}/w-${s.review.weekStartsOn}`;

/** Every step captured, the desktop window's under its own name, nothing scrolling sideways. */
async function shoot(page: Page, testInfo: TestInfo, name: string) {
	const where = isDesktopPage(page) ? 'desktop' : 'phone';
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, `journey-weekly-${where}-${name}`);
}

/** Version 2's decisions, read in SQL: the changes, and the review's own decision. */
async function applied(s: Seeded) {
	const versions = await programVersions(s.programId);
	expect(versions.map((v) => [v.number, v.current])).toEqual([
		[1, false],
		[2, true]
	]);
	const decisions = versions[1]!.decisions;
	return {
		decisions,
		changes: decisions.filter((d) => d.kind !== 'review_applied'),
		review: decisions.find((d) => d.kind === 'review_applied')!
	};
}

/** The live review's proposal chain, read in SQL. */
async function chainOf(s: Seeded) {
	const [live] = (await weeklyReviews(s.review.weekStartsOn)).filter((r) => r.live);
	expect(live?.proposalId, 'the review proposed changes').toBeTruthy();
	return proposalChain(live!.proposalId!);
}

async function weeklyJourney(page: Page, request: APIRequestContext, testInfo: TestInfo) {
	const s = await seed(request, 'journey-week');
	const week = s.review.weekStartsOn;
	let total = 0;
	/** Train's next week, where Generate landed. */
	let train = '';

	await test.step('1. Today → Start workout: today’s last session, the easy run, logged and finished', async () => {
		await gotoHydrated(page, '/today');
		await expect(page.locator('[data-testid="today-plan"][data-kits="saved"]')).toBeAttached({
			timeout: 10_000
		});
		await expect(page.getByTestId('today-title')).toHaveText('Easy run');
		const start = todayDay(page).getByTestId('start-workout');
		await expect(start).toHaveAttribute('href', `/workout?start=${s.lineages.pending}`);
		await shoot(page, testInfo, 'today-start');
		await start.click();
		// The easy run is read in Before you start first (v2/13g); its Start opens the run.
		await startFromOverview(page, { path: /\/workout\/run$/ });
		await expect(page).toHaveURL(/\/workout\/run$/);

		// One segment is the screen (v2/13d): its big number opens the sheet, Use logs 5 km in 27:30,
		// and with nothing planned left, Done asks effort once and finishes.
		await page.getByTestId('run-xl').click();
		const sheet = page.getByTestId('run-entry-sheet');
		for (const [which, value] of [
			['distance', '5'],
			['time', '27:30']
		] as const) {
			const field = sheet.getByTestId(`segment-${which}`).getByRole('spinbutton');
			await field.click();
			await field.fill(value);
			await field.press('Enter');
		}
		await expect(sheet.getByTestId('use-segment')).toHaveText('Use 5 km in 27:30');
		await sheet.getByTestId('use-segment').click();
		const done = page.getByTestId('finish-sheet');
		await expect(done).toBeVisible();
		await expect(done.getByTestId('finish-fact')).toHaveText([
			/^\s*Distance\s*5 km\s*$/,
			/^\s*Time\s*27:30\s*$/,
			/^\s*Pace\s*5:30 per km\s*$/
		]);
		await expect
			.poll(() => readOutbox(page), { timeout: 15_000, message: 'the outbox drains' })
			.toEqual([]);
		await shoot(page, testInfo, 'run-logged');
		await done.getByTestId('finish-done').click();
		await page.waitForURL(/\/progress\/workouts\/[0-9a-f-]{36}$/);
		await expect(page.getByTestId('workout-detail')).toBeVisible();
		const [run] = await query<{ status: string }>(
			`select w.status from workouts w join planned_sessions s on s.id = w.planned_session_id
			where s.lineage_id = $1::uuid`,
			[s.lineages.pending]
		);
		expect(run?.status).toBe('completed');
	});

	await test.step('2. Today offers this week’s review as its line; the list has written it and its row opens it, the figures equal the oracle and the coach’s notes say the same', async () => {
		await gotoHydrated(page, '/today');
		// Every session of the week done: a review written early says this week.
		const line = reviewLine(page);
		const label = week === mondayOf(s.today) ? 'This week' : 'Last week';
		await expect(line).toHaveAccessibleName(`${label}, Review ready`);
		await expect(line).toHaveAttribute('href', LIST);
		await expect(page.getByTestId('review-prompt')).toHaveCount(0);
		await shoot(page, testInfo, 'today-review-due');
		expect(await weeklyReviews(week)).toHaveLength(0);
		await line.click();
		await expect(page).toHaveURL(new RegExp(`${LIST}$`));
		// Reviews write themselves: the list's load wrote the week, so there is no Create to press.
		await expect(
			page.locator(`[data-testid="review-create"]:has(input[value="${week}"])`)
		).toHaveCount(0);
		await expect(page.getByTestId('reviews-subline')).toHaveText(
			`${week === mondayOf(s.today) ? 'This' : 'Last'} week is ready to read`
		);
		const monday = new Date(`${week}T00:00:00Z`).toLocaleDateString('en-GB', {
			day: 'numeric',
			month: 'long',
			timeZone: 'UTC'
		});
		const row = page.locator(`[data-key="w-${week}"] [data-testid="review-row"]`);
		await expect(row).toContainText(`Week of ${monday}`);
		await expect(row).toContainText('Ready');
		expect(await weeklyReviews(week)).toHaveLength(1);
		await row.click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
		expect(await weeklyReviews(week)).toHaveLength(1);

		const [oracle] = await adherence(week, addDays(week, 6), s.today);
		expect(oracle, 'the week plans sessions').toBeDefined();
		expect(oracle!.completed, 'every session done').toBe(oracle!.planned);
		// The review opens with what the week came to, and its Sessions row says the same counts.
		await expect(page.getByTestId('review-statement')).toBeVisible();
		await expect(page.getByTestId('review-adherence')).toContainText(
			`${oracle!.completed} of ${oracle!.planned}`
		);
		const pct = Number(await page.getByTestId('review-adherence').getAttribute('data-value'));
		expect(pct, 'adherence: the oracle').toBeCloseTo(oracle!.pct!, 1);

		await expect(writeUp(page)).toHaveAttribute('data-state', 'written', { timeout: 30_000 });
		await expect(writeUp(page).getByTestId('answer-block').first()).toBeVisible();
		const text = (await writeUp(page).textContent()) ?? '';
		const said = /Completed that week: (\d+)\D+(\d+)/.exec(text);
		expect(said, 'the write-up says what was completed').not.toBeNull();
		expect([Number(said![1]), Number(said![2])]).toEqual([oracle!.completed, oracle!.planned]);
		await shoot(page, testInfo, 'review');

		// The counts are the week in detail's Sessions page: its line, then the review's own link back.
		await page.getByTestId('review-detail-row').click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}\\?part=detail$`));
		await page
			.locator('[data-testid="detail-line"][data-part="sessions"]')
			.getByRole('link')
			.click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}\\?part=sessions$`));
		for (const [label, value] of [
			['planned', oracle!.planned],
			['completed', oracle!.completed],
			['skipped', oracle!.skipped],
			['missed', oracle!.missed]
		] as const) {
			await expect(page.getByTestId(`review-count-${label}`), label).toHaveAttribute(
				'data-value',
				String(value)
			);
		}
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}\\?part=detail$`));
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(new RegExp(`${LIST}/w-${week}$`));
	});

	await test.step('3. one bench change at its half step, the other left out, each in its sheet; Change next week', async () => {
		await expect(card(page)).toHaveAttribute('data-state', 'open');
		total = await items(page).count();
		// The two bench changes are the rows whose sheet offers a half step.
		const bench = await rowsOffering(page, HALF);
		expect(bench, 'two bench changes offer a half step').toHaveLength(2);
		const [halved, left] = bench;
		// Picking closes the sheet and the row says the choice; nothing is saved yet.
		await pickInSheet(page, halved!, HALF);
		await expect(halved!).toContainText(HALF);
		// The row and the sheet say the load that changes, not the whole set ('3 × 5 @ RPE 8, 85 kg, rest 2:30').
		await expect(left!).toContainText('85 kg to 87.5 kg');
		await pickInSheet(page, left!, 'Leave it at 85 kg');
		await expect(left!).toContainText('Left as it is');
		expect(await programVersions(s.programId)).toHaveLength(1);
		await card(page).scrollIntoViewIfNeeded();
		await shoot(page, testInfo, 'review-choices');
		await page.getByTestId('review-next-generate').click();
		await expect(page).toHaveURL(/\/train\?week=\d+$/);
		await expect(toastWith(page, 'Next week updated · version 2')).toBeVisible();
		train = new URL(page.url()).pathname + new URL(page.url()).search;

		const { chain, head } = await chainOf(s);
		expect(head).toMatchObject({ status: 'applied', appliedVersionNumber: 2 });
		expect(chain.at(-2)).toMatchObject({ status: 'superseded' });
		const [row] = await query<{ ops: { loadValue?: number }[] }>(
			`select payload->'ops' as ops from coach_proposals where id = $1::uuid`,
			[head.id]
		);
		expect(row!.ops).toHaveLength(total - 1);
		expect(row!.ops.filter((op) => op.loadValue === 86.25)).toHaveLength(1);
	});

	await test.step('4. Train’s next week: the notice with every why, and the changed prescriptions', async () => {
		const { changes, review } = await applied(s);
		expect(changes).toHaveLength(total - 1);
		await openNotice(page);
		await expect(page.getByTestId('week-note')).toContainText('Updated from your weekly review');
		await expect(notice(page)).toContainText(review.why);
		await expect(notice(page).getByRole('listitem')).toHaveCount(changes.length);
		for (const change of changes) await expect(notice(page)).toContainText(change.why);
		await notice(page).scrollIntoViewIfNeeded();
		await shoot(page, testInfo, 'train-notice');

		const shown: string[] = [];
		for (const lineage of [s.lineages.benchMonday, s.lineages.benchThursday]) {
			await gotoHydrated(page, `/train/session/${lineage}`);
			// The fixed bench line is the bench's second set: its words are in the bench's step.
			const bench = page
				.getByTestId('exercise')
				.filter({ has: page.getByText('Bench press', { exact: true }) });
			await bench.click();
			const step = page.getByTestId('change-sheet');
			await expect(step).toContainText(/\d kg/);
			const words = (await step.textContent()) ?? '';
			expect(words, 'no bench at the full step').not.toContain('87.5 kg');
			shown.push(words.includes('86.25 kg') ? 'half' : words.includes('85 kg') ? 'kept' : '?');
			await page.keyboard.press('Escape');
			await expect(step).toBeHidden();
		}
		expect(shown.sort()).toEqual(['half', 'kept']);
		await shoot(page, testInfo, 'train-session');
	});

	await test.step('5. Changes: version 2 first, current, with every why; version 1 still viewable', async () => {
		const { decisions } = await applied(s);
		await gotoHydrated(page, '/train/history');
		await expect(page.getByTestId('version-link').first()).toHaveAttribute(
			'aria-label',
			/, version 2$/
		);
		await shoot(page, testInfo, 'history');

		await gotoHydrated(page, '/train/history/2');
		await expect(page.getByTestId('current-version')).toBeVisible();
		const changes = page.getByTestId('version-changes');
		await expect(changes.getByTestId('decision')).toHaveCount(decisions.length);
		for (const d of decisions) {
			await expect(changes.getByTestId('decision').filter({ hasText: d.why })).toBeVisible();
		}
		await gotoHydrated(page, '/train/history/1');
		await expect(page.getByTestId('older-version')).toBeVisible();
		await expect(page.getByTestId('version-detail')).toBeVisible();
		await shoot(page, testInfo, 'history-version-1');

		// The review link lives on Train's notice: back to the review, which reads applied.
		await gotoHydrated(page, train);
		await openNotice(page);
		await notice(page).getByTestId('review-notice-review').click();
		await expect(page).toHaveURL(new RegExp(`${pageOf(s)}$`));
		await expect(card(page)).toHaveAttribute('data-state', 'applied');
		await expect(card(page)).toContainText('Changed, version 2');
		const link = page.getByTestId('review-next-link');
		await expect(link).toHaveText('See it in your plan');
		await expect(link).toHaveAttribute('href', '/train/history/2');
	});

	await test.step('6. History’s Past proposals: the applied revision, Accepted, its page labelled Weekly review', async () => {
		const { head } = await chainOf(s);
		await gotoHydrated(page, '/coach/history');
		const row = page
			.getByTestId('inbox-decided')
			.locator(`[data-testid="inbox-row"][href^="${INBOX}/${head.id}"]`);
		await expect(row).toHaveText(/Accepted\s*$/);
		await shoot(page, testInfo, 'inbox');
		await gotoHydrated(page, `${INBOX}/${head.id}`);
		const proposal = page.getByTestId('inbox-detail').getByTestId('proposal-card');
		// The line under the proposal's title says where it stands (its own page, v2/19e).
		await expect(page.getByTestId('inbox-detail').getByTestId('proposal-state')).toContainText(
			'Your plan is now version 2.'
		);
		await expect(proposal.getByTestId('proposal-origin')).toHaveAttribute('href', pageOf(s));
		await shoot(page, testInfo, 'inbox-applied');
	});

	expect(await programVersions(s.programId), 'one version made').toHaveLength(2);
}

const JOURNEY =
	'journey: log today’s last session → review the week from Today → a half step and one left out → next week in Train, History and the inbox';

test.describe('on an iPhone', () => {
	test(JOURNEY, async ({ page, request }, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await weeklyJourney(page, request, testInfo);
	});
});

test.describe('in a desktop window', () => {
	test.use({ ...DESKTOP });

	test(JOURNEY, async ({ page, request }, testInfo) => {
		await weeklyJourney(page, request, testInfo);
	});
});

test.describe('review-aged: decided late in the week', () => {
	test('the passed changes are struck through, the rest are applied, and Train lists only those', async ({
		page,
		request
	}, testInfo) => {
		const s = await seed(request, 'review-aged');
		await gotoHydrated(page, pageOf(s));
		if ((await card(page).getAttribute('data-state')) === 'all_past') {
			// From Friday every change has passed: the review says so, and there is no rest to apply.
			await expect(card(page)).toContainText('Too late to change');
			await expect(page.getByTestId('review-next-generate')).toHaveCount(0);
			test.skip(true, 'From Friday: every change has passed, so there is no rest to apply');
		}
		await expect(card(page)).toHaveAttribute('data-state', 'partly_past');
		const total = await items(page).count();
		const passed = await passedItems(page).count();
		expect(passed).toBeGreaterThan(0);
		for (const item of await passedItems(page).all()) {
			// A passed change is a static row: it says why, and opens no sheet.
			await expect(item).toContainText(/has passed|has started/);
			await expect(item.locator('[aria-haspopup]')).toHaveCount(0);
		}
		await card(page).scrollIntoViewIfNeeded();
		await shoot(page, testInfo, 'aged-review');
		await page.getByTestId('review-next-generate').click();
		await expect(page).toHaveURL(/\/train/);

		const { changes } = await applied(s);
		expect(changes).toHaveLength(total - passed);
		await openNotice(page);
		await expect(notice(page).getByRole('listitem')).toHaveCount(total - passed);
		for (const change of changes) await expect(notice(page)).toContainText(change.why);
		await notice(page).scrollIntoViewIfNeeded();
		await shoot(page, testInfo, 'aged-train-notice');
		expect((await chainOf(s)).head).toMatchObject({ status: 'applied', appliedVersionNumber: 2 });
	});
});
