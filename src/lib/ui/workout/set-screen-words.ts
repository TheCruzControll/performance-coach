/**
 * The words of the set screen (v2/10, the live workout one set at a time): the label line, the
 * dashes, the numerals, the hint under them, its filled button, the hold of a timed set, the set's
 * sheets' buttons, the resting screen's rest and Next words, the effort scales, the last set's
 * count, an exercise's state once it has no set at hand, and Done's and Finished's lines (v2/10g;
 * their facts and a new best's sentence are finish.ts's). Each function takes plain data and
 * returns strings; nothing
 * here reads the store or the DOM. Pure and Intl-free, so it loads with the set screen's first
 * render. Change the words here, and the test beside it says each one.
 */
import { cleanFloat, formatDuration, formatWeight, type WeightUnit } from '#lib/domain/units.ts';
import { daysBetween, type IsoDate } from '#lib/domain/calendar.ts';
import { SLOT_STATE_COPY } from '#lib/domain/workout/copy.ts';
import { groups } from '#lib/domain/workout/groups.ts';
import type { LoadField } from '#lib/domain/workout/logging.ts';
import type { KitExercise, KitSet, SlotState, StrengthKit } from '#lib/domain/workout/types.ts';
import type { RestPhase, RestReading } from './rest-words.ts';

export const upperFirst = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** The superset label in front of a name, as `A1 ` (empty for a straight exercise). */
const prefixOf = (label: string | null) => (label ? `${label} ` : '');

// ---------------------------------------------------------------------------------------------
// The label line (4.4) and the slot's state (4.4)
// ---------------------------------------------------------------------------------------------

export interface LabelInput {
	name: string;
	/** The superset label ('A1', 'B2'), or null for a straight exercise. */
	label: string | null;
	/** A working set, a warm-up, or an extra set added after the planned ones. */
	kind: 'working' | 'warm-up' | 'extra';
	/**
	 * 1-based number of this set among the exercise's working sets, and how many there are; null
	 * for an exercise added to the session, which has no plan to count against (`set 3`).
	 */
	set: number;
	of: number | null;
	/**
	 * Set on the first working set of an exercise with nothing logged in its slot: the name is
	 * the screen's heading, so the line counts the exercises instead.
	 */
	first?: { exercise: number; exercises: number } | null;
}

/**
 * The label line under the set's name: `Back squat · set 2 of 4`, `A1 Pull-up · set 1 of 3`,
 * `Back squat · warm-up`, `Back squat · extra set`; the first set of an exercise reads
 * `Exercise 2 of 5 · set 1 of 3` (its name is the heading).
 */
export function setLabel({ name, label, kind, set, of, first }: LabelInput): string {
	if (kind === 'warm-up') return `${prefixOf(label)}${name} · warm-up`;
	if (kind === 'extra') return `${prefixOf(label)}${name} · extra set`;
	const count = of === null ? `set ${set}` : `set ${set} of ${of}`;
	if (first) return `Exercise ${first.exercise} of ${first.exercises} · ${count}`;
	return `${prefixOf(label)}${name} · ${count}`;
}

/**
 * A changed slot's quiet line under the label (4.4): `Swapped for this session, instead of Leg
 * press`, `Won't be prescribed again, instead of Romanian deadlift`, `Added`. Null for every
 * other state, which says nothing. The copy is SLOT_STATE_COPY's, as the card writes it today.
 */
export function slotStateLine(state: SlotState, plannedName: string): string | null {
	if (state === 'added') return SLOT_STATE_COPY.added;
	if (state === 'swapped' || state === 'wont_prescribe')
		return `${SLOT_STATE_COPY[state]}, instead of ${plannedName}`;
	return null;
}

// ---------------------------------------------------------------------------------------------
// The dashes (4.5)
// ---------------------------------------------------------------------------------------------

/** A working set's status as the dashes read it: logged (missed reps counts as logged), skipped, or open. */
export type SetStatus = 'done' | 'skipped' | 'open';
/** A dash: a logged set, a skipped one, the set at hand (the first open one), or one to do. */
export type DashState = 'done' | 'skipped' | 'now' | 'todo';

