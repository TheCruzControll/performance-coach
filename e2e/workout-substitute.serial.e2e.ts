/**
 * The exercise sheet on /workout (ExerciseActionsSheet, AlternativeList and Fix in
 * fix/structure.ts, v2/11f), against the real server and the server's own kit (startFromKit):
 * - The exercise line opens a dialog named after the exercise, with its rows in Paper's order.
 * - Swap it for today swaps for this session only, with reason equipment_unavailable: the
 *   substitute logs as itself, never with the planned exercise's load, shows its own last session
 *   in the set's hint (fetched and attached), or 'No earlier sets on this device' offline; SQL
 *   holds today's substitution only.
 * The options open from the set screen's label line, and All exercises moves between exercises
 * (v2/10d).
 * - Don't give me this again asks first: Cancel changes nothing; confirmed, the dislike is a
 *   preference, the plan swaps from today, and Profile → Exercises lists it.
 * - An assisted alternative logs assistance; with nothing that fits, the sheet says why and offers
 *   Add my own exercise and Skip the exercise; Skip exercise (What happened?'s) skips what is left
 *   and moves on; a refused swap or dislike is fixed from the sync sheet.
 * - axe in both themes, the screens, and the desktop dialog with its keyboard and hover.
 * A refused swap is injected naming an exercise id the server cannot know (not a uuid), so the
 * schemas refuse it at payload.toExerciseId; a refused dislike names the plank, which is no
 * alternative to the leg press, so the plan's swap refuses it.
 * Serial: programs, workouts and the profile are the one owner's.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { Mutation, StrengthKit, SyncResponse } from '../src/lib/domain/workout';
import { createMutation } from '../src/lib/domain/workout/mutations';
import { DESKTOP, expectNoSideScroll } from './desktop';
import { PROGRAM_TZ, type SeededProgram } from './program-support';
import {
	captureScreen,
	gotoHydrated,
	profileAction,
	query,
	resetTrainingProfile,
	SAME_ORIGIN
} from './support';
import {
	afterDone,
	closeSheet,
	enterNumbers,
	exerciseName,
	goToExercise,
	injectMutation,
	openSets,
	readOutbox,
	setRows
} from './workout-support';
import { startFromKit } from './workout-start-support';

test.use({ timezoneId: PROGRAM_TZ });

test.beforeEach(async () => {
	await resetTrainingProfile();
});

const DAY = 24 * 60 * 60 * 1000;

const main = (page: Page) => page.getByTestId('workout-main');
const heading = exerciseName;
/** The set screen (v2/10d): its numerals, its hint, its quiet slot line, and Done. */
const setScreen = (page: Page) => main(page).getByTestId('set-logger');
const xl = (page: Page) => setScreen(page).getByTestId('set-xl-value');
const hint = (page: Page) => setScreen(page).getByTestId('set-hint');
const slotState = (page: Page) => setScreen(page).getByTestId('slot-state');
const sheet = (page: Page) => page.getByTestId('exercise-actions-sheet');
const option = (page: Page, name: string) =>
	sheet(page)
		.getByTestId('alternative')
		.filter({ has: page.getByText(name, { exact: true }) });

/** The id of the catalogue exercise with this key. */
async function exerciseId(key: string): Promise<string> {
	const [row] = await query<{ id: string }>(
		'select id from exercises where owner_id is null and key = $1',
		[key]
	);
	if (!row) throw new Error(`no catalogue exercise '${key}'`);
	return row.id;
}

const goTo = goToExercise;

/** Opens the exercise sheet from the set's label line and picks one of its rows. */
async function act(page: Page, action: string) {
	await setScreen(page).getByTestId('exercise-line').click();
	await expect(sheet(page)).toBeVisible();
	await sheet(page).getByTestId(`action-${action}`).click();
}

/**
 * A finished ad-hoc workout yesterday with one set of `key`, through the real sync API: that
 * exercise's last session.
 */
