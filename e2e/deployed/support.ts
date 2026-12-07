/**
 * What the deployed golden path (journey.deployed.ts) may use: the browser, and the app's own
 * screens, the way the owner uses them. It also runs against a real deployment, where nothing else
 * exists (docs/testing.md, "Deployed runs"), so it never reads or writes a database, never calls a
 * test-only route, and never sends a request the page itself does not send. It imports nothing that
 * does: not ../support.ts (Postgres), ../time-travel.ts or any helper built on them. The virtual
 * authenticator comes from ../virtual-authenticator.ts, which is CDP only.
 *
 * Its waits are bounded for a deployment's round trips: `expect` here waits up to EXPECT_MS.
 */
import { writeFileSync } from 'node:fs';
import {
	expect as base,
	type BrowserContext,
	type Locator,
	type Page,
	type TestInfo
} from '@playwright/test';

/** A deployment answers slower than a local build (cold starts, a remote database). */
export const EXPECT_MS = 15_000;
export const expect = base.configure({ timeout: EXPECT_MS });

export { addVirtualAuthenticator, type VirtualAuthenticator } from '../virtual-authenticator';

/** The four tabs of the tab bar. */
export const TABS = {
	Today: '/today',
	Train: '/train',
	Progress: '/progress',
	Coach: '/coach'
} as const;
export type Tab = keyof typeof TABS;

/** A tab, from the tab bar, landing on its root. */
export async function openTab(page: Page, tab: Tab): Promise<void> {
	await page
		.getByRole('navigation', { name: 'Primary' })
		.getByRole('link', { name: tab, exact: true })
		.click();
	await expect(page).toHaveURL(new RegExp(`${TABS[tab]}$`));
}

/** Open a page and wait until it has hydrated: once the network settles, its code has run. */
export async function gotoHydrated(page: Page, path: string): Promise<void> {
	await page.goto(path);
	await page.waitForLoadState('networkidle');
}

/**
 * A browser without conditional UI (passkeys offered in autofill), so the sign-in button is the
 * way in. The sign-in screen starts no conditional request since v2/04a; Chromium's virtual
 * authenticator would answer one at once, so this keeps one that came back from signing in on its
 * own the moment the screen opens.
 */
export async function withoutPasskeyAutofill(context: BrowserContext): Promise<void> {
	await context.addInitScript(() => {
		if (typeof PublicKeyCredential === 'undefined') return;
		Object.defineProperty(PublicKeyCredential, 'isConditionalMediationAvailable', {
			value: async () => false
		});
	});
}

/**
 * Every console error and uncaught exception the page shows, written as they come to
 * browser-errors.txt beside the screens, so a failed run keeps them too. They are kept for the
 * comparison, not asserted: a deployment can log what the local build never does (a host's injected
 * script refused by the CSP, say).
 */
export function keepBrowserErrors(page: Page, testInfo: TestInfo): void {
	const file = testInfo.outputPath('browser-errors.txt');
	const errors: string[] = [];
	const write = () => writeFileSync(file, `${errors.join('\n') || 'none'}\n`);
	write();
	page.on('console', (msg) => {
		if (msg.type() !== 'error') return;
		errors.push(`console.error: ${msg.text()}`);
		write();
	});
	page.on('pageerror', (err) => {
		errors.push(`pageerror: ${err.message}`);
		write();
	});
}

/**
 * Each step's screen, named, in the test's output folder beside the run's video and trace, which
 * Playwright keeps whether the test passes or fails.
 */
export async function shoot(page: Page, testInfo: TestInfo, name: string): Promise<void> {
	await page.screenshot({ path: testInfo.outputPath(`${name}.png`), animations: 'disabled' });
}

/** Today's date on this device's calendar (ISO), as the app's own requests send it. */
export const deviceToday = (page: Page): Promise<string> =>
	page.evaluate(() => new Date().toLocaleDateString('en-CA'));

/** Types a value into a stepper or a field, as the owner does by tapping it. */
export async function enter(field: Locator, value: string): Promise<void> {
	await field.click();
	await field.fill(value);
	await field.press('Enter');
}