/**
 * One dash per working set, in order (4.5): the first open set is the one at hand, the open sets
 * after it are to do, and a skipped set stays skipped.
 */
export function dashesOf(sets: readonly SetStatus[]): DashState[] {
	let now = false;
	return sets.map((status) => {
		if (status === 'done') return 'done';
		if (status === 'skipped') return 'skipped';
		if (now) return 'todo';
		now = true;
		return 'now';
	});
}

/**
 * The dashes in words, the button's accessible name (4.5): `Sets so far: 1 done, set 2 now, 2 to
 * do`; a skipped set reads `1 skipped`; with no set at all, `Sets so far: none`.
 */
export function dashesName(dashes: readonly DashState[]): string {
	const count = (state: DashState) => dashes.filter((dash) => dash === state).length;
	const at = dashes.indexOf('now');
	const parts = [
		count('done') > 0 ? `${count('done')} done` : null,
		count('skipped') > 0 ? `${count('skipped')} skipped` : null,
		at >= 0 ? `set ${at + 1} now` : null,
		count('todo') > 0 ? `${count('todo')} to do` : null
	].filter((part): part is string => part !== null);
	return parts.length > 0 ? `Sets so far: ${parts.join(', ')}` : 'Sets so far: none';
}

// ---------------------------------------------------------------------------------------------
// The numerals (4.3)
// ---------------------------------------------------------------------------------------------

/** One figure on the screen: its value and its unit (none for a duration or a word). */
export interface Figure {
	value: string;
	unit: string | null;
	/** An em dash for a load not yet known: the figure is tertiary (B6). */
	dash?: boolean;
}

export interface NumeralInput {
	/** The amount the set records (setFields' amount). */
	amount: 'reps' | 'seconds' | 'metres';
	/** The load it asks for (setFields' load), or null for none. */
	load: LoadField | null;
	/** The owner's unit, for every load. */
	unit: WeightUnit;
	/** The exercise's load increment: its decimals print the weights. */
	increment: number;
	values: {
		reps: number | null;
		seconds: number | null;
		metres: number | null;
		/** The weight lifted, or a bodyweight exercise's added weight. */
		weight: number | null;
		assistance: number | null;
	};
}

export interface Numerals {
	/** The large numeral (112 px on the screen). */
	xl: Figure;
	/** The line under it (56 px), or null when the kind has none. */
	m: Figure | null;
}

/** A weight as it prints: `cleanFloat` to the increment's decimals, never `102.50`. */
export function weightText(value: number, increment: number): string {
	const decimals = String(increment).split('.')[1]?.length ?? 0;
	return String(cleanFloat(value, decimals));
}

const MINUS = '−';

/**
 * The XL and M figures of a set (4.3): a weight, a count of reps, a duration or a distance, each
 * with the line that says what its load is (`Bodyweight`, `No help`, `Hold · +10 kg`).
 */
export function numeralsOf(input: NumeralInput): Numerals {
	const { amount, load, unit, increment, values } = input;
	const kg = (value: number) => weightText(value, increment);
	const reps = values.reps ?? null;
	const repsM = (count: number | null): Figure => ({
		value: `× ${count ?? '—'}`,
		unit: 'reps'
	});
	if (amount === 'seconds') {
		// A hold carries its load whichever field it is: a weight, or an added weight (no plus sign).
		const held = load === 'weight' || load === 'added' ? (values.weight ?? 0) : 0;
		const sign = load === 'added' ? '+' : '';
		return {
			xl: { value: formatDuration(values.seconds ?? 0), unit: null },
			m: {
				value: held > 0 ? `Hold · ${sign}${kg(held)} ${unit}` : 'Hold',
				unit: null
			}
		};
	}
	if (amount === 'metres') {
		const metres = values.metres ?? 0;
		if (load !== 'weight') return { xl: { value: String(metres), unit: 'm' }, m: null };
		const weight = values.weight ?? 0;
		return {
			xl: weight > 0 ? { value: kg(weight), unit } : { value: '—', unit, dash: true },
			m: { value: `× ${metres}`, unit: 'm' }
		};
	}
	if (load === 'weight') {
		const weight = values.weight ?? 0;
		return {
			xl: weight > 0 ? { value: kg(weight), unit } : { value: '—', unit, dash: true },
			m: repsM(reps)
		};
	}
	if (load === 'added') {
		const added = values.weight ?? 0;
		return added > 0
			? { xl: { value: `+${kg(added)}`, unit }, m: repsM(reps) }
			: {
					xl: { value: String(reps ?? '—'), unit: 'reps' },
					m: { value: 'Bodyweight', unit: null }
				};
	}
	if (load === 'assistance') {
		const help = values.assistance ?? 0;
		return help > 0
			? { xl: { value: `${MINUS}${kg(help)}`, unit }, m: repsM(reps) }
			: { xl: { value: String(reps ?? '—'), unit: 'reps' }, m: { value: 'No help', unit: null } };
	}
	return { xl: { value: String(reps ?? '—'), unit: 'reps' }, m: null };
}