async function history(page: Page, key: string, weight: number, reps: number) {
	const workoutId = crypto.randomUUID();
	const at = (minutes: number) => new Date(Date.now() - DAY + minutes * 60_000).toISOString();
	const mutations: Mutation[] = [
		createMutation('workout.start', {
			workoutId,
			at: at(0),
			payload: {
				kind: 'strength',
				title: 'Legs',
				sessionType: 'strength',
				discipline: 'strength',
				plannedSessionId: null,
				plannedLineage: null,
				programId: null
			}
		}),
		createMutation('set.log', {
			workoutId,
			at: at(5),
			payload: {
				position: 1,
				plannedLineage: null,
				setIndex: 1,
				exerciseId: await exerciseId(key),
				reps,
				seconds: null,
				metres: null,
				weight,
				assistance: null,
				unit: 'kg',
				rpe: 8,
				missedReps: 0,
				isWarmup: false,
				isExtra: false
			}
		}),
		createMutation('workout.finish', { workoutId, at: at(30), payload: {} })
	];
	const response = await page.request.post('/api/workouts/sync', {
		headers: SAME_ORIGIN,
		data: { v: 1, mutations }
	});
	expect(response.status()).toBe(200);
	const { results } = (await response.json()) as SyncResponse;
	expect(results.map((r) => r.status)).toEqual(['applied', 'applied', 'applied']);
}

const substitutions = (workoutId: string) =>
	query<{
		id: string;
		reason: string;
		position: number;
		lineage: string | null;
		from_key: string;
		to_key: string;
	}>(
		`select s.client_mutation_id as id, s.reason, s.exercise_position as position,
		        s.planned_exercise_lineage_id as lineage, f.key as from_key, t.key as to_key
		   from workout_substitutions s
		   join workouts w on w.id = s.workout_id
		   join exercises f on f.id = s.from_exercise_id
		   join exercises t on t.id = s.to_exercise_id
		  where w.client_id = $1 and s.deleted_at is null`,
		[workoutId]
	);

const preferences = () =>
	query<{ exercise: string; sentiment: string; source: string }>(
		'select exercise, sentiment, source from exercise_preferences order by exercise'
	);

const versions = async () =>
	(await query<{ n: number }>('select max(number)::int as n from program_versions'))[0]!.n;

/** Each version's exercise names in a session, oldest first. */
const exercisesIn = (lineage: string) =>
	query<{ number: number; names: string[] }>(
		`select v.number, array_agg(x.name order by pe.position) as names
		   from planned_sessions s
		   join program_version_weeks vw on vw.week_id = s.week_id
		   join program_versions v on v.id = vw.version_id
		   join planned_exercises pe on pe.session_id = s.id
		   join exercises x on x.id = pe.exercise_id
		  where s.lineage_id = $1
		  group by v.number
		  order by v.number`,
		[lineage]
	);

/** Next week's 'Lower body & pull'. */
const nextWeek = (program: SeededProgram) =>
	program.sessions.filter((s) => s.title === 'Lower body & pull')[1]!;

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

/** Leg press's last session, 200 kg × 10, for the kit to carry. */
const legPressHistory = (page: Page) => () => history(page, 'leg_press', 200, 10);

