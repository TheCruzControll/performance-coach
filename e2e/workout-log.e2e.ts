/**
 * Logging a set on /workout (PRD §7–§8): the set at hand prefilled, logged in one tap, done in
 * the same frame and saved on the device first. From the shared kit fixture seeded in IndexedDB;
 * sync is held ('hold'), so nothing here writes Postgres: the outbox is the assertion. The
 * desktop layout and the keyboard are workout-log.desktop.e2e.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import type { Mutation, StrengthKit } from '../src/lib/domain/workout';
import { DB_NAME, STORES } from '../src/lib/client/workout/names';
import { expectNoSideScroll, expectStableBoxes } from './desktop';
import { captureScreen } from './support';
import {
	afterDone,
	forceSafeArea,
	gotoWorkout,
	readOutbox,
	seedWorkout,
	type SyncMode,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

/** The build under test's client output. */
const CLIENT = '../.svelte-kit/output/client';

const LEG_PRESS = 2;
const PULL_UP = 4;

/** Seeds the workout at `position`, opens /workout and waits for the store and the logger. */
async function open(page: Page, position = 1, sync: SyncMode = 'hold'): Promise<string> {
	const workoutId = await seedWorkout(page, kit);
	if (position !== 1) await setPosition(page, workoutId, position);
	await gotoWorkout(page, 'strength', { sync });
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(logger(page)).toBeVisible();
	return workoutId;
}

async function setPosition(page: Page, workoutId: string, position: number) {
	await page.evaluate(
		async ({ name, store, workoutId, position }) => {
			const db = await new Promise<IDBDatabase>((resolve, reject) => {
				const request = indexedDB.open(name);
				request.onsuccess = () => resolve(request.result);
				request.onerror = () => reject(request.error);
			});
			const objects = db.transaction(store, 'readwrite').objectStore(store);
			const read = objects.get(workoutId);
			await new Promise((resolve) => (read.onsuccess = resolve));
			const record = read.result as { device: { position: number } };
			record.device.position = position;
			objects.put(record);
			await new Promise((resolve) => (objects.transaction.oncomplete = resolve));
			db.close();
		},
		{ name: DB_NAME, store: STORES.workouts, workoutId, position }
	);
}

const logger = (page: Page) => page.getByTestId('set-logger');
const heading = (page: Page) =>
	page.getByTestId('workout-main').getByTestId('exercise').getByRole('heading', { level: 2 });
const rows = (page: Page) => page.getByTestId('workout-main').getByTestId('set');
const loadField = (page: Page) => logger(page).getByTestId('logger-load').getByRole('spinbutton');
const amountField = (page: Page) =>
	logger(page).getByTestId('logger-amount').getByRole('spinbutton');
const resting = (page: Page) => page.getByTestId('rest-timer');

/** Types a value into a stepper, as the owner does by tapping it. */
async function enter(page: Page, field: ReturnType<typeof loadField>, value: string) {
	await field.click();
	await field.fill(value);
	await field.press('Enter');
}

/**
 * Taps Complete set and reads, in the very next animation frame, what the owner sees in the frame
 * after the tap: whether the resting screen shows (v2/10b: a set that starts a rest is done by the
 * rest taking the screen, which a set not yet logged never starts), the rows' states and the
 * current exercise (none of either while resting: the resting screen takes the card's place).
 */
async function completeInFrame(page: Page) {
	return page.evaluate(
		() =>
			new Promise<{ resting: boolean; states: string[]; exercise: string }>((resolve) => {
				const read = () => ({
					resting: document.querySelector('[data-testid="rest-timer"]') !== null,
					states: [
						...document.querySelectorAll('[data-testid="workout-main"] [data-testid="set"]')
					].map((row) => row.getAttribute('data-state') ?? ''),
					exercise: document.querySelector('#exercise-name')?.textContent ?? ''
				});
				document.querySelector<HTMLButtonElement>('[data-testid="complete-set"]')!.click();
				requestAnimationFrame(() => resolve(read()));
			})
	);
}

/** The rows' states as they are now (once a rest has ended, the card is back). */
const states = (page: Page) =>
	rows(page).evaluateAll((all) => all.map((row) => row.getAttribute('data-state') ?? ''));

