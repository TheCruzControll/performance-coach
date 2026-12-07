/**
 * The exercise-history sheet (src/lib/ui/workout/ExerciseHistorySheet.svelte, v2/16d, v2/11h): a
 * lift's last times, one line a session (its day, its heaviest load, its sets' reps as '5, 5, 5, 5')
 * newest first and paged, with its best estimated max as the sheet's line under its title, then the
 * heaviest weight for each rep count in the same shape. It opens from an exercise's name in a
 * History workout's detail, shallow-routed so Back closes it and a reload shows the detail without
 * it, and from the set screen's hint when it reads last time (v2/10d), where offline it shows the
 * session the device holds and says so. A request that fails or hangs past 5 s shows the designed
 * error, whose Retry recovers.
 *
 * Workouts are synced through the real sync API with the page's request context, as a device
 * would send them. Serial: workouts are the one owner's, and every test starts from none.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page, type Route } from '@playwright/test';
import type {
	Mutation,
	MutationInput,
	MutationType,
	StartKit,
	StrengthKit,
	SyncResponse
} from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { type WorkoutDayKits } from '../tests/fixtures/workout-day';
import { DESKTOP, expectNoSideScroll } from './desktop';
import {
	animationsEnd,
	captureScreen,
	gotoHydrated,
	resetTrainingProfile,
	SAME_ORIGIN,
	trackConsoleErrors
} from './support';
import { gotoWorkout, seedWorkout, workoutDay } from './workout-support';

const HISTORY = '/progress/workouts';
const DAY = 24 * 60 * 60 * 1000;
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const HISTORY_API = '**/api/exercises/*/history*';

// page.route never sees a request from a page the service worker controls on WebKit.
test.use({ serviceWorkers: 'block' });

let kits: WorkoutDayKits;
test.beforeAll(async () => {
	kits = await workoutDay();
});
test.beforeEach(async () => {
	await resetTrainingProfile();
});

const adHoc = (kit: StrengthKit): StrengthKit => ({
	...kit,
	plannedSessionId: null,
	plannedLineage: null,
	programId: null
});

/** A finished strength workout of back squat sets, [weight, reps, rpe] each, from `startedAt`. */
function squatWorkout(startedAt: number, sets: [number, number, number][]) {
	const kit = adHoc(kits.strength as StrengthKit);
	const squat = kit.exercises.find((e) => e.exercise.key === 'back_squat')!;
	const workoutId = crypto.randomUUID();
	let at = startedAt;
	const mutations: Mutation[] = [];
	const add = <T extends MutationType>(
		type: T,
		input: Omit<MutationInput<T>, 'workoutId' | 'at'>
	) => {
		const iso = new Date(at).toISOString();
		mutations.push(createMutation(type, { workoutId, at: iso, ...input } as MutationInput<T>));
		at += 60_000;
	};
	const { kind, title, sessionType, discipline } = kit as StartKit;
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
	sets.forEach(([weight, reps, rpe], i) =>
		add('set.log', {
			payload: {
				position: squat.position,
				plannedLineage: null,
				exerciseId: squat.exercise.id,
				setIndex: i + 1,
				reps,
				seconds: null,
				metres: null,
				weight,
				assistance: null,
				unit: 'kg',
				rpe,
				missedReps: 0,
				isWarmup: false,
				isExtra: false
			}
		})
	);
	add('workout.finish', { payload: { sessionRpe: 8, durationSeconds: 3000, notes: null } });
	return { workoutId, mutations, name: squat.exercise.name };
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
		expect(results.map((r) => r.status)).toEqual(batch.map(() => 'applied'));
	}
}

const sheet = (page: Page) => page.getByTestId('exercise-history-sheet');
const sessions = (page: Page) => sheet(page).getByTestId('history-session');