test.describe('the exercise sheet', () => {
	test('is named after the exercise, with its rows in Paper’s order and none of v1’s', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		await expect(heading(page)).toHaveText('Back squat');
		await setScreen(page).getByTestId('exercise-line').click();
		await expect(page.getByRole('dialog', { name: 'Back squat' })).toBeVisible();

		const ids = await sheet(page)
			.locator('[data-testid^="action-"], [data-testid="ask-coach"]')
			.evaluateAll((rows) => rows.map((row) => row.getAttribute('data-testid')));
		expect(ids).toEqual([
			'action-machine_unavailable',
			'action-plates',
			'action-note',
			'ask-coach',
			'action-dislike'
		]);
		await expect(sheet(page).getByTestId('action-machine_unavailable')).toHaveText(
			'Swap it for today'
		);
		await expect(sheet(page).getByTestId('action-plates')).toHaveText(/^\s*Plates for /);
		await expect(sheet(page).getByTestId('action-note')).toHaveText('Add a note');
		await expect(sheet(page).getByTestId('ask-coach')).toHaveText('Ask the coach about it');
		await expect(sheet(page).getByTestId('action-dislike')).toHaveText('Don’t give me this again');
		// With a planned set at hand, This hurts and Skip exercise are What happened?'s; Suggest an
		// alternative is Swap's.
		for (const gone of ['suggest_alternative', 'pain', 'skip'])
			await expect(sheet(page).getByTestId(`action-${gone}`)).toHaveCount(0);
		// Escape closes the whole sheet: no row goes back.
		await closeSheet(page, 'exercise-actions-sheet');
	});

	test('the swap says why each alternative fits, what it needs and its last time', async ({
		page,
		request
	}) => {
		await startFromKit(page, request, {
			before: async () => {
				await legPressHistory(page)();
				await history(page, 'hack_squat', 140, 8);
			}
		});
		await goTo(page, 'Leg press');
		await act(page, 'machine_unavailable');
		await expect(option(page, 'Hack squat')).toContainText('last time 140 kg × 8 reps');
		await expect(option(page, 'Hack squat')).toContainText(/ · /);
		// The equipment reads in a sentence, in lower case: 'needs machines'.
		await expect(option(page, 'Hack squat')).toContainText(/[Nn]eeds [a-z]/);
		await expect(sheet(page).getByTestId('swap-add-own')).toHaveText('Add my own');
		// A swap is not a lasting change: nothing in the sheet asks first.
		await expect(sheet(page)).not.toHaveAccessibleDescription(/Today you’ll do/);
	});
});

