/**
 * One owner's season, end to end through the real screens only, with time moved forward between
 * weeks (e2e/time-travel.ts): the baseline journey every slice builds on (PRD §19).
 *
 * 1. Onboarding with three goals (a Muay Thai fight six weeks out, a marathon and a strength
 *    goal), a body-weight target, every 1RM blank and a real schedule; Build my program from
 *    Today. The plan breaks no 'avoid' rule, and Train shows the week's findings and the season.
 * 2. Week 1 (travel 7 days): every session logged from Today or Train, a strength session set by
 *    set with weight, reps and RPE, a run segment by segment and the Muay Thai class; a weigh-in.
 *    History, the exercise history and the weigh-ins agree with Postgres.
 * 3. Today offers week 1's review: planned against completed equals the oracle. After a baseline
 *    week it has nothing to change (one exposure per lift, runs planned by time), so next week
 *    stays as planned; Generate next week is proven by week 4's review instead.
 * 4. Profile → Goals: strength moves above the marathon. The re-plan notice on Profile and on
 *    Train's week note; the proposal lists its changes week by week; Accept makes a new version,
 *    the old one stays viewable and the log is untouched.
 * 5. Week 2, a hard week: week 1's loads at RPE 9 to 10 and reps missed on two lifts. Its review
 *    proposes a deload with the signals behind it; accepted, week 3 is the deload.
 * 6. Weeks 3 to 6: a session and a weigh-in each week, week 4 whole with its review's changes and
 *    Generate next week, fight week whole; Today offers the block's review, which plans the next
 *    block. The first block's history holds, and Progress equals the oracle over the story.
 * 7. The Coach tab: the latest weigh-in and the last squat session as logged, and a question the
 *    log cannot ground answered with a note and no fact.
 *
 * The owner lives on the real weekday: travel() moves whole weeks. So each reviewed week is
 * reviewed once every session in it is done (the review's early path, 'ready after Sunday, or once
 * every session is done or skipped'), which leaves next week wholly ahead on any weekday. The
 * fight is six weeks out so its camp plans no light week before fight week: a reactive deload
 * waits for one planned within two weeks (GUARDS.lookaheadWeeks).
 *
 * Every act asserts what the owner sees and what Postgres holds, and captures its screens. The
 * story runs twice: on an iPhone and in a 1440 × 900 window. Nothing is seeded: the only test
 * route is the reset every serial journey starts from, and travel() is the only way time moves.
 * Weigh-ins go through Profile → Body, the one screen that records them. Defects found on the way
 * are written up in .audit/defects.md; none needed a workaround.
 *
 * Serial: the owner's profile, program, log and coach are the one owner's.
 */
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import { addDays, mondayOf } from '../src/lib/domain/calendar';
import { localDay } from '../src/lib/domain/dates';
import { DESKTOP, expectNoSideScroll, isDesktopPage } from './desktop';
import { adherence } from './oracles/general';
import { figuresBetween } from './oracles/overview';
import { programVersions, weeklyReviews } from './oracles/reviews';
import { weekEvaluation } from './periodisation-support';
import { openMore, PROGRAM_TZ, weekViolations } from './program-support';
import { resetReviews } from './review-support';
import {
	captureScreen,
	gotoHydrated,
	openProfile,
	query,
	setLevel,
	toastWith,
	trackConsoleErrors
} from './support';
import { travel } from './time-travel';
import { historyAfterDone, readOutbox, slidesEnded } from './workout-support';

// A long story: a step that cannot act fails in seconds, not at the story's timeout.
test.use({
	timezoneId: PROGRAM_TZ,
	video: 'on',
	trace: 'on',
	actionTimeout: 20_000,
	navigationTimeout: 30_000
});
// A whole season: onboarding, a build, weeks of logging, reviews and the coach.
test.describe.configure({ timeout: 1_800_000 });

test.afterAll(async ({ request }) => {
	await resetReviews(request);
});

/** The owner's today, as the server reads it (PROGRAM_TZ). */
const today = () => localDay(new Date(), PROGRAM_TZ);

/** Every screen captured, the window's under its own name, nothing scrolling sideways. */
async function shoot(page: Page, testInfo: TestInfo, name: string) {
	await expectNoSideScroll(page);
	const where = isDesktopPage(page) ? 'desktop' : 'phone';
	await captureScreen(page, testInfo, `season-${where}-${name}`);
}

/** What the story keeps as it goes: the dates it was built on and what it logged. */
interface Story {
	/** Week 1's Monday, in today's terms: it moves back a week with every travel(7). */
	week1: string;
	fightOn: string;
	/** Every workout finished, by its client id, with its planned session and program week. */
	workouts: { id: string; lineage: string; title: string; week: number }[];
	/** The weigh-ins logged, oldest first, in kg. */
	weights: number[];
}

/** Move the world on a week: every date of the story moves back with it. */
async function nextWeek(page: Page, story: Story) {
	const moved = await travel(7);
	console.log(`[season] travel(7): ${JSON.stringify(moved)}`);
	story.week1 = addDays(story.week1, -7);
	story.fightOn = addDays(story.fightOn, -7);
	// The device's copy of today's plan is a week old now: Today reads it again.
	await gotoHydrated(page, '/today');
}

/** Which program week `monday` is, counting from week 1's Monday. */
const weekNumber = (story: Story, monday: string) =>
	Math.round((Date.parse(monday) - Date.parse(story.week1)) / (7 * 86_400_000)) + 1;

// ---- Act 1: onboarding and the build -------------------------------------------------------

/** The step's editor has loaded in place of its skeleton. */
async function stepReady(page: Page, step: string) {
	await expect(page.locator(`.step[data-step="${step}"]`)).toBeVisible();
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
}

/** Continue (or Skip) and land on the next step, ready. */
async function moveOn(page: Page, button: 'continue' | 'skip', to: string) {
	await page.getByTestId(button === 'continue' ? 'step-continue' : 'step-skip').click();
	await expect(page).toHaveURL(`/onboarding/${to}`);
	await stepReady(page, to);
}

type NewGoal = { title: string; discipline: string } & (
	{ event: string; date: string } | { focus: string; measure: string }
);

/** Add a goal through the goals step's sheet: an event with its date, or a general goal. */
async function addGoal(page: Page, goal: NewGoal) {
	const sheet = page.getByTestId('goal-sheet');
	await expect(sheet.getByRole('heading', { name: 'New goal' })).toBeVisible();
	const kind = 'focus' in goal ? 'General' : 'Event';
	await sheet.getByRole('radio', { name: kind, exact: true }).click();
	await sheet.getByRole('textbox', { name: 'Goal', exact: true }).fill(goal.title);
	await sheet.getByRole('checkbox', { name: goal.discipline, exact: true }).check();
	if ('event' in goal) {
		await sheet.getByRole('button', { name: goal.event, exact: true }).click();
		await sheet.getByLabel('Event date').fill(goal.date);
	} else {
		await sheet.getByRole('textbox', { name: 'What to improve', exact: true }).fill(goal.focus);
		await sheet.getByRole('textbox', { name: 'How it’s measured', exact: true }).fill(goal.measure);
	}
	await sheet.getByRole('button', { name: 'Save goal' }).click();
	await expect(sheet).toBeHidden();
}

const FIGHT = 'First Muay Thai fight';
const MARATHON = 'Valencia marathon';
const STRENGTH_GOAL = 'Squat and deadlift stronger';
const START_WEIGHT = 82.4;
const TARGET_WEIGHT = 79;

/** The owner's weigh-ins, oldest first. */
const weighIns = () =>
	query<{ day: string; kg: number }>(
		`select measured_on::text as day, value::float8 as kg from body_weight_entries
		  order by measured_on`
	);

