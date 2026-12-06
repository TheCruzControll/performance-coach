/**
 * The strength view (/workout): the set at hand readable mid-set, as the whole screen (v2/10d):
 * its label line, its numerals and its hint, the exercise's sets in Sets so far, from the shared
 * kit fixture seeded in IndexedDB. Sync is held ('hold'), so nothing here writes Postgres. The
 * desktop layout is workout-strength.desktop.e2e.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { BASELINE_INSTRUCTION } from '../src/lib/domain/training/describe';
import type { StartKit, StrengthKit, SyncRequest } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { DB_NAME, STORES } from '../src/lib/client/workout/names';
import { expectNoSideScroll } from './desktop';
import { captureScreen } from './support';
import { keptCard } from './workout-prepaint-support';
import {
	closeSheet,
	exerciseName,
	gotoWorkout,
	injectMutation,
	openSets,
	readOutbox,
	seedWorkout,
	setRows,
	workoutDay
} from './workout-support';

let kit: StrengthKit;
test.beforeAll(async () => {
	kit = (await workoutDay()).strength;
});

/** Seeds the workout with `position` as the current exercise, as the device state keeps it. */
async function seedAt(page: Page, start: StartKit, position: number): Promise<string> {
	const workoutId = await seedWorkout(page, start);
	await setPosition(page, workoutId, position);
	return workoutId;
}

/** Makes `position` the stored workout's current exercise (before the page reads it). */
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

/**
 * Snapshots the seeded outbox (call after seeding, before the page opens), then records
 * /api/workouts traffic. `expectNothingNew` waits for this page's sync engine to send, lets the
 * page settle, and asserts the view read nothing from the server and queued nothing: every request
 * is the engine posting mutations from the snapshot, and the outbox is still exactly the snapshot.
 * A reload of a workout this device kept a card for also asks for its rows from the inline script
 * (prepaint.ts), for the reconcile: `{ rows }` expects that one GET of this load, held like the sync.
 */
async function watchWorkouts(page: Page) {
	const seeded = (await readOutbox(page)).map(({ envelope }) => envelope.id);
	const known = new Set(seeded);
	let loads = 0;
	page.on('framenavigated', (frame) => {
		if (frame === page.mainFrame()) loads++;
	});
	const requests: { load: number; method: string; path: string; ids: string[] }[] = [];
	page.on('request', (request) => {
		const url = new URL(request.url());
		if (!url.pathname.startsWith('/api/workouts')) return;
		const body = request.method() === 'POST' ? (request.postDataJSON() as SyncRequest) : null;
		requests.push({
			load: loads,
			method: request.method(),
			path: url.pathname,
			ids: body?.mutations.map(({ id }) => id) ?? []
		});
	});
	const isSync = ({ method, path }: { method: string; path: string }) =>
		method === 'POST' && path === '/api/workouts/sync';
	return {
		async expectNothingNew({ rows }: { rows?: string } = {}) {
			// The engine starts on idle after first render; anything the view sends comes before.
			await expect
				.poll(() => requests.some((r) => r.load === loads && isSync(r)), {
					message: 'the sync engine sent the seeded outbox'
				})
				.toBe(true);
			await page.waitForTimeout(500);
			const early = rows
				? [{ load: loads, method: 'GET', path: `/api/workouts/${rows}`, ids: [] }]
				: [];
			expect(
				requests.filter(
					(r) => !isSync(r) || r.ids.length === 0 || !r.ids.every((id) => known.has(id))
				)
			).toEqual(early);
			// A write queued behind the held first batch never reaches the wire: the outbox shows it.
			expect((await readOutbox(page)).map(({ envelope }) => envelope.id)).toEqual(seeded);
		}
	};
}

/** The set screen and its parts (v2/10d). */
const setScreen = (page: Page) => page.getByTestId('workout-main').getByTestId('set-logger');
const heading = exerciseName;
const line = (page: Page) => setScreen(page).getByTestId('exercise-line');
const xl = (page: Page) => setScreen(page).getByTestId('set-xl-value');
const m = (page: Page) => setScreen(page).getByTestId('set-m');
const hint = (page: Page) => setScreen(page).getByTestId('set-hint');

/** The exercise's rows, in Sets so far: their text, then the sheet closed again. */
async function rowTexts(page: Page) {
	await openSets(page);
	const rows = setRows(page);
	return {
		rows,
		close: () => closeSheet(page, 'sets-sheet')
	};
}

async function audit(page: Page): Promise<string[]> {
	const { violations } = await new AxeBuilder({ page })
		.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
		.analyze();
	return violations.flatMap((v) =>
		v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
	);
}

