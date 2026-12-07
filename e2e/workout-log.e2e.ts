/**
 * Logging a set on /workout (PRD §7–§8): the set at hand prefilled, the whole screen (v2/10d),
 * logged with one Done, done in the frame after the tap and saved on the device first. Its
 * numbers change in a sheet (N1) opened from the numerals. From the shared kit fixture seeded in IndexedDB;
 * sync is held ('hold'), so nothing here writes Postgres: the outbox is the assertion. The
 * desktop layout and the keyboard are workout-log.desktop.e2e.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Mutation, StrengthKit } from '../src/lib/domain/workout';
import { expectNoSideScroll, expectStableBoxes } from './desktop';
import { captureScreen } from './support';
import {
	afterDone,
	closeSheet,
	enterNumbers,
	exerciseName,
	forceSafeArea,
	gotoWorkout,
	goToExercise,
	openAllExercises,
	openClock,
	openSets,
	readOutbox,
	seedWorkout,
	setRows,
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
	const workoutId = await seedWorkout(page, kit, { position });
	await gotoWorkout(page, 'strength', { sync });
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	await expect(logger(page)).toBeVisible();
	return workoutId;
}

const logger = (page: Page) => page.getByTestId('set-logger');
/** The set screen's parts (v2/10d). */
const heading = exerciseName;
const line = (page: Page) => logger(page).getByTestId('exercise-line');
const xl = (page: Page) => logger(page).getByTestId('set-xl-value');
const m = (page: Page) => logger(page).getByTestId('set-m');
const hint = (page: Page) => logger(page).getByTestId('set-hint');
const done = (page: Page) => logger(page).getByTestId('complete-set');
const numbers = (page: Page) => page.getByTestId('stepper-sheet');
const resting = (page: Page) => page.getByTestId('rest-timer');

/**
 * Taps Done and reads, in the very next animation frame, what the owner sees in the frame after
 * the tap: whether the resting screen shows (v2/10b: a set that starts a rest is done by the rest
 * taking the screen, which a set not yet logged never starts), the dashes of the set screen then
 * shown (none while resting) and its exercise.
 */
async function completeInFrame(page: Page) {
	return page.evaluate(
		() =>
			new Promise<{ resting: boolean; states: string[]; exercise: string }>((resolve) => {
				const read = () => ({
					resting: document.querySelector('[data-testid="rest-timer"]') !== null,
					states: [
						...document.querySelectorAll(
							'[data-testid="set-logger"] [data-testid="set-dashes"] .dash'
						)
					].map((dash) => dash.getAttribute('data-state') ?? ''),
					exercise: document.querySelector('#set-name')?.textContent?.trim() ?? ''
				});
				document.querySelector<HTMLButtonElement>('[data-testid="complete-set"]')!.click();
				requestAnimationFrame(() => resolve(read()));
			})
	);
}

/** The dashes' states as they are now: done, skipped, now, to do (v2/10d, 4.5). */
const states = (page: Page) =>
	logger(page)
		.getByTestId('set-dashes')
		.locator('.dash')
		.evaluateAll((all) => all.map((dash) => dash.getAttribute('data-state') ?? ''));

/** The exercise's rows in Sets so far: opened, read, closed. */
async function rowsOf(page: Page) {
	await openSets(page);
	const texts = await setRows(page).allTextContents();
	await closeSheet(page, 'sets-sheet');
	return texts;
}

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

/** Every box at least 44 × 44, each named. */
async function expectTargets(targets: [string, Locator][]) {
	for (const [name, target] of targets) {
		const box = await target.boundingBox();
		expect(box, name).not.toBeNull();
		expect(box!.width, `${name} width`).toBeGreaterThanOrEqual(44);
		expect(box!.height, `${name} height`).toBeGreaterThanOrEqual(44);
	}
}

