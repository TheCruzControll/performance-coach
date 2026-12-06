/**
 * What the Adjust sheet steps (Instrument v2, v2/08b2; Paper, 4 · Train "Shorter or easier",
 * "Weight", "Another field", "Pace and effort"): the fields of the prescription, segment or session
 * it adjusts, each with its stepper, its row's words, its question and its Save's words. One field
 * is the stepper and the others are rows, in the order below; tapping a row makes it the stepper.
 * Only the values a row has get a field: Adjust changes values, never what a set is measured in or
 * how its load is set, so no field is ever drawn without a number, and none is posted as 0.
 * - strength: Weight, Sets, Reps (or Reps, at least and at most), Effort and Rest; Weight leads, or
 *   Sets with no load;
 * - run: Repeats (its repeat group's), Distance, Time, Fastest and Slowest pace, and Effort;
 *   Distance leads, else Time, else Repeats;
 * - another session (a class): Length, then Effort; Length leads.
 * Each step holds what the planner writes as a rule, so such a value is a whole number of steps:
 * its stepper shows it as stored, leaves it so when it is only looked at, and steps from it by one
 * step. A share of a 1RM steps by half a percent (the planner's are 2.5 % apart: 72.5 %), a pace by
 * a second (the planner's are whole seconds: 5:47), and a time of 10 min or more by 30 s (a deload
 * cuts a run to 30 s). Some stored values fall between steps all the same: one cut to fit a shorter
 * session (whole metres, seconds or minutes), and a share of a 1RM that results moved (a weekly
 * review or the next block, domain/programming/results.ts), which is the load it moved to over
 * the 1RM, to four places. The stepper keeps such a value until it is stepped, then steps onto
 * the step.
 * Pure: the sheet and its host (the title while the sheet loads) read it, and the unit tests.
 */
import { distance } from '#lib/domain/training/describe.ts';
import {
	cleanFloat,
	convertPace,
	DEFAULT_LOAD_INCREMENT,
	formatDuration,
	parseDuration
} from '#lib/domain/units.ts';
import type { ProfileDistanceUnit } from '#lib/domain/profile/types.ts';
import type { AdjustSegment, AdjustSet, AdjustValues } from './session-words.ts';

/** One stepper's field: what it posts, how it steps, and its words. */
export interface AdjustField {
	/** Its first payload field: what names it (and its test ids). */
	key: string;
	/** The payload fields it writes: two for reps held equal. */
	keys: readonly string[];
	/** The stepper's name for assistive tech, its label hidden: 'Target RPE', 'Load'. */
	label: string;
	/** Its row's title: 'Effort', 'Weight'. */
	title: string;
	/**
	 * A run's or a class's title while it is the stepper: 'How hard instead'. None for a strength
	 * set's own fields: a strength sheet is titled by its exercise.
	 */
	question?: string;
	min: number;
	step: number;
	bigStep?: number;
	/** Beside the numeral: 'kg', 'sets'; none for a clock or an RPE. */
	unit?: (value: number) => string;
	/** The value as shown and typed: seconds as '1:30', a fraction as a percentage. */
	format?: (value: number) => string;
	parse?: (text: string) => number | null;
	/** The value as its row and 'Planned …' say it: '72.5 kg', 'RPE 8', '3 min'. */
	words: (value: number) => string;
	/** Save's words with it the one value changed: 'Save 3 sets', 'Run 6 km instead'. */
	save: (value: number) => string;
}

/** A prescription or a segment: the row of an exercise or a run that Adjust changes. */
export type AdjustRow = AdjustSet | AdjustSegment;

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** A time: whole minutes as '10 min', otherwise a clock ('1:30'), as the session's rows say it. */
const timeWords = (seconds: number) =>
	seconds % 60 === 0 ? `${seconds / 60} min` : formatDuration(seconds);

const clock = { format: formatDuration, parse: parseDuration };

/** The effort field: RPE in half steps from `min` (5 for a set, 1 for a run or a class). */
const effort = (min: number): AdjustField => ({
	key: 'targetRpe',
	keys: ['targetRpe'],
	label: 'Target RPE',
	title: 'Effort',
	question: 'How hard instead',
	min,
	step: 0.5,
	words: (v) => `RPE ${v}`,
	save: (v) => `Save RPE ${v}`
});

