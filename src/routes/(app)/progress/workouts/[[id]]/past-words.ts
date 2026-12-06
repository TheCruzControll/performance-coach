/**
 * The words a past session and the History list are drawn from (spec v2/16: 4.2, 4.3, 5.2, 6.2,
 * 7.2 and 13.2). Pure and client-safe: the waiting rows (4.4) say `dayLead` and `durationWords` in
 * the browser, so this module imports only `src/lib/domain/*` and `src/lib/ui/program/words.ts`,
 * never a server module. Every function takes plain data and returns strings; none computes a
 * metric. `countWords` and `inSentence` are copied from Progress's words (progress-words.ts is
 * server-only and route-local to Progress, so History does not import across).
 *
 * Conventions: apostrophes are ’; a range runs from the least to the most with an en dash; a
 * minus is U+2212.
 */
import { addDays, mondayOf, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { BODY_AREA_LABEL, SEVERITY_INFO } from '#lib/domain/profile/catalog.ts';
import {
	OTHER_SESSION_KIND_LABEL,
	type Measure,
	type OtherSessionKind
} from '#lib/domain/training/vocabulary.ts';
import {
	convertWeight,
	formatDuration,
	formatWeight,
	roundEstimate,
	type WeightUnit
} from '#lib/domain/units.ts';
import type { BodyArea, Severity } from '#lib/domain/profile/catalog.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekdays.ts';
import type { SetFields } from '#lib/domain/workout/logging.ts';
import { longDate } from '#lib/ui/program/words.ts';

export const MINUS = '−';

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
const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const capitalise = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
const isCapital = (letter: string) =>
	letter !== '' && letter === letter.toUpperCase() && letter !== letter.toLowerCase();
const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---- Shared helpers (as Progress's) -------------------------------------------------------------

/** A lift or measure name mid-sentence: its first letter lowered unless its second is a capital. */
export function inSentence(name: string): string {
	return isCapital(name.charAt(1)) ? name : lowerFirst(name);
}

/** One to ten in words ('Four of your five'), digits from 11; capitalised at the start when asked. */
export function countWords(n: number, capital = false): string {
	const word = Number.isInteger(n) && n >= 1 && n <= WORDS.length ? WORDS[n - 1]! : String(n);
	return capital ? capitalise(word) : word;
}

/** ', and 2 more' after the first of several; nothing for one. */
const more = (n: number) => (n > 1 ? `, and ${n - 1} more` : '');

// ---- Durations ----------------------------------------------------------------------------------

/**
 * A length of time: '58 min', '1 h', '1 h 02', '1 h 30', '2 h 05'. Minutes are rounded; the
 * minutes after an hour are two digits; the spaces are plain.
 */
export function durationWords(seconds: number): string {
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} min`;
	const rest = minutes % 60;
	return rest === 0
		? `${minutes / 60} h`
		: `${Math.floor(minutes / 60)} h ${String(rest).padStart(2, '0')}`;
}

// ---- Groups and days of the list (4.2, 4.3) -----------------------------------------------------

export interface WorkoutGroup {
	/** 'this-week', 'last-week', '2026-11', '2025-10'. */
	key: string;
	/** 'This week', 'Last week', 'November', 'October 2025'. */
	label: string;
}

/**
 * The group a workout's day belongs to, weeks starting Monday: this week, the week before, then
 * its month (named alone in today's year, with its year in another). `day` and `today` are the
 * owner's calendar days.
 */
export function groupOf(day: IsoDate, today: IsoDate): WorkoutGroup {
	const monday = mondayOf(today);
	if (day >= monday) return { key: 'this-week', label: 'This week' };
	if (day >= addDays(monday, -7)) return { key: 'last-week', label: 'Last week' };
	const [year, month] = day.split('-').map(Number) as [number, number];
	const name = MONTHS[month - 1]!;
	return {
		key: day.slice(0, 7),
		label: year === Number(today.slice(0, 4)) ? name : `${name} ${year}`
	};
}

/**
 * The day column of a row: 'Today'; in 'This week' and 'Last week' the short weekday ('Wed'); in
 * a month group the short weekday and the date ('Sat 3').
 */
export function dayLead(day: IsoDate, today: IsoDate, groupKey: string): string {
	if (day === today) return 'Today';
	const weekday = WEEKDAY_INFO[weekdayOf(day)].short;
	return groupKey === 'this-week' || groupKey === 'last-week'
		? weekday
		: `${weekday} ${Number(day.slice(8, 10))}`;
}

// ---- An exercise's row (5.2) --------------------------------------------------------------------

/** A set as the exercise row and the last-times sheet read it. */
export interface WordedSet {
	reps: number | null;
	seconds: number | null;
	metres: number | null;
	isWarmup: boolean;
	isSkipped: boolean;
}

/** A set's load fields, as the exercise row reads them. */
export interface LoadedSet {
	weight: number | null;
	assistance: number | null;
	unit: WeightUnit;
}

const isWorking = (set: Pick<WordedSet, 'isWarmup' | 'isSkipped'>) =>
	!set.isWarmup && !set.isSkipped;

/**
 * The working sets of an exercise: '4 × 5' (all the same), '2 × 5–8' (least to most), '2 × 0:45'
 * (a time), '2 × 400 m' (a distance); 'Not done' when no set was worked (every one skipped).
 */
export function setsWords(sets: readonly WordedSet[], measure: Measure): string {
	const working = sets.filter(isWorking);
	if (working.length === 0) return 'Not done';
	const amount = (set: WordedSet) =>
		measure === 'reps' ? set.reps : measure === 'time' ? set.seconds : set.metres;
	const amounts = working.map(amount).filter((value): value is number => value !== null);
	if (amounts.length === 0) return count(working.length, 'set');
	const [low, high] = [Math.min(...amounts), Math.max(...amounts)];
	const say = (value: number) => (measure === 'time' ? formatDuration(value) : String(value));
	const range = low === high ? say(low) : `${say(low)}–${say(high)}`;
	return `${working.length} × ${range}${measure === 'distance' ? ' m' : ''}`;
}

/**
 * The heaviest working set's load in its unit: '102.5 kg'; an added weight '+10 kg'; an
 * assistance, the least help, '−20 kg'. Empty for a bodyweight set with nothing added, an
 * assisted set with no help, or an exercise with no load.
 */
export function loadWords(
	sets: readonly (WordedSet & LoadedSet)[],
	{ load }: Pick<SetFields, 'load'>
): string {
	if (load === null) return '';
	const working = sets.filter(isWorking);
	const kg = (value: number, set: LoadedSet) => convertWeight(value, set.unit, 'kg');
	const pick = (load: 'weight' | 'assistance') =>
		working.flatMap((set) => {
			const value = load === 'weight' ? set.weight : (set.assistance ?? 0);
			return value === null ? [] : [{ set, value, kg: kg(value, set) }];
		});
	if (load === 'assistance') {
		const least = pick('assistance').toSorted((a, b) => a.kg - b.kg)[0];
		return least && least.value > 0 ? `${MINUS}${formatWeight(least.value, least.set.unit)}` : '';
	}
	const heaviest = pick('weight').toSorted((a, b) => b.kg - a.kg)[0];
	if (!heaviest || !(heaviest.value > 0)) return '';
	return `${load === 'added' ? '+' : ''}${formatWeight(heaviest.value, heaviest.set.unit)}`;
}

// ---- The when-line (5.2, 6.2, 7.2) ---------------------------------------------------------------

/** What a when-line is made of, by the kind of session. */
export type WhenInput =
	| { kind: 'strength'; seconds: number | null }
	| { kind: 'run'; distance: string | null; seconds: number | null }
	| { kind: 'other'; minutes: number; session: OtherSessionKind };

/** 'class', 'pad work', 'S&C' as it is, and 'session' for a custom one. */
export function otherKindWords(kind: OtherSessionKind): string {
	if (kind === 'custom') return 'session';
	const label = OTHER_SESSION_KIND_LABEL[kind];
	return kind === 'strength_conditioning' ? label : label.toLowerCase();
}

/**
 * The line under a past session's title: 'Wednesday 18 November · 58 min' (a strength session),
 * 'Tuesday 17 November · 7.3 km in 38 min' (a run), 'Thursday 12 November · 1 h 30 class' (any
 * other). What is not known is left out, down to the day alone.
 */
export function whenWords(day: IsoDate, input: WhenInput): string {
	const date = longDate(day);
	switch (input.kind) {
		case 'strength':
			return input.seconds === null ? date : `${date} · ${durationWords(input.seconds)}`;
		case 'run': {
			const time = input.seconds === null ? null : durationWords(input.seconds);
			if (input.distance === null) return time === null ? date : `${date} · ${time}`;
			return `${date} · ${input.distance}${time === null ? '' : ` in ${time}`}`;
		}
		case 'other':
			return `${date} · ${durationWords(input.minutes * 60)} ${otherKindWords(input.session)}`;
	}
}

// ---- The sentences (5.2, 6.2) -------------------------------------------------------------------

const rpeWords = (rpe: number) => String(Math.round(rpe * 10) / 10);

/** A planned exercise and how much of it was done, for the plan's sentence. */
export interface PlanResult {
	name: string;
	/** The planned working sets. */
	working: number;
	/** The working sets done. */
	done: number;
	missed: boolean;
}

/**
 * The first clause of a strength session's sentence, without its full stop: what became of the
 * plan, or how many sets were done off it. Null when there is nothing to say (no plan and no
 * working set).
 */
export function strengthClause(input: {
	/** The planned exercises; null for a session logged off the plan. */
	plan: readonly PlanResult[] | null;
	/** The working sets done, for a session off the plan. */
	working: number;
}): string | null {
	const { plan, working } = input;
	if (plan === null) {
		return working > 0
			? `${countWords(working, true)} working ${working === 1 ? 'set' : 'sets'}, off the plan`
			: null;
	}
	const short = plan
		.map((e) => ({ name: e.name, short: e.missed ? e.working : Math.max(0, e.working - e.done) }))
		.filter((e) => e.short > 0);
	if (short.length === 0) return 'Every set done';
	if (short.length === 1) {
		const [only] = short;
		return `${countWords(only!.short, true)} ${inSentence(only!.name)} ${only!.short === 1 ? 'set' : 'sets'} short`;
	}
	const total = short.reduce((sum, e) => sum + e.short, 0);
	return `${countWords(total, true)} sets short of the plan`;
}

/**
 * A strength session in a sentence or two: the plan clause, then 'You said it felt like 7 of 10.'
 * when the session's RPE is known. Null when neither clause applies.
 */
export function strengthSentence(input: {
	plan: readonly PlanResult[] | null;
	working: number;
	sessionRpe: number | null;
}): string | null {
	const clauses = [
		strengthClause(input),
		input.sessionRpe === null ? null : `You said it felt like ${rpeWords(input.sessionRpe)} of 10`
	]
		.filter((clause) => clause !== null)
		.map((clause) => `${clause}.`);
	return clauses.length === 0 ? null : clauses.join(' ');
}

/**
 * A run in a sentence or two: the segments against the plan ('As planned.', '3 of 5 planned
 * segments.', '6 segments, 5 planned.'; a planned run only), then its heart rate and effort.
 */
export function runSentence(input: {
	/** The segments logged. */
	logged: number;
	/** The planned run's segments once its repeats are expanded; null for a run off the plan. */
	planned: number | null;
	avgHr: number | null;
	rpe: number | null;
}): string | null {
	const { logged, planned, avgHr, rpe } = input;
	const plan =
		planned === null
			? null
			: logged === planned
				? 'As planned.'
				: logged < planned
					? `${logged} of ${planned} planned segments.`
					: `${logged} segments, ${planned} planned.`;
	const felt = rpe === null ? null : `you said it felt like ${rpeWords(rpe)} of 10`;
	const body =
		avgHr !== null && felt !== null
			? `Heart rate averaged ${avgHr} and ${felt}.`
			: avgHr !== null
				? `Heart rate averaged ${avgHr}.`
				: felt !== null
					? `${capitalise(felt)}.`
					: null;
	const clauses = [plan, body].filter((clause) => clause !== null);
	return clauses.length === 0 ? null : clauses.join(' ');
}

// ---- What happened, and a class's rows (5.2, 7.2) ------------------------------------------------

/** A row of words: its name and its value. */
export interface WordedRow {
	key: string;
	name: string;
	value: string;
}

/** A personal record, in the owner's unit (a Pr of the workout summary fits). */
export interface RecordInput {
	kind: 'e1rm' | 'rep_max' | 'most_reps';
	name: string;
	/** A load in `unit`, or reps for 'most_reps'. */
	value: number;
	/** A rep max's rep count. */
	reps: number | null;
}

export interface PainInput {
	/** The exercise it was reported in; null for a report on the session. */
	exercise: string | null;
	area: BodyArea | null;
	severity: Severity | null;
}

export interface HappenedInput {
	unit: WeightUnit;
	/** The workout's records, in order. */
	records: readonly RecordInput[];
	/** Each swap: the exercise done, and the one planned. */
	swaps: readonly { performed: string; planned: string }[];
	pain: readonly PainInput[];
	/** The plan clause (strengthClause); null off the plan. */
	plan: string | null;
}

const recordWords = ({ kind, name, value, reps }: RecordInput, unit: WeightUnit) =>
	kind === 'e1rm'
		? `${name}, estimated ${formatWeight(roundEstimate(value, unit), unit)}`
		: kind === 'rep_max'
			? `${name} ${formatWeight(value, unit)} × ${reps}`
			: `${name} ${count(value, 'rep')}`;

const painWords = ({ exercise, area, severity }: PainInput) =>
	[
		(area !== null && BODY_AREA_LABEL[area]) || exercise || 'Reported',
		severity !== null && SEVERITY_INFO[severity].label.toLowerCase()
	]
		.filter(Boolean)
		.join(', ');

/**
 * 'Records, swaps, pain and the plan are one row each', in that order, each only when it has
 * something: the first of each, then ', and 2 more'.
 */
export function happenedRows(input: HappenedInput): WordedRow[] {
	const { unit, records, swaps, pain, plan } = input;
	const rows: WordedRow[] = [];
	if (records[0]) {
		rows.push({
			key: 'record',
			name: 'Record',
			value: `${recordWords(records[0], unit)}${more(records.length)}`
		});
	}
	if (swaps[0]) {
		rows.push({
			key: 'swap',
			name: 'Swapped',
			value: `${swaps[0].performed} for ${inSentence(swaps[0].planned)}${more(swaps.length)}`
		});
	}
	if (pain[0]) {
		rows.push({ key: 'pain', name: 'Pain', value: `${painWords(pain[0])}${more(pain.length)}` });
	}
	if (plan !== null) rows.push({ key: 'plan', name: 'Against the plan', value: plan });
	return rows;
}

/** A recorded metric of a class. */
export interface MetricInput {
	key: string;
	label: string;
	value: string | number | boolean;
	unit?: string | null;
}

/** A planned session's kind: a class's, or 'Run' for a run a class stood in for. */
export interface PlannedOther {
	/** 'Class', 'Pad work', 'Run'. */
	label: string;
	/** The plan's minutes; null for a run. */
	minutes: number | null;
	/** The planned kind, as the done kind is compared with it; null for a run. */
	kind: OtherSessionKind | null;
}

/** A planned session against a class: 'Class, done as planned', 'Class, 60 min planned'. */
export function plannedOtherWords(
	planned: PlannedOther,
	done: { kind: OtherSessionKind; minutes: number }
): string {
	if (planned.kind !== done.kind) {
		return `${planned.label}, done as ${otherKindWords(done.kind)}`;
	}
	return planned.minutes === null || Math.abs(planned.minutes - done.minutes) <= 5
		? `${planned.label}, done as planned`
		: `${planned.label}, ${planned.minutes} min planned`;
}

/**
 * A class's rows: 'Felt like 7 of 10', each metric as recorded ('Rounds 6', 'Sparred Yes'), and
 * 'Planned' (a planned session only).
 */
export function classRows(input: {
	rpe: number | null;
	metrics: readonly MetricInput[];
	/** The plan against what was done; null off the plan. */
	planned: string | null;
}): WordedRow[] {
	const rows: WordedRow[] = [];
	if (input.rpe !== null) {
		rows.push({ key: 'felt', name: 'Felt like', value: `${rpeWords(input.rpe)} of 10` });
	}
	for (const m of input.metrics) {
		rows.push({
			key: `metric:${m.key}`,
			name: m.label,
			value:
				typeof m.value === 'boolean'
					? m.value
						? 'Yes'
						: 'No'
					: `${m.value}${m.unit ? ` ${m.unit}` : ''}`
		});
	}
	if (input.planned !== null) rows.push({ key: 'planned', name: 'Planned', value: input.planned });
	return rows;
}
