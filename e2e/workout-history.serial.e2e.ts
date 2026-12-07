/**
 * Workout History (src/routes/(app)/progress/workouts/[[id]]): every completed workout newest
 * first, 20 at a time, each opening its detail as rows: what was done and how it went, one
 * sentence, what happened and the note; and under Every set and number, closed, every set with its
 * RPE and its skipped, extra and missed marks, the best e1RM labelled estimated, substitutions,
 * pain notes, a run's segments and a session's metrics. The list is one line a session, grouped
 * by week (then month); finished
 * workouts this device has not synced yet sit on top as 'Waiting to send'. Empty, not-found,
 * failed-load and offline states are designed. At 1440 × 900 the list sits beside the selected
 * workout's detail on the same route.
 *
 * Workouts are seeded through the real sync API with the page's request context (its cookie and
 * Origin), as a device would send them. Serial: workouts are the one owner's, and every test
 * starts from none (resetTrainingProfile truncates them).
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { DB_NAME, STORES } from '../src/lib/client/workout/names';
import type {
	LoggedSet,
	Mutation,
	MutationInput,
	MutationType,
	StartKit,
	StrengthKit,
	SyncResponse
} from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { DESKTOP, DESKTOP_WIDTHS, expectNoSideScroll } from './desktop';
import {
	captureScreen,
	gotoHydrated,
	resetTrainingProfile,
	SAME_ORIGIN,
	trackConsoleErrors
} from './support';
import { type WorkoutDayKits } from '../tests/fixtures/workout-day';
import { seedWorkout, workoutDay } from './workout-support';

const HISTORY = '/progress/workouts';
const DAY = 24 * 60 * 60 * 1000;

let kits: WorkoutDayKits;
test.beforeAll(async () => {
	kits = await workoutDay();
});
test.beforeEach(async () => {
	await resetTrainingProfile();
});

/** Ad hoc: the fixture's planned sessions are not in this database. */
const adHoc = <K extends StartKit>(kit: K): K => ({
	...kit,
	plannedSessionId: null,
	plannedLineage: null,
	programId: null
});

/** A workout's mutations, each `at` a minute after the one before, from `startedAt`. */
function workout(kit: StartKit, startedAt: number) {
	const workoutId = crypto.randomUUID();
	let at = startedAt;
	const mutations: Mutation[] = [];
	const add = <T extends MutationType>(
		type: T,
		input: Omit<MutationInput<T>, 'workoutId' | 'at'>
	) => {
		mutations.push(
			createMutation(type, {
				workoutId,
				at: new Date(at).toISOString(),
				...input
			} as MutationInput<T>)
		);
		at += 60_000;
	};
	const { kind, title, sessionType, discipline } = kit;
	add('workout.start', {
		payload: {
			kind,
			title,
			sessionType,
			discipline,
			plannedSessionId: null,
			plannedLineage: null,
			programId: null
		}
	});
	return { workoutId, mutations, add };
}

/** Sends mutations through the real sync endpoint, 20 at a time; every one must apply. */
async function sync(page: Page, mutations: Mutation[]) {
	for (let i = 0; i < mutations.length; i += 20) {
		const batch = mutations.slice(i, i + 20);
		const response = await page.request.post('/api/workouts/sync', {
			headers: SAME_ORIGIN,
			data: { v: 1, mutations: batch }
		});
		expect(response.status()).toBe(200);
		const { results } = (await response.json()) as SyncResponse;
		expect(results.map((r) => `${r.status} ${r.code ?? ''}`.trim())).toEqual(
			batch.map(() => 'applied')
		);
	}
}

const SET: LoggedSet = {
	reps: 5,
	seconds: null,
	metres: null,
	weight: 100,
	assistance: null,
	unit: 'kg',
	rpe: null,
	missedReps: 0,
	isWarmup: false,
	isExtra: false
};