// ---------------------------------------------------------------------------------------------
// The hint (13), its history line, and the last time's word (Q13)
// ---------------------------------------------------------------------------------------------

/** The day a previous session was, counted from the workout's day, in words (Q13). */
export function lastTimeWord(date: IsoDate, workoutDate: IsoDate | null): string {
	if (!workoutDate) return 'Last time';
	const days = daysBetween(date, workoutDate);
	if (days === 0) return 'Earlier today';
	if (days === 1) return 'Yesterday';
	if (days >= 6 && days <= 13) return 'Last week';
	return 'Last time';
}

/** The history part of a hint: the first that applies, as the prefill found it (13). */
export type HistoryLine =
	/** The previous session's set, or every working set of a no-load exercise: `Last week 100 kg × 5`. */
	| { kind: 'previous'; date: IsoDate; workoutDate: IsoDate | null; detail: string }
	/** The load came from this device's own sets: `From today’s top set`, `Same as your last set`. */
	| { kind: 'source'; from: 'top_set_today' | 'previous_set' | 'last_top_set' }
	| { kind: 'checking' }
	/** No earlier set; with the weight blank, the line also says where to type it. */
	| { kind: 'none'; blankWeight: boolean }
	| { kind: 'device' };

const SOURCE_WORDS: Readonly<Record<'top_set_today' | 'previous_set' | 'last_top_set', string>> = {
	top_set_today: 'From today’s top set',
	previous_set: 'Same as your last set',
	last_top_set: 'From its last top set'
};

/** A history line in words (13); the part of the hint that says where the load comes from. */
export function historyWords(line: HistoryLine): string {
	switch (line.kind) {
		case 'previous':
			return `${lastTimeWord(line.date, line.workoutDate)} ${line.detail}`;
		case 'source':
			return SOURCE_WORDS[line.from];
		case 'checking':
			return 'Checking last time…';
		case 'none':
			return line.blankWeight ? 'No earlier sets. Tap the weight to set yours.' : 'No earlier sets';
		case 'device':
			return 'No earlier sets on this device';
	}
}

/**
 * What an optional load left blank means, as the hint says it (12): an added weight above 0
 * leaves bodyweight alone; assistance at 0 is `No help`, and with help `Less help is harder`.
 * Null when the hint is the previous session's line instead (added weight at 0).
 */
export function blankLoadHint(load: 'added' | 'assistance', amount: number): string | null {
	if (load === 'added') return amount > 0 ? 'Leave it at nothing for bodyweight only' : null;
	return amount > 0 ? 'Less help is harder' : 'No help';
}

export interface HintInput {
	/** A warm-up says only that it does not count (B5). */
	warmUp: boolean;
	/** The weight shown is the kit's estimate (B6, D5). */
	estimated: boolean;
	/** The target: a range of reps, or the RPE the plan asks (Q4 reads it as `Effort 8`). */
	target: { rpe: number | null; reps: { min: number; max: number } | null };
	/** The history part, from historyWords, or null when there is none to say. */
	history: string | null;
}

/**
 * The hint under the numerals (13): warm-up alone, else the parts that apply in their fixed
 * order (estimate, target, history), joined by ` · `. The first part starts with a capital, the
 * rest in lower case: `Effort 8 · last week 100 kg × 5`.
 */
