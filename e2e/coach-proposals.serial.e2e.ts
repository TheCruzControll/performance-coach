/**
 * Proposal cards in the conversation (src/lib/ui/coach/ProposalCard.svelte and DiffRows.svelte,
 * shown by src/routes/(app)/coach/[[thread]]/Thread.svelte): a change the coach proposes appears
 * inline after its answer as its rows (one Now/After table) and one Accept (v2/19f); 'Why, and
 * what stays the same' opens its page, where the why and the impact on the week are. Nothing
 * changes until Accept, which applies the stored proposal by id and says 'Done. Applied as version
 * 2.' with 'See it in your plan', that version in Train, where the decision keeps the coach's why;
 * a reload keeps the applied card. A double tap applies it once, a modified request still applies
 * only what was stored, and a proposal the owner's own edit overtook no longer applies instead.
 * With two open proposals only the newest's Accept is amber. The card's code loads with the first
 * card; a failed fetch is the chunk-failed failure, whose Try again shows the card. The
 * conversation says things once: titled by the proposal, the answer's note a footnote under the
 * card, no recommendation repeating it, and 'Nothing changes until you accept' only as Accept's
 * description, not drawn. A next cycle's pitch says what its card doesn't (the current program
 * stays), so it stays.
 * From 1024 px (v2/19g) the proposal is one row in the column, which opens nothing by itself; Tab
 * and Enter open it in the 496 px panel at the window's right, its card under the title with
 * 'Nothing changes until you accept.' drawn and Accept and Not now in a 260 px column; the decision
 * lands in the panel, the row says it, and Escape gives focus back to the row. Below 1024 px the
 * card shows and the row does not; a window resized across 1024 px with Accept on its way keeps
 * the panel and sends Accept once. An Accept that fails in the panel is said once there, narrowed
 * or not, and its Try again keeps focus; one that fails after the panel has closed makes the row
 * say 'Didn’t save', once, and the row opens the panel on its Try again. A superseded proposal's
 * row says so; the panel opened again on a decided proposal keeps focus on itself, and closed in
 * a narrowed window gives focus to the card. The panel's Accept is amber for the newest open
 * proposal only.
 *
 * Not here: a proposal whose answer was stored as failed is still shown, in its place after that
 * answer's ending and counted for the amber Accept, which Thread's render.test.ts and
 * thread-order.test.ts prove at unit level; no fault this spec can set stores such an answer.
 *
 * The split-squat-week fixture plans Bulgarian split squats; 'I hate Bulgarian split squats, so
 * replace them' records the dislike and proposes swapping them for their best alternative.
 * Serial: the coach and program rows are the one owner's (e2e/coach-support.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { addDays } from '../src/lib/domain/calendar';
import {
	COACH_TZ,
	openThread,
	postTurn,
	query,
	resetCoach,
	seedCoach,
	type SeededCoach
} from './coach-support';
import {
	BELOW_DESKTOP_WIDTH,
	boxOf,
	DESKTOP,
	expectMainCentred,
	expectNoSideScroll,
	tokenPx
} from './desktop';
import { captureScreen, gotoHydrated, SAME_ORIGIN, trackConsoleErrors } from './support';

const CLIENT = path.resolve(import.meta.dirname, '../.svelte-kit/output/client');
const CARD_SOURCE = 'src/lib/ui/coach/ProposalCard.svelte';
/** The desk's panel (v2/19g), loaded with the card. */
const PANEL_SOURCE = 'src/lib/ui/coach/ProposalPanel.svelte';
const ACCEPT_API = '**/api/coach/proposals/*';
const REPLACE = 'I hate Bulgarian split squats, so replace them';
const DID_NOT_SAVE = 'That didn’t save, so nothing has changed.';

test.use({ timezoneId: COACH_TZ });
// page.route never sees a request from a page the service worker controls on WebKit.
test.use({ serviceWorkers: 'block' });

let seeded: SeededCoach;
test.beforeEach(async ({ request }) => {
	seeded = await seedCoach(request, 'split-squat-week');
});

test.afterAll(async ({ request }) => {
	await resetCoach(request);
});

/** The card's chunk (or `source`'s) in the build under test, from Vite's manifest. */
function cardChunk(source = CARD_SOURCE): string {
	const manifest = JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8')) as Record<
		string,
		{ file: string } | undefined
	>;
	const chunk = manifest[source];
	if (!chunk) throw new Error(`${source} is not in the build under test`);
	return chunk.file;
}

