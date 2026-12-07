/**
 * The coach's usage pages (src/routes/(app)/coach/usage/), opened from History's About your coach
 * row and read from stored runs (v2/20a):
 * - Usage: what the daily cap counts today against the $5.00 limit, and four rows: all time,
 *   answers, the usual wait, and the way to Every answer and the details
 * - Every answer: each run as a row (when, model and why it stopped, how it went, what it cost),
 *   with Every number holding the tools, the endings and the rates
 * - a turn that called two tools costs what domain/coach/pricing.ts gives its stored calls, and a
 *   lookup answered with no model call costs $0.00
 * - a fresh owner sees 'No coach runs yet'
 * - a run served by a model with no price is 'Not priced', with the daily cap's caption
 * - Show older pages the runs 20 at a time, says what it loaded, and on the last page hands focus
 *   to the first new row; a page that fails keeps the earlier rows and Show older tries again
 * - opening the page is the History row busy ('Opening…'); a load that fails, on either page, is
 *   the statement 'Your usage didn’t load' with its back link, and Try again loads the page and
 *   takes focus to its heading
 * - at 320 px both pages stay on their grid: no side scroll, and a run's words stay in their column
 * - axe in both themes, on an iPhone and on a desktop window, where the page is the readable
 *   column with no table
 *
 * Serial: the coach rows and the faults are the one owner's and the one server's
 * (e2e/coach-support.ts).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { capCostMicros, costMicros, formatCost } from '../src/lib/domain/coach/pricing';
import {
	COACH_TZ,
	lastRun,
	postTurn,
	query,
	resetCoach,
	seedCoach,
	setCoachFault
} from './coach-support';
import { DESKTOP, expectNoSideScroll } from './desktop';
import { captureScreen, gotoHydrated } from './support';

test.use({ timezoneId: COACH_TZ });

test.beforeEach(async ({ request }) => {
	await resetCoach(request);
});

test.afterAll(async ({ request }) => {
	await resetCoach(request);
});

/** A lookup the server answers with no model call (domain/coach/intents.ts). */
const LOOKUP = "What's on this week?";
/** Answered by the forced 'running-and-lifting' script: two tools, then the answer. */
const TWO_TOOLS = 'How are my running and lifting going together?';

const runs = (page: Page) => page.getByTestId('usage-run');

/** Usage, from History's About your coach row. */
async function openUsage(page: Page) {
	await gotoHydrated(page, '/coach/history');
	await page.getByTestId('usage-link').click();
	await expect(page).toHaveURL(/\/coach\/usage$/);
	await expect(page.getByTestId('usage-screen')).toBeVisible();
}

/** Every answer, from Usage's last row. */
async function openAnswers(page: Page) {
	await page.getByTestId('usage-details-link').click();
	await expect(page).toHaveURL(/\/coach\/usage\/answers$/);
	await expect(page.getByTestId('answers-screen')).toBeVisible();
}

/** What the domain's pricing gives a run's stored model calls: its cost, and what the cap counts. */
async function domainCost(runId: string): Promise<{ cost: string; cap: string }> {
	const calls = await query<{
		model: string;
		inputTokens: number;
		outputTokens: number;
		cacheReadTokens: number;
		cacheWriteTokens: number;
	}>(
		`select model, input_tokens::int as "inputTokens", output_tokens::int as "outputTokens",
			cache_read_tokens::int as "cacheReadTokens", cache_write_tokens::int as "cacheWriteTokens"
		from agent_model_calls where run_id = $1 order by call_index`,
		[runId]
	);
	expect(calls.length, 'a tool step, then the answer').toBe(2);
	const sum = (price: typeof costMicros | typeof capCostMicros) =>
		calls.reduce((total, { model, ...usage }) => total + price(usage, model)!, 0);
	return { cost: formatCost(sum(costMicros)), cap: formatCost(sum(capCostMicros)) };
}

/** The model the run was answered by, as the page names it. */
async function modelOf(runId: string): Promise<string> {
	const [run] = await query<{ model: string }>(
		`select coalesce(served_model, model) as model from agent_runs where id = $1`,
		[runId]
	);
	return run!.model;
}