const setLogs = async (page: Page) =>
	(await readOutbox(page))
		.map((entry) => entry.envelope)
		.filter((m): m is Extract<Mutation, { type: 'set.log' }> => m.type === 'set.log');

const setEdits = async (page: Page) =>
	(await readOutbox(page))
		.map((entry) => entry.envelope)
		.filter((m): m is Extract<Mutation, { type: 'set.edit' }> => m.type === 'set.edit');

async function audit(page: Page): Promise<string[]> {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
}

/** Makes every IndexedDB put fail as a full disk does, until `liftPut` lifts it. */
const failPuts = (page: Page) =>
	page.evaluate(() => {
		const put = IDBObjectStore.prototype.put;
		Object.assign(window, { __liftPut: () => (IDBObjectStore.prototype.put = put) });
		IDBObjectStore.prototype.put = function () {
			throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
		};
	});
const liftPut = (page: Page) =>
	page.evaluate(() => (window as unknown as { __liftPut: () => void }).__liftPut());

test.describe('logging a set (IndexedDB only)', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('three leg-press sets: weight, reps and RPE, each done in the frame after the tap', async ({
		page
	}, testInfo) => {
		const workoutId = await open(page, LEG_PRESS);
		await expect(heading(page)).toHaveText('Leg press');
		// RPE-based with no history: no weight is invented; the instruction asks for one.
		await expect(logger(page)).toContainText('Set 1 of 3 · 10 reps · RPE 7');
		await expect(loadField(page)).toHaveAttribute('aria-valuenow', '0');
		await expect(logger(page).getByTestId('logger-load')).toContainText(
			'Pick a load that feels like RPE 7'
		);
		await expect(amountField(page)).toHaveAttribute('aria-valuenow', '10');
		// The logger asks no RPE (v2/10b): how hard a set was is asked on the resting screen after it.
		await expect(logger(page).getByRole('radio')).toHaveCount(0);
		await captureScreen(page, testInfo, 'workout-logging');

		// A weighted set needs a weight: Complete set asks for it instead of logging 0, and no rest
		// starts.
		await logger(page).getByTestId('complete-set').click();
		await expect(logger(page).getByRole('alert')).toHaveText('Enter the weight you used');
		await expect(resting(page)).toHaveCount(0);
		expect(await setLogs(page)).toEqual([]);

		// Done in the frame after the tap: the rest it starts takes the screen, and the effort picked
		// there is the set's.
		await enter(page, loadField(page), '120');
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page, { effort: 8 });
		expect(await states(page)).toEqual(['done', 'current', 'todo']);

		// The second set starts from the first: its weight and the plan's reps.
		await expect(logger(page)).toContainText('Set 2 of 3');
		await expect(loadField(page)).toHaveAttribute('aria-valuenow', '120');
		await expect(logger(page).getByTestId('logger-load')).toContainText('Same as your last set');
		await expect(amountField(page)).toHaveAttribute('aria-valuenow', '10');
		await enter(page, amountField(page), '9');
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page, { effort: 9 });
		expect(await states(page)).toEqual(['done', 'done', 'current']);

		// The last set rests before the Romanian deadlift; no effort picked, so none is stored.
		await expect(loadField(page)).toHaveAttribute('aria-valuenow', '120');
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect(await states(page)).toEqual(['done', 'done', 'done']);
		await expect(page.getByTestId('exercise-done')).toHaveText('All sets logged');
		await expect(rows(page)).toHaveText([
			/120 kg × 10 reps · RPE 8\s*Done$/,
			/120 kg × 9 reps · RPE 9\s*Done$/,
			/120 kg × 10 reps\s*Done$/
		]);

		const press = kit.exercises[LEG_PRESS - 1]!;
		await expect.poll(async () => (await setLogs(page)).length).toBe(3);
		const logs = await setLogs(page);
		// Each set is logged with no RPE; the effort is an edit of it (below).
		expect(logs.map((m) => m.payload)).toEqual(
			[
				{ setIndex: 1, reps: 10, rpe: null },
				{ setIndex: 2, reps: 9, rpe: null },
				{ setIndex: 3, reps: 10, rpe: null }
			].map((set) => ({
				position: LEG_PRESS,
				plannedLineage: press.plannedLineage,
				exerciseId: press.exercise.id,
				seconds: null,
				metres: null,
				weight: 120,
				assistance: null,
				unit: 'kg',
				missedReps: 0,
				isWarmup: false,
				isExtra: false,
				...set
			}))
		);
		for (const m of logs) {
			expect(m).toMatchObject({ v: 1, workoutId, entityId: m.id });
			expect(m.id).toMatch(/^[0-9a-f-]{36}$/);
		}
		expect(new Set(logs.map((m) => m.id)).size).toBe(3);
		// The efforts picked: each an edit of the set its rest followed, with that set's values.
		await expect.poll(async () => (await setEdits(page)).length).toBe(2);
		expect(
			(await setEdits(page)).map((m) => [
				m.entityId,
				m.payload.rpe,
				m.payload.reps,
				m.payload.weight
			])
		).toEqual([
			[logs[0]!.entityId, 8, 10, 120],
			[logs[1]!.entityId, 9, 9, 120]
		]);
		const measures = await page.evaluate(() =>
			performance.getEntriesByName('pc:set-confirmed').map((entry) => entry.duration)
		);
		expect(measures).toHaveLength(3);
		for (const duration of measures) expect(duration).toBeGreaterThan(0);
	});

	test('the superset: A1 pull-up set 1 makes A2 plank current, A2 set 1 makes A1 set 2 current', async ({
		page
	}, testInfo) => {
		await open(page, PULL_UP);
		await expect(heading(page)).toHaveText('Pull-up');
		await expect(logger(page).getByTestId('logger-load')).toContainText('Added weight');
		await expect(logger(page).getByTestId('logger-load')).toContainText(
			'Leave at 0 for bodyweight only'
		);
		await expect(amountField(page)).toHaveAttribute('aria-valuenow', '6');
		// The logger asks no RPE (v2/10b): the effort is asked on the round's rest.
		await expect(logger(page).getByRole('radio')).toHaveCount(0);
		await captureScreen(page, testInfo, 'workout-superset');

		// Nothing added: bodyweight only, so no weight. The partner is current in the same frame, with
		// no rest inside the round.
		expect(await completeInFrame(page)).toEqual({
			resting: false,
			states: ['current', 'todo', 'todo'],
			exercise: 'Plank'
		});
		await expect(page.getByTestId('workout-side').locator('[aria-current]')).toHaveText(/Plank/);
		// The plank logs a time, in m:ss.
		await expect(logger(page).getByTestId('logger-amount')).toContainText('Time');
		await expect(amountField(page)).toHaveValue('0:45');
		// The round's last member: its rest takes the screen in the frame after the tap, and asks how
		// hard the plank was. Start next set goes back to A1, set 2.
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page, { effort: 7 });
		await expect(heading(page)).toHaveText('Pull-up');
		expect(await states(page)).toEqual(['done', 'current', 'todo']);

		// A1 set 2, with 10 kg added.
		await expect(logger(page)).toContainText('Set 2 of 3');
		await enter(page, loadField(page), '10');
		expect(await completeInFrame(page)).toMatchObject({ resting: false, exercise: 'Plank' });

		await expect.poll(async () => (await setLogs(page)).length).toBe(3);
		const [first, plank, second] = await setLogs(page);
		const [pullUp, a2] = [kit.exercises[PULL_UP - 1]!, kit.exercises[PULL_UP]!];
		expect(first!.payload).toMatchObject({
			position: PULL_UP,
			exerciseId: pullUp.exercise.id,
			setIndex: 1,
			reps: 6,
			weight: null,
			seconds: null
		});
		expect(plank!.payload).toMatchObject({
			position: PULL_UP + 1,
			exerciseId: a2.exercise.id,
			setIndex: 1,
			reps: null,
			seconds: 45,
			weight: null,
			rpe: null
		});
		expect(second!.payload).toMatchObject({
			position: PULL_UP,
			setIndex: 2,
			weight: 10,
			unit: 'kg'
		});
		// The effort picked on the round's rest is the plank's: the set the rest followed.
		const edits = await setEdits(page);
		expect(edits).toHaveLength(1);
		expect(edits[0]).toMatchObject({ entityId: plank!.entityId });
		expect(edits[0]!.payload).toMatchObject({ seconds: 45, reps: null, weight: null, rpe: 7 });
		// The move to the partner is device state, written with the set: a reload keeps it.
		await page.reload();
		await expect(heading(page)).toHaveText('Plank');
	});

	test('logging never waits for the network: with every /api request aborted, rows complete in the same frame', async ({
		page
	}) => {
		await page.route('**/api/**', (route) => route.abort());
		await open(page);
		await expect(heading(page)).toHaveText('Back squat');
		// The top set starts from last time's: 100 kg × 5 at the target RPE.
		await expect(loadField(page)).toHaveAttribute('aria-valuenow', '100');
		await expect(logger(page).getByTestId('logger-load')).toContainText('From last time');
		// Done in the frame after the tap with no network: the rest it starts takes the screen
		// (v2/10b). Start next set ends it, and the rows say so.
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect(await states(page)).toEqual(['done', 'current', 'todo', 'todo']);
		// The back-off works its load out from today's top set.
		await expect(logger(page).getByTestId('logger-load')).toContainText("From today's top set");
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect(await states(page)).toEqual(['done', 'done', 'current', 'todo']);
		await expect.poll(async () => (await setLogs(page)).length).toBe(2);
	});

	test('the first Complete set once the store can write is done in the frame after the tap, however slow the store loads', async ({
		page
	}) => {
		// Hold the store's chunk (online.ts, from Vite's manifest) for a second.
		const manifest = JSON.parse(
			readFileSync(path.resolve(import.meta.dirname, CLIENT, '.vite/manifest.json'), 'utf8')
		) as Record<string, { file: string }>;
		await page.route(`**/${manifest['src/lib/client/workout/online.ts']!.file}`, async (route) => {
			await new Promise((resolve) => setTimeout(resolve, 1000));
			await route.continue();
		});
		await seedWorkout(page, kit);
		await gotoWorkout(page);
		// The logger shows before the store opens, and a tap then waits for it
		// (workout-early-taps.e2e.ts); tap as soon as the store is open (data-store).
		await expect(page.getByTestId('complete-set')).toBeVisible();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		// The rest it starts takes the screen in that frame (v2/10b); after it, the row is done.
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect(await states(page)).toEqual(['done', 'current', 'todo', 'todo']);
	});

	test('a time is at least 0:01: Home stops there, and that is what is logged', async ({
		page
	}) => {
		await open(page, PULL_UP + 1);
		await expect(heading(page)).toHaveText('Plank');
		await amountField(page).press('Home');
		await expect(amountField(page)).toHaveValue('0:01');
		await logger(page).getByTestId('complete-set').click();
		await afterDone(page);
		await expect.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds)).toEqual([1]);
	});

	test('a failed write reads "Not saved on this device", and Retry writes it once', async ({
		page
	}, testInfo) => {
		await open(page, LEG_PRESS);
		await enter(page, loadField(page), '100');
		await failPuts(page);
		// Shown at once, as every set is: the rest it starts takes the screen (v2/10b), or the row
		// already reads not saved when the failed write is that quick.
		const frame = await completeInFrame(page);
		if (!frame.resting) expect(frame.states).toEqual(['not-saved', 'current', 'todo']);
		// Then what this device could not save comes first: no resting screen covers the row's
		// words or Try again.
		await expect(resting(page)).toHaveCount(0);
		await expect(rows(page).first()).toHaveAttribute('data-state', 'not-saved');
		await expect(rows(page).first()).toContainText('Not saved on this device');
		const notice = page.getByTestId('not-saved');
		await expect(notice).toContainText('The device is out of space.');
		// It is part of the thumb zone, and Complete set stays in reach beside it.
		await expect(notice).toBeInViewport({ ratio: 1 });
		await expect(logger(page).getByTestId('complete-set')).toBeInViewport({ ratio: 1 });
		expect(await setLogs(page)).toEqual([]);
		await captureScreen(page, testInfo, 'workout-not-saved');
		expect(await audit(page)).toEqual([]);
		// The rest still runs behind them (v2/10b), so the menu can still pause it.
		await page.getByTestId('workout-menu-button').click();
		const menu = page.getByTestId('workout-menu');
		await expect(menu.getByTestId('menu-rest-pause')).toBeVisible();
		await expect(menu.getByTestId('menu-rest-pause')).toHaveText('Pause the rest');
		await page.keyboard.press('Escape');
		await expect(menu).toBeHidden();

		await liftPut(page);
		await notice.getByRole('button', { name: 'Try again' }).click();
		await expect(notice).toBeHidden();
		// Saved: the rest the set started shows again; Start next set ends it, and the row is done.
		await expect(resting(page)).toBeVisible();
		await afterDone(page);
		await expect(rows(page).first()).toHaveAttribute('data-state', 'done');
		const logs = await setLogs(page);
		expect(logs).toHaveLength(1);
		expect(logs[0]!.payload).toMatchObject({ setIndex: 1, weight: 100, reps: 10 });
	});

	test('the logger never moves between sets, and nothing shifts', async ({ page }) => {
		// Sync refused rather than held, so the network idles between taps (expectStableBoxes
		// waits for it).
		await page.route('**/api/workouts/**', (route) => route.abort());
		await open(page, 1, 'real');
		const box = await logger(page).boundingBox();
		// It sits at the foot of the screen, in the thumb zone.
		expect(Math.abs(box!.y + box!.height - page.viewportSize()!.height)).toBeLessThanOrEqual(1);
		const chromium = test.info().project.use.browserName === 'chromium';
		if (chromium) {
			await page.evaluate(() => {
				const shifts: { value: number; input: boolean }[] = [];
				new PerformanceObserver((list) => {
					for (const entry of list.getEntries() as unknown as {
						value: number;
						hadRecentInput: boolean;
					}[]) {
						shifts.push({ value: entry.value, input: entry.hadRecentInput });
					}
				}).observe({ type: 'layout-shift' });
				Object.assign(window, { __shifts: shifts });
			});
		}
		// The logger, its controls and Complete set keep their boxes from set to set: between them
		// each set's rest takes the screen (v2/10b), and the next set's logger comes back to the
		// same place once Start next set ends it.
		const parts = [
			logger(page),
			logger(page).getByTestId('logger-load').locator('.row'),
			logger(page).getByTestId('logger-amount').locator('.row'),
			logger(page).getByTestId('complete-set')
		];
		// Real taps, as the owner's: what they move counts as caused by input, as CLS reads it.
		for (let set = 0; set < 3; set += 1) {
			await expectStableBoxes(page, parts, async () => {
				await logger(page).getByTestId('complete-set').click();
				await expect(resting(page)).toBeVisible();
				await afterDone(page);
			});
		}
		await expect(rows(page).nth(3)).toHaveAttribute('data-state', 'current');
		if (chromium) {
			const shifts = await page.evaluate(
				() =>
					(
						window as unknown as {
							__shifts: { value: number; input: boolean }[];
						}
					).__shifts
			);
			// Nothing moves that a tap did not cause: no late shift once a set is logged (CLS 0). The
			// card above changes with the set at hand, as the tap asks; the logger's parts are
			// checked box by box above.
			expect(shifts.filter((s) => !s.input).reduce((sum, s) => sum + s.value, 0)).toBe(0);
		}
	});

	test('with a 34 px home indicator, the logger clears it', async ({ page }) => {
		await open(page);
		const before = await logger(page).evaluate((el) =>
			parseFloat(getComputedStyle(el).paddingBottom)
		);
		await forceSafeArea(page, { bottom: 34 });
		const after = await logger(page).evaluate((el) =>
			parseFloat(getComputedStyle(el).paddingBottom)
		);
		expect(after).toBe(before + 34);
		const box = await logger(page).boundingBox();
		expect(Math.abs(box!.y + box!.height - page.viewportSize()!.height)).toBeLessThanOrEqual(1);
	});

	test('steppers and chips are at least 44 px; nothing scrolls sideways at 393 px or 150 % text', async ({
		page
	}) => {
		await open(page, PULL_UP);
		const targets = logger(page).locator('button, .chip');
		const count = await targets.count();
		// The steppers' − and +, Missed reps and Skip set, and Complete set. No RPE chips (v2/10b):
		// the effort's circles are the resting screen's, checked below.
		expect(count).toBe(4 + 2 + 1);
		for (let i = 0; i < count; i += 1) {
			const box = await targets.nth(i).boundingBox();
			expect(box!.width, `target ${i}`).toBeGreaterThanOrEqual(44);
			expect(box!.height, `target ${i}`).toBeGreaterThanOrEqual(44);
		}
		await expectNoSideScroll(page);

		// The round's rest, after the pull-up and the plank: the time, the five effort circles and
		// Start next set, each at least 44 px.
		await logger(page).getByTestId('complete-set').click();
		await expect(heading(page)).toHaveText('Plank');
		await logger(page).getByTestId('complete-set').click();
		await expect(resting(page)).toBeVisible();
		const circles = resting(page).getByTestId('effort').locator('label');
		await expect(circles).toHaveCount(5);
		const rest = [
			resting(page).getByTestId('rest-time'),
			...(await circles.all()),
			page.getByTestId('start-next')
		];
		for (const [i, target] of rest.entries()) {
			const box = await target.boundingBox();
			expect(box!.width, `rest target ${i}`).toBeGreaterThanOrEqual(44);
			expect(box!.height, `rest target ${i}`).toBeGreaterThanOrEqual(44);
		}
		await expectNoSideScroll(page);
		// At 150 % text the circles stay 44 px targets, and the logger back after the rest still
		// scrolls nothing sideways.
		await page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
		const circle = await circles.last().boundingBox();
		expect(circle!.width).toBeGreaterThanOrEqual(44);
		expect(circle!.height).toBeGreaterThanOrEqual(44);
		await afterDone(page);
		await expect(logger(page)).toBeVisible();
		await expectNoSideScroll(page);
	});

	// v2/02 pins the logger's controls at their pre-v2 56 px (SetLogger.svelte, known-issues.md).
	// Button and IconButton lg are 60 px everywhere else: a change here is a phone layout change
	// (the sticky logger has broken CI three times). Lift this with the v2/10 set screen.
	test('the logger keeps 56 px controls on a phone: Complete set and each Increase', async ({
		page
	}) => {
		await open(page, PULL_UP);
		const complete = await logger(page).getByTestId('complete-set').boundingBox();
		expect(complete!.height).toBeCloseTo(56, 0);
		const increases = logger(page).getByRole('button', { name: /^Increase / });
		const count = await increases.count();
		expect(count).toBe(2);
		for (let i = 0; i < count; i += 1) {
			const box = await increases.nth(i).boundingBox();
			expect(box!.width, `increase ${i} width`).toBeCloseTo(56, 0);
			expect(box!.height, `increase ${i} height`).toBeCloseTo(56, 0);
		}
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`no WCAG A/AA violations while logging (${theme} theme)`, async ({ page }) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await open(page, PULL_UP);
			expect(await audit(page), 'logger').toEqual([]);
			await failPuts(page);
			await completeInFrame(page);
			await expect(page.getByTestId('not-saved')).toBeVisible();
			expect(await audit(page), 'not saved').toEqual([]);
		});
	}
});

test.describe('logging offline (service worker)', () => {
	// Playwright emulates offline for service-worker traffic only in Chromium.
	test.skip(({ browserName }) => browserName !== 'chromium', 'offline emulation is Chromium-only');

	test('two sets logged offline are still there after an offline reload, in the outbox', async ({
		page,
		context
	}) => {
		await page.goto('/workout');
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		const workoutId = await seedWorkout(page, kit);
		await setPosition(page, workoutId, LEG_PRESS);
		await context.setOffline(true);
		await page.goto('/workout');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await enter(page, loadField(page), '110');
		// Each set's rest takes the screen (v2/10b); Start next set ends it, offline too.
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		await expect.poll(async () => (await setLogs(page)).length).toBe(2);

		// Logged with no RPE: no effort was picked, and none is preselected any more.
		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await expect(rows(page)).toHaveText([
			/110 kg × 10 reps\s*Done$/,
			/110 kg × 10 reps\s*Done$/,
			/Now$/
		]);
		expect((await setLogs(page)).map((m) => m.payload.setIndex)).toEqual([1, 2]);
		await context.setOffline(false);
	});
});
