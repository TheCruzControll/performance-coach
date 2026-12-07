/**
 * 'What the coach knows' (src/routes/(app)/profile/coach/), a page of Profile's reached from
 * History's About your coach row and from Profile's App group, read from the coaching memory by
 * the page's own load (v2/20b):
 * - 'I hate Bulgarian split squats' is saved to Profile → Exercises; a new conversation's list
 *   shows the dislike and the decision, and 'Which exercises do I avoid?' there cites it while
 *   that conversation holds none of the old one's messages: context persists through structured
 *   memory, not chat
 * - the knee-pain fixture's report is a row, and its sheet leads to its workout in History
 * - Forget this (v2/20c): on a pain report the sheet closes and the row is a line, `Back squat ·
 *   Knee, forgotten`, with Undo; a reload and a new conversation no longer have it while its
 *   workout still does; Undo brings the row, and the coach's memory, back. A refused forget or
 *   undo says so and goes again. What Profile holds has no Forget.
 * - a fresh owner sees 'I don’t know much about you yet', with Goals and Equipment
 * - opening the page is History's row busy ('Opening…'); a load that fails is the statement 'What
 *   the coach knows didn’t load' with its back link, and Try again loads the page
 * - Back is History from History and Profile from Profile; from 1024 px Profile's list sits beside
 *   the page with its row current, and the sheet is a 480 px centred dialog
 * - axe in both themes, on an iPhone and on a desktop window, on the page and on its sheet
 *
 * Serial: the coach rows and the faults are the one owner's and the one server's
 * (e2e/coach-support.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
	COACH_TZ,
	failScreenData,
	ownerMessages,
	query,
	resetCoach,
	seedCoach
} from './coach-support';
import { boxOf, DESKTOP, expectNoSideScroll, isDesktopPage } from './desktop';
import { captureScreen, gotoHydrated, trackConsoleErrors } from './support';

test.use({ timezoneId: COACH_TZ });

test.beforeEach(async ({ request }) => {
	await resetCoach(request);
});

test.afterAll(async ({ request }) => {
	await resetCoach(request);
});

const DISLIKE = 'I hate Bulgarian split squats';
const AVOID = 'Which exercises do I avoid?';
const SPLIT_SQUAT = /Bulgarian split squat/i;
/** A day as the rest of the app writes it ('Tue 10 Nov'), never 'Nov 10, 2026'. */
const DAY =
	/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d{1,2} (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/;

const sheet = (page: Page) => page.getByTestId('knows-sheet');
const composer = (page: Page) => page.getByRole('form', { name: 'Message your coach' });
/** The rows of one kind (a section of the old sheet): `data-kind` on each row. */
const rows = (page: Page, kind: string) =>
	page.locator(`[data-testid="knows-row"][data-kind="${kind}"]`);

/** What the coach knows, by URL: the page, with its title. */
async function openKnows(page: Page, path = '/profile/coach') {
	await gotoHydrated(page, path);
	await expect(page.getByTestId('knows-screen')).toBeVisible();
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('What the coach knows');
}

/** A row's sheet, opened from the row. */
async function openRow(page: Page, kind: string) {
	await rows(page, kind).getByRole('button').click();
	await expect(sheet(page)).toBeVisible();
}

/** Ask the coach and wait for the whole answer. */
async function ask(page: Page, text: string) {
	await composer(page).getByRole('textbox', { name: 'Message' }).fill(text);
	await composer(page).getByRole('button', { name: 'Send' }).click();
	await expect(page).toHaveURL(/\/coach\/[0-9a-f-]{36}$/);
	await expect(composer(page).getByRole('button', { name: 'Send' })).toBeVisible({
		timeout: 20_000
	});
	await expect(page.getByTestId('live-answer')).not.toHaveAttribute('aria-busy', 'true');
}

const threadOf = (page: Page) => new URL(page.url()).pathname.split('/').at(-1)!;

/** axe (WCAG 2.1 A/AA) on what is showing, once the sheet's entrance and the fonts have settled. */
async function expectNoViolations(page: Page, what: string) {
	await page.evaluate(() => document.fonts.ready);
	// Contrast is read on final colours: the sheet's entrance is settled.
	await expect
		.poll(() =>
			page.evaluate(() => document.getAnimations().every((a) => a.playState !== 'running'))
		)
		.toBe(true);
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	const found = violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
	expect(found, `axe on what the coach knows, ${what}`).toEqual([]);
}

/** axe on the page, and on the sheet of its row of `kind`, in the dark and the light theme. */
async function audit(page: Page, kind: string) {
	await gotoHydrated(page, '/profile/coach');
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await openKnows(page);
		await expect(rows(page, kind)).toHaveCount(1);
		for (const [what, open] of [
			['the page', async () => undefined],
			['its sheet', () => openRow(page, kind)]
		] as const) {
			await open();
			await expectNoViolations(page, `${what}, ${theme}`);
		}
	}
}