/** The active goals, by priority. */
const goalRanking = async () =>
	(
		await query<{ title: string }>(
			`select title from training_goals where status = 'active' order by priority`
		)
	).map((g) => g.title);

/** Onboarding as a thumb does it: three goals, a body-weight target, 1RMs blank, a schedule. */
async function onboard(page: Page, testInfo: TestInfo, story: Story) {
	await gotoHydrated(page, '/onboarding');
	await stepReady(page, 'welcome');
	await page.getByRole('textbox', { name: 'What should your coach call you?' }).fill('Niko');
	for (const [group, unit] of [
		['Weights in', 'Kilograms'],
		['Distances in', 'Kilometres']
	]) {
		await page
			.getByRole('group', { name: group })
			.getByRole('radio', { name: unit, exact: true })
			.check();
	}
	await moveOn(page, 'continue', 'goals');

	// The fight first, six weeks out; the marathon in the spring; strength last.
	await page.getByTestId('goal-path-event').click();
	await addGoal(page, {
		title: FIGHT,
		discipline: 'Muay Thai',
		event: 'Muay Thai fight',
		date: story.fightOn
	});
	await page.getByTestId('add-goal').click();
	await addGoal(page, {
		title: MARATHON,
		discipline: 'Half / marathon',
		event: 'Marathon',
		date: addDays(story.week1, 7 * 19 + 6)
	});
	await page.getByTestId('add-goal').click();
	await addGoal(page, {
		title: STRENGTH_GOAL,
		discipline: 'Strength',
		focus: 'Squat and deadlift',
		measure: 'Top sets at RPE 8 go up'
	});
	await expect(page.getByTestId('goal-row')).toHaveCount(3);
	await shoot(page, testInfo, '1-onboarding-goals');
	await moveOn(page, 'continue', 'experience');

	const entries = page.getByTestId('experience-entry');
	await expect(entries).toHaveCount(3);
	for (const entry of await entries.all()) {
		const level = (await entry.textContent())!.includes('Muay Thai') ? 'Intermediate' : 'Novice';
		await setLevel(page, entry, level);
	}
	await moveOn(page, 'continue', 'strength');

	// Every 1RM blank: week 1 finds them.
	await page.getByTestId('baselines-unknown').click();
	await expect(page.getByTestId('baselines-explainer')).toBeVisible();
	await moveOn(page, 'continue', 'specifics');
	for (const [step, to] of [
		['specifics', 'equipment'],
		['equipment', 'injuries'],
		['injuries', 'exercises'],
		['exercises', 'schedule']
	] as const) {
		await expect(page.locator(`.step[data-step="${step}"]`)).toBeVisible();
		await moveOn(page, 'skip', to);
	}

	// Monday to Saturday, mornings or evenings, 5 days, Muay Thai on Tuesday and Thursday evenings.
	const available = page.getByRole('group', { name: 'Days you can train' });
	for (const day of ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']) {
		await available.getByRole('checkbox', { name: day, exact: true }).check();
	}
	const times = page.getByRole('group', { name: 'Best times to train' });
	for (const time of ['Morning', 'Evening'])
		await times.getByRole('checkbox', { name: time, exact: true }).check();
	const days = page.getByRole('spinbutton', { name: 'Training days a week' });
	await expect(days).toHaveAttribute('aria-valuenow', '4');
	await page.getByRole('button', { name: 'Increase Training days a week' }).click();
	await expect(days).toHaveAttribute('aria-valuenow', '5');
	await page.getByTestId('add-commitment').click();
	const card = page.getByTestId('commitment').first();
	await card.getByRole('textbox', { name: 'What is it?' }).fill('Muay Thai class');
	await card
		.getByRole('group', { name: 'Discipline' })
		.getByRole('radio', { name: 'Muay Thai' })
		.check();
	const picker = card.getByRole('group', { name: 'Days', exact: true });
	for (const day of ['Tuesday', 'Thursday'])
		await picker.getByRole('checkbox', { name: day, exact: true }).check();
	await card
		.getByRole('group', { name: 'Time' })
		.getByRole('radio', { name: 'Evening', exact: true })
		.check();
	await shoot(page, testInfo, '1-onboarding-schedule');
	await moveOn(page, 'continue', 'body');

	// Today's weight, and a target by fight night.
	await page.getByRole('textbox', { name: /^Body weight/ }).fill(String(START_WEIGHT));
	await page.getByTestId('target-weight-row').click();
	const target = page.getByRole('dialog', { name: 'Target weight' });
	await expect(target).toBeVisible();
	await target.getByRole('textbox', { name: /^Target weight/ }).fill(String(TARGET_WEIGHT));
	await target.getByLabel(/^By when/).fill(story.fightOn);
	await page.keyboard.press('Escape');
	await expect(target).toBeHidden();
	await expect(page.getByTestId('target-weight-row')).toContainText(`${TARGET_WEIGHT} kg`);
	await shoot(page, testInfo, '1-onboarding-body');
	await moveOn(page, 'continue', 'review');

	await expect(page.getByTestId('summary-strength').getByTestId('summary-week-one')).toContainText(
		'Week one'
	);
	await expect(page.getByTestId('summary-schedule')).toContainText('5 days a week');
	await shoot(page, testInfo, '1-onboarding-review');
	await page.getByTestId('step-continue').click();
	await expect(page).toHaveURL('/today');

	expect(
		await query(
			`select baselines_unknown, onboarding_completed_at is not null as done,
			        target_weight::float8 as target, target_date::text as by
			   from athlete_profiles`
		)
	).toEqual([{ baselines_unknown: true, done: true, target: TARGET_WEIGHT, by: story.fightOn }]);
	expect(await query('select count(*)::int as lifts from strength_baselines')).toEqual([
		{ lifts: 0 }
	]);
	expect(await goalRanking()).toEqual([FIGHT, MARATHON, STRENGTH_GOAL]);
	story.weights.push(START_WEIGHT);
	expect(await weighIns()).toEqual([{ day: today(), kg: START_WEIGHT }]);
}

/** Today → Build my program → the preview → Start week 1 on Next Monday, landing on Train. */
async function buildFromToday(page: Page, testInfo: TestInfo, story: Story) {
	await gotoHydrated(page, '/today');
	await expect(page.getByTestId('today-build')).toBeVisible();
	await shoot(page, testInfo, '1-today-build');
	await page.getByTestId('today-build-cta').click();
	await expect(page.getByTestId('build-preview-ready')).toBeVisible({ timeout: 30_000 });
	await expect(
		page.getByTestId('build-start-choice').getByRole('radio', { name: /Next Monday/ })
	).toBeChecked();
	await expect(page.getByTestId('build-preview')).toHaveAttribute(
		'data-first-planned-day',
		story.week1
	);
	await shoot(page, testInfo, '1-build-preview');
	await page.getByTestId('build-start').click();
	await expect(page).toHaveURL('/train');
	await gotoHydrated(page, '/train');
	await expect(page.getByTestId('program-position')).toContainText('Week 1 of');
}

/** The current version's weeks: their Monday, kind and block. */
const seasonWeeks = () =>
	query<{ starts: string; kind: string; phase: string; sessions: number }>(
		`select w.starts_on::text as starts, w.kind, b.phase,
		        (select count(*)::int from planned_sessions s where s.week_id = w.id) as sessions
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id
		   join program_blocks b on b.id = w.block_id
		  order by w.starts_on`
	);

/** The current version's blocks, in order. */
const seasonBlocks = () =>
	query<{ name: string; phase: string; outline: boolean }>(
		`select b.name, b.phase, b.outline
		   from programs p
		   join program_version_blocks vb on vb.version_id = p.current_version_id
		   join program_blocks b on b.id = vb.block_id
		  order by b.starts_on`
	);

