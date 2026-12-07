/**
 * A weekly review's next-week decision (src/routes/(app)/progress/reviews/[[key]], NextWeek and its
 * sheets): take, change or leave out each recommended change, each in the sheet its row opens,
 * change next week with one button and see it in Train and History, with every no-decision, late
 * and failure state, which are rows of the review's facts.
 *
 * - review-ahead (every change ahead): accept all, then Train's next week holds bench at the new
 *   load and History the version with its why; one left out and one at its half step applies
 *   exactly those; keep as planned stores the reason and makes no version; a second tap posts
 *   nothing (one version); offline disables the actions and keeps the picks; a plan changed
 *   since reads superseded (on the phone, and in a desktop window beside the reviews list); a
 *   failed post's Try again resends it; accepted untouched in M5's inbox, the review reads applied.
 *   The decision is the review body's markup as the server sent it until its code arrives after
 *   hydration (review-body.ts): nothing moves as its code takes it over, and then a row opens its
 *   sheet in place and Keep its own.
 * - review-aged (stored on Monday): the changes whose sessions have passed are rows that open
 *   nothing, Change next week applies only the rest and the toast says how many had passed;
 *   accepted in M5's inbox, the review offers the rest, and applying it makes one version. From
 *   Friday every one has passed: the review says it is too late (the integration test pins Friday).
 * - next-week-deload (already a planned deload: no deload proposed), no program (to the build),
 *   block-end (a new block: to the cycle review) and week-late (late): each opened from the list,
 *   which wrote it on load (reviews write themselves), or, with no program and so nothing due,
 *   written by the action the list's row posts. On a Sunday next-week-deload's last week is not
 *   the week the load writes (this week's review and the block's are due): its row writes when tapped.
 * - the keyboard and the focus: the arrow keys only move the selection in a change's sheet (Space
 *   picks, and the row's button has the focus back), a failed Change next week keeps the focus on
 *   its Try again, Keep's success puts it on the review's title; and a sheet open when the owner
 *   goes Back closes, and a Keep that failed after its sheet closed says so on the page.
 * - axe in both themes on the decision, its change sheet and the Keep sheet; the screen at
 *   393 × 659 and 1440 × 900.
 *
 * Serial: the history is the one owner's, which every browser and worker shares.
 */
import {
	expect,
	test,
	type APIRequestContext,
	type Locator,
	type Page,
	type Route
} from '@playwright/test';
import { addDays, mondayOf } from '../src/lib/domain/calendar';
import { localDay } from '../src/lib/domain/dates';
import { seedAnalytics } from './analytics-support';
import { boxOf, DESKTOP, expectNoShift, expectNoSideScroll } from './desktop';
import { changeRows, changeSheet, pickInSheet, rowsOffering } from './next-week-support';
import { programVersions, proposalChain, weeklyReviews } from './oracles/reviews';
import {
	ANALYTICS_TZ,
	auditBothThemes,
	query,
	resetReviews,
	seedReview,
	weeksWrittenAfter,
	type ReviewTarget
} from './review-support';
import { captureScreen, gotoHydrated, holdChunks, SAME_ORIGIN, toastWith } from './support';

test.use({ timezoneId: ANALYTICS_TZ });
test.describe.configure({ mode: 'serial' });

const LIST = '/progress/reviews';

interface Seeded {
	programId: string;
	review: Extract<ReviewTarget, { kind: 'weekly' }>;
	lineages: { benchMonday: string; benchThursday: string };
}

/** Reset, then seed one of the stored-review scenarios (analytics-fixtures/review-aged.ts). */
async function seedStored(request: APIRequestContext, fixture: 'review-ahead' | 'review-aged') {
	await resetReviews(request);
	return (await seedAnalytics(request, fixture)) as unknown as Seeded;
}