test('a dislike said to the coach is in Profile, and a new conversation knows it without the old messages', async ({
	page
}, testInfo) => {
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/coach');
	await ask(page, DISLIKE);
	const first = threadOf(page);
	await expect(page.getByTestId('live-answer')).toContainText('Noted: you dislike');

	// Profile → Exercises holds it, as the owner's own dislike.
	await gotoHydrated(page, '/profile/exercises');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await expect(page.getByTestId('dislikes').getByRole('list')).toContainText(SPLIT_SQUAT);

	// A new conversation's list, from History's About your coach row: the dislike, with Profile →
	// Exercises to change it, and the decision it made.
	await gotoHydrated(page, '/coach/history');
	await page.getByTestId('knows-link').click();
	await expect(page).toHaveURL(/\/profile\/coach\?from=history$/);
	await expect(page).toHaveTitle('What the coach knows · Performance Coach');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('What the coach knows');
	await expect(
		page.getByText('From your profile and training, never from old conversations.')
	).toBeVisible();
	const preferences = rows(page, 'preferences');
	await expect(preferences).toHaveCount(1);
	await expect(preferences).toContainText(SPLIT_SQUAT);
	await expect(preferences).toContainText('Dislikes');
	await openRow(page, 'preferences');
	await expect(
		sheet(page).getByRole('heading', { name: /^Dislikes Bulgarian split squat/i })
	).toBeVisible();
	const change = sheet(page).getByTestId('knows-change');
	await expect(change).toHaveAccessibleName(/^Change it in Profile/);
	await expect(change).toHaveAttribute('href', '/profile/exercises');
	await expect(sheet(page).getByTestId('forget')).toHaveCount(0);
	await expect(sheet(page)).not.toContainText('Your history keeps it');
	await sheet(page).getByRole('button', { name: 'Close' }).click();
	await expect(sheet(page)).toBeHidden();

	// The decision is a row with a sheet, which says who made it, the day and why, and whose one
	// action is Forget: it has no place to go, so no link row.
	const decision = rows(page, 'decisions');
	await expect(decision).toContainText(SPLIT_SQUAT);
	await expect(decision.getByRole('button')).toHaveCount(1);
	await openRow(page, 'decisions');
	await expect(sheet(page)).toContainText(DAY);
	await expect(sheet(page).getByTestId('knows-change')).toHaveCount(0);
	await expect(sheet(page).getByTestId('forget')).toBeVisible();
	await sheet(page).getByRole('button', { name: 'Close' }).click();
	await expect(sheet(page)).toBeHidden();
	const screen = page.getByTestId('knows-screen');
	await expect(screen).not.toContainText(/As of/);
	await expect(screen).not.toContainText(/[A-Z][a-z]{2} \d{1,2}, \d{4}/);
	await expect(screen).not.toContainText(DISLIKE);
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-memory-panel');
	// The page is on Profile and the composer is on Coach: Back is History, whose own back link is
	// the way to write the next question, which starts a new conversation.
	await page.getByTestId('back-to-history').click();
	await expect(page).toHaveURL(/\/coach\/history$/);
	await page.getByTestId('coach-back').click();
	await expect(page).toHaveURL(/\/coach$/);

	await ask(page, AVOID);
	const second = threadOf(page);
	expect(second).not.toBe(first);
	const answer = page.getByTestId('live-answer');
	await expect(answer).toContainText(SPLIT_SQUAT);
	// The answer's sources are in its sheet, which 'Where this comes from' opens (v2/19b).
	await answer.getByTestId('answer-sources').click();
	await expect(
		page
			.getByTestId('sources-sheet')
			.getByRole('list', { name: 'Sources' })
			.getByRole('link', { name: SPLIT_SQUAT })
	).toHaveAttribute('href', '/profile/exercises');

	// The new conversation holds only its own question: nothing of the old one was replayed.
	expect((await ownerMessages(second)).map((m) => m.text)).toEqual([AVOID]);
	const stored = await query<{ text: string }>(
		`select content::text as text from coach_messages where thread_id = $1`,
		[second]
	);
	expect(stored.length).toBeGreaterThan(0);
	expect(stored.filter((m) => m.text.includes(DISLIKE))).toEqual([]);
	expect(errors).toEqual([]);
});

