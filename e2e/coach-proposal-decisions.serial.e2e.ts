/**
 * The owner's other answers to a proposal card, and every way a decision can fail
 * (src/lib/ui/coach/ProposalCard.svelte and RejectSheet.svelte, shown by
 * src/routes/(app)/coach/[[thread]]/Thread.svelte). Not now opens one sheet (v2/19f, spec 7.4):
 * - Keep my plan rejects it with the words in 'What should change?' as its reason; the card says
 *   'Not now. Your plan stays as it is.' and Postgres keeps the reason. The next turn's context
 *   names only the proposal's id, kind and status; the coach reads the reason with
 *   get_coach_proposals, as untrusted_text, and acknowledges it. With no words it goes with none.
 * - Ask for a new version sends the owner's words as Ask for changes, a turn about the proposal:
 *   the revision's card follows, and the original no longer applies, replaced by it; focus, which
 *   was on its Not now, is on that sentence. It waits for words, for an answer still running and
 *   for the daily limit, which shuts the composer.
 * - An Accept the server failed, or whose answer was cut off after the server applied it, says
 *   'That didn’t save' on one red line, and its button reads Try again, keeping focus, which sends
 *   the same id again: one version, one set of decisions.
 * - Offline, nothing can be decided; the sheet's code failing to load offers Try again.
 * - From 1024 px (v2/19g) the proposal's row opens its panel; Not now there opens its dialog over
 *   the panel, and Escape closes the one on top only, focus going back to Not now, then to the
 *   row. A window resized across 1024 px keeps both sheets and the words typed, and Keep my plan
 *   rejects once. Ask for a new version there closes Not now, then the panel, so the coach drafts
 *   in the conversation, focus back on the row; Not now's code failing in the panel is said there,
 *   and once the panel has closed it sits under the row, never drawn twice nor said again.
 *
 * The split-squat-week fixture plans Bulgarian split squats; 'I hate Bulgarian split squats, so
 * replace them' proposes swapping them for their best alternative. Serial: the coach and program
 * rows are the one owner's (e2e/coach-support.ts).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page, type TestInfo } from '@playwright/test';
import {
	COACH_TZ,
	openThread,
	postTurn,
	query,
	resetCoach,
	seedCoach,
	setCoachFault,
	type SeededCoach
} from './coach-support';
import {
	BELOW_DESKTOP_WIDTH,
	DESKTOP,
	expectMainCentred,
	expectNoSideScroll,
	isDesktopPage,
	tokenPx
} from './desktop';
import { captureScreen, SAME_ORIGIN, trackConsoleErrors } from './support';

const CLIENT = path.resolve(import.meta.dirname, '../.svelte-kit/output/client');
const SHEET_SOURCE = 'src/lib/ui/coach/RejectSheet.svelte';
const DECIDE_API = '**/api/coach/proposals/*';
const TURN_API = '**/api/coach/turns';
const REPLACE = 'I hate Bulgarian split squats, so replace them';
const REASON = 'Lunges hurt my knee, keep the split squats for now';
const AFTER_REJECTING = 'I rejected that change';
const ONLY_THIS_WEEK = 'Only swap the Bulgarian split squats this week, not for good';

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

/** The sheet's chunk in the build under test, from Vite's manifest. */
function sheetChunk(): string {
	const manifest = JSON.parse(readFileSync(`${CLIENT}/.vite/manifest.json`, 'utf8')) as Record<
		string,
		{ file: string } | undefined
	>;
	const chunk = manifest[SHEET_SOURCE];
	if (!chunk) throw new Error(`${SHEET_SOURCE} is not in the build under test`);
	return chunk.file;
}

const composer = (page: Page) => page.getByRole('form', { name: 'Message your coach' });
const cards = (page: Page) => page.getByTestId('proposal-card');
const card = (page: Page) => cards(page).first();
const state = (page: Page) => card(page).getByTestId('proposal-state');
const button = (page: Page, name: string) => card(page).getByRole('button', { name });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name });
/** Not now's one field: optional, so its name ends with 'Optional'. */
const field = (dialog: ReturnType<Page['getByRole']>) =>
	dialog.getByRole('textbox', { name: /^What should change\?/ });
