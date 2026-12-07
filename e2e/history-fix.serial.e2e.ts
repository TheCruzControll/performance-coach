/**
 * Fix on a past session (src/routes/(app)/progress/workouts/[[id]]/FixSheet.svelte, spec v2/16 9):
 * a strength session's top line ends with Fix once the page has hydrated. It opens 'Fix this
 * session' with one row, 'Change a set I logged wrong'; that row asks 'Which set?' (the performed
 * sets, by exercise: never a skipped one); a set opens today's editor with no Delete, and Save is
 * the one way to save. Saved, the editor closes, focus is back on Fix, the detail reads the new
 * values and a toast says what changed; the database holds the new reps and a new e1RM. With no
 * network Save shows its own red line and the editor stays. A run and a class offer no Fix.
 *
 * Workouts are seeded through the real sync API with the page's request context, as a device would
 * send them. Serial: workouts are the one owner's, and every test starts from none.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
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
import { DESKTOP } from './desktop';
import { gotoHydrated, query, resetTrainingProfile, SAME_ORIGIN, toastWith } from './support';
import { type WorkoutDayKits } from '../tests/fixtures/workout-day';
import { workoutDay } from './workout-support';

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
		return mutations.at(-1)!.id;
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

/** Sends mutations through the real sync endpoint; every one must apply. */
async function sync(page: Page, mutations: Mutation[]) {
	const response = await page.request.post('/api/workouts/sync', {
		headers: SAME_ORIGIN,
		data: { v: 1, mutations }
	});
	expect(response.status()).toBe(200);
	const { results } = (await response.json()) as SyncResponse;
	expect(results.map((r) => `${r.status} ${r.code ?? ''}`.trim())).toEqual(
		mutations.map(() => 'applied')
	);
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

/** A back squat session: set 1 (60 kg × 5), set 2 (100 kg × 5 at RPE 8), set 3 skipped. */
function squatWorkout(startedAt: number) {
	const kit = adHoc(kits.strength) as StrengthKit;
	const squat = kit.exercises.find((e) => e.exercise.key === 'back_squat')!;
	const w = workout(kit, startedAt);
	const at = { position: squat.position, plannedLineage: null, exerciseId: squat.exercise.id };
	w.add('set.log', { payload: { ...at, setIndex: 1, ...SET, weight: 60 } });
	const second = w.add('set.log', { payload: { ...at, setIndex: 2, ...SET, rpe: 8 } });
	w.add('set.skip', { payload: { ...at, setIndex: 3, unit: 'kg' } });
	w.add('workout.finish', { payload: { sessionRpe: 8, durationSeconds: 3000 } });
	return { ...w, second, name: squat.exercise.name };
}

function runWorkout(startedAt: number) {
	const w = workout(adHoc(kits.run), startedAt);
	const none = { avgHr: null, rpe: null };
	w.add('run.segment', {
		payload: { position: 1, kind: 'warm_up', distanceMetres: 1000, durationSeconds: 360, ...none }
	});
	w.add('run.log', {
		payload: { distanceMetres: 1000, durationSeconds: 360, avgHr: 150, rpe: 8, notes: null }
	});
	w.add('workout.finish', { payload: {} });
	return w;
}

function classWorkout(startedAt: number) {
	const w = workout(adHoc(kits.other), startedAt);
	w.add('other.log', {
		payload: { kind: 'class', durationMinutes: 60, rpe: 8, metrics: [], notes: null }
	});
	w.add('workout.finish', { payload: {} });
	return w;
}

const detail = (page: Page) => page.getByTestId('workout-detail');
const fixOpen = (page: Page) => page.getByTestId('fix-open');
const fixSheet = (page: Page) => page.getByTestId('fix-sheet');
const editor = (page: Page) => page.getByTestId('set-editor');
const stepper = (page: Page, id: string) => page.getByTestId(id).getByRole('spinbutton');
const numbers = (page: Page) => detail(page).getByTestId('workout-numbers');

/** Fix, then 'Change a set I logged wrong': Which set? is open. */
async function openWhichSet(page: Page) {
	await fixOpen(page).click();
	await expect(fixSheet(page).getByRole('heading', { name: 'Fix this session' })).toBeVisible();
	await page.getByTestId('fix-change-set').click();
	await expect(fixSheet(page).getByRole('heading', { name: 'Which set?' })).toBeVisible();
}

/** All the way to the editor of set 2. */
async function openEditor(page: Page) {
	await openWhichSet(page);
	await page.getByTestId('fix-set').filter({ hasText: 'Set 2' }).click();
	await expect(editor(page).getByRole('heading', { name: 'Set 2' })).toBeVisible();
}

/** Types a value into a stepper, as the owner does by tapping it. */
async function enter(page: Page, id: string, value: string) {
	const field = stepper(page, id);
	await field.click();
	await field.fill(value);
	await field.press('Enter');
}

/** axe on the open sheet, in the dark and the light theme, each after a reload and a settle. */
async function auditSheet(page: Page, path: string, open: () => Promise<void>) {
	for (const theme of ['dark', 'light'] as const) {
		await page.evaluate(
			(t) => localStorage.setItem('pc:prefs:v1', JSON.stringify({ theme: t })),
			theme
		);
		await gotoHydrated(page, path);
		await open();
		await page.evaluate(() => document.fonts.ready);
		await page.waitForTimeout(500); // the sheet's entrance settles: contrast on final colours
		const { violations } = await new AxeBuilder({ page })
			.withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
			.analyze();
		const found = violations.flatMap((v) =>
			v.nodes.map((n) => `${v.id} (${v.impact}): ${n.target.join(' ')} — ${n.failureSummary}`)
		);
		expect(found, `axe, ${theme}`).toEqual([]);
	}
}

interface Stored {
	reps: number;
	e1rm_kg: string | number | null;
	is_skipped: boolean;
}
const stored = (clientMutationId: string) =>
	query<Stored>('select reps, e1rm_kg, is_skipped from set_records where client_mutation_id = $1', [
		clientMutationId
	]);

test.describe('Fix on a strength session', () => {
	let squat: ReturnType<typeof squatWorkout>;
	let path: string;

	test.beforeEach(async ({ page }) => {
		squat = squatWorkout(Date.now() - DAY);
		path = `${HISTORY}/${squat.workoutId}`;
		await sync(page, squat.mutations);
	});

	test('Fix offers one row, Which set? lists the performed sets, and a changed set is saved and read again', async ({
		page
	}) => {
		const before = (await stored(squat.second))[0]!;
		expect(before.reps).toBe(5);
		await gotoHydrated(page, path);
		await expect(
			detail(page).getByTestId('workout-exercises').getByTestId('exercise-history-open')
		).toHaveText([/^\s*Back squat\s*2 × 5\s*100 kg/]);
		// The top line's end: a 44 px target named for what it fixes.
		await expect(fixOpen(page)).toHaveAccessibleName('Fix this session');
		await expect(fixOpen(page)).toHaveAttribute('aria-haspopup', 'dialog');
		expect((await fixOpen(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);

		// Fix this session: one row, and no second way yet.
		await fixOpen(page).click();
		await expect(fixSheet(page).getByRole('heading', { name: 'Fix this session' })).toBeVisible();
		await expect(
			fixSheet(page).getByRole('button', { name: 'Change a set I logged wrong' })
		).toBeVisible();
		await expect(fixSheet(page).getByRole('listitem')).toHaveCount(1);
		await expect(fixSheet(page)).not.toContainText('different exercise');

		// Which set?: Set 1 and Set 2 by their exercise; the skipped set is absent.
		await page.getByTestId('fix-change-set').click();
		await expect(fixSheet(page).getByRole('heading', { name: 'Which set?' })).toBeVisible();
		// The step change removed the focused button: focus is on the sheet, so its title is read.
		await expect(fixSheet(page).locator('.sheet').first()).toBeFocused();
		await expect(fixSheet(page).getByTestId('fix-sets')).toHaveCount(1);
		await expect(fixSheet(page).getByTestId('fix-sets')).toContainText(squat.name);
		const sets = fixSheet(page).getByTestId('fix-set');
		await expect(sets).toHaveCount(2);
		await expect(sets.nth(0)).toHaveText(/^\s*Set 1\s*of Back squat,\s*60 kg × 5\s*$/);
		await expect(sets.nth(1)).toHaveText(/^\s*Set 2\s*of Back squat,\s*100 kg × 5\s*,\s*RPE 8\s*$/);
		// The name is the drawn words with the commas a screen reader pauses at (hidden words are
		// absolutely placed, so the name may hold a space before the one that follows a value).
		await expect(sets.nth(0)).toHaveAccessibleName(/^Set 1 of Back squat,\s*60 kg × 5$/);
		await expect(sets.nth(1)).toHaveAccessibleName(
			/^Set 2 of Back squat,\s*100 kg × 5\s*,\s*RPE 8$/
		);
		await expect(fixSheet(page)).not.toContainText('Skipped');

		// Set 2: today's editor with its values, and no way to delete the set.
		await sets.nth(1).click();
		await expect(editor(page).getByRole('heading', { name: 'Set 2' })).toBeVisible();
		await expect(editor(page)).not.toContainText(squat.name);
		await expect(stepper(page, 'edit-load')).toHaveAttribute('aria-valuenow', '100');
		await expect(stepper(page, 'edit-amount')).toHaveAttribute('aria-valuenow', '5');
		await expect(editor(page).getByTestId('delete-set')).toHaveCount(0);
		await expect(editor(page).getByRole('button', { name: /delete/i })).toHaveCount(0);
		await expect(editor(page).getByTestId('fix-error')).toHaveCount(0);

		// Reps 6, Save: closed, the toast, focus on Fix, and the page reads the change.
		await enter(page, 'edit-amount', '6');
		await editor(page).getByTestId('save-set').click();
		await expect(editor(page)).toBeHidden();
		await expect(toastWith(page, 'Set 2 of back squat changed')).toBeVisible();
		await expect(fixOpen(page)).toBeFocused();
		await expect(
			detail(page).getByTestId('workout-exercises').getByTestId('exercise-history-open')
		).toHaveText([/^\s*Back squat\s*2 × 5–6\s*100 kg/]);
		await numbers(page).locator('summary').click();
		await expect(numbers(page)).toHaveAttribute('open', '');
		await expect(detail(page).getByTestId('workout-set')).toHaveText([
			/^\s*Set 1\s*60 kg × 5\s*$/,
			/^\s*Set 2\s*100 kg × 6\s*RPE 8\s*$/,
			/^\s*Set 3\s*Not done\s*Skipped\s*$/
		]);

		// A reload keeps it, and the database holds the corrected set: its reps and its e1RM.
		await gotoHydrated(page, path);
		await expect(
			detail(page).getByTestId('workout-exercises').getByTestId('exercise-history-open')
		).toHaveText([/^\s*Back squat\s*2 × 5–6\s*100 kg/]);
		const after = (await stored(squat.second))[0]!;
		expect(after.reps).toBe(6);
		expect(after.is_skipped).toBe(false);
		expect(Number(after.e1rm_kg)).toBeGreaterThan(Number(before.e1rm_kg));
		const audit = await query<{ actor: string }>(
			`select actor from training_audit where table_name = 'set_records'
				and row_id = (select id::text from set_records where client_mutation_id = $1)
				and action = 'update'`,
			[squat.second]
		);
		expect(audit).toEqual([{ actor: 'owner' }]);
	});

	test('with no network Save shows one red line and the editor stays; with it back, Save works', async ({
		page
	}) => {
		await gotoHydrated(page, path);
		await openEditor(page);
		await enter(page, 'edit-amount', '6');
		await page.context().setOffline(true);
		await editor(page).getByTestId('save-set').click();
		await expect(editor(page).getByTestId('fix-error')).toHaveText(
			'Couldn’t save that change. Check your connection, then try again.'
		);
		await expect(editor(page).getByTestId('fix-error')).toHaveAttribute('role', 'alert');
		await expect(editor(page)).toBeVisible();
		// What was typed is kept, and nothing was written.
		await expect(stepper(page, 'edit-amount')).toHaveAttribute('aria-valuenow', '6');
		expect((await stored(squat.second))[0]!.reps).toBe(5);

		await page.context().setOffline(false);
		await editor(page).getByTestId('save-set').click();
		await expect(editor(page)).toBeHidden();
		await expect(toastWith(page, 'Set 2 of back squat changed')).toBeVisible();
		expect((await stored(squat.second))[0]!.reps).toBe(6);
	});

	test('a save the session refuses is not told as saved: sign-in, no toast, nothing written', async ({
		page
	}) => {
		await gotoHydrated(page, path);
		await openEditor(page);
		await enter(page, 'edit-amount', '6');
		// The session ends while the page is open: the guard answers the POST with a redirect.
		await page.context().clearCookies();
		await editor(page).getByTestId('save-set').click();
		await expect(page).toHaveURL(/\/\?next=/);
		// A false 'changed' toast would come a few ticks after the redirect: give it the time.
		await page.waitForTimeout(700);
		await expect(toastWith(page, 'changed')).toHaveCount(0);
		expect((await stored(squat.second))[0]!.reps).toBe(5);
	});

	test('a save of the same values closes the editor and says nothing changed', async ({ page }) => {
		await gotoHydrated(page, path);
		await openEditor(page);
		await editor(page).getByTestId('save-set').click();
		await expect(editor(page)).toBeHidden();
		await expect(fixOpen(page)).toBeFocused();
		await page.waitForTimeout(700); // the detail is read again, where the toast would follow
		await expect(toastWith(page, 'changed')).toHaveCount(0);
		expect((await stored(squat.second))[0]!.reps).toBe(5);
		const audit = await query(
			`select actor from training_audit where table_name = 'set_records'
				and row_id = (select id::text from set_records where client_mutation_id = $1)
				and action = 'update'`,
			[squat.second]
		);
		expect(audit).toEqual([]);
	});

	test('Escape on any step closes the sheet and gives the focus back to Fix', async ({ page }) => {
		await gotoHydrated(page, path);
		await openWhichSet(page);
		await page.keyboard.press('Escape');
		await expect(fixSheet(page)).toBeHidden();
		await expect(fixOpen(page)).toBeFocused();
		await openEditor(page);
		await page.keyboard.press('Escape');
		await expect(editor(page)).toBeHidden();
		await expect(fixOpen(page)).toBeFocused();
		expect((await stored(squat.second))[0]!.reps).toBe(5);
		// Opened again, it starts at the first step.
		await fixOpen(page).click();
		await expect(fixSheet(page).getByRole('heading', { name: 'Fix this session' })).toBeVisible();
	});

	test('Fix, Which set? and the editor pass axe in the dark and the light theme', async ({
		page
	}) => {
		test.slow();
		await gotoHydrated(page, path); // localStorage is read on an app page, not on about:blank
		await auditSheet(page, path, async () => {
			await fixOpen(page).click();
			await expect(fixSheet(page).getByTestId('fix-change-set')).toBeVisible();
		});
		await auditSheet(page, path, () => openWhichSet(page));
		await auditSheet(page, path, () => openEditor(page));
	});

	test.describe('at a desk', () => {
		test.use(DESKTOP);

		test('Fix ends the top row beside the when-line, and the same flow saves a change', async ({
			page
		}) => {
			await gotoHydrated(page, path);
			const fix = (await fixOpen(page).boundingBox())!;
			const when = (await detail(page).getByTestId('workout-when').boundingBox())!;
			const body = (await detail(page).boundingBox())!;
			const title = (await detail(page).getByRole('heading', { level: 2 }).boundingBox())!;
			// The same row (their middles within 2 px), Fix at its end, the title under both.
			expect(Math.abs(fix.y + fix.height / 2 - (when.y + when.height / 2))).toBeLessThanOrEqual(2);
			expect(fix.x).toBeGreaterThan(when.x);
			expect(fix.x + fix.width).toBeLessThanOrEqual(body.x + body.width + 1);
			expect(title.y).toBeGreaterThanOrEqual(
				Math.max(fix.y + fix.height, when.y + when.height) - 1
			);

			await openEditor(page);
			// A 480 px dialog, centred; never the 496 px panel at the window's side.
			const sheet = (await editor(page).locator(':scope > .sheet').boundingBox())!;
			expect(Math.abs(sheet.width - 480)).toBeLessThanOrEqual(2);
			await enter(page, 'edit-amount', '6');
			await editor(page).getByTestId('save-set').click();
			await expect(editor(page)).toBeHidden();
			await expect(toastWith(page, 'Set 2 of back squat changed')).toBeVisible();
			await expect(fixOpen(page)).toBeFocused();
			expect((await stored(squat.second))[0]!.reps).toBe(6);
		});
	});
});

test.describe('a run and a class', () => {
	test('offer no Fix', async ({ page }) => {
		const run = runWorkout(Date.now() - 2 * DAY);
		const thai = classWorkout(Date.now() - 3 * DAY);
		await sync(page, [...run.mutations, ...thai.mutations]);
		for (const [workoutId, rows] of [
			[run.workoutId, 'workout-segments'],
			[thai.workoutId, 'workout-numbers']
		] as const) {
			await gotoHydrated(page, `${HISTORY}/${workoutId}`);
			await expect(detail(page).getByTestId(rows)).toBeVisible();
			await expect(fixOpen(page)).toHaveCount(0);
		}
	});
});
