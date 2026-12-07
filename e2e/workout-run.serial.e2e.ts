/**
 * Logging a run on /workout/run against the real server (sync 'real'), one segment to a screen
 * (v2/13d): the fixture's interval run, seeded as an ad-hoc workout, logged segment by segment
 * through the entry sheet with its pace worked out as typed, its recoveries started and corrected
 * through Segments, restored by a reload, stored in Postgres with its totals, and ended on Done;
 * What happened? skips an interval and jumps to the cool-down; a correction after sync lands once
 * with one audit row; a refused segment is fixed from the sync sheet; an entry made offline syncs
 * once; the entry sheet opens with the time the app kept; a held Enter logs one segment and a double
 * tap on the last Done does not Finish; Add a segment and a segment of your own log like any other;
 * and a run's workout opened at /workout lands here. At a desk the segment is the centred
 * 390 px column. Each test asserts only its own workout's rows, by client id. Serial, with the
 * other workout specs that write Postgres. The kept time and the recovery's clock, on Playwright's
 * clock, are workout-run-clock.e2e.ts.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import type { RunKit, RunSegmentFields } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import {
	BELOW_DESKTOP_WIDTH,
	boxOf,
	DESKTOP,
	DESKTOP_WIDTHS,
	expectNoSideScroll,
	layoutWidth
} from './desktop';
import { captureScreen, query } from './support';
import {
	expectFocusColumn,
	gotoWorkout,
	injectMutation,
	openClock,
	readOutbox,
	seedWorkout,
	workoutDay
} from './workout-support';

let kit: RunKit;
test.beforeAll(async () => {
	const { run } = await workoutDay();
	// Ad hoc: the fixture's planned session is not in this database.
	kit = { ...run, plannedLineage: null, plannedSessionId: null, programId: null };
});

/** The segment screen (v2/13d), and its hidden heading, which names the segment. */
const entry = (page: Page) => page.getByTestId('run-entry');
const heading = (page: Page) => entry(page).getByRole('heading', { level: 2 });
/** The recovery screen: the resting screen again. */
const recovery = (page: Page) => page.getByTestId('rest-timer');
const recoveryHeading = (page: Page) => recovery(page).getByRole('heading', { level: 2 });
const startNext = (page: Page) => page.getByTestId('start-next');
/** What actually happened, the entry sheet, and its fields. */
const sheet = (page: Page) => page.getByTestId('run-entry-sheet');
const stepper = (page: Page, which: 'distance' | 'time') =>
	sheet(page).getByTestId(`segment-${which}`).getByRole('spinbutton');
const useButton = (page: Page) => sheet(page).getByTestId('use-segment');
/** Segments, and its rows. */
const segments = (page: Page) => page.getByTestId('run-segments');
const rows = (page: Page) => segments(page).getByTestId('run-segment');
const rowNamed = (page: Page, name: string) =>
	rows(page).filter({ has: page.getByText(name, { exact: true }) });
const pill = (page: Page) => page.getByTestId('sync-pill');
const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

/** A segment's number and its unit (the XL: `400` `m`; the M row: `3:45 to 4:00` `per km`). */
async function expectFigure(figure: Locator, value: string, unit: string | null) {
	await expect(figure.locator('.numeral')).toHaveText(value);
	if (unit === null) await expect(figure.locator('.unit, .m-unit')).toHaveCount(0);
	else await expect(figure.locator('.unit, .m-unit')).toHaveText(unit);
}

async function type(field: Locator, text: string) {
	await field.click();
	await field.fill(text);
	await field.press('Enter');
}

/**
 * Logs the segment on screen through its sheet: the big number opens it, what is given is typed
 * (the rest keeps its prefill), and Use sends it and closes it. `words` is what Use says.
 */
async function logSegment(
	page: Page,
	values: { distance?: string; time?: string; hr?: string },
	words?: string
) {
	await entry(page).getByTestId('run-xl').click();
	await expect(sheet(page)).toBeVisible();
	if (values.distance) await type(stepper(page, 'distance'), values.distance);
	if (values.time) await type(stepper(page, 'time'), values.time);
	if (values.hr) {
		await sheet(page).getByTestId('segment-hr-row').click();
		const field = page.getByTestId('segment-hr');
		await field.fill(values.hr);
		// The heart rate's own sheet closes on Escape; this one stays.
		await page.keyboard.press('Escape');
		await expect(field).toBeHidden();
		await expect(sheet(page)).toBeVisible();
	}
	if (words) await expect(useButton(page)).toHaveText(words);
	await useButton(page).click();
	await expect(sheet(page)).toBeHidden();
}

/** Opens Segments from the label line. */
async function openSegments(page: Page) {
	await entry(page).getByTestId('run-label').click();
	await expect(segments(page)).toBeVisible();
}