/** axe on the page `open` leaves on screen, in the dark and the light theme. */
async function audit(page: Page, open: () => Promise<void>, label: string) {
	for (const theme of ['dark', 'light'] as const) {
		await gotoHydrated(page, '/coach/history');
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await page.reload();
		await open();
		await page.evaluate(() => document.fonts.ready);
		// Contrast is read on final colours: nothing is mid-transition.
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
		expect(found, `axe on ${label}, ${theme}`).toEqual([]);
	}
}

/** Open Every number, so its rows are on screen. */
async function openEveryNumber(page: Page) {
	const more = page.getByTestId('usage-more');
	await more.getByText('Every number', { exact: true }).click();
	await expect(more).toHaveJSProperty('open', true);
}

async function auditBoth(page: Page) {
	await audit(page, () => openUsage(page), 'Usage');
	await audit(
		page,
		async () => {
			await gotoHydrated(page, '/coach/usage/answers');
			await openEveryNumber(page);
		},
		'Every answer'
	);
}

test('a two-tool turn costs what the domain prices its calls at, and a lookup costs $0.00', async ({
	page,
	request
}, testInfo) => {
	await setCoachFault(request, 'none', { script: 'running-and-lifting' });
	expect((await postTurn(request, TWO_TOOLS)).status).toBe(200);
	const tools = (await lastRun())!;
	expect(tools.status).toBe('completed');
	const [counted] = await query<{ toolCalls: number }>(
		`select count(*)::int as "toolCalls" from agent_tool_calls where run_id = $1`,
		[tools.id]
	);
	expect(counted!.toolCalls).toBe(2);
	const expected = await domainCost(tools.id);
	const model = await modelOf(tools.id);

	await setCoachFault(request, 'none');
	expect((await postTurn(request, LOOKUP)).status).toBe(200);

	await openUsage(page);
	await expect(page).toHaveTitle('Usage · Coach · Performance Coach');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Usage');
	// The figure is what the daily cap counts today, against its limit.
	await expect(page.getByTestId('usage-today')).toHaveText(expected.cap);
	await expect(page.getByTestId('usage-limit')).toHaveText('today, of a $5.00 daily limit');
	// All time's value is the same cost; two answers; the usual wait is a latency.
	await expect(page.getByTestId('usage-total-cost')).toContainText(expected.cost);
	await expect(page.getByTestId('usage-answers')).toContainText('2');
	await expect(page.getByTestId('usage-wait')).toContainText(/\d+(\.\d)? (ms|s)/);
	await expect(page.getByTestId('usage-unpriced')).toHaveCount(0);
	await expect(
		page.getByText('Estimates from stored answers, at today’s model prices.')
	).toBeVisible();
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-usage');

	await openAnswers(page);
	await expect(page).toHaveTitle('Every answer · Coach · Performance Coach');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Every answer');
	await expect(runs(page)).toHaveCount(2);
	const [direct, priced] = [runs(page).nth(0), runs(page).nth(1)];
	await expect(direct.getByTestId('usage-run-cost')).toHaveText('$0.00');
	await expect(direct.getByTestId('usage-run-model')).toContainText('No model call');
	await expect(direct.getByTestId('usage-run-how')).toHaveText(/^\s*\d+(\.\d)? (ms|s)\s*$/);
	await expect(priced.getByTestId('usage-run-cost')).toHaveText(expected.cost);
	await expect(priced.getByTestId('usage-run-model')).toHaveText(`${model} · Finished`);
	await expect(priced.getByTestId('usage-run-how')).toHaveText(/^\s*\d+(\.\d)? (ms|s)\s*$/);
	await expect(runs(page).first()).toContainText(/Today, \d\d:\d\d/);
	// The all-time rows: both answers finished, none stopped or failed.
	await expect(page.getByTestId('usage-statuses')).toContainText('2, 0, 0');
	await expect(page.getByTestId('usage-all-time')).toContainText('Lookups in your data');

	// Every number holds each tool and ending, and the rates every estimate uses: closed, none of
	// it is on screen.
	const more = page.getByTestId('usage-more');
	await expect(more.getByTestId('usage-tools').first()).toBeHidden();
	await openEveryNumber(page);
	await expect(more.getByTestId('usage-tools')).toHaveText([
		/get_performance_trends\s*1/,
		/get_training_load\s*1/
	]);
	await expect(more.getByTestId('usage-status-rows')).toContainText('Completed');
	await expect(more).toContainText('$4 / $20 per million tokens');
	await expect(more).toContainText('1 in 20 takes longer than');
	await expectNoSideScroll(page);
	await captureScreen(page, testInfo, 'coach-usage-answers');
});