test.describe('logging a set (IndexedDB only)', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('three leg-press sets: weight, reps and RPE, each done in the frame after the tap', async ({
		page
	}, testInfo) => {
		const workoutId = await open(page, LEG_PRESS);
		await expect(heading(page)).toHaveText('Leg press');
		// RPE-based with no history: no weight is invented (W5); the hint asks for one.
		await expect(line(page)).toHaveText(/^\s*Exercise 2 of 5 · set 1 of 3/);
		await expect(xl(page)).toHaveText('—');
		await expect(m(page)).toHaveText(/^\s*× 10\s*reps\s*$/);
		await expect(hint(page)).toHaveText('Find a weight that feels like 7 of 10. Tap it to set it.');
		// The set asks no RPE (v2/10b): how hard a set was is asked on the resting screen after it.
		await expect(logger(page).getByRole('radio')).toHaveCount(0);
		await captureScreen(page, testInfo, 'workout-logging');

		// A weighted set needs a weight: Done asks for it (N1, at the weight, with its error line)
		// instead of logging 0, and no rest starts.
		await done(page).click();
		await expect(numbers(page)).toBeVisible();
		await expect(numbers(page).getByRole('alert')).toHaveText('Enter the weight you used');
		await closeSheet(page, 'stepper-sheet');
		await expect(resting(page)).toHaveCount(0);
		expect(await setLogs(page)).toEqual([]);

		// Done in the frame after the tap: the rest it starts takes the screen, and the effort picked
		// there is the set's.
		await enterNumbers(page, { load: '120' });
		await expect(xl(page)).toHaveText('120');
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page, { effort: 8 });
		expect(await states(page)).toEqual(['done', 'now', 'todo']);

		// The second set starts from the first: its weight and the plan's reps.
		await expect(line(page)).toHaveText(/^\s*Leg press · set 2 of 3/);
		await expect(xl(page)).toHaveText('120');
		await expect(hint(page)).toHaveText('Effort 7 · same as your last set');
		await expect(m(page)).toHaveText(/^\s*× 10\s*reps\s*$/);
		await enterNumbers(page, { amount: '9' });
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page, { effort: 9 });
		expect(await states(page)).toEqual(['done', 'done', 'now']);

		// The last set rests before the Romanian deadlift; no effort picked, so none is stored. The
		// flow moves on with it (v2/10d); the leg press's rows say what was done.
		await expect(xl(page)).toHaveText('120');
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await goToExercise(page, 'Leg press');
		await expect(page.getByTestId('exercise-done')).toHaveText('All 3 sets done');
		expect(await rowsOf(page)).toEqual([
			expect.stringMatching(/120 kg × 10 reps · RPE 8\s*Done\s*$/),
			expect.stringMatching(/120 kg × 9 reps · RPE 9\s*Done\s*$/),
			expect.stringMatching(/120 kg × 10 reps\s*Done\s*$/)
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

	test('reps not planned are asked for, never logged as 0: by Done at a weight, by Use with one just given', async ({
		page
	}) => {
		// The leg press planned at 100 kg with no reps target, the Romanian deadlift with neither.
		const unplanned = structuredClone(kit);
		for (const [position, weight] of [
			[LEG_PRESS, 100],
			[LEG_PRESS + 1, null]
		] as const) {
			for (const set of unplanned.exercises[position - 1]!.sets) {
				set.repsMin = null;
				set.repsMax = null;
				set.prescribedWeight =
					weight === null ? null : { value: weight, unit: 'kg', basis: 'absolute' };
			}
		}
		await seedWorkout(page, unplanned, { position: LEG_PRESS });
		await gotoWorkout(page, 'strength', { sync: 'hold' });
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(heading(page)).toHaveText('Leg press');
		await expect(xl(page)).toHaveText('100');
		await expect(m(page)).toHaveText(/^\s*× —\s*reps\s*$/);

		// A weight and no reps: Done opens N1 with the reps' error line, and nothing is logged.
		await done(page).click();
		await expect(numbers(page)).toBeVisible();
		await expect(numbers(page).getByRole('alert')).toHaveText('Enter the reps');
		await closeSheet(page, 'stepper-sheet');
		await expect(resting(page)).toHaveCount(0);

		// Neither: Done asks for the weight first. Given it, Use asks for the reps, which the
		// stepper draws as 0, and keeps nothing until a number is given.
		await goToExercise(page, 'Romanian deadlift');
		await expect(xl(page)).toHaveText('—');
		await done(page).click();
		const sheet = numbers(page);
		await expect(sheet.getByRole('alert')).toHaveText('Enter the weight you used');
		const type = async (testId: 'edit-xl' | 'edit-m', value: string) => {
			const field = sheet.getByTestId(testId).getByRole('spinbutton');
			await field.click();
			await field.fill(value);
			await field.press('Enter');
		};
		await type('edit-xl', '60');
		await expect(sheet.getByTestId('use-numbers')).toHaveText('Use 60 × 0');
		await sheet.getByTestId('use-numbers').click();
		// A closing sheet stays visible while it animates out, so check its open state too.
		await expect(sheet).toHaveClass(/\bvisible\b/);
		await expect(sheet.getByRole('alert')).toHaveText('Enter the reps');
		await type('edit-m', '8');
		await expect(sheet.getByRole('alert')).toHaveCount(0);
		await sheet.getByTestId('use-numbers').click();
		await expect(sheet).toBeHidden();
		await expect(xl(page)).toHaveText('60');
		await expect(m(page)).toHaveText(/^\s*× 8\s*reps\s*$/);
		expect(await setLogs(page)).toEqual([]);

		// Done logs what was given.
		await done(page).click();
		await expect.poll(async () => (await setLogs(page)).length).toBe(1);
		expect((await setLogs(page))[0]!.payload).toMatchObject({
			position: LEG_PRESS + 1,
			setIndex: 1,
			weight: 60,
			reps: 8
		});
	});

	test('the superset: A1 pull-up set 1 makes A2 plank current, A2 set 1 makes A1 set 2 current', async ({
		page
	}, testInfo) => {
		await open(page, PULL_UP);
		await expect(heading(page)).toHaveText('A1 Pull-up');
		// Added weight at nothing: the M row says bodyweight, the reps are the numeral (W3).
		await expect(m(page)).toHaveText('Bodyweight');
		await expect(xl(page)).toHaveText('6');
		// The set asks no RPE (v2/10b): the effort is asked on the round's rest.
		await expect(logger(page).getByRole('radio')).toHaveCount(0);
		await captureScreen(page, testInfo, 'workout-superset');

		// Nothing added: bodyweight only, so no weight. The partner is current in the same frame, with
		// no rest inside the round.
		expect(await completeInFrame(page)).toEqual({
			resting: false,
			states: ['now', 'todo', 'todo'],
			exercise: 'A2 Plank'
		});
		const list = await openAllExercises(page);
		await expect(list.locator('[aria-current]')).toHaveText(/Plank/);
		await closeSheet(page, 'workout-side');
		// The plank logs a time, in m:ss, held (W6): its Done is Start, and held, Stop logs the
		// seconds held (v2/10f).
		await expect(xl(page)).toHaveText('0:45');
		await expect(m(page)).toHaveText('Hold');
		await expect(done(page)).toHaveText('Start');
		await done(page).click();
		await expect(logger(page).getByTestId('hold')).toBeVisible();
		await expect(done(page)).toHaveText('Stop');
		// Held a second: a Stop within half a second of Start is a double tap's second, no Stop.
		await expect(logger(page).getByRole('timer', { name: 'Held' })).not.toHaveText('0:00');
		// The round's last member: its rest takes the screen in the frame after Stop's tap, and asks
		// how hard the plank was. Start next set goes back to A1, set 2.
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page, { effort: 7 });
		await expect(heading(page)).toHaveText('A1 Pull-up');
		expect(await states(page)).toEqual(['done', 'now', 'todo']);

		// A1 set 2, with 10 kg added (N1 names it Added weight).
		await expect(line(page)).toHaveText(/^\s*A1 Pull-up · set 2 of 3/);
		await logger(page).getByTestId('set-xl').click();
		await expect(numbers(page).getByRole('spinbutton', { name: /Added weight/ })).toBeVisible();
		await closeSheet(page, 'stepper-sheet');
		await enterNumbers(page, { load: '10' });
		expect(await completeInFrame(page)).toMatchObject({ resting: false, exercise: 'A2 Plank' });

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
			weight: null,
			rpe: null
		});
		// The whole seconds held from Start to Stop, at least one: not the 0:45 it was held against.
		const held = plank!.payload.seconds;
		expect(Number.isInteger(held) && held! >= 1, `${held} seconds held`).toBe(true);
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
		expect(edits[0]!.payload).toMatchObject({ seconds: held, reps: null, weight: null, rpe: 7 });
		// The move to the partner is device state, written with the set: a reload keeps it.
		await page.reload();
		await expect(heading(page)).toHaveText('A2 Plank');
	});

	test('logging never waits for the network: with every /api request aborted, rows complete in the same frame', async ({
		page
	}) => {
		await page.route('**/api/**', (route) => route.abort());
		await open(page);
		await expect(heading(page)).toHaveText('Back squat');
		// The top set starts from last time's: 100 kg × 5 at the target effort.
		await expect(xl(page)).toHaveText('100');
		await expect(hint(page)).toHaveText('Effort 7 · last week 100 kg × 5');
		// Done in the frame after the tap with no network: the rest it starts takes the screen
		// (v2/10b). Start next set ends it, and the dashes say so.
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect(await states(page)).toEqual(['done', 'now', 'todo', 'todo']);
		// The back-off works its load out from today's top set; the hint says last week's (12).
		await expect(xl(page)).not.toHaveText('—');
		await expect(hint(page)).toHaveText('Last week 85 kg × 5');
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect(await states(page)).toEqual(['done', 'done', 'now', 'todo']);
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
		// Done shows before the store opens, and a tap then waits for it
		// (workout-early-taps.e2e.ts); tap as soon as the store is open (data-store).
		await expect(page.getByTestId('complete-set')).toBeVisible();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		// The rest it starts takes the screen in that frame (v2/10b); after it, the set is done.
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect(await states(page)).toEqual(['done', 'now', 'todo', 'todo']);
	});

	test('a time is at least 0:01: Home stops there, and that is what is logged', async ({
		page
	}) => {
		await open(page, PULL_UP + 1);
		await expect(heading(page)).toHaveText('A2 Plank');
		// The time's numbers (N1): Home, then its Log, which logs it (nothing was held, 5.1).
		await logger(page).getByTestId('set-xl').click();
		const time = numbers(page).getByTestId('edit-m').getByRole('spinbutton');
		await time.press('Home');
		await expect(time).toHaveValue('0:01');
		await expect(numbers(page).getByTestId('use-numbers')).toHaveText(/^\s*Log 0:01\b/);
		await numbers(page).getByTestId('use-numbers').click();
		await afterDone(page);
		await expect.poll(async () => (await setLogs(page)).map((m) => m.payload.seconds)).toEqual([1]);
	});

	test('a failed write reads "Not saved on this device", and Retry writes it once', async ({
		page
	}, testInfo) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '100' });
		await failPuts(page);
		await done(page).click();
		// Said as the set screen says it (W8): the hint's place is one red line, and the filled
		// button is Try again. The rest the set started holds the screen and says it the same way.
		const notice = page.getByTestId('not-saved');
		await expect(notice).toHaveText('This device is out of space, so that set wasn’t saved.');
		await expect(notice).toHaveAttribute('role', 'alert');
		const retry = page.getByRole('button', { name: 'Try again' });
		await expect(retry).toBeVisible();
		// In the thumb zone, both in reach.
		await expect(notice).toBeInViewport({ ratio: 1 });
		await expect(retry).toBeInViewport({ ratio: 1 });
		expect(await setLogs(page)).toEqual([]);
		await captureScreen(page, testInfo, 'workout-not-saved');
		expect(await audit(page)).toEqual([]);
		// The rest still runs (v2/10b), so the clock's sheet can still pause it.
		const clock = await openClock(page);
		await expect(clock.getByTestId('menu-rest-pause')).toBeVisible();
		await expect(clock.getByTestId('menu-rest-pause')).toHaveText('Pause the rest');
		await page.keyboard.press('Escape');
		await expect(clock).toBeHidden();
		// All exercises hides the set and its Try again, so it says the same itself (v2/11d review):
		// the set never reached the outbox, and the top line's word would say 'Saved'.
		const list = await openAllExercises(page);
		await expect(list.getByTestId('aside-not-saved')).toContainText(
			'This device is out of space, so that set wasn’t saved.'
		);
		await expect(list.getByTestId('aside-not-saved')).toHaveAttribute('role', 'alert');
		await expect(list.getByTestId('aside-try-again')).toBeVisible();
		await expect(page.getByTestId('workout-header')).not.toContainText('Saved');
		expect(await audit(page)).toEqual([]);
		await page.keyboard.press('Escape');
		await expect(list).toBeHidden();

		await liftPut(page);
		await retry.click();
		await expect(notice).toBeHidden();
		// Saved: the rest the set started shows as usual; Start next set ends it, and the set's row
		// is done.
		await expect(page.getByTestId('start-next')).not.toHaveText('Try again');
		await afterDone(page);
		await openSets(page);
		await expect(setRows(page).first()).toHaveAttribute('data-state', 'done');
		await closeSheet(page, 'sets-sheet');
		const logs = await setLogs(page);
		expect(logs).toHaveLength(1);
		expect(logs[0]!.payload).toMatchObject({ setIndex: 1, weight: 100, reps: 10 });
	});

	test('All exercises’ Try again saves the set once, and the focus stays on its title', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '100' });
		await failPuts(page);
		await done(page).click();
		await expect(page.getByTestId('not-saved')).toBeVisible();
		const list = await openAllExercises(page);
		await liftPut(page);
		await list.getByTestId('aside-try-again').click();
		// Saved: the line and its button go, and the focus is not dropped to the page.
		await expect(list.getByTestId('aside-not-saved')).toBeHidden();
		await expect(list.locator('#exercises-title')).toBeFocused();
		await expect.poll(async () => (await setLogs(page)).length).toBe(1);
	});

	/**
	 * A point both Done and Start next set cover: Done's lowest 22 px are Start next set's highest
	 * (Done spans 82 to 154 px above the screen's foot, Start next set 44 to 104), so a double tap
	 * in the middle of that overlap on one lands its second click on the other, once the screen has
	 * swapped.
	 */
	const overlap = async (page: Page) => {
		const box = (await done(page).boundingBox())!;
		return { x: box.x + box.width / 2, y: box.y + box.height - 11 };
	};
	const inside = async (target: Locator, at: { x: number; y: number }) => {
		const box = (await target.boundingBox())!;
		return (
			at.x >= box.x && at.x <= box.x + box.width && at.y >= box.y && at.y <= box.y + box.height
		);
	};
	/** Two clicks at one point, as a fast double tap lands them. */
	const doubleTap = async (page: Page, at: { x: number; y: number }) => {
		await page.mouse.click(at.x, at.y);
		await page.mouse.click(at.x, at.y);
	};

	test('a double tap on Done logs one set, ends no rest and records no effort', async ({
		page
	}) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '120' });
		const at = await overlap(page);
		await doubleTap(page, at);
		await expect(resting(page)).toBeVisible();
		await expect.poll(async () => (await setLogs(page)).length).toBe(1);
		// The second click fell on what the resting screen drew under the finger: Start next set.
		expect(await inside(page.getByTestId('start-next'), at)).toBe(true);
		// Past the window: the rest is still held, no effort was picked, and no second set was logged.
		await page.waitForTimeout(600);
		await expect(resting(page)).toBeVisible();
		await expect(resting(page).getByRole('radio', { checked: true })).toHaveCount(0);
		expect(await setEdits(page)).toEqual([]);
		expect(await setLogs(page)).toHaveLength(1);
	});

	test('a double tap on Start next set ends the rest and logs no second set', async ({ page }) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '120' });
		await done(page).click();
		await expect(resting(page)).toBeVisible();
		await expect.poll(async () => (await setLogs(page)).length).toBe(1);
		await page.waitForTimeout(600);
		const start = (await page.getByTestId('start-next').boundingBox())!;
		const at = { x: start.x + start.width / 2, y: start.y + 11 };
		await doubleTap(page, at);
		await expect(resting(page)).toHaveCount(0);
		await expect(logger(page)).toBeVisible();
		// The second click fell on what the set screen drew under the finger: its Done.
		expect(await inside(done(page), at)).toBe(true);
		await page.waitForTimeout(600);
		expect(await setLogs(page)).toHaveLength(1);
		await expect(line(page)).toHaveText(/^\s*Leg press · set 2 of 3/);
	});

	test('a deliberate tap after the window works: Start next set, then Done', async ({ page }) => {
		await open(page, LEG_PRESS);
		await enterNumbers(page, { load: '120' });
		// The page's own pointerdown, on the page's clock, so the window's length is read from the tap.
		await page.evaluate(() => {
			window.addEventListener(
				'pointerdown',
				() => ((window as unknown as { tapAt: number }).tapAt = performance.now()),
				{ capture: true }
			);
		});
		/** Waits, in the page, until the screens take the pointer again; how long after the tap. */
		const untilPointerBack = () =>
			page.evaluate(async () => {
				const el = document.querySelector('[data-testid="workout-main"] .screens')!;
				while (getComputedStyle(el).pointerEvents === 'none')
					await new Promise((resolve) => requestAnimationFrame(resolve));
				return performance.now() - (window as unknown as { tapAt: number }).tapAt;
			});
		/** A click at the centre with no actionability wait: it lands only if nothing holds it. */
		const tapCentre = async (target: Locator) => {
			const box = (await target.boundingBox())!;
			await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
		};
		await done(page).click();
		await expect(resting(page)).toBeVisible();
		expect(await untilPointerBack()).toBeLessThan(600);
		await tapCentre(page.getByTestId('start-next'));
		await expect(resting(page)).toHaveCount(0);
		await expect(logger(page)).toBeVisible();
		expect(await untilPointerBack()).toBeLessThan(600);
		await tapCentre(done(page));
		await expect(resting(page)).toBeVisible();
		await expect.poll(async () => (await setLogs(page)).length).toBe(2);
		expect((await setLogs(page)).map((m) => m.payload.setIndex)).toEqual([1, 2]);
	});

	test('the logger never moves between sets, and nothing shifts', async ({ page }) => {
		// Sync refused rather than held, so the network idles between taps (expectStableBoxes
		// waits for it).
		await page.route('**/api/workouts/**', (route) => route.abort());
		await open(page, 1, 'real');
		// Done sits at the foot of the screen, in the thumb zone.
		const foot = await done(page).boundingBox();
		expect(foot!.y + foot!.height).toBeLessThanOrEqual(page.viewportSize()!.height);
		expect(foot!.y + foot!.height).toBeGreaterThan(page.viewportSize()!.height - 120);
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
		// Done keeps its box from set to set, and the XL and M rows and the hint their place and
		// height (4.8, 15.2): their widths follow their words (100 kg, then a back-off's 97.5; the
		// hint each set's own). Between them each set's rest takes the screen (v2/10b), and the next
		// set's screen comes back to the same place once Start next set ends it. The hint's cell
		// keeps the exercise's tallest.
		const words = [
			logger(page).getByTestId('set-xl'),
			logger(page).getByTestId('set-m'),
			hint(page)
		];
		// Real taps, as the owner's: what they move counts as caused by input, as CLS reads it.
		for (let set = 0; set < 3; set += 1) {
			await expectStableBoxes(
				page,
				[done(page), ...words],
				async () => {
					await done(page).click();
					await expect(resting(page)).toBeVisible();
					await afterDone(page);
				},
				{ sizedByWords: words }
			);
		}
		await expect(line(page)).toHaveText(/^\s*Back squat · set 4 of 4/);
		if (chromium) {
			const shifts = await page.evaluate(
				() =>
					(
						window as unknown as {
							__shifts: { value: number; input: boolean }[];
						}
					).__shifts
			);
			// Nothing moves that a tap did not cause: no late shift once a set is logged (CLS 0).
			expect(shifts.filter((s) => !s.input).reduce((sum, s) => sum + s.value, 0)).toBe(0);
		}
	});

	test('with a 34 px home indicator, the logger clears it', async ({ page }) => {
		await open(page);
		const action = done(page).locator('xpath=..');
		const padding = () => action.evaluate((el) => parseFloat(getComputedStyle(el).paddingBottom));
		// 40 under Done (Paper's Action), or the indicator and 10 more, whichever is more.
		expect(await padding()).toBe(40);
		await forceSafeArea(page, { bottom: 34 });
		expect(await padding()).toBe(44);
		const box = await done(page).boundingBox();
		expect(page.viewportSize()!.height - (box!.y + box!.height)).toBeGreaterThanOrEqual(44 - 1);
	});

	test('steppers and chips are at least 44 px; nothing scrolls sideways at 393 px or 150 % text', async ({
		page
	}) => {
		await open(page, PULL_UP);
		// The set screen's controls (v2/10d): the ×, the clock, the label line, the dashes, the
		// numerals, Done and the link. The hint is no button here (no earlier sets).
		await expectTargets([
			['×', page.getByTestId('workout-menu-button')],
			['clock', page.getByTestId('workout-clock')],
			['label line', line(page)],
			['dashes', logger(page).getByTestId('set-dashes')],
			['XL', logger(page).getByTestId('set-xl')],
			['Done', done(page)],
			['link', logger(page).getByTestId('set-more')]
		]);
		await expectNoSideScroll(page);
		// The numbers' steppers (N1): each − and +, and Use.
		await logger(page).getByTestId('set-xl').click();
		await expect(numbers(page)).toBeVisible();
		await expectTargets([
			...(
				await numbers(page)
					.getByRole('button', { name: /^\s*(Increase|Decrease) / })
					.all()
			).map((target, i) => [`stepper ${i}`, target] as [string, Locator]),
			['Use', numbers(page).getByTestId('use-numbers')]
		]);
		await closeSheet(page, 'stepper-sheet');

		// The plank held (v2/10f): Stop and the link, each at least 44 px.
		await done(page).click();
		await expect(heading(page)).toHaveText('A2 Plank');
		await done(page).click();
		await expect(logger(page).getByTestId('hold')).toBeVisible();
		await expectTargets([
			['Stop', done(page)],
			['link', logger(page).getByTestId('set-more')]
		]);
		await expectNoSideScroll(page);

		// The round's rest, after the pull-up and the plank held a second (a Stop sooner than half a
		// second is no Stop): the time, the five effort circles and Start next set, each at least
		// 44 px.
		await expect(logger(page).getByRole('timer', { name: 'Held' })).not.toHaveText('0:00');
		await done(page).click();
		await expect(resting(page)).toBeVisible();
		const circles = resting(page).getByTestId('effort').locator('label');
		await expect(circles).toHaveCount(5);
		await expectTargets([
			['rest time', resting(page).getByTestId('rest-time')],
			...(await circles.all()).map((c, i) => [`circle ${i}`, c] as [string, Locator]),
			['Start next set', page.getByTestId('start-next')]
		]);
		await expectNoSideScroll(page);
		// At 150 % and 200 % text the circles stay 44 px targets, and the set screen back after the
		// rest still scrolls nothing sideways.
		await page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
		const circle = await circles.last().boundingBox();
		expect(circle!.width).toBeGreaterThanOrEqual(44);
		expect(circle!.height).toBeGreaterThanOrEqual(44);
		await afterDone(page);
		await expect(logger(page)).toBeVisible();
		await expectNoSideScroll(page);
		await page.evaluate(() => (document.documentElement.style.fontSize = '200%'));
		await expectNoSideScroll(page);
		// The narrowest phone, 320 px, at the default text: the numerals shrink with the column.
		await page.evaluate(() => (document.documentElement.style.fontSize = ''));
		await page.setViewportSize({ width: 320, height: 568 });
		await expect(done(page)).toBeVisible();
		await expectNoSideScroll(page);
	});

	// v2/02 pinned the logger's controls at their pre-v2 56 px; the set screen (v2/10d) lifts the
	// pin: Done is Paper's 72 px button, and the numbers sheet's ± the 60 px of every v2 stepper.
	test('Done is 72 px tall, and the numbers sheet’s − and + are 60 px', async ({ page }) => {
		await open(page, PULL_UP);
		const box = await done(page).boundingBox();
		expect(box!.height).toBeCloseTo(72, 0);
		// Done's box is identical across three sets of one exercise.
		for (let set = 0; set < 2; set += 1) {
			await done(page).click();
			await afterDone(page);
			await goToExercise(page, 'Pull-up');
			const next = await done(page).boundingBox();
			for (const key of ['x', 'y', 'width', 'height'] as const)
				expect(Math.abs(next![key] - box![key]), `Done ${key}, set ${set + 2}`).toBeLessThanOrEqual(
					1
				);
		}
		await logger(page).getByTestId('set-xl').click();
		await expect(numbers(page)).toBeVisible();
		const steps = numbers(page).getByRole('button', { name: /^\s*(Increase|Decrease) / });
		// The added weight's and the reps' − and +, once the sheet has drawn them.
		await expect(steps).toHaveCount(4);
		const count = await steps.count();
		for (let i = 0; i < count; i += 1) {
			const step = await steps.nth(i).boundingBox();
			expect(step!.width, `step ${i} width`).toBeCloseTo(60, 0);
			expect(step!.height, `step ${i} height`).toBeCloseTo(60, 0);
		}
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`no WCAG A/AA violations while logging (${theme} theme)`, async ({ page }) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			await open(page, PULL_UP);
			expect(await audit(page), 'the set').toEqual([]);
			await failPuts(page);
			await completeInFrame(page);
			// The set not saved takes the screen (W8), though the round moved on to the plank.
			await expect(page.getByTestId('not-saved')).toBeVisible();
			await expect(heading(page)).toHaveText('A1 Pull-up');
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
		await seedWorkout(page, kit, { position: LEG_PRESS });
		await context.setOffline(true);
		await page.goto('/workout');
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await enterNumbers(page, { load: '110' });
		// Each set's rest takes the screen (v2/10b); Start next set ends it, offline too.
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		expect((await completeInFrame(page)).resting).toBe(true);
		await afterDone(page);
		await expect.poll(async () => (await setLogs(page)).length).toBe(2);

		// Logged with no RPE: no effort was picked, and none is preselected any more.
		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await openSets(page);
		await expect(setRows(page)).toHaveText([
			/110 kg × 10 reps\s*Done\s*$/,
			/110 kg × 10 reps\s*Done\s*$/,
			/Now\s*$/
		]);
		await closeSheet(page, 'sets-sheet');
		expect((await setLogs(page)).map((m) => m.payload.setIndex)).toEqual([1, 2]);
		await context.setOffline(false);
	});
});
