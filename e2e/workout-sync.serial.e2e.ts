/**
 * The workout's sync status, Fix and Discard, and a lost session, against the real server (sync
 * 'real'): transient failures retry and land once; a refusal or a change that keeps failing is
 * shown in words with Fix, Try again and Discard; a 401 leaves no workout details and loses no
 * change; a recovery session keeps everything. Each test asserts only its own workout's rows, by
 * client id. Serial: the session tests mint and revoke sessions of the one owner.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { DB_NAME, STORES } from '../src/lib/client/workout/names';
import type { OutboxStatus } from '../src/lib/client/workout/outbox-rules';
import { SYNC_URL } from '../src/lib/client/workout/sync';
import type { MutationPayloads, StrengthKit, SyncRequest } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { syncWords } from '../src/lib/ui/workout/sync-words';
import { boxOf, DESKTOP, layoutWidth, tokenPx } from './desktop';
import { captureScreen, query, SAME_ORIGIN, signedOut } from './support';
import {
	closeSheet,
	gotoWorkout,
	injectMutation,
	openAllExercises,
	openSets,
	readOutbox,
	readWorkout,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	const { strength } = await workoutDay();
	// Ad hoc: the fixture's planned session is not in this database.
	kit = { ...strength, plannedLineage: null, plannedSessionId: null, programId: null };
	kit.exercises = kit.exercises.map((e) => ({ ...e, plannedLineage: null }));
});

const SQUAT = 'back_squat';
const DONE = {
	reps: 5,
	seconds: null,
	metres: null,
	weight: 100,
	assistance: null,
	unit: 'kg',
	rpe: 8,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
} as const satisfies MutationPayloads['set.edit'];

const logOf = (
	workoutId: string,
	setIndex: number,
	over: Partial<MutationPayloads['set.log']> = {}
) => {
	const slot = kit.exercises.find((e) => e.exercise.key === SQUAT)!;
	return createMutation('set.log', {
		workoutId,
		at: new Date().toISOString(),
		payload: {
			position: slot.position,
			exerciseId: slot.exercise.id,
			plannedLineage: null,
			setIndex,
			...DONE,
			...over
		}
	});
};

/** The rows Postgres holds for these set client ids: one per id that landed. */
const rowsOf = async (ids: string[]) =>
	query<{ id: string; weight: number | null }>(
		'select client_mutation_id as id, weight::float8 as weight from set_records where client_mutation_id = any($1)',
		[ids]
	);

const workoutRow = async (clientId: string) =>
	(
		await query<{ planned_session_id: string | null }>(
			'select planned_session_id from workouts where client_id = $1',
			[clientId]
		)
	)[0];

const pill = (page: Page) => page.getByTestId('sync-pill');

/** A colour token as the browser computes it, to compare with a computed colour. */
const tokenColor = (page: Page, token: string) =>
	page.evaluate((name) => {
		const probe = document.createElement('span');
		probe.style.color = `var(${name})`;
		document.body.append(probe);
		const color = getComputedStyle(probe).color;
		probe.remove();
		return color;
	}, token);
const sheet = (page: Page) => page.getByTestId('sync-sheet');
const issue = (page: Page) => sheet(page).getByTestId('sync-issue');
const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

/** Opens the workout page against the real server, the store connected. */
async function open(page: Page) {
	await gotoWorkout(page, 'strength', { sync: 'real' });
	await expect(page.locator('main#main[data-store]')).toBeAttached();
}

