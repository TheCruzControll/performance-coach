/**
 * Managing conversations (src/routes/(app)/coach/history, where the list is, with ManageSheet and
 * ArchivedFoot in src/routes/(app)/coach/[[thread]], the Archived page in coach/history/archived;
 * api/coach/threads):
 * - the conversation's name is a button in its heading (v2/20d): it opens Manage, titled by the
 *   name, whose Rename hands over to a sheet of its own, one at a time; Start a new chat opens /coach
 * - rename is busy while it saves and until its sheet has closed, then the new name persists after a
 *   reload, over an open proposal too; a failed save adds a red line and Save sends it again
 * - the name is not a control while another conversation opens; a press waiting for the sheet's
 *   code never opens it on another conversation; an archive answered after the owner has gone
 *   elsewhere does not take them to History and offers Undo in a toast, and if they went to
 *   History it shows the line there, which a reload keeps, unless a row there is opening or the
 *   owner is on the way off the conversation (that tap is not cancelled: the toast), or an
 *   earlier line is there (it is kept: the toast)
 * - archive from the name goes to History, where the conversation is one line with Undo (v2/20f,
 *   no toast), which a reload keeps, and Undo brings it back to its place with focus on it and
 *   clears the line from the entry too; the 21st conversation, archived from its own page, is gone
 *   from History after Show older; an Undo answered after the owner has left History acts on
 *   nothing where they are (no read of Usage), and on History again loads it without the line
 * - an archived conversation is under Archived (a page, v2/20e); it opens read-only (‹ Archived, no
 *   composer, the foot), and Bring it back returns it with the composer enabled and focused
 * - the Archived page pages ('Show older': busy while it loads, one red line when it fails with
 *   Show older as the retry, focus on the first new row after the last page), still to its end after
 *   its last row is brought back; a fresh owner sees 'Nothing archived yet'
 * - a failed load of the Archived page says so with Try again, which lists them; a failed archive
 *   says so in Manage, and the row sends it again; a failed unarchive says so on the foot, whose
 *   button reads Try again and keeps focus; Bring it back stays busy until the page is back, and an
 *   answer that lands after the owner has left reads nothing again, except on the Archived page
 *   (or on the way to it, once it is open), which lists again without the row; no composer shows while an archived conversation is left
 * - axe in both themes, on an iPhone and on a desktop window, where the sheets are centred
 *   dialogs with focus rings and hover and the Archived page is the readable column
 *
 * Serial: the coach rows are the one owner's (e2e/coach-support.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { COACH_TZ, openThread, postTurn, query, resetCoach, seedCoach } from './coach-support';
import { DESKTOP, expectNoSideScroll } from './desktop';
import { captureScreen, gotoHydrated, holdChunks, toastWith, trackConsoleErrors } from './support';

test.use({ timezoneId: COACH_TZ });

test.beforeEach(async ({ request }) => {
	await resetCoach(request);
});

test.afterAll(async ({ request }) => {
	await resetCoach(request);
});

/** bench-month's stored conversation, and the newest of archived-threads' three. */
const BENCH_QUESTION = 'How is my bench press going?';
const NEWEST_ARCHIVED = 'Can I run the day after heavy squats?';
/** The first of archived-threads' three to be archived: its `archived1`. */
const OLDEST_ARCHIVED = 'Should I take a lighter week soon?';

/** The action endpoint (POST /api/coach/threads/<id>). */
const ACTION = (url: URL) => url.pathname.startsWith('/api/coach/threads/');

const threadRows = (page: Page) => page.getByTestId('thread-row');
const manageSheet = (page: Page) => page.getByTestId('manage-sheet');
const renameSheet = (page: Page) => page.getByTestId('rename-sheet');
const threadName = (page: Page) => page.getByTestId('thread-name');
const archivedRows = (page: Page) => page.getByTestId('archived-row');
const message = (page: Page) =>
	page.getByRole('form', { name: 'Message your coach' }).getByRole('textbox', { name: 'Message' });

/** The conversation's own page, and its name's Manage sheet. */
async function openManageByName(page: Page, threadId: string) {
	await openThread(page, threadId);
	await threadName(page).click();
	await expect(manageSheet(page)).toBeVisible();
}

/** Manage's Rename: Manage goes and Rename's own sheet is the one open. */
async function openRename(page: Page) {
	await manageSheet(page).getByTestId('rename-thread').click();
	await expect(renameSheet(page)).toBeVisible();
	await expect(manageSheet(page)).toBeHidden();
}

/** The Archived page, from History's link. */
async function openArchived(page: Page) {
	await page.getByTestId('archived-link').click();
	await expect(page).toHaveURL('/coach/history/archived');
	await expect(page.getByTestId('archived-screen')).toBeVisible();
}

/** `count` archived conversations, an hour apart, all archived before any fixture's. */
async function manyArchived(count: number) {
	await query(
		`insert into coach_threads
			(owner_id, title, title_source, segment_prompt_version, last_message_at, archived_at)
		select o.id, 'Archived question ' || n, 'first_message', 'pv-e2e',
			now() - n * interval '1 day', now() - n * interval '1 hour'
		from owners o, generate_series(1, $1::int) n`,
		[count]
	);
}

/** `count` open conversations, a minute apart, newest 'Question 1': more than a page past 20. */
async function manyOpen(count: number) {
	await query(
		`insert into coach_threads (owner_id, title, title_source, segment_prompt_version, last_message_at)
		select o.id, 'Question ' || n, 'first_message', 'pv-e2e', now() - n * interval '1 minute'
		from owners o, generate_series(1, $1::int) n`,
		[count]
	);
}

/** One open conversation in Recent, beside a fixture's archived ones. */
const OPEN_TITLE = 'Open question';
async function oneOpen(): Promise<string> {
	const [row] = await query<{ id: string }>(
		`insert into coach_threads (owner_id, title, title_source, segment_prompt_version)
		select o.id, $1, 'first_message', 'pv-e2e' from owners o returning id::text`,
		[OPEN_TITLE]
	);
	return row!.id;
}

/** A sheet from 1024 px is a 480 px dialog centred in the window, once its entrance has settled. */
async function expectCentredDialog(dialog: Locator) {
	await dialog
		.locator('.sheet')
		.first()
		.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)));
	const sheet = (await dialog.locator('.sheet').first().boundingBox())!;
	const window = (await dialog.boundingBox())!;
	expect(Math.abs(sheet.width - 480)).toBeLessThanOrEqual(1);
	expect(Math.abs(sheet.x + sheet.width / 2 - (window.x + window.width / 2))).toBeLessThanOrEqual(
		1
	);
	expect(
		Math.abs(sheet.y + sheet.height / 2 - (window.y + window.height / 2)),
		'centred vertically'
	).toBeLessThanOrEqual(2);
}