async function act1(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('1. onboarding: a fight, a marathon, a strength goal and a weight target, 1RMs blank', async () => {
		await onboard(page, testInfo, story);
	});

	await test.step('1. Today → Build my program → Start on Next Monday', async () => {
		await buildFromToday(page, testInfo, story);
		expect(await query('select number, created_by from program_versions')).toEqual([
			{ number: 1, created_by: 'rules' }
		]);
	});

	await test.step('1. the plan is rule-respecting, and Train shows its findings and the season', async () => {
		// A fight camp to fight night: baseline, three build weeks, a peak and the fight's week.
		const weeks = await seasonWeeks();
		expect(weeks.map((w) => [w.starts, w.kind])).toEqual(
			['baseline', 'build', 'build', 'build', 'peak', 'event'].map((kind, i) => [
				addDays(story.week1, 7 * i),
				kind
			])
		);
		for (const [i] of weeks.entries()) {
			const monday = addDays(story.week1, 7 * i);
			const avoid = (await weekViolations(monday)).filter((v) => v.severity === 'avoid');
			expect(
				avoid.map((v) => v.message),
				`week ${i + 1} breaks no avoid rule`
			).toEqual([]);
		}
		// Week 1's findings, as the judge reads them, are what its line and note show.
		const { findings } = await weekEvaluation(story.week1, today());
		const line = page.getByTestId('week-line');
		await expect(line).toHaveText(
			findings.length === 0
				? 'What week 1 is for'
				: new RegExp(`^${findings.length} (heads-ups?|clash|trade-off)`)
		);
		await shoot(page, testInfo, '1-train-week-1');
		await line.click();
		const note = page.getByTestId('week-note');
		await expect(note).toBeVisible();
		await expect(page.getByTestId('week-findings').locator('.finding')).toHaveCount(
			findings.length
		);
		await shoot(page, testInfo, '1-train-week-note');
		await page.keyboard.press('Escape');
		await expect(note).toBeHidden();

		// The season: every block of the plan, to fight night and on to the marathon.
		await openMore(page);
		await page.getByTestId('open-plan').click();
		await expect(page).toHaveURL('/train/plan');
		await expect(page.getByTestId('plan-span')).toContainText(`${FIGHT} · ${MARATHON}`);
		const blocks = await seasonBlocks();
		const phases = page.getByTestId('plan-phases').getByRole('listitem');
		await expect(phases).toHaveCount(blocks.length);
		await expect(phases.first()).toContainText('Fight camp');
		await expect(phases.first()).toContainText('Weeks 1 to 6');
		await expect(phases.filter({ hasText: 'Marathon taper' })).toHaveCount(1);
		await shoot(page, testInfo, '1-train-plan');
	});
}

// ---- Logging workouts through the screens ----------------------------------------------------

interface Planned {
	lineage: string;
	date: string;
	title: string;
	discipline: string;
	status: string;
}

/** The current version's sessions in the week from `monday`, in day order. */
const weekSessions = (monday: string) =>
	query<Planned>(
		`select s.lineage_id::text as lineage, s.scheduled_on::text as date, s.title, s.discipline,
		        s.status
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id
		   join planned_sessions s on s.week_id = w.id
		  where w.starts_on = $1
		  order by s.scheduled_on, s.order_in_day`,
		[monday]
	);

/** A strength session's exercises in the current version, in order. */
const sessionExercises = (lineage: string) =>
	query<{ name: string }>(
		`select x.name
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join planned_sessions s on s.week_id = vw.week_id and s.lineage_id = $1::uuid
		   join planned_exercises pe on pe.session_id = s.id
		   join exercises x on x.id = pe.exercise_id
		  order by pe.position`,
		[lineage]
	);

const workoutMain = (page: Page) => page.getByTestId('workout-main');
const exerciseCard = (page: Page) => workoutMain(page).getByTestId('exercise');
const exerciseHeading = (page: Page) => exerciseCard(page).getByRole('heading', { level: 2 });
/** The card's logged sets: done, or done with reps missed. */
const doneSets = (page: Page) =>
	exerciseCard(page).locator('[data-testid="set"]:is([data-state="done"], [data-state="missed"])');
const logger = (page: Page) => page.getByTestId('set-logger');
const stepperIn = (scope: Locator, testId: string) =>
	scope.getByTestId(testId).getByRole('spinbutton');

/** Types a value into a stepper, as the owner does by tapping it. */
async function enter(field: Locator, value: string) {
	await field.click();
	await field.fill(value);
	await field.press('Enter');
}

/** Every change has reached the server: the outbox is empty. */
const synced = (page: Page) =>
	expect
		.poll(() => readOutbox(page), { timeout: 20_000, message: 'the outbox drains' })
		.toEqual([]);

/** Picks the RPE chip nearest `wanted` (the chips sit around the set's target). */
async function chooseRpe(page: Page, wanted: number) {
	const chips = logger(page).getByTestId('rpe-chips');
	const values = (
		await chips
			.getByRole('radio')
			.evaluateAll((inputs) => inputs.map((input) => Number((input as HTMLInputElement).value)))
	).filter((v) => !Number.isNaN(v));
	if (values.length === 0) return;
	const best = values.reduce((a, b) => (Math.abs(b - wanted) < Math.abs(a - wanted) ? b : a));
	await chips.getByRole('radio', { name: String(best), exact: true }).check();
}

/** How a strength session is logged: the RPE each set is given, and the sets that fall short. */
interface StrengthLog {
	/** The first set's RPE; the others are one under it. */
	rpe: number;
	/** kg for each lift whose load the plan leaves to the owner (week 1 finds them). */
	loads: Record<string, number>;
	/** Every set of these lifts at its `loads` weight, whatever the plan prefills. */
	force?: boolean;
	/** Exercises whose sets each miss `missed` reps. */
	short?: { names: string[]; missed: number };
	sessionRpe: number;
	/** A run's share of its planned distance. */
	runShare: number;
}

/** Shows the exercise `name` on the workout card, by Next or Previous. */
async function showExercise(page: Page, names: string[], name: string) {
	for (let i = 0; i < 20; i++) {
		const shown = (await exerciseHeading(page).textContent())?.trim() ?? '';
		if (shown === name) return;
		const back = names.indexOf(shown) > names.indexOf(name);
		const button = workoutMain(page).getByTestId(back ? 'exercise-prev' : 'exercise-next');
		// As a thumb does: once the card has stopped sliding, with the button mid-screen, clear of
		// the rest timer pinned above it; then the next card is shown.
		await slidesEnded(page);
		await button.evaluate((el) => el.scrollIntoView({ block: 'center' }));
		await button.click();
		await expect(exerciseHeading(page)).not.toHaveText(shown);
	}
	await expect(exerciseHeading(page)).toHaveText(name);
}

/** Logs every set of every exercise on the strength workout, as `log` says. */
async function logStrengthSets(page: Page, names: string[], log: StrengthLog) {
	for (const name of names) {
		for (let guard = 0; guard < 12; guard++) {
			await showExercise(page, names, name);
			if (await page.getByTestId('exercise-done').isVisible()) break;
			const before = await doneSets(page).count();
			const load = stepperIn(logger(page), 'logger-load');
			const forced = log.force && log.loads[name] !== undefined;
			if (forced) await enter(load, String(log.loads[name]));
			else if ((await load.count()) > 0 && (await load.getAttribute('aria-valuenow')) === '0') {
				const label = (await logger(page).getByTestId('logger-load').textContent()) ?? '';
				if (!/Added weight/.test(label)) await enter(load, String(log.loads[name] ?? 40));
			}
			if (log.short?.names.includes(name)) {
				const toggle = logger(page).getByTestId('missed-toggle');
				if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
				await enter(stepperIn(logger(page), 'logger-missed'), String(log.short.missed));
			}
			await chooseRpe(page, before === 0 ? log.rpe : log.rpe - 1);
			await logger(page).getByTestId('complete-set').click();
			// Logged: one more set done here, or a superset's partner is current at once.
			await expect
				.poll(
					async () =>
						(await exerciseHeading(page).textContent())?.trim() !== name ||
						(await doneSets(page).count()) > before,
					{ message: `a ${name} set logged` }
				)
				.toBe(true);
		}
	}
}