/** The decision (open, partly past, a deload) or the 'Next week' row of what was decided. */
const card = (page: Page) => page.getByTestId('review-next-week');
const items = changeRows;
/** A change whose session has passed is a static row: it has no button to open a sheet. */
const passedItems = (page: Page) => items(page).filter({ hasNot: page.getByRole('button') });
/** The amber 'Change next week'. */
const generate = (page: Page) => page.getByTestId('review-next-generate');
/** The link under it (or, with every change left out, the amber itself): Keep as planned. */
const keep = (page: Page) => page.getByTestId('review-next-keep');
const keepSheet = (page: Page) => page.getByTestId('keep-sheet');
/** The one form of the decision: its foot is inside it. */
const form = (page: Page) => page.locator('form#next-week');
/** Leave a change out in its sheet. */
const leave = (page: Page, row: Locator) => pickInSheet(page, row, /^(Leave it|Keep it)/);
/** A bench change offers this half step. */
const HALF = 'Half step, 86.25 kg';
const isDecide = (url: URL) => url.pathname.startsWith(LIST) && url.search === '?/decide';
/** The review body's chunk (ReviewBody, with the decision), by the amber's own test id in its code. */
const BODY_CHUNK = /review-next-generate/;
const pageOf = (s: Seeded) => `${LIST}/w-${s.review.weekStartsOn}`;
/** The change rows' list: inert while a post is on its way. */
const rowsList = (page: Page) => page.locator('ul.items');
/** A chunk of the review's code that holds `marker` in its template. */
const isChunk = (marker: RegExp) => async (route: Route) => {
	const response = await route.fetch();
	const body = await response.text();
	if (marker.test(body)) return route.abort('failed');
	await route.fulfill({ response, body });
};
const aborting = (page: Page, marker: RegExp) =>
	page.route('**/_app/immutable/**/*.js', isChunk(marker));
/** The decision's code has taken its markup over: the page is idle, and a frame or two have passed. */
async function takenOver(page: Page) {
	await page.waitForLoadState('networkidle');
	await page.evaluate(
		() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
	);
}

/** The review's proposal chain head, read in SQL. */
async function head(s: Seeded) {
	const [live] = (await weeklyReviews(s.review.weekStartsOn)).filter((r) => r.live);
	return (await proposalChain(live!.proposalId!)).head;
}

async function decisionNote(id: string) {
	const [row] = await query<{ note: string | null }>(
		'select decision_note as note from coach_proposals where id = $1::uuid',
		[id]
	);
	return row!.note;
}

/**
 * Accept the review's proposal from M5's inbox, as its Accept posts it: 200 when it applied, 409
 * (the inbox card's answer all the same) when it was superseded because some sessions had passed.
 */
async function acceptInInbox(request: APIRequestContext, s: Seeded, status: 200 | 409 = 200) {
	const { id } = (await proposalChain((await weeklyReviews(s.review.weekStartsOn))[0]!.proposalId!))
		.chain[0]!;
	const response = await request.post(`/api/coach/proposals/${id}`, {
		headers: SAME_ORIGIN,
		data: { action: 'accept' }
	});
	expect(response.status()).toBe(status);
}

/** Skip a session through Train's own action, as another tab would: the plan moves on. */
async function skipThroughAction(request: APIRequestContext, lineage: string) {
	const response = await request.post(`/train/session/${lineage}?/skip`, {
		headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
		multipart: { payload: JSON.stringify({ sessionLineage: lineage, version: 1 }) }
	});
	expect(await response.json()).toMatchObject({ type: 'success' });
}

/**
 * The review open, the plan moved on by a skip in another tab, then Change next week: the review
 * reads superseded and says why, only the skip made a version, and the proposal is superseded as
 * program_changed.
 */
async function generateOnAChangedPlan(page: Page, request: APIRequestContext, s: Seeded) {
	await gotoHydrated(page, pageOf(s));
	await skipThroughAction(request, s.lineages.benchThursday);
	await generate(page).click();
	await expect(card(page)).toHaveAttribute('data-state', 'superseded');
	await expect(card(page)).toContainText('Your plan changed since');
	await expect(page.getByTestId('review-next-words')).toHaveText(
		'Its changes were for your plan as it was, so none were applied.'
	);
	// Only the skip made a version.
	expect((await programVersions(s.programId)).map((v) => v.createdBy)).toEqual(['rules', 'owner']);
	expect((await head(s)).supersededReason).toBe('program_changed');
}