/** axe on the page as it is (the sheet open), in the dark and the light theme. */
async function auditThemes(page: Page, state: string) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate((t) => {
			if (t === 'dark') delete document.documentElement.dataset.theme;
			else document.documentElement.dataset.theme = t;
		}, theme);
		await page.waitForTimeout(400); // transitions settle: contrast on final colours
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe, ${state}, ${theme}`).toEqual([]);
	}
	await page.evaluate(() => delete document.documentElement.dataset.theme);
}

test.describe('with two synced workouts of back squat', () => {
	let older: ReturnType<typeof squatWorkout>;
	let latest: ReturnType<typeof squatWorkout>;

	test.beforeEach(async ({ page }) => {
		const now = Date.now();
		older = squatWorkout(now - 8 * DAY, [
			[100, 5, 8],
			[100, 5, 8.5]
		]);
		latest = squatWorkout(now - DAY, [
			[105, 5, 8],
			[105, 5, 9]
		]);
		await sync(page, [...older.mutations, ...latest.mutations]);
	});

	/** Both sessions, newest first, a line each (heaviest load, reps), the rep best, the estimate. */
	async function expectBothSessions(page: Page) {
		await expect(sheet(page)).toBeVisible();
		await expect(
			sheet(page).getByRole('heading', { name: `${latest.name}, last times` })
		).toBeVisible();
		await expect(sessions(page)).toHaveCount(2);
		await expect(sessions(page).nth(0)).toHaveText(/105 kg\s*5, 5\s*$/);
		await expect(sessions(page).nth(1)).toHaveText(/100 kg\s*5, 5\s*$/);
		// The estimate is the sheet's line under its title, the dialog's description.
		await expect(sheet(page)).toHaveAccessibleDescription(/^Best estimated max [\d.]+ kg$/);
		// The heaviest weight for each rep count: both sessions' sets are fives, 105 the heaviest.
		await expect(sheet(page).getByTestId('history-rep-prs').locator('li')).toHaveText([
			/^\s*5 reps\s*105 kg\s*\S/
		]);
	}

	test('opened from the History detail, it lists both sessions and the estimated best; Back closes it, and a reload shows the detail without it', async ({
		page
	}, testInfo) => {
		const errors = trackConsoleErrors(page);
		const detail = `${HISTORY}/${latest.workoutId}`;
		await gotoHydrated(page, detail);
		const open = page.getByTestId('workout-detail').getByTestId('exercise-history-open');
		// The name comes first (WCAG 2.5.3): the row's drawn words, then the sets and the load.
		await expect(open).toHaveText(new RegExp(`^\\s*${escapeRegExp(latest.name)}`));
		await open.click();
		await expectBothSessions(page);
		await expect(page).toHaveURL(detail);
		await captureScreen(page, testInfo, 'exercise-history');
		await auditThemes(page, 'ready');

		await page.goBack();
		await expect(sheet(page)).toBeHidden();
		await expect(page).toHaveURL(detail);
		await expect(page.getByTestId('workout-detail')).toBeVisible();

		await open.click();
		await expect(sessions(page)).toHaveCount(2);
		await page.reload();
		await page.waitForLoadState('networkidle');
		await expect(page.getByTestId('workout-detail')).toBeVisible();
		await expect(sheet(page)).toHaveCount(0);

		// Closing it is Back too: it leaves no entry behind.
		await open.click();
		await expect(sessions(page)).toHaveCount(2);
		await sheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(sheet(page)).toBeHidden();
		await expect(page).toHaveURL(detail);
		await expect(open, 'focus returns to the name').toBeFocused();
		// The reloaded entry's sheet is gone: closing did not bring it back, and it opens again.
		await page.waitForTimeout(500);
		await expect(sheet(page)).toBeHidden();
		await open.click();
		await expect(sheet(page)).toBeVisible();
		await expect(sessions(page)).toHaveCount(2);
		await sheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(sheet(page)).toBeHidden();
		expect(errors).toEqual([]);
	});

	test('opened from the workout, the same; offline, the session the device holds, saying so', async ({
		page,
		context
	}) => {
		await seedWorkout(page, kits.strength);
		await gotoWorkout(page);
		await expect(page.getByTestId('set-logger').getByTestId('set-name')).toHaveText(latest.name);
		const open = page.getByTestId('set-logger').getByRole('button', { name: /last week/i });
		await expect(open).toHaveAttribute('data-testid', 'set-hint');
		await open.click();
		await expectBothSessions(page);
		await sheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(sheet(page)).toBeHidden();

		await context.setOffline(true);
		await open.click();
		const note = sheet(page).getByTestId('exercise-history-offline');
		await expect(note).toContainText('You’re offline');
		await expect(note).toContainText('Showing the last session saved on this device.');
		// The kit's previous session (tests/fixtures/workout-day.ts), not the server's: 100, 85, 85, 85.
		await expect(sessions(page)).toHaveCount(1);
		await expect(sessions(page)).toHaveText(/100 kg\s*5, 5, 5, 5\s*$/);
		// Offline there are no rep bests: nothing to say them from.
		await expect(sheet(page).getByTestId('history-rep-prs')).toHaveCount(0);
		await auditThemes(page, 'offline');
		await context.setOffline(false);
	});

	test('a history request answering 500 shows the error with Retry, which recovers', async ({
		page
	}, testInfo) => {
		await gotoHydrated(page, `${HISTORY}/${latest.workoutId}`);
		await page.route(HISTORY_API, (route) => route.fulfill({ status: 500, json: { error: 'x' } }));
		await page.getByTestId('workout-detail').getByTestId('exercise-history-open').click();
		const error = sheet(page).getByTestId('exercise-history-error');
		await expect(error).toContainText('Couldn’t load this history');
		await expect(error.getByRole('alert')).toHaveText('Couldn’t load this history.');
		await captureScreen(page, testInfo, 'exercise-history-error');
		await auditThemes(page, 'error');

		await page.unrouteAll({ behavior: 'ignoreErrors' });
		await error.getByRole('button', { name: 'Try again' }).click();
		await expectBothSessions(page);
		await expect(error).toHaveCount(0);
	});

	test('a history request held past 5 s shows the error with Retry, which recovers', async ({
		page
	}) => {
		await gotoHydrated(page, `${HISTORY}/${latest.workoutId}`);
		let release!: () => void;
		const held = new Promise<void>((resolve) => (release = resolve));
		await page.route(HISTORY_API, async (route) => {
			await held;
			await route.abort().catch(() => {});
		});
		const clickedAt = Date.now();
		await page.getByTestId('workout-detail').getByTestId('exercise-history-open').click();
		const loading = sheet(page).getByTestId('exercise-history-loading');
		await expect(loading).toBeVisible();
		// Three rows of 60 px, each a skeleton bar, busy, in the sheet's place: no jump when they arrive.
		await expect(loading).toHaveAttribute('aria-busy', 'true');
		await expect(loading.locator('li')).toHaveCount(3);
		// The sheet is still rising: a row measured now comes back a hair under 60 (59.99997).
		await animationsEnd(sheet(page));
		for (const row of await loading.locator('li').all()) {
			expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(60);
		}
		await expect(sheet(page).getByRole('status')).toHaveText('Loading history…');
		const error = sheet(page).getByTestId('exercise-history-error');
		// 4 s after the click, whatever the waits above cost: the check stays 1 s before the 5 s deadline.
		await page.waitForTimeout(Math.max(0, 4_000 - (Date.now() - clickedAt)));
		await expect(error, 'still waiting before 5 s').toHaveCount(0);
		await expect(error).toBeVisible({ timeout: 5_000 });

		await page.unrouteAll({ behavior: 'ignoreErrors' });
		release();
		await error.getByRole('button', { name: 'Try again' }).click();
		await expectBothSessions(page);
	});
});

test.describe('with the exercise gone, or with no sets yet', () => {
	/** The detail of a workout of back squat, with the history request answered as `answer`. */
	async function openWith(page: Page, answer: (route: Route) => unknown) {
		const workout = squatWorkout(Date.now() - DAY, [[100, 5, 8]]);
		await sync(page, workout.mutations);
		await gotoHydrated(page, `${HISTORY}/${workout.workoutId}`);
		await page.route(HISTORY_API, (route) => answer(route));
		await page.getByTestId('workout-detail').getByTestId('exercise-history-open').click();
		await expect(sheet(page)).toBeVisible();
		return workout;
	}

	test('an exercise that is gone says so in one line, with no See this lift row, and passes axe', async ({
		page
	}) => {
		await openWith(page, (route) => route.fulfill({ status: 404, json: { error: 'not_found' } }));
		await expect(sheet(page).getByTestId('exercise-history-missing')).toHaveText(
			'This exercise is no longer in your exercises.'
		);
		await expect(sheet(page).getByTestId('history-trends')).toHaveCount(0);
		await expect(sessions(page)).toHaveCount(0);
		await auditThemes(page, 'not found');
	});

	test('an exercise with no sets logged says so in one line, and still offers its Progress page', async ({
		page
	}) => {
		await openWith(page, (route) =>
			route.fulfill({
				json: {
					v: 1,
					exercise: {
						id: 'x',
						name: 'Back squat',
						measure: 'reps',
						loadType: 'external',
						unilateral: false
					},
					previous: null,
					sets: [],
					next: null,
					records: { bestE1rm: null, repMaxes: [] }
				}
			})
		);
		await expect(sheet(page).getByTestId('history-none')).toHaveText(
			'No sets logged yet. They show here after your first session.'
		);
		await expect(sheet(page)).toHaveAccessibleDescription('');
		await expect(sessions(page)).toHaveCount(0);
		await expect(sheet(page).getByTestId('history-trends')).toHaveText('See trends');
		await auditThemes(page, 'no sets');
	});
});

test.describe('offline with no session on the device', () => {
	test('opened with a name it says the device holds no earlier sets, in one line with Try again, which recovers online', async ({
		page,
		context
	}) => {
		const workout = squatWorkout(Date.now() - DAY, [[100, 5, 8]]);
		await sync(page, workout.mutations);
		await gotoHydrated(page, `${HISTORY}/${workout.workoutId}`);
		const open = page.getByTestId('workout-detail').getByTestId('exercise-history-open');
		// Once online, so the sheet's module is loaded when the connection goes (History passes no
		// session of the device's).
		await open.click();
		await expect(sessions(page)).toHaveCount(1);
		await sheet(page).getByRole('button', { name: 'Close' }).click();
		await expect(sheet(page)).toBeHidden();

		await context.setOffline(true);
		await open.click();
		const note = sheet(page).getByTestId('exercise-history-offline');
		await expect(note.locator('p')).toHaveText(
			'You’re offline. This device holds no earlier sets of this exercise.'
		);
		const retry = note.getByTestId('exercise-history-retry');
		await expect(retry).toHaveText('Try again');
		await expect(retry).toBeVisible();
		expect(await retry.evaluate((el) => el.tagName)).toBe('BUTTON');
		await expect(sessions(page)).toHaveCount(0);
		await auditThemes(page, 'offline, no session');

		await context.setOffline(false);
		await retry.click();
		await expect(sessions(page)).toHaveCount(1);
		await expect(note).toHaveCount(0);
		await expect(sheet(page).locator('.sheet').first()).toBeFocused();
	});
});

test.describe('on a desktop window', () => {
	test.use(DESKTOP);

	test('opened from the History detail it is a dialog over the split view; it pages by keyboard, with hover and focus states', async ({
		page
	}, testInfo) => {
		// Six sessions of four sets: a first page of 20 sets (five sessions, the fifth held back as it
		// may go on), and Show older for the rest.
		const now = Date.now();
		const all = Array.from({ length: 6 }, (_, n) =>
			squatWorkout(now - (n + 1) * DAY, [
				[100 + n, 5, 8],
				[100 + n, 5, 8],
				[100 + n, 5, 8],
				[100 + n, 5, 8]
			])
		);
		await sync(
			page,
			all.flatMap((w) => w.mutations)
		);
		await gotoHydrated(page, `${HISTORY}/${all[0]!.workoutId}`);
		const open = page.getByTestId('workout-detail').getByTestId('exercise-history-open');

		const colour = () => open.evaluate((el) => getComputedStyle(el).color);
		const resting = await colour();
		await open.hover();
		await expect.poll(colour).not.toBe(resting);
		await page.mouse.move(720, 880);

		for (let i = 0; i < 40 && !(await open.evaluate((el) => el === document.activeElement)); i++) {
			await page.keyboard.press('Tab');
		}
		await expect(open).toBeFocused();
		expect(await open.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
		expect(await open.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');

		await page.keyboard.press('Enter');
		const dialog = page.getByRole('dialog', { name: all[0]!.name });
		await expect(dialog).toBeVisible();
		// 20 sets are five sessions of four, and the fifth may continue on the next page: it waits.
		await expect(sessions(page)).toHaveCount(4);
		for (const row of await sessions(page).all()) await expect(row).toContainText('5, 5, 5, 5');
		await expect(page.getByTestId('workout-row').first()).toBeAttached();
		// The dialog fades in as it rises 8 px: measured on the way, a 60 px row is 59.99997.
		await animationsEnd(sheet(page));
		const box = await sheet(page).locator('.sheet').first().boundingBox();
		expect(box!.width, 'a dialog, never a stretched phone sheet').toBeLessThanOrEqual(512);
		expect(box!.y + box!.height, 'clear of the window’s bottom edge').toBeLessThan(900);
		expect(box!.width, 'the 480 px dialog').toBeCloseTo(480, 0);
		// Down the sheet: the estimate under the title, then a 60 px line a session, then the way to
		// Progress and the coach.
		const best = (await sheet(page).locator('p.description').boundingBox())!;
		const first = (await sessions(page).first().boundingBox())!;
		const last = (await sessions(page).last().boundingBox())!;
		const trends = (await sheet(page).getByTestId('history-trends').boundingBox())!;
		expect(first.y, 'the first session is below the lead').toBeGreaterThanOrEqual(
			best.y + best.height - 1
		);
		for (const row of await sessions(page).all()) {
			expect((await row.boundingBox())!.height, 'a session row is 60 px').toBeGreaterThanOrEqual(
				60
			);
		}
		expect(last.y + last.height, 'the Progress row is below the last session').toBeLessThanOrEqual(
			trends.y + 1
		);
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'desktop-exercise-history');

		const more = sheet(page).getByTestId('history-older');
		for (let i = 0; i < 40 && !(await more.evaluate((el) => el === document.activeElement)); i++) {
			await page.keyboard.press('Tab');
		}
		await expect(more).toBeFocused();
		await page.keyboard.press('Enter');
		await expect(sessions(page)).toHaveCount(6);
		await expect(sessions(page).nth(5)).toContainText('5, 5, 5, 5');
		await expect(more).toHaveCount(0);
		// Show older was the focus and is gone: focus is on the sheet, not lost to the page.
		await expect(sheet(page).locator('.sheet').first()).toBeFocused();

		await page.keyboard.press('Escape');
		await expect(dialog).toBeHidden();
		await expect(open).toBeFocused();
	});

	test('a Show older that fails says so as an alert, and Try again loads it', async ({ page }) => {
		const now = Date.now();
		const all = Array.from({ length: 6 }, (_, n) =>
			squatWorkout(now - (n + 1) * DAY, [
				[100 + n, 5, 8],
				[100 + n, 5, 8],
				[100 + n, 5, 8],
				[100 + n, 5, 8]
			])
		);
		await sync(
			page,
			all.flatMap((w) => w.mutations)
		);
		await gotoHydrated(page, `${HISTORY}/${all[0]!.workoutId}`);
		await page.getByTestId('workout-detail').getByTestId('exercise-history-open').click();
		await expect(sessions(page)).toHaveCount(4);
		// Only the page after the first fails.
		await page.route(HISTORY_API, (route) =>
			route.request().url().includes('before=')
				? route.fulfill({ status: 500, json: { error: 'x' } })
				: route.continue()
		);
		const more = sheet(page).getByTestId('history-older');
		await more.click();
		const failed = sheet(page).getByTestId('history-older-failed');
		await expect(failed).toContainText('Couldn’t load older sessions.');
		await expect(failed.getByRole('alert')).toHaveText('Couldn’t load older sessions.');
		await expect(sessions(page)).toHaveCount(4);
		await expect(more, 'Show older stays, to try again').toBeVisible();
		await auditThemes(page, 'show older failed');

		await page.unrouteAll({ behavior: 'ignoreErrors' });
		await failed.getByRole('button', { name: 'Try again' }).click();
		await expect(sessions(page)).toHaveCount(6);
		await expect(failed).toHaveCount(0);
		await expect(more).toHaveCount(0);
		await expect(sheet(page).locator('.sheet').first()).toBeFocused();
	});
});
