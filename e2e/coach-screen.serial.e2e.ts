/**
 * The Coach screens (src/routes/(app)/coach/[[thread]] and coach/history): /coach with the top
 * line (the name, and History at the right), the greeting and three questions at the foot over
 * the composer; /coach/history with the conversations newest first (each with its day; 'Show older'
 * busy while it loads, one red line when it fails, and Show older again as the retry), or the
 * empty line, and About your coach's three rows; /coach/<id> with the stored conversation and a
 * History link. The composer is enabled while the coach can
 * answer (a question fills it); an entry point's question waits in it under a context line, with
 * the greeting hidden. Not launched, switched off and the other unavailable reasons have their
 * statements while the rest of the app works; an unknown conversation is the 404 page with the
 * Coach tab still active; opening a conversation is busy until it renders; a failed read shows
 * its statement, whose Try again loads it.
 *
 * Serial: the coach rows and the faults are the one owner's and the one server's
 * (e2e/coach-support.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
	boxOf,
	DESKTOP,
	expectCentredOver,
	expectMainCentred,
	expectNoSideScroll,
	tokenPx
} from './desktop';
import { COACH_TZ, openThread, query, resetCoach, seedCoach, setCoachFault } from './coach-support';
import { captureScreen, gotoHydrated, trackConsoleErrors } from './support';

test.use({ timezoneId: COACH_TZ });

test.beforeEach(async ({ request }) => {
	await resetCoach(request);
});

test.afterAll(async ({ request }) => {
	await resetCoach(request);
});

/** bench-month's stored conversation (coach-fixtures.ts). */
const BENCH_QUESTION = 'How is my bench press going?';

const screen = (page: Page) => page.getByTestId('coach-screen');
const composer = (page: Page) => page.getByRole('form', { name: 'Message your coach' });
const threadRows = (page: Page) => page.getByTestId('thread-row');
const coachTab = (page: Page) =>
	page.getByRole('navigation', { name: 'Primary' }).getByRole('link', { name: 'Coach' });