test.describe('machine unavailable', () => {
	test('swaps for this session only: the substitute logs as itself, never with the planned load', async ({
		page,
		request
	}, testInfo) => {
		const { workoutId, kit, program } = await startFromKit(page, request, {
			before: legPressHistory(page)
		});
		await goTo(page, 'Leg press');
		await expect(hint(page)).toContainText('200 kg × 10');
		await expect(xl(page)).toHaveText('200');

		await act(page, 'machine_unavailable');
		await expect(sheet(page).getByRole('heading', { name: 'Swap leg press' })).toBeVisible();
		await expect(sheet(page).getByText('Just for today. Your plan stays the same.')).toBeVisible();
		await expect(option(page, 'Hack squat')).toContainText(/needs /i);
		await captureScreen(page, testInfo, 'workout-substitute');
		await option(page, 'Hack squat').click();
		await expect(sheet(page)).toBeHidden();

		await expect(heading(page)).toHaveText('Hack squat');
		await expect(slotState(page)).toHaveText('Swapped for this session, instead of Leg press');
		// Its own last session: none, so nothing to start from but the effort (W5).
		await expect(hint(page)).toHaveText(/^\s*Find a weight that feels like \d+ of 10\./);
		await expect(setScreen(page)).not.toContainText('200 kg');
		await expect(xl(page)).toHaveText('—');

		await enterNumbers(page, { load: '120' });
		await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page);
		await synced(page);

		const hack = await exerciseId('hack_squat');
		const sets = await query<{ exercise_id: string; weight: number }>(
			`select r.exercise_id, r.weight::float8 as weight
			   from set_records r join workouts w on w.id = r.workout_id
			  where w.client_id = $1 and r.exercise_position = 2`,
			[workoutId]
		);
		expect(sets).toEqual([{ exercise_id: hack, weight: 120 }]);
		const legPress = (kit as StrengthKit).exercises.find((e) => e.exercise.key === 'leg_press')!;
		expect(await substitutions(workoutId)).toEqual([
			{
				id: expect.any(String),
				reason: 'equipment_unavailable',
				position: legPress.position,
				lineage: legPress.plannedLineage,
				from_key: 'leg_press',
				to_key: 'hack_squat'
			}
		]);
		expect(await preferences()).toEqual([]);
		expect(await versions()).toBe(1);
		const week2 = await exercisesIn(nextWeek(program).lineage);
		expect(week2).toHaveLength(1);
		expect(week2[0]!.names).toContain('Leg press');
	});

	test('a load entered for the planned exercise never carries into the substitute', async ({
		page,
		request
	}) => {
		await startFromKit(page, request, { before: legPressHistory(page) });
		await goTo(page, 'Leg press');
		await enterNumbers(page, { load: '230' });
		await expect(xl(page)).toHaveText('230');

		await act(page, 'machine_unavailable');
		await option(page, 'Hack squat').click();
		await expect(heading(page)).toHaveText('Hack squat');
		await expect(xl(page)).not.toHaveText('230');
	});

	test('Plates for a substitute with no weight yet reads this bar, never the planned exercise’s weight', async ({
		page,
		request
	}) => {
		await startFromKit(page, request, { before: legPressHistory(page) });
		await goTo(page, 'Leg press');
		await enterNumbers(page, { load: '230' });
		await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page);
		await goTo(page, 'Leg press');

		await act(page, 'machine_unavailable');
		await option(page, 'Hack squat').click();
		await expect(heading(page)).toHaveText('Hack squat');
		await expect(xl(page)).toHaveText('—');

		await setScreen(page).getByTestId('exercise-line').click();
		await expect(sheet(page).getByTestId('action-plates')).toHaveText('Plates for this bar');
		await expect(sheet(page).getByTestId('action-plates')).not.toContainText(/230|200/);
		// With a weight at hand it is that weight.
		await closeSheet(page, 'exercise-actions-sheet');
		await enterNumbers(page, { load: '120' });
		await setScreen(page).getByTestId('exercise-line').click();
		await expect(sheet(page).getByTestId('action-plates')).toHaveText('Plates for 120 kg');
		await closeSheet(page, 'exercise-actions-sheet');

		// With no set at hand it is the heaviest working set this exercise itself logged: the Hack
		// squat's 120 kg, never the planned leg press's 230 kg that shares the slot.
		const atHackSquat = async () =>
			(await setScreen(page).isVisible()) &&
			(await heading(page).textContent())?.trim() === 'Hack squat';
		for (let n = 0; n < 4 && (await atHackSquat()); n++) {
			await setScreen(page).getByTestId('complete-set').click();
			await afterDone(page);
		}
		await goTo(page, 'Hack squat');
		await main(page).getByTestId('exercise-state').getByTestId('exercise-line').click();
		await expect(sheet(page).getByTestId('action-plates')).toHaveText('Plates for 120 kg');
	});

	test('a substitute’s set rows and logger never show the planned load; logged sets stay', async ({
		page,
		request
	}) => {
		// Last session's 100 kg × 5 at RPE 8 is the estimate the back-offs' ≈ 97.5 kg comes from.
		await startFromKit(page, request, { before: () => history(page, 'back_squat', 100, 5) });
		await expect(heading(page)).toHaveText('Back squat');
		await enterNumbers(page, { load: '100' });
		await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page);
		await openSets(page);
		await expect(setRows(page).nth(1)).toContainText('≈ 97.5 kg');
		await closeSheet(page, 'sets-sheet');
		// The back-off's load is worked out from today's top set (prefill.ts); the hint reads last
		// time, which says more than where the load comes from (12, 13). The plan's estimate stays
		// in Sets so far.
		await expect(hint(page)).toContainText('100 kg × 5');
		const backOff = (await xl(page).textContent())!.trim();

		await act(page, 'machine_unavailable');
		await sheet(page).getByTestId('alternative').first().click();
		await expect(sheet(page)).toBeHidden();
		await expect(heading(page)).not.toHaveText('Back squat');
		await openSets(page);
		await expect(setRows(page).first()).toContainText('100 kg ×');
		await expect(setRows(page).filter({ hasText: '≈' })).toHaveCount(0);
		await closeSheet(page, 'sets-sheet');
		// The substitute's own load: neither the plan's estimate nor the squat's back-off.
		await expect(xl(page)).not.toHaveText('97.5');
		await expect(xl(page)).not.toHaveText(backOff);
		await expect(setScreen(page)).not.toContainText('estimated max');
	});

	test('shows the substitute’s own last session inline, attached so a reload keeps it', async ({
		page,
		request
	}) => {
		await startFromKit(page, request, {
			before: async () => {
				await legPressHistory(page)();
				await history(page, 'hack_squat', 140, 8);
			}
		});
		await goTo(page, 'Leg press');
		await act(page, 'machine_unavailable');
		await option(page, 'Hack squat').click();

		await expect(hint(page)).toContainText(/(yesterday|earlier today|last time) 140 kg × 8/i);
		await expect(hint(page)).not.toContainText('200 kg');
		await expect(xl(page)).toHaveText('140');

		await page.reload();
		await expect(page.locator('main#main[data-store]')).toBeAttached();
		await expect(heading(page)).toHaveText('Hack squat');
		await expect(hint(page)).toContainText('140 kg × 8');
	});

	test('offline, the substitute’s load comes from its last top set, and the swap syncs once back online', async ({
		page,
		context,
		request
	}) => {
		const { workoutId } = await startFromKit(page, request, {
			before: () => history(page, 'hack_squat', 140, 8)
		});
		await goTo(page, 'Leg press');
		// The sheets' code is loaded online; a device offline from the start has it precached.
		await enterNumbers(page, { load: '200' });
		await setScreen(page).getByTestId('exercise-line').click();
		await expect(sheet(page)).toBeVisible();
		await context.setOffline(true);
		await sheet(page).getByTestId('action-machine_unavailable').click();
		await option(page, 'Hack squat').click();
		await expect(heading(page)).toHaveText('Hack squat');
		// Its last session cannot be fetched offline, but the kit holds its last top set, which
		// gives the load: the hint says where it comes from, which says more than that this device
		// holds no earlier sets of it (12, 13's order), and never the leg press's 200 kg.
		await expect(hint(page)).toHaveText(/^\s*Effort \d+ · from its last top set\s*$/);
		await expect(hint(page)).not.toContainText('140 kg × 8');
		await expect(xl(page)).not.toHaveText('200');
		await expect
			.poll(async () => (await readOutbox(page)).map((e) => e.envelope.type))
			.toEqual(['exercise.substitute']);

		await context.setOffline(false);
		await synced(page);
		const rows = await substitutions(workoutId);
		expect(rows.map((r) => [r.reason, r.to_key])).toEqual([
			['equipment_unavailable', 'hack_squat']
		]);
	});
});

