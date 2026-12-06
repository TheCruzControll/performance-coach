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
	await sheet.getByRole('button', { name: new RegExp(`^${label} `) }).click();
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
		await sheet.getByRole('button', { name: /^Type / }).click();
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
const exerciseCard = (page: Page) => workoutMain(page).getByTestId('exercise');
const exerciseHeading = (page: Page) => exerciseCard(page).getByRole('heading', { level: 2 });
/** The card's logged sets: done, or done with reps missed. */
const doneSets = (page: Page) =>
	exerciseCard(page).locator('[data-testid="set"]:is([data-state="done"], [data-state="missed"])');
const logger = (page: Page) => page.getByTestId('set-logger');
export const weightField = (page: Page) =>
	logger(page).getByRole('spinbutton', { name: 'Weight', exact: true });
export const repsField = (page: Page) =>
	logger(page).getByRole('spinbutton', { name: 'Reps', exact: true });

/** The workout's sync status in its header: 'Saved', 'Offline · 3 pending'. */
export const syncPill = (page: Page) => page.getByTestId('sync-pill');

/** The strength view has stopped sliding a card in, so a tap lands where it aims. */
async function slidesEnded(page: Page): Promise<void> {
	await expect
		.poll(
			() =>
				page.evaluate(() =>
					[...document.querySelectorAll<HTMLElement>('[data-testid="workout-main"] > *')].some(
						(block) => block.getAnimations().length > 0
					)
				),
			{ message: 'the strength view’s slides end' }
		)
		.toBe(false);
}

/** Shows the exercise `name` on the workout card, by Next or Previous (`names`: the session's). */
export async function showExercise(page: Page, names: string[], name: string): Promise<void> {
	for (let i = 0; i < names.length; i++) {
		const shown = (await exerciseHeading(page).textContent())?.trim() ?? '';
		if (shown === name) return;
		const back = names.indexOf(shown) > names.indexOf(name);
		const button = workoutMain(page).getByTestId(back ? 'exercise-prev' : 'exercise-next');
		await slidesEnded(page);
		await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
		await button.click();
		await expect(exerciseHeading(page)).not.toHaveText(shown);
	}
	await expect(exerciseHeading(page)).toHaveText(name);
}

/** Starts the open session from its page (Start workout), landing on the strength workout. */
export async function startWorkout(page: Page): Promise<void> {
	await page.getByTestId('session-detail').getByTestId('start-workout').click();
	await page.waitForURL(/\/workout$/);
	await expect(page.locator('main#main[data-ready]')).toBeAttached();
	await expect(exerciseHeading(page)).toBeVisible();
}

/**
 * The first of `exercises` (not half of a superset, whose partner would take the card after each
 * set) whose sets the logger records as a weight and reps, shown on the card.
 */
export async function loggableExercise(page: Page, exercises: PlannedExercise[]): Promise<string> {
	const names = exercises.map((e) => e.name);
	for (const { name } of exercises.filter((e) => !e.superset)) {
		await showExercise(page, names, name);
		if ((await weightField(page).count()) === 1 && (await repsField(page).count()) === 1) {
			return name;
		}
	}
	throw new Error(`no exercise of ${names.join(', ')} logs a weight and reps on its own`);
}

/** One set as the owner logs it. */
export interface LoggedSet {
	kg: number;
	reps: number;
	rpe: number;
}

/** The effort the resting screen takes after a set: a whole number from 6 to 10 (v2/10b). */
const EFFORT = 8;

/**
 * After a set's Done: when the resting screen shows, it takes the effort and Start next set. It
 * waits for the screen the Done leads to first (e2e/workout-support.ts's afterDone says why): the
 * store open, then the resting screen, the logger or the exercise's 'All sets logged'.
 */
async function afterDone(page: Page, { effort }: { effort: number }) {
	await expect(page.locator('main#main[data-store]')).toBeAttached();
	const resting = page.getByTestId('rest-timer');
	await expect(
		resting.or(page.getByTestId('set-logger')).or(page.getByTestId('exercise-done')).first()
	).toBeVisible();
	if (!(await resting.isVisible())) return;
	await resting.getByRole('radio', { name: String(effort), exact: true }).check();
	await page.getByTestId('start-next').click();
	await expect(resting, 'Start next set ends the rest').toHaveCount(0);
}

/**
 * Logs every planned set of the exercise on the card: set i at `kg(i)` × `reps(i)`, near RPE 8.
 * Returns the sets as logged; the card then says every set is logged.
 */
export async function logEverySet(
	page: Page,
	{ kg, reps }: { kg: (i: number) => number; reps: (i: number) => number }
): Promise<LoggedSet[]> {
	const name = (await exerciseHeading(page).textContent())!.trim();
	const planned = await exerciseCard(page).getByTestId('set').count();
	expect(planned, `${name}: its planned sets`).toBeGreaterThan(0);
	const logged: LoggedSet[] = [];
	for (let i = 0; i < planned; i++) {
		await expect(exerciseHeading(page)).toHaveText(name);
		await enter(weightField(page), String(kg(i)));
		await enter(repsField(page), String(reps(i)));
		await logger(page).getByTestId('complete-set').click();
		// Its rest takes the effort (the resting screen), then Start next set brings the card back.
		await afterDone(page, { effort: EFFORT });
		await expect(doneSets(page), `${name}: set ${i + 1} logged`).toHaveCount(i + 1);
		logged.push({ kg: kg(i), reps: reps(i), rpe: EFFORT });
	}
	await expect(page.getByTestId('exercise-done')).toHaveText('All sets logged');
	return logged;
}

/** A workout's History detail. */
const DETAIL = /\/progress\/workouts\/[^/]+$/;

/**
 * Done, online: it opens the workout's History detail, or offers View in History once the sync
 * confirms. Done's own navigation can win the race with the tap and detach the link: the URL decides.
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
 * Finishes the workout from the header's menu: 'Finish anyway' when other planned sets are still
 * open, then the session RPE and Done.
 */
export async function finishWorkout(page: Page, sessionRpe: number): Promise<void> {
	await page.getByTestId('workout-menu-button').click();
	await page.getByTestId('workout-menu').getByTestId('menu-finish').click();
	const sheet = page.getByTestId('finish-sheet');
	await expect(sheet).toBeVisible();
	const anyway = sheet.getByTestId('finish-anyway');
	const summary = sheet.getByTestId('workout-summary');
	await expect(summary.or(anyway)).toBeVisible();
	if (await anyway.isVisible()) await anyway.click();
	await expect(summary).toBeVisible();
	await sheet.getByRole('radio', { name: String(sessionRpe), exact: true }).check();
	await sheet.getByTestId('finish-done').click();
}

/** `kg` as History writes a weight: '1,280 kg'. */
export const kgWords = (kg: number) => `${kg.toLocaleString('en-US')} kg`;

/** A stat tile's value on the workout's History detail, by its label. */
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
	await expect(statValue(page, 'Working sets')).toHaveText(String(sets.length));
	const volume = sets.reduce((sum, set) => sum + set.kg * set.reps, 0);
	await expect(statValue(page, 'Volume')).toHaveText(kgWords(volume));
	await expect(statValue(page, 'Session RPE')).toHaveText(String(sessionRpe));
	const rows = detail
		.getByTestId('workout-exercise')
		.filter({ has: page.getByTestId('exercise-history-open').filter({ hasText: exercise }) })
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
