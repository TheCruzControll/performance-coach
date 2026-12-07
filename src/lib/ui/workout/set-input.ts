/**
 * How a set's values are entered, the same on the set screen (set-screen.ts), in its numbers sheet
 * (StepperSheet) and in the set editor (SetEditSheet): each amount's stepper, the m:ss a time is
 * typed as, and what a set must have before it is saved. Loaded with them, never in /workout's
 * initial JavaScript. Pure.
 */
import type { SetFields } from '#lib/domain/workout/logging.ts';
import type { LoggedSet } from '#lib/domain/workout/index.ts';

/** Each amount's stepper: a time or a distance is at least 1 (LOG_LIMITS); 0 reps is a set. */
export const AMOUNT_STEPS = {
	reps: { min: 0, step: 1, bigStep: 5, max: 100, unit: 'reps', chars: 3 },
	seconds: { min: 1, step: 5, bigStep: 30, max: 3600, unit: undefined, chars: 5 },
	metres: { min: 1, step: 10, bigStep: 100, max: 100_000, unit: 'm', chars: 5 }
} as const;

/** The most missed reps a set records (the payload schemas' range). */
export const MISSED_REPS_MAX = 50;

/** Asked when a weighted set has none. */
export const NEEDS_WEIGHT = 'Enter the weight you used';
/**
 * Asked when a timed or distance set has none, and when a set's reps are not given yet
 * (missingToLog): 0 reps is a set, but only one the owner gave.
 */
export const NEEDS_AMOUNT = {
	reps: 'Enter the reps',
	seconds: 'Enter the time',
	metres: 'Enter the distance'
} as const;

/** '1:30' or '90' as seconds; null for anything else. */
export function parseTime(text: string): number | null {
	const match = /^(\d+)(?::(\d{1,2}))?$/.exec(text.trim());
	if (!match) return null;
	return match[2] === undefined ? Number(match[1]) : Number(match[1]) * 60 + Number(match[2]);
}

/**
 * What the set lacks before it can be saved: 'load' when a weighted set has no weight (never 0),
 * 'amount' when a time or a distance is under its minimum; null when it can be saved.
 */
export function missingInput(fields: SetFields, set: LoggedSet): 'load' | 'amount' | null {
	if (fields.load === 'weight' && !((set.weight ?? 0) > 0)) return 'load';
	if ((set[fields.amount] ?? 0) < AMOUNT_STEPS[fields.amount].min) return 'amount';
	return null;
}

/**
 * What the set at hand lacks before it is logged or kept for logging (the set screen's Done, and
 * its numbers sheet's Use and Log): missingInput's, and reps not given yet, which a stepper draws
 * as 0. 0 reps is a set, but only one the owner gave, so it is asked for, as a weight is.
 */
export function missingToLog(fields: SetFields, set: LoggedSet): 'load' | 'amount' | null {
	return (
		missingInput(fields, set) ?? (fields.amount === 'reps' && set.reps === null ? 'amount' : null)
	);
}

/** The set values the set editor has a control for: a refusal can name one, and it can be fixed. */
const FIXABLE = [
	'weight',
	'assistance',
	'reps',
	'seconds',
	'metres',
	'missedReps',
	'rpe',
	'isWarmup'
] as const;

/**
 * The fields a refusal names that the set editor can fix: the last segment of each path
 * ('payload.rpe' is 'rpe') that has a control. Fixing a set shows the load and the amount, and
 * these. When none is left (a refusal that names no path, or only ones with no control, such as
 * the unit), nothing says which field is wrong, so the editor shows every field, never fewer than
 * it needs.
 */
export function fixableFields(paths: readonly string[]): string[] {
	const named = paths.map((path) => path.split('.').at(-1) ?? '');
	return FIXABLE.filter((field) => named.includes(field));
}

/**
 * Whether fixing a set shows an optional field (missed reps, RPE, warm-up): when the refusal names
 * it, or names no field the editor can fix (`fixFields`, from fixableFields, is empty).
 */
export const fixShows = (fixFields: readonly string[], field: string): boolean =>
	fixFields.length === 0 || fixFields.includes(field);