/** `text` as a regular expression that matches it literally. */
export const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 'Sunday' for an ISO date: its weekday on the calendar, wherever this runs. */
export function weekdayName(date: string): string {
	const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
	return names[new Date(`${date}T00:00:00Z`).getUTCDay()]!;
}

// ---- Onboarding ----------------------------------------------------------------------------------

/** The step's editor has loaded in place of its skeleton. */
export async function stepReady(page: Page, step: string): Promise<void> {
	await expect(page.locator(`.step[data-step="${step}"]`)).toBeVisible();
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
}

/** Continue (or Skip) and land on the next step, ready. */
export async function moveOn(page: Page, button: 'continue' | 'skip', to: string): Promise<void> {
	await page.getByTestId(button === 'continue' ? 'step-continue' : 'step-skip').click();
	await expect(page).toHaveURL(new RegExp(`/onboarding/${to}$`));
	await stepReady(page, to);
}

export type NewGoal = { title: string; discipline: string } & (
	{ event: string; date: string } | { focus: string; measure: string }
);

/**
 * A line of the goal form: open its sheet (titled with the line's word, matched whole: "Improve"
 * is a word of the form's own title too), answer it, and close it with Escape.
 */
async function answerLine(
	sheet: Locator,
	page: Page,
	label: string,
	answer: (line: Locator) => Promise<unknown>
): Promise<void> {
	await sheet.getByRole('button', { name: new RegExp(`^\\s*${label} `) }).click();
	const line = page.getByRole('dialog', { name: label, exact: true });
	await expect(line).toBeVisible();
	await answer(line);
	await page.keyboard.press('Escape');
	await expect(line).toBeHidden();
}

/**
 * Add a goal through the goals step: its way in (through "Add another goal" once there is a goal),
 * then onboarding's form, its name and its lines: an event with its date, or a general goal.
 */
export async function addGoal(page: Page, goal: NewGoal): Promise<void> {
	const kind = 'focus' in goal ? 'general' : 'event';
	const more = page.getByTestId('add-goal');
	if (await more.isVisible()) {
		await more.click();
		await page
			.getByRole('dialog', { name: 'What kind of goal?' })
			.getByTestId(`goal-path-${kind}`)
			.click();
	} else {
		await page.getByTestId(`goal-path-${kind}`).click();
	}
	const sheet = page.getByTestId('goal-sheet');
	const question = kind === 'event' ? 'What’s the event?' : 'What do you want to improve?';
	await expect(sheet.getByRole('heading', { name: question })).toBeVisible();
	await sheet.getByRole('textbox', { name: question, exact: true }).fill(goal.title);
	await answerLine(sheet, page, 'Training', (line) =>
		line.getByRole('checkbox', { name: goal.discipline, exact: true }).check()
	);
	if ('event' in goal) {
		await answerLine(sheet, page, 'When', (line) => line.getByLabel('Event date').fill(goal.date));
		// A suggested event fills Type and closes its sheet.
		await sheet.getByRole('button', { name: /^\s*Type / }).click();
		const type = page.getByRole('dialog', { name: 'Type', exact: true });
		await type.getByRole('button', { name: goal.event, exact: true }).click();
		await expect(type).toBeHidden();
	} else {
		await answerLine(sheet, page, 'Improve', (line) =>
			line.getByRole('textbox', { name: 'What to improve', exact: true }).fill(goal.focus)
		);
		await answerLine(sheet, page, 'Measured by', (line) =>
			line.getByRole('textbox', { name: 'How it’s measured', exact: true }).fill(goal.measure)
		);
	}
	await sheet.getByTestId('goal-save').click();
	await expect(sheet).toBeHidden();
}

/** One to seven in words, capitalised, as Days' button says them ("Six days, continue"). */
const DAY_COUNT = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven'];