test.describe('the strength view (IndexedDB only)', () => {
	// gotoWorkout holds /api/workouts/* with page.route, which WebKit applies only without a worker.
	test.use({ serviceWorkers: 'block' });

	test('the back squat asks for effort 7 and starts from last week’s set, never an invented weight; Sets so far lists the plan', async ({
		page
	}, testInfo) => {
		await seedWorkout(page, kit);
		const workouts = await watchWorkouts(page);
		await gotoWorkout(page);

		// The exercise's first set: its name drawn, and its place in the workout.
		await expect(heading(page)).toHaveText('Back squat');
		await expect(heading(page)).toBeVisible();
		await expect(line(page)).toHaveText(/^Exercise 1 of 5 · set 1 of 4/);
		// Last session's set at the same place, never an invented weight; the hint says so after
		// the target, as an effort (Q4).
		await expect(xl(page)).toHaveText('100');
		await expect(m(page)).toHaveText(/^× 5\s*reps$/);
		await expect(hint(page)).toHaveText('Effort 7 · last week 100 kg × 5');
		// The prescription's lines and the rest leave the screen: the target is in the hint, the
		// rest is the resting screen's.
		await expect(setScreen(page)).not.toContainText('Rest 3:00');
		await expect(setScreen(page)).not.toContainText(BASELINE_INSTRUCTION);
		await captureScreen(page, testInfo, 'workout-baseline');

		const { rows, close } = await rowTexts(page);
		await expect(rows).toHaveText([
			/^Set\s1\s*5 reps · RPE 7\s*Now\s*$/,
			/^Set\s2\s*5 reps · ≈ 97\.5 kg\s*To do\s*$/,
			/^Set\s3\s*5 reps · ≈ 97\.5 kg\s*To do\s*$/,
			/^Set\s4\s*5 reps · ≈ 97\.5 kg\s*To do\s*$/
		]);
		await expect(rows.first()).toHaveAttribute('aria-current', 'step');
		await close();
		await workouts.expectNothingNew();
	});

	test('the leg press, with no weight yet, asks for one that feels like 7 of 10; its 3 sets of 10 in Sets so far', async ({
		page
	}, testInfo) => {
		await seedAt(page, kit, 2);
		await gotoWorkout(page);
		await expect(heading(page)).toHaveText('Leg press');
		await expect(line(page)).toHaveText(/^Exercise 2 of 5 · set 1 of 3/);
		await expect(xl(page)).toHaveText('—');
		await expect(m(page)).toHaveText(/^× 10\s*reps$/);
		await expect(hint(page)).toHaveText('Find a weight that feels like 7 of 10. Tap it to set it.');
		await expect(setScreen(page)).not.toContainText('Rest 2:00');
		await captureScreen(page, testInfo, 'workout-exercise');
		const { rows, close } = await rowTexts(page);
		await expect(rows).toHaveCount(3);
		await close();
	});

	test('the superset: the pull-up reads A1 with its bodyweight wording; the plank A2 and 3 × 0:45 @ RPE 7', async ({
		page
	}) => {
		const workoutId = await seedAt(page, kit, 4);
		await gotoWorkout(page);
		await expect(heading(page)).toHaveText('A1 Pull-up');
		await expect(line(page)).toHaveText(/^Exercise 4 of 5 · set 1 of 3/);
		// The reps are the numeral; bodyweight is the M row's word, the range the hint's.
		await expect(xl(page)).toHaveText('6');
		await expect(m(page)).toHaveText('Bodyweight');
		await expect(hint(page)).toHaveText('6–10 reps · no earlier sets');

		await setPosition(page, workoutId, 5);
		await page.reload();
		await expect(heading(page)).toHaveText('A2 Plank');
		await expect(line(page)).toHaveText(/^Exercise 5 of 5 · set 1 of 3/);
		await expect(xl(page)).toHaveText('0:45');
		await expect(m(page)).toHaveText('Hold');
		await expect(hint(page)).toHaveText(/^Effort 7\b/);
		const { rows, close } = await rowTexts(page);
		await expect(rows.first()).toHaveText(/^Set\s1\s*0:45 · RPE 7\s*Now\s*$/);
		await close();
	});

	test('a reload restores the same exercise, and nothing is read from /api/workouts but the reconcile', async ({
		page
	}) => {
		const workoutId = await seedAt(page, kit, 3);
		const workouts = await watchWorkouts(page);
		// The set screen is in the view's first render; compare it with the store open
		// (data-store) on each side of the reload.
		const logger = setScreen(page);
		const open = page.locator('main#main[data-store]');
		await gotoWorkout(page);
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await workouts.expectNothingNew();
		await expect(open).toBeAttached();
		await expect(logger).toBeVisible();
		const shown = await page.getByTestId('workout-main').innerText();
		await expect.poll(() => keptCard(page)).not.toBeNull();
		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await expect(heading(page)).toHaveText('Romanian deadlift');
		await expect(open).toBeAttached();
		await expect(logger).toBeVisible();
		expect(await page.getByTestId('workout-main').innerText()).toBe(shown);
		// The rows the reconcile will want, asked for by the inline script and held: the view never
		// waited for them.
		await workouts.expectNothingNew({ rows: workoutId });
	});

	test('set rows say done, missed, skipped, extra and now in words', async ({ page }) => {
		const workoutId = await seedWorkout(page, kit);
		const squat = kit.exercises[0]!;
		const place = (setIndex: number) => ({
			position: 1,
			plannedLineage: squat.plannedLineage,
			setIndex,
			exerciseId: squat.exercise.id
		});
		const set = { seconds: null, metres: null, assistance: null, unit: 'kg' as const };
		const at = new Date().toISOString();
		const log = (setIndex: number, values: object) =>
			createMutation('set.log', {
				workoutId,
				at,
				payload: {
					...place(setIndex),
					...set,
					reps: 5,
					weight: 100,
					rpe: 8,
					missedReps: 0,
					isWarmup: false,
					isExtra: false,
					...values
				}
			});
		await injectMutation(page, log(1, {}));
		await injectMutation(page, log(2, { reps: 3, missedReps: 2, rpe: 10 }));
		await injectMutation(
			page,
			createMutation('set.skip', { workoutId, at, payload: { ...place(3), unit: 'kg' } })
		);
		await injectMutation(page, log(5, { weight: 60, reps: 8, rpe: 6, isExtra: true }));
		await gotoWorkout(page);

		// Sets so far (M2): a logged or skipped row is a button named 'Edit set n' (its drawn 'Set'
		// hidden from assistive tech); the set at hand is not.
		const { rows, close } = await rowTexts(page);
		await expect(rows).toHaveText([
			/^Edit set\sSet\s1\s*100 kg × 5 reps · RPE 8\s*Done\s*$/,
			/^Edit set\sSet\s2\s*100 kg × 3 reps · RPE 10\s*2 missed\s*$/,
			/^Edit set\sSet\s3\s*5 reps · ≈ 97\.5 kg\s*Skipped\s*$/,
			/^Set\s4\s*5 reps · ≈ 97\.5 kg\s*Now\s*$/,
			/^Edit set\sSet\s5\s*60 kg × 8 reps · RPE 6\s*Extra set\s*$/
		]);
		await expect(rows.first().getByRole('button', { name: /^Edit set/ })).toHaveAccessibleName(
			// The hidden 'Edit set ' is placed apart, so the name may space it twice.
			/^Edit set\s+1\s*100 kg × 5 reps · RPE 8\s*Done\s*$/
		);
		expect(await audit(page)).toEqual([]);
		await close();
		// The set at hand is a back-off now: the dashes say where it is, and its numerals are its
		// own, not the baseline instruction.
		await expect(line(page)).toHaveText(/^Back squat · set 4 of 4/);
		await expect(setScreen(page)).not.toContainText(BASELINE_INSTRUCTION);
	});

	test('long names and lb loads fit 393 px and 150 % text, with no sideways scroll', async ({
		page
	}) => {
		const long = structuredClone(kit);
		long.units = { weight: 'lb', distance: 'km' };
		const squat = long.exercises[0]!;
		squat.exercise.name = 'Single-arm dumbbell Bulgarian split squat with a three-second pause';
		squat.sets = squat.sets.map((set) => ({
			...set,
			prescribedWeight: set.prescribedWeight && { value: 227.5, unit: 'lb', basis: 'estimated' }
		}));
		squat.previous = {
			...squat.previous!,
			sets: squat.previous!.sets.map((set) => ({ ...set, weight: 222.5, unit: 'lb' }))
		};
		await seedAt(page, long, 1);
		await gotoWorkout(page);
		await expect(heading(page)).toHaveText(squat.exercise.name);
		await expect(hint(page)).toContainText('222.5 lb × 5');
		await expectNoSideScroll(page);
		for (const size of ['150%', '200%']) {
			await page.evaluate((s) => (document.documentElement.style.fontSize = s), size);
			await expectNoSideScroll(page);
			const name = await heading(page).boundingBox();
			const box = await setScreen(page).boundingBox();
			expect(name!.x + name!.width, `the name fits at ${size}`).toBeLessThanOrEqual(
				box!.x + box!.width
			);
		}
		await page.evaluate(() => (document.documentElement.style.fontSize = ''));
		const { rows, close } = await rowTexts(page);
		await expect(rows.nth(1)).toContainText('≈ 227.5 lb');
		await close();
	});

	for (const theme of ['dark', 'light'] as const) {
		test(`no WCAG A/AA violations (${theme} theme)`, async ({ page }) => {
			await page.addInitScript(
				(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
				theme
			);
			const workoutId = await seedWorkout(page, kit);
			await gotoWorkout(page);
			await expect(setScreen(page)).toBeVisible();
			expect(await audit(page), 'baseline').toEqual([]);

			await setPosition(page, workoutId, 4);
			await page.reload();
			await expect(heading(page)).toHaveText('A1 Pull-up');
			expect(await audit(page), 'superset').toEqual([]);
		});
	}
});