/** A strength workout: a squat warm-up, a set with RPE and a missed rep, a skip and an extra set; a swap; a pain report. */
function strengthWorkout(startedAt: number) {
	const kit = adHoc(kits.strength) as StrengthKit;
	const slot = (key: string) => kit.exercises.find((e) => e.exercise.key === key)!;
	const squat = slot('back_squat');
	const press = slot('leg_press');
	const rdl = slot('romanian_deadlift');
	const w = workout(kit, startedAt);
	const at = { position: squat.position, plannedLineage: null, exerciseId: squat.exercise.id };
	w.add('set.log', { payload: { ...at, setIndex: 1, ...SET, weight: 60, isWarmup: true } });
	w.add('set.log', { payload: { ...at, setIndex: 2, ...SET, rpe: 8, missedReps: 1 } });
	w.add('set.skip', { payload: { ...at, setIndex: 3, unit: 'kg' } });
	w.add('set.log', {
		payload: { ...at, setIndex: 4, ...SET, weight: 90, reps: 8, rpe: 9, isExtra: true }
	});
	w.add('exercise.substitute', {
		payload: {
			position: press.position,
			plannedLineage: null,
			fromExerciseId: press.exercise.id,
			toExerciseId: rdl.exercise.id,
			reason: 'equipment_unavailable'
		}
	});
	w.add('set.log', {
		payload: {
			position: press.position,
			plannedLineage: null,
			exerciseId: rdl.exercise.id,
			setIndex: 1,
			...SET,
			weight: 80,
			reps: 8,
			rpe: 7
		}
	});
	w.add('pain.report', {
		payload: {
			...at,
			area: 'knee',
			severity: 'mild',
			action: 'stopped',
			substitutionId: null,
			note: 'Twinge at the bottom'
		}
	});
	w.add('workout.finish', {
		payload: { sessionRpe: 8, durationSeconds: 3000, notes: 'Felt strong' }
	});
	return {
		...w,
		names: { squat: squat.exercise.name, press: press.exercise.name, rdl: rdl.exercise.name }
	};
}

function runWorkout(startedAt: number) {
	const w = workout(adHoc(kits.run), startedAt);
	const none = { avgHr: null, rpe: null };
	w.add('run.segment', {
		payload: { position: 1, kind: 'warm_up', distanceMetres: 1000, durationSeconds: 360, ...none }
	});
	w.add('run.segment', {
		payload: { position: 2, kind: 'interval', distanceMetres: 400, durationSeconds: 96, ...none }
	});
	w.add('run.log', {
		payload: { distanceMetres: 1400, durationSeconds: 456, avgHr: 150, rpe: 8, notes: null }
	});
	w.add('workout.finish', { payload: {} });
	return w;
}

function classWorkout(startedAt: number, title?: string) {
	const w = workout({ ...adHoc(kits.other), ...(title ? { title } : {}) }, startedAt);
	w.add('other.log', {
		payload: {
			kind: 'class',
			durationMinutes: 60,
			rpe: 8,
			metrics: [{ key: 'rounds', label: 'Rounds', unit: null, value: 6 }],
			notes: null
		}
	});
	w.add('workout.finish', { payload: {} });
	return w;
}

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const rows = (page: Page) => page.getByTestId('workout-row');
const detail = (page: Page) => page.getByTestId('workout-detail');
const rowFor = (page: Page, workoutId: string) =>
	page.locator(`[data-testid="workout-row"][href="${HISTORY}/${workoutId}"]`);
/** Every set and number: the disclosure at the foot of a past session, closed until opened. */
const numbers = (page: Page) => detail(page).getByTestId('workout-numbers');
async function openNumbers(page: Page) {
	await numbers(page).locator('summary').click();
	await expect(numbers(page)).toHaveAttribute('open', '');
}

/** Count layout shifts that no input explains (CLS), where the browser reports them. */
async function watchShifts(page: Page) {
	await page.addInitScript(() => {
		const shifts: number[] = [];
		Object.assign(window, { __shifts: shifts });
		if (!PerformanceObserver.supportedEntryTypes.includes('layout-shift')) return;
		new PerformanceObserver((list) => {
			for (const entry of list.getEntries() as (PerformanceEntry & {
				value: number;
				hadRecentInput: boolean;
			})[]) {
				if (!entry.hadRecentInput) shifts.push(entry.value);
			}
		}).observe({ type: 'layout-shift', buffered: true });
	});
}
const shifts = (page: Page) =>
	page.evaluate(() => (window as unknown as { __shifts: number[] }).__shifts);

/**
 * axe on `path` in the dark and the light theme. A state that a reload would clear (a failure
 * routed for the page's own requests) is reached by `open`, run after each theme's load of `path`.
 */