const composer = (page: Page) => page.getByRole('form', { name: 'Message your coach' });
const card = (page: Page) => page.getByTestId('proposal-card');
const accept = (page: Page) => card(page).getByRole('button', { name: 'Accept' });
/** After a decision the card is one sentence, which takes focus (spec 7.3). */
const outcome = (page: Page) => card(page).getByTestId('proposal-state').locator('p.said');

interface StoredProposal {
	id: string;
	title: string;
	rationale: string;
	status: string;
	payload: unknown;
}

/** The owner's proposals, oldest first, as stored. */
const proposals = () =>
	query<StoredProposal>(
		`select id::text, title, rationale, status, payload from coach_proposals order by created_at`
	);

/** How many versions the fixture's program has. */
async function versions(): Promise<number> {
	const [row] = await query<{ n: number }>(
		`select count(*)::int as n from program_versions where program_id = $1`,
		[seeded.programId]
	);
	return row!.n;
}

/** Ask for the swap as the composer would, and open the conversation it started. */
async function proposed(page: Page, request: APIRequestContext) {
	const turn = await postTurn(request, REPLACE);
	expect(turn.status).toBe(200);
	const started = turn.events.find((event) => event.type === 'run_started');
	expect(turn.events.some((event) => event.type === 'proposal')).toBe(true);
	if (started?.type !== 'run_started') throw new Error('the turn started');
	await openThread(page, started.threadId);
	return started.threadId;
}

/** An owner edit through Train's own action: a session next week moves a day, as version 2. */
async function ownerMove(request: APIRequestContext) {
	const nextWeek = addDays(seeded.weekStart, 7);
	const [session] = await query<{ lineage: string; day: string; version: number }>(
		`select ps.lineage_id::text as lineage, ps.scheduled_on::text as day, pv.number as version
		from programs p
		join program_versions pv on pv.id = p.current_version_id
		join program_version_weeks pvw on pvw.version_id = pv.id
		join planned_sessions ps on ps.week_id = pvw.week_id
		where p.id = $1 and ps.status = 'planned' and ps.scheduled_on >= $2
		order by ps.scheduled_on limit 1`,
		[seeded.programId, nextWeek]
	);
	expect(session, 'the fixture plans next week').toBeDefined();
	const toDate = addDays(session!.day, session!.day < addDays(nextWeek, 6) ? 1 : -1);
	const response = await request.post(`/train/session/${session!.lineage}?/move`, {
		headers: { ...SAME_ORIGIN, accept: 'application/json', 'x-sveltekit-action': 'true' },
		multipart: {
			payload: JSON.stringify({ sessionLineage: session!.lineage, toDate, version: 1 })
		}
	});
	expect(await response.json()).toMatchObject({ type: 'success' });
}

/**
 * The name of the conversation is the screen's one heading (TopLine's h1, the top line that the
 * thread's article is labelled by), not an h2 in the thread: 19a removed the thread's own heading.
 */
const conversationName = (page: Page) =>
	page.getByTestId('coach-screen').getByRole('heading', { level: 1 });

/**
 * The thread says things once: by its outcome, the note as a footnote, and 'nothing changes'
 * once, as Accept's description, which the screen does not draw (v2/19f).
 */
async function expectSaidOnce(page: Page, title: string) {
	const thread = page.getByTestId('thread');
	await expect(conversationName(page)).toHaveText(title);
	await expect(thread.getByTestId('answer-footnote')).toHaveText(
		/Noted that you dislike Bulgarian split squats\./
	);
	await expect(thread.getByTestId('answer-block')).toHaveCount(0);
	// What the screen shows, and what a screen reader is told.
	const said = (drawn: boolean) =>
		thread.evaluate((el, drawn) => {
			const copy = el.cloneNode(true) as HTMLElement;
			if (drawn) for (const hidden of copy.querySelectorAll('.visually-hidden')) hidden.remove();
			return copy.textContent ?? '';
		}, drawn);
	await expect
		.poll(async () => (await said(false)).match(/nothing changes until/gi)?.length)
		.toBe(1);
	expect((await said(true)).match(/nothing changes until/gi)).toBeNull();
	await expect(accept(page)).toHaveAccessibleDescription('Nothing changes until you accept.');
	expect(await said(true)).not.toMatch(/Recommendation/);
}