export function setHint({ warmUp, estimated, target, history }: HintInput): string {
	if (warmUp) return 'Warm-ups don’t count toward records';
	const range = target.reps ? `${target.reps.min}–${target.reps.max} reps` : null;
	const effort = target.rpe !== null ? `Effort ${target.rpe}` : null;
	const parts = [
		estimated ? 'About right, from your estimated max' : null,
		range ?? effort,
		history
	].filter((part): part is string => part !== null);
	return parts.map((part, i) => (i === 0 ? upperFirst(part) : lowerFirst(part))).join(' · ');
}

/**
 * The hint of a weighted set with no weight yet that the plan asks to be found by effort (12, W5:
 * a baseline week, an RPE-picked load): `Find a weight that feels like 7 of 10. Tap it to set it.`
 */
export const findWeightHint = (rpe: number): string =>
	`Find a weight that feels like ${rpe} of 10. Tap it to set it.`;

/** A previous set as the history line says it: the fields the hint's line needs. */
export interface PreviousSet {
	reps: number | null;
	seconds: number | null;
	metres: number | null;
	weight: number | null;
	assistance: number | null;
	unit: WeightUnit;
	isWarmup: boolean;
}

/**
 * What the previous session did, as the history line's detail (13): the set at the same place
 * among its working sets (`at`, 1-based), else its last, as `100 kg × 5`; an exercise none of
 * whose working sets carried a load lists every one, `6, 6, 5` or `0:45, 0:45, 0:38`. Null with no
 * working set.
 */
export function previousDetail(
	sets: readonly PreviousSet[],
	at: number,
	{ amount, load, increment }: Pick<TargetInput, 'amount' | 'load' | 'increment'>
): string | null {
	const working = sets.filter((set) => !set.isWarmup);
	if (working.length === 0) return null;
	const loaded = (set: PreviousSet) =>
		load === 'assistance' ? (set.assistance ?? 0) > 0 : load !== null && (set.weight ?? 0) > 0;
	if (!working.some(loaded)) {
		const said = (set: PreviousSet) =>
			amount === 'seconds'
				? formatDuration(set.seconds ?? 0)
				: amount === 'metres'
					? `${set.metres ?? 0} m`
					: String(set.reps ?? 0);
		return working.map(said).join(', ');
	}
	const set = working[Math.min(at, working.length) - 1]!;
	return targetWords({ amount, load, unit: set.unit, increment, values: set });
}

/**
 * The red line of a set this device could not save (12, W8, Sync's E9 in this app's words, Q10):
 * the device out of space, or any other refusal.
 */
export const notSavedLine = (reason: 'quota' | 'other'): string =>
	reason === 'quota'
		? 'This device is out of space, so that set wasn’t saved.'
		: 'This device couldn’t save that set.';

// ---------------------------------------------------------------------------------------------
// The filled button (4.2) and the hold of a timed set (8)
// ---------------------------------------------------------------------------------------------

/**
 * The set screen's one filled button (4.2): `Try again` for a set this device could not save; for
 * a timed set `Start` (8.1), then `Stop` while it is held (8.2); else `Done`.
 */
export function doneWord({
	unsaved,
	timed,
	holding
}: {
	unsaved: boolean;
	timed: boolean;
	holding: boolean;
}): string {
	if (unsaved) return 'Try again';
	if (timed) return holding ? 'Stop' : 'Start';
	return 'Done';
}

/** The hold's time is a timer named this (8.2). */
export const HOLD_NAME = 'Held';
/** Said politely as the hold reaches its target (8.2). */
export const HOLD_REACHED = 'Time';

/** Under the hold's time (8.2): what it is held against, `of 0:45`. */
export const holdHint = (target: number): string => `of ${formatDuration(target)}`;

/** A hold as its clock shows it at a moment (8.2). */
export interface HoldReading {
	/** m:ss held, in whole seconds, counting up from 0:00. */
	time: string;
	/** How far to the target, 0 to 1: full at it, and past it. */
	progress: number;
	/** The target is reached; the count goes on. */
	reached: boolean;
}