async function auditThemes(page: Page, path: string, open?: () => Promise<void>) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await gotoHydrated(page, path);
		await open?.();
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(400); // entrance transitions settle: contrast on final colours
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe, ${theme}`).toEqual([]);
	}
}

test.describe('with a strength workout, a run and a Muay Thai class synced', () => {
	let strength: ReturnType<typeof strengthWorkout>;
	let run: ReturnType<typeof runWorkout>;
	let thai: ReturnType<typeof classWorkout>;

	test.beforeEach(async ({ page }) => {
		const now = Date.now();
		thai = classWorkout(now - 3 * DAY);
		run = runWorkout(now - 2 * DAY);
		strength = strengthWorkout(now - DAY);
		await sync(page, [...thai.mutations, ...run.mutations, ...strength.mutations]);
	});

	test('Progress links to History, which lists the synced workouts newest first', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		await watchShifts(page);
		await gotoHydrated(page, '/progress');
		await page.getByTestId('workout-history-row').click();
		await expect(heading(page)).toHaveText('History');
		await expect(page).toHaveURL(/\/progress\/workouts$/);

		await expect(rows(page)).toHaveCount(3);
		await expect(rows(page).nth(0)).toHaveAttribute('href', `${HISTORY}/${strength.workoutId}`);
		await expect(rows(page).nth(0)).toContainText(kits.strength.title);
		await expect(rows(page).nth(0)).toContainText('3 sets');
		await expect(rows(page).nth(0)).toContainText('50 min');
		await expect(rows(page).nth(1)).toContainText('1.4 km');
		await expect(rows(page).nth(2)).toContainText(kits.other.title);
		// One line a session: the day word, the title and the length, under its week.
		await expect(page.getByTestId('history-group').getByTestId('workout-row')).toHaveCount(3);
		for (const group of await page.getByTestId('history-group').all()) {
			await expect(group.locator('p.label')).toHaveText(/^\s*(This week|Last week)\s*$/);
		}
		await expect(rows(page).nth(0).locator('.lead')).toHaveText(
			/^\s*(Today|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*$/
		);
		await expect(rows(page).nth(0).locator('.title')).toHaveText(kits.strength.title);
		await expect(rows(page).nth(0).locator('.value')).toHaveText('50 min');
		await expect(rows(page).nth(0).locator('.figure')).toHaveText('3 sets');
		await expect(page.getByTestId('show-older')).toHaveCount(0);
		await expect(page.getByTestId('history-empty')).toHaveCount(0);
		await captureScreen(page, testInfo, 'history-list');

		expect(await shifts(page), 'layout shifts no input explains').toEqual([]);
		expect(errors).toEqual([]);
		await auditThemes(page, HISTORY);
	});

	test('a strength workout shows its rows, what happened and every set under Every set and number', async ({
		page
	}, testInfo) => {
		await watchShifts(page);
		await gotoHydrated(page, HISTORY);
		await rowFor(page, strength.workoutId).click();
		await expect(page).toHaveURL(`${HISTORY}/${strength.workoutId}`);
		const shown = detail(page);
		await expect(shown.getByRole('heading', { name: kits.strength.title })).toBeFocused();

		// What was done, as rows: the sets said as a count (or a range), the heaviest load, one
		// row per exercise done (the leg press had no sets: the squat's two working sets, 5 and 8
		// reps, and the Romanian deadlift in its place).
		await expect(shown.getByTestId('workout-when')).toHaveText(
			/^\s*\w+day \d{1,2} \w+ · 50 min\s*$/
		);
		await expect(
			shown.getByTestId('workout-exercises').getByTestId('exercise-history-open')
		).toHaveText([/^\s*Back squat\s*2 × 5–8\s*100 kg/, /^\s*Romanian deadlift\s*1 × 8\s*80 kg/]);
		await expect(shown.getByTestId('workout-sentence')).toHaveText(
			'Three working sets, off the plan. You said it felt like 8 of 10.'
		);
		// How it went: one row each, a note of the owner's own.
		await expect(shown.getByTestId('happened-swap')).toHaveText(
			/^\s*Swapped\s*Romanian deadlift for leg press\s*$/
		);
		await expect(shown.getByTestId('happened-pain')).toHaveText(/^\s*Pain\s*Knee, mild\s*$/);
		await expect(shown.getByTestId('happened-record')).toHaveCount(0);
		await expect(shown.getByTestId('happened-plan')).toHaveCount(0);
		await expect(shown.getByTestId('workout-notes')).toContainText('Your note');
		await expect(shown.getByTestId('workout-notes')).toContainText('Felt strong');
		// A session with sets to correct offers Fix once hydrated (history-fix.serial walks it).
		await expect(shown.getByTestId('fix-open')).toHaveAccessibleName('Fix this session');

		// Every number, one tap away: closed, then open.
		await expect(numbers(page)).not.toHaveAttribute('open', '');
		await expect(shown.getByTestId('workout-stats')).toBeHidden();
		await openNumbers(page);
		const squat = shown.getByTestId('workout-exercise').filter({
			has: page.locator('h3.exercise-name', { hasText: strength.names.squat })
		});
		await expect(squat.getByTestId('workout-set')).toHaveText([
			/Warm-up\s*60 kg × 5/,
			/Set 2\s*100 kg × 5\s*RPE 8\s*1 missed/,
			/Set 3\s*Not done\s*Skipped/,
			/Set 4\s*90 kg × 8\s*RPE 9\s*Extra set/
		]);
		await expect(squat.getByTestId('best-e1rm')).toHaveText(/^\s*Estimated 1RM · [\d.]+ kg\s*$/);
		// The estimate is said to the half kilo.
		const best = Number(
			/([\d.]+) kg$/.exec((await squat.getByTestId('best-e1rm').textContent())!)![1]
		);
		expect((best * 2) % 1, 'a multiple of 0.5').toBe(0);
		await expect(shown.getByTestId('workout-stats')).toContainText(/Working sets\s*3/);
		await expect(shown.getByTestId('workout-substitutions')).toContainText(
			`${strength.names.press} → ${strength.names.rdl} · Equipment busy or missing`
		);
		await expect(shown.getByTestId('workout-pain')).toContainText(
			`${strength.names.squat} · Knee · Mild · Stopped the exercise`
		);
		await expect(shown.getByTestId('workout-pain')).toContainText('Twinge at the bottom');
		await captureScreen(page, testInfo, 'history-detail');
		expect(await shifts(page), 'layout shifts no input explains').toEqual([]);

		// A phone shows the list and the detail as separate screens.
		await expect(page.getByTestId('workout-row').first()).toBeHidden();
		await page.getByTestId('back-to-list').click();
		await expect(rows(page)).toHaveCount(3);
		await expect(detail(page)).toHaveCount(0);
		// axe with Every set and number closed, then open, in both themes.
		await auditThemes(page, `${HISTORY}/${strength.workoutId}`);
		await auditThemes(page, `${HISTORY}/${strength.workoutId}`, () => openNumbers(page));
	});

	test('a strength workout does not scroll sideways at 320 and 393 px, Every set and number closed or open', async ({
		page
	}) => {
		for (const size of [
			{ width: 320, height: 640 },
			{ width: 393, height: 659 }
		]) {
			await page.setViewportSize(size);
			await gotoHydrated(page, `${HISTORY}/${strength.workoutId}`);
			// The swap's sentence ("Romanian deadlift for leg press") is the longest value at the row's end.
			await expect(detail(page).getByTestId('happened-swap')).toBeVisible();
			await expectNoSideScroll(page);
			for (const testId of ['happened-swap', 'happened-pain']) {
				// The text itself, not the value's box: a box that ends at the row's edge cannot fail.
				const text = await detail(page)
					.getByTestId(testId)
					.locator('.value')
					.evaluate((value) => {
						const range = document.createRange();
						range.selectNodeContents(value);
						return {
							right: range.getBoundingClientRect().right,
							overflow: value.scrollWidth - value.clientWidth
						};
					});
				expect(
					text.right,
					`${testId}'s words end inside a ${size.width} px window`
				).toBeLessThanOrEqual(size.width);
				// scrollWidth and clientWidth are whole pixels: one of rounding is not an overflow.
				expect(text.overflow, `${testId}'s words fit their column`).toBeLessThanOrEqual(1);
			}
			await openNumbers(page);
			await expectNoSideScroll(page);
		}
	});

	test('a run shows its segments with pace, and a Muay Thai class its rows', async ({ page }) => {
		await gotoHydrated(page, `${HISTORY}/${run.workoutId}`);
		await expect(detail(page).getByTestId('workout-when')).toContainText('1.4 km in 8 min');
		await expect(detail(page).getByTestId('workout-segment')).toHaveText([
			/^\s*Warm-up\s*1 km\s*6:00 per km\s*$/,
			/^\s*Interval\s*0\.4 km\s*4:00 per km\s*$/
		]);
		await expect(detail(page).getByTestId('workout-sentence')).toHaveText(
			'Heart rate averaged 150 and you said it felt like 8 of 10.'
		);
		await expect(detail(page).getByTestId('fix-open')).toHaveCount(0);
		await openNumbers(page);
		await expect(detail(page).getByTestId('workout-stats')).toContainText('150 bpm');
		await expect(detail(page).getByTestId('segment-detail').first()).toContainText(
			'1. Warm-up · 1 km · 6:00 · 6:00 /km'
		);

		await gotoHydrated(page, `${HISTORY}/${thai.workoutId}`);
		await expect(detail(page).getByTestId('workout-when')).toContainText('1 h class');
		await expect(detail(page).getByTestId('workout-metrics')).toContainText(/Rounds\s*6/);
		await expect(detail(page).getByTestId('workout-exercise')).toHaveCount(0);
		await expect(detail(page).getByTestId('workout-sentence')).toHaveCount(0);
	});

	test('Every set and number opens from the keyboard, on a run and a class too', async ({
		page
	}) => {
		for (const [workoutId, summary] of [
			[strength.workoutId, 'Every set and number'],
			[run.workoutId, 'Every number'],
			[thai.workoutId, 'Every number']
		] as const) {
			await gotoHydrated(page, `${HISTORY}/${workoutId}`);
			const toggle = numbers(page).locator('summary');
			await expect(toggle).toHaveText(summary);
			await expect(numbers(page)).not.toHaveAttribute('open', '');
			for (
				let i = 0;
				i < 60 && !(await toggle.evaluate((el) => el === document.activeElement));
				i++
			) {
				await page.keyboard.press('Tab');
			}
			await expect(toggle).toBeFocused();
			expect(await toggle.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
			expect(await toggle.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
			await page.keyboard.press('Enter');
			await expect(numbers(page)).toHaveAttribute('open', '');
			await expect(detail(page).getByTestId('workout-stats')).toBeVisible();
			await page.keyboard.press('Enter');
			await expect(numbers(page)).not.toHaveAttribute('open', '');
		}
	});

	test('a class and a run pass axe, with Every number closed and open, in both themes', async ({
		page
	}) => {
		await gotoHydrated(page, HISTORY); // localStorage is read on an app page, not on about:blank
		for (const workoutId of [run.workoutId, thai.workoutId]) {
			await auditThemes(page, `${HISTORY}/${workoutId}`);
			await auditThemes(page, `${HISTORY}/${workoutId}`, () => openNumbers(page));
		}
	});

	test.describe('on a desktop window', () => {
		test.use(DESKTOP);

		test('the list sits beside the detail; a row opens its workout and keeps the list and focus', async ({
			page
		}, testInfo) => {
			await gotoHydrated(page, HISTORY);
			await expectNoSideScroll(page);
			await expect(page.getByTestId('pick-workout')).toContainText(
				'Pick a session and it shows here.'
			);

			// The list's own column: the title above the first label above the first row.
			const title = (await heading(page).boundingBox())!;
			const label = (await page
				.getByTestId('history-group')
				.first()
				.locator('p.label')
				.boundingBox())!;
			const top = (await rows(page).first().boundingBox())!;
			expect(label.y, 'the first label is below the title').toBeGreaterThanOrEqual(
				title.y + title.height - 1
			);
			expect(top.y, 'the first row is below its label').toBeGreaterThanOrEqual(
				label.y + label.height - 1
			);

			const first = rowFor(page, strength.workoutId);
			const colour = () => first.evaluate((el) => getComputedStyle(el).color);
			const resting = await colour();
			await first.hover();
			await expect.poll(colour).not.toBe(resting);
			await page.mouse.move(720, 880);

			for (let i = 0; i < 20 && !(await first.evaluate((a) => a === document.activeElement)); i++) {
				await page.keyboard.press('Tab');
			}
			await expect(first).toBeFocused();
			expect(await first.evaluate((a) => a.matches(':focus-visible'))).toBe(true);
			expect(await first.evaluate((a) => getComputedStyle(a).outlineStyle)).toBe('solid');

			await page.keyboard.press('Enter');
			await expect(page).toHaveURL(`${HISTORY}/${strength.workoutId}`);
			await expect(detail(page)).toBeVisible();
			await expect(first).toBeFocused();
			await expect(first).toHaveAttribute('aria-current', 'page');
			// The picked row's name is set in semibold (spec 16.2).
			await expect
				.poll(() => first.locator('.title').evaluate((el) => getComputedStyle(el).fontWeight))
				.toBe('600');
			await expect(rows(page)).toHaveCount(3);
			const list = (await page.getByTestId('history-list').boundingBox())!;
			const shown = (await detail(page).boundingBox())!;
			expect(
				list.x + list.width + 56,
				'the detail starts 56 px or more from the list'
			).toBeLessThanOrEqual(shown.x + 1);
			// Side by side, and the same first lines (spec 10.2): the way back and the when-line share
			// a top, so do the two titles, and the first row comes below the sentence.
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
			const sentence = (await page.getByTestId('workout-sentence').boundingBox())!;
			const firstRow = (await detail(page)
				.getByTestId('exercise-history-open')
				.first()
				.boundingBox())!;
			expect(firstRow.y, 'the first row is below the sentence').toBeGreaterThanOrEqual(
				sentence.y + sentence.height - 1
			);
			await expectNoSideScroll(page);
			await captureScreen(page, testInfo, 'desktop-history-detail');

			await rowFor(page, run.workoutId).click();
			await expect(detail(page).getByTestId('workout-segment')).toHaveCount(2);
			await expect(rowFor(page, run.workoutId)).toHaveAttribute('aria-current', 'page');
			await expect(first).not.toHaveAttribute('aria-current');

			await page.goBack();
			await expect(page).toHaveURL(`${HISTORY}/${strength.workoutId}`);
			await expect(first).toHaveAttribute('aria-current', 'page');
			await expect(detail(page).getByTestId('exercise-history-open').first()).toBeVisible();
			await page.goForward();
			await expect(rowFor(page, run.workoutId)).toHaveAttribute('aria-current', 'page');
			await expect(detail(page).getByTestId('workout-segment')).toHaveCount(2);
		});

		test('a strength workout, a run and a class pass axe beside the list, Every number closed and open', async ({
			page
		}) => {
			// Twelve audits (three workouts, two states, two themes), each after a reload and a settle.
			test.slow();
			await gotoHydrated(page, HISTORY); // localStorage is read on an app page, not on about:blank
			for (const workoutId of [strength.workoutId, run.workoutId, thai.workoutId]) {
				await auditThemes(page, `${HISTORY}/${workoutId}`);
				await auditThemes(page, `${HISTORY}/${workoutId}`, () => openNumbers(page));
			}
		});

		test('neither column scrolls sideways from 1024 to 1920 px, nothing picked or a workout open', async ({
			page
		}) => {
			for (const path of [HISTORY, `${HISTORY}/${strength.workoutId}`]) {
				await gotoHydrated(page, path);
				for (const width of DESKTOP_WIDTHS) {
					await page.setViewportSize({ width, height: 900 });
					await expectNoSideScroll(page);
					await expect(page.getByTestId('history-list')).toBeVisible();
				}
			}
		});
	});
});