test('the knee-pain report is under recent pain reports and opens its workout in History', async ({
	page,
	request
}, testInfo) => {
	await seedCoach(request, 'knee-pain');
	const report = await painReport();
	await openKnows(page);
	const pain = rows(page, 'pain');
	await expect(pain).toHaveCount(1);
	await expect(pain).toContainText('Back squat · Knee');
	await expect(pain).toContainText(new RegExp(`Workout, ${DAY.source}`));
	await captureScreen(page, testInfo, 'coach-memory-panel-pain');

	// Its sheet says where it came from and what else is known, and leads to the workout.
	await openRow(page, 'pain');
	await expect(sheet(page).getByRole('heading', { name: 'Back squat · Knee' })).toBeVisible();
	await expect(sheet(page)).toContainText(
		new RegExp(`Workout, ${DAY.source}(?: \\d{4})? · Moderate · Ended the workout`)
	);
	const link = sheet(page).getByTestId('knows-change');
	await expect(link).toHaveAccessibleName(/^See the workout/);
	await expect(link).toHaveAttribute('href', `/progress/workouts/${report.workoutClientId}`);
	await link.click();
	await expect(page).toHaveURL(`/progress/workouts/${report.workoutClientId}`);
	// The page it opens draws the workout, with the pain report in it, not the empty state.
	await expect(page.getByTestId('workout-happened')).toBeVisible();
	await expect(page.getByText('Nothing here')).toHaveCount(0);
});

/**
 * The knee-pain fixture's one pain report: its id, and the workout it was reported in by its
 * client id, the one /progress/workouts/<id> opens (the row id, workouts.id, is a 404 there).
 */
async function painReport() {
	const [report] = await query<{ id: string; workoutClientId: string }>(
		`select p.id::text as id, w.client_id::text as "workoutClientId"
			from pain_reports p join workouts w on w.id = p.workout_id`
	);
	return report!;
}

/** Whether the owner has told the coach to forget this pain report. */
async function isForgotten(id: string) {
	const [row] = await query<{ n: number }>(
		`select count(*)::int as n from coach_memory_forgotten where source_type = 'pain_report' and source_id = $1`,
		[id]
	);
	return row!.n === 1;
}

/** What a new conversation was opened with: the memory it started from, as stored. */
async function startingMemory(threadId: string) {
	const preambles = await query<{ text: string }>(
		`select content::text as text from coach_messages where thread_id = $1 and kind = 'segment_preamble'`,
		[threadId]
	);
	expect(preambles.length, 'the new conversation opens with the memory').toBeGreaterThan(0);
	return preambles.map((p) => p.text).join('\n');
}

/** Press Forget this in the open sheet of the pain row: the line that takes the row's place. */
async function forgetPain(page: Page) {
	await openRow(page, 'pain');
	await sheet(page).getByTestId('forget').click();
	await expect(sheet(page)).toBeHidden();
	const line = rows(page, 'pain').getByTestId('forgotten');
	await expect(line).toContainText('Back squat · Knee, forgotten');
	return line;
}

