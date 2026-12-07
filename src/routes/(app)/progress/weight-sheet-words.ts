/**
 * The words of Body weight's weight sheet (spec v2/18 5.2 to 5.6 and 5.9), built in the browser, in
 * the sheet's chunk: the day line, the hint under the stepper, the button, the days to pick from,
 * the change and delete steps, the goal, its day and the phase it suggests, and the toasts. Pure and client-safe: it imports no analytics module (the guard in
 * scripts/analytics-client-imports.test.ts), so the range and the tolerance come to the sheet in
 * WeightParts. Route-local to Progress.
 *
 * A weight is one decimal and a no-break space before its unit everywhere it shows (Q14), as the
 * screen's own words say it.
 */
import { addDays, daysBetween, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { dayWords } from '#lib/domain/coach/recorded.ts';
import type { NutritionPhase } from '#lib/domain/profile/catalog.ts';
import { cleanFloat, NBSP, type WeightUnit } from '#lib/domain/units.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekday-info.ts';
import type { SheetWeight, WeighIn } from './screen.ts';

const MONTHS = [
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

/** What the stepper starts at with no weigh-in to start from (D15). */
export const FIRST_WEIGHT: Record<WeightUnit, number> = { kg: 70, lb: 155 };

/** The most weigh-ins the page sends (RECENT_WEIGH_INS, services/weight/read.ts): a day older than all of a full set may hold one it does not know. */
export const RECENT_LIMIT = 60;

/** The days Which day? lists, today first. */
const PICK_DAYS = 4;

/** A stored weight at the stepper's own places: 80.04 starts at 80.0, so a button says what it saves. */
export const stepperValue = (weight: number): number => cleanFloat(weight, 1) + 0;

/** A body weight's number: one decimal, always ('80.0'), as the stepper shows it. */
export const weightFigure = (value: number): string => (cleanFloat(value, 1) + 0).toFixed(1);

/** A body weight: one decimal, a no-break space, its unit: '78.4 kg'. */
export const weightText = (value: number, unit: WeightUnit): string =>
	`${weightFigure(value)}${NBSP}${unit}`;

/** Today and the days within six before it are named by their weekday. */
const near = (day: IsoDate, today: IsoDate) => daysBetween(day, today) <= 6;

/** '26 October', with the year in another year, more than 180 days off. */
function dayMonth(day: IsoDate, today: IsoDate): string {
	const named = `${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}`;
	const far = day.slice(0, 4) !== today.slice(0, 4) && Math.abs(daysBetween(today, day)) > 180;
	return far ? `${named} ${day.slice(0, 4)}` : named;
}

/** 'Monday 16 November'. */
export const longDay = (day: IsoDate, today: IsoDate): string =>
	`${WEEKDAY_INFO[weekdayOf(day)].label} ${dayMonth(day, today)}`;

/** The day line: 'Today, Monday 16 November', 'Yesterday, …', or the day alone. */
export function dayLine(day: IsoDate, today: IsoDate): string {
	const ago = daysBetween(day, today);
	const words = longDay(day, today);
	return ago === 0 ? `Today, ${words}` : ago === 1 ? `Yesterday, ${words}` : words;
}

/** A day in a hint, as a name: 'Today', 'Yesterday', 'Monday' (within six days), else '26 October'. */
function dayName(day: IsoDate, today: IsoDate): string {
	const ago = daysBetween(day, today);
	if (ago === 0) return 'Today';
	if (ago === 1) return 'Yesterday';
	return near(day, today) ? WEEKDAY_INFO[weekdayOf(day)].label : dayMonth(day, today);
}

/** Where the stepper starts for a day, the words under it, and whether Save replaces a weigh-in. */
export interface Start {
	value: number;
	/** The hint's words; null: none. */
	hint: string | null;
	/** The day has a weigh-in (or may, in a record the page does not hold whole): Save replaces it. */
	replaces: boolean;
}

/**
 * Where the stepper starts for `day`, from the weigh-ins the page holds (newest first): the day's
 * own; else the newest one before it; else the newest; else 70.0 kg (155.0 lb) with no hint (5.2).
 */
export function startFor(
	day: IsoDate,
	today: IsoDate,
	recent: readonly WeighIn[],
	unit: WeightUnit
): Start {
	const own = recent.find((entry) => entry.day === day);
	if (own) {
		const words = `${dayName(day, today)} already has ${weightText(own.weight, unit)}. Saving replaces it.`;
		return { value: stepperValue(own.weight), hint: words, replaces: true };
	}
	const from = recent.find((entry) => entry.day < day) ?? recent[0];
	// Older than every weigh-in of a full set: the day may have one this page does not hold.
	const unknown = recent.length >= RECENT_LIMIT && day < recent[recent.length - 1]!.day;
	const hint = unknown
		? 'Saving replaces any weigh-in that day has'
		: from
			? startsFrom(from, today, unit)
			: null;
	return {
		// The stepper's own places: a stored 80.04 starts at 80.0, so Save says what it saves.
		value: stepperValue(from?.weight ?? FIRST_WEIGHT[unit]),
		hint,
		replaces: false
	};
}

/** 'Starts from yesterday’s 78.4 kg', or 'Starts from 78.4 kg, on 26 October' for an older one. */
function startsFrom(from: WeighIn, today: IsoDate, unit: WeightUnit): string {
	const text = weightText(from.weight, unit);
	if (!near(from.day, today)) return `Starts from ${text}, on ${dayMonth(from.day, today)}`;
	const ago = daysBetween(from.day, today);
	const name =
		ago === 0
			? 'today’s'
			: ago === 1
				? 'yesterday’s'
				: `${WEEKDAY_INFO[weekdayOf(from.day)].label}’s`;
	return `Starts from ${name} ${text}`;
}

/** The save button: 'Save 78.4 kg', or 'Replace with 78.2 kg' when the day has a weigh-in. */
export const saveLabel = (value: number, unit: WeightUnit, replaces: boolean): string =>
	`${replaces ? 'Replace with' : 'Save'} ${weightText(value, unit)}`;

/** The toast: 'Logged 80.2 kg for today', 'Replaced with 80.0 kg for yesterday', 'Logged 80.0 kg for Mon 2 Nov'. */
export function savedToast(
	value: number,
	unit: WeightUnit,
	day: IsoDate,
	today: IsoDate,
	replaced: boolean
): string {
	return `${replaced ? 'Replaced with' : 'Logged'} ${weightText(value, unit)} for ${dayWords(day, today)}`;
}

/** A day Which day? offers, and what it holds already. */
export interface DayChoice {
	value: IsoDate;
	label: string;
	hint?: string;
}

/** Today and the three days before it, as Paper words them (weekday and date, no month). */
export function dayChoices(
	today: IsoDate,
	recent: readonly WeighIn[],
	unit: WeightUnit
): DayChoice[] {
	return Array.from({ length: PICK_DAYS }, (_, ago) => {
		const value = addDays(today, -ago);
		const named = `${WEEKDAY_INFO[weekdayOf(value)].label} ${Number(value.slice(8))}`;
		const label = ago === 0 ? `Today, ${named}` : ago === 1 ? `Yesterday, ${named}` : named;
		const own = recent.find((entry) => entry.day === value);
		return own ? { value, label, hint: `has ${weightText(own.weight, unit)}` } : { value, label };
	});
}

/** The earlier day's button: 'Use Monday 26 October', or 'Use this day' until a day is typed. */
export const useDayLabel = (day: IsoDate | null, today: IsoDate): string =>
	day ? `Use ${longDay(day, today)}` : 'Use this day';

/** What a typed day says against: a day after today cannot be logged. */
export const futureDay = (day: IsoDate, today: IsoDate): string | null =>
	day > today ? 'That day hasn’t come yet' : null;

/**
 * What Save posts. Today's weigh-in names no day, so the server's own owner-day decides which it
 * is (the page's today can be a stale one when the app has been in the background); another day
 * names itself.
 */
export const logPayload = (
	value: number,
	unit: WeightUnit,
	day: IsoDate,
	today: IsoDate
): { value: number; unit: WeightUnit; measuredOn?: IsoDate } =>
	day === today ? { value, unit } : { value, unit, measuredOn: day };

/** The change step's button: 'Change to 78.5 kg'. */
export const changeLabel = (value: number, unit: WeightUnit): string =>
	`Change to ${weightText(value, unit)}`;

/** The toast after a change: 'Changed to 80.1 kg for yesterday', 'Changed to 78.5 kg for Sat 14 Nov'. */
export const changedToast = (
	value: number,
	unit: WeightUnit,
	day: IsoDate,
	today: IsoDate
): string => `Changed to ${weightText(value, unit)} for ${dayWords(day, today)}`;

/** The toast after a delete. */
export const DELETED_TOAST = 'Weigh-in deleted';

/** What the change and delete steps say when the weigh-in is no longer there (a 404). */
export const GONE = 'That weigh-in is already gone.';

/**
 * What the server says of a record that no longer exists (forms/profile.ts `attempt`, a 404):
 * the one non-field message an edit or a delete answers with, which GONE puts in this sheet's words.
 */
export const SERVER_GONE = 'That no longer exists. Reload to see the latest.';

/** What Save posts for a change: the entry and its weight; the day stays the entry's own. */
export const changePayload = (
	id: number,
	value: number,
	unit: WeightUnit
): { id: number; value: number; unit: WeightUnit } => ({ id, value, unit });

// ---- The goal (5.5) and the phase it suggests (5.6), v2/18f ------------------------------------

/** A new goal's day: twelve weeks from today (D16). */
export const GOAL_DAYS = 84;

/**
 * Where the goal sheet starts: the goal's own target and day; with none, or from What next
 * (`hold`), the trend today at the stepper's places and twelve weeks on (D16). A goal whose day has
 * passed starts at twelve weeks on, a day it can be saved for.
 */
export function goalStart(
	weight: Pick<SheetWeight, 'unit' | 'today' | 'recent' | 'trend' | 'goal'>,
	hold: boolean
): { value: number; by: IsoDate } {
	const { today, goal } = weight;
	const later = addDays(today, GOAL_DAYS);
	if (goal && !hold) {
		return {
			value: stepperValue(goal.targetWeight),
			by: goal.targetOn > today ? goal.targetOn : later
		};
	}
	const from = weight.trend ?? weight.recent[0]?.weight ?? FIRST_WEIGHT[weight.unit];
	return { value: stepperValue(from), by: later };
}

/**
 * The rate line under By: the weight a week from the trend to the goal by its day, at least 0.1;
 * within the tolerance of the trend it holds the owner where they are.
 */
export function goalRate(
	target: number,
	by: IsoDate,
	trend: number,
	today: IsoDate,
	unit: WeightUnit,
	tolerance: number
): string {
	const diff = Math.abs(target - trend);
	if (diff < tolerance) return 'That holds you where you are.';
	// A day on or before today (only a refused one) is read as one day, never as no time at all.
	const weeks = Math.max(daysBetween(today, by), 1) / 7;
	const rate = Math.max(0.1, cleanFloat(diff / weeks, 1));
	return `That is about ${weightText(rate, unit)} a week from here.`;
}

/** What a goal's day must be: after today (the server's own words). */
export const notAfterToday = (day: IsoDate, today: IsoDate): string | null =>
	day <= today ? 'Pick a day after today' : null;

/** What Save goal posts (?/setGoal): the target and its day, in the owner's unit. */
export const goalPayload = (
	targetWeight: number,
	targetOn: IsoDate,
	unit: WeightUnit
): { targetWeight: number; targetOn: IsoDate; unit: WeightUnit } => ({
	targetWeight,
	targetOn,
	unit
});

/** The phase a saved goal suggests (setGoal's `phasePrompt`). */
export type PhasePrompt = 'cut' | 'bulk';

/**
 * Whether the phase question follows a saved goal (5.5): the server suggests a phase, and the goal
 * moves the weight by the tolerance or more from where it starts.
 */
export const asksPhase = (
	prompt: PhasePrompt | null | undefined,
	target: number,
	start: number,
	tolerance: number
): prompt is PhasePrompt => !!prompt && Math.abs(target - start) >= tolerance;

/** How the owner eats now, by the profile's phase; none said, `null`. */
const EATING: Record<NutritionPhase | 'none', string> = {
	maintenance: 'you’re eating to hold your weight',
	none: 'you haven’t said how you’re eating',
	recomp: 'you’re eating to recomp',
	bulk: 'you’re eating to gain',
	cut: 'you’re eating to lose'
};

/** The way out of the phase question: keep eating as now (Paper's "Keep holding my weight"). */
const KEEP: Record<NutritionPhase | 'none', string> = {
	maintenance: 'Keep holding my weight',
	none: 'Not now',
	recomp: 'Keep my recomp',
	bulk: 'Keep bulking',
	cut: 'Keep cutting'
};

/** The phase step's title: 'Switch to a cut?' (Q2: no speed is named). */
export const phaseTitle = (prompt: PhasePrompt): string => `Switch to a ${prompt}?`;

/** Its one filled button: 'Switch to a cut'. */
export const phaseSwitch = (prompt: PhasePrompt): string => `Switch to a ${prompt}`;

/**
 * Its words (Q1: only the phase is set, and the next plan is built for it): 'This goal means
 * losing 1.4 kg, and you’re eating to hold your weight. If you switch, your next plan is built for
 * a cut.'
 */
export const phaseWords = (
	prompt: PhasePrompt,
	change: number,
	unit: WeightUnit,
	phase: NutritionPhase | null
): string =>
	`This goal means ${prompt === 'cut' ? 'losing' : 'gaining'} ${weightText(change, unit)}, and ${EATING[phase ?? 'none']}. If you switch, your next plan is built for a ${prompt}.`;

/** The quiet way out, by the phase now: 'Keep holding my weight', 'Not now'. */
export const phaseKeep = (phase: NutritionPhase | null): string => KEEP[phase ?? 'none'];

/** The toasts: a goal saved (the phase left as it was), with the phase switched, and cleared. */
export const GOAL_SAVED = 'Goal saved';
export const phaseToast = (prompt: PhasePrompt): string => `Goal saved. You’re on a ${prompt} now`;
export const GOAL_CLEARED = 'Goal cleared';