function setFields(set: AdjustSet): AdjustField[] {
	const fields: AdjustField[] = [];
	const load = set.load;
	if (load?.unit === '%') {
		const percent = (v: number) => cleanFloat(v * 100, 1);
		fields.push({
			key: 'loadValue',
			keys: ['loadValue'],
			label: 'Load',
			title: 'Weight',
			unit: () => '% of 1RM',
			min: 0.01,
			// Half a percent: the planner's 2.5 % steps (72.5 %) and any whole percent are on it.
			step: 0.005,
			bigStep: 0.05,
			format: (v) => String(percent(v)),
			parse: (text) => Number(text.replace(',', '.')) / 100,
			words: (v) => `${percent(v)}% of 1RM`,
			save: (v) => `Save ${percent(v)}% of 1RM`
		});
	} else if (load) {
		const step = DEFAULT_LOAD_INCREMENT[load.unit];
		const words = (v: number) => `${cleanFloat(v, 2)} ${load.unit}`;
		fields.push({
			key: 'loadValue',
			keys: ['loadValue'],
			label: 'Load',
			title: 'Weight',
			unit: () => load.unit,
			min: step,
			step,
			words,
			save: (v) => `Save ${words(v)}`
		});
	}
	fields.push({
		key: 'sets',
		keys: ['sets'],
		label: 'Sets',
		title: 'Sets',
		unit: (v) => (v === 1 ? 'set' : 'sets'),
		min: 1,
		step: 1,
		words: String,
		save: (v) => `Save ${plural(v, 'set', 'sets')}`
	});
	const reps = (v: number) => (v === 1 ? 'rep' : 'reps');
	if (set.repsMin !== null && set.repsMin === set.repsMax) {
		fields.push({
			key: 'repsMin',
			keys: ['repsMin', 'repsMax'],
			label: 'Reps',
			title: 'Reps',
			unit: reps,
			min: 1,
			step: 1,
			words: String,
			save: (v) => `Save ${plural(v, 'rep', 'reps')}`
		});
	} else if (set.repsMin !== null) {
		fields.push({
			key: 'repsMin',
			keys: ['repsMin'],
			label: 'Reps, at least',
			title: 'Reps, at least',
			unit: reps,
			min: 1,
			step: 1,
			words: String,
			save: (v) => `Save at least ${plural(v, 'rep', 'reps')}`
		});
		fields.push({
			key: 'repsMax',
			keys: ['repsMax'],
			label: 'Reps, at most',
			title: 'Reps, at most',
			unit: reps,
			min: 1,
			step: 1,
			words: String,
			save: (v) => `Save at most ${plural(v, 'rep', 'reps')}`
		});
	}
	if (set.targetRpe !== null) fields.push(effort(5));
	if (set.restSeconds !== null) {
		fields.push({
			key: 'restSeconds',
			keys: ['restSeconds'],
			label: 'Rest',
			title: 'Rest',
			min: 0,
			step: 15,
			bigStep: 60,
			...clock,
			words: timeWords,
			save: (v) => `Save ${timeWords(v)} rest`
		});
	}
	return fields;
}

function segmentFields(s: AdjustSegment, unit: ProfileDistanceUnit): AdjustField[] {
	const fields: AdjustField[] = [];
	if (s.repeats !== null) {
		fields.push({
			key: 'repeats',
			keys: ['repeats'],
			label: 'Repeats',
			title: 'Repeats',
			question: 'How many times instead',
			unit: () => 'times',
			min: 2,
			step: 1,
			words: String,
			save: (v) => `Save ${v} times`
		});
	}
	if (s.distanceMetres !== null) {
		const step = s.distanceMetres < 1000 ? 50 : 100;
		fields.push({
			key: 'distanceMetres',
			keys: ['distanceMetres'],
			label: 'Distance',
			title: 'Distance',
			question: 'How far instead',
			unit: () => 'm',
			min: step,
			step,
			words: (v) => distance(v, unit),
			save: (v) => `Run ${distance(v, unit)} instead`
		});
	}
	if (s.durationSeconds !== null) {
		// 30 s from 10 min: a deload cuts a run's time to 30 s (22:30).
		const step = s.durationSeconds < 600 ? 15 : 30;
		fields.push({
			key: 'durationSeconds',
			keys: ['durationSeconds'],
			label: 'Duration',
			title: 'Time',
			question: 'How long instead',
			min: step,
			step,
			...clock,
			words: timeWords,
			save: (v) => `Run ${timeWords(v)} instead`
		});
	}
	// Paces are kept per km, in whole seconds as the planner sets them (5:47), and shown per the
	// owner's unit. Page Up and Page Down move them by 15 s, a useful jump from a 1 s step.
	const paceWords = (v: number) => `${formatDuration(convertPace(v, 'km', unit))} per ${unit}`;
	const pace = {
		question: 'How fast instead',
		unit: () => `/${unit}`,
		min: 120,
		step: 1,
		bigStep: 15,
		format: (v: number) => formatDuration(convertPace(v, 'km', unit)),
		parse: (text: string) => {
			const seconds = parseDuration(text);
			return seconds === null ? null : Math.round(convertPace(seconds, unit, 'km'));
		},
		words: paceWords,
		save: (v: number) => `Save ${paceWords(v)}`
	};
	if (s.paceMinSecondsPerKm !== null) {
		fields.push({
			key: 'paceMinSecondsPerKm',
			keys: ['paceMinSecondsPerKm'],
			label: 'Pace, fastest',
			title: 'Fastest pace',
			...pace
		});
	}
	if (s.paceMaxSecondsPerKm !== null) {
		fields.push({
			key: 'paceMaxSecondsPerKm',
			keys: ['paceMaxSecondsPerKm'],
			label: 'Pace, slowest',
			title: 'Slowest pace',
			...pace
		});
	}
	if (s.targetRpe !== null) fields.push(effort(1));
	return fields;
}