/** axe in both themes: the page as it is, then in the light theme. */
async function audit(page: Page, what: string) {
	for (const theme of ['dark', 'light']) {
		await page.evaluate((t) => {
			if (t === 'light') document.documentElement.dataset.theme = t;
			else delete document.documentElement.dataset.theme;
		}, theme);
		// The colours ease to the new theme: axe reads them once they have settled.
		await page.waitForFunction(() =>
			document
				.getAnimations()
				.every(
					(a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity
				)
		);
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
		expect(found, `${what}, ${theme}`).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

/**
 * Every text the pill showed, in order: a state that lasts a moment is still seen. With each, the
 * pill's left edge, which must not move as its words change (no layout shift without input).
 */
const recordPill = (page: Page) =>
	page.addInitScript(() => {
		const seen: string[] = [];
		const boxes = new Set<string>();
		Object.assign(window, { __pill: seen, __pillBoxes: boxes });
		new MutationObserver(() => {
			const text = document.querySelector('[data-testid="sync-pill"]')?.textContent?.trim();
			if (!text || seen.at(-1) === text) return;
			seen.push(text);
			const pill = document.querySelector('[data-testid="sync-status"] .pill');
			if (!pill) return;
			const { left, top, width, height } = pill.getBoundingClientRect();
			boxes.add(JSON.stringify([left, top, width, height]));
		}).observe(document, { subtree: true, childList: true, characterData: true });
	});
const pillTexts = (page: Page) =>
	page.evaluate(() => (window as unknown as { __pill: string[] }).__pill);
const pillBoxes = (page: Page) =>
	page.evaluate(() => [...(window as unknown as { __pillBoxes: Set<string> }).__pillBoxes]);

/** Every message the pill can show (sync-words.ts), with one- and three-digit counts and "999+". */
const MESSAGES = [1, 999, 1000].flatMap((n) =>
	(
		[
			{ state: 'synced' },
			{ state: 'saving', pending: n },
			{ state: 'offline', pending: n },
			{ state: 'unreachable', waiting: n },
			{ state: 'retrying', seconds: n === 1 ? 1 : 60, pending: n },
			{ state: 'attention', count: n },
			{ state: 'signed-out', waiting: n },
			{ state: 'passkey', waiting: n }
		] satisfies OutboxStatus[]
	).map((status) => syncWords(status).text)
);

/**
 * The pill's box with each message in its words, as the component writes them (one text node),
 * and whether the header then scrolls sideways; its own words are put back after.
 */
const boxesThrough = (page: Page) =>
	page
		.getByTestId('sync-status')
		.locator('.words')
		.evaluate((words, messages) => {
			const text = words.lastChild!;
			const own = text.nodeValue;
			const header = document.querySelector('[data-testid="workout-header"]')!;
			const boxes = messages.map((message) => {
				text.nodeValue = message;
				const { left, top, width, height } = words.parentElement!.getBoundingClientRect();
				return { left, top, width, height, overflow: header.scrollWidth > header.clientWidth };
			});
			text.nodeValue = own;
			return boxes;
		}, MESSAGES);

const idsOf = (route: Route) =>
	(route.request().postDataJSON() as SyncRequest).mutations.map((m) => m.id);

/** A workout whose start has synced, open on the page. */
async function syncedWorkout(page: Page) {
	const workoutId = await seedWorkout(page, kit);
	await open(page);
	await synced(page);
	return workoutId;
}

test.describe('the workout sync status', () => {
	// page.route holds, fails and rewrites requests: on WebKit only without a service worker.
	test.use({ serviceWorkers: 'block' });

	test('a 500 twice, then a pass: Retrying, then Saved, and one row per set', async ({ page }) => {
		await recordPill(page);
		let sent = 0;
		await page.route(`**${SYNC_URL}`, (route) =>
			++sent <= 2
				? route.fulfill({ status: 500, json: { error: 'unavailable' } })
				: route.continue()
		);
		const workoutId = await seedWorkout(page, kit);
		const set = logOf(workoutId, 1);
		await injectMutation(page, set);

		await open(page);
		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		expect(sent).toBe(3);
		expect(await pillTexts(page)).toContainEqual(expect.stringMatching(/^Retrying in \d+ s$/));
		expect(await pillBoxes(page), 'the pill keeps its box').toHaveLength(1);
		expect(await rowsOf([set.id])).toHaveLength(1);
	});

	test('dead gym Wi-Fi: a sign-in page and a dropped connection read Can’t connect and count nothing, then Saved, one row', async ({
		page
	}) => {
		await recordPill(page);
		let sent = 0;
		let release!: () => void;
		const gate = new Promise<void>((resolve) => (release = resolve));
		await page.route(`**${SYNC_URL}`, async (route) => {
			sent++;
			if (sent === 1) {
				// A captive portal answers in its own words: not this server's JSON.
				const body = '<!doctype html><title>Sign in to Gym Wi-Fi</title>';
				return route.fulfill({ status: 200, contentType: 'text/html', body });
			}
			if (sent === 2) return route.abort('connectionreset');
			await gate;
			return route.continue();
		});
		const workoutId = await seedWorkout(page, kit);
		const set = logOf(workoutId, 1);
		await injectMutation(page, set);

		await open(page);
		// The third try waits at the gate: still out of reach, as far as the device knows.
		await expect.poll(() => sent, { timeout: 15_000 }).toBe(3);
		await expect(pill(page)).toHaveText(/^\s*Can’t connect, \d+ waiting\s*$/);
		const waiting = (await readOutbox(page)) as unknown as {
			attempts: number;
			failingSince: number | null;
		}[];
		expect(waiting.length).toBeGreaterThan(0);
		expect(waiting.map((e) => [e.attempts, e.failingSince])).toEqual(waiting.map(() => [0, null]));

		release();
		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		expect(sent).toBe(3);
		expect(await pillBoxes(page), 'the pill keeps its box').toHaveLength(1);
		expect(await rowsOf([set.id])).toHaveLength(1);
	});

	test('every message, quiet or opening the sheet, at the default and 150 % text: one pill box, no sideways scroll', async ({
		page
	}) => {
		const workoutId = await syncedWorkout(page);
		const sizes = ['', '150%'];
		const measure = async () => {
			const boxes = [];
			for (const size of sizes) {
				await page.evaluate((s) => (document.documentElement.style.fontSize = s), size);
				const through = await boxesThrough(page);
				expect(through, `every message at ${size || 'the default'} text`).toEqual(
					through.map(() => ({ ...through[0], overflow: false }))
				);
				boxes.push(through[0]);
			}
			return boxes;
		};
		await expect(pill(page)).toHaveText('Saved');
		const quiet = await measure();
		await page.evaluate(() => (document.documentElement.style.fontSize = ''));
		await injectMutation(page, logOf(workoutId, 1, { weight: 1001 }));
		await expect(pill(page)).toHaveText('1 needs attention');
		expect(await measure(), 'the sheet button keeps the quiet box').toEqual(quiet);
	});

	test('the word sits before the clock with one dot between', async ({ page }) => {
		await syncedWorkout(page);
		await expect(pill(page)).toHaveText('Saved');
		const header = page.getByTestId('workout-header');
		// The dot is drawn only once the word and the clock are both there: wait for it, then measure.
		await expect(header.locator('.dot')).toBeVisible();
		const words = await boxOf(pill(page).locator('.words'));
		const dot = await boxOf(header.locator('.dot'));
		const clock = await boxOf(header.getByRole('timer', { name: /^Workout time/ }));
		await expect(header.locator('.dot')).toHaveText('·');
		await expect(header.locator('.dot')).toHaveAttribute('aria-hidden', 'true');
		expect(await header.locator('.dot').evaluate((el) => getComputedStyle(el).color)).toBe(
			await tokenColor(page, '--color-text-tertiary')
		);
		// The dot's left edge meets the words' right edge; the gap to the clock is the dot's width.
		expect(Math.abs(dot.x - (words.x + words.width))).toBeLessThanOrEqual(1);
		const gap = clock.x - (words.x + words.width);
		expect(gap).toBeGreaterThanOrEqual(8);
		expect(gap).toBeLessThanOrEqual(16);
		// One 44 px row from y = 12: the word's and the clock's centres at y = 34; the clock at the
		// gutter, 28 px in.
		expect(Math.abs(words.y + words.height / 2 - 34)).toBeLessThanOrEqual(1);
		expect(Math.abs(clock.y + clock.height / 2 - 34)).toBeLessThanOrEqual(1);
		const width = page.viewportSize()!.width;
		expect(Math.abs(clock.x + clock.width - (width - 28))).toBeLessThanOrEqual(1);
	});

	test('an answer lost after the server committed: resent, answered duplicate, one row', async ({
		page
	}) => {
		const answers: string[][] = [];
		await page.route(`**${SYNC_URL}`, async (route) => {
			const response = await route.fetch();
			const { results } = (await response.json()) as { results: { status: string }[] };
			answers.push(results.map((r) => r.status));
			return answers.length === 1 ? route.abort() : route.fulfill({ response });
		});
		const workoutId = await seedWorkout(page, kit);
		const set = logOf(workoutId, 1);
		await injectMutation(page, set);

		await open(page);
		await synced(page);
		expect(answers).toEqual([
			['applied', 'applied'],
			['duplicate', 'duplicate']
		]);
		expect(await rowsOf([set.id])).toHaveLength(1);
		await expect(pill(page)).toHaveText('Saved');
	});

	test('a set the server refuses needs attention; the sheet says why; Discard, confirmed, removes it for good', async ({
		page
	}, testInfo) => {
		const workoutId = await syncedWorkout(page);
		const bad = logOf(workoutId, 1, { weight: 1001 });
		await injectMutation(page, bad);

		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		// One sheet: what failed and why is its sentence, then three plain rows (v2/12c).
		await expect(sheet(page)).toHaveAccessibleName('A change didn’t save');
		await expect(sheet(page)).toHaveAccessibleDescription(
			'Back squat, set 1 · 1,001 kg × 5. Weight: Up to 1000 kg.'
		);
		await expect(issue(page)).toHaveCount(1);
		await expect(issue(page).getByTestId('fix-change')).toHaveText('Fix it');
		await expect(issue(page).getByTestId('try-again')).toHaveCount(0);
		await expect(issue(page).getByTestId('discard-change')).toHaveText('Discard it');
		await captureScreen(page, testInfo, 'workout-sync-error');
		await audit(page, 'the sheet');

		// Discard asks once, in the same dialog, with the safe choice focused.
		await issue(page).getByTestId('discard-change').click();
		await expect(sheet(page)).toHaveAccessibleName('Discard this change?');
		await expect(sheet(page)).toHaveAccessibleDescription(
			'Discard removes the set. There’s no undo.'
		);
		await expect(issue(page).getByTestId('confirm-discard')).toHaveText('Discard it');
		await expect(issue(page).getByTestId('keep-change')).toHaveText('Keep it');
		await expect(issue(page).getByTestId('keep-change')).toBeFocused();
		await audit(page, 'the confirmation');
		// Keep goes back, with the focus on Discard it; asking again puts it back on Keep.
		await issue(page).getByTestId('keep-change').click();
		await expect(sheet(page)).toHaveAccessibleName('A change didn’t save');
		await expect(issue(page).getByTestId('discard-change')).toBeFocused();
		await issue(page).getByTestId('discard-change').click();
		await expect(issue(page).getByTestId('keep-change')).toBeFocused();
		await issue(page).getByTestId('confirm-discard').click();

		await expect(issue(page)).toHaveCount(0);
		await synced(page);
		await expect(sheet(page)).toHaveAccessibleName('Saved');
		await expect(sheet(page)).toHaveAccessibleDescription('Everything on this device is saved.');
		await expect(pill(page)).toHaveText('Saved');
		// The word is no longer a button, so a closed sheet leaves the focus on the page's main.
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();
		await expect(page.locator('main#main')).toBeFocused();
		// The set's row, in Sets so far (v2/10d), once the sync sheet is closed.
		await openSets(page);
		await expect(setRows(page).first()).not.toContainText('1,001');
		await closeSheet(page, 'sets-sheet');
		// The discarded id reached the server, so no request still carrying it can land it.
		await expect
			.poll(() => query('select type from sync_mutations where mutation_id = $1', [bad.id]))
			.toEqual([{ type: 'discarded' }]);
		expect(await rowsOf([bad.id])).toEqual([]);
	});

	test('a double tap on Discard it only asks: the change and the one behind it stay, and the question shows', async ({
		page
	}) => {
		const workoutId = await syncedWorkout(page);
		const first = logOf(workoutId, 1, { weight: 1001 });
		await injectMutation(page, first);
		await expect(pill(page)).toHaveText('1 needs attention');
		// An effort edit of set 1 waits behind it: the footnote under the rows, which leaves the
		// layout while the question shows, moving the red row under the finger.
		await injectMutation(
			page,
			createMutation('set.edit', {
				workoutId,
				entityId: first.entityId,
				at: new Date().toISOString(),
				payload: { ...DONE, weight: 1001, rpe: 8 }
			})
		);
		await pill(page).click();
		await expect(issue(page).getByTestId('sync-more')).toHaveText('1 waits for this one.');

		await issue(page).getByTestId('discard-change').dblclick();
		await expect(sheet(page)).toHaveAccessibleName('Discard 2 changes?');
		await expect(issue(page).getByTestId('confirm-discard')).toBeVisible();
		// Past the window, with time for a discard to have gone through the store.
		await page.waitForTimeout(800);
		expect((await readOutbox(page)).map((e) => e.envelope.type)).toEqual(['set.log', 'set.edit']);
		await expect(sheet(page)).toHaveAccessibleName('Discard 2 changes?');

		// A press after it does discard both.
		await issue(page).getByTestId('confirm-discard').click();
		await synced(page);
		expect(await rowsOf([first.id])).toEqual([]);
	});

	test('a refused set, fixed in the set editor: re-queued under its id, one row with the fix', async ({
		page
	}) => {
		const workoutId = await syncedWorkout(page);
		const bad = logOf(workoutId, 1, { weight: 1001 });
		await injectMutation(page, bad);

		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		await expect(issue(page).getByTestId('fix-change')).toHaveText('Fix it');
		await issue(page).getByTestId('fix-change').click();
		const editor = page.getByTestId('set-editor');
		await expect(editor).toHaveAccessibleName('Fix set 1');
		// One red line says why, then only what can fix it: the load and the amount, 60 px steppers.
		await expect(editor.getByTestId('fix-reason')).toHaveText('Not sent. Weight: Up to 1000 kg.');
		await expect(editor.getByTestId('fix-reason')).toHaveCSS(
			'color',
			await tokenColor(page, '--color-danger')
		);
		await expect(editor.getByTestId('edit-load')).toHaveCount(1);
		await expect(editor.getByTestId('edit-amount')).toHaveCount(1);
		for (const id of ['edit-missed', 'edit-warmup', 'edit-rpe']) {
			await expect(editor.getByTestId(id)).toHaveCount(0);
		}
		await expect(editor.getByRole('radio')).toHaveCount(0);
		for (const name of [/^Decrease /, /^Increase /]) {
			const box = await boxOf(editor.getByTestId('edit-load').getByRole('button', { name }));
			expect(Math.abs(box.width - 60)).toBeLessThanOrEqual(1);
			expect(Math.abs(box.height - 60)).toBeLessThanOrEqual(1);
		}
		await expect(editor.getByTestId('save-set')).toHaveText('Save and send');
		await expect(editor.getByTestId('delete-set')).toHaveCount(0);
		const load = editor.getByTestId('edit-load').getByRole('spinbutton');
		await load.click();
		await load.fill('100');
		await load.press('Enter');
		// A double press on Save is one Save: the second waits for the first and says nothing.
		await editor.getByTestId('save-set').dblclick();

		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		expect(await rowsOf([bad.id])).toEqual([{ id: bad.id, weight: 100 }]);
		await expect(page.getByText('That fix wasn’t saved.')).toHaveCount(0);
		// The editor has closed over the sheet, which took the last change away: focus is in the
		// sheet, not left in the closed editor or on the page behind it.
		await expect(editor).toBeHidden();
		await expect
			.poll(() =>
				page.evaluate(() => {
					const at = document.activeElement;
					return !!at && at.closest('[data-testid="sync-sheet"]') !== null;
				})
			)
			.toBe(true);
	});

	test('a refused effort edit shows its effort to fix: the chips show, and the picked effort lands once', async ({
		page
	}) => {
		const workoutId = await syncedWorkout(page);
		const set = logOf(workoutId, 1);
		await injectMutation(page, set);
		await synced(page);
		const bad = createMutation('set.edit', {
			workoutId,
			entityId: set.entityId,
			at: new Date().toISOString(),
			payload: { ...DONE, rpe: 11 }
		});
		await injectMutation(page, bad);

		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		await issue(page).getByTestId('fix-change').click();
		const editor = page.getByTestId('set-editor');
		await expect(editor).toHaveAccessibleName('Fix set 1');
		await expect(editor.getByTestId('fix-reason')).toContainText(/^\s*Not sent\. RPE: /);
		// The effort is the row's answer (v2/11g): it opens its own sheet, whose pick closes it.
		await expect(editor.getByTestId('edit-rpe')).toBeVisible();
		await expect(editor.getByTestId('edit-missed')).toHaveCount(0);
		await expect(editor.getByTestId('edit-warmup')).toHaveCount(0);
		await editor.getByTestId('edit-rpe').click();
		await page
			.getByRole('dialog', { name: 'RPE' })
			.getByRole('radio', { name: '7', exact: true })
			.check();
		await expect(page.getByRole('dialog', { name: 'RPE' })).toBeHidden();
		await expect(editor.getByTestId('edit-rpe')).toContainText('7');
		await editor.getByTestId('save-set').click();

		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		const rows = await query<{ rpe: number | null }>(
			'select rpe::float8 as rpe from set_records where client_mutation_id = $1',
			[set.id]
		);
		expect(rows).toEqual([{ rpe: 7 }]);
	});

	test('a refused set stays in the top line while All exercises shows, which covers the set (v2/11d)', async ({
		page
	}) => {
		const workoutId = await syncedWorkout(page);
		await injectMutation(page, logOf(workoutId, 1, { weight: 1001 }));
		await expect(pill(page)).toHaveText('1 needs attention');
		await openAllExercises(page);
		await expect(page.getByTestId('workout-header').getByTestId('sync-pill')).toHaveText(
			'1 needs attention'
		);
	});

	test('a start refused for a planned session that does not exist lands, with its set, kept unplanned', async ({
		page
	}) => {
		const planned = {
			...kit,
			plannedSessionId: crypto.randomUUID(),
			plannedLineage: crypto.randomUUID(),
			programId: crypto.randomUUID()
		};
		const workoutId = await seedWorkout(page, planned);
		const set = logOf(workoutId, 1);
		await injectMutation(page, set);
		await open(page);

		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		await expect(sheet(page)).toHaveAccessibleDescription(
			`${kit.title} started. Planned session: No such planned session.`
		);
		await issue(page)
			.getByRole('button', { name: 'Keep it as a session not linked to the plan' })
			.click();

		await synced(page);
		expect(await workoutRow(workoutId)).toEqual({ planned_session_id: null });
		expect(await rowsOf([set.id])).toHaveLength(1);
		const [start] = await query<{ id: string }>(
			'select mutation_id as id from sync_mutations where mutation_id = $1',
			[workoutId]
		);
		expect(start).toEqual({ id: workoutId }); // the same id, re-queued
	});

	test('a change answered retry for ever is parked after the cap; Try again re-sends it; Discard removes it', async ({
		page
	}, testInfo) => {
		await page.clock.install();
		const workoutId = await syncedWorkout(page);
		const stuck = logOf(workoutId, 1);
		let tries = 0;
		await page.route(`**${SYNC_URL}`, (route) => {
			if (!idsOf(route).includes(stuck.id)) return route.continue();
			tries += 1;
			return route.fulfill({
				json: { v: 1, results: [{ id: stuck.id, status: 'retry', code: 'unavailable' }] }
			});
		});
		await injectMutation(page, stuck);
		await expect.poll(() => tries).toBeGreaterThan(0);
		// The same as below: the clock moves on only once the first failure is counted.
		await expect.poll(() => tries).toBeGreaterThan(1);

		await page.clock.fastForward('24:00:01');
		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		await expect(sheet(page)).toHaveAccessibleName('A change didn’t save');
		await expect(sheet(page)).toHaveAccessibleDescription(
			"Back squat, set 1 · 100 kg × 5. Couldn't sync for a day: the server is busy."
		);
		await captureScreen(page, testInfo, 'workout-sync-stuck');
		await audit(page, 'a stuck change');

		const before = tries;
		await issue(page).getByTestId('try-again').click();
		await expect.poll(() => tries).toBeGreaterThan(before);
		// The next attempt is only scheduled once this one's answer is applied, so the clock moves
		// on after its failure is counted (else its 24 hours start from the jump, not the failure).
		const answered = tries;
		await expect.poll(() => tries).toBeGreaterThan(answered);
		// The sheet follows the outbox: the change waits again, listed with nothing to do.
		await expect(sheet(page)).toHaveAccessibleName('Kept on this device');
		await expect(sheet(page).getByTestId('sync-pending')).toHaveCount(1);
		await expect(sheet(page).getByTestId('sync-pending')).toContainText('Back squat, set 1');
		await expect(sheet(page).getByTestId('sync-pending')).toContainText('100 kg × 5');

		await page.clock.fastForward('24:00:01');
		await expect(sheet(page)).toHaveAccessibleName('A change didn’t save');
		await expect(issue(page).getByTestId('discard-change')).toBeVisible();
		await issue(page).getByTestId('discard-change').click();
		await issue(page).getByTestId('confirm-discard').click();
		await synced(page);
		expect(await rowsOf([stuck.id])).toEqual([]);
	});

	test('several changes need attention: one at a time, oldest first, and what waits says so', async ({
		page
	}) => {
		const workoutId = await syncedWorkout(page);
		const first = logOf(workoutId, 1, { weight: 1001 });
		await injectMutation(page, first);
		await expect(pill(page)).toHaveText('1 needs attention');
		await injectMutation(page, logOf(workoutId, 2, { weight: 1002 }));
		await expect(pill(page)).toHaveText('2 need attention');
		// An effort edit of set 1 waits behind it: it depends on the refused change.
		await injectMutation(
			page,
			createMutation('set.edit', {
				workoutId,
				entityId: first.entityId,
				at: new Date().toISOString(),
				payload: { ...DONE, weight: 1001, rpe: 8 }
			})
		);

		await pill(page).click();
		await expect(sheet(page)).toHaveAccessibleName('2 changes didn’t save');
		await expect(sheet(page)).toHaveAccessibleDescription(
			'Back squat, set 1 · 1,001 kg × 5. Weight: Up to 1000 kg.'
		);
		await expect(issue(page).getByTestId('sync-more')).toHaveText(
			'1 more needs a look after this one. 1 waits until these are sorted.'
		);
		await issue(page).getByTestId('discard-change').click();
		await expect(sheet(page)).toHaveAccessibleName('Discard 2 changes?');
		await expect(sheet(page)).toHaveAccessibleDescription(
			'This one and 1 made after it that depends on it. Discard removes the set. There’s no undo.'
		);
		await expect(issue(page).getByTestId('confirm-discard')).toHaveText('Discard them');
		await expect(issue(page).getByTestId('keep-change')).toHaveText('Keep them');
		await issue(page).getByTestId('confirm-discard').click();

		// The next one follows: set 2's own refusal, with nothing else on the device.
		await expect(sheet(page)).toHaveAccessibleName('A change didn’t save');
		await expect(sheet(page)).toHaveAccessibleDescription(
			'Back squat, set 2 · 1,002 kg × 5. Weight: Up to 1000 kg.'
		);
		await expect(issue(page).getByTestId('sync-more')).toHaveCount(0);
	});

	test('a first request that never answers is aborted at 15 s and retried; it and a set logged meanwhile land once', async ({
		page
	}) => {
		await page.clock.install();
		let held = 0;
		let sent = 0;
		await page.route(`**${SYNC_URL}`, (route) => {
			sent += 1;
			if (++held === 1) return; // no answer, ever
			return route.continue();
		});
		const workoutId = await seedWorkout(page, kit);
		const first = logOf(workoutId, 1);
		await injectMutation(page, first);
		await open(page);
		await expect.poll(() => sent).toBe(1);

		const meanwhile = logOf(workoutId, 2);
		await injectMutation(page, meanwhile);
		await page.clock.fastForward(15_000);
		await page.clock.fastForward(2_000);

		await synced(page);
		expect(sent).toBe(2);
		expect((await rowsOf([first.id, meanwhile.id])).map((r) => r.id).sort()).toEqual(
			[first.id, meanwhile.id].sort()
		);
	});

	test('offline: Offline, N waiting, in words, then Saved once back', async ({
		page,
		context
	}, testInfo) => {
		const workoutId = await syncedWorkout(page);
		// The sheet loads on the word's first tap, and no service worker precaches it here (the built
		// app does: scripts/lib/precache-scope.ts): open it once online, with a change on its way.
		let hold = true;
		const held: Route[] = [];
		await page.route(`**${SYNC_URL}`, (route) => (hold ? void held.push(route) : route.continue()));
		await injectMutation(page, logOf(workoutId, 3));
		const word = page.locator('button[data-testid="sync-pill"]');
		await word.click();
		await expect(sheet(page)).toHaveAccessibleName('Kept on this device');
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();
		hold = false;
		await Promise.all(held.map((route) => route.continue()));
		await synced(page);
		await expect(pill(page)).toHaveText('Saved');

		await context.setOffline(true);
		await page.waitForFunction(() => !navigator.onLine);
		await injectMutation(page, logOf(workoutId, 1));
		await injectMutation(page, logOf(workoutId, 2));

		await expect(pill(page)).toHaveText('Offline, 2 waiting');
		await captureScreen(page, testInfo, 'workout-offline');
		// The word opens a plain list of what is kept on this device, with nothing to do.
		await pill(page).click();
		await expect(sheet(page)).toHaveAccessibleName('Kept on this device');
		await expect(sheet(page)).toHaveAccessibleDescription(
			'2 changes are waiting. They send by themselves when you’re back online.'
		);
		const waiting = sheet(page).getByTestId('sync-pending');
		await expect(waiting).toHaveCount(2);
		for (const [i, name] of ['Back squat, set 1', 'Back squat, set 2'].entries()) {
			await expect(waiting.nth(i)).toContainText(name);
			await expect(waiting.nth(i)).toContainText('100 kg × 5');
		}
		await audit(page, 'offline');
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();

		await context.setOffline(false);
		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
	});
});

/** A session for this browser context alone, minted by the test-only route: its id. */
async function mintSession(page: Page): Promise<string> {
	const res = await page.request.post('/api/test-support/session', { headers: SAME_ORIGIN });
	expect(res.status()).toBe(200);
	return ((await res.json()) as { sessionId: string }).sessionId;
}

/** Writes copies of what the server holds, as Today and History leave them on the device. */
async function seedServerCopies(page: Page) {
	await page.evaluate(
		async ({ name, stores, kit }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const tx = db.transaction([stores.kits, stores.library, stores.workouts], 'readwrite');
			tx.objectStore(stores.kits).put({ lineage: crypto.randomUUID(), kit, savedAt: Date.now() });
			tx.objectStore(stores.library).put({
				id: 'exercises',
				digest: 'test',
				exercises: [],
				savedAt: Date.now()
			});
			const finishedAt = new Date().toISOString();
			tx.objectStore(stores.workouts).put({
				id: crypto.randomUUID(),
				kind: 'strength',
				title: 'Yesterday',
				startedAt: finishedAt,
				status: 'completed',
				finishedAt,
				kit,
				canonical: null,
				device: {}
			});
			await new Promise((resolve) => (tx.oncomplete = resolve));
			db.close();
		},
		{ name: DB_NAME, stores: STORES, kit }
	);
}

const countOf = (page: Page, store: string) =>
	page.evaluate(
		async ({ name, store }) => {
			const db = await new Promise<IDBDatabase>((resolve) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
			});
			const count = db.transaction(store, 'readonly').objectStore(store).count();
			const n = await new Promise<number>(
				(resolve) => (count.onsuccess = () => resolve(count.result))
			);
			db.close();
			return n;
		},
		{ name: DB_NAME, store }
	);

test.describe('losing the session', () => {
	test.use({ storageState: signedOut, serviceWorkers: 'block' });

	test('a 401 leaves no workout details and no server copies, keeps both changes, and a sign-in brings it back', async ({
		page
	}, testInfo) => {
		const session = await mintSession(page);
		const workoutId = await syncedWorkout(page);
		await expect(page.getByTestId('workout-header')).toContainText(kit.title);
		await seedServerCopies(page);

		await query(
			"update auth_sessions set revoked_at = now(), revoked_reason = 'test' where id = $1",
			[session]
		);
		const sets = [logOf(workoutId, 1), logOf(workoutId, 2)];
		for (const set of sets) await injectMutation(page, set);

		await expect(page.getByTestId('workout-signed-out')).toContainText('Signed out on this device');
		await expect(page.getByTestId('workout-signed-out')).toContainText(
			'Two changes are waiting here. Sign in and they send, then your workout comes back.'
		);
		await expect(
			page.getByTestId('workout-signed-out').getByRole('heading', { level: 1 })
		).toHaveText('Signed out on this device');
		// The statement's is the page's one h1: the top line draws none beside it.
		await expect(page.locator('main#main h1')).toHaveCount(1);
		await expect(page.getByTestId('signed-out-sign-in')).toHaveAttribute(
			'href',
			'/?next=%2Fworkout'
		);
		await expect(pill(page)).toHaveText('Sign in to sync');
		const main = page.locator('main#main');
		await expect(main).not.toContainText(kit.title);
		await expect(main).not.toContainText('Back squat');
		await captureScreen(page, testInfo, 'workout-signed-out');
		await audit(page, 'signed out');

		// The word opens a sentence and one button, and no change or name (docs/security.md).
		await pill(page).click();
		await expect(sheet(page)).toHaveAccessibleName('Sign in to sync');
		await expect(sheet(page)).toHaveAccessibleDescription(
			'You’re signed out on this device. 2 changes are kept here and send when you sign in.'
		);
		await expect(sheet(page).getByTestId('sync-sign-in')).toHaveAttribute(
			'href',
			'/?next=%2Fworkout'
		);
		await expect(main).not.toContainText(kit.title);
		await expect(sheet(page)).not.toContainText(kit.title);
		await expect(sheet(page)).not.toContainText('Back squat');
		await audit(page, 'the signed-out sheet');
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();

		expect(await countOf(page, STORES.kits)).toBe(0);
		expect(await countOf(page, STORES.library)).toBe(0);
		expect(await countOf(page, STORES.workouts)).toBe(1);
		expect(await readWorkout(page, workoutId)).toMatchObject({ kit: null, canonical: null });
		expect((await readOutbox(page)).map((e) => e.envelope.id)).toEqual(sets.map((s) => s.id));
		expect(await rowsOf(sets.map((s) => s.id))).toEqual([]);

		// Signing in again: the changes sync, and the workout is rebuilt from the server.
		await mintSession(page);
		await page.reload();
		await synced(page);
		await expect(page.getByTestId('workout-header')).toContainText(kit.title);
		await expect(pill(page)).toHaveText('Saved');
		expect(await rowsOf(sets.map((s) => s.id))).toHaveLength(2);
	});

	const revoke = (session: string) =>
		query("update auth_sessions set revoked_at = now(), revoked_reason = 'test' where id = $1", [
			session
		]);

	test('a 401 closes an open sync sheet and its Fix editor', async ({ page }) => {
		const session = await mintSession(page);
		const workoutId = await syncedWorkout(page);
		await injectMutation(page, logOf(workoutId, 1, { weight: 1001 }));
		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		await issue(page).getByTestId('fix-change').click();
		const editor = page.getByTestId('set-editor');
		await expect(editor).toBeVisible();

		await revoke(session);
		await injectMutation(page, logOf(workoutId, 2));

		await expect(page.getByTestId('workout-signed-out')).toContainText(
			'Two changes are waiting here. Sign in and they send, then your workout comes back.'
		);
		await expect(editor).toBeHidden();
		await expect(sheet(page)).toBeHidden();
		await expect(page.locator('body')).not.toContainText('Back squat');
	});

	test('a page reloaded after a 401 shows no workout details while the server is out of reach', async ({
		page
	}) => {
		const session = await mintSession(page);
		await seedWorkout(page, kit); // its start not sent yet
		await revoke(session);
		await open(page);
		await expect(page.getByTestId('workout-signed-out')).toContainText(
			'One change is waiting here. Sign in and it sends, then your workout comes back.'
		);

		await page.route('**/api/workouts/**', (route) => route.abort());
		// Never shown, not even before the sync engine loads.
		await page.addInitScript((title) => {
			new MutationObserver(() => {
				if (document.querySelector('main')?.textContent?.includes(title)) {
					Object.assign(window, { __shown: true });
				}
			}).observe(document, { subtree: true, childList: true, characterData: true });
		}, kit.title);
		await page.reload();

		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(page.getByTestId('workout-signed-out')).toContainText(
			'One change is waiting here. Sign in and it sends, then your workout comes back.'
		);
		await expect(page.locator('main#main')).not.toContainText(kit.title);
		expect(await page.evaluate(() => '__shown' in window)).toBe(false);
	});

	test('a recovery session: Add a passkey to sync, and nothing is deleted', async ({ page }) => {
		const session = await mintSession(page);
		await query("update auth_sessions set kind = 'recovery' where id = $1", [session]);
		const workoutId = await seedWorkout(page, kit);
		await open(page);

		await expect(pill(page)).toHaveText('Add a passkey to sync');
		await pill(page).click();
		await expect(sheet(page)).toHaveAccessibleName('Add a passkey to sync');
		await expect(sheet(page)).toHaveAccessibleDescription(
			'You signed in with a recovery code. Until you add a passkey, everything stays on this device.'
		);
		await expect(sheet(page).getByTestId('add-passkey')).toHaveAttribute(
			'href',
			'/recover/passkey'
		);
		await audit(page, 'a recovery session');
		expect(await readOutbox(page)).toHaveLength(1);
		expect(await readWorkout(page, workoutId)).toMatchObject({ kit: { title: kit.title } });
		await expect(page.getByTestId('workout-signed-out')).toHaveCount(0);
	});
});

test.describe('on a desktop window', () => {
	test.use({ ...DESKTOP, serviceWorkers: 'block' });

	test('Saved is one quiet word beside the clock', async ({ page }) => {
		await syncedWorkout(page);
		await expect(pill(page)).toHaveText('Saved');
		const face = page.getByTestId('sync-status').locator('.pill');
		const [size, tertiary] = [
			await tokenPx(page, '--text-sm'),
			await tokenColor(page, '--color-text-tertiary')
		];
		expect(
			await face.evaluate((el) => {
				const style = getComputedStyle(el);
				return [style.backgroundColor, style.borderTopColor, style.fontSize, style.color];
			})
		).toEqual(['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)', `${size}px`, tertiary]);
		await expect(face.locator('svg')).toHaveCount(0);
		// The word, a dot and the clock at the top line's right, on one line, the clock at the
		// window's corner (v2/12a, 3.5): 40 down and 48 in, a 44 px row. The 48 is from the right edge of
		// the width the page lays out in: headless Chromium reserves base.css's classic-scrollbar gutter
		// (15 px, `scrollbar-gutter: stable`) without drawing it, so the header ends at 1425 - 48, not
		// 1440 - 48. The phone's overlay scrollbar has no gutter.
		const words = await boxOf(face.locator('.words'));
		const clock = await boxOf(
			page.getByTestId('workout-header').getByRole('timer', { name: /^Workout time/ })
		);
		const gap = clock.x - (words.x + words.width);
		expect(gap).toBeGreaterThanOrEqual(8);
		expect(gap).toBeLessThanOrEqual(16);
		expect(Math.abs(words.y + words.height / 2 - 62)).toBeLessThanOrEqual(1);
		expect(Math.abs(clock.y + clock.height / 2 - 62)).toBeLessThanOrEqual(1);
		expect(Math.abs(clock.x + clock.width - ((await layoutWidth(page)) - 48))).toBeLessThanOrEqual(
			1
		);
	});

	test('the word has hover and focus states, and the sheet is a dialog: focus moves in, Escape closes, focus returns', async ({
		page
	}, testInfo) => {
		const workoutId = await syncedWorkout(page);
		await injectMutation(page, logOf(workoutId, 1, { weight: 1001 }));
		await expect(pill(page)).toHaveText('1 needs attention');

		// A word has no field to fill: hover changes its colour (and underlines a red one).
		const face = pill(page).locator('.pill');
		const look = () =>
			face.evaluate((el) => {
				const style = getComputedStyle(el);
				return `${style.color} ${style.textDecorationLine}`;
			});
		// At rest a red word computes the danger token, not the tertiary grey of Saved.
		expect(await face.evaluate((el) => getComputedStyle(el).color)).toBe(
			await tokenColor(page, '--color-danger')
		);
		const resting = await look();
		await pill(page).hover();
		await expect.poll(look).not.toBe(resting);
		await page.mouse.move(0, 0);

		await page.locator('main#main').focus();
		for (
			let i = 0;
			i < 10 && !(await pill(page).evaluate((el) => el === document.activeElement));
			i++
		) {
			await page.keyboard.press('Tab');
		}
		await expect(pill(page)).toBeFocused();
		// The ring is on the words, not the box around them.
		const words = face.locator('.words');
		expect(await words.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
		expect(await face.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
		const box = (await pill(page).boundingBox())!;
		expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);

		await page.keyboard.press('Enter');
		await expect(sheet(page)).toBeVisible();
		await expect
			.poll(() => sheet(page).evaluate((dialog) => dialog.contains(document.activeElement)))
			.toBe(true);
		await captureScreen(page, testInfo, 'workout-sync-error-desktop');
		// A 480 px dialog centred in the window, its top and bottom margins equal (v2/03c).
		const dialog = await boxOf(sheet(page).locator('.sheet').first());
		expect(Math.abs(dialog.width - 480)).toBeLessThanOrEqual(1);
		expect(Math.abs(dialog.x - ((await layoutWidth(page)) - 480) / 2)).toBeLessThanOrEqual(1);
		const height = page.viewportSize()!.height;
		expect(Math.abs(dialog.y - (height - dialog.y - dialog.height))).toBeLessThanOrEqual(1);
		const fix = issue(page).getByTestId('fix-change');
		await fix.focus();
		expect(await fix.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none');

		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();
		await expect(pill(page)).toBeFocused();
	});
});