/** axe on the conversation sheets and an archived conversation (archived-threads, oneOpen). */
async function auditManaging(page: Page, archivedId: string, openId: string) {
	await audit(page, 'the manage sheet', async () => {
		await openManageByName(page, openId);
	});
	await audit(page, 'the rename sheet', async () => {
		await openManageByName(page, openId);
		await openRename(page);
	});
	await audit(page, 'the Archived page', async () => {
		await gotoHydrated(page, '/coach/history');
		await openArchived(page);
		await expect(archivedRows(page)).toHaveCount(3);
	});
	await audit(page, 'an archived conversation', async () => {
		await openThread(page, archivedId);
		await expect(page.getByTestId('archived-foot')).toBeVisible();
		// An archived conversation is read-only: its name is not a control, and nothing can be typed.
		await expect(threadName(page)).toHaveCount(0);
		await expect(page.getByTestId('composer')).toHaveCount(0);
	});
}

/** axe on the page as it is, in the dark and the light theme (reloaded, so history state stays). */
async function auditThemes(page: Page, label: string) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await page.reload();
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(400); // transitions settle: contrast on final colours
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe on ${label}, ${theme}`).toEqual([]);
	}
}

/** axe on what is on screen, in the dark and the light theme, each opened by `open`. */
async function audit(page: Page, label: string, open: () => Promise<void>) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await open();
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(400); // the sheet's entrance settles: contrast on final colours
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe on ${label}, ${theme}`).toEqual([]);
	}
}

test('archive from the name goes to History with the conversation as one line with Undo, and Undo brings it back', async ({
	page,
	request
}, testInfo) => {
	const errors = trackConsoleErrors(page);
	const seeded = await seedCoach(request, 'bench-month');
	await openManageByName(page, seeded.threads.bench!);
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-manage-sheet');

	const archive = manageSheet(page).getByTestId('archive');
	await expect(archive).toContainText('Kept, read only');
	await archive.click();
	await expect(page).toHaveURL('/coach/history');
	await expect(manageSheet(page)).toBeHidden();
	// No toast: the line is History's own, first under Conversations, with its hairline and Undo.
	await expect(page.locator('.toast')).toHaveCount(0);
	await expect(threadRows(page)).toHaveCount(0);
	await expect(page.getByTestId('coach-empty')).toBeVisible();
	const line = page.getByTestId('just-archived');
	await expect(line).toHaveText(`${BENCH_QUESTION}, archived Undo`);
	const undo = page.getByTestId('archived-undo');
	await expect(undo).toHaveText('Undo');
	expect((await undo.boundingBox())!.height).toBeGreaterThanOrEqual(44);
	expect((await undo.boundingBox())!.width).toBeGreaterThanOrEqual(44);
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-archived-undo');
	await auditThemes(page, 'History with a conversation just archived');

	// It survives a reload (history state), and it is not a link: the conversation is under Archived.
	await page.reload();
	await expect(line).toBeVisible();
	await expect(line.getByRole('link')).toHaveCount(0);

	await undo.click();
	await expect(line).toHaveCount(0);
	await expect(threadRows(page)).toHaveCount(1);
	await expect(threadRows(page).first()).toContainText(BENCH_QUESTION);
	// Focus is on the restored row's link, and the page state is cleared with the line.
	await expect(threadRows(page).first()).toBeFocused();
	await page.reload();
	await expect(line).toHaveCount(0);
	await expect(threadRows(page)).toHaveCount(1);
	await expect(threadRows(page).first()).toContainText(BENCH_QUESTION);
	const [row] = await query<{ archived: boolean }>(
		`select archived_at is not null as archived from coach_threads`
	);
	expect(row!.archived).toBe(false);
	expect(errors).toEqual([]);
});

test('a failed Undo says so under the line, which stays, and Undo again brings the conversation back', async ({
	page,
	request
}) => {
	const seeded = await seedCoach(request, 'bench-month');
	let answered = 0;
	await openManageByName(page, seeded.threads.bench!);
	await manageSheet(page).getByTestId('archive').click();
	await expect(page.getByTestId('just-archived')).toBeVisible();
	await page.route(ACTION, async (route) => {
		answered += 1;
		if (answered === 1) return route.fulfill({ status: 500, body: '' });
		return route.continue();
	});
	const undo = page.getByTestId('archived-undo');
	await undo.click();
	const failed = page.getByTestId('undo-failed');
	await expect(failed).toHaveText('That didn’t go through. Nothing has changed.');
	await expect(failed).toHaveAttribute('role', 'alert');
	await expect(page.getByTestId('just-archived')).toBeVisible();
	await expect(undo).not.toHaveAttribute('aria-busy', /.*/);
	await undo.click();
	await expect(page.getByTestId('just-archived')).toHaveCount(0);
	await expect(failed).toHaveCount(0);
	await expect(threadRows(page)).toHaveCount(1);
	expect(answered).toBe(2);
});

test('an Undo answered after the owner has gone to Usage and back loads the list again, without the line', async ({
	page,
	request
}) => {
	const seeded = await seedCoach(request, 'bench-month');
	await openManageByName(page, seeded.threads.bench!);
	await manageSheet(page).getByTestId('archive').click();
	await expect(page.getByTestId('just-archived')).toBeVisible();
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route(ACTION, async (route) => {
		await held;
		await route.continue();
	});
	await page.getByTestId('archived-undo').click();
	await expect(page.getByTestId('archived-undo')).toHaveAttribute('aria-busy', 'true');
	// Away, and back to the History page this answer was sent from, which still shows the line
	// (its data was read before the answer).
	await page.getByTestId('usage-link').click();
	await expect(page.getByTestId('usage-screen')).toBeVisible();
	await page.goBack();
	await expect(page.getByTestId('history-screen')).toBeVisible();
	await expect(page.getByTestId('just-archived')).toBeVisible();
	release();
	// The answer lands on a page that shows the list it changed: that list loads again.
	await expect(page.getByTestId('just-archived')).toHaveCount(0);
	await expect(threadRows(page)).toHaveCount(1);
	await expect(threadRows(page).first()).toContainText(BENCH_QUESTION);
});

