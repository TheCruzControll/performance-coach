/**
 * One owner's season, end to end through the real screens only, with time moved forward between
 * weeks (e2e/time-travel.ts): the baseline journey every slice builds on (PRD §19). Two files run
 * it, e2e/season.serial.e2e.ts on an iPhone and e2e/season-desktop.serial.e2e.ts in a 1440 × 900
 * window, so a serial leg's two workers run them side by side, each in an owner world of its own.
 *
 * Every scheduled or manual CI run takes it: both files on Chromium, and the phone file on WebKit
 * too (scripts/ci-legs.ts NIGHTLY_WEBKIT). Pull requests do not: their leg runs only the files
 * named e2e/journey-*. Each run logs and annotates the day it ran on (`[season] today:` and the
 * `season-day` annotation), so the runs together prove every weekday's path. The story lives on
 * the real weekday: travel() moves the stored world by whole weeks and never the clock, so each
 * weekday walks a different path (the table below). And a run that crosses midnight in
 * Europe/London has its today move under it: every act checks today is still the day the story
 * started on. The scheduled run starts hours after its cron (10:17 UTC; 07:59 to 23:23 UTC
 * observed), so a run can cross midnight in London; season() then skips a run that starts within
 * MIDNIGHT_GUARD_MS of it (the story's longest run, SEASON_TIMEOUT, and the setup before it), with
 * the reason on the report, and `sameDay` stays as the backstop for one that overran its own
 * timeout. travel() moves a timestamp by exactly 7 × 24 hours,
 * so in a week that crosses a daylight-saving change (the last Sunday of March or October) a time
 * moves an hour in London: a local run between 22:00 and 02:00 London time near a change can find
 * a workout on the neighbouring local day. Start it outside those hours then.
 *
 * 1. Today → Continue onboarding: three goals (a Muay Thai fight six weeks out, a marathon and a
 *    strength goal), a body-weight target by fight night, every 1RM blank and a real schedule
 *    (Monday to Saturday, a Muay Thai class on Tuesday and Thursday evenings; Profile → Schedule
 *    then sets five days of the six); Build my program from Today. The plan breaks no 'avoid'
 *    rule; Train shows its findings and the season. Every week of the camp, on Train and in
 *    Postgres, is that schedule: five
 *    training days, the class on each of its days at its time, nothing on Sunday, and strength,
 *    runs and Muay Thai, fight week's strength only what the fight camp's rule leaves (S10): none
 *    after the fight's day less five, each of the camp's lifts kept by then or left out with a
 *    decision. No heavy lower-body session sits right before a class without a trade-off its week
 *    states (S9), read from the stored plan rather than the app's judge.
 * 2. Week 1 is this week (a week's travel, but on a Monday): every session logged from Today or
 *    Train, strength set by set (every set planned stored, Finish asking nothing), runs segment by
 *    segment, the Muay Thai class on each of its days; a weigh-in through Profile → Body. Postgres
 *    holds each class with its minutes and RPE, each run's segments and each lift's sets, and
 *    History shows each discipline's figure. The exercise history agrees with Postgres.
 * 3. Today offers week 1's review: planned against completed equals the oracle; its strength
 *    tonnage, distance run and Muay Thai load equal the oracles and the log; and its card
 *    shortens week 2's runs, in whole minutes, to what week 1's short runs allow.
 * 4. Profile → Goals: strength moves above the marathon. The re-plan notice on Profile and on
 *    Train's week note; the proposal lists its changes week by week, none in week 1, and its impact
 *    leans toward strength; Accept makes a new version whose weeks ahead have no fewer hard sets
 *    and no more running, one of them strictly, and whose fight week keeps the fight camp's
 *    strength rule as act 1's did (S10); the old one stays viewable and the log is untouched.
 * 5. Week 2, a hard week: week 1's loads at RPE 9 to 10, reps missed on two lifts. Its review
 *    proposes a deload with the signals behind it; accepted, week 3 is the deload: every line's
 *    sets cut by the deload's factor, RPE capped, each load lighter by its factor. Week 1's
 *    review, a week on, is not out of date.
 * 6. Weeks 3 to 6: a session and a weigh-in each week, week 4 whole with its review's changes and
 *    Generate next week (week 5 changes as each kept change says, and in nothing else), fight week
 *    whole; Today offers the block's review, its figures equal the oracle and the log, and its
 *    next block's preview is week 7 as stored: the sessions day by day, the exercises, and the
 *    main lifts loaded from the camp's last sets. The first block's history holds, and Progress
 *    equals the oracle over the story.
 * 7. The Coach tab: the latest weigh-in, when the weight target is due and how far off it is, the
 *    last squat session as logged with its best estimated 1RM as Progress shows it, and a question
 *    the log cannot ground, answered with a note and no fact.
 *
 * The weekday decides where today sits in each week. Week 1 starts on the Build's default, Next
 * Monday, which is today on a Monday (start.ts); act 2 travels only while week 1 is ahead
 * (e2e/season-calendar.ts, checked on every weekday in scripts/season-story.test.ts):
 *
 * | Today | Week 1 starts | Act 2     | Today in week 1 | Days behind | Days ahead | Fight night in act 7 |
 * | ----- | ------------- | --------- | --------------- | ----------- | ---------- | -------------------- |
 * | Mon   | today         | no travel | day 1           | none        | Tue to Sat | in 5 days            |
 * | Tue   | in 6 days     | travel(7) | day 2           | Mon         | Wed to Sat | in 4 days            |
 * | Wed   | in 5 days     | travel(7) | day 3           | Mon, Tue    | Thu to Sat | in 3 days            |
 * | Thu   | in 4 days     | travel(7) | day 4           | Mon to Wed  | Fri, Sat   | in 2 days            |
 * | Fri   | in 3 days     | travel(7) | day 5           | Mon to Thu  | Sat        | tomorrow             |
 * | Sat   | in 2 days     | travel(7) | day 6           | Mon to Fri  | none       | today                |
 * | Sun   | tomorrow      | travel(7) | day 7           | Mon to Sat  | none       | yesterday            |
 *
 * Sessions fall on Monday to Saturday. Every later week is entered by one travel(7), so the row
 * holds in weeks 2 to 6. A session is logged whether its day is behind, today or ahead, and its
 * workout is dated today, inside its own week, so each week's figures hold on any day. A week is
 * reviewed once every session in it is done (the review's early path), which any day allows. Where
 * the days differ:
 * - Monday: onboarding's weigh-in and week 1's fall on one day, and the app keeps the last.
 * - Tuesday and Thursday: a class is today in week 1, after the day's run, and is logged as any
 *   session of today is: from Today when Today offers it, else from Train. Act 1 reads the camp
 *   before act 2 moves anything, every date of it from week 1's Monday, so it reads the same on
 *   every day; so do act 2's and act 3's checks of what was logged, all of it dated today.
 * - Saturday, fight night is today; Sunday, it was yesterday. Today shows no goal line for a
 *   passed date (day-words.ts goalEnd) and ends the block from its sessions, not its date, so act 6
 *   reads the same. The weight target is fight night too, under a week away on every weekday, so
 *   the coach states no weekly rate to it (weight-goal.ts requiredRate is null): Monday to
 *   Saturday it says the target is due (in 5 days to today) and how far the trend is from it;
 *   Sunday, past its day, it says nothing of the target.
 *
 * Every act asserts what the owner sees and what Postgres holds. Nothing is seeded: the reset is
 * every serial journey's start, and travel() is the only way time moves. The owner moves with the
 * app's own controls: the tab bar (the rail on a desktop), the links and pagers the screens show.
 * The page loads are opening the app at its start URL, first and again after each travel(), and
 * openWorkoutHistory's, which loads /progress/workouts by its address (acts 2, 4 and 6).
 * Weigh-ins go through Profile → Body, the one screen that records them.
 *
 * Known defects (docs/known-issues.md, "Season journey defects") are marked with knownDefect where
 * the story meets them: each asserts the right behaviour, passes while that fails, and fails the
 * story once it is fixed. Open: S2, and S9, which is an open product question for the
 * owner rather than a settled defect. Fixed and asserted plainly: S1 (v2/18c), in act 6, the
 * Body weight row opens its view; S4 (#670),
 * each run's and class's finish sheet and Progress's load; S5 (#668) and S7 (#669), in act 7; S8,
 * in act 6, each main lift's stored share the one the next block's preview states; S3, in act 3,
 * week 1's review shortening week 2's runs planned by time, in whole minutes; S10, in acts 1 and
 * 4, fight week's strength kept to the fight camp's rule in the first build and the re-plan; S6,
 * in act 6, the camp one block after act 4's re-plan: Today counts its six weeks, and its review
 * starts on week 1's Monday and counts every session the camp completed.
 *
 * Evidence: one screenshot per act. SEASON_EVIDENCE=1 captures every step's screen and records
 * the video and trace of the whole story; without it CI keeps the config's retain-on-failure.
 */
import { readFileSync } from 'node:fs';
import { expect, test, type Locator, type Page, type TestInfo } from '@playwright/test';
import {
	addDays,
	daysBetween,
	mondayOf,
	weekdayOf,
	type IsoDate
} from '../src/lib/domain/calendar';
import { localDay } from '../src/lib/domain/dates';
import {
	RUNNING_DISCIPLINES,
	TIME_OF_DAY_LABEL,
	TIMES_OF_DAY,
	WEEKDAY_INFO,
	type TimeOfDay,
	type Weekday
} from '../src/lib/domain/profile/catalog';
import { TARGETS as DELOAD_TARGETS } from '../src/lib/domain/programming/rules/deload';
import { STRENGTH as CAMP_STRENGTH } from '../src/lib/domain/programming/rules/fight-camp';
import { HARD_SET_MIN_RPE, NON_WORKING_ROLES } from '../src/lib/domain/training/metrics';
import { PRESCRIPTION_LIMITS } from '../src/lib/domain/training/schemas';
import { DEFAULT_LOAD_INCREMENT, roundEstimate, type WeightUnit } from '../src/lib/domain/units';
import { longDate } from '../src/lib/ui/program/words';
import { expectNoSideScroll, isDesktopPage } from './desktop';
import { knownDefect } from './known-defect';
import { pickInSheet } from './next-week-support';
import { adherence, muayThaiWeeks } from './oracles/general';
import { figuresBetween } from './oracles/overview';
import { cycleReviews, programVersions, weeklyReviews } from './oracles/reviews';
import { weeklyRunning } from './oracles/running';
import { weeklyTonnage } from './oracles/strength';
import { weekEvaluation } from './periodisation-support';
import { openMore, PROGRAM_TZ, sessionLine, weekViolations } from './program-support';
import { fightNight, firstMonday, midnightWithin, week1Ahead, weekOf } from './season-calendar';
import {
	answerWeek,
	captureScreen,
	expectReview,
	gotoHydrated,
	openProfile,
	query,
	scheduleDays,
	setLevel,
	TABS,
	toastWith,
	trackConsoleErrors
} from './support';
import { travel } from './time-travel';
import {
	afterDone,
	arriveAtWorkout,
	closeSheet,
	enterNumbers,
	exerciseName,
	finishFromLeaving,
	goToExercise,
	historyAfterDone,
	readOutbox
} from './workout-support';

/** SEASON_EVIDENCE=1: every step's screen, and the story's video and trace. */
const EVIDENCE = process.env.SEASON_EVIDENCE === '1';

/** For each season file's test.use(): a step that cannot act fails in seconds, not at the timeout. */
export const SEASON_USE: Parameters<typeof test.use>[0] = {
	timezoneId: PROGRAM_TZ,
	actionTimeout: 20_000,
	navigationTimeout: 30_000,
	...(EVIDENCE ? { video: 'on', trace: 'on' } : {})
};

/**
 * A whole season: onboarding, a build, weeks of logging, reviews and the coach. It runs in about
 * 3.5 minutes; this stays under the 14-minute step of the serial leg that runs it
 * (scripts/ci-legs.ts), so a stuck story fails as itself, not as a killed step.
 */
export const SEASON_TIMEOUT = 720_000;

export const STORY =
	'a season: onboarding, the build, weeks of logging, a review, a re-plan, a deload, the next block and the coach';

/** The owner's today, as the server reads it (PROGRAM_TZ). */
const today = () => localDay(new Date(), PROGRAM_TZ);

/**
 * How close to London's midnight a run may not start: the longest the story may run
 * (SEASON_TIMEOUT) and two minutes for the setup before it. Starting any later, it cannot cross
 * midnight, so no `sameDay` below can fail a run for the clock.
 */
export const MIDNIGHT_GUARD_MS = SEASON_TIMEOUT + 120_000;

const MONTH_NAMES = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];

/** A weigh-in's day as Body weight says it, apart from the app's words: 'Monday 16 November'. */
const longWeighInDay = (day: IsoDate) =>
	`${WEEKDAY_INFO[weekdayOf(day)].label} ${Number(day.slice(8))} ${MONTH_NAMES[Number(day.slice(5, 7)) - 1]}`;

/**
 * A screen of the story: nothing scrolls sideways, and its shot is kept when it is its act's
 * `key` screen, or every screen with SEASON_EVIDENCE=1. The window's are named apart.
 */
async function shoot(page: Page, testInfo: TestInfo, name: string, key = false) {
	await expectNoSideScroll(page);
	if (!key && !EVIDENCE) return;
	const where = isDesktopPage(page) ? 'desktop' : 'phone';
	await captureScreen(page, testInfo, `season-${where}-${name}`);
}

/** A workout the story finished. */
interface Logged {
	id: string;
	lineage: string;
	title: string;
	/** Its session's day, in today's terms: it moves back a week with every travel(7). */
	date: IsoDate;
	week: number;
	kind: 'strength' | 'run' | 'other';
	/** Its planned session's discipline. */
	discipline: string;
	/**
	 * The session RPE stored: the finish sheet's for a run or a class, the average effort of its
	 * rated sets for strength (v2/10g, Q2).
	 */
	rpe: number;
	/** The minutes logged for a run or a class; null for strength, which the stopwatch times. */
	minutes: number | null;
	/** The seconds logged for a run (its segments) or a class; null for strength. */
	seconds: number | null;
	/** A run's segments as logged, in running order; null for anything else. */
	segments: { metres: number; seconds: number }[] | null;
}

/** What the story keeps as it goes: the dates it was built on and what it logged. */
interface Story {
	/** The real day the story runs on: travel() never moves it. */
	today: IsoDate;
	/** Week 1's Monday, in today's terms: it moves back a week with every travel(7). */
	week1: IsoDate;
	fightOn: IsoDate;
	workouts: Logged[];
	/** The weigh-ins as stored, oldest first: one a day, the last of it. */
	weights: { day: IsoDate; kg: number }[];
}

/**
 * Today is still the day the story started on: a run past midnight in London is a day off. A run
 * that started inside MIDNIGHT_GUARD_MS of midnight never gets here (season() skips it); this is
 * the backstop for one that overran its own timeout.
 */
function sameDay(story: Story) {
	expect(today(), 'the run crossed midnight in Europe/London, so its dates are a day off').toBe(
		story.today
	);
}

/** Where the installed app opens: the manifest's start_url, as the home-screen icon does. */
const START_URL = (
	JSON.parse(readFileSync('static/manifest.webmanifest', 'utf8')) as { start_url: string }
).start_url;

/** The owner opens the app: at the story's start, and again a week on. The one page load. */
async function openApp(page: Page) {
	await gotoHydrated(page, START_URL);
}

type Tab = (typeof TABS)[number]['label'];

/**
 * A tab, from the tab bar (from 1024 px, the rail: both are the Primary navigation), landing on
 * its root: the URL is the tab's own, not a week or view of it the page was on before the tap.
 */
async function openTab(page: Page, tab: Tab) {
	const { path } = TABS.find((t) => t.label === tab)!;
	await page
		.getByRole('navigation', { name: 'Primary' })
		.getByRole('link', { name: tab, exact: true })
		.click();
	await expect(page).toHaveURL(new RegExp(`${path}$`));
}