/** axe on the page as it is, in the dark and the light theme. */
async function auditThemes(page: Page, state: string) {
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
		expect(found, `axe, ${state}, ${theme}`).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

test('a proposed change shows inline with what changes, why and its impact; Accept applies it as version 2, which Train shows with the why, and a reload keeps it', async ({
	page
}, testInfo) => {
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/coach');
	await composer(page).getByRole('textbox', { name: 'Message' }).fill(REPLACE);
	await composer(page).getByRole('button', { name: 'Send' }).click();
	await expect(page).toHaveURL(/\/coach\/[0-9a-f-]{36}$/);

	// After the answer that proposed it, read from what was stored.
	await expect(card(page)).toBeVisible({ timeout: 20_000 });
	const [stored] = await proposals();
	expect(stored).toMatchObject({ status: 'proposed' });
	// The title names the card for a screen reader; the coach's sentence before it says it.
	await expect(card(page).getByRole('heading', { level: 3 })).toHaveText(stored!.title);
	await expect(card(page)).toHaveAccessibleName(stored!.title);
	const row = card(page).getByTestId('diff-row');
	await expect(row).toHaveCount(1);
	await expect(row).toContainText('Bulgarian split squat');
	// One table (DiffRows, v2/19e): the row's header, then what it was under Now and After.
	await expect(row.getByRole('rowheader')).toHaveText(/\S/);
	await expect(row.getByRole('cell').first()).toContainText('Bulgarian split squat');
	await expect(row.getByRole('cell').last()).toHaveText(/\S/);
	// Why and the impact are on its page now; the card has no box of sections and no Reject.
	await expect(card(page).getByTestId('proposal-why')).toHaveCount(0);
	await expect(card(page).getByTestId('proposal-impact')).toHaveCount(0);
	await expect(card(page).getByRole('button', { name: 'Reject' })).toHaveCount(0);
	await expect(card(page).getByRole('button', { name: 'Ask for changes' })).toHaveCount(0);
	await expect(card(page).getByRole('button', { name: 'Not now' })).toBeEnabled();
	await expect(accept(page)).toHaveAttribute('data-variant', 'primary');
	await expectSaidOnce(page, stored!.title);
	expect(await versions()).toBe(1);
	await captureScreen(page, testInfo, 'coach-proposal-card');
	await auditThemes(page, 'proposed');

	// 'Why, and what stays the same' opens its page, whose one back link returns here.
	const thread = page.url();
	await card(page).getByRole('link', { name: 'Why, and what stays the same' }).click();
	await expect(page).toHaveURL(new RegExp(`/coach/proposals/${stored!.id}\\?from=chat$`));
	const detail = page.getByTestId('inbox-detail');
	await expect(detail.getByTestId('proposal-why')).toHaveText(stored!.rationale);
	await expect(detail.getByTestId('proposal-impact')).toBeVisible();
	await page.getByTestId('back-to-coach').click();
	await expect(page).toHaveURL(thread);
	await expect(accept(page)).toBeEnabled();

	await accept(page).click();
	const state = card(page).getByTestId('proposal-state');
	await expect(state).toContainText('Done. Applied as version 2.');
	await expect(accept(page)).toHaveCount(0);
	// The button pressed is gone: focus is on the sentence that says where it left the proposal.
	await expect(outcome(page)).toBeFocused();
	await expect(card(page).getByRole('link', { name: 'See it in your plan' })).toBeVisible();
	expect(await versions()).toBe(2);
	expect((await proposals())[0]).toMatchObject({ id: stored!.id, status: 'applied' });
	await captureScreen(page, testInfo, 'coach-proposal-applied');
	await auditThemes(page, 'applied');

	await page.reload();
	await expect(card(page).getByTestId('proposal-state')).toContainText(
		'Done. Applied as version 2.'
	);
	await expect(conversationName(page)).toHaveText(stored!.title);
	await expect(page.getByTestId('answer-footnote')).toHaveCount(1);
	await expect(page.getByTestId('answer-block')).toHaveCount(0);

	await card(page).getByRole('link', { name: 'See it in your plan' }).click();
	await expect(page).toHaveURL(/\/train\/history\/2$/);
	await expect(page.getByTestId('current-version')).toBeVisible();
	await expect(page.getByTestId('version-changes')).toContainText(stored!.rationale);
	expect(errors).toEqual([]);
});

test('a double tap applies it once, and a modified request still applies only the stored proposal', async ({
	page,
	request
}) => {
	await proposed(page, request);
	const [stored] = await proposals();
	const posted: unknown[] = [];
	// What a tampered client might send: another payload, title, status and owner.
	await page.route(ACCEPT_API, async (route) => {
		const body = JSON.parse(route.request().postData() ?? '{}') as Record<string, unknown>;
		posted.push(body);
		await route.continue({
			postData: JSON.stringify({
				...body,
				payload: { ops: [] },
				title: 'Something else',
				status: 'rejected',
				ownerId: crypto.randomUUID()
			})
		});
	});

	await accept(page).dblclick();
	await expect(card(page).getByTestId('proposal-state')).toContainText(
		'Done. Applied as version 2.'
	);
	expect(posted, 'one Accept, by id').toEqual([{ action: 'accept' }]);
	expect(await versions()).toBe(2);
	const [after] = await proposals();
	expect(after).toEqual({ ...stored, status: 'applied' });

	// The same Accept again, from anywhere, answers the stored result and writes nothing.
	const again = await request.post(`/api/coach/proposals/${stored!.id}`, {
		headers: SAME_ORIGIN,
		data: { action: 'accept' }
	});
	expect(again.status()).toBe(200);
	expect(await again.json()).toMatchObject({ changed: false, proposal: { status: 'applied' } });
	expect(await versions()).toBe(2);
});

test('an owner edit since it was proposed supersedes it: Accept says why, and applies nothing', async ({
	page,
	request
}, testInfo) => {
	await proposed(page, request);
	await ownerMove(request);
	expect(await versions()).toBe(2);

	await accept(page).click();
	const state = card(page).getByTestId('proposal-state');
	// Refused on the server, and said in the conversation: it no longer applies, and why.
	await expect(state).toContainText(
		'This no longer applies. The program changed since it was proposed.'
	);
	await expect(accept(page)).toHaveCount(0);
	await expect(outcome(page)).toBeFocused();
	// Its page, where Why is kept (and a stale re-plan's Propose again).
	await expect(card(page).getByRole('link', { name: 'See why' })).toHaveAttribute(
		'href',
		/\/coach\/proposals\/[0-9a-f-]{36}\?from=chat$/
	);
	expect(await versions()).toBe(2);
	expect((await proposals())[0]!.status).toBe('superseded');
	await captureScreen(page, testInfo, 'coach-proposal-superseded');
	await auditThemes(page, 'superseded');

	await page.reload();
	await expect(card(page).getByTestId('proposal-state')).toContainText('This no longer applies');
});

test('a next-cycle proposal keeps its pitch, which says the current program doesn’t change', async ({
	page,
	request
}) => {
	const turn = await postTurn(request, 'Plan my next cycle');
	expect(turn.status).toBe(200);
	const started = turn.events.find((event) => event.type === 'run_started');
	expect(turn.events.some((event) => event.type === 'proposal')).toBe(true);
	if (started?.type !== 'run_started') throw new Error('the turn started');
	await openThread(page, started.threadId);

	await expect(card(page)).toBeVisible({ timeout: 20_000 });
	await expect(accept(page)).toHaveAccessibleDescription('Nothing changes until you accept.');
	// The card doesn’t say Accept leaves the current program alone; the pitch does, so it stays.
	const pitch = page.getByTestId('thread').getByTestId('answer-block');
	await expect(pitch).toHaveCount(1);
	await expect(pitch).toContainText('your current program doesn’t change');
});

test('a name the owner gives the conversation shows over its proposal’s title, and a reload keeps it', async ({
	page,
	request
}) => {
	await proposed(page, request);
	const [stored] = await proposals();
	// Named for its outcome until the owner names it (v2/20d).
	await expect(card(page)).toBeVisible({ timeout: 20_000 });
	await expect(conversationName(page)).toHaveText(stored!.title);
	await page.getByTestId('thread-name').click();
	await page.getByTestId('manage-sheet').getByTestId('rename-thread').click();
	const sheet = page.getByTestId('rename-sheet');
	await expect(sheet.getByRole('textbox', { name: 'Name' })).toHaveValue(stored!.title);
	await sheet.getByRole('textbox', { name: 'Name' }).fill('Split squat swap');
	await sheet.getByRole('button', { name: 'Save', exact: true }).click();
	await expect(sheet).toBeHidden();
	await expect(conversationName(page)).toHaveText('Split squat swap');
	await expect(card(page)).toBeVisible();
	await page.reload();
	await expect(conversationName(page)).toHaveText('Split squat swap');
	await expect(card(page)).toBeVisible();
});

test('with two open proposals, only the newest’s Accept is amber; decided, the older one’s is', async ({
	page,
	request
}, testInfo) => {
	const threadId = await proposed(page, request);
	const next = await postTurn(request, 'Plan my next cycle', threadId);
	expect(next.status).toBe(200);
	expect(next.events.some((event) => event.type === 'proposal')).toBe(true);
	await openThread(page, threadId);

	await expect(card(page)).toHaveCount(2, { timeout: 20_000 });
	const [older, newer] = [card(page).first(), card(page).last()];
	const amber = page.locator('[data-testid="proposal-accept"][data-variant="primary"]');
	// One filled button on the screen: the newest open proposal's. The older one still accepts.
	await expect(amber).toHaveCount(1);
	await expect(newer.getByTestId('proposal-accept')).toHaveAttribute('data-variant', 'primary');
	await expect(older.getByTestId('proposal-accept')).toHaveAttribute('data-variant', 'secondary');
	await expect(older.getByTestId('proposal-accept')).toBeEnabled();
	await captureScreen(page, testInfo, 'coach-proposal-two-open');
	await auditThemes(page, 'two open');

	await newer.getByTestId('proposal-accept').click();
	await expect(newer.getByTestId('proposal-state')).toContainText(
		'Accepted. Waits for your cycle review.'
	);
	await expect(older.getByTestId('proposal-accept')).toHaveAttribute('data-variant', 'primary');
	await expect(amber).toHaveCount(1);
	expect(await versions()).toBe(1);
});

test('the card’s code failing to load is the chunk-failed notice, whose Retry shows the card', async ({
	page,
	request
}) => {
	const turn = await postTurn(request, REPLACE);
	const started = turn.events.find((event) => event.type === 'run_started');
	if (started?.type !== 'run_started') throw new Error('the turn started');
	const chunk = `**/${cardChunk()}`;
	await page.route(chunk, (route) => route.abort());
	await openThread(page, started.threadId);
	// Fetched as a module, never as a modulepreload, which WebKit would never fetch again; so is
	// the desk's panel, which comes with it.
	await expect(page.locator(`link[rel="modulepreload"][href$="/${cardChunk()}"]`)).toHaveCount(0);
	await expect(
		page.locator(`link[rel="modulepreload"][href$="/${cardChunk(PANEL_SOURCE)}"]`)
	).toHaveCount(0);

	// A failure in its shape (v2/19d): a red line, announced at once, with Try again as its row.
	const failed = page.getByTestId('proposal-failed');
	await expect(failed).toContainText('Couldn’t load this part of the coach.');
	await expect(failed).toHaveAttribute('data-shape', 'failed');
	await expect(failed).toHaveAttribute('role', 'alert');
	await expect(card(page)).toHaveCount(0);

	// In place on WebKit; on Chromium, which keeps the failed fetch, through a reload of the
	// conversation.
	await page.unroute(chunk);
	await failed.getByRole('button', { name: 'Try again' }).click();
	await expect(card(page)).toBeVisible();
	await expect(accept(page)).toBeEnabled();
	await expect(page.getByTestId('proposal-failed')).toHaveCount(0);
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	/** From 1024 px the proposal is a row in the conversation (v2/19g, spec 9.2). */
	const row = (page: Page) => page.getByTestId('proposal-row');
	/** The panel the row opens, named by the proposal's title. */
	const panel = (page: Page) => page.getByTestId('proposal-panel');
	const panelCard = (page: Page) => panel(page).getByTestId('proposal-card');
	/** The row's name: the proposal's title, then the word for where it stands. */
	const rowName = (title: string, word: string) =>
		new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s+${word}$`);

	/** The panel, opened and done moving: the box it draws at the window's right. */
	async function panelBox(page: Page) {
		await expect(panel(page)).toHaveClass(/\bvisible\b/);
		const sheet = panel(page).locator('.sheet').first();
		await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
		return boxOf(sheet);
	}

	/** The row focused, then Enter: the panel opens, and gives focus back to that row. */
	async function openFromRow(page: Page, which = row(page)) {
		await which.focus();
		await page.keyboard.press('Enter');
		return panelBox(page);
	}

	/**
	 * How many alerts with these words a screen reader can reach: drawn, and inside the sheet on
	 * top while one is open (the page behind a modal sheet is inert). sheet-alert.ts's copies count.
	 */
	const heard = (page: Page, words: string) =>
		page.evaluate((said) => {
			const open = document.querySelectorAll('dialog[open]');
			const top = open[open.length - 1];
			return [...document.querySelectorAll('[role="alert"]')].filter(
				(el) =>
					(el.textContent ?? '').includes(said) &&
					el.getClientRects().length > 0 &&
					(!top || top.contains(el))
			).length;
		}, words);

	test('the card keeps the readable column, and Accept works from the keyboard', async ({
		page,
		request
	}, testInfo) => {
		await proposed(page, request);
		const [stored] = await proposals();
		// In the column it is one row, its title then 'Proposal'; the card is not drawn, and
		// nothing opens by itself.
		await expect(row(page)).toBeVisible();
		await expect(row(page)).toHaveAccessibleName(rowName(stored!.title, 'Proposal'));
		await expect(row(page)).toHaveAttribute('aria-haspopup', 'dialog');
		await expect(card(page)).toBeHidden();
		await expect(panel(page)).toBeHidden();
		await expectMainCentred(page, await tokenPx(page, '--content-readable'));
		// Below 1024 px the card, and not the row: the same page, switched in CSS.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: DESKTOP.viewport.height });
		await expect(card(page)).toBeVisible();
		await expect(row(page)).toBeHidden();
		await page.setViewportSize(DESKTOP.viewport);
		await expect(row(page)).toBeVisible();

		// Tab to the row, Enter: the panel opens at the window's right, focus on it.
		for (
			let i = 0;
			i < 80 && !(await row(page).evaluate((el) => el === document.activeElement));
			i++
		)
			await page.keyboard.press('Tab');
		await expect(row(page)).toBeFocused();
		expect(await row(page).evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		await page.keyboard.press('Enter');
		await expect(page.getByRole('dialog', { name: stored!.title })).toBeVisible();
		const [box, frame] = [await panelBox(page), await boxOf(panel(page))];
		expect(Math.abs(box.width - 31 * 16), `${box.width}px wide`).toBeLessThanOrEqual(1);
		expect(
			Math.abs(box.x + box.width - (frame.x + frame.width)),
			'its right edge is the window’s'
		).toBeLessThanOrEqual(1);
		await expect(panel(page).locator('.sheet').first()).toBeFocused();

		// The card's content, 'Nothing changes until you accept.' drawn, and Accept and Not now in
		// a 260 px column at the panel's left (56 px in, past its 1 px hairline).
		const button = panelCard(page).getByRole('button', { name: 'Accept' });
		await expect(panelCard(page).getByText('Nothing changes until you accept.')).toBeVisible();
		await expect(button).toHaveAccessibleDescription('Nothing changes until you accept.');
		await expect(button).toHaveAttribute('data-variant', 'primary');
		await expect(panelCard(page).getByTestId('diff-row')).toHaveCount(1);
		await expect(
			panelCard(page).getByRole('link', { name: 'Why, and what stays the same' })
		).toBeVisible();
		const inset = await tokenPx(page, '--space-14');
		for (const control of [button, panelCard(page).getByTestId('proposal-state')]) {
			const at = await boxOf(control);
			expect(Math.abs(at.width - 260), `${await control.textContent()}`).toBeLessThanOrEqual(1);
			expect(Math.abs(at.x - (box.x + inset))).toBeLessThanOrEqual(2);
		}
		await expect(panelCard(page).getByRole('button', { name: 'Not now' })).toBeVisible();

		for (let i = 0; i < 20 && !(await button.evaluate((el) => el === document.activeElement)); i++)
			await page.keyboard.press('Tab');
		await expect(button).toBeFocused();
		expect(await button.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-proposal-card-desktop');
		await auditThemes(page, 'desktop proposed');

		await page.keyboard.press('Enter');
		await expect(panelCard(page).getByTestId('proposal-state')).toContainText(
			'Done. Applied as version 2.'
		);
		// The button pressed is gone: focus is on the sentence in the panel.
		await expect(panelCard(page).getByTestId('proposal-state').locator('p.said')).toBeFocused();
		await expect(row(page)).toHaveAccessibleName(rowName(stored!.title, 'Accepted'));
		expect(await versions()).toBe(2);
		// See it in your plan is a row: hovered, it takes the row's tint.
		const link = panelCard(page).getByRole('link', { name: 'See it in your plan' });
		const before = await link.evaluate((el) => getComputedStyle(el).backgroundColor);
		await link.hover();
		await expect
			.poll(() => link.evaluate((el) => getComputedStyle(el).backgroundColor))
			.not.toBe(before);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-proposal-applied-desktop');
		await auditThemes(page, 'desktop applied');

		// Escape closes the panel, and focus goes back to the row, which says where it stands.
		await page.keyboard.press('Escape');
		await expect(panel(page)).toBeHidden();
		await expect(row(page)).toBeFocused();
	});

	test('a window narrowed and widened across 1024 px with Accept on its way keeps the panel and sends Accept once', async ({
		page,
		request
	}) => {
		await proposed(page, request);
		const [stored] = await proposals();
		await row(page).click();
		await panelBox(page);

		let release!: () => void;
		const held = new Promise<void>((done) => (release = done));
		const posted: unknown[] = [];
		await page.route(ACCEPT_API, async (route) => {
			posted.push(JSON.parse(route.request().postData() ?? '{}'));
			await held;
			await route.continue();
		});
		await panelCard(page).getByRole('button', { name: 'Accept' }).click();
		await expect(panelCard(page).getByTestId('proposal-accept')).toHaveAttribute(
			'aria-busy',
			'true'
		);

		// Below 1024 px the panel is a bottom sheet over the card, both busy with the one Accept.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: DESKTOP.viewport.height });
		await expect(panel(page)).toBeVisible();
		await expect(card(page).first()).toBeVisible();
		await expect(card(page).first().getByTestId('proposal-accept')).toHaveAttribute(
			'aria-busy',
			'true'
		);
		await page.setViewportSize(DESKTOP.viewport);
		await expect(card(page).first()).toBeHidden();
		release();

		await expect(panelCard(page).getByTestId('proposal-state')).toContainText(
			'Done. Applied as version 2.'
		);
		await expect(row(page)).toHaveAccessibleName(rowName(stored!.title, 'Accepted'));
		expect(posted, 'one Accept, by id').toEqual([{ action: 'accept' }]);
		expect(await versions()).toBe(2);
		await page.unroute(ACCEPT_API);
	});

	test('an Accept that fails in the panel says so once, at a desk and narrowed below 1024 px; Try again keeps focus and applies it once', async ({
		page,
		request
	}) => {
		await proposed(page, request);
		const [stored] = await proposals();
		await openFromRow(page);
		const posted: string[] = [];
		await page.route(ACCEPT_API, async (route) => {
			posted.push(route.request().url());
			if (posted.length <= 2) await route.fulfill({ status: 500, json: { error: 'internal' } });
			else await route.continue();
		});

		// At a desk: one red line in the panel, and the button pressed reads Try again, keeping focus.
		await panelCard(page).getByRole('button', { name: 'Accept' }).click();
		const failure = panelCard(page).getByTestId('proposal-failure');
		const retry = panelCard(page).getByTestId('proposal-retry');
		await expect(failure).toContainText(DID_NOT_SAVE);
		await expect(failure).toHaveAttribute('role', 'alert');
		await expect(retry).toHaveText('Try again');
		await expect(retry).toBeFocused();
		await expect(retry).toHaveAttribute('data-variant', 'primary');
		await expect.poll(() => heard(page, DID_NOT_SAVE)).toBe(1);
		await expect(page.getByTestId('sheet-alert')).toHaveCount(0);
		// The row under the panel says it too, for when the panel has closed.
		await expect(row(page)).toHaveAccessibleName(rowName(stored!.title, 'Didn’t save'));

		// Narrowed below 1024 px with the panel open, the card is drawn behind it: a decision that
		// fails again there is still said once, by the panel.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: DESKTOP.viewport.height });
		await expect(card(page).first()).toBeVisible();
		await page.keyboard.press('Enter');
		await expect.poll(() => posted.length).toBe(2);
		await expect(failure).toContainText(DID_NOT_SAVE);
		await expect(retry).toBeFocused();
		await expect.poll(() => heard(page, DID_NOT_SAVE)).toBe(1);
		await expect(page.getByTestId('sheet-alert')).toHaveCount(0);

		// Wide again, Try again applies it, once.
		await page.setViewportSize(DESKTOP.viewport);
		await page.keyboard.press('Enter');
		await expect(panelCard(page).getByTestId('proposal-state')).toContainText(
			'Done. Applied as version 2.'
		);
		await expect(panelCard(page).getByTestId('proposal-failure')).toHaveCount(0);
		await expect(row(page)).toHaveAccessibleName(rowName(stored!.title, 'Accepted'));
		expect(posted).toEqual(
			Array.from({ length: 3 }, () => expect.stringContaining(`/api/coach/proposals/${stored!.id}`))
		);
		expect(await versions()).toBe(2);
		await page.unroute(ACCEPT_API);
	});

	test('an Accept that fails after the panel has closed: its row says so, once, and opens the panel on Try again', async ({
		page,
		request
	}) => {
		await proposed(page, request);
		const [stored] = await proposals();
		await openFromRow(page);
		let release!: () => void;
		const held = new Promise<void>((done) => (release = done));
		const posted: string[] = [];
		await page.route(ACCEPT_API, async (route) => {
			posted.push(route.request().url());
			if (posted.length > 1) return route.continue();
			await held;
			await route.fulfill({ status: 500, json: { error: 'internal' } });
		});
		await panelCard(page).getByRole('button', { name: 'Accept' }).click();
		await expect(panelCard(page).getByTestId('proposal-accept')).toHaveAttribute(
			'aria-busy',
			'true'
		);
		// The panel closed with the Accept on its way: focus is back on the row.
		await page.keyboard.press('Escape');
		await expect(panel(page)).toBeHidden();
		await expect(row(page)).toBeFocused();
		release();

		// The card that would say it is not drawn at a desk: the row says it, and one alert names it.
		await expect(row(page)).toHaveAccessibleName(rowName(stored!.title, 'Didn’t save'));
		await expect.poll(() => heard(page, `${stored!.title}: ${DID_NOT_SAVE}`)).toBe(1);
		await expect.poll(() => heard(page, DID_NOT_SAVE)).toBe(1);
		await expect(row(page)).toBeFocused();
		expect(await versions()).toBe(1);

		// The row opens the panel on its Try again, which the red line describes; it applies it once.
		await page.keyboard.press('Enter');
		await panelBox(page);
		const retry = panelCard(page).getByTestId('proposal-retry');
		await expect(retry).toBeFocused();
		await expect(retry).toHaveAccessibleDescription(/^That didn’t save, so nothing has changed\./);
		await expect.poll(() => heard(page, DID_NOT_SAVE)).toBe(0);
		await page.keyboard.press('Enter');
		const state = panelCard(page).getByTestId('proposal-state');
		await expect(state).toContainText('Done. Applied as version 2.');
		await expect(state.locator('p.said')).toBeFocused();
		await expect(row(page)).toHaveAccessibleName(rowName(stored!.title, 'Accepted'));
		expect(posted).toHaveLength(2);
		expect(await versions()).toBe(2);
		await page.unroute(ACCEPT_API);
	});

	test('an owner edit since: from the panel it no longer applies and its row says Superseded; opened again the panel keeps focus; narrowed, closing it gives focus to the card', async ({
		page,
		request
	}) => {
		await proposed(page, request);
		const [stored] = await proposals();
		await ownerMove(request);
		expect(await versions()).toBe(2);
		await openFromRow(page);
		await panelCard(page).getByRole('button', { name: 'Accept' }).click();
		const said = panelCard(page).getByTestId('proposal-state').locator('p.said');
		await expect(said).toContainText(
			'This no longer applies. The program changed since it was proposed.'
		);
		await expect(said).toBeFocused();
		await expect(row(page)).toHaveAccessibleName(rowName(stored!.title, 'Superseded'));
		expect(await versions()).toBe(2);

		// Closed, then opened again on a decided proposal: focus starts on the panel and stays there.
		await page.keyboard.press('Escape');
		await expect(panel(page)).toBeHidden();
		await expect(row(page)).toBeFocused();
		await page.keyboard.press('Enter');
		await panelBox(page);
		const sheet = panel(page).locator('.sheet').first();
		await expect(sheet).toBeFocused();
		await page.waitForTimeout(250);
		await expect(sheet).toBeFocused();

		// Narrowed below 1024 px with it open, the row is not drawn: closing the panel gives focus
		// to the card, its sentence, not to the page.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: DESKTOP.viewport.height });
		await page.keyboard.press('Escape');
		await expect(panel(page)).toBeHidden();
		await expect(card(page).first().getByTestId('proposal-state').locator('p.said')).toBeFocused();
	});

	test('with two open proposals at a desk, the panel’s Accept is amber only for the newest, narrowed or not', async ({
		page,
		request
	}) => {
		const threadId = await proposed(page, request);
		const next = await postTurn(request, 'Plan my next cycle', threadId);
		expect(next.status).toBe(200);
		await openThread(page, threadId);
		await expect(row(page)).toHaveCount(2, { timeout: 20_000 });
		const amber = page
			.locator('[data-testid="proposal-accept"][data-variant="primary"]')
			.filter({ visible: true });

		// The older one's panel: its Accept is quiet, as its card's is.
		await openFromRow(page, row(page).first());
		await expect(panelCard(page).getByTestId('proposal-accept')).toHaveAttribute(
			'data-variant',
			'secondary'
		);
		await expect(amber).toHaveCount(0);
		// Narrowed with it open, the cards are drawn behind it: one amber Accept, the newest's.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: DESKTOP.viewport.height });
		await expect(amber).toHaveCount(1);
		await expect(card(page).nth(1).getByTestId('proposal-accept')).toHaveAttribute(
			'data-variant',
			'primary'
		);
		await page.setViewportSize(DESKTOP.viewport);
		await page.keyboard.press('Escape');
		await expect(panel(page)).toBeHidden();

		// The newest one's panel: amber.
		await openFromRow(page, row(page).last());
		await expect(panelCard(page).getByTestId('proposal-accept')).toHaveAttribute(
			'data-variant',
			'primary'
		);
		expect(await versions()).toBe(1);
	});
});