/**
 * The hold begun at `startedAt` (epoch ms), read at `now` against `target` seconds (8.2): the
 * whole seconds held, never below 0:00, so the time reads the target as it is reached.
 */
export function holdReading(startedAt: number, target: number, now: number): HoldReading {
	const held = Math.max(0, Math.floor((now - startedAt) / 1000));
	return {
		time: formatDuration(held),
		progress: target > 0 ? Math.min(1, held / target) : 1,
		reached: held >= target
	};
}

// ---------------------------------------------------------------------------------------------
// The target of a set, in words (the Next row, 6.3)
// ---------------------------------------------------------------------------------------------

export interface TargetInput {
	amount: 'reps' | 'seconds' | 'metres';
	load: LoadField | null;
	unit: WeightUnit;
	increment: number;
	values: Pick<NumeralInput['values'], 'reps' | 'seconds' | 'metres' | 'weight' | 'assistance'>;
}

/**
 * A set's target as the Next row says it, the words its own screen shows (F2): `102.5 kg × 5`,
 * `× 6`, `+10 kg × 6`, `−20 kg × 8` (assisted), `0:45`, `12 kg × 0:45` or `+10 kg × 0:45` (a hold
 * with a load: its load and how long to hold, since the resting screen's large numeral is the
 * rest's time, not the hold's), `400 m`, `24 kg × 40 m` (a distance with a load).
 */
export function targetWords({ amount, load, unit, increment, values }: TargetInput): string {
	const weighted = load === 'weight' || load === 'added' ? (values.weight ?? 0) : 0;
	const sign = load === 'added' ? '+' : '';
	if (amount === 'seconds') {
		const time = formatDuration(values.seconds ?? 0);
		return weighted > 0 ? `${sign}${weightText(weighted, increment)} ${unit} × ${time}` : time;
	}
	if (amount === 'metres') {
		const metres = `${values.metres ?? 0} m`;
		return load === 'weight' && weighted > 0
			? `${weightText(weighted, increment)} ${unit} × ${metres}`
			: metres;
	}
	const count = `× ${values.reps ?? '—'}`;
	const help = load === 'assistance' ? (values.assistance ?? 0) : 0;
	if (help > 0) return `${MINUS}${weightText(help, increment)} ${unit} ${count}`;
	if (weighted <= 0) return count;
	return `${sign}${weightText(weighted, increment)} ${unit} ${count}`;
}

// ---------------------------------------------------------------------------------------------
// The set's sheets (5.1, 5.2): the button that takes the numbers, and N2's line
// ---------------------------------------------------------------------------------------------

/**
 * The load as a sheet's button says it, with no unit: `102.5`, `+10`, `−20`. A weighted set's
 * weight is said even at 0, as its stepper shows it until one is set; an optional load left at
 * nothing (bodyweight only, no help) is not said. Null for none.
 */
function loadFigure({ load, increment, values }: TargetInput): string | null {
	if (load === 'weight') return weightText(values.weight ?? 0, increment);
	const amount = load === 'added' ? values.weight : load === 'assistance' ? values.assistance : 0;
	if (!amount || amount <= 0) return null;
	return `${load === 'added' ? '+' : MINUS}${weightText(amount, increment)}`;
}

/** The amount as a sheet's button says it: `5`, `0:40`, `400 m`. */
function amountFigure({ amount, values }: TargetInput): string {
	if (amount === 'seconds') return formatDuration(values.seconds ?? 0);
	if (amount === 'metres') return `${values.metres ?? 0} m`;
	return String(values.reps ?? 0);
}

/**
 * N1's button (5.1), the numbers it keeps for this set: `Use 102.5 × 5`, `Use 6` (no load),
 * `Use +10 × 5`, `Use 0:40`, `Use 400 m`. A timed set's button logs instead, since nothing was
 * held: `verb` 'Log', `Log 0:40`.
 */
export function useLabel(input: TargetInput, verb: 'Use' | 'Log' = 'Use'): string {
	const load = loadFigure(input);
	const amount = amountFigure(input);
	return `${verb} ${load === null ? amount : `${load} × ${amount}`}`;
}