/** The rows Adjust picks from: an exercise's prescriptions, a run's segments; none for a class. */
export function adjustRows(values: AdjustValues, exercise: string | undefined): AdjustRow[] {
	if (values.kind === 'strength') return values.exercises[exercise ?? ''] ?? [];
	return values.kind === 'run' ? values.segments : [];
}

/** The row adjusted until another is picked: a run's first repeated segment, whose repeats change most. */
export const defaultRow = (rows: readonly AdjustRow[]): AdjustRow | undefined =>
	rows.find((r) => 'repeats' in r && r.repeats !== null) ?? rows[0];

/** The fields of `row` (or of a class), in the order the sheet lists them. */
export function adjustFields(values: AdjustValues, row: AdjustRow | undefined): AdjustField[] {
	if (values.kind === 'other') {
		const length: AdjustField = {
			key: 'durationMinutes',
			keys: ['durationMinutes'],
			label: 'Duration',
			title: 'Length',
			question: 'How long instead',
			unit: () => 'min',
			min: 10,
			step: 5,
			bigStep: 15,
			words: (v) => `${v} min`,
			save: (v) => `Save ${v} min`
		};
		return values.targetRpe === null ? [length] : [length, effort(1)];
	}
	if (!row) return [];
	return values.kind === 'run'
		? segmentFields(row as AdjustSegment, values.paceUnit)
		: setFields(row as AdjustSet);
}

/** The field that is the stepper when the sheet opens, or when another row is picked. */
export function leadField(
	values: AdjustValues,
	fields: readonly AdjustField[]
): AdjustField | undefined {
	if (values.kind !== 'run') return fields[0];
	const named = (key: string) => fields.find((f) => f.key === key);
	return named('distanceMetres') ?? named('durationSeconds') ?? named('repeats') ?? fields[0];
}

/** The row's values as stored, by payload field: what a draft starts from, and what it posts. */
export function storedValues(
	values: AdjustValues,
	row: AdjustRow | undefined,
	fields: readonly AdjustField[]
): Record<string, number> {
	const source: Record<string, unknown> =
		values.kind === 'other'
			? values
			: values.kind === 'strength'
				? { ...row, loadValue: (row as AdjustSet | undefined)?.load?.value }
				: { ...row };
	const out: Record<string, number> = {};
	for (const key of fields.flatMap((f) => f.keys)) {
		const value = source[key];
		if (typeof value === 'number') out[key] = value;
	}
	return out;
}

/**
 * Where a draft starts, as one key: the version shown, the row adjusted and its values as stored.
 * The sheet starts its draft again only when this changes, so a reload that brings the same values
 * (the screen's data read again, in new objects) keeps what was stepped. A new version, another
 * row, or other values stored drop the steps: the draft is what is stored again.
 */
export function draftOrigin(
	version: number,
	row: AdjustRow | undefined,
	stored: Readonly<Record<string, number>>
): string {
	return JSON.stringify({ version, position: row?.position ?? null, stored });
}

/** The draft `origin` starts: a copy of the values stored in it. */
export function draftFrom(origin: string): Record<string, number> {
	return { ...(JSON.parse(origin) as { stored: Record<string, number> }).stored };
}

/**
 * Save's words: 'Save' with nothing changed (the service then says nothing has), the one value
 * changed ('Save 75 kg', 'Run 6 km instead'), or 'Save changes' with more than one.
 */
export function saveLabel(
	fields: readonly AdjustField[],
	draft: Readonly<Record<string, number>>,
	stored: Readonly<Record<string, number>>
): string {
	const changed = fields.filter((f) => draft[f.key] !== stored[f.key]);
	if (changed.length > 1) return 'Save changes';
	const [one] = changed;
	const value = one && draft[one.key];
	return one && value !== undefined ? one.save(value) : 'Save';
}

/**
 * The sheet's title as it opens: an exercise's name for strength; for a run or a class, the
 * question of the field that leads ('How far instead'). The host shows it while the sheet loads.
 */
export function adjustTitle(values: AdjustValues, name: string): string {
	if (values.kind === 'strength') return name;
	const fields = adjustFields(values, defaultRow(adjustRows(values, undefined)));
	return leadField(values, fields)?.question ?? name;
}