/** After a decision the card is one sentence, which takes focus (spec 7.3). */
const outcome = (page: Page) => state(page).locator('p.said');
const DID_NOT_SAVE = 'That didn’t save, so nothing has changed.';

interface StoredProposal {
	id: string;
	status: string;
	decisionNote: string | null;
	supersededReason: string | null;
	revisionOf: string | null;
}

/** The owner's proposals, oldest first, as stored. */
const proposals = () =>
	query<StoredProposal>(
		`select id::text, status, decision_note as "decisionNote",
			superseded_reason as "supersededReason", revision_of::text as "revisionOf"
		from coach_proposals order by created_at`
	);

/** How many versions the fixture's program has, and how many decisions its versions record. */
async function versions(): Promise<{ versions: number; decisions: number }> {
	const [row] = await query<{ versions: number; decisions: number }>(
		`select (select count(*)::int from program_versions where program_id = $1) as versions,
			(select count(*)::int from programming_decisions where program_id = $1) as decisions`,
		[seeded.programId]
	);
	return row!;
}

/**
 * Ask for the swap as the composer would, and open the conversation it started: its card, or
 * from 1024 px the row that opens its panel (v2/19g).
 */
async function proposed(page: Page, request: APIRequestContext): Promise<string> {
	const turn = await postTurn(request, REPLACE);
	expect(turn.status).toBe(200);
	const started = turn.events.find((event) => event.type === 'run_started');
	if (started?.type !== 'run_started') throw new Error('the turn started');
	await openThread(page, started.threadId);
	if (isDesktopPage(page)) await expect(page.getByTestId('proposal-row')).toBeVisible();
	else await expect(button(page, 'Accept')).toBeEnabled();
	return started.threadId;
}

/** Send `text` from the composer. */
async function ask(page: Page, text: string) {
	await composer(page).getByRole('textbox', { name: 'Message' }).fill(text);
	await composer(page).getByRole('button', { name: 'Send' }).click();
}

/** A screenshot while a request is held: WebKit resolves document.fonts.ready only after load. */
async function captureHeld(page: Page, testInfo: TestInfo, name: string) {
	await page.waitForFunction(() => document.fonts.status === 'loaded');
	await page.screenshot({
		path: `test-results/screens/${testInfo.project.name}/${name}.png`,
		animations: 'disabled'
	});
}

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

/** Every stored row of a thread, parsed, oldest first. */
async function threadRows(threadId: string) {
	const rows = await query<{ kind: string; raw: string }>(
		`select kind, content::text as raw from coach_messages where thread_id = $1 order by seq`,
		[threadId]
	);
	return rows.map((row) => ({ kind: row.kind, content: JSON.parse(row.raw) as unknown }));
}