test.describe("I don't like this exercise", () => {
	test('asks first: Cancel changes nothing', async ({ page, request }, testInfo) => {
		const { workoutId } = await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await act(page, 'dislike');
		// A lasting dislike lists the replacements only: Add my own is for a swap, or when none fits.
		await expect(sheet(page).getByTestId('swap-add-own')).toHaveCount(0);
		await option(page, 'Hack squat').click();
		await expect(sheet(page).getByRole('heading', { name: 'No more leg press?' })).toBeVisible();
		// The sentence is the dialog's description, so it is heard with the title.
		await expect(sheet(page)).toHaveAccessibleDescription(
			'Today you’ll do hack squat, and your plan uses it from today. You can undo this in Profile.'
		);
		await expect(sheet(page).getByTestId('dislike-confirm')).toHaveText('Stop giving it to me');
		// The safe control has the focus: Enter never confirms a lasting change.
		await expect(sheet(page).getByTestId('dislike-cancel')).toBeFocused();
		await captureScreen(page, testInfo, 'workout-dislike-confirm');
		await sheet(page).getByTestId('dislike-cancel').click();
		await expect(sheet(page)).toBeHidden();

		await expect(heading(page)).toHaveText('Leg press');
		await expect(slotState(page)).toHaveCount(0);
		expect(await readOutbox(page)).toEqual([]);
		expect(await substitutions(workoutId)).toEqual([]);
		expect(await preferences()).toEqual([]);
	});

	test('confirmed: a lasting dislike, the plan swaps from today, and Profile lists it', async ({
		page,
		request
	}) => {
		const { workoutId, program } = await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await act(page, 'dislike');
		await option(page, 'Hack squat').click();
		await sheet(page).getByTestId('dislike-confirm').click();
		await expect(sheet(page)).toBeHidden();
		await expect(heading(page)).toHaveText('Hack squat');
		await expect(slotState(page)).toHaveText("Won't be prescribed again, instead of Leg press");
		await synced(page);

		expect(await preferences()).toEqual([
			{ exercise: 'Leg press', sentiment: 'dislike', source: 'workout' }
		]);
		expect((await substitutions(workoutId)).map((r) => r.reason)).toEqual(['dislike']);
		expect(await versions()).toBe(2);
		const week2 = nextWeek(program);
		const latest = (await exercisesIn(week2.lineage)).at(-1)!;
		expect(latest.number).toBe(2);
		expect(latest.names).toContain('Hack squat');
		expect(latest.names).not.toContain('Leg press');

		await gotoHydrated(page, `/train/session/${week2.lineage}`);
		// Its exercises' rows, by name.
		const row = (name: string) =>
			page.getByTestId('exercise').filter({ has: page.getByText(name, { exact: true }) });
		await expect(row('Hack squat')).toBeVisible();
		await expect(row('Leg press')).toHaveCount(0);
		await gotoHydrated(page, '/profile/exercises');
		await expect(page.getByTestId('dislikes')).toContainText('Leg press');
	});
});