test.describe('review-ahead: every change still ahead', () => {
	let seeded: Seeded;

	test.beforeEach(async ({ request }) => {
		seeded = await seedStored(request, 'review-ahead');
	});

	test('accept all: Train holds bench at the new load, History the version and its why', async ({
		page
	}) => {
		await gotoHydrated(page, pageOf(seeded));
		await expect(card(page)).toHaveAttribute('data-state', 'open');
		await expect(page.locator('#next-label')).toHaveText('For next week');
		const count = await items(page).count();
		expect(count).toBeGreaterThan(1);
		await expect(passedItems(page)).toHaveCount(0);

		await generate(page).click();
		await expect(page).toHaveURL(/\/train\?week=4$/);
		await expect(toastWith(page, 'Next week updated · version 2')).toBeVisible();
		const versions = await programVersions(seeded.programId);
		expect(versions.map((v) => [v.number, v.current])).toEqual([
			[1, false],
			[2, true]
		]);
		expect((await head(seeded)).appliedVersionNumber).toBe(2);

		await gotoHydrated(page, `/train/session/${seeded.lineages.benchThursday}`);
		// The fixed bench line is the bench's second set: its words are in the bench's step.
		await page
			.getByTestId('exercise')
			.filter({ has: page.getByText('Bench press', { exact: true }) })
			.click();
		await expect(page.getByTestId('change-sheet')).toContainText('87.5 kg');
		await page.keyboard.press('Escape');

		const why = versions[1]!.decisions.find((d) => d.why.includes('Bench press'))!.why;
		// The change's page (version 2) says why: both bench sessions carry this why.
		await gotoHydrated(page, '/train/history/2');
		await expect(
			page.getByTestId('version-changes').getByTestId('decision').filter({ hasText: why })
		).toHaveCount(2);

		await gotoHydrated(page, pageOf(seeded));
		await expect(card(page)).toHaveAttribute('data-state', 'applied');
		await expect(card(page)).toContainText('Changed, version 2');
		await expect(page.getByTestId('review-next-link')).toHaveText('See it in your plan');
		await expect(page.getByTestId('review-next-link')).toHaveAttribute('href', '/train/history/2');
		await expect(page.getByTestId('review-next-generate')).toHaveCount(0);
	});

	test('one left out and one at its half step: exactly those, then the card reads applied', async ({
		page
	}) => {
		await gotoHydrated(page, pageOf(seeded));
		const idOf = (item: Locator) => item.getAttribute('data-id');
		const [halved] = await rowsOffering(page, HALF);
		const halvedId = await idOf(halved!);
		await pickInSheet(page, halved!, HALF);
		await expect(halved!).toContainText(HALF);
		// Leave every other change out.
		for (const item of await items(page).all()) {
			if ((await idOf(item)) !== halvedId) await leave(page, item);
		}
		await generate(page).click();
		await expect(page).toHaveURL(/\/train\?week=4$/);
		await expect(toastWith(page, 'Next week updated · version 2')).toBeVisible();

		const { chain, head: applied } = await proposalChain((await head(seeded)).id);
		expect(applied).toMatchObject({ status: 'applied', appliedVersionNumber: 2 });
		expect(chain.at(-2)).toMatchObject({ status: 'superseded' });
		const [row] = await query<{ ops: { loadValue?: number }[] }>(
			`select payload->'ops' as ops from coach_proposals where id = $1::uuid`,
			[applied.id]
		);
		expect(row!.ops).toEqual([expect.objectContaining({ loadValue: 86.25 })]);

		await gotoHydrated(page, pageOf(seeded));
		await expect(card(page)).toHaveAttribute('data-state', 'applied');
		await expect(page.getByTestId('review-next-link')).toHaveAttribute('href', '/train/history/2');
	});

	test('a change left out stays out while the week in detail is read, and Change next week applies only the rest', async ({
		page
	}) => {
		const review = new RegExp(`${pageOf(seeded)}$`);
		/** The detail and back: the decision is mounted anew, as the sections are pages of their own. */
		async function readTheWeek() {
			await page.getByTestId('review-detail-row').click();
			await expect(page).toHaveURL(/\?part=detail$/);
			await expect(page.getByTestId('review-part')).toBeVisible();
			await page.getByTestId('part-back').click();
			await expect(page).toHaveURL(review);
			await expect(card(page)).toBeVisible();
		}
		await gotoHydrated(page, pageOf(seeded));
		// Once through, so the decision below is the one the page mounts itself (not the server's).
		await readTheWeek();
		const [first, second] = [0, 1].map((i) => items(page).nth(i));
		await leave(page, first!);
		await expect(first!).toContainText('Left as it is');
		await readTheWeek();
		await expect(first!).toContainText('Left as it is');
		await expect(second!).not.toContainText('Left as it is');

		// Left out when it is posted, too: Change next week sends the rest and not the change left out.
		const [leftOut, kept] = await Promise.all([
			first!.getAttribute('data-id'),
			second!.getAttribute('data-id')
		]);
		const posted = page.waitForRequest((r) => r.method() === 'POST' && isDecide(new URL(r.url())));
		await generate(page).click();
		const body = (await posted).postData() ?? '';
		expect(body, 'the second change is posted').toContain(kept!);
		expect(body, 'the change left out is not').not.toContain(leftOut!);
		await expect(page).toHaveURL(/\/train\?week=4$/);
	});

	test('keep as planned: the reason is stored, and no version is made', async ({ page }) => {
		await gotoHydrated(page, pageOf(seeded));
		await keep(page).click();
		await expect(keepSheet(page)).toBeVisible();
		await expect(keepSheet(page).getByRole('heading', { level: 2 })).toHaveText(
			'Keep next week as planned?'
		);
		await expect(keepSheet(page)).toContainText(
			/Neither change is made|None of the \w+ changes is made/
		);
		await auditBothThemes(page, 'Keep sheet');
		await keepSheet(page).getByLabel('Why? You can leave this empty').fill('A race this weekend');
		await expect(page.getByTestId('keep-submit')).toHaveText('Keep as planned');
		await page.getByTestId('keep-submit').click();
		await expect(keepSheet(page)).toBeHidden();
		await expect(card(page)).toHaveAttribute('data-state', 'rejected');
		await expect(card(page)).toContainText('Kept as planned');
		await expect(page.getByTestId('review-next-words')).toHaveText(
			'You said: “A race this weekend”'
		);
		// The Keep link that opened the sheet is gone with the decision: the title has the focus.
		await expect(page.locator('#review-title')).toBeFocused();

		expect(await programVersions(seeded.programId)).toHaveLength(1);
		const decided = await head(seeded);
		expect(decided.status).toBe('rejected');
		expect(await decisionNote(decided.id)).toBe('A race this weekend');
	});

	test('every change left out: the amber keeps next week as planned, the link goes, and picking one back brings Change next week back', async ({
		page
	}) => {
		await gotoHydrated(page, pageOf(seeded));
		for (const item of await items(page).all()) await leave(page, item);
		await expect(generate(page)).toHaveCount(0);
		await expect(keep(page)).toHaveCount(1);
		await expect(keep(page)).toHaveText('Keep next week as planned');
		await keep(page).click();
		await expect(keepSheet(page)).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(keepSheet(page)).toBeHidden();

		await pickInSheet(page, items(page).first(), /^Go to /);
		await expect(generate(page)).toHaveText('Change next week');
		await expect(keep(page)).toHaveText('Keep next week as planned');
		await expect(keep(page)).toHaveCount(1);
	});

	test('the arrow keys only move the selection in a change’s sheet; Space picks, and the row has the focus back', async ({
		page
	}) => {
		await gotoHydrated(page, pageOf(seeded));
		const [bench] = await rowsOffering(page, HALF);
		const opener = bench!.getByRole('button');
		await opener.focus();
		await page.keyboard.press('Enter');
		await expect(changeSheet(page)).toBeVisible();
		const checked = changeSheet(page).getByRole('radio', { checked: true });
		await checked.focus();
		await page.keyboard.press('ArrowDown');
		await expect(changeSheet(page).getByRole('radio', { name: HALF })).toBeChecked();
		// An arrow moved the selection and nothing else: the sheet is open, the row is as it was.
		await expect(changeSheet(page)).toBeVisible();
		await expect(bench!).not.toContainText(HALF);
		await page.keyboard.press('Space');
		await expect(changeSheet(page)).toBeHidden();
		await expect(bench!).toContainText(HALF);
		await expect(opener).toBeFocused();
	});

	test('a sheet open when the owner goes Back closes with the page', async ({ page }) => {
		await gotoHydrated(page, LIST);
		await page
			.locator(`[data-key="w-${seeded.review.weekStartsOn}"] [data-testid="review-row"]`)
			.click();
		await expect(page).toHaveURL(new RegExp(`${pageOf(seeded)}$`));
		await expect(card(page)).toBeVisible();
		await takenOver(page);
		await keep(page).click();
		await expect(keepSheet(page)).toBeVisible();
		await page.goBack();
		await expect(page).toHaveURL(new RegExp(`${LIST}$`));
		await expect(keepSheet(page)).toBeHidden();
		await expect(changeSheet(page)).toBeHidden();
		// Nothing was kept on the way.
		expect(await programVersions(seeded.programId)).toHaveLength(1);
		expect((await head(seeded)).status).toBe('proposed');
	});

	test('offline: the actions are disabled and the choices kept', async ({
		page,
		context,
		browserName
	}) => {
		test.skip(browserName !== 'chromium', 'offline emulation is Chromium-only');
		await gotoHydrated(page, pageOf(seeded));
		const first = items(page).first();
		await leave(page, first);
		await context.setOffline(true);
		await expect(generate(page)).toBeDisabled();
		await expect(keep(page)).toBeDisabled();
		await expect(page.getByTestId('review-next-offline')).toHaveText(
			'You’re offline. Decide once you’re back online.'
		);
		// The shell says the app is offline; the decision keeps the picks as they were.
		await expect(page.getByTestId('offline-notice')).toBeVisible();
		await expect(first).toContainText('Left as it is');
		await context.setOffline(false);
		await expect(generate(page)).toBeEnabled();
		await expect(first).toContainText('Left as it is');
		expect(await programVersions(seeded.programId)).toHaveLength(1);
	});

	test('a plan changed since the review: Generate applies nothing, and the card says why', async ({
		page,
		request
	}) => {
		await generateOnAChangedPlan(page, request, seeded);
	});

	test('accepted untouched in M5’s inbox: the review reads applied', async ({ page, request }) => {
		await acceptInInbox(request, seeded);
		await gotoHydrated(page, pageOf(seeded));
		await expect(card(page)).toHaveAttribute('data-state', 'applied');
		await expect(page.getByTestId('review-next-link')).toHaveAttribute('href', '/train/history/2');
		expect(await programVersions(seeded.programId)).toHaveLength(2);
	});

	test.describe('with requests held', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('pending: aria-busy, and a second tap posts nothing (one version)', async ({ page }) => {
			await gotoHydrated(page, pageOf(seeded));
			let posts = 0;
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(isDecide, async (route) => {
				posts += 1;
				await held;
				await route.continue();
			});
			await generate(page).click();
			await expect(generate(page)).toHaveAttribute('aria-busy', 'true');
			await expect(page.locator('form#next-week[aria-busy="true"]')).toHaveCount(1);
			// The post carries the choices it started with: the rows cannot change them meanwhile.
			await expect(rowsList(page)).toHaveAttribute('inert', '');
			await generate(page).dispatchEvent('click');
			await form(page).evaluate((el: HTMLFormElement) => el.requestSubmit());
			release();
			await expect(page).toHaveURL(/\/train\?week=4$/);
			expect(posts).toBe(1);
			expect(await programVersions(seeded.programId)).toHaveLength(2);
		});

		test('a failed post says so, and Try again resends the same choices', async ({ page }) => {
			await gotoHydrated(page, pageOf(seeded));
			await leave(page, items(page).first());
			const bodies: string[] = [];
			await page.route(isDecide, async (route) => {
				bodies.push(route.request().postData() ?? '');
				if (bodies.length === 1) return route.fulfill({ status: 500, body: 'boom' });
				await route.continue();
			});
			await generate(page).click();
			await expect(page.getByTestId('review-next-failure')).toContainText('Couldn’t save it');
			await expect(generate(page)).toHaveText('Try again');
			// The amber that failed keeps the focus, as the Try again to press.
			await expect(generate(page)).toBeFocused();
			expect(await programVersions(seeded.programId)).toHaveLength(1);
			await generate(page).click();
			await expect(page).toHaveURL(/\/train\?week=4$/);
			expect(bodies).toHaveLength(2);
			// The same fields and values; only the multipart boundary differs.
			const fields = (body: string) => body.replace(/^--.*$/gm, '').trim();
			expect(fields(bodies[1]!)).toBe(fields(bodies[0]!));
			expect(fields(bodies[0]!)).toContain('name="item"');
			expect(await programVersions(seeded.programId)).toHaveLength(2);
		});
	});

	test.describe('with a post that fails', () => {
		test.use({ serviceWorkers: 'block' });

		test('the failure goes when the choices change: with every change left out it is Keep, not Try again', async ({
			page
		}) => {
			await gotoHydrated(page, pageOf(seeded));
			await page.route(isDecide, (route) => route.fulfill({ status: 500, body: 'boom' }));
			await generate(page).click();
			await expect(page.getByTestId('review-next-failure')).toContainText('Couldn’t save it');
			for (const item of await items(page).all()) await leave(page, item);
			await expect(page.getByTestId('review-next-failure')).toHaveCount(0);
			await expect(generate(page)).toHaveCount(0);
			await expect(keep(page)).toHaveText('Keep next week as planned');
		});

		test('a Keep that fails after its sheet was closed says so on the page', async ({ page }) => {
			await gotoHydrated(page, pageOf(seeded));
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			await page.route(
				(url) => url.pathname.startsWith(LIST) && url.search === '?/keep',
				async (route) => {
					await held;
					await route.fulfill({ status: 500, body: 'boom' });
				}
			);
			await keep(page).click();
			await page.getByTestId('keep-submit').click();
			await expect(page.getByTestId('keep-submit')).toHaveAttribute('aria-busy', 'true');
			await page.keyboard.press('Escape');
			await expect(keepSheet(page)).toBeHidden();
			release();
			await expect(page.getByTestId('review-next-failure')).toContainText('Couldn’t save it');
			// The line says to try again, so the control that does is there: Keep reads Try again.
			await expect(keep(page)).toHaveText('Try again');
			expect((await head(seeded)).status).toBe('proposed');
		});

		test('a sheet whose code cannot load says so under the rows', async ({ page }) => {
			await aborting(page, /keep-note/);
			await gotoHydrated(page, pageOf(seeded));
			await items(page).first().getByRole('button').click();
			await expect(page.getByTestId('review-next-open-failure')).toContainText('Couldn’t open it');
			await expect(changeSheet(page)).toBeHidden();
		});

		test('the decision’s code cannot load: the rows as sent are inert under one red line', async ({
			page
		}) => {
			await aborting(page, BODY_CHUNK);
			await page.goto(pageOf(seeded), { waitUntil: 'load' });
			await expect(page.getByTestId('review-body-error')).toHaveCount(1);
			await expect(page.getByTestId('review-body-error')).toContainText(
				'Couldn’t load the rest of this review'
			);
			await expect(page.locator('[data-served]')).toHaveAttribute('inert', '');
		});
	});

	test.describe('while the decision’s code loads', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('the decision as sent is the decision that runs: nothing moves as its code takes over, then a row opens its sheet and Keep its own', async ({
			page
		}) => {
			// A phone: only the takeover is measured.
			await page.setViewportSize({ width: 393, height: 659 });
			const { body } = await holdChunks(page, { body: BODY_CHUNK });
			// Not gotoHydrated: the held chunk keeps the network busy.
			await page.goto(pageOf(seeded), { waitUntil: 'commit' });
			await expect.poll(body.seen, 'the load asks for the body').toBe(true);
			await expect(card(page)).toHaveAttribute('data-state', 'open');
			// As sent: the rows, the amber and the link under it are there, posting as they are.
			await expect(items(page).first()).toBeVisible();
			await expect(generate(page)).toBeEnabled();
			await expect(keep(page)).toBeEnabled();

			await card(page).scrollIntoViewIfNeeded();
			await page.waitForFunction(() => document.fonts.status === 'loaded');
			await expectNoShift(page, {
				boxes: [card(page), items(page).first(), generate(page), keep(page)],
				action: async () => {
					body.release();
					// The body's code has arrived once the network is idle, and has taken the decision
					// over a frame or two after (a row opening its sheet below proves it did).
					await page.waitForLoadState('networkidle');
					await page.evaluate(
						() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
					);
				}
			});

			// Taken over: a row opens its sheet in place, and so does Keep.
			await items(page).first().getByRole('button').click();
			await expect(changeSheet(page)).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(changeSheet(page)).toBeHidden();
			await keep(page).click();
			await expect(keepSheet(page)).toBeVisible();
			expect(await programVersions(seeded.programId)).toHaveLength(1);
			expect((await head(seeded)).status).toBe('proposed');
		});
	});

	test('on a phone: axe is clean on the decision and its sheets, and the screen is captured', async ({
		page
	}, testInfo) => {
		await page.setViewportSize({ width: 393, height: 659 });
		await gotoHydrated(page, pageOf(seeded));
		await card(page).scrollIntoViewIfNeeded();
		await expectNoSideScroll(page);
		await auditBothThemes(page, 'Next week decision');
		await items(page).first().getByRole('button').click();
		await expect(changeSheet(page)).toBeVisible();
		await auditBothThemes(page, 'Change sheet');
		await page.keyboard.press('Escape');
		await expect(changeSheet(page)).toBeHidden();
		await captureScreen(page, testInfo, 'review-next-week-phone');
	});

	test.describe('in a desktop window', () => {
		test.use({ ...DESKTOP });

		test('the decision in the review column, nothing scrolls sideways', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, pageOf(seeded));
			await expect(card(page)).toBeVisible();
			await expectNoSideScroll(page);
			await generate(page).hover();
			await captureScreen(page, testInfo, 'review-next-week-desktop');
		});

		test('a plan changed since the review, decided beside the reviews list: Generate applies nothing, and the superseded card stays in the review’s column', async ({
			page,
			request
		}, testInfo) => {
			await generateOnAChangedPlan(page, request, seeded);
			// From 1024 px the list stays beside the review, this one current, and the card that
			// says why sits in the review's column (docs/design-system.md, Screens → Reviews).
			const list = await boxOf(page.getByRole('region', { name: 'Reviews' }));
			const review = await boxOf(page.getByTestId('weekly-review'));
			const box = await boxOf(card(page));
			expect(Math.abs(list.y - review.y), 'one row').toBeLessThan(2);
			expect(review.x, 'the review beside the list').toBeGreaterThan(list.x + list.width);
			expect(box.x).toBeGreaterThanOrEqual(review.x - 1);
			expect(box.x + box.width).toBeLessThanOrEqual(review.x + review.width + 1);
			const current = page.locator('[data-testid="review-row"][aria-current="page"]');
			await expect(current).toHaveCount(1);
			await expect(current).toHaveAttribute('href', pageOf(seeded));
			await expectNoSideScroll(page);
			await captureScreen(page, testInfo, 'review-next-week-superseded-desktop');
		});
	});
});