/**
 * Onboarding's week, as ../support.ts's answerWeek answers it (which this may not import): tick
 * the days on Days, whose button says how many, and continue; keep Session length's suggestion and
 * continue; tick the times and continue. It leaves the step on Classes, its last question, with no
 * class, for the caller's Continue.
 */
export async function answerWeek(
	page: Page,
	week: { days: string[]; times?: string[] }
): Promise<void> {
	const next = page.getByTestId('step-continue');
	const question = (id: string) => page.locator(`.step[data-question="${id}"]`);
	await expect(question('days')).toBeVisible();
	const days = page.getByTestId('available-days');
	for (const day of week.days) await days.getByRole('checkbox', { name: day, exact: true }).check();
	const n = week.days.length;
	await expect(next).toHaveText(`${DAY_COUNT[n]} ${n === 1 ? 'day' : 'days'}, continue`);
	await next.click();
	await expect(question('length')).toBeVisible();
	await next.click();
	await expect(question('times')).toBeVisible();
	const times = page.getByTestId('preferred-times');
	for (const time of week.times ?? []) {
		await times.getByRole('checkbox', { name: time, exact: true }).check();
	}
	await next.click();
	await expect(question('classes')).toBeVisible();
}

/**
 * Onboarding's review reads `lines` exactly, as ../support.ts's expectReview reads it (which this
 * may not import): these lines and no other, in order, each by its key (test id `review-{key}`)
 * and its accessible name, the lead word then the answer.
 */
export async function expectReview(
	page: Page,
	lines: readonly (readonly [key: string, name: string])[]
): Promise<void> {
	const shown = page.getByTestId('section-editor').locator('[data-testid^="review-"]');
	await expect(shown).toHaveCount(lines.length);
	expect(
		await shown.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid'))),
		'the review’s lines, in order'
	).toEqual(lines.map(([key]) => `review-${key}`));
	for (const [key, name] of lines) {
		await expect(page.getByTestId(`review-${key}`), key).toHaveAccessibleName(name);
	}
}

/** An Experience row's level: open its sheet, pick the level, close it with Escape. */
export async function setLevel(page: Page, entry: Locator, level: string): Promise<void> {
	await entry.click();
	const sheet = page.getByRole('dialog');
	await sheet.getByRole('radio', { name: new RegExp(`^${level}\\b`) }).check();
	await page.keyboard.press('Escape');
	await expect(sheet).toBeHidden();
}

// ---- Train ---------------------------------------------------------------------------------------

/** One session line of the week Train shows, as the screen draws it. */
export interface SessionLine {
	title: string;
	/** Its day (ISO), the line's data-date. */
	date: string;
	status: string;
	href: string;
}

/** The week's session lines on Train, in day order. */
export function sessionLines(page: Page): Promise<SessionLine[]> {
	return page.getByTestId('session-card').evaluateAll((cards) =>
		cards.map((card) => ({
			title: card.querySelector('.title')?.textContent?.trim() ?? '',
			date: card.getAttribute('data-date') ?? '',
			status: card.getAttribute('data-status') ?? '',
			href: card.getAttribute('href') ?? ''
		}))
	);
}

/** The week's rest days on Train (ISO dates). */
export function restDays(page: Page): Promise<string[]> {
	return page
		.getByTestId('rest-day')
		.evaluateAll((days) => days.map((day) => day.getAttribute('data-date') ?? ''));
}

/** A session's exercise on its page: its name, and whether it is half of a superset (A1, A2). */
export interface PlannedExercise {
	name: string;
	superset: boolean;
}

/** Opens a session from Train's week by its line, as a tap does, and lands on its page. */
export async function openSession(page: Page, line: SessionLine): Promise<void> {
	await page.locator(`[data-testid="session-card"][href="${line.href}"]`).click();
	await expect(page).toHaveURL(new RegExp(`${line.href}$`));
	await expect(page.getByTestId('session-detail')).toBeVisible();
}