test('forgetting a pain report: the row is a line with Undo, and a reload and a new conversation no longer have it, while its workout does', async ({
	page,
	request
}, testInfo) => {
	await seedCoach(request, 'knee-pain');
	const report = await painReport();
	await openKnows(page);
	await openRow(page, 'pain');
	// Forget is the row under the way to the workout, and says what it does.
	const forget = sheet(page).getByTestId('forget');
	await expect(forget).toHaveAccessibleName(/^Forget this/);
	await expect(sheet(page).getByTestId('knows-change')).toHaveAccessibleName(/^See the workout/);
	await expect(sheet(page)).toContainText(
		'New conversations won’t start from it. Your history keeps it.'
	);
	await expect(sheet(page).getByTestId('forget-failed')).toHaveCount(0);
	await forget.click();

	// The sheet closes, the row is one line, and focus is on its Undo.
	await expect(sheet(page)).toBeHidden();
	const line = rows(page, 'pain').getByTestId('forgotten');
	await expect(line).toContainText('Back squat · Knee, forgotten');
	await expect(rows(page, 'pain').getByRole('button')).toHaveCount(1);
	const undo = line.getByTestId('forgotten-undo');
	await expect(undo).toHaveText('Undo');
	// Named by its line's words, so a list of buttons says which Undo is which.
	await expect(undo).toHaveAccessibleName('Undo forgetting Back squat · Knee');
	await expect(undo).toBeFocused();
	expect((await boxOf(undo)).height, 'Undo is a 44 px target').toBeGreaterThanOrEqual(44);
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-memory-panel-forgotten');
	expect(await isForgotten(report.id)).toBe(true);

	// A reload shows the list without it; the record is kept, in its own workout.
	await openKnows(page);
	await expect(rows(page, 'pain')).toHaveCount(0);
	await expect(page.getByTestId('forgotten')).toHaveCount(0);
	const [kept] = await query<{ n: number }>(
		`select count(*)::int as n from pain_reports where id = $1 and deleted_at is null`,
		[report.id]
	);
	expect(kept!.n).toBe(1);
	await gotoHydrated(page, `/progress/workouts/${report.workoutClientId}`);
	// It still draws the report, where it was reported: the Pain row of What happened.
	await expect(page.getByTestId('workout-happened')).toContainText(/Pain\s+Knee/);

	// A new conversation does not start from it.
	await gotoHydrated(page, '/coach');
	await ask(page, AVOID);
	expect(await startingMemory(threadOf(page))).not.toContain(report.id);
	const memory = (await (await page.request.get('/api/coach/memory')).json()) as {
		items: { key: string }[];
	};
	expect(memory.items.filter((item) => item.key === 'pain')).toEqual([]);
});

test('Undo brings the forgotten row back, with focus on it, and the coach’s memory with it', async ({
	page,
	request
}) => {
	await seedCoach(request, 'knee-pain');
	const report = await painReport();
	await openKnows(page);
	const line = await forgetPain(page);
	expect(await isForgotten(report.id)).toBe(true);

	await line.getByTestId('forgotten-undo').click();
	await expect(page.getByTestId('forgotten')).toHaveCount(0);
	const pain = rows(page, 'pain');
	await expect(pain).toContainText('Back squat · Knee');
	await expect(pain.getByRole('button')).toBeFocused();
	await expect(page.getByTestId('remember-failed')).toHaveCount(0);
	await expect.poll(() => isForgotten(report.id)).toBe(false);

	// It is in the next conversation's memory again, and its row is on the page after a reload.
	await gotoHydrated(page, '/coach');
	await ask(page, AVOID);
	expect(await startingMemory(threadOf(page))).toContain(report.id);
	await openKnows(page);
	await expect(rows(page, 'pain')).toHaveCount(1);
});

test('the sheet with Forget and the forgotten line have no WCAG A/AA violations in either theme', async ({
	page,
	request
}) => {
	await seedCoach(request, 'knee-pain');
	await gotoHydrated(page, '/profile/coach');
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await openKnows(page);
		await openRow(page, 'pain');
		await expectNoViolations(page, `the sheet with Forget, ${theme}`);
		await sheet(page).getByTestId('forget').click();
		await expect(sheet(page)).toBeHidden();
		await expect(page.getByTestId('forgotten')).toBeVisible();
		await expectNoViolations(page, `the forgotten line, ${theme}`);
		await page.getByTestId('forgotten-undo').click();
		await expect(page.getByTestId('forgotten')).toHaveCount(0);
	}
});

