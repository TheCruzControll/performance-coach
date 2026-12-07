/**
 * Finishing a strength workout on /workout (v2/10g: That was the last set, Done and Finished, the
 * Shell's FinishScreen; WorkoutMenu; fix/workout.ts's FinishSheet), against the real server:
 * - The last Done starts no rest: That was the last set says the count, and its Finish opens Done.
 *   The × menu's Finish here opens Done too, through Finish here? while planned sets are open
 *   (v2/11b, S9), the planned sets left open said in Done's line.
 * - Done's three facts: the sets against the plan, the heaviest weight (plain) or a new best by
 *   e1RM, to 0.5 kg ('New best, estimated', the others counted), and the average effort, absent
 *   when no set was rated; a new best's sentence once Finished. Finish carries the average effort
 *   as the session RPE, the note and the stopwatch's duration; online it opens the History detail,
 *   and Train and Today show the session as Done. Its way back, and Escape, return to the workout.
 * - On a slow connection Finished shows at once and never jumps late: 'It’s on its way to your
 *   history', then 'See it in history' once the sync confirms, and the page stays put.
 * - (Chromium) offline, Finished says it reaches History once back online, an offline reload keeps
 *   it, the outbox holds the one workout.finish with its payload; back online it syncs once, as
 *   the server row says, with See it in history.
 * - A finish this device refuses to save is one red line with Try again (the saved words never
 *   shown first), which writes that finish, once, the focus then on the heading.
 * - A replayed finish completes once; a refused finish is fixed from the sync sheet (FinishSheet)
 *   and lands once.
 * - Discard abandons a workout, synced or not: an unsynced one reaches Postgres abandoned.
 * - axe in both themes on each screen; at a desk Done is the centred column, by keyboard, hovered
 *   and focused, its sheets centred dialogs.
 * Serial: programs, workouts and the profile are the one owner's (resetTrainingProfile).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import { SYNC_URL } from '../src/lib/client/workout/sync';
import { estimateOneRepMax } from '../src/lib/domain/e1rm';
import { NON_WORKING_ROLES } from '../src/lib/domain/training/metrics';
import { formatWeight, roundEstimate } from '../src/lib/domain/units';
import type {
	LoggedSet,
	Mutation,
	StrengthKit,
	SyncRequest,
	SyncResponse
} from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { lastSetWords } from '../src/lib/ui/workout/set-screen-words';
import { boxOf, DESKTOP, expectNoSideScroll } from './desktop';
import { PROGRAM_TZ } from './program-support';
import { captureScreen, query, resetTrainingProfile, SAME_ORIGIN } from './support';
import {
	afterDone,
	enterNumbers,
	expectFocusColumn,
	finishFromLeaving,
	gotoWorkout,
	historyAfterDone,
	injectMutation,
	readOutbox,
	seedWorkout,
	workoutDay
} from './workout-support';
import { startFromKit } from './workout-start-support';

test.use({ timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

const DAY = 24 * 60 * 60 * 1000;

const menuButton = (page: Page) => page.getByTestId('workout-menu-button');
const menu = (page: Page) => page.getByTestId('workout-menu');
/** Done (F1), before Finish; and, on Fix, the finish sheet (FinishSheet) the sync sheet opens. */
const sheet = (page: Page) => page.getByTestId('finish-sheet');
/** Finished (F3), the completed state. */
const summary = (page: Page) => page.getByTestId('workout-summary');
const pill = (page: Page) => page.getByTestId('sync-pill');
const lastSet = (page: Page) => page.getByTestId('last-set');
/** Done's facts, each its label then its value, in order. */
const facts = (page: Page) => page.getByTestId('finish-fact');
const fact = (label: string, value: string) =>
	new RegExp(`^\\s*${label}\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

const SET: LoggedSet = {
	reps: null,
	seconds: null,
	metres: null,
	weight: null,
	assistance: null,
	unit: 'kg',
	rpe: null,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
};

/** The id of the catalogue exercise with this key. */
async function exerciseId(key: string): Promise<string> {
	const [row] = await query<{ id: string }>(
		'select id from exercises where owner_id is null and key = $1',
		[key]
	);
	if (!row) throw new Error(`no catalogue exercise '${key}'`);
	return row.id;
}

/** A finished ad-hoc workout yesterday, one set of each, through the real sync API. */
async function history(page: Page, sets: { key: string; weight: number; reps: number }[]) {
	const workoutId = crypto.randomUUID();
	const at = (minutes: number) => new Date(Date.now() - DAY + minutes * 60_000).toISOString();
	const mutations: Mutation[] = [
		createMutation('workout.start', {
			workoutId,
			at: at(0),
			payload: {
				kind: 'strength',
				title: 'Earlier',
				sessionType: 'strength',
				discipline: 'strength',
				plannedSessionId: null,
				plannedLineage: null,
				programId: null
			}
		})
	];
	for (const [i, { key, weight, reps }] of sets.entries()) {
		mutations.push(
			createMutation('set.log', {
				workoutId,
				at: at(5 + i),
				payload: {
					position: i + 1,
					plannedLineage: null,
					setIndex: 1,
					exerciseId: await exerciseId(key),
					...SET,
					weight,
					reps,
					rpe: 8
				}
			})
		);
	}
	mutations.push(createMutation('workout.finish', { workoutId, at: at(30), payload: {} }));
	const response = await page.request.post(SYNC_URL, {
		headers: SAME_ORIGIN,
		data: { v: 1, mutations } satisfies SyncRequest
	});
	expect(response.status()).toBe(200);
	const { results } = (await response.json()) as SyncResponse;
	expect(results.every((r) => r.status === 'applied')).toBe(true);
}

/** A set of the kit's exercise `key`, as the logger would send it. */
function setOf(
	kit: StrengthKit,
	workoutId: string,
	key: string,
	index: number,
	values: Partial<LoggedSet>
) {
	const slot = kit.exercises.find((e) => e.exercise.key === key)!;
	return createMutation('set.log', {
		workoutId,
		at: new Date().toISOString(),
		payload: {
			position: slot.position,
			plannedLineage: slot.plannedLineage,
			setIndex: index,
			exerciseId: slot.exercise.id,
			...SET,
			...values
		}
	});
}

const workoutRow = async (clientId: string) =>
	(
		await query<{
			status: string;
			session_rpe: number | null;
			notes: string | null;
			duration_s: number | null;
			finished_at: Date | null;
		}>(
			`select status, session_rpe::float8 as session_rpe, notes, duration_s, finished_at
			   from workouts where client_id = $1`,
			[clientId]
		)
	)[0];

const finishes = async (clientId: string) =>
	(
		await query<{ n: number }>(
			`select count(*)::int as n from sync_mutations
			  where workout_client_id = $1 and type = 'workout.finish'`,
			[clientId]
		)
	)[0]!.n;

/** Opens Done from the × menu's Finish here (through Finish here? when planned sets are open). */
async function openFinish(page: Page) {
	await finishFromLeaving(page);
	await expect(sheet(page)).toBeVisible();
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

/** The outbox's workout.finish entries, as this device keeps them. */
const queuedFinishes = async (page: Page) =>
	(await readOutbox(page))
		.map((entry) => entry.envelope)
		.filter((m): m is Extract<Mutation, { type: 'workout.finish' }> => m.type === 'workout.finish');

/** The kit's working sets planned (warm-ups and ramps aside), as Done counts them. */
const workingSets = (kit: StrengthKit) =>
	kit.exercises.flatMap((e) => e.sets).filter((set) => !NON_WORKING_ROLES.includes(set.role))
		.length;

/** Picks the session RPE in Fix's finish sheet. */
const pickRpe = (page: Page, value: number) =>
	sheet(page)
		.getByRole('radio', { name: String(value), exact: true })
		.check();

/** axe in the dark and the light theme, the page as it is. */
async function audit(page: Page, what: string) {
	for (const theme of ['dark', 'light']) {
		await page.evaluate((t) => {
			if (t === 'light') document.documentElement.dataset.theme = t;
			else delete document.documentElement.dataset.theme;
		}, theme);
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

/** An ad-hoc copy of the fixture's strength kit: its planned session is not in this database. */
async function adHocKit(): Promise<StrengthKit> {
	const { strength } = await workoutDay();
	return {
		...strength,
		plannedLineage: null,
		plannedSessionId: null,
		programId: null,
		exercises: strength.exercises.map((e) => ({ ...e, plannedLineage: null }))
	};
}

test.describe('finishing a workout', () => {
	test('the last Done starts no rest: That was the last set, then Done’s plain facts with no effort rated, and its way back', async ({
		page,
		request
	}, testInfo) => {
		const { kit, workoutId } = await startFromKit(page, request);
		// Every exercise but the back squat skipped, and the squat's sets but its last logged with no
		// effort: its last Done leaves nothing to do.
		const strength = kit as StrengthKit;
		const squat = strength.exercises[0]!;
		for (const slot of strength.exercises.slice(1))
			for (const [i] of slot.sets.entries())
				await injectMutation(
					page,
					createMutation('set.skip', {
						workoutId,
						at: new Date().toISOString(),
						payload: {
							position: slot.position,
							plannedLineage: slot.plannedLineage,
							setIndex: i + 1,
							exerciseId: slot.exercise.id,
							unit: 'kg'
						}
					})
				);
		for (const [i] of squat.sets.entries())
			if (i < squat.sets.length - 1)
				await injectMutation(
					page,
					setOf(strength, workoutId, 'back_squat', i + 1, { weight: 100, reps: 5 })
				);
		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		const logger = page.getByTestId('set-logger');
		await expect(logger.getByTestId('exercise-line')).toContainText(
			`set ${squat.sets.length} of ${squat.sets.length}`
		);
		await enterNumbers(page, { load: '100' });
		await logger.getByTestId('complete-set').press('Enter');

		// L1 at once, no rest, the focus on its Finish (by keyboard, as the next Done would take it).
		await expect(lastSet(page)).toBeVisible();
		await expect(page.getByTestId('rest-timer')).toHaveCount(0);
		const planned = workingSets(strength);
		await expect(lastSet(page).getByRole('heading', { level: 2 })).toHaveText(
			'That was the last set'
		);
		await expect(lastSet(page).getByTestId('last-set-count')).toHaveText(
			lastSetWords({
				planned,
				done: squat.sets.length,
				skipped: planned - squat.sets.length,
				extra: 0
			})
		);
		const finish = lastSet(page).getByTestId('up-next-finish');
		await expect(finish).toHaveText('Finish');
		await expect(finish).toBeFocused();
		await expect(lastSet(page).getByTestId('add-exercise')).toHaveText('Add an exercise');
		await captureScreen(page, testInfo, 'workout-last-set');
		await audit(page, 'that was the last set');

		// Done: nothing left open, so no sentence; the sets, the heaviest weight (no best: no history
		// here) and no average effort, since no set was rated.
		await finish.press('Enter');
		await expect(sheet(page)).toBeVisible();
		await expect(sheet(page).getByRole('heading', { level: 2 })).toHaveText('Done');
		await expect(sheet(page).getByRole('heading', { level: 2 })).toBeFocused();
		await expect(sheet(page)).toHaveAttribute('aria-labelledby', 'finish-title');
		await expect(sheet(page).getByTestId('finish-sentence')).toHaveCount(0);
		await expect(sheet(page).getByTestId('finish-minutes')).toHaveText(/^\d+ min/);
		await expect(facts(page)).toHaveText([
			fact('Sets', `${squat.sets.length} of ${planned} · ${planned - squat.sets.length} skipped`),
			fact('Heaviest', 'Back squat 100 kg')
		]);
		// Done is the screen: no clock, the way back in the ×'s place.
		const header = page.getByTestId('workout-header');
		await expect(header.getByTestId('stopwatch')).toHaveCount(0);
		await expect(menuButton(page)).toHaveCount(0);
		await expect(header.getByTestId('keep-going')).toHaveText(/Workout/);
		// No clock, so no dot (v2/12a): the word, when there is one, stands alone.
		await expect(header.locator('.dot')).toHaveCount(1);
		await expect(header.locator('.dot')).toBeHidden();
		await expect(page).toHaveTitle('Done · Workout · Performance Coach');
		await captureScreen(page, testInfo, 'workout-done-plain');
		await audit(page, 'Done, plain');

		// Escape goes back to the workout, the focus on what opened Done.
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toHaveCount(0);
		await expect(finish).toBeVisible();
		await expect(finish).toBeFocused();
		await expect(menuButton(page)).toBeVisible();
		// Svelte never puts a <title> back: the Shell does, so the workout keeps its own.
		await expect(page).toHaveTitle('Workout · Performance Coach');
		// And the way back: the same.
		await finish.click();
		await expect(sheet(page)).toBeVisible();
		await expect(page).toHaveTitle('Done · Workout · Performance Coach');
		await header.getByTestId('keep-going').click();
		await expect(sheet(page)).toHaveCount(0);
		await expect(finish).toBeFocused();
		await expect(page).toHaveTitle('Workout · Performance Coach');
		expect(await queuedFinishes(page)).toEqual([]);
	});

	test('Done says the sets, the new best by e1RM and the average effort; Finish stores them with the note and opens History; Train and Today say Done', async ({
		page,
		request
	}, testInfo) => {
		const started = await startFromKit(page, request, {
			before: () =>
				history(page, [
					{ key: 'back_squat', weight: 100, reps: 5 },
					{ key: 'leg_press', weight: 200, reps: 10 }
				])
		});
		const kit = started.kit as StrengthKit;
		const { workoutId, session } = started;
		expect(kit.units.weight).toBe('kg');
		const logged = [
			setOf(kit, workoutId, 'back_squat', 1, { weight: 110, reps: 5, rpe: 8 }),
			setOf(kit, workoutId, 'leg_press', 1, { weight: 150, reps: 10, rpe: 8 }),
			setOf(kit, workoutId, 'romanian_deadlift', 1, { weight: 100, reps: 5, rpe: 9 }),
			setOf(kit, workoutId, 'plank', 1, { seconds: 45 }),
			setOf(kit, workoutId, 'plank', 2, { seconds: 45 })
		];
		for (const m of logged) await injectMutation(page, m);
		await synced(page);

		await openFinish(page);
		// Finishing early (Q9): the line says how many planned working sets Finish leaves open, as
		// the Sets fact counts them.
		const open = workingSets(kit) - logged.length;
		await expect(sheet(page).getByTestId('finish-sentence')).toHaveText(
			`${open} planned sets are still open. Finishing leaves them not done.`
		);
		// 110 kg × 5 beats the squat's 100 kg five and its e1RM: two new bests, the e1RM named,
		// rounded to 0.5 kg as Progress shows an estimate. The leg press's 150 kg is under its 200.
		const e1rm = estimateOneRepMax({ weight: 110, reps: 5, rpe: 8 })!.value;
		const shown = formatWeight(roundEstimate(e1rm, 'kg'), 'kg');
		expect(shown).not.toBe(formatWeight(e1rm, 'kg'));
		await expect(facts(page)).toHaveText([
			fact('Sets', `${logged.length} of ${workingSets(kit)}`),
			fact('New best, estimated', `Back squat ${shown}, and one more`),
			// (8 + 8 + 9) / 3, half up.
			fact('Average effort', '8 of 10')
		]);
		await expect(sheet(page)).not.toContainText(/record/i);
		await captureScreen(page, testInfo, 'workout-finish');
		await audit(page, 'Done, early, with a new best');

		// The note, kept for Finish.
		await sheet(page).getByTestId('summary-notes').click();
		const noteSheet = page.getByTestId('finish-note-sheet');
		await expect(
			noteSheet.getByRole('heading', { name: 'A note on lower body & pull' })
		).toBeVisible();
		await noteSheet.getByRole('textbox', { name: /Note/ }).fill('Squats moved well');
		await noteSheet.getByTestId('save-note').click();
		await expect(noteSheet).toBeHidden();
		await expect(sheet(page).getByTestId('summary-notes')).toHaveText('Change the note');
		await expect(sheet(page).getByTestId('summary-notes')).toBeFocused();
		await captureScreen(page, testInfo, 'workout-summary');
		await sheet(page).getByTestId('finish-done').click();

		await historyAfterDone(page);
		await expect(page).toHaveURL(new RegExp(`/progress/workouts/${workoutId}$`));
		await expect(page.getByTestId('workout-detail')).toBeVisible();
		await expect(page.getByTestId('workout-notes')).toContainText('Squats moved well');
		const row = (await workoutRow(workoutId))!;
		// The session RPE is the average effort Done showed (Q2): no question asked.
		expect(row).toMatchObject({ status: 'completed', session_rpe: 8, notes: 'Squats moved well' });
		// The stopwatch ran from the seeded start, 5 minutes before the page opened.
		expect(row.duration_s).toBeGreaterThanOrEqual(5 * 60);
		expect(row.duration_s).toBeLessThan(20 * 60);
		expect(await finishes(workoutId)).toBe(1);

		const card = (from: Page) =>
			from.locator(`[data-testid="session-card"][href$="/train/session/${session.lineage}"]`);
		await page.goto('/train');
		await expect(card(page)).toHaveAttribute('data-status', 'completed');
		// Train's line says it is done (a tick, and its name).
		await expect(card(page)).toHaveAttribute('aria-label', /, done, /);
		// Today shows the day once onboarding is done (the seeded program skips it): the session
		// done is its line, to the workout's History detail.
		await query('update athlete_profiles set onboarding_completed_at = now()');
		await page.goto('/today');
		await expect(
			page.getByTestId('today-done').filter({ hasText: session.title }).getByTestId('done-workout')
		).toHaveAttribute('href', `/progress/workouts/${workoutId}`);
	});

	test('Finish is the menu’s once a set is logged, and the top line never moves for it', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		await expect(menuButton(page)).toBeVisible();
		const header = page.getByTestId('workout-header');
		const stopwatch = header.getByTestId('stopwatch');
		const [headerBefore, clockBefore, closeBefore] = [
			await boxOf(header),
			await boxOf(stopwatch),
			await boxOf(menuButton(page))
		];

		// The first set works up to a weight with none suggested: it logs once a weight is in.
		await enterNumbers(page, { load: '100' });
		await page.getByTestId('set-logger').getByTestId('complete-set').click();
		await afterDone(page);
		// The top line gains no Finish (v2/10d): it keeps its ×, its status and its clock, unmoved.
		await expect(page.getByTestId('header-finish')).toHaveCount(0);
		await expectNoSideScroll(page);
		const [headerAfter, clockAfter, closeAfter] = [
			await boxOf(header),
			await boxOf(stopwatch),
			await boxOf(menuButton(page))
		];
		expect(Math.abs(headerAfter.height - headerBefore.height)).toBeLessThanOrEqual(1);
		expect(Math.abs(clockAfter.x - clockBefore.x)).toBeLessThanOrEqual(1);
		expect(Math.abs(closeAfter.x - closeBefore.x)).toBeLessThanOrEqual(1);

		// The menu keeps Finish here: with sets open it asks first (S9, what it keeps and leaves),
		// then Done, whose line says what is still open.
		await menuButton(page).click();
		await expect(menu(page).getByTestId('menu-finish')).toBeVisible();
		await menu(page).getByTestId('menu-finish').click();
		await expect(menu(page).getByRole('heading', { name: 'Finish here?' })).toBeVisible();
		await expect(menu(page).getByTestId('finish-early-sentence')).toHaveText(
			/ sets are still open\. I’ll keep the one you logged and leave the rest as not done\.$/
		);
		await menu(page).getByTestId('finish-early-go').click();
		await expect(sheet(page)).toBeVisible();
		await expect(sheet(page).getByTestId('finish-sentence')).toContainText(
			'planned sets are still open'
		);
		// The top line keeps its height; the way back is at its start, where the × was.
		const [headerDone, back] = [await boxOf(header), await boxOf(header.getByTestId('keep-going'))];
		expect(Math.abs(headerDone.height - headerBefore.height)).toBeLessThanOrEqual(1);
		expect(back.height).toBeGreaterThanOrEqual(44);
		expect(back.x).toBeLessThanOrEqual(closeBefore.x + closeBefore.width);
	});

	test('a replayed finish completes once', async ({ page, request }) => {
		const { workoutId } = await startFromKit(page, request);
		const sent: Mutation[] = [];
		page.on('request', (r) => {
			if (r.method() === 'POST' && r.url().endsWith(SYNC_URL)) {
				sent.push(...(r.postDataJSON() as SyncRequest).mutations);
			}
		});
		await openFinish(page);
		await sheet(page).getByTestId('finish-done').click();
		await historyAfterDone(page);
		await expect(page).toHaveURL(new RegExp(`/progress/workouts/${workoutId}$`));
		const finish = sent.find((m) => m.type === 'workout.finish')!;
		expect(finish).toBeDefined();
		const before = (await workoutRow(workoutId))!;

		const response = await page.request.post(SYNC_URL, {
			headers: SAME_ORIGIN,
			data: { v: 1, mutations: [finish] } satisfies SyncRequest
		});
		const { results } = (await response.json()) as SyncResponse;
		expect(results.map((r) => r.status)).toEqual(['duplicate']);
		expect(await workoutRow(workoutId)).toEqual(before);
		expect(await finishes(workoutId)).toBe(1);
	});

	test('a refused finish opens the summary with the error from Fix, and the corrected one lands once', async ({
		page
	}) => {
		const kit = await adHocKit();
		const workoutId = await seedWorkout(page, kit);
		await gotoWorkout(page, 'strength', { sync: 'real' });
		await synced(page);

		// Injected as another tab's dispatch would leave it: a session RPE no chip offers.
		const refused = createMutation('workout.finish', {
			workoutId,
			at: new Date().toISOString(),
			payload: { sessionRpe: 11, durationSeconds: 1800, notes: 'Too keen' }
		});
		await injectMutation(page, refused);
		await expect(summary(page)).toBeVisible();
		await expect(pill(page)).toContainText(/attention/);
		// Finished says the finish waits for a look (9.3), saved on this device.
		const kept = summary(page).getByTestId('summary-saved-here');
		await expect(kept).toContainText(`${kit.title} · saved on this device`);
		await expect(kept).toContainText('A change needs a look before it syncs.');
		await pill(page).click();
		await page.getByTestId('sync-sheet').getByTestId('fix-change').click();

		await expect(sheet(page).getByRole('heading', { name: 'Fix the summary' })).toBeVisible();
		await expect(sheet(page).getByTestId('fix-reason')).toContainText(/^Not sent\. /);
		await expect(sheet(page).getByTestId('save-fix')).toHaveText('Save and send');
		await expect(sheet(page)).toContainText('RPE between 1 and 10, in half steps');
		await expect(sheet(page).getByTestId('summary-notes')).toHaveValue('Too keen');
		await pickRpe(page, 8);
		await sheet(page).getByTestId('save-fix').click();

		await synced(page);
		expect(await workoutRow(workoutId)).toMatchObject({
			status: 'completed',
			session_rpe: 8,
			notes: 'Too keen',
			duration_s: 1800
		});
		expect(await finishes(workoutId)).toBe(1);
		await expect(summary(page).getByTestId('view-in-history')).toBeVisible();
	});
});

test.describe('on a slow connection', () => {
	// The finish's sync is held with page.route: WebKit's page.route misses a controlled page's
	// requests.
	test.use({ serviceWorkers: 'block' });

	test('Finished shows at once and never jumps late: on its way, then the new best’s sentence and See it in history once the sync confirms', async ({
		page,
		request
	}, testInfo) => {
		const { workoutId, kit } = await startFromKit(page, request, {
			before: () => history(page, [{ key: 'back_squat', weight: 100, reps: 5 }])
		});
		await injectMutation(
			page,
			setOf(kit as StrengthKit, workoutId, 'back_squat', 1, { weight: 110, reps: 5, rpe: 7 })
		);
		await synced(page);
		let lift!: () => void;
		const lifted = new Promise<void>((resolve) => (lift = resolve));
		const held: Route[] = [];
		await page.route(`**${SYNC_URL}`, async (route) => {
			const body = route.request().postDataJSON() as SyncRequest | null;
			if (body?.mutations.some((m) => m.type === 'workout.finish')) {
				held.push(route);
				await lifted;
			}
			await route.continue().catch(() => {});
		});

		await openFinish(page);
		await sheet(page).getByTestId('finish-done').click();

		// Finished at once, while the server has not answered: saved here, on its way.
		const title = kit.title;
		const saved = summary(page).getByTestId('summary-saved-here');
		await expect(saved).toContainText(`${title} · saved on this device`);
		await expect(saved).toContainText('It’s on its way to your history.');
		await expect(summary(page).getByRole('heading', { level: 2 })).toHaveText('Done');
		await expect(summary(page).getByRole('heading', { level: 2 })).toBeFocused();
		await expect(summary(page).getByTestId('finish-fact')).toHaveText([
			fact('Sets', `1 of ${workingSets(kit as StrengthKit)}`),
			/^\s*New best, estimated\s*Back squat [\d.]+ kg, and one more\s*$/,
			fact('Average effort', '7 of 10')
		]);
		await expect(summary(page).getByTestId('back-to-today')).toBeVisible();
		await expect(summary(page).getByTestId('view-in-history')).toHaveCount(0);
		await expect.poll(() => held.length).toBe(1);
		const heading = await boxOf(summary(page).getByRole('heading', { level: 2 }));
		const back = await boxOf(summary(page).getByTestId('back-to-today'));
		// Held well past Done's wait (about 300 ms), then the server answers.
		await page.waitForTimeout(1_000);
		await expect(page).toHaveURL(/\/workout$/);
		lift();

		const view = summary(page).getByTestId('view-in-history');
		await expect(view).toBeVisible({ timeout: 15_000 });
		await expect(view).toHaveText('See it in history');
		const done = summary(page).getByTestId('summary-synced');
		const literal = title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
		await expect(done).toContainText(new RegExp(`^\\s*${literal} · \\d+ min`));
		await expect(done).toContainText(
			/110 kg for five is your best back squat yet, about [\d.]+ kg estimated\./
		);
		// Nothing moved as the sync confirmed: the line kept its room, and the button its place.
		expect(
			Math.abs((await boxOf(summary(page).getByRole('heading', { level: 2 }))).y - heading.y)
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs((await boxOf(summary(page).getByTestId('back-to-today'))).y - back.y)
		).toBeLessThanOrEqual(1);
		expect(await workoutRow(workoutId)).toMatchObject({ status: 'completed', session_rpe: 7 });
		await captureScreen(page, testInfo, 'workout-finished-synced');
		await audit(page, 'Finished, synced, with a new best');
		// A late jump would land here, as the sync confirms: the page stays on Finished.
		await page.waitForTimeout(500);
		await expect(page).toHaveURL(/\/workout$/);

		await view.click();
		await page.waitForURL(`**/progress/workouts/${workoutId}`);
		await expect(page.getByTestId('workout-detail')).toBeVisible();
		expect(await finishes(workoutId)).toBe(1);
	});
});

test.describe('finished offline', () => {
	// Playwright emulates offline for service-worker traffic only in Chromium.
	test.skip(({ browserName }) => browserName !== 'chromium', 'offline emulation is Chromium-only');

	test('Finished says it reaches History once back online, an offline reload keeps it, the outbox holds the one finish, and back online it syncs once, with See it in history', async ({
		page,
		request,
		context
	}, testInfo) => {
		await page.goto('/workout');
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		const { workoutId, kit } = await startFromKit(page, request);
		await injectMutation(
			page,
			setOf(kit as StrengthKit, workoutId, 'back_squat', 1, { weight: 100, reps: 5, rpe: 7 })
		);
		await injectMutation(
			page,
			setOf(kit as StrengthKit, workoutId, 'back_squat', 2, { weight: 100, reps: 5, rpe: 8 })
		);
		await synced(page);

		await context.setOffline(true);
		await page.waitForFunction(() => !navigator.onLine);
		await openFinish(page);
		await sheet(page).getByTestId('finish-done').click();

		const saved = summary(page).getByTestId('summary-saved-here');
		await expect(saved).toContainText(`${kit.title} · saved on this device`);
		await expect(saved).toContainText('It’ll reach your history when you’re back online.');
		await expect(summary(page).getByTestId('back-to-today')).toBeVisible();
		await expect(summary(page).getByTestId('view-in-history')).toHaveCount(0);
		await expect(page).toHaveURL(/\/workout$/);
		// The sync status, in the top line, as a change waits.
		await expect(page.getByTestId('workout-header').getByTestId('sync-pill')).toBeVisible();
		// The one finish, as Finish has always written it: the duration, the note (none) and the
		// session RPE, here the average effort, (7 + 8) / 2 half up.
		const [queued, ...others] = await queuedFinishes(page);
		expect(others).toEqual([]);
		expect(queued!.payload).toEqual({
			durationSeconds: expect.any(Number),
			sessionRpe: 8,
			notes: null
		});
		expect(queued!.payload.durationSeconds).toBeGreaterThanOrEqual(5 * 60);

		await page.goto('/workout');
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		await expect(saved).toBeVisible();
		await expect(
			summary(page).getByTestId('finish-fact').filter({ hasText: 'Average effort' })
		).toContainText('8 of 10');
		await captureScreen(page, testInfo, 'workout-completed-offline');
		await audit(page, 'the completed state, offline');
		expect(await query('select status from workouts where client_id = $1', [workoutId])).toEqual([
			{ status: 'in_progress' }
		]);

		await context.setOffline(false);
		const view = summary(page).getByTestId('view-in-history');
		await expect(view).toBeVisible({ timeout: 15_000 });
		expect(await workoutRow(workoutId)).toMatchObject({
			status: 'completed',
			session_rpe: 8,
			notes: null,
			duration_s: queued!.payload.durationSeconds
		});
		await view.click();
		await page.waitForURL(`**/progress/workouts/${workoutId}`);
		await expect(page.getByTestId('workout-detail')).toBeVisible();
		await expect(
			page.locator(`[data-testid="workout-row"][href$="/progress/workouts/${workoutId}"]`)
		).toHaveCount(1);
		await expect(page.getByTestId('workout-waiting')).toHaveCount(0);
		expect(await finishes(workoutId)).toBe(1);
	});
});

test.describe('a finish this device cannot save', () => {
	test('says so in one red line with Try again, which writes that finish once', async ({
		page
	}, testInfo) => {
		const kit = await adHocKit();
		await seedWorkout(page, kit);
		await gotoWorkout(page);
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await openFinish(page);
		await failPuts(page);
		// The saved words never show for a finish this device refuses, not for a moment before the
		// refusal: Finished says nothing until IndexedDB answers.
		await page.evaluate(() => {
			const seen = { saved: false };
			Object.assign(window, { __seen: seen });
			new MutationObserver(() => {
				seen.saved ||= document.querySelector('[data-testid="summary-saved-here"]') !== null;
			}).observe(document.body, { childList: true, subtree: true });
		});
		await sheet(page).getByTestId('finish-done').click();

		const line = summary(page).getByTestId('summary-not-saved');
		await expect(line).toHaveText('This device couldn’t save the finish.');
		await expect(line).toHaveAttribute('role', 'alert');
		await expect(summary(page).getByTestId('summary-saved-here')).toHaveCount(0);
		expect(
			await page.evaluate(() => (window as unknown as { __seen: { saved: boolean } }).__seen.saved),
			'the saved words showed before the refusal'
		).toBe(false);
		const retry = summary(page).getByTestId('summary-retry');
		await expect(retry).toHaveText('Try again');
		await expect(summary(page).getByTestId('back-to-today')).toBeVisible();
		expect(await queuedFinishes(page)).toEqual([]);
		await captureScreen(page, testInfo, 'workout-finish-not-saved');
		await audit(page, 'a finish not saved');

		await liftPut(page);
		// By keyboard: once the finish is written the button goes, and the focus goes to the heading.
		await retry.press('Enter');
		await expect(line).toHaveCount(0);
		await expect(summary(page).getByTestId('summary-saved-here')).toBeVisible();
		await expect(retry).toHaveCount(0);
		await expect(summary(page).getByRole('heading', { level: 2 })).toBeFocused();
		// Written once, under the id it had: never a second finish.
		await expect.poll(async () => (await queuedFinishes(page)).length).toBe(1);
		await page.waitForTimeout(500);
		expect(await queuedFinishes(page)).toHaveLength(1);
	});
});

test.describe('discarding a workout', () => {
	test('a synced workout is abandoned on the server', async ({ page, request }, testInfo) => {
		const { workoutId } = await startFromKit(page, request);
		await menuButton(page).click();
		await menu(page).getByTestId('menu-discard').click();
		await expect(menu(page).getByTestId('discard-consequence')).toHaveText(
			'It stays in your history as abandoned, with what you logged. It never shows as done.'
		);
		await expect(menu(page).getByTestId('keep-workout')).toBeFocused();
		await captureScreen(page, testInfo, 'workout-discard');
		await audit(page, 'the discard question');
		await menu(page).getByTestId('confirm-discard').click();

		await expect(page.getByTestId('workout-empty')).toBeVisible();
		await expect
			.poll(async () => (await workoutRow(workoutId))?.status, { timeout: 15_000 })
			.toBe('abandoned');
	});

	test.describe('before it syncs', () => {
		// The sync is held with page.route: WebKit's page.route misses a controlled page's requests.
		test.use({ serviceWorkers: 'block' });

		test('an unsynced workout is abandoned, never left in progress in Postgres', async ({
			page
		}) => {
			const workoutId = await seedWorkout(page, await adHocKit());
			// Held here, and aborted before the hold lifts: WebKit sends a request still held when
			// its route goes, which would reach the server after the discard.
			const held: Route[] = [];
			await page.route('**/api/workouts/**', (route) => void held.push(route));
			await gotoWorkout(page, 'strength', { sync: 'real' });
			await expect(page.locator('main#main[data-store]')).toBeAttached();
			await menuButton(page).click();
			await menu(page).getByTestId('menu-discard').click();
			// Its start may already have reached the server, so it is abandoned, not deleted.
			await expect(menu(page).getByTestId('discard-consequence')).toHaveText(
				'It stays in your history as abandoned, with what you logged. It never shows as done.'
			);
			await menu(page).getByTestId('confirm-discard').click();
			await expect(page.getByTestId('workout-empty')).toBeVisible();
			// No header on the empty page: the sync pill sits in its top line while the discard
			// waits, and opens the sync sheet.
			const pill = page.getByTestId('workout-empty').getByTestId('sync-pill');
			await expect(pill).toBeVisible();
			await pill.click();
			await expect(page.getByTestId('sync-sheet')).toBeVisible();
			await page.keyboard.press('Escape');
			await expect(page.getByTestId('sync-sheet')).toBeHidden();

			for (const route of held.splice(0)) await route.abort().catch(() => {});
			await page.unroute('**/api/workouts/**');
			await page.reload();
			await expect(page.locator('main#main[data-store]')).toBeAttached();
			await synced(page);
			expect((await workoutRow(workoutId))?.status).toBe('abandoned');
		});
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('with nothing left, That was the last set’s Finish opens Done in the centred column, from the keyboard too', async ({
		page,
		request
	}) => {
		const { kit, workoutId } = await startFromKit(page, request);
		// Every exercise but the back squat skipped, and every squat set logged: nothing is left.
		const strength = kit as StrengthKit;
		for (const slot of strength.exercises.slice(1))
			for (const [i] of slot.sets.entries())
				await injectMutation(
					page,
					createMutation('set.skip', {
						workoutId,
						at: new Date().toISOString(),
						payload: {
							position: slot.position,
							plannedLineage: slot.plannedLineage,
							setIndex: i + 1,
							exerciseId: slot.exercise.id,
							unit: 'kg'
						}
					})
				);
		for (const [i] of strength.exercises[0]!.sets.entries())
			await injectMutation(
				page,
				setOf(strength, workoutId, 'back_squat', i + 1, { weight: 100, reps: 5, rpe: 8 })
			);
		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		// That was the last set (v2/10g, L1): its Finish, filled, in the focus column.
		await expectFocusColumn(page, lastSet(page));
		const finish = lastSet(page).getByTestId('up-next-finish');
		await expect(finish).toBeVisible();
		const background = () => finish.evaluate((el) => getComputedStyle(el).backgroundColor);
		const resting = await background();
		await finish.hover();
		await expect.poll(background).not.toBe(resting);
		await page.mouse.move(0, 0);

		await finish.focus();
		await page.keyboard.press('Shift+Tab');
		await page.keyboard.press('Tab');
		await expect(finish).toBeFocused();
		expect(await finish.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		await page.keyboard.press('Enter');
		await expect(sheet(page)).toBeVisible();
		// Done is the phone's screen in the 390 px column, centred both ways; the way back at the
		// window's corner, where the × was.
		await expectFocusColumn(page, sheet(page));
		await expect(facts(page)).toHaveText([
			fact('Sets', `4 of ${workingSets(strength)} · ${workingSets(strength) - 4} skipped`),
			fact('Heaviest', 'Back squat 100 kg'),
			fact('Average effort', '8 of 10')
		]);
		await expectNoSideScroll(page);
		await page.keyboard.press('Escape');
		await expect(finish).toBeFocused();
	});

	test('Done at a desk: its minutes and its note by keyboard in centred dialogs, with hover and focus states', async ({
		page
	}, testInfo) => {
		const workoutId = await seedWorkout(page, await adHocKit());
		await gotoWorkout(page, 'strength', { sync: 'real' });
		await synced(page);

		await menuButton(page).focus();
		await page.keyboard.press('Enter');
		await expect(menu(page)).toBeVisible();
		await menu(page).getByTestId('menu-finish').focus();
		await page.keyboard.press('Enter');
		// Nothing is logged: Finish here? asks first, and its Finish workout takes the focus.
		await expect(menu(page).getByTestId('finish-early-go')).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(sheet(page)).toBeVisible();
		await expect(sheet(page).getByRole('heading', { level: 2 })).toBeFocused();
		await expectFocusColumn(page, sheet(page), { down: false });

		// The minutes (the seeded start 12 minutes ago): Tab reaches them first, Enter opens one
		// stepper in a centred dialog, and Use takes what is typed.
		const minutes = sheet(page).getByTestId('finish-minutes');
		await expect(minutes).toHaveText(/^\d+ min/);
		await page.keyboard.press('Tab');
		await expect(minutes).toBeFocused();
		await page.keyboard.press('Enter');
		const stepper = page.getByTestId('finish-minutes-sheet');
		await expect(stepper.getByTestId('finish-minutes-stepper')).toContainText(
			'From the stopwatch, pauses left out'
		);
		const panel = stepper.locator('.sheet');
		await expect.poll(() => panel.evaluate((el) => el.getAnimations().length)).toBe(0);
		const [dialog, window] = [await boxOf(panel), await boxOf(stepper)];
		expect(dialog.width).toBeLessThanOrEqual(30 * 16);
		expect(
			Math.abs(dialog.x + dialog.width / 2 - (window.x + window.width / 2))
		).toBeLessThanOrEqual(2);
		const value = stepper.getByRole('spinbutton', { name: /Minutes/ });
		await value.fill('55');
		await value.press('Enter');
		await expect(stepper.getByTestId('use-minutes')).toHaveText('Use 55 min');
		await stepper.getByTestId('use-minutes').click();
		await expect(stepper).toBeHidden();
		await expect(minutes).toHaveText(/^55 min/);
		await expect(minutes).toBeFocused();

		// The note: Tab to Add a note past Finish, typed at the desk.
		const note = sheet(page).getByTestId('summary-notes');
		await page.keyboard.press('Tab');
		await expect(sheet(page).getByTestId('finish-done')).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(note).toBeFocused();
		await page.keyboard.press('Enter');
		const noteSheet = page.getByTestId('finish-note-sheet');
		const text = noteSheet.getByRole('textbox', { name: /Note/ });
		await text.focus();
		await page.keyboard.type('Typed at the desk');
		await noteSheet.getByTestId('save-note').click();
		await expect(noteSheet).toBeHidden();
		await expect(note).toHaveText('Change the note');

		const done = sheet(page).getByTestId('finish-done');
		await done.hover();
		await captureScreen(page, testInfo, 'desktop-workout-summary-hover');
		await done.focus();
		await page.keyboard.press('Shift+Tab');
		await page.keyboard.press('Tab');
		await expect(done).toBeFocused();
		expect(await done.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		await captureScreen(page, testInfo, 'desktop-workout-summary');
		await audit(page, 'Done at a desk');
		await done.press('Enter');
		await historyAfterDone(page);
		await expect(page.getByTestId('workout-notes')).toContainText('Typed at the desk');
		// The minutes Use took are what Finish stored, not the stopwatch's 12.
		expect((await workoutRow(workoutId))?.duration_s).toBe(55 * 60);
	});
});