/** The exercises the open session's page lists, in order (none for a run or a class). */
export async function plannedExercises(page: Page): Promise<PlannedExercise[]> {
	await expect(page.getByTestId('session-detail')).toBeVisible();
	return page
		.getByTestId('session-detail')
		.getByTestId('exercise')
		.evaluateAll((rows) =>
			rows.map((row) => {
				const name = row.querySelector('.name')!;
				return {
					name: name.querySelector('[data-testid="exercise-name"]')!.textContent!.trim(),
					superset: name.querySelector('.label') !== null
				};
			})
		);
}

// ---- A strength workout ------------------------------------------------------------------------

const workoutMain = (page: Page) => page.getByTestId('workout-main');
/** The set at hand's screen (v2/10d): the set is the whole screen, with one Done. */
const setScreen = (page: Page) => page.getByTestId('set-logger');
/** The exercise's heading: drawn on its first set, visually hidden after it, or its state's. */
const exerciseHeading = (page: Page) => workoutMain(page).getByTestId('set-name');
/** Changing a number (N1), where the set's weight and reps are typed (v2/10d). */
const numbers = (page: Page) => page.getByTestId('stepper-sheet');
export const weightField = (page: Page) =>
	numbers(page).getByRole('spinbutton', { name: 'Weight', exact: true });
export const repsField = (page: Page) =>
	numbers(page).getByRole('spinbutton', { name: 'Reps', exact: true });

/** The workout's sync status in its top line: 'Saved', 'Offline, 3 waiting'. */
export const syncPill = (page: Page) => page.getByTestId('sync-pill');

/** Opens the set's numbers from its large numeral. */
async function openNumbers(page: Page): Promise<void> {
	await setScreen(page).getByTestId('set-xl').click();
	await expect(numbers(page)).toBeVisible();
}

/** Closes the sheet `testId` with Escape. */
async function closeSheet(page: Page, testId: string): Promise<void> {
	await page.keyboard.press('Escape');
	await expect(page.getByTestId(testId)).toBeHidden();
}

/**
 * Shows the exercise `name`: the clock sheet's All exercises, a screen beside the set (v2/11d),
 * then its row (v2/10d, v2/11a).
 */
export async function showExercise(page: Page, name: string): Promise<void> {
	const shown = (await exerciseHeading(page).allTextContents()).join().trim();
	if (shown.endsWith(name)) return;
	await page.getByTestId('workout-clock').click();
	const sheet = page.getByTestId('clock-sheet');
	await sheet.getByTestId('menu-exercises').click();
	const list = page.getByTestId('workout-side');
	await expect(sheet).toBeHidden();
	await expect(list).toBeVisible();
	const literal = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	await list
		.getByTestId('exercise-row')
		.filter({ has: page.getByTestId('exercise-row-name').getByText(name, { exact: true }) })
		.click();
	await expect(list).toBeHidden();
	await expect(exerciseHeading(page)).toHaveText(new RegExp(`${literal}\\s*$`));
}

/**
 * Starts the open session from its page (Start workout): Before you start reads the session once
 * (v2/10h) and its Start writes the workout, landing on the strength workout.
 */
export async function startWorkout(page: Page): Promise<void> {
	await page.getByTestId('session-detail').getByTestId('start-workout').click();
	await page.getByTestId('before-start').getByTestId('start-workout').click();
	await page.waitForURL(/\/workout$/);
	await expect(page.locator('main#main[data-ready]')).toBeAttached();
	await expect(setScreen(page)).toBeVisible();
}

/**
 * The first of `exercises` (not half of a superset, whose partner would take the screen after each
 * set) whose sets are logged as a weight and reps, shown on the set screen.
 */
export async function loggableExercise(page: Page, exercises: PlannedExercise[]): Promise<string> {
	const names = exercises.map((e) => e.name);
	for (const { name } of exercises.filter((e) => !e.superset)) {
		await showExercise(page, name);
		if (!(await setScreen(page).isVisible())) continue;
		await openNumbers(page);
		const both = (await weightField(page).count()) === 1 && (await repsField(page).count()) === 1;
		await closeSheet(page, 'stepper-sheet');
		if (both) return name;
	}
	throw new Error(`no exercise of ${names.join(', ')} logs a weight and reps on its own`);
}

