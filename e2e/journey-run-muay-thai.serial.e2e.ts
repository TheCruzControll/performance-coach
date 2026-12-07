/**
 * Brief journey 4 (M4 acceptance 6), end to end against the real server: M3's 'workout-day'
 * program, seeded this week, has a strength session, an interval run and a Muay Thai class today.
 * - Today leads with the strength session (one Start a day); with a goal set, its one line is the
 *   run, later today. The run is opened from that line and started from its session page, then
 *   run on /workout/run one segment to a screen (v2/13d), on Playwright's clock: each Done and
 *   Start logs the time the app kept, and the run is finished from Done with its effort and a
 *   note, both read back from Postgres. Today then shows it done under the strength session; the
 *   class is started from its session page and logged on /workout/session with its minutes, RPE,
 *   rounds and sparring, then finished.
 * - Both sync: Postgres has the run's record and its 14 segments, each with its pace, and the
 *   class's record with rounds 6 and sparred true.
 * - Both are in History: the list, the run's detail with its segments and the class's with its
 *   metrics; then, at 1440 × 900, the list beside the run's detail.
 * Every state is captured. Serial: it stores a program, which empties the workouts. No request is
 * held or faked, so the service worker stays on.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { CustomMetric } from '../src/lib/domain/training/types';
import { DESKTOP, expectNoSideScroll } from './desktop';
import { PROGRAM_TZ, seedProgram, type SeededProgram } from './program-support';
import { captureScreen, gotoHydrated, profileAction, query, resetTrainingProfile } from './support';
import { historyAfterDone, readActive, readOutbox } from './workout-support';

test.use({ timezoneId: PROGRAM_TZ });
// The desktop test reads the workouts the journey left: it runs only after the journey passed.
test.describe.configure({ mode: 'serial' });

// The journey sets a goal: the next spec starts from a blank training profile.
test.afterAll(async () => {
	await resetTrainingProfile();
});

const RUN = 'Intervals';
const CLASS = 'Muay Thai class';
const HISTORY = '/progress/workouts';

/** The workouts the journey finished, by client id, for the desktop test. */
const finished = { run: '', thai: '' };

const STRENGTH = 'Lower body & pull';

/** The note the run is finished with, from Done's 'Add a note'. */
const RUN_NOTE = 'Even splits until the fifth interval';

/** The session still to come today, as the one line under the day: the link to its page. */
const laterLine = (page: Page) => page.locator('[data-testid="today-line"][data-kind="later"]');
/** A session done today, as its line under the day: the link to its History detail. */
const doneLine = (page: Page, title: string) =>
	page.getByTestId('today-done').filter({ hasText: title }).getByTestId('done-workout');

/** Today, once it has read the device and saved today's kits (on idle). */
async function openToday(page: Page) {
	await gotoHydrated(page, '/today');
	await expect(page.locator('[data-testid="today-plan"][data-kits="saved"]')).toBeAttached({
		timeout: 10_000
	});
}

const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

async function type(field: Locator, text: string) {
	await field.click();
	await field.fill(text);
	await field.press('Enter');
}