/** Back from Segments to the segment screen, by the top line's link. */
async function back(page: Page) {
	await page.getByTestId('keep-going').click();
	await expect(segments(page)).toBeHidden();
	await expect(entry(page)).toBeVisible();
}

/** Recovery `n`, logged by Start, corrected through Segments to what was run. */
async function fixRecovery(
	page: Page,
	n: number,
	values: { distance: string; time: string },
	{ audited = false }: { audited?: boolean } = {}
) {
	await openSegments(page);
	if (audited) {
		await expect(page).toHaveTitle('Segments · Run · Performance Coach');
		await audit(page, 'Segments');
	}
	await rowNamed(page, `Recovery ${n}`).click();
	await expect(sheet(page)).toBeVisible();
	await type(stepper(page, 'distance'), values.distance);
	await type(stepper(page, 'time'), values.time);
	await expect(useButton(page)).toHaveText('Use 200 m in 1:30');
	await useButton(page).click();
	await expect(sheet(page)).toBeHidden();
	await back(page);
}

/** Opens the run page against the real server, the store connected. */
async function open(page: Page) {
	await gotoWorkout(page, 'run', { sync: 'real' });
	await expect(page.locator('main#main[data-store]')).toBeAttached();
}

const runRow = async (workoutId: string) =>
	query<{ distance: number; duration: number; avg_hr: number | null; pace: number }>(
		`select r.distance_m::float8 as distance, r.duration_s as duration, r.avg_hr,
		        r.pace_s_per_km::float8 as pace
		   from run_records r join workouts w on w.id = r.workout_id where w.client_id = $1`,
		[workoutId]
	);

const segmentRows = async (workoutId: string) =>
	query<{
		id: string;
		row: string;
		position: number;
		distance: number | null;
		duration: number | null;
		avg_hr: number | null;
		pace: number | null;
	}>(
		`select s.client_mutation_id as id, s.id::text as row, s.position,
		        s.distance_m::float8 as distance, s.duration_s as duration, s.avg_hr,
		        s.pace_s_per_km::float8 as pace
		   from run_record_segments s join workouts w on w.id = s.workout_id
		  where w.client_id = $1 order by s.position`,
		[workoutId]
	);

/** axe in both themes: the page as it is, then in the light theme. */
async function audit(page: Page, what: string) {
	for (const theme of ['dark', 'light']) {
		await page.evaluate(async (t) => {
			if (t === 'light') document.documentElement.dataset.theme = t;
			else delete document.documentElement.dataset.theme;
			await new Promise((resolve) => requestAnimationFrame(resolve));
			// The colours ease to the new theme, and a sheet rises: axe reads them once they have. The
			// recovery's bar is an animation that runs for the whole recovery, so only transitions wait.
			await Promise.all(
				document
					.getAnimations()
					.filter((animation) => animation instanceof CSSTransition)
					.map((animation) => animation.finished.catch(() => null))
			);
		}, theme);
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) => v.nodes.map((n) => `${v.id}: ${n.target.join(' ')}`));
		expect(found, `${what}, ${theme}`).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

/** A segment's create, as another tab's dispatch would leave it in the outbox. */
const segmentOf = (workoutId: string, fields: RunSegmentFields) =>
	createMutation('run.segment', { workoutId, at: new Date().toISOString(), payload: fields });

const SEGMENT = { distanceMetres: null, avgHr: null, rpe: null } as const;