/** Finishes the workout from the header's menu, answering the summary; lands on its History. */
async function finishWorkout(page: Page, testInfo: TestInfo, shot: string, sessionRpe: number) {
	await page.getByTestId('workout-menu-button').click();
	await page.getByTestId('workout-menu').getByTestId('menu-finish').click();
	const sheet = page.getByTestId('finish-sheet');
	await expect(sheet).toBeVisible();
	const anyway = sheet.getByTestId('finish-anyway');
	await expect(sheet.getByTestId('workout-summary').or(anyway)).toBeVisible();
	if (await anyway.isVisible()) await anyway.click();
	await expect(sheet.getByTestId('workout-summary')).toBeVisible();
	const radio = sheet.getByRole('radio', { name: String(sessionRpe), exact: true });
	if ((await radio.count()) > 0) await radio.check();
	await shoot(page, testInfo, shot);
	await sheet.getByTestId('finish-done').click();
	await historyAfterDone(page);
	await expect(page.getByTestId('workout-detail')).toBeVisible();
	return new URL(page.url()).pathname.split('/').at(-1)!;
}

/**
 * Opens `session` the owner's way: from Today when it is today's first session to do, else from
 * Train's week, its line, and Start workout on its page. Returns the workout page it opened.
 */
async function startSession(page: Page, session: Planned): Promise<'strength' | 'run' | 'other'> {
	const start = `/workout?start=${session.lineage}`;
	let fromToday = false;
	if (session.date === today()) {
		await gotoHydrated(page, '/today');
		const lead = page.getByTestId('today-day').getByTestId('start-workout');
		if ((await lead.count()) > 0 && (await lead.getAttribute('href')) === start) {
			await lead.click();
			fromToday = true;
		}
	}
	if (!fromToday) {
		await gotoHydrated(page, '/train');
		await page.locator(`a[href="/train/session/${session.lineage}"]`).first().click();
		await expect(page).toHaveURL(`/train/session/${session.lineage}`);
		await page.waitForLoadState('networkidle');
		const button = page.getByTestId('start-workout');
		await expect(button).toHaveAttribute('href', start);
		await button.click();
	}
	await page.waitForURL(/\/workout(\/run|\/session)?$/);
	await expect(page.locator('main#main[data-ready]')).toBeAttached();
	const path = new URL(page.url()).pathname;
	return path.endsWith('/run') ? 'run' : path.endsWith('/session') ? 'other' : 'strength';
}

/** A run's planned segments in the current version, each repeat spelled out, in running order. */
async function runSegments(lineage: string) {
	const rows = await query<{
		group: number | null;
		repeats: number | null;
		metres: number | null;
		seconds: number | null;
	}>(
		`select g.repeat_group as group, g.repeats, g.distance_m as metres, g.duration_s as seconds
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join planned_sessions s on s.week_id = vw.week_id and s.lineage_id = $1::uuid
		   join planned_run_segments g on g.session_id = s.id
		  order by g.position`,
		[lineage]
	);
	const out: { metres: number | null; seconds: number | null }[] = [];
	for (let i = 0; i < rows.length;) {
		const { group, repeats } = rows[i]!;
		const run = group === null ? [rows[i]!] : rows.filter((r) => r.group === group);
		for (let r = 0; r < (repeats ?? 1); r++) out.push(...run);
		i += run.length;
	}
	return out;
}