test('a fresh owner sees No coach runs yet, with $0.00 against the limit', async ({
	page
}, testInfo) => {
	await openUsage(page);
	await expect(page.getByTestId('usage-today')).toHaveText('$0.00');
	await expect(page.getByTestId('usage-limit')).toHaveText('today, of a $5.00 daily limit');
	await expect(page.getByTestId('usage-empty')).toContainText('No coach runs yet');
	await expect(page.getByTestId('usage-totals')).toHaveCount(0);
	await captureScreen(page, testInfo, 'coach-usage-empty');

	await gotoHydrated(page, '/coach/usage/answers');
	await expect(page.getByTestId('answers-empty')).toHaveText('No coach runs yet');
	await expect(runs(page)).toHaveCount(0);
	await expect(page.getByTestId('usage-all-time')).toHaveCount(0);
});

test('a run served by a model with no price is Not priced, with the cap’s caption', async ({
	page,
	request
}, testInfo) => {
	await seedCoach(request, 'unpriced-run');
	await openUsage(page);
	await expect(page.getByTestId('usage-unpriced')).toContainText(
		'The daily cap counts it at the highest known rate.'
	);
	await expect(page.getByTestId('usage-unpriced')).toContainText('It counted $');
	await captureScreen(page, testInfo, 'coach-usage-unpriced');

	await openAnswers(page);
	await expect(runs(page)).toHaveCount(1);
	await expect(runs(page).first().getByTestId('usage-run-cost')).toHaveText('Not priced');
	await openEveryNumber(page);
	await expect(page.getByTestId('usage-more')).toContainText('Not priced');
	await expect(page.getByTestId('usage-more')).toContainText('1 answer');
});

test('the usage pages have no WCAG A/AA violations in either theme', async ({ page, request }) => {
	await seedCoach(request, 'unpriced-run');
	await auditBoth(page);
});