test('Reject keeps the owner’s reason, and the next turn reads it as untrusted text and acknowledges it', async ({
	page,
	request
}, testInfo) => {
	const errors = trackConsoleErrors(page);
	const threadId = await proposed(page, request);
	const [stored] = await proposals();

	await button(page, 'Not now').click();
	const reject = sheet(page, 'Not now');
	await expect(reject).toBeVisible();
	await expect(reject).toContainText(
		'Your plan stays as it is. Tell me what would work better and I’ll draft a new version.'
	);
	await expect(field(reject)).toHaveAttribute('maxlength', '500');
	await expect(field(reject)).toHaveAttribute('placeholder', 'Only this week, keep the rest');
	await field(reject).fill(REASON);
	await expect(reject.getByTestId('decision-submit')).toHaveText('Keep my plan');
	await captureScreen(page, testInfo, 'coach-reject-sheet');
	await auditThemes(page, 'reject sheet');

	// Held on the way: the form is busy, and Reject sends once.
	let release!: () => void;
	const held = new Promise<void>((done) => (release = done));
	const posted: unknown[] = [];
	await page.route(DECIDE_API, async (route) => {
		posted.push(JSON.parse(route.request().postData() ?? '{}'));
		await held;
		await route.continue();
	});
	await reject.getByTestId('decision-submit').click();
	await expect(reject.getByTestId('decision-form')).toHaveAttribute('aria-busy', 'true');
	await expect(reject.getByTestId('decision-submit')).toBeDisabled();
	await captureHeld(page, testInfo, 'coach-reject-pending');
	release();

	await expect(reject).toBeHidden();
	await expect(state(page)).toContainText('Not now. Your plan stays as it is.');
	await expect(button(page, 'Accept')).toHaveCount(0);
	// The sheet's opener is gone with the decision: focus is on what it left.
	await expect(outcome(page)).toBeFocused();
	expect(posted).toEqual([{ action: 'reject', reason: REASON }]);
	expect((await proposals())[0]).toMatchObject({
		id: stored!.id,
		status: 'rejected',
		decisionNote: REASON
	});
	expect((await versions()).versions).toBe(1);
	await page.unroute(DECIDE_API);
	await captureScreen(page, testInfo, 'coach-proposal-rejected');
	await auditThemes(page, 'rejected');

	await ask(page, AFTER_REJECTING);
	await expect(page.getByTestId('live-answer').last()).toContainText(REASON, { timeout: 20_000 });
	await expect(page.getByTestId('live-answer').last()).toContainText('Understood');

	const rows = await threadRows(threadId);
	const context = rows.filter((row) => row.kind === 'context').at(-1)!;
	const text = String(context.content);
	const facts = JSON.parse(text.slice(text.indexOf('\n') + 1)) as {
		decidedProposals: unknown[];
	};
	expect(facts.decidedProposals).toEqual([
		{ id: stored!.id, kind: 'program_adjustment', status: 'rejected' }
	]);
	expect(text).not.toContain('Lunges hurt');

	type Block = {
		type?: string;
		id?: string;
		name?: string;
		tool_use_id?: string;
		content?: unknown;
	};
	const blocks = rows.flatMap((row) =>
		Array.isArray(row.content) ? (row.content as Block[]) : []
	);
	const reads = new Set(
		blocks.filter((b) => b.type === 'tool_use' && b.name === 'get_coach_proposals').map((b) => b.id)
	);
	const results = blocks
		.filter((b) => b.type === 'tool_result' && reads.has(b.tool_use_id))
		.map((b) =>
			typeof b.content === 'string'
				? b.content
				: (b.content as { text?: string }[]).map((part) => part.text ?? '').join('')
		);
	expect(results).toHaveLength(1);
	const listed = JSON.parse(results[0]!) as { items: { decisionNote: unknown }[] };
	expect(listed.items[0]!.decisionNote).toEqual({ untrusted_text: REASON });
	expect(errors).toEqual([]);
});

test('Ask for changes sends the owner’s words to the coach: the revision’s card follows, and the original is superseded as revised', async ({
	page,
	request
}, testInfo) => {
	await proposed(page, request);
	const [original] = await proposals();

	// Not now's sheet asks for a new version, through its link, once there are words to send.
	await button(page, 'Not now').click();
	const revise = sheet(page, 'Not now');
	await expect(revise).toBeVisible();
	const newVersion = revise.getByRole('button', { name: 'Ask for a new version' });
	await expect(newVersion).toBeDisabled();
	await field(revise).fill(ONLY_THIS_WEEK);
	await expect(newVersion).toBeEnabled();
	await captureScreen(page, testInfo, 'coach-ask-for-changes-sheet');
	await newVersion.click();
	await expect(revise).toBeHidden();

	await expect(page.getByTestId('owner-message').last()).toHaveText(`You: ${ONLY_THIS_WEEK}`);
	await expect(cards(page)).toHaveCount(2, { timeout: 20_000 });
	await expect(state(page)).toContainText(
		'This no longer applies. Replaced by a revised proposal.'
	);
	// Focus was on its Not now (the sheet gave it back), which the revision took away: it is on
	// the sentence in its place, not lost to the page.
	await expect(outcome(page)).toBeFocused();
	// The revision is the newest open proposal: its Accept is the amber one.
	await expect(cards(page).last().getByRole('button', { name: 'Accept' })).toBeEnabled();
	await expect(cards(page).last().getByTestId('proposal-accept')).toHaveAttribute(
		'data-variant',
		'primary'
	);

	const [first, second] = await proposals();
	expect(first).toMatchObject({
		id: original!.id,
		status: 'superseded',
		supersededReason: 'revised'
	});
	expect(second).toMatchObject({ status: 'proposed', revisionOf: original!.id });
	await captureScreen(page, testInfo, 'coach-proposal-revised');
	await auditThemes(page, 'revised');
});