/** One set as the owner logs it. */
export interface LoggedSet {
	kg: number;
	reps: number;
	rpe: number;
}

/**
 * After a set's Done: when the resting screen shows, it takes the effort and Start next set. It
 * waits for the screen the Done leads to first (e2e/workout-support.ts's afterDone says why): the
 * store open, then the resting screen, the next set, the exercise's state or That was the last set.
 */
async function afterDone(page: Page, { effort }: { effort: number }) {
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	const resting = page.getByTestId('rest-timer');
	await expect(
		resting
			.or(page.getByTestId('set-logger'))
			.or(page.getByTestId('exercise-done'))
			.or(page.getByTestId('last-set'))
			.first()
	).toBeVisible();
	if (!(await resting.isVisible())) return;
	await resting.getByRole('radio', { name: String(effort), exact: true }).check();
	await page.getByTestId('start-next').click();
	await expect(resting, 'Start next set ends the rest').toHaveCount(0);
}

/** The exercise's set rows, in Sets so far (the dashes open it, v2/10d). */
const setRows = (page: Page) => page.getByTestId('sets-sheet').getByTestId('set');

/** Opens Sets so far from the dashes. */
async function openSets(page: Page): Promise<void> {
	await workoutMain(page).getByTestId('set-dashes').click();
	await expect(page.getByTestId('sets-sheet')).toBeVisible();
}

/**
 * Logs every planned set of the exercise on screen: set i at `kg(i)` × `reps(i)`, typed into its
 * numbers' sheet, each taking `effort` (a whole number from 6 to 10, v2/10b) on its rest. Returns
 * the sets as logged; once the last is done the flow moves on (v2/10d), and the exercise, shown
 * again, says every working set is done: its dashes and its count leave warm-ups and ramps out
 * (set-screen.ts), where Sets so far lists every planned set.
 */
export async function logEverySet(
	page: Page,
	{ kg, reps, effort }: { kg: (i: number) => number; reps: (i: number) => number; effort: number }
): Promise<LoggedSet[]> {
	const name = (await exerciseHeading(page).textContent())!.trim();
	const dashes = workoutMain(page).getByTestId('set-dashes');
	await expect(dashes).toBeVisible();
	const working = await dashes.locator('.dash').count();
	await openSets(page);
	const planned = await setRows(page).count();
	await closeSheet(page, 'sets-sheet');
	expect(planned, `${name}: its planned sets`).toBeGreaterThan(0);
	expect(working, `${name}: its working sets`).toBeGreaterThan(0);
	const logged: LoggedSet[] = [];
	for (let i = 0; i < planned; i++) {
		await expect(exerciseHeading(page)).toHaveText(name);
		await openNumbers(page);
		await enter(weightField(page), String(kg(i)));
		await enter(repsField(page), String(reps(i)));
		await numbers(page).getByTestId('use-numbers').click();
		await expect(numbers(page)).toBeHidden();
		await setScreen(page).getByTestId('complete-set').click();
		// Its rest takes the effort (the resting screen), then Start next set brings the next set.
		await afterDone(page, { effort });
		logged.push({ kg: kg(i), reps: reps(i), rpe: effort });
	}
	await showExercise(page, name);
	await expect(page.getByTestId('exercise-done')).toHaveText(
		`All ${working} ${working === 1 ? 'set' : 'sets'} done`
	);
	await openSets(page);
	await expect(
		setRows(page).and(page.locator(':is([data-state="done"], [data-state="missed"])')),
		`${name}: every set logged`
	).toHaveCount(planned);
	await closeSheet(page, 'sets-sheet');
	return logged;
}

/** A workout's History detail. */
const DETAIL = /\/progress\/workouts\/[^/]+$/;

/**
 * Done, online: it opens the workout's History detail, or offers View in History (Finished's 'See
 * it in history', v2/10g) once the sync confirms. Done's own navigation can win the race with the
 * tap and detach the link: the URL decides.
 */