/** Done's facts, each its label then its value, as one regular expression apiece. */
const fact = (label: string, value: string) =>
	new RegExp(`^\\s*${label}\\s*${value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);

test.describe('logging a run', () => {
	test('the interval run screen by screen: pace as typed, a reload restores it, Postgres has the totals and 14 segments', async ({
		page
	}, testInfo) => {
		// Fourteen segments through a sheet each, six recoveries corrected, and a handful of audits.
		test.setTimeout(240_000);
		// Started now, so the time the app keeps is small and every later segment opens on its target.
		const workoutId = await seedWorkout(page, kit, { startedMinutesAgo: 0 });
		await open(page);
		await expect(page).toHaveTitle('Intervals · Run · Performance Coach');
		await expect(heading(page)).toHaveText('Warm-up');
		await expectFigure(page.getByTestId('run-xl'), '10:00', null);
		await expect(page.getByTestId('run-hint')).toHaveText(/^\s*Zone 2 · \d+:\d\d so far\s*$/);
		await expect(page.getByTestId('run-segment')).toHaveCount(0);

		// The warm-up: 1.8 km in 10:00 as typed (the sheet opens on the time kept), with a heart rate
		// of 135 on its own sheet.
		await logSegment(page, { distance: '1.8', time: '10:00', hr: '135' }, 'Use 1.8 km in 10:00');

		for (let round = 1; round <= 6; round++) {
			await expect(heading(page)).toHaveText(`Interval ${round} of 6`);
			await expectFigure(page.getByTestId('run-xl'), '400', 'm');
			await expectFigure(page.getByTestId('run-m'), '3:45 to 4:00', 'per km');
			if (round === 2) {
				await captureScreen(page, testInfo, 'workout-run');
				await audit(page, 'the segment screen');
				await entry(page).getByTestId('run-xl').click();
				await expect(sheet(page)).toBeVisible();
				await audit(page, 'the entry sheet');
				await page.keyboard.press('Escape');
				await expect(sheet(page)).toBeHidden();
			}
			if (round === 1) {
				// 400 m in 1:33, the middle of 3:45 to 4:00 a km, until the owner's own time.
				await page.getByTestId('run-xl').click();
				await expect(stepper(page, 'time')).toHaveValue('1:33');
				await expect(sheet(page).getByTestId('segment-pace')).toHaveText('3:53 per km');
				await stepper(page, 'time').click();
				await stepper(page, 'time').fill('1:29');
				// As typed, before Enter: the field still has the focus.
				await expect(sheet(page).getByTestId('segment-pace')).toHaveText('3:43 per km');
				await expect(stepper(page, 'time')).toBeFocused();
				await stepper(page, 'time').press('Enter');
				await expect(sheet(page).getByTestId('segment-pace')).toHaveText('3:43 per km');
				await expect(useButton(page)).toHaveText('Use 400 m in 1:29');
				await useButton(page).click();
				await expect(sheet(page)).toBeHidden();
			} else if (round === 4) {
				// A phone's decimal keypad types 1.32 for 1:32.
				await page.getByTestId('run-xl').click();
				await stepper(page, 'time').click();
				await stepper(page, 'time').fill('1.32');
				await stepper(page, 'time').press('Enter');
				await expect(stepper(page, 'time')).toHaveValue('1:32');
				await expect(sheet(page).getByTestId('segment-pace')).toHaveText('3:50 per km');
				await useButton(page).click();
				await expect(sheet(page)).toBeHidden();
			} else {
				await logSegment(page, { time: `1:${28 + round}` }, `Use 400 m in 1:${28 + round}`);
			}

			// The recovery: the resting screen again, over the 1:30 the plan asks for.
			await expect(recovery(page)).toBeVisible();
			await expect(recoveryHeading(page)).toHaveText('Recovery, walk or jog');
			await expect(startNext(page)).toHaveText(
				round === 6 ? 'Start the cool-down' : `Start interval ${round + 1}`
			);
			if (round === 2) await audit(page, 'the recovery screen');
			await startNext(page).click();
			await expect(recovery(page)).toBeHidden();
			// Start logged it with the time it kept; what was run is corrected through Segments.
			await fixRecovery(page, round, { distance: '0.2', time: '1:30' }, { audited: round === 2 });

			if (round === 3) {
				await openSegments(page);
				const shown = await rows(page).allTextContents();
				await back(page);
				await page.reload();
				await expect(page.locator('main#main[data-ready]')).toBeAttached();
				await expect(heading(page)).toHaveText('Interval 4 of 6');
				await expect(page.locator('main#main[data-store]')).toBeAttached();
				await openSegments(page);
				expect(await rows(page).allTextContents()).toEqual(shown);
				await back(page);
			}
		}

		await expect(heading(page)).toHaveText('Cool-down');
		await expectFigure(page.getByTestId('run-xl'), '10:00', null);
		// The cool-down's sync is answered only once Done shows: the view changes under Done, as it
		// does whenever the server answers late, and the page's title stays Done's.
		let answer = () => {};
		const answered = new Promise<void>((resolve) => (answer = resolve));
		await page.route('**/api/workouts/sync', async (route) => {
			await answered;
			await route.continue();
		});
		await logSegment(page, { distance: '1.6', time: '10:00' }, 'Use 1.6 km in 10:00');

		// Nothing planned is left to log: Done, with the run's three facts and one question.
		const done = page.getByTestId('finish-sheet');
		await expect(done).toBeVisible();
		await expect(page).toHaveTitle('Done · Run · Performance Coach');
		answer();
		await synced(page);
		await page.unroute('**/api/workouts/sync');
		await expect(page).toHaveTitle('Done · Run · Performance Coach');
		await expect(done.getByRole('heading', { level: 2 })).toHaveText('Done');
		// 1.8 km + 6 × 400 m + 6 × 200 m + 1.6 km in 10:00 + 1:29…1:34 + 6 × 1:30 + 10:00; the six
		// intervals' 549 s over 2.4 km are 228.75 s a km: 3:49.
		await expect(done.getByTestId('finish-fact')).toHaveText([
			fact('Distance', '7 km'),
			fact('Time', '38:09'),
			fact('Interval pace', '3:49 per km')
		]);
		await expect(done.getByText('How hard was the run?')).toBeVisible();
		await expect(done.getByRole('radio')).toHaveCount(10);
		await expect(done.getByRole('radio', { name: '10', exact: true })).toHaveCount(1);
		await captureScreen(page, testInfo, 'workout-run-done');
		await audit(page, 'Done');

		await synced(page);
		// 1.8 km + 6 × 400 m + 6 × 200 m + 1.6 km; 10:00 + 1:29…1:34 + 6 × 1:30 + 10:00.
		expect(await runRow(workoutId)).toEqual([
			{ distance: 7000, duration: 2289, avg_hr: 135, pace: 327 }
		]);
		const stored = await segmentRows(workoutId);
		expect(stored.map((s) => s.position)).toEqual(Array.from({ length: 14 }, (_, i) => i + 1));
		for (const s of stored) {
			expect(s.pace, `segment ${s.position}'s pace`).toBeCloseTo(
				s.duration! / (s.distance! / 1000),
				2
			);
		}
		// Only the warm-up was given a heart rate: a blank one is stored as null.
		expect(stored.map((s) => s.avg_hr)).toEqual([135, ...Array.from({ length: 13 }, () => null)]);
	});

	test('pace in min/mi for a profile in miles, and the distance stored in metres', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, { ...kit, units: { ...kit.units, distance: 'mi' } });
		await open(page);
		await page.getByTestId('run-xl').click();
		await type(stepper(page, 'distance'), '1');
		await type(stepper(page, 'time'), '10:00');
		await expect(sheet(page).getByTestId('segment-pace')).toHaveText('10:00 per mi');
		await expect(useButton(page)).toHaveText('Use 1 mi in 10:00');
		await useButton(page).click();
		await expect(sheet(page)).toBeHidden();

		await expect(heading(page)).toHaveText('Interval 1 of 6');
		await expectFigure(page.getByTestId('run-xl'), '0.25', 'mi');
		await expectFigure(page.getByTestId('run-m'), '6:02 to 6:26', 'per mi');

		await synced(page);
		const [warmUp] = await segmentRows(workoutId);
		expect(warmUp!.distance).toBeCloseTo(1609.344, 3);
		expect(warmUp!.pace).toBeCloseTo(600 / 1.609344, 2);
	});

	test('interval 3 corrected after it synced: the new value once, and one audit row for it', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, kit);
		const kinds = ['warm_up', 'interval', 'recovery', 'interval', 'recovery', 'interval'] as const;
		const created = kinds.map((kind, i) =>
			segmentOf(workoutId, {
				...SEGMENT,
				position: i + 1,
				kind,
				...(kind === 'interval'
					? { distanceMetres: 400, durationSeconds: 90 }
					: { durationSeconds: kind === 'warm_up' ? 600 : 90 })
			})
		);
		for (const m of created) await injectMutation(page, m);
		await open(page);
		await synced(page);

		await openSegments(page);
		await rowNamed(page, 'Interval 3').click();
		await expect(sheet(page)).toBeVisible();
		await expect(stepper(page, 'time')).toHaveValue('1:30');
		await type(stepper(page, 'time'), '1:35');
		await expect(useButton(page)).toHaveText('Use 400 m in 1:35');
		await useButton(page).click();
		await expect(sheet(page)).toBeHidden();
		await expect(rowNamed(page, 'Interval 3').locator('.trailing')).toHaveText('1:35');

		await synced(page);
		const third = (await segmentRows(workoutId)).filter((s) => s.id === created[5]!.id);
		expect(third).toEqual([expect.objectContaining({ duration: 95, pace: 237.5 })]);
		const audits = await query(
			`select 1 from training_audit where table_name = 'run_record_segments' and row_id = $1`,
			[third[0]!.row]
		);
		expect(audits).toHaveLength(1);
	});

	test('a refused segment: Fix opens it with the server’s error, and the corrected value lands once', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, kit);
		await open(page);
		await synced(page);
		const bad = segmentOf(workoutId, {
			...SEGMENT,
			position: 1,
			kind: 'warm_up',
			durationSeconds: 0
		});
		await injectMutation(page, bad);

		await expect(pill(page)).toHaveText('1 needs attention');
		await pill(page).click();
		const issue = page.getByTestId('sync-sheet').getByTestId('sync-issue');
		// The change and why are the dialog's sentence (v2/12c).
		await expect(page.getByTestId('sync-sheet')).toHaveAccessibleDescription(
			/^Run segment 1\. .*Time: Up to a day/
		);
		await issue.getByTestId('fix-change').click();

		const fix = page.getByTestId('run-fix');
		await expect(fix.getByTestId('fix-reason')).toHaveText('Not sent. Time: Up to a day.');
		await expect(fix.getByTestId('save-fix')).toHaveText('Save and send');
		await audit(page, 'the Fix editor');
		await type(fix.getByTestId('segment-time').getByRole('spinbutton'), '10:00');
		await fix.getByTestId('save-fix').click();

		await synced(page);
		await expect(pill(page)).toHaveText('Saved');
		expect(await segmentRows(workoutId)).toEqual([
			expect.objectContaining({ id: bad.id, duration: 600 })
		]);
		// The run's totals follow the fixed segment.
		expect(await runRow(workoutId)).toEqual([expect.objectContaining({ duration: 600 })]);
		await page.reload();
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		// The warm-up is logged: its screen reads the time it was kept to.
		await expectFigure(page.getByTestId('run-xl'), '10:00', null);
	});

	test('at 150 % text the segment on screen still fits: nothing scrolls sideways', async ({
		page
	}) => {
		await seedWorkout(page, kit);
		await open(page);
		const larger = () => page.evaluate(() => (document.documentElement.style.fontSize = '150%'));
		const normal = () => page.evaluate(() => (document.documentElement.style.fontSize = ''));
		const fits = async (locator: Locator) => {
			const box = await boxOf(locator);
			expect(box.x, `${locator} starts inside the window`).toBeGreaterThanOrEqual(0);
			expect(box.x + box.width, `${locator} ends inside the window`).toBeLessThanOrEqual(
				page.viewportSize()!.width
			);
		};

		await larger();
		await expect(heading(page)).toHaveText('Warm-up');
		await expectNoSideScroll(page);
		await fits(entry(page).getByTestId('run-xl'));
		await fits(entry(page).getByTestId('log-segment'));

		await normal();
		await logSegment(page, {});
		await expect(heading(page)).toHaveText('Interval 1 of 6');
		await larger();
		await expectNoSideScroll(page);
		await fits(entry(page).getByTestId('run-xl'));
		await fits(entry(page).getByTestId('log-segment'));

		await normal();
		await logSegment(page, {});
		await expect(recovery(page)).toBeVisible();
		await larger();
		await expectNoSideScroll(page);
		await fits(recovery(page).getByTestId('rest-time'));
		await fits(startNext(page));
	});

	test('a run’s workout opened at /workout lands on /workout/run', async ({ page }) => {
		await seedWorkout(page, kit);
		await page.goto('/workout');
		await expect(page).toHaveURL(/\/workout\/run$/);
		await expect(heading(page)).toHaveText('Warm-up');
	});

	test('What happened? on a run: skip an interval, skip to the cool-down', async ({ page }) => {
		test.setTimeout(120_000);
		await seedWorkout(page, kit);
		await open(page);
		await logSegment(page, {});
		await expect(heading(page)).toHaveText('Interval 1 of 6');
		await logSegment(page, {});
		await startNext(page).click();
		await expect(heading(page)).toHaveText('Interval 2 of 6');

		await page.getByTestId('run-more').click();
		const happened = page.getByRole('dialog', { name: 'What happened?', exact: true });
		await expect(happened).toBeVisible();
		await expect(happened.locator('.rows > *')).toHaveText([
			/^\s*I ran it differently\s*$/,
			/^\s*Skip this interval\s*$/,
			/^\s*Skip to the cool-down\s*$/,
			/^\s*Swap to a zone 2 bike\s*$/,
			/^\s*Something hurts\s*$/,
			/^\s*Ask the coach/
		]);

		// Skip this interval: the next segment to log is recovery 2, whose rest starts on arrival.
		await happened.getByTestId('session-action-skip').click();
		await expect(happened).toBeHidden();
		await expect(recovery(page)).toBeVisible();
		await expect(recoveryHeading(page)).toHaveText('Recovery, walk or jog');
		await expect(recovery(page).getByTestId('rest-time')).toHaveText(/^\s*1:(30|29|28)\s*$/);
		// The recovery is a rest, and the clock's sheet holds it: Pause the recovery, then Resume it.
		let clock = await openClock(page);
		await expect(clock.getByTestId('menu-rest-pause')).toHaveText('Pause the recovery');
		await clock.getByTestId('menu-rest-pause').click();
		await expect(clock).toBeHidden();
		await expect(recovery(page)).toHaveAttribute('data-phase', 'paused');
		clock = await openClock(page);
		await expect(clock.getByTestId('menu-rest-pause')).toHaveText('Resume the recovery');
		await clock.getByTestId('menu-rest-pause').click();
		await expect(recovery(page)).toHaveAttribute('data-phase', 'running');
		await startNext(page).click();
		await expect(heading(page)).toHaveText('Interval 3 of 6');
		// Start moved the focus to the next segment's Done: it is never left on the page.
		await expect(entry(page).getByTestId('log-segment')).toBeFocused();

		await page.getByTestId('run-more').click();
		await happened.getByTestId('session-action-cool-down').click();
		await expect(happened).toBeHidden();
		await expect(heading(page)).toHaveText('Cool-down');
		await expectFigure(page.getByTestId('run-xl'), '10:00', null);
		await logSegment(page, { distance: '1.6', time: '10:00' }, 'Use 1.6 km in 10:00');

		// Nothing planned after it is left to log: Done counts what was skipped, interval 2 and
		// positions 6 to 13.
		const done = page.getByTestId('finish-sheet');
		await expect(done).toBeVisible();
		await expect(done.getByTestId('finish-sentence')).toHaveText(
			'9 planned segments are still open. Finishing leaves them not done.'
		);
		await page.getByTestId('keep-going').click();
		await expect(done).toBeHidden();
		await expect(heading(page)).toHaveText('Cool-down');
		await expect(page.getByTestId('run-hint')).toHaveText('Logged. Tap a number to change it.');
		await entry(page).getByTestId('log-segment').click();
		await expect(heading(page)).toHaveText('Interval 2 of 6');
	});

	test('the entry sheet opens with the time the app kept: Use logs it, and none of it falls into the next segment', async ({
		page
	}) => {
		// Started 12 minutes ago: the warm-up has kept 12 minutes, not the 10:00 the plan asks for.
		const workoutId = await seedWorkout(page, kit);
		await open(page);
		await entry(page).getByTestId('run-xl').click();
		await expect(stepper(page, 'time')).toHaveValue(/^12:\d\d$/);
		await expect(useButton(page)).toHaveText(/^\s*Use 12:\d\d\s*$/);
		await useButton(page).click();
		await expect(sheet(page)).toBeHidden();
		// What was kept went with the warm-up: the first interval starts from nothing, not from 2 minutes.
		await expect(heading(page)).toHaveText('Interval 1 of 6');
		await expect(page.getByTestId('run-hint')).toHaveText(/^\s*0:\d\d so far\s*$/);

		await synced(page);
		const [warmUp] = await segmentRows(workoutId);
		expect(warmUp!.duration).toBeGreaterThanOrEqual(720);
		expect(warmUp!.duration).toBeLessThan(780);
	});

	test('a key held on Done logs one segment: its repeats press nothing, and a fresh Enter does', async ({
		page
	}) => {
		const workoutId = await seedWorkout(page, kit, { startedMinutesAgo: 0 });
		await open(page);
		// The menu's button is there once the page can tell a held key from a press.
		await expect(page.getByTestId('workout-menu-button')).toBeVisible();
		await entry(page).getByTestId('log-segment').focus();
		await page.keyboard.down('Enter');
		await expect(heading(page)).toHaveText('Interval 1 of 6');
		// The focus has moved to the next Done, where the key, still down, repeats.
		await expect(entry(page).getByTestId('log-segment')).toBeFocused();
		await page.keyboard.down('Enter');
		await page.keyboard.down('Enter');
		await page.keyboard.up('Enter');
		await expect(heading(page)).toHaveText('Interval 1 of 6');
		await synced(page);
		expect(await segmentRows(workoutId)).toHaveLength(1);

		// A second press of its own is deliberate: keys never wait.
		await page.keyboard.press('Enter');
		await expect(recovery(page)).toBeVisible();
		await synced(page);
		expect(await segmentRows(workoutId)).toHaveLength(2);
	});

	test('a double tap on the last Done opens Done once: the second tap does not Finish', async ({
		page
	}) => {
		// A run of one planned segment, so its Done is the last.
		const workoutId = await seedWorkout(page, {
			...kit,
			run: { segments: kit.run.segments.slice(0, 1) }
		});
		await open(page);
		await expect(page.getByTestId('workout-menu-button')).toBeVisible();
		// Once through, so the screen is loaded and draws the instant Done is asked for.
		await entry(page).getByTestId('log-segment').click();
		const done = page.getByTestId('finish-sheet');
		await expect(done).toBeVisible();
		await page.getByTestId('keep-going').click();
		await expect(done).toBeHidden();
		await expect(page.getByTestId('run-hint')).toHaveText('Logged. Tap a number to change it.');

		await entry(page).getByTestId('log-segment').dblclick();
		await expect(done).toBeVisible();
		await expect(done.getByTestId('finish-done')).toBeVisible();
		// The second tap landed on nothing: it picked no effort either, where the scale was drawn.
		await expect(done.getByRole('radio', { checked: true })).toHaveCount(0);
		await synced(page);
		const status = () =>
			query<{ status: string }>('select status from workouts where client_id = $1', [workoutId]);
		expect(await status()).toEqual([{ status: 'in_progress' }]);
		await expect(done).toBeVisible();
	});

	test('Add a segment and a segment of your own: Done asks for the distance, and it logs like any other', async ({
		page
	}) => {
		const workoutId = await seedWorkout(
			page,
			{ ...kit, run: { segments: [] } },
			{ startedMinutesAgo: 0 }
		);
		await open(page);
		await expect(heading(page)).toHaveText('Easy');
		await expect(page.getByTestId('run-hint')).toHaveText('Done asks for the distance.');

		// Done opens the sheet for the distance, the kept time already in the time.
		await entry(page).getByTestId('log-segment').click();
		await expect(sheet(page)).toBeVisible();
		await expect(stepper(page, 'distance')).toBeFocused();
		await type(stepper(page, 'distance'), '5');
		await type(stepper(page, 'time'), '30:00');
		await expect(useButton(page)).toHaveText('Use 5 km in 30:00');
		await useButton(page).click();
		await expect(sheet(page)).toBeHidden();

		// Nothing is left to log: Done opens; back, the segment reads as logged.
		await expect(page.getByTestId('finish-sheet')).toBeVisible();
		await page.getByTestId('keep-going').click();
		await expect(page.getByTestId('run-hint')).toHaveText('Logged. Tap a number to change it.');

		// Segments → Add a segment: the eight kinds, the sheet audited, Tempo picked.
		await openSegments(page);
		await page.getByTestId('add-segment').click();
		const kinds = page.getByTestId('add-segment-sheet');
		await expect(kinds).toBeVisible();
		await expect(kinds.getByTestId('add-segment-kind')).toHaveCount(8);
		await audit(page, 'Add a segment');
		await kinds.getByTestId('add-segment-kind').filter({ hasText: 'Tempo' }).click();
		await expect(kinds).toBeHidden();
		await expect(segments(page)).toBeHidden();
		await expect(heading(page)).toHaveText('Tempo');
		await expect(page.getByTestId('run-hint')).toHaveText('Done asks for the distance.');

		await entry(page).getByTestId('log-segment').click();
		await type(stepper(page, 'distance'), '1');
		await type(stepper(page, 'time'), '6:00');
		await expect(useButton(page)).toHaveText('Use 1 km in 6:00');
		await useButton(page).click();
		await expect(sheet(page)).toBeHidden();

		await synced(page);
		expect(await segmentRows(workoutId)).toEqual([
			expect.objectContaining({ position: 1, distance: 5000, duration: 1800 }),
			expect.objectContaining({ position: 2, distance: 1000, duration: 360 })
		]);
	});
});