test('with nothing finished, History is empty, with no way to open a workout', async ({
	page
}, testInfo) => {
	await gotoHydrated(page, HISTORY);
	await expect(page.getByTestId('history-empty')).toContainText('No sessions yet');
	await expect(page.getByTestId('history-empty')).toContainText(
		'Every session you finish is kept here'
	);
	await expect(rows(page)).toHaveCount(0);
	await expect(page.locator('main a[href^="/workout"]')).toHaveCount(0);
	// The one filled button leads to Today, never into a workout.
	await expect(page.getByTestId('history-start')).toHaveText('Start today’s session');
	await expect(page.getByTestId('history-start')).toHaveAttribute('href', '/today');
	await captureScreen(page, testInfo, 'history-empty');
	await auditThemes(page, HISTORY);
});

test('an unknown or malformed id is the 404 page, in the shell', async ({ page }) => {
	for (const path of [`${HISTORY}/${crypto.randomUUID()}`, `${HISTORY}/sample`, `${HISTORY}/1`]) {
		const response = await page.goto(path);
		expect(response?.status(), path).toBe(404);
		await expect(page.getByTestId('error-view'), path).toHaveAttribute('data-kind', 'not-found');
		await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
	}
});

test('a long title wraps inside its row, the length stays on one line and nothing scrolls sideways', async ({
	page
}) => {
	const LONG = 'Upper body push, pull and legs'; // 30 characters
	expect(LONG).toHaveLength(30);
	await sync(page, classWorkout(Date.now() - DAY, LONG).mutations);
	for (const size of [
		{ width: 320, height: 640 },
		{ width: 393, height: 659 }
	]) {
		await page.setViewportSize(size);
		await gotoHydrated(page, HISTORY);
		const row = rows(page).first();
		await expect(row.locator('.title')).toHaveText(LONG);
		await expectNoSideScroll(page);
		const box = (await row.boundingBox())!;
		expect(box.x + box.width, `the row ends inside a ${size.width} px window`).toBeLessThanOrEqual(
			size.width
		);
		const value = (await row.locator('.value').boundingBox())!;
		expect(value.height, 'the length is one line').toBeLessThan(30);
		await expect(row.locator('.value')).toHaveText('1 h');
		if (size.width === 320) {
			const title = (await row.locator('.title').boundingBox())!;
			expect(title.height, 'the title wraps inside its row').toBeGreaterThan(30);
		}
	}
});