test('Ask for a new version waits while an answer runs and while the daily limit shuts the composer; Keep my plan with no words rejects it with no reason', async ({
	page,
	request
}) => {
	await proposed(page, request);
	const [stored] = await proposals();
	const notNow = sheet(page, 'Not now');
	const newVersion = notNow.getByRole('button', { name: 'Ask for a new version' });
	const message = composer(page).getByRole('textbox', { name: 'Message' });

	// An answer still running: its request is held on the way for as long as the check takes.
	let release!: () => void;
	const held = new Promise<void>((done) => (release = done));
	await page.route(TURN_API, async (route) => {
		await held;
		await route.continue();
	});
	await ask(page, 'Hello');
	await expect(composer(page).getByRole('button', { name: 'Stop' })).toBeVisible();
	await button(page, 'Not now').click();
	await expect(notNow).toBeVisible();
	await field(notNow).fill(ONLY_THIS_WEEK);
	await expect(newVersion).toBeDisabled();
	await page.keyboard.press('Escape');
	await expect(notNow).toBeHidden();
	release();
	await expect(composer(page).getByRole('button', { name: 'Send' })).toBeVisible({
		timeout: 20_000
	});
	await page.unroute(TURN_API);

	// The daily limit: the composer is shut until tomorrow, and the coach cannot be asked from the
	// sheet either (spec 7.4).
	await setCoachFault(request, 'budget');
	await ask(page, 'Hello again');
	await expect(page.getByTestId('turn-notice').last()).toContainText('I’ve reached today’s limit', {
		timeout: 20_000
	});
	await expect(message).toHaveAttribute('placeholder', 'Back tomorrow');
	await button(page, 'Not now').click();
	await expect(notNow).toBeVisible();
	await field(notNow).fill(ONLY_THIS_WEEK);
	await expect(newVersion).toBeDisabled();

	// Keeping the plan needs neither words nor the coach: with none, it goes with no reason.
	await field(notNow).fill('');
	const posted: unknown[] = [];
	await page.route(DECIDE_API, async (route) => {
		posted.push(JSON.parse(route.request().postData() ?? '{}'));
		await route.continue();
	});
	await notNow.getByTestId('decision-submit').click();
	await expect(notNow).toBeHidden();
	await expect(state(page)).toContainText('Not now. Your plan stays as it is.');
	expect(posted).toEqual([{ action: 'reject', reason: null }]);
	expect((await proposals())[0]).toMatchObject({
		id: stored!.id,
		status: 'rejected',
		decisionNote: null
	});
	await page.unroute(DECIDE_API);
});

test('an Accept the server failed shows Couldn’t save; Retry sends the same id and applies it once', async ({
	page,
	request
}, testInfo) => {
	await proposed(page, request);
	const [stored] = await proposals();
	const posted: string[] = [];
	await page.route(DECIDE_API, async (route) => {
		posted.push(route.request().url());
		if (posted.length === 1) await route.fulfill({ status: 500, json: { error: 'internal' } });
		else await route.continue();
	});

	await button(page, 'Accept').click();
	// One red line over the button, which now reads Try again (still amber); Not now stays.
	const failure = card(page).getByTestId('proposal-failure');
	await expect(failure).toContainText(DID_NOT_SAVE);
	await expect(failure).toHaveAttribute('role', 'alert');
	await expect(button(page, 'Accept')).toHaveCount(0);
	const tryAgain = card(page).getByTestId('proposal-retry');
	await expect(tryAgain).toHaveText('Try again');
	await expect(tryAgain).toBeEnabled();
	await expect(tryAgain).toHaveAttribute('data-variant', 'primary');
	// It is the button that was pressed, so focus is still on it, not lost to the page.
	await expect(tryAgain).toBeFocused();
	await expect(button(page, 'Not now')).toBeEnabled();
	expect(await versions()).toMatchObject({ versions: 1 });
	expect((await proposals())[0]!.status).toBe('proposed');
	await captureScreen(page, testInfo, 'coach-proposal-save-failed');
	await auditThemes(page, 'save failed');

	await tryAgain.click();
	await expect(state(page)).toContainText('Done. Applied as version 2.');
	await expect(card(page).getByTestId('proposal-failure')).toHaveCount(0);
	expect(posted).toEqual([
		expect.stringContaining(`/api/coach/proposals/${stored!.id}`),
		expect.stringContaining(`/api/coach/proposals/${stored!.id}`)
	]);
	const once = await versions();
	expect(once.versions).toBe(2);
	expect((await proposals())[0]!.status).toBe('applied');

	// The same decision again, from anywhere, writes nothing.
	const again = await request.post(`/api/coach/proposals/${stored!.id}`, {
		headers: SAME_ORIGIN,
		data: { action: 'accept' }
	});
	expect(await again.json()).toMatchObject({ changed: false });
	expect(await versions()).toEqual(once);
});

