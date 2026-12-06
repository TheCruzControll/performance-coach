/**
 * Proposals (src/routes/(app)/coach/history for the list, coach/proposals/[[id]] for a proposal's
 * page): every change the coach proposed, in History with the conversations (v2/20f).
 * - The proposals waiting for the owner come first under Waiting for you, from every conversation,
 *   then the decided ones under Past proposals ('Accepted', 'Not now'). Accept and Reject work
 *   from the proposal's page as on the card in the conversation; a decided proposal moves under
 *   Past proposals, and a reload keeps it, with the owner's reason.
 * - A proposal opened is its own page (v2/19e): its title as the heading, a line that says where
 *   it stands, what changes as a table, Accept and Not now; decided, its rows and what it would
 *   have changed in a <details>. Its back link is History, or the conversation that opened it
 *   (`?from=chat`). A decision that lands moves focus to the line under the title, unless the
 *   owner moved it elsewhere meanwhile; after a key the line draws the focus ring.
 * - /coach/proposals, with or without the old `?show=` filter, lands on History; a fresh owner's
 *   History has no proposal group at all.
 * - Not now opens one sheet (v2/19f): Keep my plan rejects it with the owner's words as its
 *   reason; Ask for a new version opens the conversation the proposal came from with that sheet
 *   and the words typed, where the coach is asked.
 * - On a desktop window a proposal's page is a split screen: the list beside the proposal, which
 *   sits in the readable column (until v2/20g puts History's list there). Opening another is busy
 *   until it renders; a failed load offers Try again.
 *
 * The split-squat-week fixture plans Bulgarian split squats: 'I hate Bulgarian split squats, so
 * replace them' proposes swapping them, and 'Plan my next cycle' drafts the next block, each in a
 * conversation of its own. Serial: the coach and program rows are the one owner's
 * (e2e/coach-support.ts).
 */
import { readFileSync } from 'node:fs';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { COACH_TZ, postTurn, query, resetCoach, seedCoach } from './coach-support';
import { boxOf, DESKTOP, expectMainCentred, expectNoSideScroll, tokenPx } from './desktop';
import { captureScreen, gotoHydrated, trackConsoleErrors } from './support';

const REPLACE = 'I hate Bulgarian split squats, so replace them';
const NEXT_CYCLE = 'Plan my next cycle';
const ONLY_THIS_WEEK = 'Only swap the Bulgarian split squats this week, not for good';
const REASON = 'Not before my fight in December';
const CLIENT = `${import.meta.dirname}/../.svelte-kit/output/client`;
const DETAIL_SOURCE = 'src/routes/(app)/coach/proposals/[[id]]/Detail.svelte';

test.use({ timezoneId: COACH_TZ });
// page.route never sees a request from a page the service worker controls on WebKit.
test.use({ serviceWorkers: 'block' });

test.afterAll(async ({ request }) => {
	await resetCoach(request);
});

interface Proposed {
	id: string;
	title: string;
	threadId: string;
}

/** Ask `text` in a new conversation, as the composer does: the proposal its turn stored. */
async function propose(request: APIRequestContext, text: string): Promise<Proposed> {
	const turn = await postTurn(request, text);
	expect(turn.status, text).toBe(200);
	const started = turn.events.find((event) => event.type === 'run_started');
	if (started?.type !== 'run_started') throw new Error(`'${text}' started no run`);
	const [row] = await query<Proposed>(
		`select id::text, title, thread_id::text as "threadId" from coach_proposals
		where thread_id = $1 order by created_at desc limit 1`,
		[started.threadId]
	);
	if (!row) throw new Error(`'${text}' proposed nothing`);
	return row;
}

/** The fixture, then the swap and, newer, the next cycle: two conversations, two proposals. */
async function twoProposals(request: APIRequestContext) {
	await seedCoach(request, 'split-squat-week');
	const swap = await propose(request, REPLACE);
	const cycle = await propose(request, NEXT_CYCLE);
	expect(swap.threadId).not.toBe(cycle.threadId);
	return { swap, cycle };
}

/** The proposal's code (loaded on demand) in the build under test, from Vite's manifest. */
function detailChunk(): string {
	const manifest = JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8')) as Record<
		string,
		{ file: string } | undefined
	>;
	const chunk = manifest[DETAIL_SOURCE];
	if (!chunk) throw new Error(`${DETAIL_SOURCE} is not in the build under test`);
	return chunk.file;
}