/**
 * Workout history, by its own address, as the owner follows a link to it: not through Progress's
 * home, whose load writes the reviews that are due (v2/17h), so a week's review would exist before
 * the story's Today offers it (act 3). The home's own row is proved by the Progress specs.
 */
async function openWorkoutHistory(page: Page) {
	await gotoHydrated(page, '/progress/workouts');
	await expect(page).toHaveURL(/\/progress\/workouts$/);
}

/**
 * Train → More → See what has changed: the program's versions, newest first. Another week than
 * this one has Back to this week where More is, so that first.
 */
async function openVersions(page: Page) {
	const back = page.getByTestId('back-to-this-week');
	if (await back.isVisible()) {
		await back.click();
		await expect(page).toHaveURL(/\/train$/);
	}
	await openMore(page);
	await page.getByTestId('open-history').click();
	await expect(page).toHaveURL(/\/train\/history$/);
	await expect(page.getByTestId('version-link').first()).toBeVisible();
}

/** Version `n` from the list of changes: a phone shows one change alone, so Back to the list. */
async function openVersion(page: Page, n: number) {
	const link = page.locator(`[data-testid="version-link"][aria-label$=", version ${n}"]`);
	const back = page.getByTestId('back-to-history');
	// The list is in the page either way; on a phone with a change open it is hidden behind it.
	await expect(link.or(back).filter({ visible: true }).first()).toBeVisible();
	if (!(await link.isVisible())) {
		await back.click();
		await expect(page).toHaveURL(/\/train\/history$/);
	}
	await link.click();
	await expect(page).toHaveURL(new RegExp(`/train/history/${n}$`));
}

/** Train's pager, from the week shown to the next. */
async function nextWeekOnTrain(page: Page, to: number) {
	await page.getByTestId('next-week').click();
	await expect(page).toHaveURL(new RegExp(`/train\\?week=${to}$`));
	await expect(page.getByTestId('program-position')).toContainText(`Week ${to}`);
}

/** Move the world on a week: every date of the story moves back with it, and the app is opened. */
async function nextWeek(page: Page, story: Story) {
	sameDay(story);
	const moved = await travel(7);
	console.log(`[season] travel(7): ${JSON.stringify(moved)}`);
	story.week1 = addDays(story.week1, -7);
	story.fightOn = addDays(story.fightOn, -7);
	story.weights = story.weights.map((w) => ({ ...w, day: addDays(w.day, -7) }));
	for (const workout of story.workouts) workout.date = addDays(workout.date, -7);
	// The device's copy of today's plan is a week old now: the owner opens the app again.
	await openApp(page);
}

/**
 * Controls on `scope` whose whole name matches `name`: a button or a field, never a link, since a
 * session's link can be named for its type ('Recovery run'). Count them once the screen has
 * settled on an element it always shows.
 */
const controls = (scope: Page | Locator, name: RegExp) =>
	scope
		.getByRole('button', { name })
		.or(scope.getByRole('textbox', { name }))
		.or(scope.getByRole('spinbutton', { name }));

/**
 * A recovery note's control, by its whole name (S2): sleep, soreness, energy, a recovery note or a
 * check-in, perhaps 'Add' or 'Log' first and a unit after ('Sleep (hours)').
 */
const RECOVERY =
	/^(?:(?:add|log|record) (?:a |your )?)?(?:recovery (?:note|notes|check-in)|sleep|hours slept|soreness|energy|check-in)(?: \([^)]*\))?$/i;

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

/** Skip the question shown, and land on the step's next question (no request: nothing is kept). */
async function skipQuestion(page: Page, next: string) {
	await page.getByTestId('step-skip').click();
	await expect(page.locator(`.step[data-question="${next}"]`)).toBeVisible();
}