test('an Undo answered while the owner is still on Usage reloads nothing and leaves them there', async ({
	page,
	request
}) => {
	const seeded = await seedCoach(request, 'bench-month');
	await openManageByName(page, seeded.threads.bench!);
	await manageSheet(page).getByTestId('archive').click();
	await expect(page.getByTestId('just-archived')).toBeVisible();
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route(ACTION, async (route) => {
		await held;
		await route.continue();
	});
	await page.getByTestId('archived-undo').click();
	await expect(page.getByTestId('archived-undo')).toHaveAttribute('aria-busy', 'true');
	await page.getByTestId('usage-link').click();
	await expect(page.getByTestId('usage-screen')).toBeVisible();
	const reads: string[] = [];
	page.on('request', (r) => {
		if (/\/coach\/(usage|history)\/__data\.json/.test(r.url())) reads.push(r.url());
	});
	release();
	// The answer is the owner's on the page that sent it, which is gone: it acts on nothing here. An
	// unguarded answer would load Usage again (invalidateAll reads the page the owner is on).
	await expect
		.poll(async () => {
			const [row] = await query<{ archived: boolean }>(
				`select archived_at is not null as archived from coach_threads`
			);
			return row!.archived;
		})
		.toBe(false);
	await page.waitForTimeout(600);
	expect(reads).toEqual([]);
	await expect(page).toHaveURL(/\/coach\/usage$/);
	await expect(page.getByTestId('usage-screen')).toBeVisible();
});

test('the name is a button in the conversation’s heading, and Manage is titled by it', async ({
	page,
	request
}) => {
	const seeded = await seedCoach(request, 'bench-month');
	await openThread(page, seeded.threads.bench!);
	const heading = page.getByRole('heading', { level: 1 });
	await expect(heading).toHaveText(BENCH_QUESTION);
	// The button is inside the one heading, named by the conversation and described by what it does.
	const name = heading.getByRole('button', { name: BENCH_QUESTION });
	await expect(name).toHaveAttribute('data-testid', 'thread-name');
	await expect(name).toHaveAttribute('aria-haspopup', 'dialog');
	await expect(name).toHaveAccessibleDescription('Rename or archive this conversation');
	expect((await name.boundingBox())!.height).toBeGreaterThanOrEqual(44);

	await name.click();
	await expect(manageSheet(page)).toBeVisible();
	await expect(manageSheet(page)).toHaveAccessibleName(BENCH_QUESTION);
	await expect(manageSheet(page).getByTestId('rename-thread')).toContainText('Rename');
	await expect(manageSheet(page).getByTestId('archive')).toContainText('Archive');
	const fresh = manageSheet(page).getByTestId('new-chat-row');
	await expect(fresh).toContainText('Start a new chat');
	await expect(fresh).toHaveAttribute('href', '/coach');

	// Start a new chat leaves for the greeting, where the name is plain text again.
	await fresh.click();
	await expect(page).toHaveURL('/coach');
	await expect(manageSheet(page)).toBeHidden();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Coach');
	await expect(threadName(page)).toHaveCount(0);
});

test('the name opens Manage from the keyboard, and Escape gives focus back to it', async ({
	page,
	request
}) => {
	const seeded = await seedCoach(request, 'bench-month');
	await openThread(page, seeded.threads.bench!);
	await threadName(page).focus();
	await page.keyboard.press('Enter');
	await expect(manageSheet(page)).toBeVisible();
	await page.keyboard.press('Escape');
	await expect(manageSheet(page)).toBeHidden();
	await expect(threadName(page)).toBeFocused();
});

test('archiving the 21st conversation from its own page takes it out of History after Show older', async ({
	page
}) => {
	await manyOpen(22);
	await gotoHydrated(page, '/coach/history');
	await expect(threadRows(page)).toHaveCount(20);
	await page.getByTestId('show-older').click();
	await expect(threadRows(page)).toHaveCount(22);
	await expect(page.getByTestId('show-older')).toHaveCount(0);
	await threadRows(page).filter({ hasText: 'Question 21' }).click();
	await expect(page).toHaveURL(/\/coach\/[0-9a-f-]{36}$/);
	await threadName(page).click();
	await expect(manageSheet(page)).toBeVisible();
	await manageSheet(page).getByTestId('archive').click();
	await expect(page).toHaveURL('/coach/history');
	await expect(page.getByTestId('just-archived')).toContainText('Question 21, archived');
	await expect(threadRows(page)).toHaveCount(20);
	await expect(page.getByTestId('show-older')).toBeVisible();
	await page.getByTestId('show-older').click();
	// The 21st is archived: the one conversation left below the first 20 is shown, Show older goes,
	// and the line is the only trace of the archived one.
	await expect(threadRows(page)).toHaveCount(21);
	await expect(threadRows(page).filter({ hasText: 'Question 21' })).toHaveCount(0);
	await expect(page.getByTestId('show-older')).toHaveCount(0);

	// Undo brings it back below the first 20, where the list does not show it yet: the line goes
	// with the answer, and not only until a reload (the entry's page state is cleared, not just the
	// page's).
	await page.getByTestId('archived-undo').click();
	await expect(page.getByTestId('just-archived')).toHaveCount(0);
	await page.reload();
	await expect(page.getByTestId('just-archived')).toHaveCount(0);
	await expect(threadRows(page)).toHaveCount(20);
	await expect(page.getByTestId('show-older')).toBeVisible();
	const [back] = await query<{ archived: boolean }>(
		`select archived_at is not null as archived from coach_threads where title = 'Question 21'`
	);
	expect(back!.archived).toBe(false);
});

