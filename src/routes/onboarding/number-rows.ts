/**
 * The numbers onboarding's Running and Muay Thai questions ask, each a `StepperRow` (the v2/05
 * spec §4.5; Paper, 2 · First run, "Running", "Number sheet", "Muay Thai"): its words, the sheet's
 * question, the stepper's range and step, where an empty row's stepper starts, how its answer reads,
 * and which field of Profile's specifics draft it reads and sets. The ranges are the specifics
 * schema's; the answers read as Profile's rows do (specifics.ts), so a number entered here reads the
 * same in Profile → Running and Muay Thai. Onboarding's own: only its Running and Muay Thai step
 * imports this, and that step loads on demand.
 */
import { HEART_RATE_BOUNDS, type HeartRateKind } from '#lib/domain/profile/catalog.ts';
import type { RunningProfile } from '#lib/domain/profile/types.ts';
import { formatDuration } from '#lib/domain/units.ts';
import {
	bpmValue,
	distanceValue,
	fightsValue,
	paceValue,
	timeSeconds,
	type MuayThaiDraft,
	type RunningDraft
} from '#lib/ui/profile/specifics.ts';

type Unit = RunningProfile['unit'];

/** One number of a part of the draft (`D`: running or Muay Thai). */
export interface NumberRow<D> {
	/** The row's test id, unique in its question. */
	id: string;
	/** The row's words. */
	label: string;
	/** The sheet's title. */
	question: string;
	/** The section's field the row answers (`running.weeklyDistance`): a save's error there is its. */
	field: string;
	min: number;
	max: number;
	step: number;
	/** Decimal places the stepper shows, for a number Profile can save with decimals. */
	decimals?: number;
	/** Where the stepper starts while the row is empty: a suggestion, stored only by "Use". */
	start: number;
	unit?: string;
	format?: (value: number) => string;
	parse?: (text: string) => number | null;
	/** The row's answer in words, as Profile's row says it. */
	answer: (value: number) => string;
	get(part: D): number | null;
	set(part: D, value: number | null): void;
}

/** A count as written: at most two decimals, no trailing zeros. */
const count = (n: number) => String(Math.round(n * 100) / 100);

/** Decimal places a number is written with: 24.5 → 1, 347 → 0. */
const placesOf = (n: number) => String(n).split('.')[1]?.length ?? 0;

/**
 * The stepper's step and decimal places while a row's sheet is open on `value`, its answer: the
 * row's own, or, for an answer off the row's step (one Profile saved: 24.5 km, a pace of 5:47),
 * the answer's own last place (0.1 km, 1 s). The stepper stores nothing when its number is left
 * untouched (number-stepper.ts), so opening the row and leaving it keeps any answer. What this
 * still does: − and + move such an answer by its own last place (24.6, where the row's whole-km
 * step would round 25.5 to 26), and a number typed to that place is kept as typed (24.7, not 25).
 */
export function stepperFor(
	row: Pick<NumberRow<unknown>, 'step' | 'decimals'>,
	value: number | null
): { step: number; decimals: number | undefined } {
	const onStep = value === null || Number.isInteger(Number((value / row.step).toFixed(6)));
	if (onStep) return { step: row.step, decimals: row.decimals };
	const places = placesOf(value);
	return { step: 10 ** -places, decimals: Math.max(row.decimals ?? 0, places) };
}

/** A typed time in seconds ("5.45", "5:45"); null while it is not one. */
const seconds = (text: string): number | null => {
	const s = timeSeconds(text);
	return typeof s === 'number' ? s : null;
};

const HEART_RATE: { kind: HeartRateKind; label: string; start: number }[] = [
	{ kind: 'max', label: 'Max', start: 185 },
	{ kind: 'resting', label: 'Resting', start: 60 },
	{ kind: 'threshold', label: 'Threshold', start: 165 }
];

/**
 * Running's numbers in its distance unit, in Paper's order: a week's distance and runs, the
 * longest run, the easy pace, then the three heart rates (not drawn: spec Q7).
 */