export async function historyAfterDone(page: Page): Promise<void> {
	const view = page.getByTestId('workout-summary').getByTestId('view-in-history');
	const detail = () => DETAIL.test(new URL(page.url()).pathname);
	await expect
		.poll(async () => detail() || (await view.isVisible()), {
			message: 'Done opens History, or offers View in History',
			timeout: 30_000
		})
		.toBe(true);
	if (!detail()) await view.click({ timeout: 5_000 }).catch(() => {});
	await page.waitForURL(DETAIL);
}

/**
 * Finishes the workout from the header's menu: Done (v2/10g), whose line says the planned sets
 * still open, then its Finish. No session RPE is asked: the sets' average effort is the session's.
 */
export async function finishWorkout(page: Page): Promise<void> {
	await page.getByTestId('workout-menu-button').click();
	await page.getByTestId('workout-menu').getByTestId('menu-finish').click();
	const done = page.getByTestId('finish-sheet');
	// Planned sets still open: Finish here? asks first (v2/11b, S9); Finish workout goes on to Done.
	const early = page.getByTestId('finish-early-go');
	await expect(early.or(done)).toBeVisible();
	if (await early.isVisible()) await early.click();
	await expect(done.getByTestId('workout-summary')).toBeVisible();
	await done.getByTestId('finish-done').click();
}

/** `kg` as History writes a weight: '1,280 kg'. */
export const kgWords = (kg: number) => `${kg.toLocaleString('en-US')} kg`;

/** A stat's value on the workout's History detail (under Every set and number), by its label. */
export const statValue = (page: Page, label: string) =>
	page
		.getByTestId('workout-stats')
		.locator('.stat')
		.filter({ has: page.locator('.label', { hasText: new RegExp(`^${label}$`) }) })
		.locator('.value');

/**
 * The workout's History detail shows what was logged: its title, the working sets and their
 * volume, the session RPE, each set of `exercise` as logged, and that exercise done in full
 * against the plan.
 */
export async function expectDetail(
	page: Page,
	{
		title,
		exercise,
		sets,
		sessionRpe
	}: { title: string; exercise: string; sets: LoggedSet[]; sessionRpe: number }
): Promise<void> {
	const detail = page.getByTestId('workout-detail');
	await expect(detail).toBeVisible();
	await expect(detail.locator('h2#workout-title')).toHaveText(title);
	// What the owner sees first: the day, and the exercise as a row with its sets and heaviest load.
	await expect(detail.getByTestId('workout-when')).toHaveText(/^\s*\w+day \d{1,2} \w+/);
	const row = detail.getByTestId('exercise-history-open').filter({ hasText: exercise });
	await expect(row).toContainText(`${sets.length} × `);
	await expect(row).toContainText(kgWords(Math.max(...sets.map((set) => set.kg))));
	// Every set and number: the technical figures, one tap away.
	const numbers = detail.getByTestId('workout-numbers');
	if ((await numbers.getAttribute('open')) === null) await numbers.locator('summary').click();
	await expect(numbers).toHaveAttribute('open', '');
	await expect(statValue(page, 'Working sets')).toHaveText(String(sets.length));
	const volume = sets.reduce((sum, set) => sum + set.kg * set.reps, 0);
	await expect(statValue(page, 'Volume')).toHaveText(kgWords(volume));
	await expect(statValue(page, 'Session RPE')).toHaveText(String(sessionRpe));
	const rows = detail
		.getByTestId('workout-exercise')
		.filter({ has: page.locator('h3.exercise-name', { hasText: exercise }) })
		.getByTestId('workout-set');
	await expect(rows).toHaveText(
		sets.map(
			(set, i) => new RegExp(`^Set ${i + 1}\\s*${set.kg} kg × ${set.reps}\\s*RPE ${set.rpe}`)
		)
	);
	const n = sets.length;
	await expect(
		detail.getByTestId('workout-planned').locator('.pair').filter({ hasText: exercise })
	).toContainText(`${n} of ${n} ${n === 1 ? 'set' : 'sets'}`);
}