test.describe('with the network in the test’s hands', () => {
	// page.route never sees a request from a page the service worker controls on WebKit.
	test.use({ serviceWorkers: 'block' });

	test('opening Usage is its History row busy, with no skeleton, until the page renders', async ({
		page
	}) => {
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route('**/coach/usage/__data.json*', async (route) => {
			await held;
			await route.continue().catch(() => undefined);
		});

		await gotoHydrated(page, '/coach/history');
		const row = page.getByTestId('usage-link');
		await expect(row).not.toHaveAttribute('aria-busy', /.*/);
		await row.click();
		await expect(row).toHaveAttribute('aria-busy', 'true');
		await expect(row).toContainText('Opening…');
		await expect(page.getByTestId('coach-loading')).toHaveText('Opening Usage');
		await expect(page.getByTestId('history-screen')).toHaveAttribute('aria-busy', 'true');
		release();
		await expect(page.getByTestId('usage-screen')).toBeVisible();
		await expect(page.getByTestId('usage-empty')).toContainText('No coach runs yet');
	});

	test('a load that fails is the statement Your usage didn’t load, and Try again loads it', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, '/coach/history');
		// The load's own soft failure, as when the database read fails: a 200 whose page data is
		// { failed: true } (devalue's flattened form).
		await page.route(
			'**/coach/usage/__data.json*',
			async (route) => {
				const response = await route.fetch();
				const body = (await response.json()) as { nodes: { data: unknown }[] };
				body.nodes.at(-1)!.data = [{ failed: 1 }, true];
				await route.fulfill({ response, json: body });
			},
			{ times: 1 }
		);
		await page.getByTestId('usage-link').click();
		const failed = page.getByTestId('usage-failed');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(failed.getByRole('heading', { level: 1 })).toHaveText('Your usage didn’t load');
		await expect(failed).toContainText('Check your connection, then try again. Nothing was lost.');
		await expect(page.getByTestId('back-to-history')).toBeVisible();
		await expect(page.getByTestId('usage-today')).toHaveCount(0);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-usage-failed');

		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(page.getByTestId('usage-empty')).toContainText('No coach runs yet');
		await expect(failed).toHaveCount(0);
		// The statement and its button are gone: focus goes to the page's heading, not the body.
		await expect(page.getByRole('heading', { level: 1, name: 'Usage' })).toBeFocused();
	});

	/** Fails the page data `matching` asks for with the load's own { failed: true }, while `on`. */
	async function failWhile(
		page: Page,
		matching: (url: URL) => boolean,
		on: { value: boolean }
	): Promise<void> {
		await page.route(matching, async (route) => {
			if (!on.value) return route.continue();
			const response = await route.fetch();
			const body = (await response.json()) as { nodes: { data: unknown }[] };
			body.nodes.at(-1)!.data = [{ failed: 1 }, true];
			await route.fulfill({ response, json: body });
		});
	}
	const answersData = (url: URL) => url.pathname.endsWith('/coach/usage/answers/__data.json');

	test('Every answer that fails loading is the statement with a way back to Usage, and Try again loads it', async ({
		page,
		request
	}) => {
		await setCoachFault(request, 'none');
		expect((await postTurn(request, LOOKUP)).status).toBe(200);
		const failing = { value: true };
		await failWhile(page, answersData, failing);

		await openUsage(page);
		await page.getByTestId('usage-details-link').click();
		const failed = page.getByTestId('usage-failed');
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(failed.getByRole('heading', { level: 1 })).toHaveText('Your usage didn’t load');
		await expect(page.getByTestId('answers-screen')).toBeVisible();
		await expect(runs(page)).toHaveCount(0);
		await expectNoSideScroll(page);

		// The back link is Usage's own: it leaves the failure for the page before it.
		await expect(page.getByTestId('back-to-usage')).toHaveAttribute('href', '/coach/usage');
		await page.getByTestId('back-to-usage').click();
		await expect(page).toHaveURL(/\/coach\/usage$/);
		await expect(page.getByTestId('usage-today')).toBeVisible();

		// Failing again after Try again leaves the statement and its button in place, ready to press.
		await page.getByTestId('usage-details-link').click();
		const again = failed.getByRole('button', { name: 'Try again' });
		// The statement says itself afresh each time Try again fails (so a screen reader hears it
		// again): the heading in place before the press is a new element after it.
		await failed
			.getByRole('heading', { level: 1 })
			.evaluate((el) => el.setAttribute('data-old', ''));
		const retried = page.waitForResponse((r) => answersData(new URL(r.url())));
		await again.click();
		await retried;
		await expect(again).not.toHaveAttribute('aria-busy', 'true');
		await expect(again).toBeEnabled();
		await expect(failed).toBeVisible();
		await expect(failed.getByRole('heading', { level: 1 })).toHaveText('Your usage didn’t load');
		await expect(failed.locator('[data-old]')).toHaveCount(0);

		failing.value = false;
		await again.click();
		await expect(runs(page)).toHaveCount(1);
		await expect(failed).toHaveCount(0);
		await expect(page.getByRole('heading', { level: 1, name: 'Every answer' })).toBeFocused();
	});

	test('Show older pages the runs 20 at a time, tries again after a failure, and hands focus on when the last page takes its button', async ({
		page,
		request
	}) => {
		// 21 lookups, each a run with no model call: a full page and one more.
		await setCoachFault(request, 'none');
		for (let i = 0; i < 21; i++) expect((await postTurn(request, LOOKUP)).status).toBe(200);

		// The older page's own load fails first: Show older reads `?before=` without navigating.
		const failing = { value: true };
		await failWhile(page, (url) => answersData(url) && url.searchParams.has('before'), failing);
		await gotoHydrated(page, '/coach/usage/answers');
		await expect(runs(page)).toHaveCount(20);
		const older = page.getByTestId('usage-older');
		await expect(older).toHaveText('Show older');
		const status = page.getByRole('status').filter({ hasText: /older answer|Loading older/ });
		await older.focus();
		await page.keyboard.press('Enter');
		await expect(page.getByTestId('usage-older-failed')).toHaveText('Couldn’t load older answers.');
		await expect(page.getByTestId('usage-older-failed')).toHaveAttribute('role', 'alert');
		// The rows before it stay, and so does the button, still focused: pressing it is the retry.
		await expect(runs(page)).toHaveCount(20);
		await expect(older).toBeFocused();

		failing.value = false;
		await page.keyboard.press('Enter');
		await expect(runs(page)).toHaveCount(21);
		await expect(older).toHaveCount(0);
		await expect(page.getByTestId('usage-older-failed')).toHaveCount(0);
		// The button went with the last page: focus is on the first new row, not the page's start,
		// and the status line says what came in.
		await expect(runs(page).nth(20)).toBeFocused();
		await expect(status).toHaveText(/^\s*1 older answer shown, the first from .+\s*$/);
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('Usage and Every answer are the readable column at x = 288, with no table', async ({
		page,
		request
	}, testInfo) => {
		await seedCoach(request, 'unpriced-run');
		await openUsage(page);
		const column = async (testId: string) => {
			const box = (await page.getByTestId(testId).boundingBox())!;
			const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
			// The shell's readable column: 560 px of text, 200 px right of the rail.
			expect(Math.abs(title.x - 288), `the title starts at ${title.x}px`).toBeLessThanOrEqual(1);
			expect(Math.abs(box.x - 288), `the page starts at ${box.x}px`).toBeLessThanOrEqual(1);
			expect(Math.abs(box.width - 560), `the page is ${box.width}px wide`).toBeLessThanOrEqual(1);
		};
		await column('usage-screen');
		// The back link is kept (no list beside the page is the way back), and no table is drawn.
		await expect(page.getByTestId('back-to-history')).toBeVisible();
		await expect(page.locator('table')).toHaveCount(0);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'coach-usage-desktop');

		await openAnswers(page);
		await column('answers-screen');
		await expect(page.getByTestId('back-to-usage')).toBeVisible();
		await expect(page.locator('table')).toHaveCount(0);
		await expectNoSideScroll(page);
		// A run keeps its three columns on one line at a desk: the cost, 84 px, ends the row.
		const row = (await runs(page).first().boundingBox())!;
		const cost = (await runs(page).first().getByTestId('usage-run-cost').boundingBox())!;
		expect(Math.abs(row.x + row.width - (cost.x + cost.width))).toBeLessThanOrEqual(1);
		expect(Math.abs(cost.width - 84), `the cost column is ${cost.width}px`).toBeLessThanOrEqual(1);
		expect(row.height).toBeGreaterThanOrEqual(60);
	});

	test('the usage pages have no WCAG A/AA violations on a desktop window in either theme', async ({
		page,
		request
	}) => {
		await seedCoach(request, 'unpriced-run');
		await auditBoth(page);
	});
});