/** axe on `path` in the dark and the light theme. */
async function auditThemes(page: Page, path: string) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await gotoHydrated(page, path);
		// A conversation's code loads on demand: audit the conversation, not its loading rows.
		await expect(page.getByTestId('thread-loading')).toHaveCount(0);
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(400); // entrance transitions settle: contrast on final colours
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe on ${path}, ${theme}`).toEqual([]);
	}
}

/** Hold every request `matches` names until `release` is called. */
async function hold(page: Page, matches: string | ((url: URL) => boolean)) {
	let release!: () => void;
	const held = new Promise<void>((resolve) => (release = resolve));
	await page.route(matches, async (route) => {
		await held;
		await route.continue();
	});
	return release;
}

/** `count` open conversations, a minute apart, newest 'Question 1'. */
async function manyThreads(count: number) {
	await query(
		`insert into coach_threads (owner_id, title, title_source, segment_prompt_version, last_message_at)
		select o.id, 'Question ' || n, 'first_message', 'pv-e2e', now() - n * interval '1 minute'
		from owners o, generate_series(1, $1::int) n`,
		[count]
	);
}

/**
 * The top line on /coach: the screen's name is its heading at the left, the practice coach's words
 * (on a test build) beside it and not inside it, and History at the right, clear of the name.
 */
async function expectTopLine(page: Page) {
	const name = (await page.getByRole('heading', { level: 1, name: 'Coach' }).boundingBox())!;
	const history = (await page.getByTestId('coach-history').boundingBox())!;
	expect(history.x, 'History starts after the name').toBeGreaterThanOrEqual(name.x + name.width);
	expect(Math.abs(history.y - name.y), 'History is on the name’s line').toBeLessThan(name.height);
}

/**
 * The History header: its title, with no icon buttons under it. What it knows, Usage and Archived
 * conversations are not in it: they are the rows that end the page, under About your coach
 * (v2/20a, v2/20b, v2/20f).
 */
async function expectCleanHeader(page: Page) {
	const title = (await page.getByRole('heading', { level: 1, name: 'History' }).boundingBox())!;
	await expect(page.getByRole('button', { name: 'What it knows', exact: true })).toHaveCount(0);
	await expect(page.getByRole('button', { name: 'Usage', exact: true })).toHaveCount(0);
	const group = page.getByTestId('history-about');
	await expect(group.getByRole('heading', { level: 2, name: 'About your coach' })).toBeVisible();
	const knows = (await group.getByTestId('knows-link').boundingBox())!;
	const usage = (await group.getByTestId('usage-link').boundingBox())!;
	const archived = (await group.getByTestId('archived-link').boundingBox())!;
	expect(knows.y, 'What it knows ends the page, under the header').toBeGreaterThanOrEqual(
		title.y + title.height
	);
	expect(usage.y, 'Usage follows What it knows').toBeGreaterThanOrEqual(knows.y + knows.height - 1);
	expect(archived.y, 'Archived follows Usage').toBeGreaterThanOrEqual(usage.y + usage.height - 1);
	for (const row of [knows, usage, archived])
		expect(row.height, 'a row is at least 60 px tall').toBeGreaterThanOrEqual(60);
}

test('with no conversation, the suggestions sit under the header over the empty state', async ({
	page
}, testInfo) => {
	const errors = trackConsoleErrors(page);
	await gotoHydrated(page, '/coach');
	await expect(page.getByRole('heading', { level: 1, name: 'Coach' })).toBeVisible();
	// On the greeting the name is plain text, not a control (v2/20d).
	await expect(page.getByTestId('thread-name')).toHaveCount(0);
	await expect(
		page.getByRole('heading', { level: 2, name: 'Ask me about your training' })
	).toBeVisible();
	await expect(page.locator('.prompt')).toHaveCount(3);
	await expect(page.locator('.prompt').first()).toHaveText('How has my bench moved this month?');
	// The greeting is the screen's largest text, so it comes with the page: it is the page's LCP.
	expect(await (await page.request.get('/coach')).text()).toContain('Ask me about your training');
	await expect(page.getByTestId('mock-badge')).toContainText('Practice coach');
	await expect(page.getByTestId('coach-unavailable')).toHaveCount(0);
	await expect(page.getByTestId('context-chip')).toHaveCount(0);
	await expect(coachTab(page)).toHaveAttribute('aria-current', 'page');
	await expectTopLine(page);

	// The suggestions sit at the foot of the column, one under another, and each ends above the
	// composer.
	const bar = (await composer(page).boundingBox())!;
	let previous = 0;
	for (const prompt of await page.locator('.prompt').all()) {
		const box = (await prompt.boundingBox())!;
		expect(box.y).toBeGreaterThanOrEqual(previous);
		expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
		previous = box.y + box.height;
	}
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-empty');
	expect(errors).toEqual([]);
});

test('the composer is ready while the coach can answer, and a suggestion fills it', async ({
	page
}) => {
	await gotoHydrated(page, '/coach');
	const message = composer(page).getByRole('textbox', { name: 'Message' });
	await expect(message).toBeEnabled();
	await expect(message).toHaveAttribute('placeholder', 'Ask your coach');
	const send = composer(page).getByRole('button', { name: 'Send' });
	await expect(send).toBeDisabled();
	await expect(page.locator('.prompt').getByRole('link')).toHaveCount(0);

	// One pill, 28 px round and 14 px over the tab bar, 20 px in from each side, on an opaque band
	// of the canvas with 8 px above it: no glass (v2/19c, section 6).
	const pill = composer(page).locator('.pill');
	const [band, box, nav] = [
		(await composer(page).boundingBox())!,
		(await pill.boundingBox())!,
		(await page.getByRole('navigation', { name: 'Primary' }).boundingBox())!
	];
	expect(Math.abs(nav.y - (box.y + box.height) - 14)).toBeLessThanOrEqual(1);
	expect(Math.abs(box.y - band.y - 8)).toBeLessThanOrEqual(1);
	expect(Math.abs(box.x - 20)).toBeLessThanOrEqual(1);
	expect(Math.abs(page.viewportSize()!.width - (box.x + box.width) - 20)).toBeLessThanOrEqual(1);
	await expect(pill).toHaveCSS('border-top-left-radius', '28px');
	expect(await composer(page).evaluate((el) => getComputedStyle(el).backdropFilter)).toBe('none');
	const canvas = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
	await expect(composer(page)).toHaveCSS('background-color', canvas);
	const quiet = await send.evaluate((el) => getComputedStyle(el).backgroundColor);

	await page.getByRole('button', { name: 'Should I add weight to my squat?' }).click();
	await expect(message).toHaveValue('Should I add weight to my squat?');
	await expect(message).toBeFocused();
	await expect(send).toBeEnabled();
	// Something to send: the round control turns amber.
	await expect
		.poll(() => send.evaluate((el) => getComputedStyle(el).backgroundColor))
		.not.toBe(quiet);
});

test('History with no conversation shows the empty state, and What it knows is a row at its end', async ({
	page
}) => {
	await gotoHydrated(page, '/coach/history');
	await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
	await expect(page.getByTestId('coach-empty')).toContainText('No conversations yet');
	// The empty state comes with the page, never after a chunk: it is History's LCP.
	expect(await (await page.request.get('/coach/history')).text()).toContain(
		'data-testid="coach-empty"'
	);
	await expect(coachTab(page)).toHaveAttribute('aria-current', 'page');
	await expectCleanHeader(page);
	// The header has no icon button, so no caption to hide: What it knows is the About your coach
	// row, with its words and the Profile page it opens (v2/20b).
	await expect(page.getByTestId('icon-tip')).toHaveCount(0);
	const knows = page.getByTestId('history-about').getByTestId('knows-link');
	await expect(knows).toHaveAccessibleName(/^What it knows about you/);
	await expect(knows).toHaveAttribute('href', '/profile/coach?from=history');
	// Today's spend is Usage's value; a fresh owner has spent nothing. Archived is a row too.
	const about = page.getByTestId('history-about');
	await expect(about.getByTestId('usage-link')).toHaveText(/Usage\s*\$0\.00 today\s*$/);
	await expect(about.getByTestId('archived-link')).toHaveAttribute(
		'href',
		'/coach/history/archived'
	);
	// A fresh owner has no proposals: neither of their groups is drawn.
	await expect(page.getByTestId('inbox-waiting')).toHaveCount(0);
	await expect(page.getByTestId('inbox-decided')).toHaveCount(0);
	await expect(page.locator('.prompt')).toHaveCount(0);
	await expectNoSideScroll(page);
});

test('an entry point’s question waits in the composer under its context chip', async ({
	page
}, testInfo) => {
	await gotoHydrated(page, '/coach?ask=How%20did%20my%20workout%20go%3F&from=workout');
	await expect(page.getByTestId('context-chip')).toHaveText(/From your workout/);
	await expect(composer(page).getByRole('textbox', { name: 'Message' })).toHaveValue(
		'How did my workout go?'
	);
	// The greeting and its questions wait while the question is in the composer.
	await expect(page.locator('.prompt')).toHaveCount(0);
	await expect(page.getByRole('heading', { name: 'Ask me about your training' })).toHaveCount(0);
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-prefill');

	// An entry the screen does not know prefills its question with no chip.
	await gotoHydrated(page, '/coach?ask=Hello&from=somewhere');
	await expect(page.getByTestId('context-chip')).toHaveCount(0);
	await expect(composer(page).getByRole('textbox', { name: 'Message' })).toHaveValue('Hello');
});

test('a stored conversation opens from Recent conversations and survives a reload', async ({
	page,
	request
}, testInfo) => {
	const seeded = await seedCoach(request, 'bench-month');
	// The conversations are History's: the Coach screen lists none.
	await gotoHydrated(page, '/coach/history');
	await expect(threadRows(page)).toHaveCount(1);
	await expect(threadRows(page).first()).toContainText(BENCH_QUESTION);
	// Its day: 'Today', which the server wrote with the page.
	await expect(threadRows(page).first()).toHaveText(/Today\s*$/);
	await expect(page.getByTestId('coach-empty')).toHaveCount(0);
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-recent');

	await threadRows(page).first().click();
	await expect(page).toHaveURL(`/coach/${seeded.threads.bench}`);
	const thread = page.getByTestId('thread');
	// The conversation's name is the top line's heading; the thread has no heading of its own.
	await expect(page.getByRole('heading', { level: 1 })).toHaveText(BENCH_QUESTION);
	// The name is a button inside that heading (v2/20d); its words are still the name.
	const name = page.getByRole('heading', { level: 1 }).getByTestId('thread-name');
	await expect(name).toHaveText(BENCH_QUESTION);
	await expect(name).toHaveAccessibleDescription('Rename or archive this conversation');
	await expect(thread.locator('h2')).toHaveCount(0);
	await expect(page.getByTestId('owner-message')).toHaveText(new RegExp(BENCH_QUESTION));
	await expect(page.getByTestId('coach-message')).toHaveCount(1);
	await expect(page.getByTestId('coach-message')).toContainText('Bench press');
	await expect(page.getByTestId('coach-message').getByTestId('answer-block')).toHaveCount(2);
	await expect(coachTab(page)).toHaveAttribute('aria-current', 'page');
	await expect(page.locator('.prompt')).toHaveCount(0);
	await expect(composer(page).getByRole('textbox', { name: 'Message' })).toBeEnabled();
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-thread');

	await page.reload();
	await expect(page.getByTestId('owner-message')).toHaveText(new RegExp(BENCH_QUESTION));
	await expect(page.getByTestId('coach-message')).toContainText('Bench press');

	// History leads back to the conversation it was opened from (v2/20d).
	await page.getByTestId('coach-history').click();
	await expect(page).toHaveURL(`/coach/history?from=${seeded.threads.bench}`);
	await expect(threadRows(page)).toHaveCount(1);
	// `‹ Coach` goes back to the conversation History was opened from (v2/20f, D21), and plain
	// History's goes to the greeting.
	await expect(page.getByTestId('coach-back')).toHaveAttribute(
		'href',
		`/coach/${seeded.threads.bench}`
	);
	await gotoHydrated(page, '/coach/history?from=not-a-conversation');
	await expect(page.getByTestId('coach-back')).toHaveAttribute('href', '/coach');
});

test('Coach and a conversation have no WCAG A/AA violations in either theme', async ({
	page,
	request
}) => {
	const seeded = await seedCoach(request, 'bench-month');
	await gotoHydrated(page, '/coach');
	await auditThemes(page, '/coach');
	await auditThemes(page, `/coach/${seeded.threads.bench}`);
});

test.describe('when the coach cannot answer', () => {
	test.afterEach(async ({ request }) => {
		await resetCoach(request);
	});

	test('not launched: the getting-ready notice, a disabled composer, and Today and Train work', async ({
		page,
		request
	}, testInfo) => {
		await setCoachFault(request, 'not_launched');
		await gotoHydrated(page, '/coach');
		const notice = page.getByTestId('coach-unavailable');
		await expect(notice).toContainText('Your coach is getting ready');
		await expect(notice.getByRole('button', { name: 'Try again' })).toHaveCount(0);
		await expect(page.getByTestId('mock-badge')).toHaveCount(0);
		await expect(composer(page).getByRole('textbox', { name: 'Message' })).toBeDisabled();
		await expect(composer(page).getByRole('textbox', { name: 'Message' })).toHaveAttribute(
			'placeholder',
			'Coach is getting ready'
		);
		// The greeting and its questions are replaced by the statement.
		await expect(page.locator('.prompt')).toHaveCount(0);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-not-launched');

		const nav = page.getByRole('navigation', { name: 'Primary' });
		await nav.getByRole('link', { name: 'Today' }).click();
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Today');
		await nav.getByRole('link', { name: 'Train' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
	});

	test('switched off: its own notice', async ({ page, request }) => {
		await setCoachFault(request, 'disabled');
		await gotoHydrated(page, '/coach');
		await expect(page.getByTestId('coach-unavailable')).toContainText('The coach is off for now');
		await expect(composer(page).getByRole('textbox', { name: 'Message' })).toBeDisabled();
		await expect(composer(page).getByRole('textbox', { name: 'Message' })).toHaveAttribute(
			'placeholder',
			'Coach is off'
		);
	});

	test('unavailable: the unavailable notice, on a conversation too, and Today and Train work', async ({
		page,
		request
	}, testInfo) => {
		const seeded = await seedCoach(request, 'bench-month');
		await setCoachFault(request, 'unavailable');
		await gotoHydrated(page, '/coach');
		await expect(page.getByTestId('coach-unavailable')).toContainText('The coach is unavailable');
		await captureScreen(page, testInfo, 'coach-unavailable');

		await openThread(page, seeded.threads.bench!);
		await expect(page.getByTestId('coach-message')).toContainText('Bench press');
		await expect(page.getByTestId('coach-unavailable')).toContainText('The coach is unavailable');

		const nav = page.getByRole('navigation', { name: 'Primary' });
		await nav.getByRole('link', { name: 'Today' }).click();
		await expect(page.getByRole('heading', { level: 1 })).toContainText('Today');
		await nav.getByRole('link', { name: 'Train' }).click();
		await expect(page.getByRole('heading', { level: 1, name: 'Train' })).toBeVisible();
	});
});

test('an unknown or malformed conversation is the 404 page, with the Coach tab still active', async ({
	page
}) => {
	for (const path of [`/coach/${crypto.randomUUID()}`, '/coach/not-a-conversation']) {
		const response = await page.goto(path);
		expect(response?.status(), path).toBe(404);
		await expect(page.getByRole('heading', { name: 'Nothing here' })).toBeVisible();
		await expect(coachTab(page)).toHaveAttribute('aria-current', 'page');
	}
});

test.describe('with the network in the test’s hands', () => {
	// page.route never sees a request from a page the service worker controls on WebKit.
	test.use({ serviceWorkers: 'block' });

	test('opening a conversation is busy until it renders', async ({ page, request }) => {
		const seeded = await seedCoach(request, 'bench-month');
		await gotoHydrated(page, '/coach/history');
		const release = await hold(page, `**/coach/${seeded.threads.bench}/__data.json*`);
		await threadRows(page).first().click();
		// The list is History's, so it is the busy screen until the conversation renders: the row is
		// busy, its value reads Opening…, and one quiet line says what opens (no skeleton).
		await expect(page.getByTestId('history-screen')).toHaveAttribute('aria-busy', 'true');
		await expect(threadRows(page).first()).toHaveAttribute('aria-busy', 'true');
		await expect(threadRows(page).first()).toContainText('Opening…');
		await expect(page.getByTestId('coach-loading')).toHaveText(`Opening ${BENCH_QUESTION}`);
		await expect(page.getByTestId('coach-loading')).toHaveAttribute('role', 'status');
		release();
		await expect(page.getByTestId('owner-message')).toHaveText(new RegExp(BENCH_QUESTION));
		await expect(screen(page)).not.toHaveAttribute('aria-busy');
		await expect(page.getByTestId('coach-loading')).toHaveCount(0);
	});

	test('Show older is busy while it loads; answering 500 it says so, and Show older is the retry', async ({
		page
	}) => {
		await manyThreads(21);
		await gotoHydrated(page, '/coach/history');
		await expect(threadRows(page)).toHaveCount(20);
		await expect(threadRows(page).first()).toContainText('Question 1');

		const isOlder = (url: URL) =>
			url.pathname === '/coach/history/__data.json' && url.searchParams.has('before');
		await page.route(
			isOlder,
			(route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{}' }),
			{ times: 1 }
		);
		const older = page.getByTestId('show-older');
		await older.click();
		const failed = page.getByTestId('older-failed');
		await expect(failed).toHaveText('Couldn’t load your conversations.');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(threadRows(page)).toHaveCount(20);
		// One way to try again: Show older itself, still there, with no button in the red line.
		await expect(failed.getByRole('button')).toHaveCount(0);

		const release = await hold(page, isOlder);
		await older.click();
		await expect(older).toHaveAttribute('aria-busy', 'true');
		await expect(older).toHaveText('Show older');
		await expect(page.getByRole('status').filter({ hasText: 'Loading older' })).toHaveCount(1);
		release();
		await expect(threadRows(page)).toHaveCount(21);
		await expect(threadRows(page).last()).toContainText('Question 21');
		await expect(failed).toHaveCount(0);
		await expect(older).toHaveCount(0);
	});

	// The load's own soft failure, as when the database read fails: a 200 whose page data is
	// { failed: true, back } (devalue's flattened form, in place of the real page node's).
	test('a History whose load fails is the statement Your conversations didn’t load, and Try again loads it', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, '/coach');
		await page.route(
			'**/coach/history/__data.json*',
			async (route) => {
				const response = await route.fetch();
				const body = (await response.json()) as { nodes: { data: unknown }[] };
				body.nodes.at(-1)!.data = [{ failed: 1, back: 2 }, true, '/coach'];
				await route.fulfill({ response, json: body });
			},
			{ times: 1 }
		);
		await page.getByTestId('coach-history').click();
		const failed = page.getByTestId('load-failed');
		await expect(failed).toHaveAttribute('role', 'alert');
		// The statement is the page's one heading; no title is drawn, and only `‹ Coach` is above it.
		await expect(page.getByRole('heading', { level: 1 })).toHaveText(
			'Your conversations didn’t load'
		);
		await expect(failed).toContainText('Check your connection, then try again. Nothing was lost.');
		await expect(page.getByTestId('coach-back')).toHaveAttribute('href', '/coach');
		await expect(page.getByTestId('new-chat')).toHaveCount(0);
		await expect(coachTab(page)).toHaveAttribute('aria-current', 'page');
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-history-failed');

		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(page.getByTestId('coach-empty')).toBeVisible();
		await expect(failed).toHaveCount(0);
		// The statement and its button are gone: focus goes to the page's heading, not the body.
		await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeFocused();
	});

	// The load's own soft failure, as when the database read fails: a 200 whose page data is
	// { failed: true } (devalue's flattened form, in place of the real page node's).
	test('a conversation whose load fails shows the load-failed notice, and Retry loads it', async ({
		page,
		request
	}, testInfo) => {
		const seeded = await seedCoach(request, 'bench-month');
		await gotoHydrated(page, '/coach/history');
		await page.route(
			`**/coach/${seeded.threads.bench}/__data.json*`,
			async (route) => {
				const response = await route.fetch();
				const body = (await response.json()) as { nodes: { data: unknown }[] };
				body.nodes.at(-1)!.data = [
					{ coach: 1, prefill: 4, failed: 3 },
					{ status: 2, mockBadge: 3 },
					'ready',
					true,
					null
				];
				await route.fulfill({ response, json: body });
			},
			{ times: 1 }
		);
		await threadRows(page).first().click();
		const failed = page.getByTestId('load-failed');
		await expect(failed).toContainText('This conversation didn’t load');
		// A conversation that did not load has no name to manage.
		await expect(page.getByTestId('thread-name')).toHaveCount(0);
		await expect(page.getByTestId('coach-history')).toBeVisible();
		await expect(coachTab(page)).toHaveAttribute('aria-current', 'page');
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-load-failed');

		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(page.getByTestId('owner-message')).toHaveText(new RegExp(BENCH_QUESTION));
		await expect(failed).toHaveCount(0);
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test.afterEach(async ({ request }) => {
		await resetCoach(request);
	});

	test('Coach keeps the readable column, its composer centred over it, with hover and focus', async ({
		page,
		request
	}, testInfo) => {
		const seeded = await seedCoach(request, 'bench-month');
		await gotoHydrated(page, '/coach');
		await page.evaluate(() => document.fonts.ready);
		const readable = await tokenPx(page, '--content-readable');
		await expectMainCentred(page, readable);
		await expectCentredOver(page, composer(page), page.locator('main#main'));

		// One column of questions at the foot, every one above the composer.
		const prompts = page.locator('.prompt');
		await expect(prompts).toHaveCount(3);
		const [a, b] = [(await prompts.nth(0).boundingBox())!, (await prompts.nth(1).boundingBox())!];
		expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
		expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
		const bar = (await composer(page).boundingBox())!;
		for (const prompt of await prompts.all()) {
			const box = (await prompt.boundingBox())!;
			expect(box.y + box.height).toBeLessThanOrEqual(bar.y);
		}
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-desktop');

		// A conversation row takes a visible focus ring, and it tints under a fine pointer. The rows
		// are History's.
		await gotoHydrated(page, '/coach/history');
		const row = threadRows(page).first();
		await row.focus();
		await expect
			.poll(() => row.evaluate((el) => getComputedStyle(el).outlineStyle))
			.not.toBe('none');
		await row.blur();
		const rest = await row.evaluate((el) => getComputedStyle(el).backgroundColor);
		await row.hover();
		await expect
			.poll(() => row.evaluate((el) => getComputedStyle(el).backgroundColor))
			.not.toBe(rest);
		await expectNoSideScroll(page);

		await openThread(page, seeded.threads.bench!);
		await expectMainCentred(page, readable);
		await expectCentredOver(page, composer(page), page.locator('main#main'));
		const back = page.getByTestId('coach-history');
		await back.focus();
		await expect
			.poll(() => back.evaluate((el) => getComputedStyle(el).outlineStyle))
			.not.toBe('none');
		await back.blur();
		const colour = await back.evaluate((el) => getComputedStyle(el).color);
		await back.hover();
		await expect.poll(() => back.evaluate((el) => getComputedStyle(el).color)).not.toBe(colour);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-thread-desktop');
	});

	test('History is Profile’s measure: its list beside an empty pane, with tinted rows and a ring on Show older', async ({
		page
	}) => {
		await manyThreads(21);
		await gotoHydrated(page, '/coach/history');
		const screen = page.getByTestId('history-screen');
		await expect(screen).toHaveAttribute('data-measure', 'profile');
		// The pane is always there, empty and hidden from assistive technology, behind a hairline.
		const pane = page.getByTestId('history-pane');
		await expect(pane).toHaveAttribute('aria-hidden', 'true');
		await expect(pane).toBeEmpty();
		await expect(pane).toHaveCSS('border-left-width', '1px');
		const list = await boxOf(page.getByRole('heading', { level: 1, name: 'History' }));
		const side = await boxOf(pane);
		expect(side.x, 'the pane is beside the list').toBeGreaterThan(list.x + list.width);
		// Level with Profile's own list, which shares the measure (About this app is a sibling).
		await gotoHydrated(page, '/profile/about');
		const profile = await boxOf(page.getByTestId('profile-list'));
		await gotoHydrated(page, '/coach/history');
		const title = await boxOf(page.getByRole('heading', { level: 1, name: 'History' }));
		expect(
			Math.abs(title.x - profile.x),
			'the list starts where Profile’s does'
		).toBeLessThanOrEqual(1);

		// Rows are 60 px, the value stays beside the title, and Show older takes a visible ring.
		const row = threadRows(page).first();
		const box = await boxOf(row);
		expect(Math.abs(box.height - 60), `a row is ${box.height}px tall`).toBeLessThanOrEqual(1);
		const older = page.getByTestId('show-older');
		await older.focus();
		await expect(older).toBeFocused();
		await expect
			.poll(() => older.evaluate((el) => getComputedStyle(el).outlineStyle))
			.not.toBe('none');
		await expectNoSideScroll(page);
	});

	test('the header is clear, and What it knows and Usage are rows of About your coach', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, '/coach/history');
		await page.evaluate(() => document.fonts.ready);
		await expectCleanHeader(page);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-history-about-desktop');

		// What it knows is a page of Profile's, with a way back to History.
		await page.getByTestId('knows-link').click();
		await expect(
			page.getByRole('heading', { level: 1, name: 'What the coach knows' })
		).toBeVisible();
		await expect(page).toHaveURL(/\/profile\/coach\?from=history$/);
		await page.goBack();
		await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();

		// Usage is a row of About your coach: it opens the Usage page, with a way back.
		await page.getByTestId('usage-link').click();
		await expect(page.getByRole('heading', { level: 1, name: 'Usage' })).toBeVisible();
		await page.getByTestId('back-to-history').click();
		await expect(page.getByRole('heading', { level: 1, name: 'History' })).toBeVisible();
	});

	test('the getting-ready notice keeps the readable column', async ({
		page,
		request
	}, testInfo) => {
		await setCoachFault(request, 'not_launched');
		await gotoHydrated(page, '/coach');
		await expect(page.getByTestId('coach-unavailable')).toContainText(
			'Your coach is getting ready'
		);
		await expectMainCentred(page, await tokenPx(page, '--content-readable'));
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-not-launched-desktop');
	});

	test('Coach has no WCAG A/AA violations on a desktop window in either theme', async ({
		page,
		request
	}) => {
		const seeded = await seedCoach(request, 'bench-month');
		await gotoHydrated(page, '/coach');
		await auditThemes(page, '/coach');
		await auditThemes(page, `/coach/${seeded.threads.bench}`);
	});
});
