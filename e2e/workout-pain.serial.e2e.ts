/**
 * Something hurts on /workout (PainSheet, opened from What happened?; Fix in fix/pain.ts), against
 * the real server and the server's own kit (startFromKit):
 * - one choice (v2/11h, Paper S7): "Stopping is always fine", a sentence that names the exercise it
 *   goes to, one button, Stop {exercise}, in view as the sheet opens, and a footnote that links
 *   Profile → Injuries; no area, severity, note, gentler options or End the workout here
 * - Stop reads Stopped, moves to the next exercise and stores the report with no area or severity
 * - the sheet's words never suggest carrying on through pain and name no diagnosis
 * - Profile → Injuries opens, and the workout stays on the device
 * - a refused report (a 600-character note) is fixed from the sync sheet and lands once
 * - offline, it waits in the outbox and syncs once
 * - axe in both themes, and the desktop dialog with its keyboard and hover.
 * Serial: programs, workouts and the profile are the one owner's.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { KitExercise, StrengthKit } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { DESKTOP, expectNoSideScroll } from './desktop';
import { PROGRAM_TZ } from './program-support';
import { captureScreen, query, resetTrainingProfile } from './support';
import {
	afterDone,
	enterNumbers,
	exerciseName,
	goToExercise,
	openAllExercises,
	injectMutation,
	readOutbox,
	readWorkout
} from './workout-support';
import { startFromKit } from './workout-start-support';

test.use({ timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

/** What the pain copy must never say, and the words that name a diagnosis (copy.test.ts). */
const PUSH_THROUGH =
	/push (through|on)|work through|power through|tough it out|keep going|no pain,? no gain|ignore (the )?pain|shake it off/i;
const DIAGNOSIS = /diagnos|tendin|tear|sprain|strain|fracture|impinge/i;

const main = (page: Page) => page.getByTestId('workout-main');
/** The set screen (v2/10d), named by its exercise. */
const setScreen = (page: Page) => main(page).getByTestId('set-logger');
const heading = exerciseName;
const pain = (page: Page) => page.getByTestId('pain-sheet');
/** Fix's details: where it hurts. */
const area = (page: Page, label: string) =>
	pain(page).getByTestId('pain-area').getByRole('radio', { name: label, exact: true });

const goTo = goToExercise;

/** Opens What happened? from the set screen's "Something went differently", then Something hurts. */
async function hurts(page: Page) {
	await setScreen(page).getByTestId('set-more').click();
	await page.getByTestId('what-happened').getByTestId('happened-pain').click();
	await expect(pain(page)).toBeVisible();
	await expect(pain(page).getByTestId('pain-stop')).toBeVisible();
}

const toggle = (page: Page) => pain(page).getByTestId('pain-details-toggle');

const entry = (kit: unknown, key: string): KitExercise =>
	(kit as StrengthKit).exercises.find((e) => e.exercise.key === key)!;

const reports = (workoutId: string) =>
	query<{
		id: string;
		area: string | null;
		severity: string | null;
		action: string;
		note: string | null;
		exercise: string;
		substitution: string | null;
	}>(
		`select p.id, p.body_area as area, p.severity, p.action, p.note, x.key as exercise,
		        p.substitution_client_id as substitution
		   from pain_reports p
		   join workouts w on w.id = p.workout_id
		   join exercises x on x.id = p.exercise_id
		  where w.client_id = $1 and p.deleted_at is null`,
		[workoutId]
	);

const synced = (page: Page) => expect.poll(() => readOutbox(page), { timeout: 15_000 }).toEqual([]);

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

test.describe('reach mid-set', () => {
	test('one choice: Stop, its sentence names the next exercise, the footnote links Profile', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await hurts(page);
		// A dialog named by what it says first, with Stop in view as it opens.
		await expect(page.getByRole('dialog', { name: 'Stopping is always fine' })).toBeVisible();
		const stop = pain(page).getByTestId('pain-stop');
		await expect(stop).toBeInViewport();
		await expect(stop).toHaveText('Stop leg press');
		await expect(pain(page).getByTestId('pain-stop-sentence')).toHaveText(
			'I’ll mark the rest of leg press as skipped and take you to Romanian deadlift.'
		);
		// Nothing else to choose: no details, area, severity or note, no gentler options, no End.
		for (const gone of [
			'pain-details-toggle',
			'pain-area',
			'pain-severity',
			'pain-note',
			'pain-end',
			'pain-gentler-heading',
			'alternative'
		]) {
			await expect(pain(page).getByTestId(gone), gone).toHaveCount(0);
		}
		// Close and Stop: no other button.
		await expect(pain(page).getByRole('button')).toHaveCount(2);
		// The footnote: a lasting problem to Profile, sharp or lasting pain to a professional.
		const care = pain(page).getByTestId('pain-care');
		await expect(care).toHaveText(
			'If it keeps coming back, add it to your injuries in Profile later and I’ll plan around it. If it is sharp or it lasts, see a doctor or physio.'
		);
		const link = pain(page).getByTestId('pain-injuries');
		await expect(link).toHaveText('add it to your injuries in Profile');
		await expect(link).toHaveAttribute('href', /\/profile\/injuries$/);
	});

	test('from the last exercise the sentence goes back to the first one with sets left', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		await goTo(page, 'Plank');
		await hurts(page);
		await expect(pain(page).getByTestId('pain-stop-sentence')).toHaveText(
			'I’ll mark the rest of plank as skipped and take you to back squat.'
		);
	});
});