test('a fresh owner sees that the coach doesn’t know much yet, with Goals and Equipment', async ({
	page
}, testInfo) => {
	await openKnows(page);
	const empty = page.getByTestId('knows-empty');
	await expect(empty.getByRole('heading', { level: 2 })).toHaveText(
		'I don’t know much about you yet'
	);
	await expect(empty).toContainText(
		'Add your goals and equipment, and every conversation starts from them.'
	);
	await expect(page.getByTestId('knows-row')).toHaveCount(0);
	const places = page.getByTestId('knows-places');
	await expect(places.getByRole('link', { name: 'Equipment' })).toHaveAttribute(
		'href',
		'/profile/equipment'
	);
	// The statement sits at the column's foot, over the tab bar, with the two rows under it.
	const foot = await boxOf(empty);
	const goals = await boxOf(places.getByRole('link', { name: 'Goals' }));
	expect(goals.y, 'Goals is under the statement').toBeGreaterThanOrEqual(foot.y + foot.height);
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-memory-panel-empty');
	await places.getByRole('link', { name: 'Goals' }).click();
	await expect(page).toHaveURL('/profile/goals');
});

test('Back is History from History and Profile from Profile', async ({ page }) => {
	// From Profile's App group.
	await gotoHydrated(page, '/profile');
	const row = page.getByTestId('coach-knows-link');
	await expect(row).toHaveAttribute('href', '/profile/coach');
	await expect(row).toHaveAccessibleName(/^What the coach knows/);
	await row.click();
	await expect(page).toHaveURL(/\/profile\/coach$/);
	await expect(page.getByTestId('back-to-history')).toHaveCount(0);
	const toProfile = page.getByTestId('back-to-profile');
	await expect(toProfile).toHaveText(/^\s*Profile\s*$/);
	await toProfile.click();
	await expect(page).toHaveURL(/\/profile$/);

	// From History's About your coach row.
	await gotoHydrated(page, '/coach/history');
	await page.getByTestId('knows-link').click();
	await expect(page).toHaveURL(/\/profile\/coach\?from=history$/);
	await expect(page.getByTestId('back-to-profile')).toHaveCount(0);
	const toHistory = page.getByTestId('back-to-history');
	await expect(toHistory).toHaveText(/^\s*History\s*$/);
	await toHistory.click();
	await expect(page).toHaveURL(/\/coach\/history$/);
});

test('what the coach knows has no WCAG A/AA violations in either theme', async ({
	page,
	request
}) => {
	await seedCoach(request, 'knee-pain');
	await audit(page, 'pain');
});

test('the page keeps every row on its grid at 320 px, with no side scroll', async ({
	page,
	request
}) => {
	await seedCoach(request, 'knee-pain');
	await page.setViewportSize({ width: 320, height: 640 });
	await openKnows(page);
	await expect(rows(page, 'pain')).toHaveCount(1);
	await expectNoSideScroll(page);
	await openRow(page, 'pain');
	await expectNoSideScroll(page);
});