/** N2's button (5.2), which logs the set with the reps got: `Log 100 × 3`, `Log 3`. */
export const fewerLabel = (input: TargetInput): string => useLabel(input, 'Log');

/**
 * N2's line under its stepper (5.2): `Of 5 planned at 100 kg`, `Of 8 planned at +10 kg`; with
 * no load to say (none, nothing added, or a weight not set yet), `Of 5 planned`.
 */
export function ofPlanned(planned: number, input: TargetInput): string {
	const unset = input.load === 'weight' && !((input.values.weight ?? 0) > 0);
	const load = unset ? null : loadFigure(input);
	return load === null ? `Of ${planned} planned` : `Of ${planned} planned at ${load} ${input.unit}`;
}

// ---------------------------------------------------------------------------------------------
// The resting screen (6.3)
// ---------------------------------------------------------------------------------------------

/** The set a rest leads to: the same exercise's next set, or another exercise's first. */
export interface NextSetInput {
	name: string;
	/** The superset label of the exercise, or null. */
	label: string | null;
	sameExercise: boolean;
	/** 1-based number of the set among the exercise's working sets, and how many there are. */
	setNumber: number;
	/** How many there are; null for an added exercise, which has no plan to count against. */
	of: number | null;
	/** The set's target in words (targetWords). */
	target: string;
}

/**
 * The Next row (6.3): for the same exercise, its target with `Set 3 of 4`; for another, the name
 * (with its superset label first) with its first target at the end.
 */
export function restNext(next: NextSetInput): { value: string; trailing: string } {
	if (next.sameExercise) {
		const count =
			next.of === null ? `Set ${next.setNumber}` : `Set ${next.setNumber} of ${next.of}`;
		return { value: next.target, trailing: count };
	}
	return { value: `${prefixOf(next.label)}${next.name}`, trailing: next.target };
}

/** The hint under a rest's time, by its phase (6.2). */
export function restHint(phase: RestPhase): string {
	if (phase === 'over') return 'Time since it ended. Tap it to add 30 seconds';
	if (phase === 'paused') return 'Paused. Tap the time to add 30 seconds';
	return 'Tap the time to add 30 seconds';
}

/**
 * The rest's main button (6.3): `Start next set` while the rest runs or is paused, and once it is
 * over `Start set 3` for the same exercise, or `Start Bench press` for another.
 */
export function restButton(
	phase: RestPhase,
	next: Pick<NextSetInput, 'name' | 'sameExercise' | 'setNumber'>
): string {
	if (phase !== 'over') return 'Start next set';
	return next.sameExercise ? `Start set ${next.setNumber}` : `Start ${next.name}`;
}

/** The rest time's accessible name (6.2): `Rest left, 2:14. Add 30 seconds` or `Rest over 0:42 ago…`. */
export function restTimeName(reading: Pick<RestReading, 'phase' | 'time'>): string {
	if (reading.phase === 'over') return `Rest over ${reading.time} ago. Add 30 seconds`;
	return `Rest left, ${reading.time}. Add 30 seconds`;
}

// ---------------------------------------------------------------------------------------------
// The effort scale (6.4)
// ---------------------------------------------------------------------------------------------

/** Whole numbers 6 to 10 only (the owner's decision). RPE_CHIPS stays for the editor. */
export const EFFORT_SCALE: readonly number[] = [6, 7, 8, 9, 10];
export const EFFORT_LEGEND = 'How hard was that set?';
export const EFFORT_ENDS: readonly [string, string] = ['Easy', 'All out'];

/**
 * A run's or a class's effort (v2/13, Q1): whole numbers 1 to 10, because an easy run is a 3 and a
 * mobility session a 2. EffortRow's `scale="ten"`; a set's stays 6 to 10.
 */
export const EFFORT_SCALE_TEN: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
/** The link under a picked effort that takes it back: effort is optional. */
export const EFFORT_CLEAR = 'Leave it out';

// ---------------------------------------------------------------------------------------------
// The last set's count (9.1)
// ---------------------------------------------------------------------------------------------

const NUMBER_WORDS = [
	'zero',
	'one',
	'two',
	'three',
	'four',
	'five',
	'six',
	'seven',
	'eight',
	'nine',
	'ten',
	'eleven',
	'twelve',
	'thirteen',
	'fourteen',
	'fifteen',
	'sixteen',
	'seventeen',
	'eighteen',
	'nineteen',
	'twenty'
];