test('an Accept cut off after the server applied it: Retry shows it applied, with no second version', async ({
	page,
	request
}) => {
	await proposed(page, request);
	let calls = 0;
	await page.route(DECIDE_API, async (route) => {
		calls += 1;
		if (calls > 1) return route.continue();
		await route.fetch(); // the server applies it…
		await route.abort('connectionreset'); // …and its answer never arrives
	});

	await button(page, 'Accept').click();
	const failure = card(page).getByTestId('proposal-failure');
	await expect(failure).toContainText(DID_NOT_SAVE);
	const applied = await versions();
	expect(applied.versions).toBe(2);
	expect((await proposals())[0]!.status).toBe('applied');

	await card(page).getByTestId('proposal-retry').click();
	await expect(state(page)).toContainText('Done. Applied as version 2.');
	expect(calls).toBe(2);
	expect(await versions()).toEqual(applied);
});

test('offline, Accept and Reject are disabled and the card says why; back online they work', async ({
	page,
	request
}, testInfo) => {
	await proposed(page, request);
	await page.context().setOffline(true);
	await expect(button(page, 'Accept')).toBeDisabled();
	await expect(button(page, 'Not now')).toBeDisabled();
	// Ask for changes is no longer a button on the card: it is the Not now sheet's link.
	await expect(button(page, 'Ask for changes')).toHaveCount(0);
	const offline = card(page).getByTestId('proposal-offline');
	await expect(offline).toHaveText('You’re offline. Decide once you’re back online.');
	await expect(button(page, 'Accept')).toHaveAccessibleDescription(
		'You’re offline. Decide once you’re back online.'
	);
	await captureScreen(page, testInfo, 'coach-proposal-offline');
	await auditThemes(page, 'offline');

	await page.context().setOffline(false);
	await expect(button(page, 'Accept')).toBeEnabled();
	await expect(button(page, 'Not now')).toBeEnabled();
	await expect(card(page).getByTestId('proposal-offline')).toHaveCount(0);
});