test.describe('other cases', () => {
	test('an assisted alternative asks for assistance and stores it, with no weight or e1RM', async ({
		page,
		request
	}) => {
		const { workoutId } = await startFromKit(page, request);
		await goTo(page, 'Pull-up');
		await act(page, 'machine_unavailable');
		await expect(sheet(page).getByRole('heading', { name: 'Swap pull-up' })).toBeVisible();
		await option(page, 'Assisted pull-up').click();
		// The page behind the sheet stays inert until it has closed.
		await expect(sheet(page)).toBeHidden();
		// The superset's label comes first (4.4).
		await expect(heading(page)).toHaveText('A1 Assisted pull-up');

		// The set's numbers (N1) ask for the assistance, and no weight.
		await setScreen(page).getByTestId('set-xl').click();
		const numbers = page.getByTestId('stepper-sheet');
		const assistance = numbers.getByRole('spinbutton', { name: /Assistance/ });
		await expect(assistance).toBeVisible();
		await expect(numbers.getByRole('spinbutton', { name: /^Weight/ })).toHaveCount(0);
		await assistance.fill('20');
		await assistance.press('Enter');
		await numbers.getByTestId('use-numbers').click();
		await expect(numbers).toBeHidden();
		await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page);
		await synced(page);

		const rows = await query<{ assistance: number; weight: number | null; e1rm: number | null }>(
			`select r.assistance::float8 as assistance, r.weight::float8 as weight,
			        r.e1rm_kg::float8 as e1rm
			   from set_records r
			   join workouts w on w.id = r.workout_id
			   join exercises x on x.id = r.exercise_id
			  where w.client_id = $1 and x.key = 'assisted_pull_up'`,
			[workoutId]
		);
		expect(rows).toEqual([{ assistance: 20, weight: null, e1rm: null }]);
	});

	test('Swap it for today leaves out what a knee injury rules out', async ({ page, request }) => {
		// A moderate knee injury leaves out deep knee bends (avoidance.ts); the hack squat is one.
		await startFromKit(page, request, {
			before: () =>
				profileAction(request, '/profile/injuries?/save', {
					injuries: [
						{
							bodyArea: 'knee',
							side: 'left',
							severity: 'moderate',
							avoid: [],
							notes: null,
							active: true
						}
					]
				})
		});
		await goTo(page, 'Leg press');
		await act(page, 'machine_unavailable');
		await expect(sheet(page).getByTestId('alternative').first()).toBeVisible();
		await expect(option(page, 'Hack squat')).toHaveCount(0);
	});

	test('with bodyweight only nothing fits the power clean: why, and Skip exercise', async ({
		page,
		request
	}, testInfo) => {
		await profileAction(request, '/profile/equipment?/save', {
			gymType: 'none',
			equipment: [],
			homeEquipment: [],
			notes: null
		});
		await startFromKit(page, request, {
			fixture: 'hybrid',
			pick: (p) => p.sessions.find((s) => s.title === 'Full body')
		});
		await goTo(page, 'Power clean');
		await act(page, 'machine_unavailable');
		await expect(
			sheet(page).getByRole('heading', { name: 'Nothing fits right now' })
		).toBeVisible();
		await expect(sheet(page).getByTestId('alternatives-empty')).toHaveText(
			'No alternative suits your equipment, injuries and preferences.'
		);
		await expect(sheet(page).getByTestId('alternatives-blocked')).toContainText(/Needs/);
		await expect(sheet(page).getByTestId('alternative')).toHaveCount(0);
		await expect(sheet(page).getByTestId('empty-add-own')).toHaveText('Add my own exercise');
		await expect(sheet(page).getByTestId('empty-skip')).toHaveText('Skip power clean');
		await captureScreen(page, testInfo, 'workout-substitute-empty');
		await audit(page, 'the empty alternatives');

		await sheet(page).getByTestId('empty-skip').click();
		await expect(sheet(page)).toBeHidden();
		await expect(heading(page)).not.toHaveText('Power clean');
	});

	test('Skip exercise skips the remaining sets and moves on', async ({ page, request }) => {
		const { workoutId } = await startFromKit(page, request);
		await expect(heading(page)).toHaveText('Back squat');
		// Skip exercise is What happened?'s now, not the exercise sheet's.
		await setScreen(page).getByTestId('set-more').click();
		await page.getByTestId('what-happened').getByTestId('happened-skip-exercise').click();
		await expect(page.getByTestId('what-happened')).toBeHidden();
		await expect(heading(page)).toHaveText('Leg press');
		await synced(page);
		const rows = await query<{ skipped: boolean }>(
			`select r.is_skipped as skipped
			   from set_records r join workouts w on w.id = r.workout_id
			  where w.client_id = $1 and r.exercise_position = 1`,
			[workoutId]
		);
		expect(rows.length).toBeGreaterThan(0);
		expect(rows.every((r) => r.skipped)).toBe(true);
		await goTo(page, 'Back squat');
		const state = main(page).getByTestId('exercise-state');
		await expect(state.getByTestId('exercise-done')).toHaveText('Skipped');
		await expect(main(page).getByTestId('exercise-line')).toHaveCount(0);
	});

	test('a refused swap: Fix reopens the alternatives with why, and the choice lands once', async ({
		page,
		request
	}) => {
		const { workoutId, kit } = await startFromKit(page, request);
		const legPress = (kit as StrengthKit).exercises.find((e) => e.exercise.key === 'leg_press')!;
		const refused = createMutation('exercise.substitute', {
			workoutId,
			at: new Date().toISOString(),
			payload: {
				position: legPress.position,
				plannedLineage: legPress.plannedLineage,
				fromExerciseId: legPress.exercise.id,
				toExerciseId: 'not-an-exercise',
				reason: 'owner_choice'
			}
		});
		await injectMutation(page, refused);
		await fix(page);

		const fixSheet = page.getByTestId('substitute-fix');
		await expect(fixSheet).toBeVisible();
		await expect(fixSheet.getByTestId('alternatives-error')).toBeVisible();
		await expect(fixSheet.getByTestId('alternatives-error')).toContainText('Not sent. ');
		await fixSheet
			.getByTestId('alternative')
			.filter({ has: page.getByText('Hack squat', { exact: true }) })
			.click();
		await synced(page);
		const rows = await substitutions(workoutId);
		expect(rows).toEqual([
			expect.objectContaining({ id: refused.id, reason: 'owner_choice', to_key: 'hack_squat' })
		]);
	});

	test("a refused dislike: 'Just swap it today' lands as today's swap, with no preference", async ({
		page,
		request
	}) => {
		const { workoutId, kit } = await startFromKit(page, request);
		const legPress = (kit as StrengthKit).exercises.find((e) => e.exercise.key === 'leg_press')!;
		// The plank is no alternative to the leg press: the plan's swap refuses it.
		const refused = createMutation('exercise.dislike', {
			workoutId,
			at: new Date().toISOString(),
			payload: {
				position: legPress.position,
				plannedLineage: legPress.plannedLineage,
				fromExerciseId: legPress.exercise.id,
				toExerciseId: await exerciseId('plank'),
				note: null
			}
		});
		await injectMutation(page, refused);
		await fix(page, 'Just swap it today');
		await synced(page);

		expect(await substitutions(workoutId)).toEqual([
			expect.objectContaining({ id: refused.id, reason: 'situational', to_key: 'plank' })
		]);
		expect(await preferences()).toEqual([]);
		expect(await versions()).toBe(1);
	});

	test('the sheet passes axe in dark and light, at its rows, its alternatives and its confirmation', async ({
		page,
		request
	}) => {
		await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await setScreen(page).getByTestId('exercise-line').click();
		await expect(sheet(page)).toBeVisible();
		await audit(page, 'the exercise sheet');
		await sheet(page).getByTestId('action-machine_unavailable').click();
		await expect(sheet(page).getByTestId('alternative').first()).toBeVisible();
		await audit(page, 'the alternatives');
		await sheet(page).getByTestId('alternative').first().click();
		await expect(sheet(page)).toBeHidden();
		await setScreen(page).getByTestId('exercise-line').click();
		await sheet(page).getByTestId('action-dislike').click();
		await sheet(page).getByTestId('alternative').first().click();
		await expect(sheet(page)).toHaveAccessibleDescription(/^Today you’ll do /);
		await audit(page, 'the dislike’s confirmation');
	});
});