test('an archived conversation is under Archived, opens read-only, and Bring it back returns it', async ({
	page,
	request
}, testInfo) => {
	const seeded = await seedCoach(request, 'bench-month');
	await openManageByName(page, seeded.threads.bench!);
	await manageSheet(page).getByTestId('archive').click();
	await expect(page).toHaveURL('/coach/history');
	await expect(threadRows(page)).toHaveCount(0);

	await openArchived(page);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Archived');
	await expect(page.getByTestId('archived-empty')).toHaveCount(0);
	await expect(archivedRows(page)).toHaveCount(1);
	await expect(archivedRows(page).first()).toContainText(BENCH_QUESTION);
	await expect(archivedRows(page).first()).toContainText('Today');
	await expect(page.getByTestId('back-to-history')).toHaveAttribute('href', '/coach/history');
	await captureScreen(page, testInfo, 'coach-archived-list');
	await archivedRows(page).first().click();

	await expect(page).toHaveURL(`/coach/${seeded.threads.bench}`);
	// The top line is the way back; the name is the one heading, visually hidden, and no control.
	await expect(page.getByTestId('back-to-archived')).toHaveAttribute(
		'href',
		'/coach/history/archived'
	);
	await expect(page.getByTestId('back-to-archived')).toContainText('Archived');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(BENCH_QUESTION);
	await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
	await expect(threadName(page)).toHaveCount(0);
	await expect(page.getByTestId('coach-history')).toHaveCount(0);
	await expect(page.getByTestId('coach-message')).toContainText('Bench press');
	// No composer, and no banner: one line and one quiet button at the foot.
	await expect(page.getByTestId('composer')).toHaveCount(0);
	await expect(message(page)).toHaveCount(0);
	const foot = page.getByTestId('archived-foot');
	await expect(foot).toContainText('Archived today. Bring it back to carry on.');
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-archived-thread');

	const bring = foot.getByRole('button', { name: 'Bring it back' });
	await expect(bring).toHaveAttribute('data-variant', 'secondary');
	await bring.click();
	await expect(foot).toHaveCount(0);
	await expect(message(page)).toBeEnabled();
	await expect(message(page)).toHaveAttribute('placeholder', 'Ask your coach');
	await expect(message(page)).toBeFocused();
	await expect(page).toHaveURL(`/coach/${seeded.threads.bench}`);
	await expect(threadName(page)).toBeVisible();
	await page.getByTestId('coach-history').click();
	await expect(threadRows(page)).toHaveCount(1);
	await expect(threadRows(page).first()).toContainText(BENCH_QUESTION);
});

test('the Archived page pages, and a conversation brought back leaves it with Show older still reaching the end', async ({
	page,
	request
}) => {
	await seedCoach(request, 'archived-threads');
	await manyArchived(20);
	await gotoHydrated(page, '/coach/history');
	await expect(page.getByTestId('coach-empty')).toBeVisible();
	await openArchived(page);
	await expect(archivedRows(page)).toHaveCount(20);
	await expect(archivedRows(page).first()).toContainText(NEWEST_ARCHIVED);
	// A row has no action of its own: the page's last row is opened and brought back from its page.
	await archivedRows(page).last().click();
	await expect(page.getByTestId('archived-foot')).toBeVisible();
	await page.getByTestId('unarchive').click();
	await expect(page.getByTestId('archived-foot')).toHaveCount(0);
	await page.getByTestId('coach-history').click();
	await expect(threadRows(page)).toHaveCount(1);
	await expect(threadRows(page).first()).toContainText('Archived question 17');
	await openArchived(page);
	// The brought-back row left the list, so the next conversation joined the page's end.
	await expect(archivedRows(page)).toHaveCount(20);
	await expect(archivedRows(page).filter({ hasText: 'Archived question 17' })).toHaveCount(0);
	await page.getByTestId('archived-older').click();
	await expect(archivedRows(page)).toHaveCount(22);
	await expect(archivedRows(page).last()).toContainText('Archived question 20');
	await expect(page.getByTestId('archived-older')).toHaveCount(0);
});

test('a fresh owner’s Archived page says nothing is archived yet', async ({ page }, testInfo) => {
	await gotoHydrated(page, '/coach/history');
	await openArchived(page);
	await expect(page.getByTestId('archived-empty')).toHaveText('Nothing archived yet');
	await expect(archivedRows(page)).toHaveCount(0);
	await expect(page.getByTestId('archived-older')).toHaveCount(0);
	await captureScreen(page, testInfo, 'coach-archived-empty');
});

test('the conversation sheets, the Archived page and an archived conversation have no WCAG A/AA violations', async ({
	page,
	request
}) => {
	const seeded = await seedCoach(request, 'archived-threads');
	const openId = await oneOpen();
	await gotoHydrated(page, '/coach/history');
	await auditManaging(page, seeded.threads.archived1!, openId);
});