/** A count in words to twenty, digits above (9.1). Lower case: the sentence capitalises it. */
export function numberWord(n: number): string {
	return Number.isInteger(n) && n >= 0 && n < NUMBER_WORDS.length ? NUMBER_WORDS[n]! : String(n);
}

/**
 * The first words of a catalogue exercise or a session's title that keep their capital inside a
 * sentence: proper adjectives, names and a brand ('Romanian deadlift', 'Pallof press', 'SkiErg'),
 * as `src/lib/domain/exercises/catalogue` names them, and 'Muay Thai', the title of an ad-hoc
 * session and of the plan's ('Muay Thai pad work', 'Muay Thai sparring'). No other title starts
 * with a proper word (checked over `adhoc.ts` and `programming`'s titles, v2/11k).
 */
const PROPER_FIRST_WORDS: ReadonlySet<string> = new Set([
	'Bulgarian',
	'Copenhagen',
	'Cossack',
	'Muay',
	'Nordic',
	'Pallof',
	'Romanian',
	'Russian',
	'SkiErg',
	'Smith'
]);

/**
 * A name inside a sentence: 'back squat', where an initialism keeps its capitals ('RDL') and a
 * proper first word its capital ('Romanian deadlift'). Moved here from finish.ts (v2/11b) with
 * the sheets' sentences ('Leave lower body & pull?').
 */
export const inSentence = (name: string) =>
	/^[A-Z][a-z]/.test(name) && !PROPER_FIRST_WORDS.has(name.split(' ')[0]!)
		? `${name[0]!.toLowerCase()}${name.slice(1)}`
		: name;

export interface LastSetCounts {
	/** The working sets in the plan. */
	planned: number;
	/** The sets logged, extra sets included (not the skipped ones). */
	done: number;
	skipped: number;
	/** Extra sets added past the plan. */
	extra: number;
}

/**
 * The count on L1 (9.1): `Sixteen of sixteen sets.`, `Fourteen of sixteen sets, two skipped.`,
 * `Seventeen sets, one more than planned.`
 */
export function lastSetWords({ planned, done, skipped, extra }: LastSetCounts): string {
	if (extra > 0) {
		const more = `${numberWord(extra)} more than planned`;
		const left = skipped > 0 ? `, ${numberWord(skipped)} skipped` : '';
		return `${upperFirst(numberWord(done))} sets, ${more}${left}.`;
	}
	if (skipped > 0)
		return `${upperFirst(numberWord(done))} of ${numberWord(planned)} sets, ${numberWord(skipped)} skipped.`;
	return `${upperFirst(numberWord(planned))} of ${numberWord(planned)} sets.`;
}

// ---------------------------------------------------------------------------------------------
// An exercise with no set at hand (12), Done (9.2) and Finished (9.3)
// ---------------------------------------------------------------------------------------------

export interface ExerciseStateInput {
	/** The slot's state: skipped or stopped ends it; anything else, its planned sets are done. */
	state: SlotState;
	/** Its working sets logged. */
	done: number;
	/** Its working sets planned. */
	planned: number;
}

/**
 * An exercise reached again with no set at hand (12, L1's shape): `Skipped` or `Stopped` with
 * `2 of 4 sets done.` under it, or `All 4 sets done` alone.
 */
export function exerciseStateWords({ state, done, planned }: ExerciseStateInput): {
	title: string;
	count: string | null;
} {
	if (state === 'skipped' || state === 'stopped')
		return {
			title: state === 'skipped' ? 'Skipped' : 'Stopped',
			count: `${done} of ${planned} sets done.`
		};
	return { title: `All ${planned} ${planned === 1 ? 'set' : 'sets'} done`, count: null };
}

/**
 * Done's sentence when Finish comes before the plan is done (9.2, Q9): `3 planned sets are still
 * open. Finishing leaves them not done.`
 */
export const openSetsLine = (open: number): string =>
	open === 1
		? '1 planned set is still open. Finishing leaves it not done.'
		: `${open} planned sets are still open. Finishing leaves them not done.`;