test.describe('22 workouts', () => {
	// page.route never sees a request from a page the service worker controls on WebKit.
	test.use({ serviceWorkers: 'block' });

	test('are paged as 20, then 2 from Show older, which is busy while it loads', async ({
		page
	}) => {
		const now = Date.now();
		const all = Array.from({ length: 22 }, (_, n) => classWorkout(now - (n + 1) * DAY));
		await sync(
			page,
			all.flatMap((w) => w.mutations)
		);
		await gotoHydrated(page, HISTORY);
		await expect(rows(page)).toHaveCount(20);

		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(
			(url) => url.pathname === `${HISTORY}/__data.json` && url.searchParams.has('before'),
			async (route) => {
				await held;
				await route.continue();
			}
		);
		const older = page.getByTestId('show-older');
		await older.focus();
		await page.keyboard.press('Enter');
		// Busy, and not disabled: the key's focus stays on the button while it loads.
		await expect(older).toHaveAttribute('aria-busy', 'true');
		await expect(older).toBeEnabled();
		await expect(older).toBeFocused();
		release();
		await expect(rows(page)).toHaveCount(22);
		await expect(rows(page).nth(21)).toHaveAttribute('href', `${HISTORY}/${all[21]!.workoutId}`);
		await expect(older).toHaveCount(0);
		// The last page took the button away: focus moves to the first row it brought, not to <body>.
		await expect(rows(page).nth(20)).toBeFocused();
	});

	test('a Show older that fails says so as an alert, and Try again from the keyboard loads it', async ({
		page
	}) => {
		const now = Date.now();
		const all = Array.from({ length: 22 }, (_, n) => classWorkout(now - (n + 1) * DAY));
		await sync(
			page,
			all.flatMap((w) => w.mutations)
		);
		await gotoHydrated(page, HISTORY);
		await expect(rows(page)).toHaveCount(20);

		const olderPage = (url: URL) =>
			url.pathname === `${HISTORY}/__data.json` && url.searchParams.has('before');
		await page.route(olderPage, (route) =>
			route.fulfill({
				status: 500,
				contentType: 'application/json',
				body: JSON.stringify({ message: 'Something went wrong on our side.', requestId: 'e2e' })
			})
		);
		const older = page.getByTestId('show-older');
		await older.focus();
		await page.keyboard.press('Enter');
		const failed = page.getByTestId('older-failed');
		await expect(failed).toHaveText(/^\s*Couldn’t load older sessions\.\s*Try again\s*$/);
		await expect(failed).toHaveAttribute('role', 'alert');
		await expect(rows(page)).toHaveCount(20);
		await expect(older).toBeFocused();

		// Try again, by keyboard: the line goes as the try starts, and focus stays on Show older.
		await page.unroute(olderPage);
		await page.keyboard.press('Tab');
		const retry = failed.getByRole('button', { name: 'Try again' });
		await expect(retry).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(rows(page)).toHaveCount(22);
		await expect(failed).toHaveCount(0);
		await expect(older).toHaveCount(0);
		await expect(rows(page).nth(20)).toBeFocused();
	});
});