/** m:ss for whole seconds. */
const clock = (seconds: number) =>
	`${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;

/**
 * Logs the run on screen, segment by segment: each `share` of its planned distance (or of its
 * planned time at 6:00 a km), at 6:00 a km. Returns the metres logged.
 */
async function logRunSegments(page: Page, lineage: string, share: number) {
	const entry = page.getByTestId('run-entry');
	const shown = page.getByTestId('run-segment');
	const planned = await runSegments(lineage);
	await expect(shown).toHaveCount(planned.length);
	let total = 0;
	for (const [i, segment] of planned.entries()) {
		const metres =
			Math.round(((segment.metres ?? (segment.seconds ?? 600) / 0.36) * share) / 100) * 100;
		const seconds = (metres / 1000) * 360;
		total += metres;
		await enter(stepperIn(entry, 'segment-distance'), String(metres / 1000));
		await enter(stepperIn(entry, 'segment-time'), clock(seconds));
		await entry.getByTestId('log-segment').click();
		await expect(shown.filter({ hasText: 'Done' })).toHaveCount(i + 1);
	}
	return total;
}

/** Logs a class or other session: its minutes and how hard it was, then saves it. */
async function logOtherSession(page: Page, minutes: number, rpe: number) {
	const entry = page.getByTestId('session-entry');
	await enter(stepperIn(entry, 'session-duration'), String(minutes));
	await page.getByTestId('session-effort').click();
	await page
		.getByRole('dialog', { name: 'How hard was it', exact: true })
		.getByRole('radio', { name: String(rpe), exact: true })
		.check();
	const open = page.locator('dialog[open]');
	for (let n = await open.count(); n > 0; n--) {
		await page.keyboard.press('Escape');
		await expect(open).toHaveCount(n - 1);
	}
	await page.getByTestId('save-session').click();
	await expect(page.getByTestId('session-status')).toHaveText(/^Saved/);
}

/** Logs `session` start to finish through its screens; returns its workout's client id. */
async function logSession(
	page: Page,
	testInfo: TestInfo,
	story: Story,
	session: Planned,
	{ shots, strength }: { shots: string; strength: StrengthLog }
) {
	const kind = await startSession(page, session);
	await shoot(page, testInfo, `${shots}-start`);
	if (kind === 'strength') {
		const names = (await sessionExercises(session.lineage)).map((e) => e.name);
		console.log(`[season] ${session.title} on ${session.date}: ${names.join(', ')}`);
		await logStrengthSets(page, names, strength);
	} else if (kind === 'run') {
		await logRunSegments(page, session.lineage, strength.runShare);
	} else {
		const minutes = session.discipline === 'muay_thai' ? 90 : 45;
		await logOtherSession(page, minutes, strength.sessionRpe);
	}
	await synced(page);
	await shoot(page, testInfo, `${shots}-logged`);
	const id = await finishWorkout(page, testInfo, `${shots}-summary`, strength.sessionRpe);
	story.workouts.push({
		id,
		lineage: session.lineage,
		title: session.title,
		week: weekNumber(story, mondayOf(session.date))
	});
	return { id, kind };
}

/** Today's weight through Profile → Body and nutrition, the one screen that records it. */
async function weighIn(page: Page, testInfo: TestInfo, story: Story, kg: number, shot: string) {
	await gotoHydrated(page, '/today');
	await openProfile(page);
	await page.getByTestId('section-body').click();
	await expect(page).toHaveURL('/profile/body');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await page.getByRole('textbox', { name: /^Body weight/ }).fill(String(kg));
	await page.getByTestId('save-section').click();
	await expect(toastWith(page, 'Saved')).toBeVisible();
	await shoot(page, testInfo, shot);
	story.weights.push(kg);
	expect((await weighIns()).at(-1)).toEqual({ day: today(), kg });
}

// ---- Act 2: week 1 ---------------------------------------------------------------------------

/** Week 1's loads: what the owner works up to on the lifts the plan leaves blank. */
const WEEK1_LOADS: Record<string, number> = {
	'Back squat': 100,
	Deadlift: 120,
	'Bench press': 70,
	'Overhead press': 45,
	'Romanian deadlift': 80,
	'Barbell row': 60
};

async function act2(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('2. a week on: week 1 is this week', async () => {
		await nextWeek(page, story);
		expect(story.week1).toBe(mondayOf(today()));
		await gotoHydrated(page, '/train');
		await expect(page.getByTestId('program-position')).toContainText('Week 1 of');
		await expect(page.getByTestId('week-title')).toHaveText('This week');
	});

	const sessions = await weekSessions(story.week1);
	const firstStrength = sessions.find((s) => s.discipline === 'strength');
	expect(firstStrength, 'week 1 holds a strength session').toBeDefined();

	await test.step('2. every week 1 session logged: strength set by set, the run by segment, the class', async () => {
		for (const [i, session] of sessions.entries()) {
			const { kind } = await logSession(page, testInfo, story, session, {
				shots: `2-w1-${i + 1}-${session.discipline}`,
				// Short of the plan's runs: next week's mileage rises from what was run.
				strength: { rpe: 8, loads: WEEK1_LOADS, sessionRpe: 7, runShare: 0.6 }
			});
			console.log(`[season] logged ${session.title} (${kind})`);
		}
		expect(await query(`select status, count(*)::int as n from workouts group by status`)).toEqual([
			{ status: 'completed', n: sessions.length }
		]);
		// Each workout carries its planned session: the week reads every session completed.
		const [week] = await adherence(story.week1, addDays(story.week1, 6), today());
		expect(week, 'week 1 by the adherence oracle').toMatchObject({
			planned: sessions.length,
			completed: sessions.length,
			missed: 0,
			pct: 100
		});
	});

	await test.step('2. a weigh-in', async () => {
		await weighIn(page, testInfo, story, 81.9, '2-weigh-in');
		expect((await weighIns()).map((w) => w.kg)).toEqual(story.weights);
	});

	await test.step('2. History lists every workout; the strength one’s exercise history holds its sets', async () => {
		await gotoHydrated(page, '/progress/workouts');
		const rows = page.getByTestId('workout-row');
		await expect(rows).toHaveCount(story.workouts.length);
		await shoot(page, testInfo, '2-history');
		const strength = story.workouts.find((w) => w.lineage === firstStrength!.lineage)!;
		await page
			.locator(`[data-testid="workout-row"][href="/progress/workouts/${strength.id}"]`)
			.click();
		await expect(page).toHaveURL(`/progress/workouts/${strength.id}`);
		const detail = page.getByTestId('workout-detail');
		await expect(detail).toBeVisible();
		const [main] = await sessionExercises(firstStrength!.lineage);
		const sets = await query<{ weight: number; reps: number }>(
			`select r.weight::float8 as weight, r.reps
			   from set_records r
			   join workouts w on w.id = r.workout_id
			   join exercises x on x.id = r.exercise_id
			  where w.client_id = $1 and x.name = $2 and not r.is_skipped
			  order by r.set_index`,
			[strength.id, main!.name]
		);
		expect(sets.length, `${main!.name} sets stored`).toBeGreaterThan(0);
		await detail.getByTestId('exercise-history-open').filter({ hasText: main!.name }).click();
		const sheet = page.getByTestId('exercise-history-sheet');
		await expect(sheet.getByRole('heading', { name: main!.name })).toBeVisible();
		await expect(sheet.getByTestId('history-set')).toHaveCount(sets.length);
		await expect(sheet.getByTestId('history-set').first()).toContainText(
			`${sets[0]!.weight} kg × ${sets[0]!.reps} reps`
		);
		await shoot(page, testInfo, '2-exercise-history');
		await sheet.getByRole('button', { name: 'Close' }).click();
		await expect(sheet).toBeHidden();
	});
}

// ---- Act 3: the weekly review and next week ---------------------------------------------------

const REVIEWS = '/progress/reviews';
/** Today's one line for a week to review, to Progress → Reviews. */
const reviewLine = (page: Page) => page.locator('[data-testid="today-line"][data-kind="review"]');
const nextWeekCard = (page: Page) => page.getByTestId('review-next-week');
const nextWeekItems = (page: Page) => page.getByTestId('review-next-item');
const reviewNotice = (page: Page) => page.getByTestId('review-notice');

/** The program's id and its versions, read in SQL. */
async function versions() {
	const [program] = await query<{ id: string }>('select id::text from programs');
	return programVersions(program!.id);
}

/**
 * Today → its review line → the list's Create for `week` → the review. The figures equal the
 * adherence oracle, and the coach's write-up (the MockProvider) says the same.
 */
async function createWeeklyReview(page: Page, testInfo: TestInfo, week: string, shot: string) {
	await gotoHydrated(page, '/today');
	const label = week === mondayOf(today()) ? 'This week' : 'Last week';
	await expect(reviewLine(page)).toHaveAccessibleName(`${label}, Review ready`);
	await shoot(page, testInfo, `${shot}-today`);
	await reviewLine(page).click();
	await expect(page).toHaveURL(new RegExp(`${REVIEWS}$`));
	await page
		.locator(`[data-testid="review-create"]:has(input[name="weekStartsOn"][value="${week}"])`)
		.getByRole('button', { name: /^Create review/ })
		.click();
	await expect(page).toHaveURL(new RegExp(`${REVIEWS}/w-${week}$`));
	expect(await weeklyReviews(week)).toHaveLength(1);

	const [oracle] = await adherence(week, addDays(week, 6), today());
	for (const [name, value] of [
		['planned', oracle!.planned],
		['completed', oracle!.completed],
		['skipped', oracle!.skipped],
		['missed', oracle!.missed]
	] as const) {
		await expect(page.getByTestId(`review-count-${name}`), name).toHaveAttribute(
			'data-value',
			String(value)
		);
	}
	const pct = Number(await page.getByTestId('review-adherence').getAttribute('data-value'));
	expect(pct, 'adherence: the oracle').toBeCloseTo(oracle!.pct!, 1);
	const writeUp = page.getByTestId('review-write-up');
	await expect(writeUp).toHaveAttribute('data-state', 'written', { timeout: 30_000 });
	const said = /Completed that week: (\d+)\D+(\d+)/.exec((await writeUp.textContent()) ?? '');
	expect(said, 'the write-up says what was completed').not.toBeNull();
	expect([Number(said![1]), Number(said![2])]).toEqual([oracle!.completed, oracle!.planned]);
	await shoot(page, testInfo, `${shot}-review`);
	return oracle!;
}

/** Train's week note, the sheet the week's one line opens, holding the review's notice. */
async function openReviewNotice(page: Page) {
	if (!(await reviewNotice(page).isVisible())) await page.getByTestId('week-line').click();
	await expect(reviewNotice(page)).toBeVisible();
}

/**
 * The open next-week card: every change but the last kept, Generate next week, then Train's next
 * week with its notice and every why, and History's new version beside the one before it.
 */
async function generateNextWeek(page: Page, testInfo: TestInfo, week: number, shot: string) {
	const before = (await versions()).length;
	const card = nextWeekCard(page);
	await card.scrollIntoViewIfNeeded();
	await expect(card).toHaveAttribute('data-state', 'open');
	const total = await nextWeekItems(page).count();
	expect(total, 'the review proposes changes for next week').toBeGreaterThan(0);
	if (total > 1) await nextWeekItems(page).last().locator('input[name="item"]').uncheck();
	await shoot(page, testInfo, `${shot}-choices`);
	await page.getByTestId('review-next-generate').click();
	await expect(page).toHaveURL(new RegExp(`/train\\?week=${week}$`));
	await expect(toastWith(page, `Next week updated · version ${before + 1}`)).toBeVisible();

	const all = await versions();
	expect(all.map((v) => [v.number, v.current]).at(-1)).toEqual([before + 1, true]);
	const decisions = all.at(-1)!.decisions;
	const changes = decisions.filter((d) => d.kind !== 'review_applied');
	expect(changes.length, 'every change kept has its decision').toBeGreaterThanOrEqual(
		Math.max(1, total - 1)
	);
	await openReviewNotice(page);
	await expect(page.getByTestId('week-note')).toContainText('Updated from your weekly review');
	for (const change of changes) await expect(reviewNotice(page)).toContainText(change.why);
	await shoot(page, testInfo, `${shot}-train-notice`);
	await page.keyboard.press('Escape');

	await gotoHydrated(page, '/train/history');
	await expect(page.getByTestId('version-link').first()).toHaveAttribute(
		'aria-label',
		new RegExp(`, version ${before + 1}$`)
	);
	await gotoHydrated(page, `/train/history/${before + 1}`);
	await expect(page.getByTestId('current-version')).toBeVisible();
	const listed = page.getByTestId('version-changes').getByTestId('decision');
	await expect(listed).toHaveCount(decisions.length);
	for (const d of decisions) await expect(listed.filter({ hasText: d.why })).not.toHaveCount(0);
	await shoot(page, testInfo, `${shot}-history`);
	await gotoHydrated(page, `/train/history/${before}`);
	await expect(page.getByTestId('older-version')).toBeVisible();
	await expect(page.getByTestId('version-detail')).toBeVisible();
}

async function act3(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('3. Today offers this week’s review; planned against completed equals the oracle', async () => {
		await createWeeklyReview(page, testInfo, story.week1, '3-week-1');
	});

	await test.step('3. next week’s card: after a baseline week, next week stays as planned', async () => {
		// Each lift has one exposure (results.ts: nothing changes on one session) and the runs are
		// planned by time, so week 2 has nothing to change: Generate is not offered. Generate next
		// week is proven by week 4's review (act 6).
		const card = nextWeekCard(page);
		await card.scrollIntoViewIfNeeded();
		await expect(card).toHaveAttribute('data-state', 'no_ops');
		await expect(card.getByRole('heading', { level: 3 })).toHaveText('Next week stays as planned');
		await expect(page.getByTestId('review-next-generate')).toHaveCount(0);
		await shoot(page, testInfo, '3-week-1-next-week');
		expect((await versions()).map((v) => v.number)).toEqual([1]);
	});
}

// ---- Act 4: goal priorities and the re-plan ---------------------------------------------------

/** The owner's logged workouts, as they must stay through any re-plan. */
const loggedWorkouts = () =>
	query(
		`select w.client_id::text as id, w.status, w.planned_lineage_id::text as lineage,
		        w.started_at, w.finished_at, w.planned_session_id::text as session,
		        (select count(*)::int from set_records r where r.workout_id = w.id) as sets
		   from workouts w order by w.client_id`
	);

async function act4(page: Page, testInfo: TestInfo, story: Story) {
	const before = (await versions()).length;
	const logged = await loggedWorkouts();
	let proposalId = '';

	await test.step('4. Profile → Goals: strength moves above the marathon, and the re-plan is offered', async () => {
		await gotoHydrated(page, '/today');
		await openProfile(page);
		await page.getByTestId('section-goals').click();
		await expect(page).toHaveURL('/profile/goals');
		await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
		await page.getByRole('button', { name: `Move ${STRENGTH_GOAL} up`, exact: true }).click();
		await expect(page.getByTestId('goal-order-status')).toHaveText(
			`${STRENGTH_GOAL} is now priority 2 of 3`
		);
		await expect.poll(goalRanking).toEqual([FIGHT, STRENGTH_GOAL, MARATHON]);
		const notice = page.getByTestId('replan-notice');
		await expect(notice).toHaveText(/Your plan can follow these priorities · Review the re-plan/, {
			timeout: 30_000
		});
		const [open] = await query<{ id: string }>(
			`select id::text from coach_proposals where kind = 'replan' and status = 'proposed'`
		);
		expect(open, 'one open re-plan').toBeDefined();
		proposalId = open!.id;
		await expect(page.getByTestId('replan-link')).toHaveAttribute(
			'href',
			`/coach/proposals/${proposalId}`
		);
		await shoot(page, testInfo, '4-profile-replan-notice');
	});

	await test.step('4. Train’s week note offers the same re-plan, and opens it', async () => {
		// Profile's notice answers the change itself, so it is gone once Profile is left; Train's
		// week note keeps the open re-plan.
		await gotoHydrated(page, '/train');
		await page.getByTestId('week-line').click();
		await expect(page.getByTestId('week-note')).toBeVisible();
		const review = page.getByTestId('replan-review');
		await expect(review).toHaveAttribute('href', `/coach/proposals/${proposalId}`);
		await shoot(page, testInfo, '4-train-replan-note');
		await review.click();
		await expect(page).toHaveURL(new RegExp(`/coach/proposals/${proposalId}`));
	});

	await test.step('4. the re-plan says what changes, week by week; Accept makes a new version', async () => {
		await page.waitForLoadState('networkidle');
		const card = page.getByTestId('inbox-detail').getByTestId('proposal-card');
		await expect(card).toContainText('Re-plan for your new priorities');
		const rows = card.getByTestId('diff-row');
		await expect(rows.first()).toBeVisible();
		// Each change names its week; none touches week 1, which is done.
		const labels = await rows.locator('.label').allTextContents();
		console.log(`[season] re-plan: ${labels.length} changes`);
		const weekOf = (label: string) => /^Week of (\d{1,2} \w{3})/.exec(label)?.[1];
		expect(
			labels.every((label) => weekOf(label)),
			'every row names its week'
		).toBe(true);
		expect(new Set(labels.map(weekOf)).size, 'changes in more than one week').toBeGreaterThan(1);
		await shoot(page, testInfo, '4-replan-proposal');
		await card.getByTestId('proposal-accept').click();
		await expect(card.getByTestId('proposal-state')).toContainText(
			`Applied as version ${before + 1}`,
			{ timeout: 30_000 }
		);
		await shoot(page, testInfo, '4-replan-applied');
	});

	await test.step('4. a new version, the old one still viewable, every logged workout untouched', async () => {
		const all = await versions();
		expect(all.map((v) => [v.number, v.current]).slice(-2)).toEqual([
			[before, false],
			[before + 1, true]
		]);
		expect(await goalRanking()).toEqual([FIGHT, STRENGTH_GOAL, MARATHON]);
		await gotoHydrated(page, '/train/history');
		await expect(page.getByTestId('version-link').first()).toHaveAttribute(
			'aria-label',
			new RegExp(`, version ${before + 1}$`)
		);
		await gotoHydrated(page, `/train/history/${before}`);
		await expect(page.getByTestId('older-version')).toContainText('An earlier version, read-only');
		await expect(page.getByTestId('version-detail')).toBeVisible();
		await shoot(page, testInfo, '4-history-older');
		expect(await loggedWorkouts(), 'the log is untouched by the re-plan').toEqual(logged);
		// The fight camp holds: the re-plan changed sessions, not the season's weeks.
		expect((await seasonWeeks()).map((w) => w.kind)).toEqual([
			'baseline',
			'build',
			'build',
			'build',
			'peak',
			'event'
		]);
		await gotoHydrated(page, '/progress/workouts');
		await expect(page.getByTestId('workout-row')).toHaveCount(story.workouts.length);
	});
}

// ---- Act 5: a hard week and the deload --------------------------------------------------------

async function act5(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('5. a week on: week 2 is this week', async () => {
		await nextWeek(page, story);
		await gotoHydrated(page, '/train');
		await expect(page.getByTestId('program-position')).toContainText('Week 2 of');
	});
	const week2 = addDays(story.week1, 7);
	const sessions = await weekSessions(week2);

	await test.step('5. a hard week: every set at RPE 9 to 10 on week 1’s loads, reps missed on two lifts', async () => {
		for (const [i, session] of sessions.entries()) {
			await logSession(page, testInfo, story, session, {
				shots: `5-w2-${i + 1}-${session.discipline}`,
				strength: {
					rpe: 10,
					loads: WEEK1_LOADS,
					force: true,
					short: { names: ['Back squat', 'Deadlift'], missed: 2 },
					sessionRpe: 9,
					runShare: 1
				}
			});
		}
		const [week] = await adherence(week2, addDays(week2, 6), today());
		expect(week).toMatchObject({ planned: sessions.length, completed: sessions.length });
		await weighIn(page, testInfo, story, 81.6, '5-weigh-in');
	});

	await test.step('5. the review proposes a deload in plain words, with the signals behind it', async () => {
		await createWeeklyReview(page, testInfo, week2, '5-week-2');
		const card = nextWeekCard(page);
		await card.scrollIntoViewIfNeeded();
		await expect(card).toHaveAttribute('data-state', 'deload');
		await expect(card.getByRole('heading', { level: 3 })).toHaveText(
			'Next week becomes a deload week'
		);
		// The signals, in plain words: the loads feel harder, and reps were missed on two lifts.
		const evidence = page.getByTestId('review-next-evidence').getByRole('listitem');
		await expect(evidence.filter({ hasText: /The same loads feel [\d.]+ RPE harder/ })).toHaveCount(
			1
		);
		await expect(evidence.filter({ hasText: '2 lifts missed reps' })).toHaveCount(1);
		await expect(card.getByTestId('diff-row').first()).toContainText('Deload');
		await shoot(page, testInfo, '5-deload-proposed');
	});

	await test.step('5. Accept the deload: next week is the deload, in Postgres and on Train', async () => {
		const before = (await versions()).length;
		await page.getByTestId('review-next-accept').click();
		await expect(nextWeekCard(page).or(page.getByTestId('train-week')).first()).toBeVisible();
		await expect.poll(async () => (await versions()).length, { timeout: 30_000 }).toBe(before + 1);
		const week3 = addDays(week2, 7);
		const kinds = await seasonWeeks();
		expect(kinds.find((w) => w.starts === week3)?.kind, 'week 3 is the deload').toBe('deload');
		await shoot(page, testInfo, '5-deload-accepted');
		// Every set of week 3 eased to RPE 6 or under.
		const [eased] = await query<{ rpe: number }>(
			`select max(sp.target_rpe)::float8 as rpe
			   from programs p
			   join program_version_weeks vw on vw.version_id = p.current_version_id
			   join program_weeks w on w.id = vw.week_id and w.starts_on = $1
			   join planned_sessions s on s.week_id = w.id
			   join planned_exercises pe on pe.session_id = s.id
			   join set_prescriptions sp on sp.planned_exercise_id = pe.id`,
			[week3]
		);
		expect(eased?.rpe, 'week 3’s hardest set').toBeLessThanOrEqual(6);
		await gotoHydrated(page, '/train?week=3');
		await expect(page.getByTestId('week-title')).toHaveText('Next week');
		await page.getByTestId('week-line').click();
		await expect(page.getByTestId('week-note')).toContainText(/Deload/);
		await shoot(page, testInfo, '5-train-deload-week');
		await page.keyboard.press('Escape');
	});
}

// ---- Act 6: to the end of the block -----------------------------------------------------------

/** The first session of the week from `monday` that has no workout yet. */
async function firstOpenSession(monday: string, discipline?: string) {
	const done = new Set(
		(
			await query<{ lineage: string }>(
				`select planned_lineage_id::text as lineage from workouts where planned_lineage_id is not null`
			)
		).map((w) => w.lineage)
	);
	const open = (await weekSessions(monday)).filter((s) => !done.has(s.lineage));
	return open.find((s) => !discipline || s.discipline === discipline) ?? open[0]!;
}

/** Logs one session of this week and a weigh-in: the week the owner keeps going. */
async function keepGoing(page: Page, testInfo: TestInfo, story: Story, week: number, kg: number) {
	const monday = addDays(story.week1, 7 * (week - 1));
	const session = await firstOpenSession(monday, 'strength');
	await logSession(page, testInfo, story, session, {
		shots: `6-w${week}-${session.discipline}`,
		strength: { rpe: 7, loads: WEEK1_LOADS, sessionRpe: 6, runShare: 1 }
	});
	await weighIn(page, testInfo, story, kg, `6-w${week}-weigh-in`);
}

async function act6(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('6. week 3, the deload: one session and a weigh-in', async () => {
		await nextWeek(page, story);
		await gotoHydrated(page, '/train');
		await expect(page.getByTestId('program-position')).toContainText('Week 3 of');
		await keepGoing(page, testInfo, story, 3, 81.4);
	});

	await test.step('6. week 4: every session, then the review’s changes and Generate next week', async () => {
		await nextWeek(page, story);
		const week4 = addDays(story.week1, 21);
		for (const [i, session] of (await weekSessions(week4)).entries()) {
			await logSession(page, testInfo, story, session, {
				shots: `6-w4-${i + 1}-${session.discipline}`,
				strength: { rpe: 9, loads: WEEK1_LOADS, sessionRpe: 8, runShare: 1 }
			});
		}
		await weighIn(page, testInfo, story, 81.0, '6-w4-weigh-in');
		await createWeeklyReview(page, testInfo, week4, '6-week-4');
		// Each lift now has its exposures: those logged harder than prescribed keep their load with a
		// set fewer. One change left out, the rest generated.
		await generateNextWeek(page, testInfo, 5, '6-week-4-next-week');
	});

	await test.step('6. week 5: one session and a weigh-in', async () => {
		await nextWeek(page, story);
		await keepGoing(page, testInfo, story, 5, 80.7);
	});

	const lastWeek = () => addDays(story.week1, 35);
	await test.step('6. week 6, fight week: every session, and Today offers the block’s review', async () => {
		await nextWeek(page, story);
		for (const [i, session] of (await weekSessions(lastWeek())).entries()) {
			await logSession(page, testInfo, story, session, {
				shots: `6-w6-${i + 1}-${session.discipline}`,
				strength: { rpe: 7, loads: WEEK1_LOADS, sessionRpe: 7, runShare: 1 }
			});
		}
		await weighIn(page, testInfo, story, 80.3, '6-w6-weigh-in');
		await gotoHydrated(page, '/today');
		const day = page.getByTestId('today-day');
		await expect(day).toHaveAttribute('data-state', 'block-end');
		await expect(day.getByTestId('today-title')).toHaveText('Done');
		await shoot(page, testInfo, '6-today-block-end');
		await day.getByTestId('review-block').click();
		await expect(page).toHaveURL(new RegExp(`${REVIEWS}/c-[0-9a-f-]{36}$`));
	});

	await test.step('6. the cycle review: its sections, then the next block from Next Monday', async () => {
		await expect(page.getByTestId('cycle-review')).toBeVisible();
		const sections = page.getByTestId('review-section');
		const ids = await sections.evaluateAll((all) =>
			all.map((el) => el.getAttribute('data-section'))
		);
		console.log(`[season] cycle review sections: ${ids.join(', ')}`);
		expect(ids).toContain('goals');
		for (const section of await sections.all())
			await expect(section.getByTestId('section-verdict')).not.toBeEmpty();
		await shoot(page, testInfo, '6-cycle-review');
		const card = page.getByTestId('next-cycle');
		await expect(card).toHaveAttribute('data-state', 'open');
		await card.scrollIntoViewIfNeeded();
		await shoot(page, testInfo, '6-cycle-review-next-block');
		const before = (await versions()).length;
		await page.getByTestId('next-cycle-start-block').click();
		await expect(page).toHaveURL(/\/train\/plan$/);
		await expect(toastWith(page, `Next block planned · version ${before + 1}`)).toBeVisible();
		await shoot(page, testInfo, '6-plan-next-block');
	});

	await test.step('6. the next block is planned, the first block’s history intact', async () => {
		const blocks = await query<{ starts: string; outline: boolean; phase: string }>(
			`select b.starts_on::text as starts, b.outline, b.phase
			   from programs p
			   join program_version_blocks vb on vb.version_id = p.current_version_id
			   join program_blocks b on b.id = vb.block_id
			  order by b.starts_on`
		);
		const next = blocks.find((b) => b.starts === addDays(lastWeek(), 7));
		expect(next, 'a block starts the Monday after fight week').toMatchObject({ outline: false });
		await gotoHydrated(page, '/train?week=7');
		await expect(page.getByTestId('session-card').first()).toBeVisible();
		await shoot(page, testInfo, '6-train-week-7');

		// Every workout of the story, still there, with its sets; every version still listed.
		const stored = await query<{ id: string }>(
			`select client_id::text as id from workouts where status = 'completed' order by started_at`
		);
		expect(stored.map((w) => w.id).sort()).toEqual(story.workouts.map((w) => w.id).sort());
		await gotoHydrated(page, '/progress/workouts');
		const rows = page.getByTestId('workout-row');
		const older = page.getByTestId('show-older');
		while (await older.isVisible()) {
			const shown = await rows.count();
			await older.click();
			await expect
				.poll(() => rows.count(), { message: 'older workouts shown' })
				.toBeGreaterThan(shown);
		}
		await expect(rows).toHaveCount(story.workouts.length);
		await shoot(page, testInfo, '6-history-all');
		const all = await versions();
		await gotoHydrated(page, '/train/history');
		await expect(page.getByTestId('version')).toHaveCount(all.length);
		await gotoHydrated(page, '/train/history/1');
		await expect(page.getByTestId('older-version')).toBeVisible();
		await expect(page.getByTestId('version-detail')).toBeVisible();
	});

	await test.step('6. Progress shows the whole story: every complete week, equal to the oracle', async () => {
		await gotoHydrated(page, '/progress');
		const monday = mondayOf(today());
		const o = await figuresBetween(addDays(monday, -84), addDays(monday, -1), today());
		const tile = (id: string) => page.getByTestId(`kpi-${id}`);
		const value = async (id: string) => Number(await tile(id).getAttribute('data-value'));
		await expect(tile('sessions')).toBeVisible();
		expect(o.sessions, 'weeks 1 to 5 hold the story’s workouts').toBe(
			story.workouts.filter((w) => w.week <= 5).length
		);
		expect(await value('sessions'), 'sessions').toBe(o.sessions);
		expect(await value('tonnage'), 'tonnage').toBeCloseTo(o.tonnageKg, 1);
		expect(await value('srpe_load'), 'session-RPE load').toBeCloseTo(o.loadAu, 0);
		expect(await value('adherence'), 'adherence').toBeCloseTo(o.adherencePct!, 1);
		await shoot(page, testInfo, '6-progress');
	});
}

// ---- Act 7: the coach ----------------------------------------------------------------------

const composer = (page: Page) => page.getByRole('form', { name: 'Message your coach' });
const liveAnswer = (page: Page) => page.getByTestId('live-answer').last();
const blocksOf = (page: Page, kind: string) =>
	liveAnswer(page).locator(`[data-testid="answer-block"][data-kind="${kind}"]`);

/** Sends `text` from the Coach tab's composer and waits for the whole answer. */
async function ask(page: Page, text: string) {
	await composer(page).getByRole('textbox', { name: 'Message' }).fill(text);
	await composer(page).getByRole('button', { name: 'Send' }).click();
	await expect(page).toHaveURL(/\/coach\/[0-9a-f-]{36}$/);
	await expect(composer(page).getByRole('button', { name: 'Send' })).toBeVisible({
		timeout: 40_000
	});
	await expect(liveAnswer(page)).not.toHaveAttribute('aria-busy', 'true');
}

async function act7(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('7. the coach answers from this story: the latest weigh-in, as logged', async () => {
		await gotoHydrated(page, '/coach');
		await ask(page, 'What is my weight trend?');
		const facts = blocksOf(page, 'fact');
		await expect(facts.first()).toContainText(`Your latest weigh-in is ${story.weights.at(-1)} kg`);
		await expect(liveAnswer(page).getByTestId('unchecked')).toHaveCount(0);
		await shoot(page, testInfo, '7-coach-weight');
	});

	await test.step('7. the coach answers from this story: the last squat session, set by set', async () => {
		await ask(page, 'Should I increase my squat weight?');
		const [last] = await query<{ id: string }>(
			`select w.id::text from workouts w
			   join set_records r on r.workout_id = w.id
			   join exercises x on x.id = r.exercise_id
			  where x.name = 'Back squat' and not r.is_skipped
			  order by w.started_at desc limit 1`
		);
		const sets = await query<{ weight: number; reps: number; rpe: number | null }>(
			`select r.weight::float8 as weight, r.reps, r.rpe::float8 as rpe
			   from set_records r join exercises x on x.id = r.exercise_id
			  where r.workout_id = $1::uuid and x.name = 'Back squat' and not r.is_skipped
			  order by r.set_index`,
			[last!.id]
		);
		const fact = blocksOf(page, 'fact').first();
		await expect(fact).toContainText('Last squat session');
		for (const set of sets) await expect(fact).toContainText(`${set.weight} kg × ${set.reps}`);
		await expect(liveAnswer(page).getByTestId('unchecked')).toHaveCount(0);
		await shoot(page, testInfo, '7-coach-squat');
	});

	await test.step('7. a question the log cannot ground: a note, and no fact', async () => {
		await ask(page, 'What is my VO2 max?');
		await expect(blocksOf(page, 'note').first()).toContainText('I don’t have data for that yet');
		await expect(blocksOf(page, 'fact')).toHaveCount(0);
		await shoot(page, testInfo, '7-coach-no-data');
	});
}

async function season(page: Page, testInfo: TestInfo) {
	const errors = trackConsoleErrors(page);
	const monday = mondayOf(today());
	const week1 = monday === today() ? monday : addDays(monday, 7);
	const story: Story = { week1, fightOn: addDays(week1, 7 * 5 + 5), workouts: [], weights: [] };
	await act1(page, testInfo, story);
	await act2(page, testInfo, story);
	await act3(page, testInfo, story);
	await act4(page, testInfo, story);
	await act5(page, testInfo, story);
	await act6(page, testInfo, story);
	await act7(page, testInfo, story);
	expect(errors, 'no console errors on the way').toEqual([]);
}

const STORY =
	'a season: onboarding, the build, weeks of logging, a review, a re-plan, a deload, the next block and the coach';

test.describe('on an iPhone', () => {
	test(STORY, async ({ page, request }, testInfo) => {
		await resetReviews(request);
		await page.setViewportSize({ width: 393, height: 659 });
		await season(page, testInfo);
	});
});

test.describe('in a desktop window', () => {
	test.use({ ...DESKTOP });

	test(STORY, async ({ page, request }, testInfo) => {
		await resetReviews(request);
		await season(page, testInfo);
	});
});