/** The minutes' sheet's button (9.2, D13): `Use 55 min`. */
export const minutesLabel = (minutes: number): string => `Use ${minutes} min`;

/** Finished, saved on this device and not synced yet: the line's first part after the title. */
export const SAVED_HERE = 'saved on this device';

/** Finished's sentence (9.3), by how the workout is kept: each under `{title} · saved on this device`. */
export const FINISHED_WORDS = {
	syncing: 'It’s on its way to your history.',
	offline: 'It’ll reach your history when you’re back online.',
	attention: 'A change needs a look before it syncs.',
	/** The one red line, when this device refused the finish. */
	notSaved: 'This device couldn’t save the finish.',
	/** The one red line, when this device refused another change of the workout (derived). */
	changeNotSaved: 'This device couldn’t save a change.'
} as const;

// ---------------------------------------------------------------------------------------------
// Before you start (10, v2/10h)
// ---------------------------------------------------------------------------------------------

/** One exercise of the overview: its name, its sets and its load, each as the row says it. */
export interface OverviewRow {
	/** The superset label, `A1`, or null for a straight exercise. */
	label: string | null;
	name: string;
	/** The first working set's `4 × 5`, `3 × 8–12`, `3 × 0:45`, `2 × 400 m`. */
	sets: string;
	/** The prescribed weight (`72.5 kg`), `find it` on a baseline set, else empty. */
	load: string;
	/** `find it`: said quietly (tertiary), since it asks for something. */
	quiet: boolean;
}

export interface Overview {
	/** `Five exercises · about 60 min`: the minutes only when the kit carries them. */
	subline: string;
	rows: OverviewRow[];
}

/** What one set counts, as a plan says it: `5`, `8–12`, `0:45`, `400 m`. */
function amountOf(set: KitSet): string {
	if (set.seconds !== null) return formatDuration(set.seconds);
	if (set.metres !== null) return `${set.metres} m`;
	const [min, max] = [set.repsMin ?? set.repsMax, set.repsMax ?? set.repsMin];
	return min === max ? `${min}` : `${min}–${max}`;
}

/**
 * The exercise's row (10): its first working or top set, else its first, and the sets like it.
 * All exercises (v2/11d) reads its `sets` for an exercise nothing is logged in.
 */
export function overviewRow({ exercise, sets }: KitExercise, label: string | null): OverviewRow {
	const at = Math.max(
		0,
		sets.findIndex((set) => set.role === 'working' || set.role === 'top')
	);
	const main = sets[at];
	const row = { label, name: exercise.name, sets: '', load: '', quiet: false };
	if (!main) return row;
	// The kit lists a prescription's sets one after another, each with its own words (`line`).
	let count = 1;
	while (sets[at + count]?.role === main.role && sets[at + count]?.line === main.line) count++;
	const weight = main.prescribedWeight;
	// A baseline set (describePrescription's instruction) has its load found by effort.
	row.quiet = !weight && main.instruction !== null && main.seconds === null && main.metres === null;
	row.sets = `${count} × ${amountOf(main)}`;
	row.load = weight ? formatWeight(weight.value, weight.unit) : row.quiet ? 'find it' : '';
	return row;
}

/**
 * The whole session in the words of Before you start (10): the line under the title and one row
 * per exercise. v2/08's session page says the same rows from the plan on the server; this reads the
 * kit on the device, so the overview opens with no signal. Supersets read `A1 Pull-up`.
 */
export function overviewWords({
	exercises,
	estMinutes
}: Pick<StrengthKit, 'exercises' | 'estMinutes'>): Overview {
	const labelOf = new Map(
		groups({ exercises }).flatMap((group) => group.members.map((m) => [m.position, m.label]))
	);
	const count = exercises.length;
	const minutes = estMinutes ? ` · about ${estMinutes} min` : '';
	return {
		subline: `${upperFirst(numberWord(count))} ${count === 1 ? 'exercise' : 'exercises'}${minutes}`,
		rows: exercises.map((exercise) => overviewRow(exercise, labelOf.get(exercise.position) ?? null))
	};
}