test.describe('with the network in the test’s hands', () => {
	// page.route never sees a request from a page the service worker controls on WebKit.
	test.use({ serviceWorkers: 'block' });

	test('opening it is History’s row busy, with no skeleton, until the page renders', async ({
		page
	}) => {
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/profile/coach/__data.json*', async (route) => {
			await held;
			await route.continue().catch(() => undefined);
		});

		await gotoHydrated(page, '/coach/history');
		const row = page.getByTestId('knows-link');
		await expect(row).not.toHaveAttribute('aria-busy', /.*/);
		await row.click();
		await expect(row).toHaveAttribute('aria-busy', 'true');
		await expect(row).toContainText('Opening…');
		await expect(page.getByTestId('coach-loading')).toHaveText('Opening What it knows about you');
		await expect(page.getByTestId('history-screen')).toHaveAttribute('aria-busy', 'true');
		release();
		await expect(page.getByTestId('knows-screen')).toBeVisible();
		await expect(page.getByTestId('knows-empty')).toBeVisible();
	});

	test('a forget the server refuses says so and leaves the row; pressing it again sends it, and so does Undo', async ({
		page,
		request
	}) => {
		await seedCoach(request, 'knee-pain');
		const report = await painReport();
		const refuse = async (action: 'forget' | 'remember') => {
			let refused = false;
			await page.route(new RegExp(`/profile/coach\\?/${action}`), async (route) => {
				if (refused) return route.continue();
				refused = true;
				await route.fulfill({
					status: 500,
					contentType: 'application/json',
					body: JSON.stringify({ type: 'error', error: { message: 'Internal Error' } })
				});
			});
		};
		await openKnows(page);
		await refuse('forget');
		await openRow(page, 'pain');
		await sheet(page).getByTestId('forget').click();
		const failed = sheet(page).getByTestId('forget-failed');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(failed).toHaveText('That didn’t go through. Nothing has changed.');
		// Nothing changed: the sheet is up, the row is a row, and nothing was written.
		await expect(page.getByTestId('forgotten')).toHaveCount(0);
		expect(await isForgotten(report.id)).toBe(false);
		await expect(sheet(page).getByTestId('forget')).not.toHaveAttribute('aria-busy', 'true');

		// Pressing Forget again is the retry.
		await sheet(page).getByTestId('forget').click();
		await expect(sheet(page)).toBeHidden();
		const line = rows(page, 'pain').getByTestId('forgotten');
		await expect(line).toBeVisible();
		expect(await isForgotten(report.id)).toBe(true);

		// A refused Undo leaves the line, says so under it, and goes again.
		await refuse('remember');
		await line.getByTestId('forgotten-undo').click();
		const undoFailed = rows(page, 'pain').getByTestId('remember-failed');
		await expect(undoFailed).toHaveAttribute('role', 'alert');
		await expect(undoFailed).toHaveText('That didn’t go through. Nothing has changed.');
		await expect(line).toBeVisible();
		expect(await isForgotten(report.id)).toBe(true);
		await line.getByTestId('forgotten-undo').click();
		await expect(page.getByTestId('forgotten')).toHaveCount(0);
		await expect(undoFailed).toHaveCount(0);
		await expect(rows(page, 'pain').getByRole('button')).toBeVisible();
		await expect.poll(() => isForgotten(report.id)).toBe(false);
	});

	test('a Forget and an Undo in flight are busy, and pressing either again sends nothing', async ({
		page,
		request
	}) => {
		await seedCoach(request, 'knee-pain');
		const report = await painReport();
		/** Hold the action's request until `release`, counting what was sent. */
		const hold = async (action: 'forget' | 'remember') => {
			let release!: () => void;
			const held = new Promise<void>((resolve) => (release = resolve));
			const sent = { count: 0 };
			await page.route(new RegExp(`/profile/coach\\?/${action}`), async (route) => {
				sent.count += 1;
				await held;
				await route.continue().catch(() => undefined);
			});
			return { release, sent };
		};
		await openKnows(page);
		const forgetting = await hold('forget');
		await openRow(page, 'pain');
		const forget = sheet(page).getByTestId('forget');
		await expect(forget).not.toHaveAttribute('aria-busy', 'true');
		await forget.click();
		await expect(forget).toHaveAttribute('aria-busy', 'true');
		await forget.click();
		await expect.poll(() => forgetting.sent.count).toBe(1);
		// The sheet stays up while it is out: nothing was forgotten yet.
		await expect(sheet(page)).toBeVisible();
		expect(await isForgotten(report.id)).toBe(false);
		forgetting.release();
		await expect(sheet(page)).toBeHidden();
		const line = rows(page, 'pain').getByTestId('forgotten');
		await expect(line).toBeVisible();
		expect(forgetting.sent.count).toBe(1);
		expect(await isForgotten(report.id)).toBe(true);

		const undoing = await hold('remember');
		const undo = line.getByTestId('forgotten-undo');
		await expect(undo).not.toHaveAttribute('aria-busy', 'true');
		await undo.click();
		await expect(undo).toHaveAttribute('aria-busy', 'true');
		await undo.click();
		await expect.poll(() => undoing.sent.count).toBe(1);
		await expect(line).toBeVisible();
		undoing.release();
		await expect(page.getByTestId('forgotten')).toHaveCount(0);
		expect(undoing.sent.count).toBe(1);
		await expect.poll(() => isForgotten(report.id)).toBe(false);
	});

	test('a refused forget is not announced again when its row is opened again', async ({
		page,
		request
	}) => {
		await seedCoach(request, 'knee-pain');
		let refused = false;
		await page.route(/\/profile\/coach\?\/forget/, async (route) => {
			if (refused) return route.continue();
			refused = true;
			await route.fulfill({
				status: 500,
				contentType: 'application/json',
				body: JSON.stringify({ type: 'error', error: { message: 'Internal Error' } })
			});
		});
		await openKnows(page);
		await openRow(page, 'pain');
		await sheet(page).getByTestId('forget').click();
		await expect(sheet(page).getByTestId('forget-failed')).toBeVisible();

		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();
		await openRow(page, 'pain');
		await expect(sheet(page).getByTestId('forget-failed')).toHaveCount(0);
	});

	test('a load that fails is the statement What the coach knows didn’t load, and Try again loads it', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, '/coach/history');
		// The load's own soft failure, as when the database read fails: a 200 whose page data is
		// { failed: true, back } (devalue's flattened form).
		// Profile's layout streams, so the answer is not one JSON document (failScreenData).
		await failScreenData(page, '**/profile/coach/__data.json*', [
			{ failed: 1, back: 2 },
			true,
			'history'
		]);
		await page.getByTestId('knows-link').click();
		const failed = page.getByTestId('knows-failed');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(failed.getByRole('heading', { level: 1 })).toHaveText(
			'What the coach knows didn’t load'
		);
		await expect(failed).toContainText('Check your connection, then try again. Nothing was lost.');
		await expect(page.getByTestId('back-to-history')).toHaveAttribute('href', '/coach/history');
		await expect(page.getByTestId('knows-row')).toHaveCount(0);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-memory-panel-failed');

		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(page.getByTestId('knows-empty')).toBeVisible();
		await expect(failed).toHaveCount(0);
		// The statement and its button are gone: focus goes to the page's heading, not the body.
		await expect(
			page.getByRole('heading', { level: 1, name: 'What the coach knows' })
		).toBeFocused();
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('Profile’s list sits beside it with the row current, and the sheet is a centred dialog with focus rings and hover on its rows', async ({
		page,
		request
	}, testInfo) => {
		await seedCoach(request, 'knee-pain');
		await openKnows(page, '/profile/coach?from=history');
		expect(isDesktopPage(page)).toBe(true);

		// Profile's split as shipped (the spec's x = 288 and 800 are the readable column's, which
		// Profile's wider split does not use): this screen is placed as About this app, its sibling
		// in the same split, is. Measured here, then on About: the list's x, and the title's x and y.
		const list = page.getByTestId('profile-list');
		const current = list.getByTestId('coach-knows-link');
		await expect(current).toHaveAttribute('aria-current', 'page');
		await expect(list.locator('[aria-current]')).toHaveCount(1);
		await expect(current).toHaveAccessibleName(/^What the coach knows/);
		const listBox = await boxOf(list);
		const heading = page.getByRole('heading', { level: 1 });
		const title = await boxOf(heading);
		// Back is the phone's: the list says where you are. The title is 32/38, as a section's.
		await expect(page.getByTestId('back-to-history')).toBeHidden();
		await expect(heading).toHaveCSS('font-size', '32px');
		// Level with a sibling's (About this app: the same split, the same column, the same title).
		await gotoHydrated(page, '/profile/about');
		const siblingList = await boxOf(page.getByTestId('profile-list'));
		const sibling = await boxOf(page.getByRole('heading', { level: 1 }));
		expect(
			Math.abs(siblingList.x - listBox.x),
			`the list starts at ${listBox.x}px, About's at ${siblingList.x}px`
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs(sibling.x - title.x),
			`the title starts at ${title.x}px, About's at ${sibling.x}px`
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs(sibling.y - title.y),
			`the title is ${title.y}px down, About's ${sibling.y}px`
		).toBeLessThanOrEqual(2);
		await openKnows(page);

		// A row is one line at 60 px, with where it came from at its end and no chevron.
		const pain = rows(page, 'pain');
		const button = pain.getByRole('button');
		const row = await boxOf(button);
		expect(Math.abs(row.height - 60), `a row is ${row.height}px tall`).toBeLessThanOrEqual(1);
		const from = pain.locator('.from');
		await expect(from).toBeVisible();
		await expect(from).toContainText(new RegExp(`Workout, ${DAY.source}`));
		const fromBox = await boxOf(from);
		expect(fromBox.x, 'where it came from is at the row’s end').toBeGreaterThan(
			row.x + row.width / 2
		);
		await expect(pain.locator('.chevron')).toBeHidden();

		// Tab reaches the row, which is what shows the ring; hover tints it.
		for (let i = 0; i < 40 && !(await button.evaluate((el) => el === document.activeElement)); i++)
			await page.keyboard.press('Tab');
		await expect(button).toBeFocused();
		await expect
			.poll(() => button.evaluate((el) => getComputedStyle(el).outlineStyle))
			.not.toBe('none');
		await page.mouse.move(0, 0);
		const resting = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
		await button.hover();
		await expect
			.poll(() => button.evaluate((el) => getComputedStyle(el).backgroundColor))
			.not.toBe(resting);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-memory-panel-desktop');

		// Its sheet is the 480 px dialog, centred in the window.
		await button.click();
		await expect(sheet(page)).toBeVisible();
		const box = (await sheet(page).locator('.sheet').first().boundingBox())!;
		const window = (await sheet(page).boundingBox())!;
		expect(Math.abs(box.x + box.width / 2 - (window.x + window.width / 2))).toBeLessThanOrEqual(1);
		expect(Math.abs(box.width - 480), `the dialog is ${box.width}px wide`).toBeLessThanOrEqual(1);
		expect(box.y).toBeGreaterThan(0);
	});

	test('forgetting at a desk: the line is one 60 px row with Undo at its end, and Undo puts the row back', async ({
		page,
		request
	}) => {
		await seedCoach(request, 'knee-pain');
		await openKnows(page);
		const line = await forgetPain(page);
		const box = await boxOf(line);
		expect(Math.abs(box.height - 60), `the line is ${box.height}px tall`).toBeLessThanOrEqual(1);
		const undo = line.getByTestId('forgotten-undo');
		await expect(undo).toBeFocused();
		const undoBox = await boxOf(undo);
		expect(undoBox.x, 'Undo is at the line’s end').toBeGreaterThan(box.x + box.width / 2);
		await expect(line.locator('.from')).toHaveCount(0);
		await expectNoSideScroll(page);
		await undo.click();
		await expect(page.getByTestId('forgotten')).toHaveCount(0);
		await expect(rows(page, 'pain').locator('.from')).toBeVisible();
		await expect(rows(page, 'pain').getByRole('button')).toBeFocused();
	});

	test('the sheet with Forget and the forgotten line have no WCAG A/AA violations on a desktop window in either theme', async ({
		page,
		request
	}) => {
		await seedCoach(request, 'knee-pain');
		await gotoHydrated(page, '/profile/coach');
		for (const theme of ['dark', 'light'] as const) {
			await page.evaluate(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await openKnows(page);
			await openRow(page, 'pain');
			await expectNoViolations(page, `the sheet with Forget, ${theme}`);
			await sheet(page).getByTestId('forget').click();
			await expect(sheet(page)).toBeHidden();
			await expectNoViolations(page, `the forgotten line, ${theme}`);
			await page.getByTestId('forgotten-undo').click();
			await expect(page.getByTestId('forgotten')).toHaveCount(0);
		}
	});

	test('what the coach knows has no WCAG A/AA violations on a desktop window in either theme', async ({
		page,
		request
	}) => {
		await seedCoach(request, 'knee-pain');
		await audit(page, 'pain');
	});
});