test.describe('stopping', () => {
	test('Stop: the exercise reads Stopped, its sets are skipped, and the report is stored as stopped with no details', async ({
		page,
		request
	}) => {
		const { workoutId } = await startFromKit(page, request);
		await goTo(page, 'Romanian deadlift');
		await hurts(page);
		await pain(page).getByTestId('pain-stop').click();
		await expect(pain(page)).toBeHidden();
		await expect(heading(page)).not.toHaveText('Romanian deadlift');
		await goTo(page, 'Romanian deadlift');
		await expect(main(page).getByTestId('exercise-state').getByTestId('exercise-done')).toHaveText(
			'Stopped'
		);
		await synced(page);

		expect(await reports(workoutId)).toEqual([
			{
				id: expect.any(String),
				area: null,
				severity: null,
				action: 'stopped',
				note: null,
				exercise: 'romanian_deadlift',
				substitution: null
			}
		]);
		const sets = await query<{ skipped: boolean }>(
			`select r.is_skipped as skipped
			   from set_records r
			   join workouts w on w.id = r.workout_id
			   join exercises x on x.id = r.exercise_id
			  where w.client_id = $1 and x.key = 'romanian_deadlift'`,
			[workoutId]
		);
		expect(sets.length).toBeGreaterThan(0);
		expect(sets.every((s) => s.skipped)).toBe(true);
	});

	test('Stop from the sentence’s own exercise goes to the exercise it named, and All exercises says Stopped', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await hurts(page);
		await pain(page).getByTestId('pain-stop').click();
		await expect(pain(page)).toBeHidden();
		await expect(heading(page)).toHaveText(/Romanian deadlift\s*$/);
		const list = await openAllExercises(page);
		await expect(
			list.getByTestId('exercise-row').filter({
				has: page.getByTestId('exercise-row-name').getByText('Leg press', { exact: true })
			})
		).toHaveText(/Stopped/);
	});

	test('an exercise with every set done has nothing left to skip: the sentence says so, and a double tap stops it once', async ({
		page,
		request
	}) => {
		const { workoutId } = await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await enterNumbers(page, { load: '100' });
		// Leg press has three planned sets: log them all, the flow moves on after the last.
		for (let set = 0; set < 3; set += 1) {
			await setScreen(page).getByTestId('complete-set').click();
			await afterDone(page);
		}
		await goTo(page, 'Leg press');
		await expect(main(page).getByTestId('exercise-state').getByTestId('exercise-done')).toHaveText(
			'All 3 sets done'
		);
		// An extra set has no What happened?, so its exercise sheet offers Something hurts.
		await main(page).getByTestId('exercise-state').getByTestId('add-set').click();
		await setScreen(page).getByTestId('exercise-line').click();
		await page.getByTestId('exercise-actions-sheet').getByTestId('action-pain').click();
		await expect(pain(page)).toBeVisible();
		// Nothing to mark as skipped: the sentence names the exercise and where Stop goes.
		await expect(pain(page).getByTestId('pain-stop-sentence')).toHaveText(
			/^\s*Nothing is left to skip in .+\. I’ll take you to .+\.\s*$/
		);
		// A second tap on Stop, before the sheet has closed, sends nothing more.
		await pain(page).getByTestId('pain-stop').dblclick();
		await expect(pain(page)).toBeHidden();
		await synced(page);
		expect(await reports(workoutId)).toHaveLength(1);
	});

	test('offline: the report waits on the device and syncs once', async ({
		page,
		context,
		request
	}) => {
		const { workoutId } = await startFromKit(page, request);
		await goTo(page, 'Leg press');
		// The sheet's code is loaded online; a device offline from the start has it precached.
		await hurts(page);
		await context.setOffline(true);
		await pain(page).getByTestId('pain-stop').click();
		await expect(pain(page)).toBeHidden();
		await expect
			.poll(async () => (await readOutbox(page)).map((e) => e.envelope.type))
			.toEqual(['exercise.skip', 'pain.report']);

		await context.setOffline(false);
		await synced(page);
		const rows = await reports(workoutId);
		expect(rows.map((r) => [r.area, r.action])).toEqual([[null, 'stopped']]);
	});
});