test.describe('with the network in the test’s hands', () => {
	// page.route never sees a request from a page the service worker controls on WebKit.
	test.use({ serviceWorkers: 'block' });

	test('a finished workout on this device, not synced yet, is on top as Waiting to send', async ({
		page
	}) => {
		const strength = strengthWorkout(Date.now() - DAY);
		await sync(page, strength.mutations);
		// Nothing on this device may reach the server: the waiting workout stays waiting.
		await page.route('**/api/workouts/**', () => {});
		const workoutId = await seedWorkout(page, adHoc(kits.other), { startedMinutesAgo: 30 });
		await page.evaluate(
			async ({ name, store, workoutId }) => {
				const db = await new Promise<IDBDatabase>((resolve, reject) => {
					const request = indexedDB.open(name);
					request.onsuccess = () => resolve(request.result);
					request.onerror = () => reject(request.error);
				});
				const workouts = db.transaction(store, 'readwrite').objectStore(store);
				const record = await new Promise<Record<string, unknown>>((resolve) => {
					const request = workouts.get(workoutId);
					request.onsuccess = () => resolve(request.result as Record<string, unknown>);
				});
				await new Promise((resolve) => {
					workouts.put({ ...record, status: 'completed', finishedAt: new Date().toISOString() });
					workouts.transaction.oncomplete = resolve;
				});
				db.close();
			},
			{ name: DB_NAME, store: STORES.workouts, workoutId }
		);

		// Hydrated once the resume bar has looked: never networkidle, which the held sync of this
		// workout's pending changes (the bar's engine runs on every tab) keeps from happening.
		await page.goto(HISTORY);
		await expect(
			page.locator(`[data-testid="resume-slot"][data-looked="${HISTORY}"]`)
		).toBeAttached();
		const waiting = page.getByTestId('workout-waiting');
		await expect(waiting).toHaveCount(1);
		await expect(waiting).toContainText(kits.other.title);
		await expect(waiting.locator('.lead')).toHaveText(
			/^\s*(Today|Mon|Tue|Wed|Thu|Fri|Sat|Sun)\s*$/
		);
		await expect(page.getByTestId('history-waiting')).toContainText(
			'Waiting to send, saved on this device'
		);
		await expect(page.getByTestId('history-waiting')).not.toContainText('Waiting to sync');
		await expect(page.getByTestId('history-waiting').locator('a')).toHaveCount(0);
		await expect(rows(page)).toHaveCount(1);
		// It is listed first, above the synced workout.
		const [above, below] = [await waiting.boundingBox(), await rows(page).boundingBox()];
		expect(above!.y).toBeLessThan(below!.y);
	});

	test('History whose data fails to load shows the designed error, whose Try again loads it', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress');
		await page.route(`**${HISTORY}/__data.json*`, (route) =>
			route.fulfill({
				status: 500,
				contentType: 'application/json',
				body: JSON.stringify({ message: 'Something went wrong on our side.', requestId: 'e2e' })
			})
		);
		await page.getByTestId('workout-history-row').click();
		const error = page.getByTestId('error-view');
		await expect(error).toContainText('Something went wrong');
		await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();

		await page.unrouteAll({ behavior: 'ignoreErrors' });
		await error.getByRole('button', { name: 'Try again' }).click();
		await expect(heading(page)).toHaveText('History');
		await expect(page.getByTestId('history-empty')).toBeVisible();
	});

	test('History whose read fails shows its own error with Retry, which loads it', async ({
		page
	}) => {
		// The load's own soft failure, once: a 200 whose page data is { state: 'error' }, as when the
		// database read fails (devalue's flattened form, in place of the real page node's).
		await gotoHydrated(page, '/progress');
		await page.route(
			`**${HISTORY}/__data.json*`,
			async (route) => {
				const response = await route.fetch();
				const body = (await response.json()) as { nodes: { data: unknown }[] };
				body.nodes.at(-1)!.data = [{ state: 1 }, 'error'];
				await route.fulfill({ response, json: body });
			},
			{ times: 1 }
		);
		await page.getByTestId('workout-history-row').click();
		const card = page.getByTestId('history-error');
		await expect(card).toContainText('Your history didn’t load');
		await card.getByRole('button', { name: 'Try again' }).click();
		await expect(page.getByTestId('history-empty')).toBeVisible();
		await expect(card).toHaveCount(0);
	});

	test('the L4 statement, History whose read fails, passes axe in the dark and the light theme', async ({
		page
	}) => {
		await gotoHydrated(page, '/progress'); // an origin for the theme's storage
		// The soft failure on every try, so each theme's fresh load of /progress reaches it again.
		await page.route(`**${HISTORY}/__data.json*`, async (route) => {
			const response = await route.fetch();
			const body = (await response.json()) as { nodes: { data: unknown }[] };
			body.nodes.at(-1)!.data = [{ state: 1 }, 'error'];
			await route.fulfill({ response, json: body });
		});
		await auditThemes(page, '/progress', async () => {
			await page.getByTestId('workout-history-row').click();
			await expect(page.getByTestId('history-error')).toContainText('Your history didn’t load');
		});
	});

	test('opening History offline shows the designed offline state, never a 500', async ({
		page,
		context
	}) => {
		await gotoHydrated(page, '/progress');
		await context.setOffline(true);
		await page.getByTestId('workout-history-row').click();
		await expect(page.getByTestId('offline-state')).toBeVisible();
		await expect(page.getByRole('navigation', { name: 'Primary' })).toBeVisible();
		await expect(page.locator('body')).not.toContainText(/internal error/i);
		await context.setOffline(false);
	});
});