test.describe('review-aged: stored on Monday, decided later in the week', () => {
	let seeded: Seeded;

	test.beforeEach(async ({ request }) => {
		seeded = await seedStored(request, 'review-aged');
	});

	test('the passed changes are rows that open nothing, and Change next week applies only the rest', async ({
		page
	}) => {
		await gotoHydrated(page, pageOf(seeded));
		if ((await card(page).getAttribute('data-state')) === 'all_past') {
			// From Friday: every change has passed, so the review says so and there is nothing to change.
			await expect(card(page)).toContainText('Too late to change');
			await expect(page.getByTestId('review-next-words')).toHaveText(
				'Every change was for a session that has passed, so next week stays as planned.'
			);
			await expect(generate(page)).toHaveCount(0);
			test.skip(true, 'From Friday: every change has passed, so there is no rest to apply');
		}
		const total = await items(page).count();
		const passed = await passedItems(page).count();
		expect(passed).toBeGreaterThan(0);
		for (const item of await passedItems(page).all()) {
			// A passed change is a static row: it says why, and has no sheet to open.
			await expect(item).toContainText(/has passed|has started/);
			await expect(item.locator('[aria-haspopup]')).toHaveCount(0);
		}
		await expect(card(page)).toHaveAttribute('data-state', 'partly_past');
		await expect(page.getByTestId('review-next-left')).toHaveText(
			`${total - passed} of ${total} changes are still ahead`
		);
		await generate(page).click();
		await expect(page).toHaveURL(/\/train/);
		const changes = passed === 1 ? '1 change was' : `${passed} changes were`;
		await expect(
			toastWith(page, `Next week updated · version 2 · ${changes} for sessions already past`)
		).toBeVisible();
		expect(await programVersions(seeded.programId)).toHaveLength(2);
		const [row] = await query<{ n: number }>(
			`select jsonb_array_length(payload->'ops')::int as n from coach_proposals where id = $1::uuid`,
			[(await head(seeded)).id]
		);
		expect(row!.n).toBe(total - passed);
	});

	test('accepted in M5’s inbox: the review offers the rest, and applying it makes one version', async ({
		page,
		request
	}) => {
		await acceptInInbox(request, seeded, 409);
		expect((await head(seeded)).supersededReason).toBe('sessions_passed');
		expect(await programVersions(seeded.programId)).toHaveLength(1);

		await gotoHydrated(page, pageOf(seeded));
		if ((await card(page).getAttribute('data-state')) === 'all_past') {
			test.skip(true, 'From Friday: every change has passed, so there is no rest to apply');
		}
		await expect(card(page)).toHaveAttribute('data-state', 'partly_past');
		await generate(page).click();
		await expect(page).toHaveURL(/\/train/);
		expect(await programVersions(seeded.programId)).toHaveLength(2);
		expect(await head(seeded)).toMatchObject({ status: 'applied', appliedVersionNumber: 2 });
	});
});