test.describe('a run logged offline', () => {
	// Playwright emulates offline for service-worker traffic only in Chromium.
	test.skip(({ browserName }) => browserName !== 'chromium', 'offline emulation is Chromium-only');

	test('syncs once back online, and an offline reload restores it from the precache', async ({
		page,
		context
	}) => {
		await page.goto('/workout/run');
		await page.waitForFunction(() => navigator.serviceWorker.controller !== null, null, {
			timeout: 15_000
		});
		const workoutId = await seedWorkout(page, kit);
		await open(page);
		await synced(page);

		await context.setOffline(true);
		await page.waitForFunction(() => !navigator.onLine);
		await logSegment(page, { distance: '1.8', time: '10:00' });
		await expect(pill(page)).toHaveText('Offline, 2 waiting');

		await page.goto('/workout/run');
		await expect(page.locator('main#main[data-ready]')).toBeAttached();
		// The warm-up is logged: the run is at its first interval.
		await expect(heading(page)).toHaveText('Interval 1 of 6');
		await openSegments(page);
		await expect(rowNamed(page, 'Warm-up').locator('.trailing')).toHaveText('10:00');

		await context.setOffline(false);
		await synced(page);
		expect(await segmentRows(workoutId)).toEqual([
			expect.objectContaining({ position: 1, distance: 1800, duration: 600 })
		]);
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('the segment is the centred 390 px column; Segments and the sheet by keyboard', async ({
		page
	}, testInfo) => {
		await seedWorkout(page, kit);
		await open(page);
		await logSegment(page, {});
		await expect(heading(page)).toHaveText('Interval 1 of 6');
		// Use closed the sheet over a screen it replaced: the focus is on the new Done.
		await expect(entry(page).getByTestId('log-segment')).toBeFocused();

		// The column: 390 px, centred across the layout (x 525 to 915 in a 1440 px window; the scrollbar's
		// gutter is not the window's), and down the room under the top line (Paper 13 "Run segment"):
		// Done at y 559.5 to 631.5.
		await expectFocusColumn(page, entry(page));
		const column = await boxOf(entry(page));
		expect(
			Math.abs(column.x - ((await layoutWidth(page)) - 390) / 2),
			'the column starts at the centre less half its width'
		).toBeLessThanOrEqual(1);
		expect(Math.abs(column.width - 390), 'the column is 390 px wide').toBeLessThanOrEqual(1);
		const done = await boxOf(entry(page).getByTestId('log-segment'));
		expect(Math.abs(done.y - 559.5), `Done is ${done.y}px down, not 559.5`).toBeLessThanOrEqual(1);
		expect(Math.abs(done.height - 72), 'Done is 72 px tall').toBeLessThanOrEqual(1);
		const line = await boxOf(page.getByTestId('workout-header'));
		expect(Math.abs(line.y + line.height - 84), 'the top line ends at y 84').toBeLessThanOrEqual(1);
		// The ×'s glyph 48 px in, its 44 px target 40 px down (v2/10e), as on the strength screens.
		const close = page.getByTestId('workout-menu-button');
		const [target, glyph] = [await boxOf(close), await boxOf(close.locator('svg'))];
		expect(Math.abs(glyph.x - 48), 'the × glyph is 48 px in').toBeLessThanOrEqual(1);
		expect(Math.abs(target.y - 40), 'the × is 40 px down').toBeLessThanOrEqual(1);
		await captureScreen(page, testInfo, 'desktop-workout-run');
		for (const width of [...DESKTOP_WIDTHS, BELOW_DESKTOP_WIDTH]) {
			await page.setViewportSize({ width, height: 900 });
			await expectNoSideScroll(page);
		}
		// Below 1024 px the Shell draws its readable column (40 rem), centred; the segment fills that
		// column and Done sits 28 px inside its sides. (Spec 19.2 item 8 says "fills the width": an
		// owner question in known-issues.) The column is measured as drawn, not against the window.
		const col = await boxOf(entry(page));
		const narrow = await boxOf(entry(page).getByTestId('log-segment'));
		expect(
			Math.abs(col.x + col.width / 2 - (await layoutWidth(page)) / 2),
			'the column is centred across the layout'
		).toBeLessThanOrEqual(2);
		expect(
			Math.abs(narrow.x - (col.x + 28)),
			'Done starts 28 px inside the column'
		).toBeLessThanOrEqual(1);
		expect(
			Math.abs(narrow.width - (col.width - 56)),
			'and ends 28 px from its side'
		).toBeLessThanOrEqual(1);
		await page.setViewportSize(DESKTOP.viewport);

		// Segments and its way back by keyboard: Tab reaches the label, Enter opens it, the top
		// line's link names the interval it came from, and Escape returns.
		const label = entry(page).getByTestId('run-label');
		const focused = () => label.evaluate((el) => el === document.activeElement);
		await page.getByTestId('workout-clock').focus();
		for (let tabs = 0; tabs < 8 && !(await focused()); tabs++) await page.keyboard.press('Tab');
		await expect(label).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(segments(page)).toBeVisible();
		await expect(page.getByTestId('keep-going')).toHaveText(/^\s*Interval 1\s*$/);
		await page.keyboard.press('Escape');
		await expect(segments(page)).toBeHidden();
		await expect(entry(page)).toBeVisible();
		await expect(label).toBeFocused();

		// Tab to the big number, Enter: the sheet, a 480 px dialog, the focus in Distance.
		await page.keyboard.press('Tab');
		await expect(entry(page).getByTestId('run-dashes')).toBeFocused();
		await page.keyboard.press('Tab');
		await expect(entry(page).getByTestId('run-xl')).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(sheet(page)).toBeVisible();
		await expect(stepper(page, 'distance')).toBeFocused();
		// The sheet's own panel, the first: a pick-one row's sheet (SheetRow) nests inside its body.
		const panel = sheet(page).locator('.sheet').first();
		await expect.poll(() => panel.evaluate((el) => el.getAnimations().length)).toBe(0);
		const dialog = await boxOf(panel);
		expect(Math.abs(dialog.width - 480), `the sheet is ${dialog.width}px wide`).toBeLessThanOrEqual(
			1
		);
		expect(
			Math.abs(dialog.x + dialog.width / 2 - (await layoutWidth(page)) / 2),
			'centred across'
		).toBeLessThanOrEqual(2);
		await page.keyboard.press('Escape');
		await expect(sheet(page)).toBeHidden();

		// The recovery: its Start where Paper puts it, y 616.5 to 676.5.
		await logSegment(page, {});
		await expect(recovery(page)).toBeVisible();
		await expect(startNext(page)).toBeFocused();
		await expectFocusColumn(page, recovery(page));
		const start = await boxOf(startNext(page));
		expect(Math.abs(start.y - 616.5), `Start is ${start.y}px down, not 616.5`).toBeLessThanOrEqual(
			1
		);
		expect(Math.abs(start.height - 60), 'Start is 60 px tall').toBeLessThanOrEqual(1);
		await audit(page, 'the recovery on a desktop');
	});
});