/** Opens the sync sheet and taps the refused change's Fix (or its one-tap rewrite). */
async function fix(page: Page, label = 'Fix it') {
	const pill = page.getByTestId('sync-pill');
	await expect(pill).toHaveText('1 needs attention', { timeout: 15_000 });
	await pill.click();
	const issue = page.getByTestId('sync-sheet').getByTestId('sync-issue');
	await expect(issue).toHaveCount(1);
	await expect(issue.getByTestId('fix-change')).toHaveText(label);
	await issue.getByTestId('fix-change').click();
}

test.describe('desktop', () => {
	test.use(DESKTOP);

	test('the sheet is a dialog: options by Tab and arrows, with hover and focus states', async ({
		page,
		request
	}, testInfo) => {
		await startFromKit(page, request);
		await goTo(page, 'Leg press');
		await act(page, 'machine_unavailable');
		const dialog = page.getByRole('dialog', { name: 'Swap leg press' });
		await expect(dialog).toBeVisible();
		const options = sheet(page).getByTestId('alternative');
		await expect(options.first()).toBeFocused();
		const count = await options.count();
		expect(count).toBeGreaterThan(1);

		await page.keyboard.press('Tab');
		await expect(options.nth(1)).toBeFocused();
		await page.keyboard.press('ArrowUp');
		await expect(options.first()).toBeFocused();
		await page.keyboard.press('ArrowDown');
		await expect(options.nth(1)).toBeFocused();
		await page.keyboard.press('End');
		await expect(options.nth(count - 1)).toBeFocused();
		await page.keyboard.press('Home');
		await expect(options.first()).toBeFocused();
		// A keyboard focus shows a ring on every option.
		for (let i = 0; i < count; i++) {
			if (i > 0) await page.keyboard.press('ArrowDown');
			await expect(options.nth(i)).toHaveCSS('outline-style', 'solid');
		}

		// Hover tints the option's row (MenuRow's surface-2).
		const last = options.nth(count - 1);
		await page.keyboard.press('Home');
		const before = await last.evaluate((el) => getComputedStyle(el).backgroundColor);
		await last.hover();
		await expect
			.poll(() => last.evaluate((el) => getComputedStyle(el).backgroundColor))
			.not.toBe(before);
		// Tab goes on from the last option to Add my own.
		await page.keyboard.press('End');
		await page.keyboard.press('Tab');
		await expect(sheet(page).getByTestId('swap-add-own')).toBeFocused();
		await expectNoSideScroll(page);
		await captureScreen(page, testInfo, 'workout-substitute-desktop');
	});
});