test('the sheet’s code failing to load is the chunk-failed notice, whose Retry opens the sheet', async ({
	page,
	request
}, testInfo) => {
	await proposed(page, request);
	const chunk = `**/${sheetChunk()}`;
	await page.route(chunk, (route) => route.abort());
	// Fetched as a module on the first tap, never as a modulepreload.
	await expect(page.locator(`link[rel="modulepreload"][href$="/${sheetChunk()}"]`)).toHaveCount(0);

	await button(page, 'Not now').click();
	const failed = page.getByTestId('decision-sheet-failed');
	await expect(failed).toContainText('Couldn’t load this part of the coach');
	await expect(failed).toHaveAttribute('role', 'alert');
	await expect(sheet(page, 'Not now')).toHaveCount(0);
	await captureScreen(page, testInfo, 'coach-reject-sheet-failed');
	await auditThemes(page, 'sheet failed');

	// In place on WebKit; on Chromium, which keeps the failed fetch, through a reload of the
	// conversation that opens the sheet.
	await page.unroute(chunk);
	await failed.getByRole('button', { name: 'Try again' }).click();
	await expect(sheet(page, 'Not now')).toBeVisible();
	await expect(page.getByTestId('decision-sheet-failed')).toHaveCount(0);
	await expect(page).not.toHaveURL(/[?&]reject=/);
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	/** From 1024 px the proposal is a row in the conversation, which opens its panel (v2/19g). */
	const row = (page: Page) => page.getByTestId('proposal-row');
	const panel = (page: Page) => page.getByTestId('proposal-panel');
	const inPanel = (page: Page, name: string) =>
		panel(page).getByTestId('proposal-card').getByRole('button', { name });

	/** The row, then its panel, open and done moving. */
	async function openPanel(page: Page) {
		await row(page).click();
		await expect(panel(page)).toHaveClass(/\bvisible\b/);
		const box = panel(page).locator('.sheet').first();
		await expect.poll(() => box.evaluate((el) => el.getAnimations().length)).toBe(0);
	}

	test('Reject opens a centred dialog from the keyboard, and closing it returns focus to Reject', async ({
		page,
		request
	}, testInfo) => {
		await proposed(page, request);
		await expectMainCentred(page, await tokenPx(page, '--content-readable'));

		// Tab to the proposal's row, Enter: its panel opens; Tab on to Not now in it.
		for (
			let i = 0;
			i < 80 && !(await row(page).evaluate((el) => el === document.activeElement));
			i++
		)
			await page.keyboard.press('Tab');
		await expect(row(page)).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(panel(page)).toBeVisible();
		const reject = inPanel(page, 'Not now');
		for (let i = 0; i < 20 && !(await reject.evaluate((el) => el === document.activeElement)); i++)
			await page.keyboard.press('Tab');
		await expect(reject).toBeFocused();
		expect(await reject.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		await page.keyboard.press('Enter');

		// The Not now dialog, centred over the panel, which stays open under it.
		const dialog = sheet(page, 'Not now');
		await expect(dialog).toBeVisible();
		const box = (await dialog.locator('.sheet').first().boundingBox())!;
		const frame = (await dialog.boundingBox())!;
		expect(Math.abs(box.x + box.width / 2 - (frame.x + frame.width / 2))).toBeLessThan(20);
		await expect(panel(page)).toBeVisible();
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-reject-sheet-desktop');
		await auditThemes(page, 'desktop reject sheet');

		// Escape closes the one on top only: focus is back on Not now, in the panel still open.
		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(panel(page)).toBeVisible();
		await expect(reject).toBeFocused();
		// Then the panel, and focus is back on the row.
		await page.keyboard.press('Escape');
		await expect(panel(page)).toBeHidden();
		await expect(row(page)).toBeFocused();
		expect((await proposals())[0]!.status).toBe('proposed');
	});

	test('across 1024 px the panel and Not now keep what they hold, and Keep my plan rejects once', async ({
		page,
		request
	}) => {
		await proposed(page, request);
		const [stored] = await proposals();
		await openPanel(page);
		await inPanel(page, 'Not now').click();
		const dialog = sheet(page, 'Not now');
		await field(dialog).fill(REASON);

		// Narrowed below 1024 px and widened again: both sheets stay open, the words with them.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: DESKTOP.viewport.height });
		await expect(dialog).toBeVisible();
		await expect(panel(page)).toBeVisible();
		await expect(field(dialog)).toHaveValue(REASON);
		await page.setViewportSize(DESKTOP.viewport);
		await expect(field(dialog)).toHaveValue(REASON);

		const posted: unknown[] = [];
		let release!: () => void;
		const held = new Promise<void>((done) => (release = done));
		await page.route(DECIDE_API, async (route) => {
			posted.push(JSON.parse(route.request().postData() ?? '{}'));
			await held;
			await route.continue();
		});
		await dialog.getByTestId('decision-submit').click();
		await expect(dialog.getByTestId('decision-form')).toHaveAttribute('aria-busy', 'true');
		// The window narrowed again while the rejection is on its way: still one.
		await page.setViewportSize({ width: BELOW_DESKTOP_WIDTH, height: DESKTOP.viewport.height });
		release();
		await expect(dialog).toBeHidden();
		await page.setViewportSize(DESKTOP.viewport);
		await expect(panel(page).getByTestId('proposal-state')).toContainText(
			'Not now. Your plan stays as it is.'
		);
		await expect(row(page)).toContainText('Not now');
		expect(posted).toEqual([{ action: 'reject', reason: REASON }]);
		expect((await proposals())[0]).toMatchObject({
			id: stored!.id,
			status: 'rejected',
			decisionNote: REASON
		});
		await page.unroute(DECIDE_API);
	});

	test('Ask for a new version from the panel closes it after Not now: the coach drafts in the conversation, and focus is back on the row', async ({
		page,
		request
	}) => {
		await proposed(page, request);
		const [original] = await proposals();
		await row(page).focus();
		await page.keyboard.press('Enter');
		await expect(panel(page)).toHaveClass(/\bvisible\b/);
		await inPanel(page, 'Not now').click();
		const dialog = sheet(page, 'Not now');
		await field(dialog).fill(ONLY_THIS_WEEK);
		await dialog.getByRole('button', { name: 'Ask for a new version' }).click();

		// Not now's dialog closes, then the panel: nothing covers the answer or the composer.
		await expect(dialog).toBeHidden();
		await expect(panel(page)).toBeHidden();
		await expect(row(page).first()).toBeFocused();
		await expect(page.getByTestId('owner-message').last()).toHaveText(`You: ${ONLY_THIS_WEEK}`);
		// The revision follows as a row of its own; the original's says it no longer applies, and
		// focus stays on it.
		await expect(row(page)).toHaveCount(2, { timeout: 20_000 });
		await expect(row(page).first()).toContainText('Superseded');
		await expect(row(page).last()).toContainText('Proposal');
		await expect(row(page).first()).toBeFocused();
		await expect(composer(page).getByRole('textbox', { name: 'Message' })).toBeEditable();
		expect((await proposals())[0]).toMatchObject({
			id: original!.id,
			status: 'superseded',
			supersededReason: 'revised'
		});
	});

	test('Not now’s code failing in the panel says so there, and once the panel has closed, once under the row', async ({
		page,
		request
	}) => {
		await proposed(page, request);
		const chunk = `**/${sheetChunk()}`;
		await page.route(chunk, (route) => route.abort());
		await row(page).focus();
		await page.keyboard.press('Enter');
		await expect(panel(page)).toHaveClass(/\bvisible\b/);
		await inPanel(page, 'Not now').click();
		const failed = page.getByTestId('decision-sheet-failed');
		await expect(panel(page).getByTestId('decision-sheet-failed')).toContainText(
			'Couldn’t load this part of the coach'
		);
		await expect(failed).toHaveCount(1);
		await expect(failed).toHaveAttribute('role', 'alert');

		// The most notices the page holds at once from here: the panel's while it slides out, then
		// the conversation's, never both.
		await page.evaluate(() => {
			const seen = window as unknown as { mostNotices: number };
			seen.mostNotices = 0;
			const count = () =>
				(seen.mostNotices = Math.max(
					seen.mostNotices,
					document.querySelectorAll('[data-testid="decision-sheet-failed"]').length
				));
			count();
			new MutationObserver(count).observe(document.body, { childList: true, subtree: true });
		});
		await page.keyboard.press('Escape');
		await expect(panel(page)).toBeHidden();
		// Under the row now, with its Try again; said already in the panel, so not again.
		await expect(failed).toHaveCount(1);
		await expect(failed).toBeVisible();
		await expect(failed).not.toHaveAttribute('role', 'alert');
		expect(
			await page.evaluate(() => (window as unknown as { mostNotices: number }).mostNotices)
		).toBe(1);

		// In place on WebKit; on Chromium, which keeps the failed fetch, through a reload of the
		// conversation that opens the sheet.
		await page.unroute(chunk);
		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(sheet(page, 'Not now')).toBeVisible();
		await expect(page.getByTestId('decision-sheet-failed')).toHaveCount(0);
		await expect(page).not.toHaveURL(/[?&]reject=/);
	});
});