test.describe('nothing to decide', () => {
	/**
	 * Open the review of `week` from the list, which wrote it when it loaded: no Create to press.
	 * `older`: a week the list's first load leaves a 'Not reviewed' row, which writes when tapped (on
	 * a Sunday that load writes this week's review and the block's and only the next writes last
	 * week's: weeksWrittenAfter). This is the first load after the seed.
	 */
	async function open(page: Page, week: string, older = false) {
		await gotoHydrated(page, LIST);
		const write = page.locator(`[data-testid="review-create"]:has(input[value="${week}"])`);
		if (older) {
			await expect(write).toHaveCount(1);
			await write.getByRole('button').click();
		} else {
			await expect(write).toHaveCount(0);
			await page.locator(`[data-key="w-${week}"] [data-testid="review-row"]`).click();
		}
		await expect(page).toHaveURL(/\/progress\/reviews\/w-/);
		await expect(card(page)).toBeVisible();
	}

	test('next week already light: no sets are cut, whatever the day', async ({ page, request }) => {
		const seeded = await seedReview(request, 'next-week-deload');
		if (seeded.review.kind !== 'weekly') throw new Error('A weekly scenario');
		await open(
			page,
			seeded.review.weekStartsOn,
			!weeksWrittenAfter(seeded, 1).includes(seeded.review.weekStartsOn)
		);
		// The week is already a planned deload, so no sets are cut (weekly.test.ts pins it). A session
		// still ahead of today can be moved by M7's load rules, so the decision is open while one is
		// ahead and reads as planned once none is (a Sunday).
		await expect(card(page)).toHaveAttribute('data-state', /^(open|no_ops)$/);
		if ((await card(page).getAttribute('data-state')) === 'no_ops') {
			await expect(card(page)).toContainText('Stays as planned');
			await expect(generate(page)).toHaveCount(0);
			await auditBothThemes(page, 'No changes');
			return;
		}
		// Open: every change offered is a move, never a cut.
		const values = await items(page).evaluateAll((rows) =>
			rows.map((row) => row.getAttribute('data-id') ?? '')
		);
		expect(values.length).toBeGreaterThan(0);
		for (const value of values) expect(value).toMatch(/^move:/);
		await auditBothThemes(page, 'Light week');
	});

	test('no program: build one, from Today', async ({ page, request }) => {
		await resetReviews(request);
		// Nothing is due without a program, so the list writes nothing and has no row to press: the
		// review of last week (in UTC, the zone a blank profile holds) is written by the action the
		// list's rows post, as the form's script posts it.
		const week = addDays(mondayOf(localDay(new Date(), 'UTC')), -7);
		const created = await request.post(`${LIST}?/create`, {
			headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
			form: { weekStartsOn: week }
		});
		expect(await created.json()).toMatchObject({ type: 'redirect', location: `${LIST}/w-${week}` });
		await gotoHydrated(page, `${LIST}/w-${week}`);
		await expect(card(page)).toHaveAttribute('data-state', 'no_program');
		await expect(card(page)).toContainText('No program yet');
		await expect(page.getByTestId('review-next-link')).toHaveText('Build my program');
		await expect(page.getByTestId('review-next-link')).toHaveAttribute('href', '/today');
	});

	test('a new block next week: to the cycle review', async ({ page, request }) => {
		const seeded = await seedReview(request, 'block-end');
		await open(page, seeded.weekStart);
		await expect(card(page)).toHaveAttribute('data-state', 'boundary');
		await expect(card(page)).toContainText('A new block starts');
		await expect(page.getByTestId('review-next-link')).toHaveText('Open your cycle review');
		await expect(page.getByTestId('review-next-link')).toHaveAttribute('href', LIST);
	});

	test.describe('with the body’s code refused', () => {
		// page.route sees requests from a page the service worker controls only when it is blocked.
		test.use({ serviceWorkers: 'block' });

		test('a review with nothing to decide says nothing of a body that failed to load', async ({
			page,
			request
		}) => {
			const seeded = await seedReview(request, 'block-end');
			let aborted = false;
			await page.route('**/_app/immutable/**/*.js', async (route) => {
				const response = await route.fetch();
				const body = await response.text();
				if (BODY_CHUNK.test(body)) {
					aborted = true;
					return route.abort('failed');
				}
				await route.fulfill({ response, body });
			});
			await open(page, seeded.weekStart);
			await expect(card(page)).toHaveAttribute('data-state', 'boundary');
			await page.waitForLoadState('networkidle');
			expect(aborted, 'the body’s code was asked for, and refused').toBe(true);
			await expect(page.getByTestId('review-body-error')).toHaveCount(0);
		});
	});

	test('a review after next week ended: late', async ({ page, request }) => {
		const seeded = await seedReview(request, 'week-late');
		if (seeded.review.kind !== 'weekly') throw new Error('A weekly scenario');
		// The list offers only this week and last until an older review is stored: create two
		// weeks back through its Create action, as the form's script posts it.
		const { weekStartsOn } = seeded.review;
		const created = await request.post(`${LIST}?/create`, {
			headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
			form: { weekStartsOn }
		});
		expect(await created.json()).toMatchObject({
			type: 'redirect',
			location: `${LIST}/w-${weekStartsOn}`
		});
		await gotoHydrated(page, `${LIST}/w-${weekStartsOn}`);
		await expect(card(page)).toHaveAttribute('data-state', 'late');
		await expect(card(page)).toContainText('Too late to change');
		await expect(generate(page)).toHaveCount(0);
	});
});