test.describe('at 320 px', () => {
	test('Usage and Every answer keep every run on its grid, with no side scroll', async ({
		page,
		request
	}) => {
		await seedCoach(request, 'unpriced-run');
		await setCoachFault(request, 'none');
		expect((await postTurn(request, LOOKUP)).status).toBe(200);
		// One run a day back, so a row reads its longest time, 'Yesterday, 18:30': a copy of the
		// seeded run with its start and finish a day earlier (inserting a run is allowed; changing
		// one is not).
		await query(
			`insert into agent_runs
			select (jsonb_populate_record(null::agent_runs, to_jsonb(r) || jsonb_build_object(
				'id', gen_random_uuid(),
				'started_at', r.started_at - interval '1 day',
				'finished_at', r.finished_at - interval '1 day'))).*
			from agent_runs r where r.model_calls > 0 limit 1`
		);
		await page.setViewportSize({ width: 320, height: 640 });
		await openUsage(page);
		await expectNoSideScroll(page);
		await openAnswers(page);
		await expectNoSideScroll(page);
		await expect(runs(page)).toHaveCount(3);
		await expect(runs(page).last()).toContainText(/Yesterday, \d\d:\d\d/);
		// A run's time and model stay inside their column: none runs under the columns beside them.
		const misplaced = await runs(page).evaluateAll((rows) =>
			rows.flatMap((row, index) => {
				const how = row.querySelector('[data-testid="usage-run-how"]')!.getBoundingClientRect();
				return [...row.querySelectorAll('.when > span')]
					.filter(
						(el) =>
							el.scrollWidth > el.clientWidth || el.getBoundingClientRect().right > how.left + 0.5
					)
					.map((el) => `run ${index}: ${el.textContent}`);
			})
		);
		expect(misplaced).toEqual([]);
		await expectNoSideScroll(page);
	});
});