export function runningRows(unit: Unit): NumberRow<RunningDraft>[] {
	const km = unit === 'km';
	const pace = km ? 'a km' : 'a mile';
	return [
		{
			id: 'run-week-distance',
			label: 'In a week',
			question: 'How far in a week?',
			field: 'running.weeklyDistance',
			min: 0,
			max: 500,
			step: 1,
			decimals: 1,
			start: km ? 20 : 12,
			unit,
			answer: (n) => distanceValue(n, unit)!,
			get: (run) => run.weeklyDistance,
			set: (run, n) => (run.weeklyDistance = n)
		},
		{
			id: 'run-week-runs',
			label: 'Runs a week',
			question: 'How many runs a week?',
			field: 'running.runsPerWeek',
			min: 0,
			max: 21,
			step: 1,
			decimals: 1,
			start: 3,
			answer: count,
			get: (run) => run.runsPerWeek,
			set: (run, n) => (run.runsPerWeek = n)
		},
		{
			id: 'run-longest',
			label: 'Longest run',
			question: 'Your longest run?',
			field: 'running.longestRun',
			min: 0,
			max: 400,
			step: 1,
			decimals: 1,
			start: km ? 10 : 6,
			unit,
			answer: (n) => distanceValue(n, unit)!,
			get: (run) => run.longestRun,
			set: (run, n) => (run.longestRun = n)
		},
		{
			id: 'run-pace',
			label: 'Easy pace',
			question: 'Your easy pace?',
			field: 'running.easyPaceSeconds',
			min: 120,
			max: 1500,
			step: 5,
			start: km ? 360 : 580,
			unit: pace,
			format: formatDuration,
			parse: seconds,
			answer: (s) => paceValue(formatDuration(s), unit)!,
			get: (run) => seconds(run.easyPace),
			set: (run, s) => (run.easyPace = s === null ? '' : formatDuration(s))
		},
		...HEART_RATE.map(({ kind, label, start }): NumberRow<RunningDraft> => ({
			id: `hr-${kind}`,
			label: `${label} heart rate`,
			question: `Your ${label.toLowerCase()} heart rate?`,
			field: `running.heartRate.${kind}`,
			min: HEART_RATE_BOUNDS[kind].min,
			max: HEART_RATE_BOUNDS[kind].max,
			step: 1,
			start,
			unit: 'bpm',
			answer: (n) => bpmValue(n)!,
			get: (run) => run.heartRate[kind],
			set: (run, n) => (run.heartRate[kind] = n)
		}))
	];
}

/** Muay Thai's numbers (Paper, "Muay Thai"): a week's sessions and sparring, and fights so far. */
export const MUAY_THAI_ROWS: readonly NumberRow<MuayThaiDraft>[] = [
	{
		id: 'mt-sessions',
		label: 'Sessions a week',
		question: 'How many sessions a week?',
		field: 'muayThai.sessionsPerWeek',
		min: 0,
		max: 21,
		step: 1,
		decimals: 1,
		start: 2,
		answer: count,
		get: (mt) => mt.sessionsPerWeek,
		set: (mt, n) => (mt.sessionsPerWeek = n)
	},
	{
		id: 'mt-sparring',
		label: 'Sparring a week',
		question: 'How many sparring sessions a week?',
		field: 'muayThai.sparringPerWeek',
		min: 0,
		max: 14,
		step: 1,
		decimals: 1,
		start: 1,
		answer: count,
		get: (mt) => mt.sparringPerWeek,
		set: (mt, n) => (mt.sparringPerWeek = n)
	},
	{
		id: 'mt-fights',
		label: 'Fights so far',
		question: 'How many fights so far?',
		field: 'muayThai.fights',
		min: 0,
		max: 500,
		step: 1,
		start: 0,
		answer: (n) => fightsValue(n)!,
		get: (mt) => mt.fights,
		set: (mt, n) => (mt.fights = n)
	}
];