type NewGoal = { title: string; discipline: string } & (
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
) {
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
async function addGoal(page: Page, goal: NewGoal) {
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

const FIGHT = 'First Muay Thai fight';
const MARATHON = 'Valencia marathon';
const STRENGTH_GOAL = 'Squat and deadlift stronger';
const START_WEIGHT = 82.4;
const TARGET_WEIGHT = 79;

/**
 * The schedule: the days open to training (no Sunday), which onboarding enters, and how many of
 * them, which Profile sets after it (onboarding's days a week are the days ticked).
 */
const OPEN_DAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const TRAINING_DAYS = 5;
/** The owner's Muay Thai class, a fixed commitment: its name, days and time, nothing else told. */
const CLASS = {
	label: 'Muay Thai class',
	days: ['tue', 'thu'] as readonly Weekday[],
	time: 'evening' as TimeOfDay
};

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

/** Onboarding as a thumb does it, from Today: three goals, a weight target, 1RMs blank, a schedule. */
async function onboard(page: Page, testInfo: TestInfo, story: Story) {
	await openApp(page);
	await page.getByTestId('today-setup').getByTestId('today-setup-continue').click();
	await expect(page).toHaveURL(/\/onboarding(\/welcome)?$/);
	await stepReady(page, 'welcome');
	await page.getByRole('textbox', { name: 'What’s your name?' }).fill('Niko');
	// Kilograms and kilometres: picked already, a tap on them closes the units sheet.
	await page.getByTestId('units-change').click();
	const unitsSheet = page.getByTestId('units-sheet');
	const metric = unitsSheet.getByRole('radio', { name: 'Kilograms and kilometres', exact: true });
	await expect(metric).toBeChecked();
	await metric.click();
	await expect(unitsSheet).toBeHidden();
	await moveOn(page, 'continue', 'goals');

	// The fight first, six weeks out; the marathon in the spring; strength last.
	await addGoal(page, {
		title: FIGHT,
		discipline: 'Muay Thai',
		event: 'Muay Thai fight',
		date: story.fightOn
	});
	await addGoal(page, {
		title: MARATHON,
		discipline: 'Half / marathon',
		event: 'Marathon',
		date: addDays(story.week1, 7 * 19 + 6)
	});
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

	// Every 1RM blank: week 1 finds them. The skip link is that answer ("I don't know my numbers"),
	// stored as baselines_unknown with the step completed.
	await moveOn(page, 'skip', 'specifics');
	// Running and Muay Thai are a question each: Running's skip goes on to Muay Thai's, whose skip,
	// with nothing told, skips the step (below), as its one Skip did.
	await skipQuestion(page, 'muay-thai');
	// Injuries has no skip link: with none told, its Continue stores none.
	for (const [step, to, button] of [
		['specifics', 'equipment', 'skip'],
		['equipment', 'injuries', 'skip'],
		['injuries', 'exercises', 'continue'],
		['exercises', 'schedule', 'skip']
	] as const) {
		await expect(page.locator(`.step[data-step="${step}"]`)).toBeVisible();
		await moveOn(page, button, to);
	}

	// Monday to Saturday (onboarding's days a week are the days ticked: six), mornings or evenings,
	// Muay Thai on Tuesday and Thursday evenings. Five of the six are set in Profile, below.
	await answerWeek(page, {
		days: OPEN_DAYS.map((day) => WEEKDAY_INFO[day].label),
		times: ['Morning', 'Evening'],
		classes: [
			{
				label: CLASS.label,
				kind: 'Muay Thai',
				days: CLASS.days.map((day) => WEEKDAY_INFO[day].label),
				time: TIME_OF_DAY_LABEL[CLASS.time]
			}
		]
	});
	await expect(page.getByTestId('commitment')).toHaveCount(1);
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

	// The review, a line per answer: six days ticked (Profile sets five, below), every 1RM blank,
	// the weight and its target told; Running and Muay Thai, where and the rest skipped. Training
	// reads in the catalogue's order, which the services sort experience into (toExperienceList).
	await expectReview(page, [
		['goals', `Goals ${FIGHT}, then ${MARATHON}, then 1 more`],
		['experience', 'Training Strength, Half / marathon, Muay Thai'],
		['schedule', 'Week Six days, about an hour'],
		['welcome', 'Name Niko · kg, km'],
		['strength', 'Lifts Week one finds them'],
		[
			'body',
			new RegExp(
				`^\\s*Body ${START_WEIGHT} kg · target ${TARGET_WEIGHT} kg by \\d+ \\w+ \\d{4}\\s*$`
			)
		],
		['not-told', 'Not told Running and Muay Thai, where you train, injuries, favourites']
	]);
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
	story.weights.push({ day: today(), kg: START_WEIGHT });
	expect(await weighIns()).toEqual(story.weights);
	await trainingDaysInProfile(page);
}

/**
 * Profile → Schedule: five sessions a week of the six days open, before the build. Onboarding's
 * days a week are the days ticked (the v2/05 spec Q2); Profile keeps the two apart, so the plan and
 * every later act are built from the same schedule as before (six days free, five sessions).
 */
async function trainingDaysInProfile(page: Page) {
	await openProfile(page);
	await page.getByTestId('section-schedule').click();
	await expect(page).toHaveURL('/profile/schedule');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	const days = scheduleDays(page);
	await expect(days).toHaveValue(String(OPEN_DAYS.length));
	await days.fill(String(TRAINING_DAYS));
	await expect(days).toHaveValue(String(TRAINING_DAYS));
	await page.getByTestId('save-section').click();
	await expect(toastWith(page, 'Saved')).toBeVisible();
	expect(await query('select days_per_week as days from schedules')).toEqual([
		{ days: TRAINING_DAYS }
	]);
	await openTab(page, 'Today');
}

/** Today (where onboarding ends) → Build my program → the preview → Start, landing on Train. */
async function buildFromToday(page: Page, testInfo: TestInfo, story: Story) {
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
	query<{ name: string; phase: string; outline: boolean; starts: string }>(
		`select b.name, b.phase, b.outline, b.starts_on::text as starts
		   from programs p
		   join program_version_blocks vb on vb.version_id = p.current_version_id
		   join program_blocks b on b.id = vb.block_id
		  order by b.starts_on`
	);

/** The schedule onboarding stored, and its commitments. */
async function storedSchedule() {
	const schedules = await query<{ days: number; open: Weekday[] }>(
		`select days_per_week as days, available_days as open from schedules`
	);
	const commitments = await query<{
		id: string;
		discipline: string;
		label: string;
		days: Weekday[];
		time: TimeOfDay | null;
	}>(`select id::text, discipline, label, days, time_of_day as time from schedule_commitments`);
	return { schedules, commitments };
}

/** A session of the current version as the schedule checks read it. */
interface Scheduled {
	/** Its week's Monday and kind. */
	week: IsoDate;
	kind: string;
	lineage: string;
	date: IsoDate;
	time: TimeOfDay | null;
	order: number;
	discipline: string;
	title: string;
	intensity: string;
	/** 'commitment' for a session a commitment placed, with that commitment's id. */
	source: string;
	commitment: string | null;
	/** An other session's format ('class', 'sparring'); null for strength and runs. */
	format: string | null;
	/**
	 * The session's length in minutes, as the page words it: a class's own (its details' duration,
	 * which the subline reads), else the planned estimate.
	 */
	minutes: number;
}

/** Every session of the current version's stored weeks, in day order. */
const scheduled = () =>
	query<Scheduled>(
		`select w.starts_on::text as week, w.kind, s.lineage_id::text as lineage,
		        s.scheduled_on::text as date, s.time_of_day as time, s.order_in_day as "order",
		        s.discipline, s.title, s.intensity, s.source, s.commitment_ref::text as commitment,
		        d.kind as format, coalesce(d.duration_minutes, s.est_minutes) as minutes
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id
		   join planned_sessions s on s.week_id = w.id
		   left join planned_session_details d on d.session_id = s.id
		  order by s.scheduled_on, s.order_in_day`
	);

/** The three disciplines of the story, by a session's or a workout's stored discipline. */
const THREE = {
	strength: (discipline: string) => discipline === 'strength',
	running: (discipline: string) => (RUNNING_DISCIPLINES as readonly string[]).includes(discipline),
	'Muay Thai': (discipline: string) => discipline === 'muay_thai'
};

/**
 * The fight camp's strength rule in fight week (rules/fight-camp.ts STRENGTH, the registered rule
 * fight_camp.strength): none in the last noneInLastDays days before the fight, so none after the
 * fight's day less noneInLastDays + 1, the Monday for the story's Saturday fight, as
 * periodisation/fight-camp.ts fightCampWeeks states it and stores it on the week's targets
 * (strengthLimit). The week keeps each of the camp's lifts that fits by that day, and leaves out
 * the rest, each named by a session_dropped decision of the version under that rule. Read from the
 * current version: the first build in act 1, and the version act 4's re-plan makes.
 */
async function checkFightWeekStrength(story: Story, version: string) {
	const fightWeek = mondayOf(story.fightOn);
	const lastOn = addDays(story.fightOn, -(CAMP_STRENGTH.noneInLastDays + 1));
	const sessions = await scheduled();
	const lifts = (monday: IsoDate) =>
		sessions.filter((s) => s.week === monday && THREE.strength(s.discipline));
	const kept = lifts(fightWeek);
	expect(
		kept.filter((s) => s.date > lastOn).map((s) => `${s.title} on ${s.date}`),
		`${version}: fight week plans no strength after ${lastOn}, the fight’s day less ${CAMP_STRENGTH.noneInLastDays + 1}`
	).toEqual([]);
	const [stored] = await query<{ limit: { sessions: number; lastOn: string | null } | null }>(
		`select w.targets -> 'strengthLimit' as "limit"
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id and w.starts_on = $1::date`,
		[fightWeek]
	);
	expect(stored?.limit?.lastOn, `${version}: fight week’s stored last day for strength`).toBe(
		lastOn
	);
	expect(kept.length, `${version}: fight week’s strength, within its limit`).toBeLessThanOrEqual(
		stored!.limit!.sessions
	);
	const leftOut = await query<{ session: string }>(
		`select d.evidence ->> 'session' as session
		   from programs p
		   join programming_decisions d on d.version_id = p.current_version_id
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id and w.starts_on = $1::date
		  where d.kind = 'session_dropped' and d.rule_key = 'fight_camp.strength'
		    and d.affected ? w.lineage_id::text`,
		[fightWeek]
	);
	// The peak week before it plans the camp's lifts in full: each is kept, or left out and said.
	const peak = lifts(addDays(fightWeek, -7));
	expect(
		[...kept.map((s) => s.title), ...leftOut.map((d) => d.session)].sort(),
		`${version}: each of the camp’s lifts kept by ${lastOn} or left out with a fight_camp.strength decision`
	).toEqual(peak.map((s) => s.title).sort());
	const week = sessions.filter((s) => s.week === fightWeek).map((s) => `${s.title} on ${s.date}`);
	console.log(
		`[season] ${version} fight week strength: ${JSON.stringify({ kept: kept.map((s) => `${s.title} on ${s.date}`), leftOut: leftOut.map((d) => d.session), week })}`
	);
}

/**
 * The fight's day (rules/fight-camp.ts FIGHT_DAY, the registered rule fight_camp.fight_day): the
 * current version stores none of the plan's own sessions on it, only the owner's commitments
 * could stand there, and the story's class is on Tuesday and Thursday. Read from the current
 * version: the first build in act 1, and the version act 4's re-plan makes.
 */
async function checkFightDayFree(story: Story, version: string) {
	const planned = (await scheduled()).filter(
		(s) => s.date === story.fightOn && s.source !== 'commitment'
	);
	expect(
		planned.map((s) => `${s.title} (${s.source})`),
		`${version}: no session of the plan’s own on the fight’s day, ${story.fightOn}`
	).toEqual([]);
}

/** Each strength line of the current version, with its lift's movement pattern as stored. */
const liftLines = () =>
	query<{
		lineage: string;
		pattern: string;
		role: string;
		rpe: number | null;
		loadKind: string;
		loadValue: number | null;
	}>(
		`select s.lineage_id::text as lineage, x.pattern, sp.role, sp.target_rpe::float8 as rpe,
		        sp.load_kind as "loadKind", sp.load_value::float8 as "loadValue"
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join planned_sessions s on s.week_id = vw.week_id
		   join planned_exercises pe on pe.session_id = s.id
		   join exercises x on x.id = pe.exercise_id
		   join set_prescriptions sp on sp.planned_exercise_id = pe.id`
	);

/**
 * PRD §5's lead example, read from the stored plan alone rather than through the app's own judge
 * (interference.ts): heavy lower-body work right before hard Muay Thai.
 * - A heavy lower-body session is a strength session holding a working line (no warm-up or ramp)
 *   of a squat, hinge, lunge or Olympic lift, by the movement pattern the exercise library
 *   stores, that is heavy: at RPE 8 or more (two reps or fewer in reserve), at 80 % or more of a
 *   1RM, or in a session planned hard or very hard.
 * - The Muay Thai it guards is the owner's class, a session the Muay Thai commitment placed,
 *   whatever intensity the app assumed for it (the owner did not say), and any Muay Thai session
 *   planned hard or very hard, or as sparring.
 * - Right before is the day before, or earlier the same day: by time of day when both have one,
 *   else by their order in the day.
 */
const HEAVY_LOWER = {
	patterns: ['squat', 'hinge', 'lunge', 'olympic'],
	rpe: 8,
	share: 0.8,
	shares: ['percent_1rm', 'from_e1rm'],
	hard: ['hard', 'very_hard']
};

/** Whether `a` comes earlier on its day than `b`, on the same day. */
function earlierThan(a: Scheduled, b: Scheduled) {
	if (a.date !== b.date) return false;
	const rank = (s: Scheduled) =>
		s.time === null || s.time === 'varies' ? null : TIMES_OF_DAY.indexOf(s.time);
	const [x, y] = [rank(a), rank(b)];
	return x !== null && y !== null && x !== y ? x < y : a.order < b.order;
}

/**
 * The pairs of the PRD's rule in the current version's stored weeks (HEAVY_LOWER): each heavy
 * lower-body session, and the guarded Muay Thai session right after it.
 */
async function heavyBeforeMuayThai() {
	const sessions = await scheduled();
	const lines = Map.groupBy(await liftLines(), (line) => line.lineage);
	const heavy = sessions.filter((s) =>
		(lines.get(s.lineage) ?? []).some(
			(line) =>
				HEAVY_LOWER.patterns.includes(line.pattern) &&
				!(NON_WORKING_ROLES as readonly string[]).includes(line.role) &&
				// The line itself is heavy: a light accessory in a hard session is not heavy squats.
				((line.rpe ?? 0) >= HEAVY_LOWER.rpe ||
					(HEAVY_LOWER.shares.includes(line.loadKind) &&
						(line.loadValue ?? 0) >= HEAVY_LOWER.share))
		)
	);
	const guarded = sessions.filter(
		(s) =>
			s.discipline === 'muay_thai' &&
			(s.source === 'commitment' ||
				HEAVY_LOWER.hard.includes(s.intensity) ||
				s.format === 'sparring')
	);
	const pairs = heavy.flatMap((h) =>
		guarded
			.filter((m) => m.date === addDays(h.date, 1) || earlierThan(h, m))
			.map((m) => ({ heavy: h, thai: m }))
	);
	return { heavy, guarded, pairs };
}

async function act1(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('1. Today → onboarding: a fight, a marathon, a strength goal and a weight target, 1RMs blank', async () => {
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
		await shoot(page, testInfo, '1-train-plan', true);
	});

	await test.step('1. the camp is the schedule onboarding entered: its days, the class on its days and time, no Sunday, three disciplines a week', async () => {
		const { schedules, commitments } = await storedSchedule();
		expect(schedules.map(({ days, open }) => ({ days, open: [...open].sort() }))).toEqual([
			{ days: TRAINING_DAYS, open: [...OPEN_DAYS].sort() }
		]);
		expect(
			commitments.map(({ id: _, days, ...rest }) => ({ ...rest, days: [...days].sort() }))
		).toEqual([
			{
				discipline: 'muay_thai',
				label: CLASS.label,
				time: CLASS.time,
				days: [...CLASS.days].sort()
			}
		]);
		const classId = commitments[0]!.id;
		const sessions = await scheduled();
		const weeks = await seasonWeeks();
		expect(weeks.length, 'the camp’s six weeks are stored').toBe(6);
		const fightWeek = mondayOf(story.fightOn);
		expect(weeks.find((w) => w.starts === fightWeek)?.kind, 'fight night’s week').toBe('event');
		for (const [i, { starts, kind }] of weeks.entries()) {
			const what = `week ${i + 1} (${kind})`;
			const week = sessions.filter((s) => s.week === starts);
			// The training days counted include the class's (rules/days.ts, daysPerWeek).
			expect(new Set(week.map((s) => s.date)).size, `${what}: its training days`).toBe(
				TRAINING_DAYS
			);
			expect(
				week.filter((s) => !OPEN_DAYS.includes(weekdayOf(s.date))).map((s) => s.date),
				`${what}: nothing on Sunday, the day left out`
			).toEqual([]);
			// All three every week. Fight week's strength is what the fight camp's rule leaves it
			// (checkFightWeekStrength, below), which may be none: its runs and Muay Thai are checked
			// here.
			for (const [name, holds] of Object.entries(THREE)) {
				if (starts === fightWeek && name === 'strength') continue;
				expect(week.filter((s) => holds(s.discipline)).length, `${what}: ${name}`).toBeGreaterThan(
					0
				);
			}
			// The class on each of its days at its time (commitments.ts places it in every week; a
			// deload eases it in place), and no other session from it.
			const classes = week.filter((s) => s.source === 'commitment');
			expect(
				classes.map(({ date, time, title, discipline, commitment }) => ({
					day: weekdayOf(date),
					time,
					title,
					discipline,
					commitment
				})),
				`${what}: the class on ${CLASS.days.map((d) => WEEKDAY_INFO[d].label).join(' and ')}`
			).toEqual(
				CLASS.days.map((day) => ({
					day,
					time: CLASS.time,
					title: CLASS.label,
					discipline: 'muay_thai',
					commitment: classId
				}))
			);
		}
		// Fight week's rules on them: the fight camp's strength rule (S10), and its day kept free.
		await checkFightWeekStrength(story, 'the first build');
		await checkFightDayFree(story, 'the first build');
	});

	await test.step('1. Train shows each week of the camp as stored, and the class’s day and time', async () => {
		const sessions = await scheduled();
		const weeks = await seasonWeeks();
		await openTab(page, 'Train');
		await expect(page.getByTestId('program-position')).toContainText('Week 1 of');
		const cards = page.getByTestId('session-card');
		for (const [i, { starts }] of weeks.entries()) {
			if (i > 0) await nextWeekOnTrain(page, i + 1);
			const planned = sessions.filter((s) => s.week === starts);
			await expect(cards).toHaveCount(planned.length);
			expect(
				await cards.evaluateAll((all) =>
					all.map((card) => [
						card.getAttribute('data-date'),
						card.querySelector('.title')?.textContent?.trim()
					])
				),
				`week ${i + 1} on Train: each session on its day`
			).toEqual(planned.map((s) => [s.date, s.title]));
		}
		await shoot(page, testInfo, '1-train-fight-week');
		// A class's page says its day, time and length: Today, a weekday of this week, or its date,
		// then the length the plan stored (the class's own, or its default when none was set).
		for (const session of sessions.filter(
			(s) => s.week === story.week1 && s.source === 'commitment'
		)) {
			await openTab(page, 'Train');
			await page.locator(`a[href="/train/session/${session.lineage}"]`).first().click();
			await expect(page).toHaveURL(`/train/session/${session.lineage}`);
			await expect(page.getByTestId('session-detail')).toBeVisible();
			const day =
				session.date === today()
					? 'Today'
					: mondayOf(session.date) === mondayOf(today())
						? WEEKDAY_INFO[weekdayOf(session.date)].label
						: longDate(session.date);
			await expect(
				page
					.getByText(`${day} · ${TIME_OF_DAY_LABEL[CLASS.time]} · ${session.minutes} min`, {
						exact: true
					})
					.first()
			).toBeVisible();
			await shoot(page, testInfo, `1-class-${weekdayOf(session.date)}`);
		}
	});

	await test.step('1. no heavy lower-body session right before a Muay Thai class, unless the week says why', async () => {
		const { heavy, guarded, pairs } = await heavyBeforeMuayThai();
		const weeks = await seasonWeeks();
		expect(guarded.filter((s) => s.source === 'commitment').length, 'every class is guarded').toBe(
			weeks.length * CLASS.days.length
		);
		expect(heavy.length, 'the camp holds heavy lower-body sessions to check').toBeGreaterThan(0);
		// A pair the app keeps on purpose is a finding of its week's evaluation, the one Train's
		// week note lists (e2e/train-findings.serial.e2e.ts proves the two equal), that names both
		// sessions and states the trade-off (its resolution).
		const findings = new Map<IsoDate, Awaited<ReturnType<typeof weekEvaluation>>['findings']>();
		const unexplained: string[] = [];
		for (const { heavy: h, thai } of pairs) {
			const monday = mondayOf(thai.date);
			if (!findings.has(monday))
				findings.set(monday, (await weekEvaluation(monday, today())).findings);
			const traded = findings
				.get(monday)!
				.some(
					(f) =>
						!!f.resolution?.text &&
						[h, thai].every((s) => f.sessions.some((n) => n.lineage === s.lineage))
				);
			if (!traded) unexplained.push(`${h.title} on ${h.date}, then ${thai.title} on ${thai.date}`);
		}
		console.log(`[season] heavy lower body right before Muay Thai: ${JSON.stringify(unexplained)}`);
		await knownDefect(
			'S9',
			"open product question, stricter than PRD §5's hard Muay Thai: no heavy lower-body session the day before or earlier the same day as a Muay Thai class of unknown intensity, unless its week states the trade-off",
			() => expect(unexplained, 'heavy lower body right before a class').toEqual([])
		);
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

/** A set prescription line of the current version, with its session and exercise. */
interface Line {
	session: string;
	/** Its planned exercise's lineage. */
	exercise: string;
	/** Its place among its exercise's lines, from 1, as a next-week change names it (position). */
	line: number;
	name: string;
	role: string;
	sets: number;
	repsMin: number | null;
	repsMax: number | null;
	seconds: number | null;
	metres: number | null;
	targetRpe: number | null;
	loadKind: string;
	loadValue: number | null;
	loadUnit: string | null;
	loadBasis: string | null;
	restSeconds: number | null;
}

/** A line's key: its planned exercise and place, the same in every version. */
const lineKey = (line: Pick<Line, 'exercise' | 'line'>) => `${line.exercise}:${line.line}`;

/** The current version's strength lines in the week from `monday`, in session and line order. */
const strengthLines = (monday: IsoDate) =>
	query<Line>(
		`select s.lineage_id::text as session, pe.lineage_id::text as exercise,
		        (row_number() over (partition by pe.id order by sp.position))::int as line,
		        x.name, sp.role, sp.sets, sp.reps_min as "repsMin", sp.reps_max as "repsMax",
		        sp.seconds, sp.metres, sp.target_rpe::float8 as "targetRpe",
		        sp.load_kind as "loadKind", sp.load_value::float8 as "loadValue",
		        sp.load_unit as "loadUnit", sp.load_basis as "loadBasis",
		        sp.rest_seconds as "restSeconds"
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id and w.starts_on = $1::date
		   join planned_sessions s on s.week_id = w.id
		   join planned_exercises pe on pe.session_id = s.id
		   join exercises x on x.id = pe.exercise_id
		   join set_prescriptions sp on sp.planned_exercise_id = pe.id
		  order by s.scheduled_on, s.order_in_day, pe.position, sp.position`,
		[monday]
	);

/**
 * Each planned exercise of the session workout `id` (a client id) was started from: the sets its
 * prescription lines plan, and the live sets stored against it, logged or missed, never skipped.
 */
const setsAgainstPlan = (id: string) =>
	query<{ name: string; planned: number; stored: number }>(
		`select x.name, sum(sp.sets)::int as planned,
		        (select count(*)::int from set_records r
		          where r.workout_id = w.id and r.planned_exercise_lineage_id = pe.lineage_id
		            and r.deleted_at is null and not r.is_skipped) as stored
		   from workouts w
		   join planned_exercises pe on pe.session_id = w.planned_session_id
		   join exercises x on x.id = pe.exercise_id
		   join set_prescriptions sp on sp.planned_exercise_id = pe.id
		  where w.client_id::text = $1
		  group by w.id, pe.id, pe.lineage_id, pe.position, x.name
		  order by pe.position`,
		[id]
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

/** The set at hand's screen (v2/10d): the set is the whole screen, with one Done. */
const setScreen = (page: Page) => page.getByTestId('set-logger');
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

/** The effort the resting screen takes for a set's RPE: a whole number from 6 to 10 (v2/10b). */
const effortOf = (rpe: number) => Math.min(10, Math.max(6, Math.round(rpe)));

/** How a session is logged: the RPE each set is given, the sets that fall short, the runs. */
interface LogPlan {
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

/**
 * More sets than any exercise of the plan holds. The loop bounds the whole workout, not one
 * exercise, at the exercises' count times this: a workout still open after that many is stuck.
 */
const MAX_SETS = 12;

/**
 * Logs the set at hand with fewer reps than planned, `missed` short (v2/10d): What happened? →
 * I got fewer reps, and its Log. A set with no planned reps to fall short of is logged as it is.
 */
async function logShort(page: Page, missed: number) {
	await setScreen(page).getByTestId('set-more').click();
	const happened = page.getByTestId('what-happened');
	await expect(happened).toBeVisible();
	const fewer = happened.getByTestId('happened-fewer');
	if ((await fewer.count()) === 0) {
		await closeSheet(page, 'what-happened');
		await setScreen(page).getByTestId('complete-set').click();
		return;
	}
	await fewer.click();
	const sheet = page.getByTestId('fewer-reps');
	await expect(sheet).toBeVisible();
	const planned = Number(/Of (\d+) planned/.exec((await sheet.textContent()) ?? '')?.[1]);
	await enter(stepperIn(sheet, 'fewer-reps-count'), String(Math.max(0, planned - missed)));
	await sheet.getByTestId('log-fewer').click();
	await expect(sheet).toBeHidden();
}

/**
 * A timed set held (v2/10f): its Start, the hold on screen for a second (a Stop within half a
 * second of Start is a double tap's second, no Stop), then Stop, which logs it.
 */
async function holdAndStop(page: Page) {
	const button = setScreen(page).getByTestId('complete-set');
	await expect(button).toHaveText('Start');
	await button.click();
	await expect(setScreen(page).getByTestId('hold')).toBeVisible();
	await expect(button).toHaveText('Stop');
	await expect(setScreen(page).getByRole('timer', { name: 'Held' })).not.toHaveText('0:00');
	await button.click();
}

/** The exercise on screen, by its heading, without a superset's label (`A2 Plank` is Plank). */
const nameOnScreen = async (page: Page) =>
	((await exerciseName(page).textContent()) ?? '').trim().replace(/^[A-Z]+\d+ /, '');

/**
 * Logs every set of every exercise on the strength workout, as `log` says, until the last is done.
 * The app moves on by itself after an exercise's last set (v2/10d, log.ts), as the owner sees it:
 * the loop follows the screen, logging the set at hand by its exercise's name, and never goes to one.
 */
async function logStrengthSets(page: Page, names: string[], log: LogPlan) {
	// The end: That was the last set (v2/10g, L1), which follows the last Done.
	const done = page.getByTestId('last-set');
	const atHand = setScreen(page).or(done).first();
	await expect(atHand).toBeVisible();
	if ((await nameOnScreen(page)) !== names[0]) await goToExercise(page, names[0]!);
	const logged = new Map(names.map((name) => [name, 0]));
	// A superset's names come back in turn, so the loop runs to the end state, not to a new name.
	for (let sets = 0; ; sets++) {
		await expect(atHand).toBeVisible();
		if (await done.isVisible()) break;
		if (sets === names.length * MAX_SETS)
			throw new Error(`the workout is not done after ${sets} sets`);
		const name = await nameOnScreen(page);
		expect(names, `the set at hand, ${name}, is a planned exercise's`).toContain(name);
		const line = setScreen(page).getByTestId('exercise-line');
		const before = (await line.textContent())?.trim() ?? '';
		// Its first set (nothing logged in it yet) says the exercises' count on its line.
		const first = before.startsWith('Exercise ');
		const forced = log.force && log.loads[name] !== undefined;
		// A weight the plan leaves to the owner reads a dash: typed into the numbers' sheet. A
		// hold's numbers would log it (nothing was held), so a hold is held as it stands: its Start,
		// then its Stop, which logs the seconds held (v2/10f).
		const blank = (await setScreen(page).getByTestId('set-xl-value').textContent())?.trim() === '—';
		const hold = /^Hold/.test(
			(await setScreen(page).getByTestId('set-m').allTextContents()).join()
		);
		if (!hold && forced) await enterNumbers(page, { load: String(log.loads[name]) });
		else if (!hold && blank) await enterNumbers(page, { load: String(log.loads[name] ?? 40) });
		if (hold) await holdAndStop(page);
		else if (log.short?.names.includes(name)) await logShort(page, log.short.missed);
		else await setScreen(page).getByTestId('complete-set').click();
		await afterDone(page, { effort: effortOf(first ? log.rpe : log.rpe - 1) });
		logged.set(name, logged.get(name)! + 1);
		// Logged: the screen moved on, to the next set, the superset's partner, or the next
		// exercise, or That was the last set.
		await expect
			.poll(async () => (await line.allTextContents()).map((t) => t.trim()).join() !== before, {
				message: `a ${name} set logged`
			})
			.toBe(true);
	}
	// Only the workout's last set ends on That was the last set: every other one moved on by itself.
	await expect(
		done.getByTestId('up-next-finish'),
		'the set done is the last: nothing is left'
	).toBeVisible();
	for (const name of names) expect(logged.get(name), `${name}: its sets logged`).toBeGreaterThan(0);
}

/**
 * Finishes the workout, answering what it asks, and lands on its History. A strength workout and
 * a run finish on Done (v2/10g, F1; the run's v2/13d): its last Done opened it already for a run,
 * the menu's Finish workout for strength, and every planned set or segment was logged, so it says
 * nothing is still open. A strength Done asks no session RPE (the sets' average effort is its own,
 * Q2); a run's asks effort once, 1 to 10, answered with `sessionRpe`, and offers the minutes the
 * run took, from the time logged rather than the stopwatch's minute (#670). A class has no Done:
 * its Save finished it (logOtherSession, with `sessionRpe` and `minutes`), so this waits for
 * History and reads the finish back. `minutes` is what was logged for a run or a class.
 * Returns the workout's id and how many recovery controls the summary offered (S2).
 */
async function finishWorkout(
	page: Page,
	testInfo: TestInfo,
	shot: string,
	{
		sessionRpe,
		minutes,
		kind
	}: { sessionRpe: number; minutes: number | null; kind: 'strength' | 'run' | 'other' }
) {
	// A class is finished by its Save (logOtherSession): nothing to open, only History to wait for.
	if (kind === 'other') {
		await historyAfterDone(page);
		await expect(page.getByTestId('workout-detail')).toBeVisible();
		const id = new URL(page.url()).pathname.split('/').at(-1)!;
		expect(
			(
				await query<{ rpe: number | null; seconds: number | null }>(
					'select session_rpe::float8 as rpe, duration_s as seconds from workouts where client_id::text = $1',
					[id]
				)
			)[0],
			'the class finished with the minutes and effort Save was given'
		).toEqual({ rpe: sessionRpe, seconds: minutes! * 60 });
		await shoot(page, testInfo, shot);
		return { id, recovery: 0 };
	}
	if (kind !== 'run') await finishFromLeaving(page);
	const sheet = page.getByTestId('finish-sheet');
	await expect(sheet).toBeVisible();
	if (kind === 'strength') {
		await expect(sheet.getByTestId('workout-summary')).toBeVisible();
		await expect(sheet, 'Finish leaves no set open: every planned set is logged').not.toContainText(
			'still open'
		);
		await expect(sheet.getByRole('radio'), 'Done asks no session RPE').toHaveCount(0);
	} else if (kind === 'run') {
		await expect(sheet.getByTestId('workout-summary')).toBeVisible();
		await expect(
			sheet,
			'Finish leaves no segment open: every planned one is logged'
		).not.toContainText('still open');
		const radio = sheet.getByRole('radio', { name: String(sessionRpe), exact: true });
		await expect(radio, `Done asks the run's effort, ${sessionRpe}`).toHaveCount(1);
		await radio.check();
		// The minutes: the time logged, not the stopwatch's.
		const words =
			minutes! < 60
				? `${minutes} min`
				: `${Math.floor(minutes! / 60)} h ${String(minutes! % 60).padStart(2, '0')} min`;
		await expect(
			sheet.getByTestId('finish-minutes'),
			`the minutes are the ${words} logged`
		).toHaveText(new RegExp(`^${words}`));
	}
	const recovery = await controls(sheet, RECOVERY).count();
	await shoot(page, testInfo, shot);
	await sheet.getByTestId('finish-done').click();
	await historyAfterDone(page);
	await expect(page.getByTestId('workout-detail')).toBeVisible();
	return { id: new URL(page.url()).pathname.split('/').at(-1)!, recovery };
}

/**
 * Opens `session` the owner's way: from Today when it is today's first session to do, else from
 * Train's week, its line, and Start workout on its page. Returns the workout page it opened.
 */
async function startSession(page: Page, session: Planned): Promise<'strength' | 'run' | 'other'> {
	const start = `/workout?start=${session.lineage}`;
	let fromToday = false;
	if (session.date === today()) {
		await openTab(page, 'Today');
		await expect(page.getByTestId('today-day')).toBeVisible();
		const lead = page.getByTestId('today-day').getByTestId('start-workout');
		if ((await lead.count()) > 0 && (await lead.getAttribute('href')) === start) {
			await lead.click();
			fromToday = true;
		}
	}
	if (!fromToday) {
		await openTab(page, 'Train');
		await page.locator(`a[href="/train/session/${session.lineage}"]`).first().click();
		await expect(page).toHaveURL(`/train/session/${session.lineage}`);
		await expect(page.getByTestId('session-detail')).toBeVisible();
		const button = page.getByTestId('start-workout');
		await expect(button).toHaveAttribute('href', start);
		await button.click();
	}
	// A strength session or a run is read in Before you start first (v2/10h, v2/13g): its Start is tapped.
	const path = await arriveAtWorkout(page);
	await expect(page.locator('main#main[data-ready]')).toBeAttached();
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
 * Logs the run on screen, one segment to a screen (v2/13d): each `share` of its planned distance
 * (or of its planned time at 6:00 a km), at 6:00 a km, typed into the segment's sheet. A recovery
 * is the resting screen: Start logs it with the time it kept, and Segments corrects it to its
 * share, so every value returned is what was typed. Returns each segment's metres and seconds
 * logged. The last Done leaves the run on Done, for finishWorkout.
 */
async function logRunSegments(page: Page, lineage: string, share: number) {
	const entry = page.getByTestId('run-entry');
	const sheet = page.getByTestId('run-entry-sheet');
	const rest = page.getByTestId('rest-timer');
	const planned = await runSegments(lineage);
	const logged: { metres: number; seconds: number }[] = [];
	let recoveries = 0;
	/** Types a segment's distance and time into the open sheet, and Use sends them. */
	const use = async (metres: number, time: number) => {
		await enter(stepperIn(sheet, 'segment-distance'), String(metres / 1000));
		await enter(stepperIn(sheet, 'segment-time'), clock(time));
		await sheet.getByTestId('use-segment').click();
		await expect(sheet).toBeHidden();
	};
	for (const [i, segment] of planned.entries()) {
		const these =
			Math.round(((segment.metres ?? (segment.seconds ?? 600) / 0.36) * share) / 100) * 100;
		// Whole hundreds of metres at 0.36 s a metre: whole seconds.
		const time = (these * 360) / 1000;
		logged.push({ metres: these, seconds: time });
		await expect(entry.or(rest).first()).toBeVisible();
		if (await rest.isVisible()) {
			recoveries += 1;
			await page.getByTestId('start-next').click();
			await expect(rest).toBeHidden();
			// Nothing planned left after it: Done is showing, and its way back is the segment.
			if (i === planned.length - 1) await page.getByTestId('keep-going').click();
			await entry.getByTestId('run-label').click();
			const segments = page.getByTestId('run-segments');
			await expect(segments).toBeVisible();
			await segments
				.getByTestId('run-segment')
				.filter({ has: page.getByText(`Recovery ${recoveries}`, { exact: true }) })
				.click();
			await expect(sheet).toBeVisible();
			await use(these, time);
			await page.getByTestId('keep-going').click();
			await expect(segments).toBeHidden();
		} else {
			await entry.getByTestId('run-xl').click();
			await expect(sheet).toBeVisible();
			await use(these, time);
		}
	}
	await expect(page.getByTestId('finish-sheet')).toBeVisible();
	return logged;
}

/** The sum of `key` over `items`. */
const sumOf = <K extends string>(items: readonly Record<K, number>[], key: K) =>
	items.reduce((total, item) => total + item[key], 0);

/**
 * Logs a class or other session: Finish on its live screen, then How was it?'s minutes and how hard
 * it was, and Save, which finishes it (v2/13f): the story's finish step only waits for History.
 */
async function logOtherSession(page: Page, minutes: number, rpe: number) {
	await page.getByTestId('class-finish').click();
	const after = page.getByTestId('session-after');
	await expect(after).toBeVisible();
	await enter(stepperIn(after, 'session-duration'), String(minutes));
	// The effort is on the page (How was it?), no sheet.
	await page
		.getByTestId('effort')
		.getByRole('radio', { name: String(rpe), exact: true })
		.check();
	await page.getByTestId('save-session').click();
}

/**
 * A strength workout's session RPE as its finish stored it (v2/10g, Q2): the mean of its rated
 * working sets' effort, rounded half up. Each strength session here rates its sets on their rests,
 * so it has one; the story's loads then read it.
 */
async function averageEffortStored(id: string): Promise<number> {
	const [workout] = await query<{ rpe: number | null }>(
		'select session_rpe::float8 as rpe from workouts where client_id::text = $1',
		[id]
	);
	const rated = await query<{ rpe: number }>(
		`select r.rpe::float8 as rpe
		   from set_records r join workouts w on w.id = r.workout_id
		  where w.client_id::text = $1 and r.deleted_at is null and not r.is_skipped
		    and not r.is_warmup and r.rpe is not null`,
		[id]
	);
	expect(rated.length, 'a strength session’s sets rated on their rests').toBeGreaterThan(0);
	const mean = rated.reduce((sum, set) => sum + set.rpe, 0) / rated.length;
	const average = Math.floor(Number(mean.toFixed(6)) + 0.5);
	expect(workout?.rpe, 'its session RPE is its sets’ average effort').toBe(average);
	return average;
}

/**
 * Logs `session` start to finish through its screens. Returns its workout's client id, its kind
 * and the recovery controls its summary offered.
 */
async function logSession(
	page: Page,
	testInfo: TestInfo,
	story: Story,
	session: Planned,
	{ shots, plan }: { shots: string; plan: LogPlan }
) {
	const kind = await startSession(page, session);
	await shoot(page, testInfo, `${shots}-start`);
	let minutes: number | null = null;
	let seconds: number | null = null;
	let segments: Logged['segments'] = null;
	if (kind === 'strength') {
		const names = (await sessionExercises(session.lineage)).map((e) => e.name);
		console.log(`[season] ${session.title} on ${session.date}: ${names.join(', ')}`);
		await logStrengthSets(page, names, plan);
	} else if (kind === 'run') {
		segments = await logRunSegments(page, session.lineage, plan.runShare);
		seconds = sumOf(segments, 'seconds');
		minutes = Math.round(seconds / 60);
	} else {
		minutes = session.discipline === 'muay_thai' ? 90 : 45;
		seconds = minutes * 60;
		await logOtherSession(page, minutes, plan.sessionRpe);
	}
	if (kind !== 'other') {
		await synced(page);
		await shoot(page, testInfo, `${shots}-logged`);
	}
	const { id, recovery } = await finishWorkout(page, testInfo, `${shots}-summary`, {
		sessionRpe: plan.sessionRpe,
		minutes,
		kind
	});
	if (kind === 'strength') {
		// Every set the session planned is stored, live, against its planned exercise, and no other.
		const lines = await setsAgainstPlan(id);
		expect(lines.length, `${session.title}: its planned exercises`).toBeGreaterThan(0);
		for (const line of lines)
			expect(line.stored, `${session.title}, ${line.name}: a set stored for each planned`).toBe(
				line.planned
			);
		const [all] = await query<{ n: number }>(
			`select count(*)::int as n from set_records r join workouts w on w.id = r.workout_id
			  where w.client_id::text = $1 and r.deleted_at is null`,
			[id]
		);
		expect(all!.n, `${session.title}: no set beyond the plan`).toBe(
			lines.reduce((sum, line) => sum + line.planned, 0)
		);
	}
	story.workouts.push({
		id,
		lineage: session.lineage,
		title: session.title,
		date: session.date,
		week: weekOf(session.date, story.week1),
		kind,
		discipline: session.discipline,
		rpe: kind === 'strength' ? await averageEffortStored(id) : plan.sessionRpe,
		minutes,
		seconds,
		segments
	});
	return { id, kind, recovery };
}

/** Today's weight through Profile → Body and nutrition, the one screen that records it. */
async function weighIn(page: Page, testInfo: TestInfo, story: Story, kg: number, shot: string) {
	await openProfile(page);
	await page.getByTestId('section-body').click();
	await expect(page).toHaveURL('/profile/body');
	await expect(page.getByTestId('section-editor')).toHaveAttribute('aria-busy', 'false');
	await page.getByRole('textbox', { name: /^Body weight/ }).fill(String(kg));
	await page.getByTestId('save-section').click();
	await expect(toastWith(page, 'Saved')).toBeVisible();
	await shoot(page, testInfo, shot);
	// One weigh-in a day: a second the same day (onboarding's and week 1's, on a Monday) replaces it.
	const day = today();
	if (story.weights.at(-1)?.day === day) story.weights.pop();
	story.weights.push({ day, kg });
	expect(await weighIns()).toEqual(story.weights);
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
	await test.step('2. week 1 is this week: a week on, unless it starts today', async () => {
		sameDay(story);
		if (week1Ahead(story.week1, today())) await nextWeek(page, story);
		expect(story.week1).toBe(mondayOf(today()));
		await openTab(page, 'Train');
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
				// Short of the plan's runs: week 1's review holds week 2's running to what was run.
				plan: { rpe: 8, loads: WEEK1_LOADS, sessionRpe: 7, runShare: 0.6 }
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

	await test.step('2. week 1 in all three disciplines, stored as logged: each class, each run by segment, each strength session by set', async () => {
		const week1 = story.workouts.filter((w) => w.week === 1);
		const stored = await query<{ id: string; discipline: string }>(
			`select client_id::text as id, discipline from workouts where status = 'completed'`
		);
		const ids = new Set(week1.map((w) => w.id));
		for (const [name, holds] of Object.entries(THREE)) {
			expect(
				stored.filter((w) => ids.has(w.id) && holds(w.discipline)).length,
				`week 1 logs ${name}`
			).toBeGreaterThan(0);
		}
		// The class on each of its days: its workout, with the minutes and RPE logged.
		const classes = (await scheduled()).filter(
			(s) => s.week === story.week1 && s.source === 'commitment'
		);
		expect(
			classes.map((s) => weekdayOf(s.date)),
			'week 1’s classes'
		).toEqual([...CLASS.days]);
		for (const session of classes) {
			const what = `the class on ${WEEKDAY_INFO[weekdayOf(session.date)].label}`;
			const logged = week1.find((w) => w.lineage === session.lineage);
			expect(logged, `${what}: logged`).toBeDefined();
			expect(
				await query(
					`select w.status, w.discipline, w.duration_s as seconds,
					        w.session_rpe::float8 as rpe, o.duration_minutes as minutes,
					        o.rpe::float8 as effort
					   from workouts w join other_session_records o on o.workout_id = w.id
					  where w.client_id::text = $1`,
					[logged!.id]
				),
				`${what}: stored as logged`
			).toEqual([
				{
					status: 'completed',
					discipline: 'muay_thai',
					seconds: logged!.minutes! * 60,
					rpe: logged!.rpe,
					minutes: logged!.minutes,
					effort: logged!.rpe
				}
			]);
		}
		// Each run, segment by segment as it was logged.
		const runs = week1.filter((w) => w.kind === 'run');
		expect(runs.length, 'week 1’s runs').toBeGreaterThan(0);
		for (const run of runs) {
			expect(
				await query(
					`select g.distance_m::float8 as metres, g.duration_s as seconds
					   from run_record_segments g join workouts w on w.id = g.workout_id
					  where w.client_id::text = $1 order by g.position`,
					[run.id]
				),
				`${run.title} on ${run.date}: each segment as logged`
			).toEqual(run.segments);
		}
		// Each strength session, every set its plan holds, stored against its exercise.
		const lifts = week1.filter((w) => w.kind === 'strength');
		expect(lifts.length, 'week 1’s strength sessions').toBeGreaterThan(0);
		for (const lift of lifts) {
			for (const line of await setsAgainstPlan(lift.id))
				expect(line.stored, `${lift.title}, ${line.name}: its sets`).toBe(line.planned);
		}
	});

	await test.step('2. a weigh-in through Profile → Body', async () => {
		await weighIn(page, testInfo, story, 81.9, '2-weigh-in');
	});

	await test.step('2. History lists every workout of all three disciplines; the strength one’s exercise history holds its sets', async () => {
		await openWorkoutHistory(page);
		const rows = page.getByTestId('workout-row');
		await expect(rows).toHaveCount(story.workouts.length);
		// Each row as logged: a strength session's working sets, a run's distance, a class's RPE.
		for (const w of story.workouts.filter((w) => w.week === 1)) {
			const row = page.locator(`[data-testid="workout-row"][href="/progress/workouts/${w.id}"]`);
			await expect(row.locator('.title')).toHaveText(w.title);
			let figure = `RPE ${w.rpe}`;
			if (w.kind === 'strength') {
				// Its working sets: neither a warm-up nor skipped.
				const [sets] = await query<{ n: number }>(
					`select count(*)::int as n from set_records r join workouts w on w.id = r.workout_id
					  where w.client_id::text = $1 and r.deleted_at is null
					    and not r.is_warmup and not r.is_skipped`,
					[w.id]
				);
				figure = `${sets!.n} ${sets!.n === 1 ? 'set' : 'sets'}`;
			} else if (w.kind === 'run') figure = `${sumOf(w.segments!, 'metres') / 1000} km`;
			await expect(row.locator('.figure'), `${w.title} on ${w.date}`).toHaveText(figure);
		}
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
			  where w.client_id = $1 and x.name = $2 and not r.is_skipped and not r.is_warmup
			  order by r.set_index`,
			[strength.id, main!.name]
		);
		expect(sets.length, `${main!.name} sets stored`).toBeGreaterThan(0);
		await detail.getByTestId('exercise-history-open').filter({ hasText: main!.name }).click();
		const sheet = page.getByTestId('exercise-history-sheet');
		await expect(sheet.getByRole('heading', { name: main!.name })).toBeVisible();
		// The session as one line: the heaviest load, then each working set's reps, and no more of them
		// (the reps follow the load's unit, so a line with more sets does not match).
		await expect(sheet.getByTestId('history-session').first()).toHaveText(
			new RegExp(`(?:kg|lb)\\s+(\\d+, ){${sets.length - 1}}\\d+\\s*$`)
		);
		await expect(sheet.getByTestId('history-session').first()).toContainText(
			`${Math.max(...sets.map((set) => set.weight))} kg`
		);
		await shoot(page, testInfo, '2-exercise-history', true);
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

/**
 * A weekly review's item `id` in its section, as the owner reads it: each section is a page of its
 * own, `?part=` (the week in detail lists them), so the page is opened and the item read there. The
 * review is open again when the page is left (`backToReview`).
 */
async function reviewItem(page: Page, section: string, id: string) {
	const review = new URL(page.url()).pathname;
	// A section's part is its id with a hyphen: 'muay_thai' is 'muay-thai'.
	await gotoHydrated(page, `${review}?part=${section.replace('_', '-')}`);
	const scope = page.locator(`[data-testid="review-section"][data-section="${section}"]`);
	const item = scope.locator(`[data-testid="review-item"][data-id="${id}"]`);
	await expect(scope.getByTestId('section-verdict')).toBeVisible();
	await expect(item).toBeVisible();
	return item;
}

/** From a part of a weekly review back to the review: through the week in detail, as the links lead. */
async function backToReview(page: Page) {
	const review = new URL(page.url()).pathname;
	if (new URL(page.url()).searchParams.get('part') !== 'detail') {
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(new RegExp(`${review}\\?part=detail$`));
	}
	await page.getByTestId('part-back').click();
	await expect(page).toHaveURL(new RegExp(`${review}$`));
}

/** A review figure's canonical value (its data-value). */
async function figureOf(item: Locator, label: string) {
	const value = await item.locator(`[data-label="${label}"]`).getAttribute('data-value');
	expect(value, `${label} has a value`).not.toBeNull();
	return Number(value);
}

/** The program's id and its versions, read in SQL. */
async function versions() {
	const [program] = await query<{ id: string }>('select id::text from programs');
	return programVersions(program!.id);
}

/**
 * Today → its review line → the list, which wrote the review of `week` on load → its row → the
 * review. The figures equal the adherence oracle, and the coach's write-up (the MockProvider) says
 * the same.
 */
async function createWeeklyReview(
	page: Page,
	testInfo: TestInfo,
	week: string,
	shot: string,
	key = false
) {
	await openTab(page, 'Today');
	const label = week === mondayOf(today()) ? 'This week' : 'Last week';
	await expect(reviewLine(page)).toHaveAccessibleName(`${label}, Review ready`);
	await shoot(page, testInfo, `${shot}-today`);
	await reviewLine(page).click();
	await expect(page).toHaveURL(new RegExp(`${REVIEWS}$`));
	// Reviews write themselves: it is a row of the list, with no Create to press.
	await expect(
		page.locator(`[data-testid="review-create"]:has(input[value="${week}"])`)
	).toHaveCount(0);
	expect(await weeklyReviews(week)).toHaveLength(1);
	await page.locator(`[data-key="w-${week}"] [data-testid="review-row"]`).click();
	await expect(page).toHaveURL(new RegExp(`${REVIEWS}/w-${week}$`));
	expect(await weeklyReviews(week)).toHaveLength(1);

	const [oracle] = await adherence(week, addDays(week, 6), today());
	const pct = Number(await page.getByTestId('review-adherence').getAttribute('data-value'));
	expect(pct, 'adherence: the oracle').toBeCloseTo(oracle!.pct!, 1);
	const writeUp = page.getByTestId('review-write-up');
	await expect(writeUp).toHaveAttribute('data-state', 'written', { timeout: 30_000 });
	const said = /Completed that week: (\d+)\D+(\d+)/.exec((await writeUp.textContent()) ?? '');
	expect(said, 'the write-up says what was completed').not.toBeNull();
	expect([Number(said![1]), Number(said![2])]).toEqual([oracle!.completed, oracle!.planned]);
	await shoot(page, testInfo, `${shot}-review`, key);

	// Planned, completed, skipped and missed are the Sessions page of the week in detail.
	await page.getByTestId('review-detail-row').click();
	await expect(page).toHaveURL(new RegExp(`${REVIEWS}/w-${week}\\?part=detail$`));
	await page.locator('[data-testid="detail-line"][data-part="sessions"]').getByRole('link').click();
	await expect(page).toHaveURL(new RegExp(`${REVIEWS}/w-${week}\\?part=sessions$`));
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
	await backToReview(page);
	return oracle!;
}

/** Train's week note, the sheet the week's one line opens, holding the review's notice. */
async function openReviewNotice(page: Page) {
	if (!(await reviewNotice(page).isVisible())) await page.getByTestId('week-line').click();
	await expect(reviewNotice(page)).toBeVisible();
}

/** A week of the current version as a next-week change reads it. */
interface WeekShape {
	/** By lineage. */
	sessions: Record<string, Record<string, unknown>>;
	/** By lineKey. */
	lines: Record<string, Record<string, unknown>>;
	/** By session lineage and place, from 1, as a change names a segment (position). */
	segments: Record<string, Record<string, unknown>>;
}

/** The current version's week from `monday`: its sessions, strength lines and run segments. */
async function weekShape(monday: IsoDate): Promise<WeekShape> {
	const from = `from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id and w.starts_on = $1::date
		   join planned_sessions s on s.week_id = w.id`;
	const sessions = await query<{ lineage: string }>(
		`select s.lineage_id::text as lineage, s.scheduled_on::text as date, s.order_in_day as "order",
		        s.time_of_day as "timeOfDay", s.title, s.session_type as type, s.status,
		        s.est_minutes as minutes
		   ${from}`,
		[monday]
	);
	const segments = await query<{ key: string }>(
		`select s.lineage_id::text || ':' || row_number() over (partition by s.id order by g.position)
		          as key,
		        g.kind, g.repeat_group as "repeatGroup", g.repeats, g.distance_m as "distanceMetres",
		        g.duration_s as "durationSeconds", g.pace_min_s_per_km as "paceMin",
		        g.pace_max_s_per_km as "paceMax", g.hr_zone as "hrZone", g.target_rpe::float8 as rpe
		   ${from}
		   join planned_run_segments g on g.session_id = s.id`,
		[monday]
	);
	const lines = await strengthLines(monday);
	return {
		sessions: Object.fromEntries(sessions.map(({ lineage, ...rest }) => [lineage, rest])),
		lines: Object.fromEntries(
			lines.map(({ exercise, line, ...rest }) => [`${exercise}:${line}`, rest])
		),
		segments: Object.fromEntries(segments.map(({ key, ...rest }) => [key, rest]))
	};
}

/** A change a weekly review offers for next week: its op, and the fields it changes. */
interface Offered {
	/** The card's item: `<kind>:<lineage>[:<place>]` (review/next-week.ts). */
	id: string;
	op: { op: string; sessionLineage: string; plannedExerciseLineage?: string; position?: number };
	before: Record<string, unknown>;
	after: Record<string, unknown>;
}

/** The changes the live review of the week from `monday` offers, its proposal's ops in order. */
async function offeredChanges(monday: IsoDate): Promise<Offered[]> {
	const [row] = await query<{
		payload: { ops: Offered['op'][] };
		evidence: { adjustments: Omit<Offered, 'op'>[] };
	}>(
		`select p.payload, p.evidence from weekly_reviews r
		   join coach_proposals p on p.id = r.proposal_id
		  where r.week_starts_on = $1::date and r.superseded_at is null`,
		[monday]
	);
	const { ops } = row!.payload;
	const { adjustments } = row!.evidence;
	expect(adjustments.length, 'each change has its before and after').toBe(ops.length);
	return ops.map((op, i) => {
		const { id, before, after } = adjustments[i]!;
		return { id, op, before, after };
	});
}

/** Where `change` lands in `shape`: its line, its run segment, or its session for a move. */
function placeOf(shape: WeekShape, { op }: Offered): Record<string, unknown> | undefined {
	if (op.op === 'adjust_set') return shape.lines[`${op.plannedExerciseLineage}:${op.position}`];
	if (op.op === 'adjust_run_segment') return shape.segments[`${op.sessionLineage}:${op.position}`];
	if (op.op === 'move') return shape.sessions[op.sessionLineage];
	return undefined;
}

const pick = (from: Record<string, unknown>, keys: readonly string[]) =>
	Object.fromEntries(keys.map((key) => [key, from[key]]));

/**
 * The open next-week decision of the review of the week from `reviewed`: every change but the last
 * kept (the last left out in its sheet), Change next week, then next week in Postgres changed as each kept change says and in
 * nothing else, the one left out as it was; Train's next week with its notice and every why, and
 * History's new version beside the one before it.
 */
async function generateNextWeek(
	page: Page,
	testInfo: TestInfo,
	reviewed: IsoDate,
	week: number,
	shot: string
) {
	const before = (await versions()).length;
	const card = nextWeekCard(page);
	await card.scrollIntoViewIfNeeded();
	await expect(card).toHaveAttribute('data-state', 'open');
	const total = await nextWeekItems(page).count();
	expect(total, 'the review proposes changes for next week').toBeGreaterThan(1);
	// The last change is left out in its sheet, and its row says so; every other is taken as proposed.
	await pickInSheet(page, nextWeekItems(page).last(), /^(Leave it|Keep it)/);
	await expect(nextWeekItems(page).last()).toContainText('Left as it is');
	const chosen = await nextWeekItems(page).evaluateAll((rows) =>
		rows.map((row) => ({
			id: row.getAttribute('data-id')!,
			kept: !(row.textContent ?? '').includes('Left as it is')
		}))
	);
	const offered = new Map((await offeredChanges(reviewed)).map((change) => [change.id, change]));
	expect(chosen.map((c) => c.id).sort(), 'the card lists the changes the review offers').toEqual(
		[...offered.keys()].sort()
	);
	for (const { id } of chosen) {
		const { op } = offered.get(id)!;
		const lineage = op.op === 'adjust_set' ? op.plannedExerciseLineage : op.sessionLineage;
		expect(id.split(':')[1], `${id} names what it changes`).toBe(lineage);
	}
	const kept = chosen.filter((c) => c.kept).map((c) => offered.get(c.id)!);
	const left = chosen.filter((c) => !c.kept).map((c) => offered.get(c.id)!);
	expect(kept.length, 'every change but one kept').toBe(total - 1);
	// Next week as it stands, and as the kept changes say it will be.
	const next = addDays(reviewed, 7);
	const was = await weekShape(next);
	const expected = structuredClone(was);
	for (const change of kept) {
		const place = placeOf(expected, change);
		expect(place, `${change.id}: what it changes is in next week`).toBeDefined();
		const keys = Object.keys(change.before);
		expect(pick(place!, keys), `${change.id}: its before, as planned`).toEqual(change.before);
		Object.assign(place!, change.after);
	}
	await shoot(page, testInfo, `${shot}-choices`);
	await page.getByTestId('review-next-generate').click();
	await expect(page).toHaveURL(new RegExp(`/train\\?week=${week}$`));
	await expect(toastWith(page, `Next week updated · version ${before + 1}`)).toBeVisible();

	const now = await weekShape(next);
	// A session a kept change touched is timed again from its new lines, and a moved one takes its
	// place in its new day: those are the app's figures, not the change's.
	for (const { op } of kept) {
		const session = expected.sessions[op.sessionLineage]!;
		session.minutes = now.sessions[op.sessionLineage]?.minutes;
		if (op.op === 'move') session.order = now.sessions[op.sessionLineage]?.order;
	}
	expect(now, `week ${week}: each kept change made as it says, and nothing else`).toEqual(expected);
	for (const change of left) {
		const place = placeOf(now, change);
		const keys = Object.keys(change.before);
		expect(pick(place!, keys), `${change.id}, left out: as it was`).toEqual(change.before);
	}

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
	await expect(page.getByTestId('week-note')).toBeHidden();

	await openVersions(page);
	await expect(page.getByTestId('version-link').first()).toHaveAttribute(
		'aria-label',
		new RegExp(`, version ${before + 1}$`)
	);
	await openVersion(page, before + 1);
	await expect(page.getByTestId('current-version')).toBeVisible();
	const listed = page.getByTestId('version-changes').getByTestId('decision');
	await expect(listed).toHaveCount(decisions.length);
	for (const d of decisions) await expect(listed.filter({ hasText: d.why })).not.toHaveCount(0);
	await shoot(page, testInfo, `${shot}-history`);
	await openVersion(page, before);
	await expect(page.getByTestId('older-version')).toBeVisible();
	await expect(page.getByTestId('version-detail')).toBeVisible();
}

async function act3(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('3. Today offers this week’s review; planned against completed equals the oracle', async () => {
		sameDay(story);
		await createWeeklyReview(page, testInfo, story.week1, '3-week-1', true);
	});

	await test.step('3. the review reads all three disciplines: strength’s tonnage, the runs’ distance and the Muay Thai load, as logged', async () => {
		const week = story.week1;
		const logged = story.workouts.filter((w) => w.week === 1);
		// Strength: the week's tonnage, the oracle's.
		const tonnage = (await weeklyTonnage(today())).find((w) => w.weekStart === week);
		expect(tonnage?.tonnageKg ?? 0, 'week 1 lifted a load').toBeGreaterThan(0);
		const volume = await reviewItem(page, 'volume', 'volume:tonnage');
		expect(await figureOf(volume, 'This week'), 'tonnage: the oracle').toBeCloseTo(
			tonnage!.tonnageKg,
			1
		);
		// Running: the week's distance, the oracle's and the segments logged.
		const runs = logged.filter((w) => w.kind === 'run');
		const metres = (await weeklyRunning(today())).find((w) => w.weekStart === week)?.metres;
		expect(metres, 'distance: the oracle is what was logged').toBe(
			sumOf(
				runs.flatMap((w) => w.segments!),
				'metres'
			)
		);
		const mileage = await reviewItem(page, 'running', 'running:mileage');
		expect(await figureOf(mileage, 'Done'), 'distance run').toBeCloseTo(metres!, 0);
		// Muay Thai: the sessions and minutes the oracle counts, which are the classes logged, and
		// their session-RPE load (minutes × RPE as logged), which no oracle holds on its own.
		const classes = logged.filter((w) => THREE['Muay Thai'](w.discipline));
		const thai = (await muayThaiWeeks(today())).find((w) => w.weekStart === week);
		expect(thai, 'Muay Thai: the oracle').toMatchObject({
			sessions: classes.length,
			minutes: classes.reduce((total, w) => total + w.minutes!, 0)
		});
		const load = await reviewItem(page, 'muay_thai', 'muay_thai:load');
		expect(await figureOf(load, 'Sessions'), 'Muay Thai sessions').toBe(thai!.sessions);
		expect((await figureOf(load, 'Time')) / 60, 'Muay Thai minutes').toBeCloseTo(thai!.minutes, 1);
		expect(await figureOf(load, 'Load'), 'Muay Thai load: minutes × RPE logged').toBeCloseTo(
			classes.reduce((total, w) => total + w.minutes! * w.rpe, 0),
			1
		);
		await shoot(page, testInfo, '3-week-1-disciplines');
		await backToReview(page);
	});

	await test.step('3. next week’s card: week 1’s short runs hold week 2’s running back', async () => {
		// Week 1's runs were run at 60 % of plan, and the profile gives no weekly distance, so every
		// run is planned by time. Strength has one exposure a lift, which changes nothing by design
		// (results.ts), so the runs are what week 2 answers to: shorter, in whole minutes, held to
		// 10 % over what week 1 ran (review/next-week.ts).
		const card = nextWeekCard(page);
		await card.scrollIntoViewIfNeeded();
		await expect(card, 'the card offers changes').toHaveAttribute('data-state', 'open');
		const runs = (await weekSessions(addDays(story.week1, 7)))
			.filter((s) => s.discipline.includes('running'))
			.map((s) => s.lineage);
		expect(runs.length, 'week 2 plans runs').toBeGreaterThan(0);
		const items = await nextWeekItems(page).evaluateAll((rows) =>
			rows.map((row) => row.getAttribute('data-id')!)
		);
		const shorter = (await offeredChanges(story.week1)).filter(
			(change) => change.op.op === 'adjust_run_segment' && runs.includes(change.op.sessionLineage)
		);
		expect(
			shorter.map((change) => change.id),
			'a change to one of week 2’s runs, on the card'
		).not.toEqual([]);
		expect(items).toEqual(expect.arrayContaining(shorter.map((change) => change.id)));
		for (const change of shorter) {
			expect(Object.keys(change.after), `${change.id}: a time, not a distance`).toEqual([
				'durationSeconds'
			]);
			const was = change.before.durationSeconds as number;
			const now = change.after.durationSeconds as number;
			expect(now % 60, `${change.id}: whole minutes`).toBe(0);
			expect(now, `${change.id}: shorter than planned`).toBeLessThan(was);
		}
		await shoot(page, testInfo, '3-week-1-next-week');
		expect(
			(await versions()).map((v) => v.number),
			'the review alone makes no version'
		).toEqual([1]);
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

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** A day as a re-plan's rows name its week: '7 Dec' (replan/changes.ts). */
const dayMonth = (date: IsoDate) =>
	`${Number(date.slice(8))} ${MONTHS[Number(date.slice(5, 7)) - 1]}`;

/** A week's balance between the two goals the re-plan reorders. */
interface Balance {
	week: string;
	/** Planned hard sets: working lines at RPE HARD_SET_MIN_RPE or more, or none set (metrics.ts). */
	hardSets: number;
	/** The planned minutes of its runs. */
	runMinutes: number;
}

/** The current version's weeks from `from` to `to`, each with its Balance. */
const weekBalance = (from: IsoDate, to: IsoDate) =>
	query<Balance>(
		`select w.starts_on::text as week,
		        (select coalesce(sum(sp.sets), 0)::int
		           from planned_sessions s
		           join planned_exercises pe on pe.session_id = s.id
		           join set_prescriptions sp on sp.planned_exercise_id = pe.id
		          where s.week_id = w.id and sp.role <> all($3::text[])
		            and (sp.target_rpe is null or sp.target_rpe >= $4)) as "hardSets",
		        (select coalesce(sum(s.est_minutes), 0)::int from planned_sessions s
		          where s.week_id = w.id and s.discipline = any($5::text[])) as "runMinutes"
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id
		  where w.starts_on between $1::date and $2::date
		  order by w.starts_on`,
		[from, to, NON_WORKING_ROLES, HARD_SET_MIN_RPE, RUNNING_DISCIPLINES]
	);

/** A re-plan's impact as its proposal stores it (replan/changes.ts WeekImpact), week by week. */
interface Impact {
	weeks: { weekStart: string; hardSets: Record<string, number>; runMetres: number }[];
}

async function act4(page: Page, testInfo: TestInfo, story: Story) {
	sameDay(story);
	const before = (await versions()).length;
	const logged = await loggedWorkouts();
	const week1Planned = await weekSessions(story.week1);
	// The weeks the re-plan may change: week 2 to fight week.
	const week2 = addDays(story.week1, 7);
	const week6 = addDays(story.week1, 35);
	let balanceBefore: Balance[] = [];
	let proposalId = '';

	await test.step('4. Profile → Goals: strength moves above the marathon, and the re-plan is offered', async () => {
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
		await openTab(page, 'Train');
		await page.getByTestId('week-line').click();
		await expect(page.getByTestId('week-note')).toBeVisible();
		const review = page.getByTestId('replan-review');
		await expect(review).toHaveAttribute('href', `/coach/proposals/${proposalId}`);
		await shoot(page, testInfo, '4-train-replan-note');
		await review.click();
		await expect(page).toHaveURL(new RegExp(`/coach/proposals/${proposalId}`));
	});

	await test.step('4. the re-plan says what changes, week by week, none in week 1; Accept makes a new version', async () => {
		const card = page.getByTestId('inbox-detail').getByTestId('proposal-card');
		// The proposal's own page (v2/19e): its title is the heading, over the card's table.
		await expect(page.getByTestId('inbox-detail').getByRole('heading', { level: 1 })).toHaveText(
			'Re-plan for your new priorities'
		);
		const rows = card.getByTestId('diff-row');
		await expect(rows.first()).toBeVisible();
		const labels = await rows.locator('.label').allTextContents();
		console.log(`[season] re-plan: ${labels.length} changes`);
		const weekOfRow = (label: string) => /^Week of (\d{1,2} \w{3})/.exec(label)?.[1];
		expect(
			labels.filter((label) => !weekOfRow(label)),
			'every row names its week'
		).toEqual([]);
		expect(new Set(labels.map(weekOfRow)).size, 'changes in more than one week').toBeGreaterThan(1);
		// Week 1 is done: the re-plan starts on week 2 (replanStart), so no row names week 1.
		expect(
			labels.filter((label) => weekOfRow(label) === dayMonth(story.week1)),
			`no change in week 1, the week of ${dayMonth(story.week1)}`
		).toEqual([]);
		await shoot(page, testInfo, '4-replan-proposal', true);
		// Its impact, as stored: no week ahead loses hard sets or gains running, and one week moves.
		const [stored] = await query<{ impact: Impact }>(
			`select impact from coach_proposals where id = $1::uuid`,
			[proposalId]
		);
		const impact = stored!.impact;
		console.log(`[season] re-plan impact: ${JSON.stringify(impact.weeks)}`);
		expect(impact.weeks.length, 'the re-plan states its impact').toBeGreaterThan(0);
		const credit = (w: Impact['weeks'][number]) =>
			Object.values(w.hardSets).reduce((sum, n) => sum + n, 0);
		for (const w of impact.weeks) {
			expect(w.weekStart >= week2 && w.weekStart <= week6, `${w.weekStart}: weeks 2 to 6`).toBe(
				true
			);
			expect(credit(w), `${w.weekStart}: no hard sets lost`).toBeGreaterThanOrEqual(0);
			expect(w.runMetres, `${w.weekStart}: no running added`).toBeLessThanOrEqual(0);
		}
		expect(
			impact.weeks.filter((w) => credit(w) > 0 || w.runMetres < 0).length,
			'the impact moves a week toward strength'
		).toBeGreaterThan(0);
		balanceBefore = await weekBalance(week2, week6);
		expect(balanceBefore.length, 'weeks 2 to 6 before the re-plan').toBe(5);
		await card.getByTestId('proposal-accept').click();
		await expect(page.getByTestId('inbox-detail').getByTestId('proposal-state')).toContainText(
			`Your plan is now version ${before + 1}.`,
			{ timeout: 30_000 }
		);
		await shoot(page, testInfo, '4-replan-applied');
	});

	await test.step('4. the weeks ahead follow the new priority: more strength, no more running', async () => {
		// Strength now ranks above the marathon. Against the version before, no week from week 2 to
		// fight week loses hard sets or gains running minutes, and at least one moves strictly.
		const balance = await weekBalance(week2, week6);
		console.log(
			`[season] re-plan balance: ${JSON.stringify({ was: balanceBefore, now: balance })}`
		);
		expect(balance.map((w) => w.week)).toEqual(balanceBefore.map((w) => w.week));
		for (const [i, now] of balance.entries()) {
			const was = balanceBefore[i]!;
			expect(now.hardSets, `week of ${now.week}: no fewer hard sets`).toBeGreaterThanOrEqual(
				was.hardSets
			);
			expect(now.runMinutes, `week of ${now.week}: no more running`).toBeLessThanOrEqual(
				was.runMinutes
			);
		}
		expect(
			balance.filter(
				(now, i) =>
					now.hardSets > balanceBefore[i]!.hardSets || now.runMinutes < balanceBefore[i]!.runMinutes
			).length,
			'a week ahead moves toward strength'
		).toBeGreaterThan(0);
	});

	await test.step('4. a new version, the old one still viewable, week 1 and the log untouched', async () => {
		const all = await versions();
		expect(all.map((v) => [v.number, v.current]).slice(-2)).toEqual([
			[before, false],
			[before + 1, true]
		]);
		expect(await goalRanking()).toEqual([FIGHT, STRENGTH_GOAL, MARATHON]);
		expect(await weekSessions(story.week1), 'week 1, as planned before the re-plan').toEqual(
			week1Planned
		);
		expect(await loggedWorkouts(), 'the log is untouched by the re-plan').toEqual(logged);
		// The fight camp holds: the re-plan changed sessions, not the season's weeks, and its fight
		// week keeps the fight camp's strength rule and its free fight day as the first build did (S10).
		expect((await seasonWeeks()).map((w) => w.kind)).toEqual([
			'baseline',
			'build',
			'build',
			'build',
			'peak',
			'event'
		]);
		await checkFightWeekStrength(story, 'the re-plan');
		await checkFightDayFree(story, 'the re-plan');
		await openTab(page, 'Train');
		await openVersions(page);
		await expect(page.getByTestId('version-link').first()).toHaveAttribute(
			'aria-label',
			new RegExp(`, version ${before + 1}$`)
		);
		await openVersion(page, before);
		await expect(page.getByTestId('older-version')).toContainText('An earlier version, read-only');
		await expect(page.getByTestId('version-detail')).toBeVisible();
		await shoot(page, testInfo, '4-history-older');
		await openWorkoutHistory(page);
		await expect(page.getByTestId('workout-row')).toHaveCount(story.workouts.length);
	});
}

// ---- Act 5: a hard week and the deload --------------------------------------------------------

async function act5(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('5. a week on: week 2 is this week', async () => {
		await nextWeek(page, story);
		await openTab(page, 'Train');
		await expect(page.getByTestId('program-position')).toContainText('Week 2 of');
	});

	await test.step('5. week 1’s review, a week on, is not out of date: nothing in it was edited', async () => {
		await openTab(page, 'Progress');
		// Week 1's review is written and within its days, and week 2 has none yet: the Reviews row
		// opens it (spec v2/14 4.4: 'One to read', the review's own page).
		const reviews = page.getByTestId('reviews-row');
		await expect(reviews).toContainText('One to read');
		await reviews.click();
		await expect(page).toHaveURL(new RegExp(`${REVIEWS}/w-${story.week1}$`));
		await expect(page.getByTestId('weekly-review')).toBeVisible();
		await expect(page.getByTestId('review-stale'), 'no “out of date” notice').toHaveCount(0);
		await shoot(page, testInfo, '5-week-1-review');
	});
	const week2 = addDays(story.week1, 7);
	const sessions = await weekSessions(week2);

	await test.step('5. a hard week: every set at RPE 9 to 10 on week 1’s loads, reps missed on two lifts', async () => {
		let recovery = 0;
		for (const [i, session] of sessions.entries()) {
			const logged = await logSession(page, testInfo, story, session, {
				shots: `5-w2-${i + 1}-${session.discipline}`,
				plan: {
					rpe: 10,
					loads: WEEK1_LOADS,
					force: true,
					short: { names: ['Back squat', 'Deadlift'], missed: 2 },
					sessionRpe: 9,
					runShare: 1
				}
			});
			recovery += logged.recovery;
		}
		const [week] = await adherence(week2, addDays(week2, 6), today());
		expect(week).toMatchObject({ planned: sessions.length, completed: sessions.length });
		// Slept badly and sore: the owner looks for somewhere to say so (S2).
		await openTab(page, 'Today');
		await expect(page.getByTestId('today-day')).toBeVisible();
		recovery += await controls(page.locator('main'), RECOVERY).count();
		await knownDefect(
			'S2',
			'the owner can record a recovery note (sleep, soreness, energy) on Today or a finished workout',
			() => expect(recovery, 'recovery controls on the summaries and Today').toBeGreaterThan(0)
		);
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
		await shoot(page, testInfo, '5-deload-proposed', true);
	});

	await test.step('5. Accept the deload: next week is the deload, in Postgres and on Train', async () => {
		const before = (await versions()).length;
		const week3 = addDays(week2, 7);
		const planned = await strengthLines(week3);
		await page.getByTestId('review-next-accept').click();
		await expect(nextWeekCard(page).or(page.getByTestId('train-week')).first()).toBeVisible();
		await expect.poll(async () => (await versions()).length, { timeout: 30_000 }).toBe(before + 1);
		const kinds = await seasonWeeks();
		expect(kinds.find((w) => w.starts === week3)?.kind, 'week 3 is the deload').toBe('deload');
		await shoot(page, testInfo, '5-deload-accepted');
		// The deload's own targets (rules/deload.ts TARGETS, which deloadSessions applies to a week
		// still ahead): every line, the main lifts' top and back-off sets among them, keeps its place
		// with max(1, round(sets × setsFactor)) sets (fewerSets), RPE at most rpeCap, and its load
		// lighter by loadFactor.
		const eased = await strengthLines(week3);
		expect(
			planned.filter((line) => line.role === 'top').map((line) => line.name),
			'week 3 holds main lifts'
		).not.toEqual([]);
		expect(eased.map(lineKey), 'the same lines, in place').toEqual(planned.map(lineKey));
		for (const [i, line] of eased.entries()) {
			const was = planned[i]!;
			const what = `week 3, ${line.name} line ${line.line} (${line.role})`;
			expect(line.sets, `${what}: sets`).toBe(
				Math.max(1, Math.round(was.sets * DELOAD_TARGETS.setsFactor))
			);
			if (was.targetRpe !== null)
				expect(line.targetRpe ?? Infinity, `${what}: RPE`).toBeLessThanOrEqual(
					DELOAD_TARGETS.rpeCap
				);
			expect(line.loadKind, `${what}: load kind`).toBe(was.loadKind);
			if (was.loadValue !== null && was.loadKind !== 'rpe_based') {
				// Lighter by the deload's own factor, rounded down (never up) to the step a load is
				// given in, and never below its floor: a share at the least a prescription allows
				// (PRESCRIPTION_LIMITS), an absolute load at one plate increment of its unit. A load
				// already at its floor stays there.
				const floor =
					was.loadKind === 'absolute'
						? DEFAULT_LOAD_INCREMENT[(was.loadUnit ?? 'kg') as WeightUnit]
						: PRESCRIPTION_LIMITS.loadFraction[0];
				const cap = Math.max(floor, was.loadValue * DELOAD_TARGETS.loadFactor) + 1e-9;
				expect(line.loadValue ?? Infinity, `${what}: load lighter`).toBeLessThanOrEqual(cap);
				if (was.loadValue > floor)
					expect(line.loadValue ?? Infinity, `${what}: load lowered`).toBeLessThan(was.loadValue);
			}
		}
		await openTab(page, 'Train');
		await nextWeekOnTrain(page, 3);
		await expect(page.getByTestId('week-title')).toHaveText('Next week');
		await page.getByTestId('week-line').click();
		await expect(page.getByTestId('week-note')).toContainText(/Deload/);
		await shoot(page, testInfo, '5-train-deload-week');
		await page.keyboard.press('Escape');
		await expect(page.getByTestId('week-note')).toBeHidden();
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
		plan: { rpe: 7, loads: WEEK1_LOADS, sessionRpe: 6, runShare: 1 }
	});
	await weighIn(page, testInfo, story, kg, `6-w${week}-weigh-in`);
}

/**
 * The block's review against the oracle and the log: its span is the whole camp, from week 1's
 * Monday, since act 4's re-plan kept the camp one block (S6). The block in detail is open, and the
 * Sessions page it opens is what the counts are read from.
 */
async function checkCycleReview(page: Page, story: Story) {
	const [live] = await query<{ lineage: string }>(
		`select block_lineage_id::text as lineage from cycle_reviews where superseded_at is null`
	);
	expect(live, 'one live cycle review').toBeDefined();
	const review = (await cycleReviews(live!.lineage)).find((r) => r.live)!;
	const from = review.blockStartsOn!;
	const to = review.blockEndsOn!;
	console.log(`[season] cycle review: ${from} to ${to}`);
	expect(to, 'the block ends with fight week').toBe(addDays(story.week1, 7 * 6 - 1));
	const weeks = await adherence(from, to, today());
	const sum = (key: 'planned' | 'completed' | 'skipped' | 'missed') =>
		weeks.reduce((total, week) => total + week[key], 0);
	// The counts are the Sessions page of the block in detail, which is open.
	await page.locator('[data-testid="detail-line"][data-part="sessions"]').getByRole('link').click();
	await expect(page.getByTestId('review-count-planned')).toBeVisible();
	const counts = Object.fromEntries(
		await page
			.locator('[data-testid^="review-count-"]')
			.evaluateAll((spans) =>
				spans.map((span) => [
					span.getAttribute('data-testid')!.slice('review-count-'.length),
					Number(span.getAttribute('data-value'))
				])
			)
	) as Record<string, number>;
	console.log(`[season] cycle review counts: ${JSON.stringify(counts)}`);
	// Its figures are the oracle's over the weeks it covers, and what this story logged in them.
	expect(counts.planned, 'planned: the oracle').toBe(sum('planned'));
	expect(counts.completed, 'completed: the oracle').toBe(sum('completed'));
	for (const key of ['skipped', 'missed'] as const) {
		if (key in counts) expect(counts[key], `${key}: the oracle`).toBe(sum(key));
	}
	expect(sum('completed'), 'completed: the workouts this story logged in those weeks').toBe(
		story.workouts.filter((w) => w.date >= from && w.date <= to).length
	);
	const all = await adherence(story.week1, to, today());
	const whole = all.reduce((total, week) => total + week.completed, 0);
	expect(whole, 'the camp’s completed sessions: every one this story logged').toBe(
		story.workouts.filter((w) => w.week <= 6).length
	);
	// The camp is one block, re-plan and all (S6): its review covers it from week 1, every session.
	expect(from, 'the review starts on week 1’s Monday').toBe(story.week1);
	expect(counts.completed, 'completed, week 1 included').toBe(whole);
}

/** The next block's preview as the cycle review's pages say it, as the owner reads it. */
interface Preview {
	/** Week 1 day by day from its Monday: each session's title and minutes, as its line shows them. */
	days: { title: string; minutes: number }[][];
	/**
	 * The Exercises page's swaps: each rotated in for another, as the page says them (the exercise
	 * coming in is in a sentence's case: 'Swap for floor press'); a swap with nothing named in its
	 * place ('Swap it') has no `in`.
	 */
	rotated: { in: string | null; out: string }[];
	/**
	 * The exercises the page says stay ('Stays'). Not checked against week 7: the page says 'Stays'
	 * of every judged exercise the rules do not rotate, which the block's first week does not plan
	 * all of (docs/known-issues.md, 'The Exercises page says an exercise stays...').
	 */
	kept: string[];
	/** The Starting loads: each main lift's 1RM, and the share and reps its sets start at. */
	loads: { name: string; basis: string; oneRepMax: number; pct: number; reps: number }[];
}

/**
 * The next block's preview on the open cycle review, which it ends on: What changes (Week 1 as the
 * week's lines, the Starting loads) and the Exercises page for the swaps, each a page of the review.
 */
async function readPreview(page: Page, monday: IsoDate): Promise<Preview> {
	const review = page.getByTestId('cycle-review');
	const back = async (to: RegExp) => {
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(to);
	};
	await page.getByTestId('next-cycle-preview-row').click();
	await expect(page).toHaveURL(/\?part=next$/);
	const preview = page.getByTestId('next-cycle-preview');
	await expect(preview).toBeVisible();
	const week = preview.getByTestId('next-cycle-week');
	await week.locator('summary').click();
	// The starting loads are a closed disclosure too: its rows are hidden until it is opened.
	const loadsList = preview.getByTestId('next-cycle-loads');
	await loadsList.locator('summary').click();
	await expect(loadsList.getByRole('listitem').first()).toBeVisible();
	await expect(week.getByTestId('week-lines')).toBeVisible();
	const days: Preview['days'] = [];
	for (let i = 0; i < 7; i += 1) {
		const date = addDays(monday, i);
		const lines = week.locator(`[data-testid="session-card"][data-date="${date}"]`);
		const titles = await lines.locator('.title').allTextContents();
		const ends = await lines.locator('.end').allTextContents();
		days.push(
			titles.map((title, n) => ({
				title: title.trim(),
				minutes: Number(/(\d+) min/.exec(ends[n] ?? '')?.[1] ?? NaN)
			}))
		);
	}
	// The week's seven days are on its lines: a rest day is one, a session a line each.
	await expect(week.locator('[data-date]')).not.toHaveCount(0);
	const loads: Preview['loads'] = [];
	for (const item of await loadsList.getByRole('listitem').all()) {
		const label = (await item.locator('.title').textContent())?.trim() ?? '';
		const words = (await item.textContent()) ?? '';
		const from = /^(.+): your (estimated|measured) 1RM of ([\d.]+) kg$/.exec(label);
		const starts = /It starts at ([\d.]+) % for sets of (\d+)/.exec(words);
		expect(from, `a starting load from a 1RM: ${label}`).not.toBeNull();
		expect(starts, `the share it starts at: ${words}`).not.toBeNull();
		loads.push({
			name: from![1]!,
			basis: from![2]!,
			oneRepMax: Number(from![3]),
			pct: Number(starts![1]),
			reps: Number(starts![2])
		});
	}
	await back(new RegExp(`${REVIEWS}/c-[0-9a-f-]{36}$`));
	await expect(review).toBeVisible();
	// The Exercises page: the lifts the rules swap, each naming what takes its place, and the ones
	// that stay. The block has its Exercises line, or this story's review is not what it was.
	const rotated: Preview['rotated'] = [];
	const kept: Preview['kept'] = [];
	await page.getByTestId('review-detail-row').click();
	await expect(page).toHaveURL(/\?part=detail$/);
	const line = page.locator('[data-testid="detail-line"][data-part="effectiveness"] a');
	await expect(line, 'the block in detail has its Exercises line').toHaveCount(1);
	await line.click();
	await expect(page).toHaveURL(/\?part=effectiveness$/);
	await expect(page.getByTestId('section-verdict')).not.toBeEmpty();
	for (const row of await page.getByTestId('next-cycle-keep').all()) {
		const out = (await row.locator('.title').textContent())?.trim() ?? '';
		const value = (await row.locator('.value').textContent())?.trim() ?? '';
		// A swap with nothing to name in its place reads 'Swap it': it still leaves week 7.
		if (value === 'Swap it') {
			rotated.push({ in: null, out });
			continue;
		}
		const swap = /^Swap for (.+)$/.exec(value);
		expect(swap, `a swap the Exercises page says: ${out}, ${value}`).not.toBeNull();
		rotated.push({ in: swap![1]!, out });
	}
	for (const row of await page.getByTestId('review-item').all()) {
		const name = (await row.locator('.title').textContent())?.trim() ?? '';
		const value = (await row.locator('.value').textContent())?.trim() ?? '';
		expect(value, `an exercise that stays: ${name}`).toBe('Stays');
		kept.push(name);
	}
	await back(/\?part=detail$/);
	await back(new RegExp(`${REVIEWS}/c-[0-9a-f-]{36}$`));
	await expect(review).toBeVisible();
	await expect(page.getByTestId('next-cycle-form')).toHaveAttribute('data-live', '');
	return { days, rotated, kept, loads };
}

/**
 * The best stored e1RM of `name`'s latest completed session: the latest by its first set's local
 * day, the higher on a tie. The next block's input takes each lift's 1RM from it (actualsOverlay in
 * src/lib/domain/programming/next-block/input.ts, e1rmSeries' last point, to 0.1 kg).
 */
async function latestE1rm(name: string): Promise<number | null> {
	const [row] = await query<{ best: number }>(
		`select max(r.e1rm_kg)::float8 as best
		   from set_records r
		   join workouts w on w.id = r.workout_id
		   join exercises x on x.id = r.exercise_id
		   join athlete_profiles p on p.owner_id = r.owner_id
		  where x.name = $1 and w.status = 'completed' and w.deleted_at is null
		    and r.deleted_at is null and not r.is_warmup and not r.is_skipped
		    and r.e1rm_kg is not null
		  group by w.id
		  order by min((r.performed_at at time zone p.time_zone)::date) desc, best desc
		  limit 1`,
		[name]
	);
	return row?.best ?? null;
}

/** The sessions of the current version's week from `monday`: day, title and minutes, in order. */
const weekMinutes = (monday: IsoDate) =>
	query<{ date: string; title: string; minutes: number }>(
		`select s.scheduled_on::text as date, s.title, s.est_minutes as minutes
		   from programs p
		   join program_version_weeks vw on vw.version_id = p.current_version_id
		   join program_weeks w on w.id = vw.week_id and w.starts_on = $1::date
		   join planned_sessions s on s.week_id = w.id
		  order by s.scheduled_on, s.order_in_day`,
		[monday]
	);

/**
 * Week 7, the next block's first week, as stored, against the preview its cycle review showed:
 * each day's sessions, every exercise, and each main lift's starting load. A main lift is loaded
 * from the best e1RM of its latest session in the camp, to 0.1 kg (latestE1rm), at the share its
 * load_basis decision states (stages/loads.ts basisFacts), which the results stage restates when
 * it moves the lift (stages/results.ts), however small the move.
 */
async function checkNextBlock(preview: Preview, week7: IsoDate) {
	const sessions = await weekMinutes(week7);
	for (const [i, shown] of preview.days.entries()) {
		const date = addDays(week7, i);
		expect(
			sessions.filter((s) => s.date === date).map(({ title, minutes }) => ({ title, minutes })),
			`${date}: the sessions the preview showed`
		).toEqual(shown);
	}
	const lines = await strengthLines(week7);
	const names = [...new Set(lines.map((line) => line.name))].sort();
	// The page says a swap's exercise in a sentence's case: compared as it is, whatever its case.
	const lower = names.map((name) => name.toLowerCase());
	// Week 7 is what the page said of the swaps: each exercise it says comes in is in it, and each
	// it says goes is not. ('Stays' is not checked: the page says it of exercises week 7 does not plan.)
	expect(
		preview.kept.length + preview.rotated.length,
		'the Exercises page lists lifts'
	).toBeGreaterThan(0);
	for (const { in: added } of preview.rotated)
		if (added !== null)
			expect(lower, `${added} rotated into week 7`).toContain(added.toLowerCase());
	for (const { out } of preview.rotated)
		expect(names, `${out} rotated out of week 7`).not.toContain(out);
	const tops = lines.filter((line) => line.role === 'top');
	expect(
		[...new Set(tops.map((line) => line.name))].sort(),
		'week 7’s main lifts: those with a starting load'
	).toEqual(preview.loads.map((load) => load.name).sort());
	const moved = new Map(
		(
			await query<{ name: string; pct: number }>(
				`select d.evidence ->> 'exercise' as name, (d.evidence ->> 'pct')::float8 as pct
				   from programs p join programming_decisions d on d.version_id = p.current_version_id
				  where d.kind = 'results_progression'`
			)
		).map((d) => [d.name, d.pct])
	);
	for (const load of preview.loads) {
		const top = tops.find((line) => line.name === load.name)!;
		const best = await latestE1rm(load.name);
		console.log(
			`[season] week 7 ${load.name}: ${JSON.stringify({ load, top, best, moved: moved.get(load.name) })}`
		);
		expect(best, `${load.name}: an e1RM from the camp’s sets`).not.toBeNull();
		expect(load.basis, `${load.name}: loaded from an estimate`).toBe('estimated');
		expect(top.loadBasis, `${load.name}: stored as from an estimate`).toBe('estimated');
		expect(load.oneRepMax, `${load.name}: the 1RM, the latest session’s best e1RM`).toBe(
			Math.round(best! * 10) / 10
		);
		expect(top.repsMax, `${load.name}: the reps its top set starts at`).toBe(load.reps);
		const share = (top.loadValue ?? NaN) * 100;
		if (moved.get(load.name)) {
			// The results stage moved it: still a share, never null, never an absolute weight.
			expect(['percent_1rm', 'from_e1rm'], `${load.name}: stored as a share`).toContain(
				top.loadKind
			);
			expect(top.loadValue, `${load.name}: a share is stored`).not.toBeNull();
		}
		// Moved by results or not, the share stored is the one the preview states (S8).
		expect(share, `${load.name}: the share stored, as the preview states`).toBeCloseTo(load.pct, 6);
	}
}

async function act6(page: Page, testInfo: TestInfo, story: Story) {
	await test.step('6. week 3, the deload: one session and a weigh-in', async () => {
		await nextWeek(page, story);
		await openTab(page, 'Train');
		await expect(page.getByTestId('program-position')).toContainText('Week 3 of');
		await keepGoing(page, testInfo, story, 3, 81.4);
	});

	await test.step('6. week 4: every session, then the review’s changes and Generate next week', async () => {
		await nextWeek(page, story);
		const week4 = addDays(story.week1, 21);
		for (const [i, session] of (await weekSessions(week4)).entries()) {
			await logSession(page, testInfo, story, session, {
				shots: `6-w4-${i + 1}-${session.discipline}`,
				plan: { rpe: 9, loads: WEEK1_LOADS, sessionRpe: 8, runShare: 1 }
			});
		}
		await weighIn(page, testInfo, story, 81.0, '6-w4-weigh-in');
		await createWeeklyReview(page, testInfo, week4, '6-week-4');
		// Each lift now has its exposures: those logged harder than prescribed keep their load with a
		// set fewer. One change left out, the rest generated.
		await generateNextWeek(page, testInfo, week4, 5, '6-week-4-next-week');
	});

	await test.step('6. week 5: one session and a weigh-in', async () => {
		await nextWeek(page, story);
		await keepGoing(page, testInfo, story, 5, 80.7);
	});

	const lastWeek = () => addDays(story.week1, 35);
	let preview: Preview | undefined;
	await test.step('6. week 6, fight week: every session, and Today offers the block’s review', async () => {
		await nextWeek(page, story);
		for (const [i, session] of (await weekSessions(lastWeek())).entries()) {
			await logSession(page, testInfo, story, session, {
				shots: `6-w6-${i + 1}-${session.discipline}`,
				plan: { rpe: 7, loads: WEEK1_LOADS, sessionRpe: 7, runShare: 1 }
			});
		}
		await weighIn(page, testInfo, story, 80.3, '6-w6-weigh-in');
		await openTab(page, 'Today');
		const day = page.getByTestId('today-day');
		await expect(day).toHaveAttribute('data-state', 'block-end');
		await expect(day.getByTestId('today-title')).toHaveText('Done');
		// The camp is one block, re-plan and all (S6): Today counts its six weeks.
		await expect(day.getByTestId('today-when')).toHaveText(/^\s*Six weeks of Fight camp\b/);
		await shoot(page, testInfo, '6-today-block-end');
		await day.getByTestId('review-block').click();
		await expect(page).toHaveURL(new RegExp(`${REVIEWS}/c-[0-9a-f-]{36}$`));
	});

	await test.step('6. the cycle review: its figures equal the oracle and the log, then the next block', async () => {
		await expect(page.getByTestId('cycle-review')).toBeVisible();
		// Its sections are the pages of the block in detail: each says its verdict.
		await page.getByTestId('review-detail-row').click();
		// The click starts a client navigation: read the lines once the Parts page has rendered them.
		await expect(page).toHaveURL(/\?part=detail$/);
		await expect(page.getByTestId('detail-line').first()).toBeVisible();
		const ids = await page
			.getByTestId('detail-line')
			.evaluateAll((all) => all.map((el) => el.getAttribute('data-part')!));
		console.log(`[season] cycle review sections: ${ids.join(', ')}`);
		expect(ids).toContain('goals');
		for (const id of ids.filter((id) => id !== 'sessions')) {
			await page
				.locator(`[data-testid="detail-line"][data-part="${id}"]`)
				.getByRole('link')
				.click();
			await expect(page.getByTestId('section-verdict'), id).not.toBeEmpty();
			await page.getByTestId('part-back').click();
		}
		await checkCycleReview(page, story);
		// Back through the block in detail to the review: the second tap waits for the first's page,
		// as the back link is one element whose href follows the part.
		await page.getByTestId('part-back').click();
		await expect(page).toHaveURL(/\?part=detail$/);
		await page.getByTestId('part-back').click();
		await expect(page.getByTestId('cycle-review')).toBeVisible();
		await shoot(page, testInfo, '6-cycle-review', true);
		const card = page.getByTestId('next-cycle');
		await expect(card).toHaveAttribute('data-state', 'open');
		await expect(page.getByTestId('next-cycle-form')).toHaveAttribute('data-live', '');
		await shoot(page, testInfo, '6-cycle-review-next-block');
		preview = await readPreview(page, addDays(lastWeek(), 7));
		console.log(`[season] next block preview: ${JSON.stringify(preview)}`);
		const before = (await versions()).length;
		await page.getByTestId('next-cycle-start-block').click();
		await expect(page).toHaveURL(/\/train\/plan$/);
		await expect(toastWith(page, `Next block planned · version ${before + 1}`)).toBeVisible();
		await shoot(page, testInfo, '6-plan-next-block');
	});

	await test.step('6. the next block is its preview: week 7’s sessions, exercises and starting loads, from the camp’s last sets', async () => {
		await checkNextBlock(preview!, addDays(lastWeek(), 7));
	});

	await test.step('6. the next block’s first week is on Train as Postgres plans it; the first block’s history holds', async () => {
		const week7 = addDays(lastWeek(), 7);
		const next = (await seasonBlocks()).find((b) => b.starts === week7);
		expect(next, 'a block starts the Monday after fight week').toMatchObject({ outline: false });
		console.log(`[season] next block: ${next!.name} (${next!.phase})`);
		const planned = await weekSessions(week7);
		expect(planned.length, 'the next block’s first week plans sessions').toBeGreaterThan(0);
		await openTab(page, 'Train');
		await nextWeekOnTrain(page, 7);
		await expect(page.getByTestId('program-position')).toContainText(next!.name);
		const cards = page.getByTestId('session-card');
		await expect(cards).toHaveCount(planned.length);
		expect(
			await cards.evaluateAll((all) => all.map((card) => card.getAttribute('data-date'))),
			'each session on its planned day'
		).toEqual(planned.map((s) => s.date));
		for (const session of planned) {
			await expect(sessionLine(page, session.title, session.date)).not.toHaveCount(0);
		}
		await shoot(page, testInfo, '6-train-week-7');

		// Every workout of the story, still there, with its sets; every version still listed.
		const stored = await query<{ id: string }>(
			`select client_id::text as id from workouts where status = 'completed' order by started_at`
		);
		expect(stored.map((w) => w.id).sort()).toEqual(story.workouts.map((w) => w.id).sort());
		await openWorkoutHistory(page);
		const rows = page.getByTestId('workout-row');
		const older = page.getByTestId('show-older');
		await expect(rows.first()).toBeVisible();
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
		await openTab(page, 'Train');
		await openVersions(page);
		await expect(page.getByTestId('version')).toHaveCount(all.length);
		await openVersion(page, 1);
		await expect(page.getByTestId('older-version')).toBeVisible();
		await expect(page.getByTestId('version-detail')).toBeVisible();
	});

	await test.step('6. Progress shows the whole story: every complete week, equal to the oracle', async () => {
		await openTab(page, 'Progress');
		// The home's sentence is there, and the weight the owner logged for six weeks is a row on it
		// (S1, closed by v2/18c): its link opens Body weight, whose newest weigh-in is the story's last.
		await expect(page.getByTestId('progress-statement')).toBeVisible();
		const weight = page.getByRole('link', { name: /^\s*Body weight, \d+\.\d\skg/ });
		await expect(weight).toHaveAttribute('href', '/progress?view=weight');
		await weight.click();
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-view', 'weight');
		await expect(page).toHaveTitle('Body weight · Progress · Performance Coach');
		await expect(page.getByTestId('progress-statement')).toBeVisible();
		const newest = story.weights.at(-1)!;
		const first = page.getByTestId('weigh-in').first();
		await expect(first).toContainText(longWeighInDay(newest.day));
		await expect(first).toContainText(`${newest.kg.toFixed(1)} kg`);
		await page.goBack();
		await expect(page.getByTestId('progress-screen')).toHaveAttribute('data-page', 'home');
		const monday = mondayOf(today());
		const o = await figuresBetween(addDays(monday, -84), addDays(monday, -1), today());
		await page.waitForLoadState('networkidle');
		await shoot(page, testInfo, '6-progress');
		// The figures are on the page behind How it’s worked out (v2/15a): its link is followed
		// before they are read.
		await page.getByTestId('how-worked-out').click();
		await expect(page).toHaveURL(/\/progress\/overview\/how$/);
		await expect(page.getByTestId('how-title')).toBeVisible();
		const tile = (id: string) => page.getByTestId(`kpi-${id}`);
		const value = async (id: string) => Number(await tile(id).getAttribute('data-value'));
		await expect(tile('sessions')).toBeVisible();
		const counted = story.workouts.filter((w) => w.week <= 5);
		expect(o.sessions, 'weeks 1 to 5 hold the story’s workouts').toBe(counted.length);
		expect(await value('sessions'), 'sessions').toBe(o.sessions);
		expect(await value('tonnage'), 'tonnage').toBeCloseTo(o.tonnageKg, 1);
		const load = await value('srpe_load');
		expect(load, 'session-RPE load: the oracle, from the stored durations').toBeCloseTo(
			o.loadAu,
			0
		);
		expect(await value('adherence'), 'adherence').toBeCloseTo(o.adherencePct!, 1);
		// Done stored each run's and class's time logged, so the load is what was logged: a run's
		// segments or a class's minutes, a lift's stopwatch, each times its session RPE.
		const stored = new Map(
			(
				await query<{ id: string; seconds: number }>(
					`select client_id::text as id, coalesce(duration_s, 0)::float8 as seconds
					   from workouts where client_id::text = any($1::text[])`,
					[counted.map((w) => w.id)]
				)
			).map((w) => [w.id, w.seconds])
		);
		for (const w of counted.filter((w) => w.seconds !== null)) {
			expect(stored.get(w.id), `${w.title}, week ${w.week}: the time logged, stored`).toBe(
				w.seconds
			);
		}
		const fromLog = counted.reduce(
			(sum, w) => sum + (w.rpe * (w.seconds ?? stored.get(w.id)!)) / 60,
			0
		);
		expect(load, 'session-RPE load from what was logged').toBeCloseTo(fromLog, 0);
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
	await test.step('7. the coach answers from this story: the latest weigh-in, and when the target is due', async () => {
		sameDay(story);
		await openTab(page, 'Coach');
		await ask(page, 'What is my weight trend?');
		const facts = blocksOf(page, 'fact');
		await expect(facts.first()).toContainText(
			`Your latest weigh-in is ${story.weights.at(-1)!.kg} kg`
		);
		await expect(liveAnswer(page).getByTestId('unchecked')).toHaveCount(0);
		await shoot(page, testInfo, '7-coach-weight');
		const text = (await liveAnswer(page).textContent()) ?? '';
		const trend = /Your trend is ([\d.]+) kg/.exec(text);
		expect(trend, 'the coach states the trend').not.toBeNull();
		// Fight night, the weight target's day, is at most five days away (the table above): a
		// target in its final week has no weekly rate (weight-goal.ts requiredRate is null).
		const needed = /reaching the target needs it (?:down|up) ([\d.]+) kg a week/.exec(text);
		expect(needed, 'no kg-a-week rate to a target under a week away').toBeNull();
		const due =
			/Your target is due (today|tomorrow|in \d+ days), and your trend (?:is ([\d.]+) kg from it|has reached it)/.exec(
				text
			);
		if (today() > story.fightOn) {
			// Sunday: the target day was yesterday, and the coach says nothing of a passed target.
			expect(due, 'nothing about a target day that has passed').toBeNull();
		} else {
			const days = daysBetween(today(), story.fightOn);
			const when = days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`;
			expect(due, 'the coach says when the target is due and how far off it is').not.toBeNull();
			expect(due![1], 'when the target is due').toBe(when);
			const left = Math.max(0, Number(trend![1]) - TARGET_WEIGHT);
			expect(Number(due![2] ?? 0), 'kg the trend is from the target').toBeCloseTo(left, 1);
		}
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
		await shoot(page, testInfo, '7-coach-squat', true);
		const best = /Best estimated 1RM: ([\d.]+) kg/.exec(
			(await liveAnswer(page).textContent()) ?? ''
		);
		expect(best, 'the coach states the best estimated 1RM').not.toBeNull();
		const said = Number(best![1]);
		expect(said, 'the best estimated 1RM to 0.5 kg, as the screens show it').toBe(
			roundEstimate(said, 'kg')
		);

		// Progress → Strength → Back squat, All time: the best week on its e1RM chart, the week so
		// far included, since the coach's best is over every set logged. The lift's row is its link.
		await openTab(page, 'Progress');
		await page.getByTestId('row-strength').click();
		await expect(page).toHaveURL(/\/progress\?view=strength$/);
		await page
			.getByTestId('key-lift')
			.and(page.getByRole('link', { name: /^\s*Back squat/ }))
			.first()
			.click();
		await expect(page).toHaveURL(/\/progress\/exercises\/[0-9a-f-]{36}$/);
		const period = page.getByTestId('exercise-period');
		const allTime = period.getByRole('link', { name: 'All time', exact: true });
		await allTime.click();
		await expect(allTime).toHaveAttribute('aria-current', 'page');
		await expect(period.getByTestId('period-content')).toHaveAttribute('aria-busy', 'false');
		const chart = page.getByTestId('chart-e1rm');
		await expect(chart).toContainText('estimated 1RM');
		const cells = await chart
			.getByTestId('chart-table')
			.locator('tbody tr')
			.locator('td:first-of-type')
			.allTextContents();
		const weeks = cells
			.map((cell) => Number.parseFloat(cell.replace(/,/g, '')))
			.filter((kg) => Number.isFinite(kg));
		expect(weeks.length, 'Progress charts the squat’s weekly estimates').toBeGreaterThan(0);
		expect(said, 'the coach’s best estimated 1RM is Progress’s best week').toBe(Math.max(...weeks));
		await shoot(page, testInfo, '7-progress-squat');
	});

	await test.step('7. a question the log cannot ground: a note, and no fact', async () => {
		await openTab(page, 'Coach');
		await ask(page, 'What is my VO2 max?');
		await expect(blocksOf(page, 'note').first()).toContainText('I don’t have data for that yet');
		await expect(blocksOf(page, 'fact')).toHaveCount(0);
		await shoot(page, testInfo, '7-coach-no-data');
	});
}

/** The whole season on `page`, from a reset owner (the spec resets before it). */
export async function season(page: Page, testInfo: TestInfo) {
	// A season that would cross London's midnight has its dates a day off: not a defect, so not a
	// failure. It is skipped, with the reason on the report, and the next scheduled run takes it.
	test.skip(
		midnightWithin(new Date(), MIDNIGHT_GUARD_MS, PROGRAM_TZ),
		`London's midnight is less than ${MIDNIGHT_GUARD_MS / 60_000} minutes away, and a season that crosses it has its dates a day off`
	);
	const errors = trackConsoleErrors(page);
	const day = today();
	const week1 = firstMonday(day);
	const story: Story = {
		today: day,
		week1,
		fightOn: fightNight(week1),
		workouts: [],
		weights: []
	};
	// The weekday this run proves, on the record: in the log and in the report's annotations.
	console.log(
		`[season] today: ${WEEKDAY_INFO[weekdayOf(day)].label} ${day} (${PROGRAM_TZ}); week 1 from ${week1}; ${week1Ahead(week1, day) ? 'act 2 travels a week' : 'no travel in act 2'}`
	);
	testInfo.annotations.push({
		type: 'season-day',
		description: `${WEEKDAY_INFO[weekdayOf(day)].label} ${day}`
	});
	await act1(page, testInfo, story);
	await act2(page, testInfo, story);
	await act3(page, testInfo, story);
	await act4(page, testInfo, story);
	await act5(page, testInfo, story);
	await act6(page, testInfo, story);
	await act7(page, testInfo, story);
	expect(errors, 'no console errors on the way').toEqual([]);
}