test.describe('the words and the way out', () => {
	test('never suggests carrying on through pain, names no diagnosis, and offers Stop', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await hurts(page);
		const text = await pain(page).innerText();
		expect(text).toContain('Stop');
		expect(text).toContain('If it is sharp or it lasts, see a doctor or physio.');
		expect(text.match(PUSH_THROUGH)).toBeNull();
		expect(text.match(DIAGNOSIS)).toBeNull();
	});

	test('Profile → Injuries opens, and the workout is still on the device afterwards', async ({
		page,
		request
	}) => {
		const { workoutId } = await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await hurts(page);
		await pain(page).getByTestId('pain-injuries').click();
		await expect(page).toHaveURL(/\/profile\/injuries$/);
		expect(await readWorkout(page, workoutId)).toMatchObject({
			id: workoutId,
			status: 'in_progress'
		});
		await page.goBack();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(setScreen(page)).toBeVisible();
	});

	test('a refused report: Fix reopens the sheet with why, and the corrected one lands once', async ({
		page,
		request
	}) => {
		const { workoutId, kit } = await startFromKit(page, request);
		const legPress = entry(kit, 'leg_press');
		const refused = createMutation('pain.report', {
			workoutId,
			at: new Date().toISOString(),
			payload: {
				position: legPress.position,
				plannedLineage: legPress.plannedLineage,
				exerciseId: legPress.exercise.id,
				area: 'knee',
				severity: 'mild',
				action: 'stopped',
				substitutionId: null,
				note: 'x'.repeat(600)
			}
		});
		await injectMutation(page, refused);
		const pill = page.getByTestId('sync-pill');
		await expect(pill).toHaveText('1 needs attention', { timeout: 15_000 });
		await pill.click();
		const issue = page.getByTestId('sync-sheet').getByTestId('sync-issue');
		await expect(issue.getByTestId('fix-change')).toHaveText('Fix it');
		await issue.getByTestId('fix-change').click();

		await expect(pain(page)).toBeVisible();
		await expect(pain(page).getByTestId('pain-error')).toBeVisible();
		await expect(pain(page).getByTestId('pain-error')).toContainText('Not sent. ');
		// The details are the point of Fix: unfolded, with no choices and no fold.
		await expect(toggle(page)).toHaveCount(0);
		await expect(area(page, 'Knee')).toBeChecked();
		const note = pain(page).getByTestId('pain-note');
		await expect(note).toHaveValue('x'.repeat(600));
		await expect(pain(page).getByTestId('pain-stop')).toHaveCount(0);
		await note.fill('Sharp on the way down');
		await pain(page).getByTestId('pain-save').click();
		await synced(page);
		expect(await reports(workoutId)).toEqual([
			expect.objectContaining({
				id: refused.id,
				area: 'knee',
				severity: 'mild',
				action: 'stopped',
				note: 'Sharp on the way down'
			})
		]);
	});

	test('the sheet passes axe in dark and light', async ({ page, request }) => {
		await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await hurts(page);
		await audit(page, 'the pain sheet');
	});
});

test.describe('desktop', () => {
	test.use(DESKTOP);

	test('the sheet is a dialog: Stop and the Profile link by keyboard, with hover and focus states', async ({
		page,
		request
	}, testInfo) => {
		await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await hurts(page);
		await expect(page.getByRole('dialog', { name: 'Stopping is always fine' })).toBeVisible();
		await page.waitForFunction(() =>
			document
				.getAnimations()
				.every(
					(a) => a.playState !== 'running' || a.effect?.getComputedTiming().endTime === Infinity
				)
		);
		const box = await pain(page).locator('.sheet').boundingBox();
		expect(box!.width, 'the 480 px dialog').toBeCloseTo(480, 0);

		// Tab reaches Stop, then the Profile link, each with a focus ring.
		const stop = pain(page).getByTestId('pain-stop');
		const link = pain(page).getByTestId('pain-injuries');
		for (let i = 0; i < 10 && !(await stop.evaluate((el) => el === document.activeElement)); i++) {
			await page.keyboard.press('Tab');
		}
		await expect(stop).toBeFocused();
		await expect(stop).toHaveCSS('outline-style', 'solid');
		await page.keyboard.press('Tab');
		await expect(link).toBeFocused();
		expect(await link.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		expect(await link.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');

		// Hover strengthens Stop's background and the link's colour.
		await page.mouse.move(5, 5);
		const fill = () => stop.evaluate((el) => getComputedStyle(el).backgroundColor);
		const before = await fill();
		await stop.hover();
		await expect.poll(fill).not.toBe(before);
		const colour = () => link.evaluate((el) => getComputedStyle(el).color);
		await page.mouse.move(5, 5);
		const resting = await colour();
		await link.hover();
		await expect.poll(colour).not.toBe(resting);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-pain-desktop');
	});
});