const stored = (id: string) =>
	query<{ status: string; decisionNote: string | null }>(
		`select status, decision_note as "decisionNote" from coach_proposals where id = $1`,
		[id]
	).then((rows) => rows[0]);

const waiting = (page: Page) => page.getByTestId('inbox-waiting').getByTestId('inbox-row');
const decided = (page: Page) => page.getByTestId('inbox-decided').getByTestId('inbox-row');
const detail = (page: Page) => page.getByTestId('inbox-detail');
/** The proposal's page (v2/19e): its title is the one heading, the line under it its state. */
const title = (page: Page) => detail(page).getByRole('heading', { level: 1 });
const cardState = (page: Page) => detail(page).getByTestId('proposal-state');
const cardButton = (page: Page, name: string) =>
	detail(page).getByTestId('proposal-card').getByRole('button', { name });

/** axe on the page as it is, in the dark and the light theme. */
async function auditThemes(page: Page, label: string) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate((t) => {
			if (t === 'dark') delete document.documentElement.dataset.theme;
			else document.documentElement.dataset.theme = t;
		}, theme);
		await page.waitForTimeout(400); // transitions settle: contrast on final colours
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe, ${label}, ${theme}`).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

test('waiting proposals from two conversations come first; Accept and Reject from a proposal’s page move them under Past proposals, and a reload keeps them', async ({
	page,
	request
}, testInfo) => {
	const errors = trackConsoleErrors(page);
	const { swap, cycle } = await twoProposals(request);

	// The proposals are History's: waiting for the owner, newest first, each with the day proposed.
	await gotoHydrated(page, '/coach/history');
	await expect(
		page.getByTestId('inbox-waiting').getByRole('heading', { level: 2, name: 'Waiting for you' })
	).toBeVisible();
	await expect(waiting(page)).toHaveCount(2);
	await expect(waiting(page).nth(0)).toContainText(cycle.title);
	await expect(waiting(page).nth(1)).toContainText(swap.title);
	await expect(waiting(page).first()).toHaveText(/Today\s*$/);
	await expect(decided(page)).toHaveCount(0);
	await expect(page.getByTestId('inbox-decided')).toHaveCount(0);
	await captureScreen(page, testInfo, 'coach-inbox');
	await auditThemes(page, 'History with proposals');

	// The swap: its conversation, then Accept, by id.
	await waiting(page).nth(1).click();
	await expect(detail(page)).toBeVisible();
	// Its own page: one back link to History, the title as the heading (focused on opening), the
	// kind and day it was proposed under it, then Accept.
	await expect(page.getByTestId('all-proposals')).toBeVisible();
	await expect(page.getByTestId('all-proposals')).toHaveText('History');
	await expect(title(page)).toHaveText(swap.title);
	await expect(title(page)).toBeFocused();
	// Opened by a tap, the title takes focus with no ring: a script's focus after a pointer press
	// does not match :focus-visible (after a key it would, and the ring is drawn).
	expect(await title(page).evaluate((el) => el.matches(':focus-visible'))).toBe(false);
	await expect(cardState(page)).toHaveText(/ · proposed \w{3} \d{1,2} \w{3}$/);
	await expect(detail(page).getByTestId('diff-rows').getByRole('rowheader').first()).toBeVisible();
	await expect(detail(page).getByTestId('open-conversation')).toHaveAttribute(
		'href',
		`/coach/${swap.threadId}`
	);
	await expect(cardButton(page, 'Accept')).toBeEnabled();
	await captureScreen(page, testInfo, 'coach-inbox-detail');
	await auditThemes(page, 'detail');
	await cardButton(page, 'Accept').click();
	await expect(cardState(page)).toContainText('Your plan is now version 2.');
	await expect(cardState(page)).toBeFocused();
	await expect(detail(page).getByTestId('proposal-version')).toHaveAttribute(
		'href',
		'/train/history/2'
	);
	await expect.poll(async () => (await stored(swap.id))?.status).toBe('applied');

	await page.getByTestId('all-proposals').click();
	await expect(page).toHaveURL(/\/coach\/history$/);
	await expect(waiting(page)).toHaveCount(1);
	await expect(waiting(page).first()).toContainText(cycle.title);
	await expect(decided(page)).toHaveCount(1);
	await expect(decided(page).first()).toContainText(swap.title);
	await expect(decided(page).first()).toHaveText(/Accepted\s*$/);

	// The next cycle, from the other conversation: Reject, with a reason.
	await waiting(page).first().click();
	await expect(detail(page).getByTestId('open-conversation')).toHaveAttribute(
		'href',
		`/coach/${cycle.threadId}`
	);
	await cardButton(page, 'Not now').click();
	const sheet = page.getByRole('dialog', { name: 'Not now' });
	await sheet.getByRole('textbox', { name: /^What should change\?/ }).fill(REASON);
	await sheet.getByRole('button', { name: 'Keep my plan' }).click();
	await expect(sheet).toBeHidden();
	await expect(cardState(page)).toContainText('Your plan stayed as it was.');
	await expect(detail(page).getByTestId('decision-note')).toContainText(REASON);
	expect(await stored(cycle.id)).toEqual({ status: 'rejected', decisionNote: REASON });

	await page.reload();
	await expect(cardState(page)).toHaveText(
		/^Not now, on \w{3} \d{1,2} \w{3}\. Your plan stayed as it was\.$/
	);
	await expect(detail(page).getByTestId('decision-note')).toContainText('Your reason');
	await expect(detail(page).getByTestId('decision-note')).toContainText(REASON);
	// What it would have changed is a row that opens in place (a native <details>).
	const changes = detail(page).getByTestId('proposal-changes');
	await expect(changes.locator('summary')).toHaveText('What it would have changed');
	await expect(changes.getByTestId('proposal-impact')).toBeHidden();
	await expect(detail(page).getByTestId('open-conversation')).toBeVisible();
	await captureScreen(page, testInfo, 'coach-inbox-detail-rejected');
	await auditThemes(page, 'rejected detail');
	await changes.locator('summary').click();
	await expect(changes.getByTestId('proposal-impact')).toBeVisible();

	await page.getByTestId('all-proposals').click();
	await expect(page.getByTestId('inbox-waiting')).toHaveCount(0);
	await expect(decided(page)).toHaveCount(2);
	await expect(decided(page).nth(0)).toHaveText(/Not now\s*$/);
	await expect(decided(page).nth(1)).toHaveText(/Accepted\s*$/);
	expect(errors).toEqual([]);
});

test('a decision that lands leaves focus where the owner moved it, and from the keyboard the line shows its focus ring', async ({
	page,
	request
}) => {
	const { swap, cycle } = await twoProposals(request);

	// The next cycle first: accepted, it waits for its review and makes no version, so the swap,
	// proposed against the same version, still applies after it (accepted first, the swap would
	// make version 2 and the next cycle would no longer apply).
	// From the keyboard, the line that takes focus draws the ring around its words.
	await gotoHydrated(page, `/coach/proposals/${cycle.id}`);
	const accept = cardButton(page, 'Accept');
	for (let i = 0; i < 40 && !(await accept.evaluate((el) => el === document.activeElement)); i++)
		await page.keyboard.press('Tab');
	await expect(accept).toBeFocused();
	await page.keyboard.press('Enter');
	await expect(cardState(page)).toContainText('It waits for your cycle review.');
	await expect(cardState(page)).toBeFocused();
	expect(
		await cardState(page).evaluate((el) =>
			el.matches(':focus-visible') ? getComputedStyle(el).outlineStyle : 'no :focus-visible'
		)
	).toBe('solid');
	await expect.poll(async () => (await stored(cycle.id))?.status).toBe('accepted');

	// Accept on its way, and focus moved to the back link meanwhile: the answer does not take it.
	let release!: () => void;
	const held = new Promise<void>((done) => (release = done));
	await page.route(`**/api/coach/proposals/${swap.id}`, async (route) => {
		await held;
		await route.continue();
	});
	await gotoHydrated(page, `/coach/proposals/${swap.id}`);
	await cardButton(page, 'Accept').click();
	const back = page.getByTestId('all-proposals');
	await back.focus();
	release();
	await expect(cardState(page)).toContainText('Your plan is now version 2.');
	await expect(back).toBeFocused();
	await page.unroute(`**/api/coach/proposals/${swap.id}`);
});

test('the old list and its filter land on History, which holds every proposal', async ({
	page,
	request
}) => {
	const { swap } = await twoProposals(request);
	for (const path of [
		'/coach/proposals',
		'/coach/proposals?show=decided',
		'/coach/proposals?show=waiting'
	]) {
		await gotoHydrated(page, path);
		await expect(page).toHaveURL(/\/coach\/history$/);
		await expect(waiting(page)).toHaveCount(2);
		await expect(waiting(page).nth(1)).toContainText(swap.title);
	}
	// A proposal's page keeps its address, and the old filter does nothing to it.
	await gotoHydrated(page, `/coach/proposals/${swap.id}?show=decided`);
	await expect(detail(page)).toBeVisible();
	await expect(title(page)).toHaveText(swap.title);
	await expect(page.getByTestId('all-proposals')).toHaveAttribute('href', '/coach/history');
});

test('Past proposals shows the newest five; Show older is busy, says so when it fails, and is its own retry', async ({
	page,
	request
}) => {
	const { swap } = await twoProposals(request);
	// Six decided ones, as copies of the swap a minute apart (Past 1 the newest), beside the two waiting.
	const ids: string[] = [];
	for (let n = 1; n <= 6; n++) {
		const [copy] = await query<{ id: string }>(
			`insert into coach_proposals
			select (jsonb_populate_record(null::coach_proposals, to_jsonb(p) || jsonb_build_object(
				'id', gen_random_uuid(), 'title', $2::text, 'revision_of', null,
				'created_at', now() - ($3::int * interval '1 minute'), 'updated_at', now()))).*
			from coach_proposals p where p.id = $1::uuid
			returning id::text`,
			[swap.id, `Past ${n}`, n]
		);
		ids.push(copy!.id);
	}
	await query(
		`update coach_proposals set status = 'rejected', closed_at = now() where id = any($1::uuid[])`,
		[ids]
	);

	await gotoHydrated(page, '/coach/history');
	await expect(waiting(page)).toHaveCount(2);
	await expect(decided(page)).toHaveCount(5);
	await expect(decided(page).first()).toContainText('Past 1');
	await expect(decided(page).first()).toHaveText(/Not now\s*$/);
	await expect(decided(page).last()).toContainText('Past 5');
	const older = page.getByTestId('past-older');
	await expect(older).toHaveText('Show older');
	// Conversations has its own control: there is none there, only the one for proposals.
	await expect(page.getByTestId('show-older')).toHaveCount(0);

	const isPast = (url: URL) =>
		url.pathname === '/coach/history/__data.json' && url.searchParams.has('past');
	await page.route(
		isPast,
		(route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
		{ times: 1 }
	);
	await older.click();
	const failed = page.getByTestId('past-older-failed');
	await expect(failed).toHaveText('Couldn’t load your proposals.');
	await expect(failed).toHaveAttribute('role', 'alert');
	await expect(failed.getByRole('button')).toHaveCount(0);
	await expect(decided(page)).toHaveCount(5);

	// Show older is the retry: busy while it loads, its words unchanged, one quiet status line.
	let release!: () => void;
	const held = new Promise<void>((done) => (release = done));
	await page.route(isPast, async (route) => {
		await held;
		await route.continue();
	});
	await older.click();
	await expect(older).toHaveAttribute('aria-busy', 'true');
	await expect(older).toHaveText('Show older');
	await expect(page.getByRole('status').filter({ hasText: 'Loading older proposals' })).toHaveCount(
		1
	);
	release();
	await expect(decided(page)).toHaveCount(6);
	await expect(decided(page).last()).toContainText('Past 6');
	await expect(failed).toHaveCount(0);
	await expect(older).toHaveCount(0);
	// The last page took the button and its focus: focus is on the first new row.
	await expect(decided(page).nth(5)).toBeFocused();
	await expectNoSideScroll(page);
});

test('a fresh owner’s History has no proposal group, and says so only in its empty conversations line', async ({
	page,
	request
}, testInfo) => {
	await resetCoach(request);
	await gotoHydrated(page, '/coach/history');
	await expect(page.getByTestId('coach-empty')).toContainText('No conversations yet');
	await expect(page.getByTestId('inbox-waiting')).toHaveCount(0);
	await expect(page.getByTestId('inbox-decided')).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 2, name: 'Waiting for you' })).toHaveCount(0);
	await expect(page.getByRole('heading', { level: 2, name: 'Past proposals' })).toHaveCount(0);
	await captureScreen(page, testInfo, 'coach-inbox-empty');
	await auditThemes(page, 'empty History');
});

test('Ask for changes opens the conversation the proposal came from, with its sheet', async ({
	page,
	request
}) => {
	const { swap } = await twoProposals(request);
	// Opened from that conversation (its link adds ?from=chat), the page's one back link leads
	// there, the same in the server's HTML as once it has started, and the page does not offer
	// the conversation again.
	const fromChat = `/coach/proposals/${swap.id}?from=chat`;
	expect(await (await page.request.get(fromChat)).text()).toMatch(
		new RegExp(`<a[^>]*href="/coach/${swap.threadId}"[^>]*data-testid="back-to-coach"`)
	);
	await gotoHydrated(page, fromChat);
	const back = page.getByTestId('back-to-coach');
	await expect(back).toHaveText('Coach');
	await expect(back).toHaveAttribute('href', `/coach/${swap.threadId}`);
	await expect(page.getByTestId('all-proposals')).toHaveCount(0);
	await expect(detail(page).getByTestId('open-conversation')).toHaveCount(0);
	// The card offers no Ask for changes of its own: Not now's sheet asks for a new version, with
	// the words typed there, in the conversation it came from, where the coach can be asked.
	await expect(cardButton(page, 'Ask for changes')).toHaveCount(0);
	await cardButton(page, 'Not now').click();
	const here = page.getByRole('dialog', { name: 'Not now' });
	const newVersion = here.getByRole('button', { name: 'Ask for a new version' });
	await expect(newVersion).toBeDisabled();
	await here.getByRole('textbox', { name: /^What should change\?/ }).fill(ONLY_THIS_WEEK);
	await newVersion.click();
	await expect(page).toHaveURL(new RegExp(`/coach/${swap.threadId}`));
	const there = page.getByRole('dialog', { name: 'Not now' });
	await expect(there).toBeVisible();
	await expect(there.getByRole('textbox', { name: /^What should change\?/ })).toHaveValue(
		ONLY_THIS_WEEK
	);
	await page.keyboard.press('Escape');
	expect((await stored(swap.id))?.status).toBe('proposed');
});

test('an unknown or malformed proposal is the 404 page', async ({ page }) => {
	for (const path of [`/coach/proposals/${crypto.randomUUID()}`, '/coach/proposals/nope']) {
		const response = await page.goto(path);
		expect(response?.status(), path).toBe(404);
		await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible();
	}
});

test('the proposal’s code failing to load says so, and its Try again opens the proposal', async ({
	page,
	request
}, testInfo) => {
	const { cycle } = await twoProposals(request);
	await gotoHydrated(page, '/coach/history');
	const chunk = `**/${detailChunk()}`;
	await page.route(chunk, (route) => route.abort());

	await waiting(page).first().click();
	const failed = page.getByTestId('detail-failed');
	await expect(failed).toContainText('Couldn’t load this proposal');
	await expect(detail(page)).toHaveCount(0);
	await captureScreen(page, testInfo, 'coach-inbox-detail-failed');
	await auditThemes(page, 'detail failed');

	// In place on WebKit; on Chromium, which keeps the failed fetch, through a reload of the
	// proposal's page.
	await page.unroute(chunk);
	await failed.getByRole('button', { name: 'Try again' }).click();
	await expect(title(page)).toHaveText(cycle.title);
	await expect(page.getByTestId('detail-failed')).toHaveCount(0);
	await expect(page).toHaveURL(new RegExp(`/coach/proposals/${cycle.id}$`));
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('the list sits beside the proposal, which keeps the readable column, with hover and focus', async ({
		page,
		request
	}, testInfo) => {
		const { swap, cycle } = await twoProposals(request);
		await gotoHydrated(page, `/coach/proposals/${swap.id}`);
		await expectMainCentred(page, await tokenPx(page, '--content-wide'));
		await expectNoSideScroll(page);
		await expect(page.getByTestId('inbox')).toHaveAttribute('data-layout', 'split');

		const list = await boxOf(page.getByRole('region', { name: 'Proposals' }));
		const pane = await boxOf(page.getByTestId('inbox-pane'));
		expect(Math.abs(list.width - (await tokenPx(page, '--content-list')))).toBeLessThanOrEqual(1);
		expect(Math.abs(pane.width - (await tokenPx(page, '--content-readable')))).toBeLessThanOrEqual(
			1
		);
		expect(pane.x).toBeGreaterThan(list.x + list.width);
		expect(Math.abs(pane.y - list.y)).toBeLessThanOrEqual(1);
		await expect(waiting(page).nth(1)).toHaveAttribute('aria-current', 'page');
		await expect(page.getByTestId('all-proposals')).toBeHidden();

		// The other proposal's data is held from before its row is hovered: the body preloads a
		// link's data once the pointer rests on it for 20 ms (data-sveltekit-preload-data="hover",
		// src/app.html), and Enter then opens it from that preload without a request of its own.
		// Held only from the Enter, the open finished at once whenever the hover had preloaded it.
		let release!: () => void;
		const held = new Promise<void>((done) => (release = done));
		await page.route(`**/coach/proposals/${cycle.id}/__data.json*`, async (route) => {
			await held;
			await route.continue();
		});

		const row = waiting(page).first();
		const border = () => row.evaluate((el) => getComputedStyle(el).borderColor);
		const resting = await border();
		await row.hover();
		await expect.poll(border).not.toBe(resting);
		await page.mouse.move(720, 880);

		for (let i = 0; i < 30 && !(await row.evaluate((a) => a === document.activeElement)); i++) {
			await page.keyboard.press('Tab');
		}
		await expect(row).toBeFocused();
		expect(await row.evaluate((a) => a.matches(':focus-visible'))).toBe(true);
		expect(await row.evaluate((a) => getComputedStyle(a).outlineStyle)).toBe('solid');
		await captureScreen(page, testInfo, 'coach-inbox-desktop');
		await auditThemes(page, 'desktop');

		// Opening the other proposal: the one shown stays, dimmed and busy, until it renders.
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('inbox-pane')).toHaveAttribute('aria-busy', 'true');
		await expect(row).toHaveAttribute('aria-busy', 'true');
		await page.waitForFunction(() => document.fonts.status === 'loaded');
		await page.screenshot({
			path: `test-results/screens/${testInfo.project.name}/coach-inbox-opening-desktop.png`,
			animations: 'disabled'
		});
		release();
		await expect(title(page)).toHaveText(cycle.title);
		await expect(page.getByTestId('inbox-pane')).not.toHaveAttribute('aria-busy');
		await expect(row).toHaveAttribute('aria-current', 'page');
		await expect(row).toBeFocused();
	});

	// The plan's 'a 500 → Retry recovers', as the server answers it: a failed database read is
	// recorded as a 500 (app_errors) but answered with the load's soft failure, never an HTTP 500
	// (inbox.server.ts), so this sends that: a 200 whose page data is
	// { canAsk, state: 'failed', filter } (devalue's flattened form).
	test('a load that fails shows Couldn’t load your proposals, and Try again loads them', async ({
		page,
		request
	}, testInfo) => {
		const { swap, cycle } = await twoProposals(request);
		await gotoHydrated(page, `/coach/proposals/${swap.id}`);
		await page.route(
			`**/coach/proposals/${cycle.id}/__data.json*`,
			async (route) => {
				const response = await route.fetch();
				const body = (await response.json()) as { nodes: { data: unknown }[] };
				body.nodes.at(-1)!.data = [{ canAsk: 1, state: 2, filter: 3 }, true, 'failed', 'all'];
				await route.fulfill({ response, json: body });
			},
			{ times: 1 }
		);
		await waiting(page).first().click();
		const failed = page.getByTestId('inbox-failed');
		await expect(failed).toContainText('Couldn’t load your proposals');
		await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-inbox-failed-desktop');
		await auditThemes(page, 'failed');

		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(title(page)).toHaveText(cycle.title);
		await expect(failed).toHaveCount(0);
	});
});