test.describe('with the network in the test’s hands', () => {
	// page.route never sees a request from a page the service worker controls on WebKit.
	test.use({ serviceWorkers: 'block' });

	test('rename is busy while it saves, then the new name persists after a reload', async ({
		page,
		request
	}, testInfo) => {
		const seeded = await seedCoach(request, 'bench-month');
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});

		await openManageByName(page, seeded.threads.bench!);
		await openRename(page);
		const field = renameSheet(page).getByRole('textbox', { name: 'Name' });
		await expect(field).toHaveValue(BENCH_QUESTION);
		await field.fill('Bench block');
		const save = renameSheet(page).getByRole('button', { name: 'Save', exact: true });
		await save.click();
		await expect(save).toHaveAttribute('aria-busy', 'true');
		await page.evaluate(async () => {
			while (document.fonts.status !== 'loaded') await new Promise((r) => setTimeout(r, 20));
		});
		await captureScreen(page, testInfo, 'coach-rename-pending');
		release();

		await expect(renameSheet(page)).toBeHidden();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bench block');
		await expect(threadName(page)).toBeFocused();
		await page.reload();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bench block');
		await page.getByTestId('coach-history').click();
		await expect(threadRows(page).first()).toContainText('Bench block');
		await expect(threadRows(page).first()).not.toContainText(BENCH_QUESTION);
	});

	test('Save stays busy until the Rename sheet has closed: nothing is sent while the page loads again', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		let posts = 0;
		await page.route(ACTION, (route) => {
			posts += 1;
			return route.continue();
		});
		await openManageByName(page, seeded.threads.bench!);
		await openRename(page);
		const field = renameSheet(page).getByRole('textbox', { name: 'Name' });
		await field.fill('Bench block');
		// The page's read after the save is held, so the sheet is open while the page loads again.
		let reading!: () => void;
		const asked = new Promise<void>((resolve) => (reading = resolve));
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(`**/coach/${seeded.threads.bench}/__data.json*`, async (route) => {
			reading();
			await held;
			await route.continue();
		});
		const save = renameSheet(page).getByRole('button', { name: 'Save', exact: true });
		await save.click();
		await asked;
		await expect(renameSheet(page)).toBeVisible();
		await expect(save).toHaveAttribute('aria-busy', 'true');
		await expect(save).toBeDisabled();
		await field.press('Enter');
		expect(posts, 'a second Save or Enter sends nothing').toBe(1);
		release();
		await expect(renameSheet(page)).toBeHidden();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bench block');
		expect(posts).toBe(1);
	});

	test('a failed rename says so, and Save sends it again', async ({ page, request }, testInfo) => {
		const seeded = await seedCoach(request, 'bench-month');
		let answered = 0;
		await page.route(ACTION, async (route) => {
			answered += 1;
			if (answered === 1) return route.fulfill({ status: 500, body: '' });
			return route.continue();
		});
		await openManageByName(page, seeded.threads.bench!);
		await openRename(page);
		await renameSheet(page).getByRole('textbox', { name: 'Name' }).fill('Bench block');
		const save = renameSheet(page).getByRole('button', { name: 'Save', exact: true });
		await save.click();
		const failed = page.getByTestId('rename-failed');
		await expect(failed).toHaveText('That didn’t go through. Nothing has changed.');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(BENCH_QUESTION);
		await captureScreen(page, testInfo, 'coach-rename-failed');
		// There is no Try again: Save is the one way, and it sends the same name again.
		await expect(renameSheet(page).getByRole('button', { name: 'Try again' })).toHaveCount(0);
		await expect(save).toBeEnabled();
		await save.click();
		await expect(renameSheet(page)).toBeHidden();
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bench block');
		expect(answered).toBe(2);
	});

	test('a blank name cannot be saved', async ({ page, request }) => {
		const seeded = await seedCoach(request, 'bench-month');
		await openManageByName(page, seeded.threads.bench!);
		await openRename(page);
		await renameSheet(page).getByRole('textbox', { name: 'Name' }).fill('   ');
		await expect(renameSheet(page).getByText('Give it a name')).toBeVisible();
		await expect(
			renameSheet(page).getByRole('button', { name: 'Save', exact: true })
		).toBeDisabled();
	});

	test('a failed archive says so in Manage, and the row sends it again', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		let answered = 0;
		await page.route(ACTION, async (route) => {
			answered += 1;
			if (answered === 1) return route.fulfill({ status: 500, body: '' });
			return route.continue();
		});
		await openManageByName(page, seeded.threads.bench!);
		const archive = manageSheet(page).getByTestId('archive');
		await archive.click();
		const failed = page.getByTestId('archive-failed');
		await expect(failed).toHaveText('That didn’t go through. Nothing has changed.');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(manageSheet(page)).toBeVisible();
		await expect(archive).toContainText('Kept, read only');
		await archive.click();
		await expect(page).toHaveURL('/coach/history');
		await expect(threadRows(page)).toHaveCount(0);
		expect(answered).toBe(2);
	});

	test('an archive answered after the owner has gone elsewhere does not take them to History, and a toast offers Undo', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});
		await openManageByName(page, seeded.threads.bench!);
		const archive = manageSheet(page).getByTestId('archive');
		await archive.click();
		await expect(archive).toContainText('Archiving…');
		await expect(archive).toHaveAttribute('aria-busy', 'true');
		// Escape closes the sheet, not the archive; the owner goes to Today before it is answered.
		await page.keyboard.press('Escape');
		await expect(manageSheet(page)).toBeHidden();
		await page
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: 'Today', exact: true })
			.click();
		await expect(page).toHaveURL(/\/today$/);
		release();
		// No line (History is not where they are): the toast is the way back, for this case only.
		const toast = toastWith(page, 'Conversation archived');
		await expect(toast).toBeVisible();
		await expect(page).toHaveURL(/\/today$/);
		await expect(page.getByTestId('just-archived')).toHaveCount(0);
		const [row] = await query<{ archived: boolean }>(
			`select archived_at is not null as archived from coach_threads`
		);
		expect(row!.archived).toBe(true);
		await toast.getByRole('button', { name: 'Undo' }).click();
		await expect
			.poll(async () => {
				const [after] = await query<{ archived: boolean }>(
					`select archived_at is not null as archived from coach_threads`
				);
				return after!.archived;
			})
			.toBe(false);
		await expect(page).toHaveURL(/\/today$/);
	});

	test('an archive answered after the owner has gone to History shows the line there, with Undo, over a reload', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});
		await openManageByName(page, seeded.threads.bench!);
		await manageSheet(page).getByTestId('archive').click();
		await expect(manageSheet(page).getByTestId('archive')).toHaveAttribute('aria-busy', 'true');
		await page.keyboard.press('Escape');
		await expect(manageSheet(page)).toBeHidden();
		await page.getByTestId('coach-history').click();
		await expect(page).toHaveURL(`/coach/history?from=${seeded.threads.bench}`);
		await expect(threadRows(page)).toHaveCount(1);
		release();
		// The answer lands on the page that shows the list it changed: the row goes and the line
		// says it, in place (the owner stays where they went), with Undo, and it survives a reload.
		await expect(threadRows(page)).toHaveCount(0);
		await expect(page).toHaveURL(`/coach/history?from=${seeded.threads.bench}`);
		const line = page.getByTestId('just-archived');
		await expect(line).toHaveText(`${BENCH_QUESTION}, archived Undo`);
		await expect(page.locator('.toast')).toHaveCount(0);
		await page.reload();
		await expect(line).toBeVisible();
		await page.getByTestId('archived-undo').click();
		await expect(line).toHaveCount(0);
		await expect(threadRows(page)).toHaveCount(1);
	});

	test('an archive answered while a row on History is opening leaves that tap alone, and a toast offers Undo', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});
		await openManageByName(page, seeded.threads.bench!);
		await manageSheet(page).getByTestId('archive').click();
		await expect(manageSheet(page).getByTestId('archive')).toHaveAttribute('aria-busy', 'true');
		await page.keyboard.press('Escape');
		await expect(manageSheet(page)).toBeHidden();
		await page.getByTestId('coach-history').click();
		await expect(page).toHaveURL(`/coach/history?from=${seeded.threads.bench}`);

		// A tap on a row of History is on its way when the answer lands.
		let arrive!: () => void;
		const arriving = new Promise<void>((resolve) => (arrive = resolve));
		await page.route('**/coach/usage/__data.json*', async (route) => {
			await arriving;
			await route.continue();
		});
		await page.getByTestId('usage-link').click();
		await expect(page.getByTestId('usage-link')).toHaveAttribute('aria-busy', 'true');
		release();

		// The answer does not start a navigation of its own, which would cancel the tap: the page
		// loads again and the toast is the way back. The tap then arrives where it was going.
		const toast = toastWith(page, 'Conversation archived');
		await expect(toast).toBeVisible();
		await expect(page.getByTestId('just-archived')).toHaveCount(0);
		arrive();
		await expect(page).toHaveURL(/\/coach\/usage$/);
		await toast.getByRole('button', { name: 'Undo' }).click();
		await expect
			.poll(async () => {
				const [after] = await query<{ archived: boolean }>(
					`select archived_at is not null as archived from coach_threads`
				);
				return after!.archived;
			})
			.toBe(false);
	});

	test('an archive answered while the owner is on the way off the conversation leaves that tap alone, and a toast offers Undo', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});
		await openManageByName(page, seeded.threads.bench!);
		await manageSheet(page).getByTestId('archive').click();
		await expect(manageSheet(page).getByTestId('archive')).toHaveAttribute('aria-busy', 'true');
		await page.keyboard.press('Escape');
		await expect(manageSheet(page)).toBeHidden();

		// Today is on its way (its data is held) when the answer lands.
		let arrive!: () => void;
		const arriving = new Promise<void>((resolve) => (arrive = resolve));
		let asked = false;
		await page.route('**/today/__data.json*', async (route) => {
			asked = true;
			await arriving;
			await route.continue();
		});
		await page
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: 'Today', exact: true })
			.click();
		await expect.poll(() => asked).toBe(true);
		release();
		await expect
			.poll(async () => {
				const [row] = await query<{ archived: boolean }>(
					`select archived_at is not null as archived from coach_threads`
				);
				return row!.archived;
			})
			.toBe(true);
		// The answer does not take over the navigation: it waits for it, and the owner arrives at
		// Today, not at History.
		await expect(page).toHaveURL(`/coach/${seeded.threads.bench}`);
		arrive();
		await expect(page).toHaveURL(/\/today$/);
		const toast = toastWith(page, 'Conversation archived');
		await expect(toast).toBeVisible();
		await expect(page).toHaveURL(/\/today$/);
		await expect(page.getByTestId('just-archived')).toHaveCount(0);
		await toast.getByRole('button', { name: 'Undo' }).click();
		await expect
			.poll(async () => {
				const [after] = await query<{ archived: boolean }>(
					`select archived_at is not null as archived from coach_threads`
				);
				return after!.archived;
			})
			.toBe(false);
	});

	test('an archive answered back on a History that shows an earlier archived line keeps that line, and a toast offers Undo', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		await postTurn(request, 'Is my week on track?');
		// The first is archived from its own page: History says so, with Undo.
		await openManageByName(page, seeded.threads.bench!);
		await manageSheet(page).getByTestId('archive').click();
		const line = page.getByTestId('just-archived');
		await expect(line).toHaveText(`${BENCH_QUESTION}, archived Undo`);
		await expect(threadRows(page)).toHaveCount(1);

		// The other is opened and archived, and the owner is back on History (its entry, with the
		// line) before the answer lands.
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});
		await threadRows(page).first().click();
		await expect(page).toHaveURL(/\/coach\/[0-9a-f-]{36}$/);
		await threadName(page).click();
		await expect(manageSheet(page)).toBeVisible();
		await manageSheet(page).getByTestId('archive').click();
		await expect(manageSheet(page).getByTestId('archive')).toHaveAttribute('aria-busy', 'true');
		await page.keyboard.press('Escape');
		await expect(manageSheet(page)).toBeHidden();
		await page.goBack();
		await expect(page).toHaveURL('/coach/history');
		await expect(line).toBeVisible();
		release();

		// The earlier line and its Undo stay: the answer loads the page again without resetting what
		// it shows, and the toast is the way back for the second.
		const toast = toastWith(page, 'Conversation archived');
		await expect(toast).toBeVisible();
		await expect(line).toHaveText(`${BENCH_QUESTION}, archived Undo`);
		await expect(page.getByTestId('archived-undo')).toBeVisible();
		await expect(threadRows(page)).toHaveCount(0);
	});

	test('a press that is still waiting for the sheet’s code never opens it on another conversation', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		const otherId = await oneOpen();
		const { sheet } = await holdChunks(page, { sheet: /rename-thread/ });
		await openThread(page, seeded.threads.bench!);
		await threadName(page).click();
		await expect.poll(sheet.seen, 'the press asks for the sheet’s code').toBe(true);
		// Another conversation opens in this page, by a link as the page's own would be.
		await page.evaluate((href) => {
			const link = document.createElement('a');
			link.href = href;
			document.body.append(link);
			link.click();
			link.remove();
		}, `/coach/${otherId}`);
		await expect(page).toHaveURL(`/coach/${otherId}`);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(OPEN_TITLE);
		// The held chunk is the only script still in flight: wait for it to land and run, then two
		// frames, so a stale press would have mounted the sheet by the time it is asserted hidden.
		const landed = page.waitForEvent(
			'requestfinished',
			(r) => r.resourceType() === 'script' && r.url().includes('/_app/immutable/')
		);
		sheet.release();
		await landed;
		await page.evaluate(
			() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
		);
		await expect(manageSheet(page)).toBeHidden();
		// Its own press still opens it, on this conversation.
		await threadName(page).click();
		await expect(manageSheet(page)).toBeVisible();
		await expect(manageSheet(page)).toHaveAccessibleName(OPEN_TITLE);
	});

	test('while it goes back to the greeting the name is not a control, and the greeting has none', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		await openManageByName(page, seeded.threads.bench!);
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/coach/__data.json*', async (route) => {
			await held;
			await route.continue();
		});
		await manageSheet(page).getByTestId('new-chat-row').click();
		await expect(page.getByTestId('coach-screen')).toHaveAttribute('aria-busy', 'true');
		await expect(threadName(page)).toHaveCount(0);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Coach');
		release();
		await expect(page).toHaveURL('/coach');
		await expect(page.getByTestId('coach-screen')).not.toHaveAttribute('aria-busy');
		await expect(threadName(page)).toHaveCount(0);
	});

	test('an Archived page whose load failed says so, and Try again lists them', async ({
		page,
		request
	}, testInfo) => {
		await seedCoach(request, 'archived-threads');
		await gotoHydrated(page, '/coach/history');
		// The load's own soft failure: a 200 whose page data is { failed: true } (devalue's form).
		let answered = 0;
		await page.route('**/coach/history/archived/__data.json*', async (route) => {
			answered += 1;
			if (answered > 1) return route.continue();
			const response = await route.fetch();
			const body = (await response.json()) as { nodes: { data: unknown }[] };
			body.nodes.at(-1)!.data = [{ failed: 1 }, true];
			await route.fulfill({ response, json: body });
		});
		await page.getByTestId('archived-link').click();
		const failed = page.getByTestId('archived-failed');
		await expect(failed).toContainText('Your archived conversations didn’t load');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(
			'Your archived conversations didn’t load'
		);
		await captureScreen(page, testInfo, 'coach-archived-failed');
		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(archivedRows(page)).toHaveCount(3);
		await expect(failed).toHaveCount(0);
		await expect(page.getByRole('heading', { level: 1 })).toHaveText('Archived');
		expect(answered).toBe(2);
	});

	test('a failed unarchive says so on the foot, whose button reads Try again and keeps focus', async ({
		page,
		request
	}, testInfo) => {
		const seeded = await seedCoach(request, 'archived-threads');
		let answered = 0;
		await page.route(ACTION, async (route) => {
			answered += 1;
			if (answered === 1) return route.fulfill({ status: 500, body: '' });
			return route.continue();
		});
		await openThread(page, seeded.threads.archived1!);
		const foot = page.getByTestId('archived-foot');
		await foot.getByRole('button', { name: 'Bring it back' }).click();
		const failed = foot.getByTestId('unarchive-failed');
		await expect(failed).toHaveText('That didn’t go through. Nothing has changed.');
		await expect(failed).toHaveAttribute('role', 'alert');
		const retry = foot.getByRole('button', { name: 'Try again' });
		await expect(retry).toBeFocused();
		await captureScreen(page, testInfo, 'coach-unarchive-failed');
		await retry.click();
		await expect(foot).toHaveCount(0);
		await expect(message(page)).toBeEnabled();
		await expect(message(page)).toBeFocused();
		expect(answered).toBe(2);
	});

	test('a Bring it back answered after the owner has gone to another conversation page acts on nothing', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'archived-threads');
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});
		await openThread(page, seeded.threads.archived1!);
		const bring = page.getByTestId('archived-foot').getByRole('button', { name: 'Bring it back' });
		await bring.click();
		await expect(bring).toHaveAttribute('aria-busy', 'true');
		// To /coach, which has a composer: a late answer that acted would reload this page and put
		// focus in its field.
		await page
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: 'Coach', exact: true })
			.click();
		await expect(page).toHaveURL('/coach');
		await expect(message(page)).toBeEnabled();
		await message(page).blur();
		const loads: string[] = [];
		page.on('request', (r) => {
			if (r.url().includes('__data.json')) loads.push(r.url());
		});
		const answered = page.waitForResponse(
			(r) => ACTION(new URL(r.url())) && r.request().method() === 'POST'
		);
		release();
		await answered;
		// It was brought back all the same, and the page the owner is on is not touched.
		await expect
			.poll(async () => {
				const [row] = await query<{ archived: boolean }>(
					`select archived_at is not null as archived from coach_threads where id = $1`,
					[seeded.threads.archived1!]
				);
				return row!.archived;
			})
			.toBe(false);
		await page.evaluate(
			() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
		);
		expect(loads, 'no page data is read again').toEqual([]);
		await expect(page).toHaveURL('/coach');
		await expect(message(page)).not.toBeFocused();
	});

	test('a Bring it back answered after the owner has gone to the Archived page lists it again, without the row', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'archived-threads');
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});
		await openThread(page, seeded.threads.archived1!);
		const bring = page.getByTestId('archived-foot').getByRole('button', { name: 'Bring it back' });
		await bring.click();
		await expect(bring).toHaveAttribute('aria-busy', 'true');
		await page.getByTestId('back-to-archived').click();
		await expect(page).toHaveURL('/coach/history/archived');
		// The page was read while the write was still waiting: it lists all three.
		await expect(archivedRows(page)).toHaveCount(3);
		release();
		await expect(archivedRows(page)).toHaveCount(2);
		await expect(archivedRows(page).filter({ hasText: OLDEST_ARCHIVED })).toHaveCount(0);
		await expect(page).toHaveURL('/coach/history/archived');
		await expect(page.getByTestId('composer')).toHaveCount(0);
	});

	test('a Bring it back answered while the owner is on the way to the Archived page lists it again once it is open', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'archived-threads');
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(ACTION, async (route) => {
			await held;
			await route.continue();
		});
		await openThread(page, seeded.threads.archived1!);
		// The page's data is read now, before the write commits, and arrives after the answer.
		let arrive!: () => void;
		const arriving = new Promise<void>((resolve) => (arrive = resolve));
		let read = false;
		await page.route('**/coach/history/archived/__data.json*', async (route) => {
			const response = await route.fetch();
			read = true;
			await arriving;
			await route.fulfill({ response });
		});
		const bring = page.getByTestId('archived-foot').getByRole('button', { name: 'Bring it back' });
		await bring.click();
		await expect(bring).toHaveAttribute('aria-busy', 'true');
		await page.getByTestId('back-to-archived').click();
		await expect.poll(() => read).toBe(true);
		await expect(page).toHaveURL(`/coach/${seeded.threads.archived1}`);
		release();
		await expect
			.poll(async () => {
				const [row] = await query<{ archived: boolean }>(
					`select archived_at is not null as archived from coach_threads where id = $1`,
					[seeded.threads.archived1!]
				);
				return row!.archived;
			})
			.toBe(false);
		arrive();
		await expect(page).toHaveURL('/coach/history/archived');
		await expect(archivedRows(page)).toHaveCount(2);
		await expect(archivedRows(page).filter({ hasText: OLDEST_ARCHIVED })).toHaveCount(0);
		await expect(page.getByTestId('composer')).toHaveCount(0);
	});

	test('Bring it back stays busy while the page loads again: a second press sends nothing', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'archived-threads');
		let posts = 0;
		await page.route(ACTION, (route) => {
			posts += 1;
			return route.continue();
		});
		await openThread(page, seeded.threads.archived1!);
		// The page's read after the write is held, so the foot is still there while it loads.
		let reading!: () => void;
		const asked = new Promise<void>((resolve) => (reading = resolve));
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(`**/coach/${seeded.threads.archived1}/__data.json*`, async (route) => {
			reading();
			await held;
			await route.continue();
		});
		const bring = page.getByTestId('archived-foot').getByRole('button', { name: 'Bring it back' });
		await bring.click();
		await asked;
		await expect(bring).toHaveAttribute('aria-busy', 'true');
		await bring.click();
		await bring.press('Enter');
		expect(posts, 'a second press sends nothing').toBe(1);
		release();
		await expect(page.getByTestId('archived-foot')).toHaveCount(0);
		await expect(message(page)).toBeEnabled();
		await expect(message(page)).toBeFocused();
		expect(posts).toBe(1);
	});

	test('leaving an archived conversation for the greeting shows no composer until the greeting’s data lands', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'archived-threads');
		await openThread(page, seeded.threads.archived1!);
		await expect(page.getByTestId('archived-foot')).toBeVisible();
		await expect(page.getByTestId('composer')).toHaveCount(0);
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/coach/__data.json*', async (route) => {
			await held;
			await route.continue();
		});
		await page
			.getByRole('navigation', { name: 'Primary' })
			.getByRole('link', { name: 'Coach', exact: true })
			.click();
		await expect(page.getByTestId('coach-screen')).toHaveAttribute('aria-busy', 'true');
		await expect(page.getByTestId('composer')).toHaveCount(0);
		release();
		await expect(page).toHaveURL('/coach');
		await expect(message(page)).toBeEnabled();
		await expect(message(page)).toHaveAttribute('placeholder', 'Ask your coach');
	});

	test('Show older is busy while it loads, says so when it fails, and its retry adds the rest and moves focus to the first new row', async ({
		page,
		request
	}, testInfo) => {
		await seedCoach(request, 'archived-threads');
		await manyArchived(20);
		await gotoHydrated(page, '/coach/history');
		await openArchived(page);
		await expect(archivedRows(page)).toHaveCount(20);
		// The first older page is held, then fails as the load's own soft failure ({ failed: true }).
		let reads = 0;
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/coach/history/archived/__data.json*', async (route) => {
			if (!new URL(route.request().url()).searchParams.has('before')) return route.continue();
			reads += 1;
			if (reads > 1) return route.continue();
			await held;
			const response = await route.fetch();
			const body = (await response.json()) as { nodes: { data: unknown }[] };
			body.nodes.at(-1)!.data = [{ failed: 1 }, true];
			await route.fulfill({ response, json: body });
		});
		const older = page.getByTestId('archived-older');
		const failed = page.getByTestId('archived-older-failed');
		await older.click();
		await expect(older).toHaveAttribute('aria-busy', 'true');
		await expect(page.getByRole('status').filter({ hasText: 'Loading older' })).toHaveCount(1);
		release();
		await expect(failed).toHaveText('Couldn’t load your archived conversations.');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(older).not.toHaveAttribute('aria-busy');
		await expect(archivedRows(page)).toHaveCount(20);
		await captureScreen(page, testInfo, 'coach-archived-older-failed');
		// Show older is the retry: it adds the last three, which take the button and focus with it.
		await older.click();
		await expect(archivedRows(page)).toHaveCount(23);
		await expect(failed).toHaveCount(0);
		await expect(older).toHaveCount(0);
		await expect(
			page.getByRole('status').filter({ hasText: '3 older conversations shown' })
		).toHaveCount(1);
		await expect(archivedRows(page).nth(20)).toContainText('Archived question 18');
		await expect(archivedRows(page).nth(20)).toBeFocused();
		expect(reads).toBe(2);
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('the Archived page is the readable column at x = 288, with focus rings and hover on its rows', async ({
		page,
		request
	}, testInfo) => {
		await seedCoach(request, 'archived-threads');
		await gotoHydrated(page, '/coach/history');
		await openArchived(page);
		await expect(archivedRows(page)).toHaveCount(3);

		// The shell's readable column: 560 px of text, 200 px right of the rail; no dialog.
		const box = (await page.getByTestId('archived-screen').boundingBox())!;
		const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
		expect(Math.abs(title.x - 288), `the title starts at ${title.x}px`).toBeLessThanOrEqual(1);
		expect(Math.abs(box.x - 288), `the page starts at ${box.x}px`).toBeLessThanOrEqual(1);
		expect(Math.abs(box.width - 560), `the page is ${box.width}px wide`).toBeLessThanOrEqual(1);
		await expect(page.getByRole('dialog')).toHaveCount(0);
		await expect(page.getByTestId('back-to-history')).toBeVisible();
		for (const row of await archivedRows(page).all())
			expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(59);

		// Tab from the back link reaches the first conversation's row, which shows the ring.
		const link = archivedRows(page).first();
		await page.getByTestId('back-to-history').focus();
		for (let i = 0; i < 10 && !(await link.evaluate((el) => el === document.activeElement)); i++)
			await page.keyboard.press('Tab');
		await expect(link).toBeFocused();
		await expect
			.poll(() => link.evaluate((el) => getComputedStyle(el).outlineStyle))
			.not.toBe('none');
		// Hover tints the row (ListRow's surface-2); the title is not underlined.
		await page.mouse.move(0, 0);
		const resting = await link.evaluate((el) => getComputedStyle(el).backgroundColor);
		await link.hover();
		await expect
			.poll(() => link.evaluate((el) => getComputedStyle(el).backgroundColor))
			.not.toBe(resting);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-archived-desktop');
	});

	test('an archived conversation’s foot is in the column, its button the column’s width', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'archived-threads');
		await openThread(page, seeded.threads.archived1!);
		const foot = page.getByTestId('archived-foot');
		await expect(foot).toBeVisible();
		await expect(page.getByRole('dialog')).toHaveCount(0);
		const [column, button] = [
			(await foot.boundingBox())!,
			(await foot.getByTestId('unarchive').boundingBox())!
		];
		expect(Math.abs(button.width - column.width), 'the button fills the foot').toBeLessThanOrEqual(
			1
		);
		expect(Math.abs(button.height - 60), 'a 60 px button').toBeLessThanOrEqual(2);
		await expectNoSideScroll(page);
	});

	test('the name opens Manage and Rename as centred 480 px dialogs, with a focus ring and hover', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		await openThread(page, seeded.threads.bench!);
		const name = threadName(page);

		// The name sits on the History link's line, a 44 px target.
		const [box, history] = [
			(await name.boundingBox())!,
			(await page.getByTestId('coach-history').boundingBox())!
		];
		expect(Math.abs(box.height - 44)).toBeLessThanOrEqual(1);
		expect(Math.abs(box.y + box.height / 2 - (history.y + history.height / 2))).toBeLessThanOrEqual(
			2
		);

		// Hover goes to the text colour; Tab reaches it and draws the ring.
		const colour = () => name.evaluate((el) => getComputedStyle(el).color);
		const quiet = await colour();
		await name.hover();
		await expect.poll(colour).not.toBe(quiet);
		await page.mouse.move(0, 0);
		for (let i = 0; i < 15 && !(await name.evaluate((el) => el === document.activeElement)); i++)
			await page.keyboard.press('Tab');
		await expect(name).toBeFocused();
		await expect
			.poll(() => name.evaluate((el) => getComputedStyle(el).outlineStyle))
			.not.toBe('none');

		await page.keyboard.press('Enter');
		await expect(manageSheet(page)).toBeVisible();
		await expectCentredDialog(manageSheet(page));
		await openRename(page);
		await expectCentredDialog(renameSheet(page));
		await expectNoSideScroll(page);
	});

	test('the sheets and an archived conversation have no WCAG A/AA violations on a desktop window', async ({
		page,
		request
	}, testInfo) => {
		const seeded = await seedCoach(request, 'archived-threads');
		const openId = await oneOpen();
		await gotoHydrated(page, '/coach/history');
		await auditManaging(page, seeded.threads.archived1!, openId);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-archived-thread-desktop');
	});
});