const runEntry = (page: Page) => page.getByTestId('run-entry');
const segmentHeading = (page: Page) => runEntry(page).getByRole('heading', { level: 2 });
/** Done's facts, each its label then its value. */
const fact = (label: string, value: string) =>
	new RegExp(`^\\s*${label}\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);

/**
 * Logs the segment on screen with the time the app kept (v2/13d): the clock moved on by `ms`, its
 * Done (or Start, on a recovery) tapped, and the screen it leads to waited for.
 */
async function logKept(page: Page, ms: number, next: Locator) {
	await page.clock.fastForward(ms);
	await page.getByTestId('log-segment').or(page.getByTestId('start-next')).click();
	await expect(next).toBeVisible();
}

/**
 * Done, a run's finish (v2/13d, 9): the minutes the run took, its three facts, and the one effort
 * question, answered `effort` out of ten; Finish opens the History detail. Returns its id.
 */
async function finishRun(
	page: Page,
	testInfo: Parameters<typeof captureScreen>[1],
	name: string,
	effort: number
) {
	const done = page.getByTestId('finish-sheet');
	await expect(done).toBeVisible();
	await expect(done.getByTestId('finish-minutes')).toHaveText(/^38 min/);
	await expect(done.getByTestId('finish-fact')).toHaveText([
		fact('Distance', '2.4 km'),
		fact('Time', '38:00'),
		fact('Interval pace', '3:45 per km')
	]);
	await done.getByRole('radio', { name: String(effort), exact: true }).check();
	// The note, kept for Finish.
	await done.getByTestId('summary-notes').click();
	const noteSheet = page.getByTestId('finish-note-sheet');
	await noteSheet.getByRole('textbox', { name: /Note/ }).fill(RUN_NOTE);
	await noteSheet.getByTestId('save-note').click();
	await expect(noteSheet).toBeHidden();
	await expect(done.getByTestId('summary-notes')).toHaveText('Change the note');
	await captureScreen(page, testInfo, name);
	await done.getByTestId('finish-done').click();
	await historyAfterDone(page);
	await expect(page.getByTestId('workout-detail')).toBeVisible();
	await expect(page.getByTestId('workout-notes')).toContainText(RUN_NOTE);
	return new URL(page.url()).pathname.split('/').at(-1)!;
}

/**
 * Finishes the workout on screen from the header's menu, then opens its History detail. Logged in
 * seconds, a session starts the duration from the time logged in it, not the stopwatch's: the
 * summary's Duration line and the field say `duration`, unedited.
 */
async function finish(
	page: Page,
	testInfo: Parameters<typeof captureScreen>[1],
	name: string,
	duration: { words: string; minutes: number }
) {
	await page.getByTestId('workout-menu-button').click();
	await page.getByTestId('workout-menu').getByTestId('menu-finish').click();
	const sheet = page.getByTestId('finish-sheet');
	await expect(sheet.getByTestId('workout-summary')).toBeVisible();
	await expect(sheet.getByRole('list', { name: 'Totals' })).toContainText(
		new RegExp(`Duration\\s*${duration.words}`)
	);
	const field = sheet.getByTestId('summary-duration');
	await expect(field.getByRole('spinbutton')).toHaveAttribute(
		'aria-valuetext',
		`${duration.minutes} min`
	);
	await expect(field).toContainText('From the time you logged');
	await captureScreen(page, testInfo, name);
	await sheet.getByTestId('finish-done').click();
	await historyAfterDone(page);
	await expect(page.getByTestId('workout-detail')).toBeVisible();
	return new URL(page.url()).pathname.split('/').at(-1)!;
}

const statusOf = async (clientId: string) =>
	(
		await query<{ status: string }>('select status from workouts where client_id = $1', [clientId])
	)[0]?.status;

/** The workout's stored note. */
const notesOf = async (clientId: string) =>
	(
		await query<{ notes: string | null }>('select notes from workouts where client_id = $1', [
			clientId
		])
	)[0]?.notes;

/** The workout's stored duration, in seconds. */
const durationOf = async (clientId: string) =>
	(
		await query<{ duration: number | null }>(
			'select duration_s as duration from workouts where client_id = $1',
			[clientId]
		)
	)[0]?.duration;

test('a structured run and a Muay Thai class: logged from Today, synced, and in History', async ({
	page,
	request
}, testInfo) => {
	// Fourteen segments typed one by one, two finishes and four History screens, on WebKit too.
	test.setTimeout(180_000);
	// A blank training profile, then one goal: with none, the one line under the day asks for one.
	await resetTrainingProfile();
	const seeded: SeededProgram = await seedProgram(request, {
		fixture: 'workout-day',
		start: 'this_week'
	});
	// Onboarding complete, so Today shows the plan rather than the setup card.
	await query('update athlete_profiles set onboarding_completed_at = now()');
	await profileAction(request, '/profile/goals?/saveGoal', {
		kind: 'general',
		title: 'Stay strong',
		disciplines: ['strength'],
		focus: 'Stay strong',
		measure: 'Train every planned week'
	});
	const lineageOf = (title: string) =>
		seeded.sessions.find((s) => s.title === title && s.date === seeded.today)!.lineage;

	// The run is kept time (v2/13d): the page's clock, installed before Today, runs as time does
	// until the workout is open, and is then moved on by hand.
	await page.clock.install();

	await test.step('Today names the run under the strength session; its page starts it on /workout/run', async () => {
		// Today has one Start, for the first session to do: the morning's strength session leads
		// until it is done or skipped (v2/06b). A later session's Start is on its session page.
		await openToday(page);
		await expect(page.getByTestId('today-title')).toHaveText(STRENGTH);
		await expect(laterLine(page)).toContainText(RUN);
		await captureScreen(page, testInfo, 'journey-run-today');
		await laterLine(page).click();
		await expect(page).toHaveURL(`/train/session/${lineageOf(RUN)}`);
		const start = page.getByTestId('start-workout');
		await expect(start).toHaveAttribute('href', `/workout?start=${lineageOf(RUN)}`);
		await start.click();
		await expect(page).toHaveURL(/\/workout\/run$/);
		await expect(segmentHeading(page)).toHaveText('Warm-up');
		await expect(page.getByTestId('run-xl')).toHaveText('10:00');
		await captureScreen(page, testInfo, 'journey-run-start');
	});

	await test.step('every segment logged with the time the app kept, then Done with its effort', async () => {
		// Time stands still from here, each segment moved on by hand to the second it should read: the
		// stopwatch's own first seconds are the page's, so the warm-up is moved on by what is left of
		// its ten minutes.
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		const { device } = (await readActive(page))!;
		const stopped = (await page.evaluate(() => Date.now())) + 1_000;
		await page.clock.pauseAt(stopped);
		const warmUp = 600_000 - (stopped - device.stopwatch.startedAt!);
		const heading = (text: string) => segmentHeading(page).filter({ hasText: text });
		const rest = page.getByTestId('rest-timer');
		await logKept(page, warmUp, heading('Interval 1 of 6'));
		for (let round = 1; round <= 6; round++) {
			await logKept(page, 90_000, rest);
			await logKept(
				page,
				90_000,
				heading(round === 6 ? 'Cool-down' : `Interval ${round + 1} of 6`)
			);
			if (round === 3) await captureScreen(page, testInfo, 'journey-run-midway');
		}
		// The cool-down's ten minutes: nothing is left to log, so Done opens.
		await logKept(page, 600_000, page.getByTestId('finish-sheet'));
		// 2.4 km in the six intervals' 90 s; 10:00 + 6 × 1:30 + 6 × 1:30 + 10:00 in all.
		await page.clock.resume();
		await synced(page);
		await expect(page.getByTestId('sync-pill')).toHaveText('Saved');
		await captureScreen(page, testInfo, 'journey-run-logged');
	});

	await test.step('the run finished; Postgres has it and its 14 segments, each with its time', async () => {
		finished.run = await finishRun(page, testInfo, 'journey-run-summary', 8);
		expect(await statusOf(finished.run)).toBe('completed');
		// Done's note is the workout's, read back from Postgres with the run's effort below.
		expect(await notesOf(finished.run)).toBe(RUN_NOTE);
		// The segments' 38:00, not the seconds the stopwatch ran while they were typed.
		expect(await durationOf(finished.run)).toBe(2280);
		const runs = await query<{ distance: number; duration: number; pace: number; rpe: number }>(
			`select r.distance_m::float8 as distance, r.duration_s as duration,
			        r.pace_s_per_km::float8 as pace, r.rpe::float8 as rpe
			   from run_records r join workouts w on w.id = r.workout_id where w.client_id = $1`,
			[finished.run]
		);
		// Only the intervals have a distance: 2.4 km. Done's effort is the run's own too.
		expect(runs).toEqual([{ distance: 2400, duration: 2280, pace: expect.any(Number), rpe: 8 }]);
		expect(runs[0]!.pace).toBeCloseTo(2280 / 2.4, 0);
		const segments = await query<{
			position: number;
			kind: string;
			distance: number | null;
			duration: number;
			pace: number | null;
		}>(
			`select s.position, s.kind, s.distance_m::float8 as distance, s.duration_s as duration,
			        s.pace_s_per_km::float8 as pace
			   from run_record_segments s join workouts w on w.id = s.workout_id
			  where w.client_id = $1 order by s.position`,
			[finished.run]
		);
		expect(segments.map((s) => s.position)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
		expect(segments.map((s) => s.kind)).toEqual([
			'warm_up',
			...Array.from({ length: 6 }, () => ['interval', 'recovery']).flat(),
			'cool_down'
		]);
		expect(segments.map((s) => s.duration)).toEqual([
			600,
			...Array.from({ length: 12 }, () => 90),
			600
		]);
		// A segment with a distance has its pace; one with only its time has none.
		for (const s of segments) {
			if (s.distance === null) expect(s.pace, `segment ${s.position}'s pace`).toBeNull();
			else
				expect(s.pace!, `segment ${s.position}'s pace`).toBeCloseTo(
					s.duration / (s.distance / 1000),
					2
				);
		}
	});

	await test.step('Today shows the run done; the class starts from its page on /workout/session', async () => {
		await openToday(page);
		await expect(page.getByTestId('today-title')).toHaveText(STRENGTH);
		await expect(doneLine(page, RUN)).toHaveAttribute('href', /^\/progress\/workouts\//);
		// Done lines take the one line's place: the class is reached from its session page.
		await gotoHydrated(page, `/train/session/${lineageOf(CLASS)}`);
		const start = page.getByTestId('start-workout');
		await expect(start).toHaveAttribute('href', `/workout?start=${lineageOf(CLASS)}`);
		await start.click();
		await expect(page).toHaveURL(/\/workout\/session$/);
		await expect(page.getByTestId('workout-header').getByRole('heading', { level: 1 })).toHaveText(
			CLASS
		);
		await captureScreen(page, testInfo, 'journey-thai-start');
	});

	await test.step('the class logged: 90 min, RPE 8, rounds 6, sparred, and saved', async () => {
		const entry = page.getByTestId('session-entry');
		const stepper = (testId: string) => entry.getByTestId(testId).getByRole('spinbutton');
		const dialog = (name: string) => page.getByRole('dialog', { name, exact: true });
		/** Closes the open sheets, the top one first. */
		const closeSheets = async () => {
			const open = page.locator('dialog[open]');
			for (let n = await open.count(); n > 0; n--) {
				await page.keyboard.press('Escape');
				await expect(open).toHaveCount(n - 1);
			}
		};
		await type(stepper('session-duration'), '90');
		// Effort, rounds and sparred: each row opens its sheet.
		await page.getByTestId('session-effort').click();
		await dialog('How hard was it').getByRole('radio', { name: '8', exact: true }).check();
		await closeSheets();
		await expect(page.getByTestId('session-effort')).toContainText('Hard');
		await page.getByTestId('session-keep').click();
		await dialog('More to keep').getByTestId('keep-rounds').click();
		await type(page.getByTestId('metric-rounds').getByRole('spinbutton'), '6');
		await closeSheets();
		await page.getByTestId('session-keep').click();
		await dialog('More to keep').getByTestId('keep-sparred').click();
		await page.getByTestId('metric-sparred').getByRole('switch', { name: 'Sparred' }).check();
		await closeSheets();
		await page.getByTestId('save-session').click();
		await expect(page.getByTestId('session-status')).toHaveText(/^Saved/);
		await synced(page);
		await expect(page.getByTestId('sync-pill')).toHaveText('Saved');
		await captureScreen(page, testInfo, 'journey-thai-logged');
	});

	await test.step('the class finished; Postgres has rounds 6 and sparred true', async () => {
		finished.thai = await finish(page, testInfo, 'journey-thai-summary', {
			words: '1 h 30 min',
			minutes: 90
		});
		expect(await statusOf(finished.thai)).toBe('completed');
		// The class's 90 minutes, not the stopwatch's.
		expect(await durationOf(finished.thai)).toBe(5400);
		const records = await query<{
			kind: string;
			minutes: number;
			rpe: number;
			metrics: CustomMetric[];
		}>(
			`select o.kind, o.duration_minutes as minutes, o.rpe::float8 as rpe, o.metrics
			   from other_session_records o join workouts w on w.id = o.workout_id
			  where w.client_id = $1`,
			[finished.thai]
		);
		expect(records).toEqual([
			{
				kind: 'class',
				minutes: 90,
				rpe: 8,
				metrics: [
					{ key: 'rounds', label: 'Rounds', unit: null, value: 6 },
					{ key: 'sparred', label: 'Sparred', unit: null, value: true }
				]
			}
		]);
	});

	await test.step('History lists both, and each detail shows its segments or metrics', async () => {
		await gotoHydrated(page, HISTORY);
		const rows = page.getByTestId('workout-row');
		await expect(rows).toHaveCount(2);
		// Newest first: the class, started after the run.
		await expect(rows.nth(0)).toHaveAttribute('href', `${HISTORY}/${finished.thai}`);
		await expect(rows.nth(0)).toContainText(CLASS);
		await expect(rows.nth(1)).toHaveAttribute('href', `${HISTORY}/${finished.run}`);
		await expect(rows.nth(1)).toContainText(RUN);
		await expect(rows.nth(1)).toContainText('2.4 km');
		await captureScreen(page, testInfo, 'journey-history-list');

		await rows.nth(1).click();
		await expect(page).toHaveURL(`${HISTORY}/${finished.run}`);
		const detail = page.getByTestId('workout-detail');
		const segments = detail.getByTestId('workout-segment');
		await expect(segments).toHaveCount(14);
		// A segment with a time and no distance reads its time alone (no pace to say).
		await expect(segments.nth(0)).toHaveText(/^\s*Warm-up\s*10:00\s*$/);
		await expect(segments.nth(1)).toHaveText(/^\s*Interval\s*0\.4 km\s*3:45 per km\s*$/);
		await expect(segments.nth(2)).toHaveText(/^\s*Recovery\s*1:30\s*$/);
		await expect(segments.nth(13)).toHaveText(/^\s*Cool-down\s*10:00\s*$/);
		await expect(detail.getByTestId('workout-when')).toContainText('2.4 km in');
		// Every number, one tap away: each segment's time and heart rate too.
		await detail.getByTestId('workout-numbers').locator('summary').click();
		await expect(detail.getByTestId('workout-stats')).toContainText('2.4 km');
		// A recovery is only the time it took.
		await expect(detail.getByTestId('segment-detail').nth(2)).toHaveText(/^3\. Recovery\D+1:30$/);
		await captureScreen(page, testInfo, 'journey-history-run');

		await page.getByTestId('back-to-list').click();
		await rows.nth(0).click();
		await expect(page).toHaveURL(`${HISTORY}/${finished.thai}`);
		await expect(detail.getByTestId('workout-when')).toContainText(' class');
		const metrics = detail.getByTestId('workout-metrics');
		await expect(metrics).toContainText(/Rounds\s*6/);
		await expect(metrics).toContainText(/Sparred\s*Yes/);
		await expect(detail.getByTestId('workout-segment')).toHaveCount(0);
		await captureScreen(page, testInfo, 'journey-history-thai');
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('History: the list beside the run’s detail with its 14 segments, then the class’s metrics', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, `${HISTORY}/${finished.run}`);
		await expectNoSideScroll(page);
		const rows = page.getByTestId('workout-row');
		const detail = page.getByTestId('workout-detail');
		await expect(rows).toHaveCount(2);
		await expect(detail.getByTestId('workout-segment')).toHaveCount(14);
		const run = page.locator(`[data-testid="workout-row"][href="${HISTORY}/${finished.run}"]`);
		await expect(run).toHaveAttribute('aria-current', 'page');
		const list = (await run.boundingBox())!;
		const shown = (await detail.boundingBox())!;
		expect(list.x + list.width, 'the list is left of the detail').toBeLessThanOrEqual(shown.x);
		// The same first lines (spec v2/16 10.2): the way back and the when-line share a top, so do
		// the two titles, and the run's first row comes below its sentence.
		const topOf = async (selector: string) => (await page.locator(selector).boundingBox())!.y;
		expect(
			Math.abs(
				(await topOf('[data-testid="back-to-progress"]')) -
					(await topOf('[data-testid="workout-when"]'))
			),
			'the first lines share their top'
		).toBeLessThanOrEqual(2);
		expect(
			Math.abs((await topOf('#history-title')) - (await topOf('#workout-title'))),
			'the titles share their top'
		).toBeLessThanOrEqual(2);
		const sentence = (await detail.getByTestId('workout-sentence').boundingBox())!;
		const firstSegment = (await detail.getByTestId('workout-segment').first().boundingBox())!;
		expect(firstSegment.y, 'the first row is below the sentence').toBeGreaterThanOrEqual(
			sentence.y + sentence.height - 1
		);
		await captureScreen(page, testInfo, 'desktop-journey-history-run');

		await page.locator(`[data-testid="workout-row"][href="${HISTORY}/${finished.thai}"]`).click();
		await expect(page).toHaveURL(`${HISTORY}/${finished.thai}`);
		await expect(detail.getByTestId('workout-metrics')).toContainText(/Sparred\s*Yes/);
		await expect(rows).toHaveCount(2);
		await captureScreen(page, testInfo, 'desktop-journey-history-thai');
	});
});
