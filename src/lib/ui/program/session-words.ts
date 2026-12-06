/**
 * What the session screen says (Train → a session): when it is, what kind of session it is, its
 * facts, each exercise's prescriptions in describe.ts's words, and the baseline callout; and for
 * Instrument v2 (v2/08) the line under the title, each exercise's row, a run's or a class's rows,
 * the Change sheet's titles, and the session's week beside it at a desk (v2/08c, in Train's words
 * from week-lines.ts). Like words.ts, these are composed where the session is read (the
 * session route's load, on the server), so the screen's JavaScript carries none of the vocabulary
 * and no describe.ts (docs/performance.md); the components only lay the words out.
 */
import { daysBetween, mondayOf, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { TIME_OF_DAY_LABEL, WEEKDAY_INFO, type TimeOfDay } from '#lib/domain/profile/catalog.ts';
import type { ProfileDistanceUnit } from '#lib/domain/profile/types.ts';
import {
	BASELINE_INSTRUCTION,
	describePrescription,
	describeSegment,
	distance,
	prescribedLoad,
	prescriptionAmount,
	type PrescriptionOptions,
	type PrescriptionWords,
	type RunStep
} from '#lib/domain/training/describe.ts';
import type {
	CustomMetric,
	OtherDetails,
	PlannedExercisePlan,
	RunSegment,
	SessionKind,
	SessionView,
	SetPrescription
} from '#lib/domain/training/types.ts';
import {
	OTHER_SESSION_KIND_LABEL,
	RUN_SEGMENT_KIND_LABEL,
	SET_ROLE_LABEL,
	SESSION_INTENSITY_LABEL,
	SESSION_TYPE_LABEL,
	type SessionIntensity,
	type SessionType
} from '#lib/domain/training/vocabulary.ts';
import { cleanFloat, convertPace, formatDuration, formatWeight } from '#lib/domain/units.ts';
import {
	inWords,
	weekLines,
	weekPosition,
	weekStatus,
	weekTitle,
	type LineDay,
	type WeekLine
} from './week-lines.ts';
import { lengthWords, longDate, minutesWords, shortDate, statusWords } from './words.ts';

/** Heart-rate zones 1 to 5 in bpm, [low, high], as heartRateZones (programming/paces.ts) gives them. */
export type ZoneBands = readonly (readonly [low: number, high: number])[];

/**
 * A run segment's effort on the session screen: 'Zone 2 · 134–148 bpm' with the owner's zones,
 * 'Zone 2' without them, then its RPE; none when it has neither.
 */
export function effortWords(
	{ hrZone, targetRpe }: Pick<RunSegment, 'hrZone' | 'targetRpe'>,
	zones: ZoneBands | null
): string | null {
	const band = hrZone === null ? undefined : zones?.[hrZone - 1];
	const zone = band ? `Zone ${hrZone} · ${band[0]}–${band[1]} bpm` : hrZone && `Zone ${hrZone}`;
	const rpe = targetRpe === null ? null : `RPE ${targetRpe}`;
	return [zone, rpe].filter(Boolean).join(' · ') || null;
}

/**
 * A run's steps (describeSegments, which keeps the segments in order) with each segment's effort
 * in effortWords.
 */
export function stepsInZones(
	steps: readonly RunStep[],
	segments: readonly Pick<RunSegment, 'hrZone' | 'targetRpe'>[],
	zones: ZoneBands | null
): RunStep[] {
	let i = 0;
	return steps.map((step) => ({
		...step,
		segments: step.segments.map((words) => ({
			...words,
			target: effortWords(segments[i++]!, zones)
		}))
	}));
}

/** What disciplineWords and detailsView read: a planned session, or its fields. */
type KindSource =
	| { kind: Exclude<SessionKind, 'other'>; details?: undefined }
	| { kind: 'other'; details: OtherDetails };

/**
 * The session's type ('Strength', 'Intervals'), its own discipline for a custom one, and an
 * other session's format after it ('Muay Thai · Pad work') unless the type already says it.
 */
export function disciplineWords(
	session: KindSource & { type: SessionType; customDiscipline: string | null }
): string {
	const type =
		(session.type === 'custom' && session.customDiscipline) || SESSION_TYPE_LABEL[session.type];
	if (session.kind !== 'other' || session.details.kind === 'custom') return type;
	const format = OTHER_SESSION_KIND_LABEL[session.details.kind];
	return type.toLowerCase() === format.toLowerCase() ? type : `${type} · ${format}`;
}

/** One of the session's numbers: '90' and 'min', with a word under it. */
export interface Fact {
	label: string;
	value: string;
	unit: string | null;
	caption: string | null;
}

/** One of an other session's metrics in words: 'Round length', '3 min'. */
export interface MetricWords {
	label: string;
	value: string;
}

/** The session's facts, as the load's integration tests read them. */
export interface DetailsView {
	/** The duration, then the target RPE with the session's intensity under it. */
	facts: Fact[];
	/** An other session's metrics (rounds, sparring, focus); none for strength and runs. */
	metrics: MetricWords[];
}

/** A metric's value: a number with its unit, a yes/no in words, a text as written. */
export function metricValue({ value, unit }: CustomMetric): string {
	if (typeof value === 'boolean') return value ? 'Yes' : 'No';
	return unit === null || typeof value === 'string' ? `${value}` : `${value} ${unit}`;
}

/**
 * The session's facts: an other session's own duration and target RPE come from its details
 * (the class, not the estimate), with the session's target RPE when the details set none.
 */
export function detailsView(
	session: KindSource & { estMinutes: number; targetRpe: number; intensity: SessionIntensity }
): DetailsView {
	const own = session.kind === 'other' ? session.details : null;
	return {
		facts: [
			{
				label: 'Duration',
				value: `${own?.durationMinutes ?? session.estMinutes}`,
				unit: 'min',
				caption: null
			},
			{
				label: 'Target RPE',
				value: `${own?.targetRpe ?? session.targetRpe}`,
				unit: null,
				caption: SESSION_INTENSITY_LABEL[session.intensity]
			}
		],
		metrics: (own?.metrics ?? []).map((m) => ({ label: m.label, value: metricValue(m) }))
	};
}

/** A planned exercise with its name in the owner's library: what exerciseViews reads. */
export type ExerciseSource = Pick<
	PlannedExercisePlan,
	'superset' | 'instructions' | 'notes' | 'sets'
> & { name: string };

/** One exercise: its place in a superset, its name, the coach's words and each set in words. */
export interface ExerciseView {
	/** 'A1', 'A2' in a superset; null for straight sets. */
	label: string | null;
	name: string;
	instructions: string | null;
	notes: string | null;
	/** describePrescription's words, one per set prescription. */
	sets: PrescriptionWords[];
}

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/**
 * The session's exercises in order, each set prescription in the owner's unit. Supersets are
 * lettered in the order they first appear and numbered within (A1, A2, then B1).
 */
export function exerciseViews(
	exercises: readonly ExerciseSource[],
	options: PrescriptionOptions
): ExerciseView[] {
	const groups: number[] = [];
	const seen = new Map<number, number>();
	return exercises.map((e) => {
		let label: string | null = null;
		if (e.superset !== null) {
			if (!groups.includes(e.superset)) groups.push(e.superset);
			const n = (seen.get(e.superset) ?? 0) + 1;
			seen.set(e.superset, n);
			label = `${LETTERS[groups.indexOf(e.superset) % LETTERS.length]}${n}`;
		}
		return {
			label,
			name: e.name,
			instructions: e.instructions,
			notes: e.notes,
			sets: e.sets.map((p) => describePrescription(p, options))
		};
	});
}

/**
 * A baseline week's strength session (week 1): how to find each lift's starting point, as the
 * session's 'What a baseline week is for' opens it. It ends with what every baseline set asks the
 * owner to record (BASELINE_INSTRUCTION).
 */
export const BASELINE_CALLOUT = {
	lead: 'This session sets the loads for the weeks ahead: each main lift works up to a target effort, not a set weight.',
	points: [
		'Warm up, then add weight set by set until the reps land on the target RPE.',
		'Stop at the target, never at failure: at RPE 7 you could still do about three more reps.',
		BASELINE_INSTRUCTION
	]
} as const;

export type BaselineCallout = typeof BASELINE_CALLOUT;

/**
 * A day the Move sheet offers, as a row: its weekday ('Wednesday'), with what is planned there
 * beside it ('with Upper body', 'a rest day').
 */
export interface MoveOption {
	date: IsoDate;
	/** 'Wed 11 Nov'. */
	label: string;
	/** 'Wednesday': the row's label, and where the toast says it moved. */
	day: string;
	/** 'Easy run · Muay Thai class', or 'Rest day', as the service words it. */
	planned: string;
	/** The rule a move there would break, in a few words, with the rule's reason. */
	warning?: { headline: string; why: string };
	/** 'Clears this week’s clash', on the day the scheduler would pick. */
	clears?: string;
	/**
	 * What the row says beside the day (v2/08b1): 'with Upper body', 'a rest day', then the
	 * warning's headline and `clears` ('with Upper body · Two hard days in a row').
	 */
	hint: string;
}

/** What getMoveTargets calls a day with nothing planned (services/programs/edits.ts). */
const REST_DAY = 'Rest day';

/** 'a', 'a and b', 'a, b and c'. */
const listing = (items: readonly string[]) =>
	items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;

/**
 * A day a session can move to (the program services' getMoveTargets), in the sheet's words. The
 * service joins a day's titles with ' · ', reworded here as a list ('with Easy run and Muay Thai
 * class').
 */
export function moveOption({
	date,
	...said
}: Pick<MoveOption, 'date' | 'planned' | 'warning' | 'clears'>): MoveOption {
	const planned =
		said.planned === REST_DAY ? 'a rest day' : `with ${listing(said.planned.split(' · '))}`;
	const hint = [planned, said.warning?.headline, said.clears].filter(Boolean).join(' · ');
	return { date, label: shortDate(date), day: WEEKDAY_INFO[weekdayOf(date)].label, ...said, hint };
}

/** A planned exercise on the session screen: its words, and what Swap names. */
export interface SessionExerciseView extends ExerciseView, ExerciseWords {
	/** Its planned exercise's lineage, which a swap names. */
	lineage: string;
	/** SWAPPED_ONCE after a one-off swap; null otherwise, a 'never again' swap included. */
	swapped: string | null;
}

/** What an exercise swapped for this session only says, under its name. */
export const SWAPPED_ONCE = 'This session only';

/** An exercise Swap offers: the library row a swap posts, and why it keeps the purpose. */
export interface SwapChoice {
	id: string;
	name: string;
	reason: string;
}

/** What one planned exercise can be swapped for, best first, or why nothing fits. */
export interface SwapChoices {
	alternatives: SwapChoice[];
	/** Why none fits the owner's equipment and injuries, when none does; otherwise null. */
	blocked: string | null;
}

/** Each exercise's swaps, by its lineage: what the session screen streams. */
export type SwapOptions = Record<string, SwapChoices>;

/** The planned exercise a Swap sheet opens on. */
export interface SwapTarget {
	lineage: string;
	name: string;
	/** Undefined while the session screen streams them; null if they could not be read. */
	choices: SwapChoices | null | undefined;
}

/** What the session's edit row offers, on the version shown. */
export interface SessionEdits {
	/** The version shown: an edit names it, so one made from a page left open conflicts. */
	version: number;
	/** Why the session can no longer change (EDITS_LOCKED); null while it can. */
	locked: string | null;
	/** The days Move offers, earliest first; none when no day of its week is left. */
	moveTo: MoveOption[];
}

/** What an edit sheet opens on: the session screen's session, with its edits. */
export interface EditTarget {
	lineage: string;
	title: string;
	/** None on an older version, which is read-only. */
	edits: SessionEdits | null;
	/** What Adjust steps; null once the session can no longer change. */
	adjust: AdjustValues | null;
	/** Change's words, which title Move and Skip; null once the session can no longer change. */
	change: ChangeWords | null;
}

/** Why a session's edits are off, as the line under its disabled edit row says. */
export const EDITS_LOCKED = {
	completed: 'You’ve logged it, so it stays as it was.',
	skipped: 'It’s skipped, so it stays off your week.',
	passed: 'Its day has passed, so it stays as it was planned.'
} as const;

// ---- Adjust ---------------------------------------------------------------------------------

/**
 * A strength set prescription as the Adjust sheet steps it. A value it does not have is null and
 * gets no stepper: Adjust changes values, never what the set is measured in or how its load is set.
 */
export interface AdjustSet {
	/** Its place among the exercise's prescriptions, from 1: what an adjustment names. */
	position: number;
	/** 'Top set · 1 × 5 @ RPE 7': which of the exercise's prescriptions it is. */
	label: string;
	sets: number;
	/** Null for a set held for seconds or metres. */
	repsMin: number | null;
	repsMax: number | null;
	targetRpe: number | null;
	/** An absolute load in its unit, or a fraction of a 1RM ('%'); null when RPE sets it. */
	load: { value: number; unit: 'kg' | 'lb' | '%' } | null;
	restSeconds: number | null;
}

/** A run segment as the Adjust sheet steps it; a value it does not have is null. */
export interface AdjustSegment {
	position: number;
	/** '6 × Interval 400 m': the segment in describe.ts's words. */
	label: string;
	distanceMetres: number | null;
	durationSeconds: number | null;
	paceMinSecondsPerKm: number | null;
	paceMaxSecondsPerKm: number | null;
	targetRpe: number | null;
	/** Its repeat group's repeats, which every segment of the group shares. */
	repeats: number | null;
}

/** What Adjust offers on a session that can still change, by its kind. */
export type AdjustValues =
	| { kind: 'strength'; exercises: Record<string, AdjustSet[]> }
	| { kind: 'run'; paceUnit: ProfileDistanceUnit; segments: AdjustSegment[] }
	| { kind: 'other'; durationMinutes: number; targetRpe: number | null };

/** What adjustValues reads: a planned session's prescriptions. */
export type AdjustSource =
	| { kind: 'strength'; exercises: readonly { lineage: string; sets: SetPrescription[] }[] }
	| { kind: 'run'; segments: readonly RunSegment[] }
	| { kind: 'other'; details: OtherDetails };

function adjustSet(set: SetPrescription, k: number): AdjustSet {
	const unit = set.loadUnit ?? set.reference1rmUnit ?? 'kg';
	const words = describePrescription(set, { unit, oneRepMaxKg: null });
	const relative = set.loadKind === 'percent_1rm' || set.loadKind === 'from_e1rm';
	return {
		position: k + 1,
		label: `${SET_ROLE_LABEL[set.role]} · ${words.headline}`,
		sets: set.sets,
		repsMin: set.repsMin,
		repsMax: set.repsMax,
		targetRpe: set.targetRpe,
		load:
			set.loadValue === null || set.loadKind === 'rpe_based'
				? null
				: { value: set.loadValue, unit: relative ? '%' : (set.loadUnit ?? 'kg') },
		restSeconds: set.restSeconds
	};
}

/** The values Adjust steps, in the order the session lists them; paces in the owner's unit. */
export function adjustValues(
	session: AdjustSource,
	{ distanceUnit }: { distanceUnit: ProfileDistanceUnit }
): AdjustValues {
	if (session.kind === 'strength') {
		const exercises = Object.fromEntries(
			session.exercises.map((e) => [e.lineage, e.sets.map(adjustSet)])
		);
		return { kind: 'strength', exercises };
	}
	if (session.kind === 'other') {
		const { durationMinutes, targetRpe } = session.details;
		return { kind: 'other', durationMinutes, targetRpe };
	}
	const segments = session.segments.map((s, k): AdjustSegment => {
		const { headline } = describeSegment(s, { distanceUnit });
		return {
			position: k + 1,
			label: s.repeats === null ? headline : `${s.repeats} × ${headline}`,
			distanceMetres: s.distanceMetres,
			durationSeconds: s.durationSeconds,
			paceMinSecondsPerKm: s.paceMinSecondsPerKm,
			paceMaxSecondsPerKm: s.paceMaxSecondsPerKm,
			targetRpe: s.targetRpe,
			repeats: s.repeats
		};
	});
	return { kind: 'run', paceUnit: distanceUnit, segments };
}

// ---- Instrument v2: the page's line, rows and Change (v2/08) ----------------------------------

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const timeOf = (timeOfDay: TimeOfDay | null) =>
	timeOfDay === null || timeOfDay === 'varies' ? null : TIME_OF_DAY_LABEL[timeOfDay];

/**
 * The session's day as its line opens: 'Today'; its weekday ('Sunday') within the Monday-to-Sunday
 * week that holds today; otherwise its date in full ('Thursday 12 November').
 */
export function sessionDay(date: IsoDate, today: IsoDate): string {
	if (date === today) return 'Today';
	if (mondayOf(date) === mondayOf(today)) return WEEKDAY_INFO[weekdayOf(date)].label;
	return longDate(date);
}

/** What the session's line reads: a planned session, or its fields. */
export type WhenSession = Pick<
	SessionView,
	'date' | 'timeOfDay' | 'status' | 'movedFrom' | 'estMinutes' | 'source'
> &
	(
		| { kind: 'strength'; exercises: readonly unknown[] }
		| { kind: 'run' }
		| { kind: 'other'; details: Pick<OtherDetails, 'durationMinutes'> }
	);

/** One part of the line under the title; the status part ('moved from Mon') is marked. */
export interface WhenPart {
	text: string;
	status: boolean;
}

/** What the line needs beyond the session: today, a baseline week, and a done workout's length. */
export interface WhenContext {
	today: IsoDate;
	/** The session's week is the baseline week (week 1). */
	baseline: boolean;
	/** The completed workout's length in seconds; null when unknown or not done. */
	seconds: number | null;
}

/**
 * What it is ('five exercises', 'week 1' in a baseline week; nothing for a run or a class) and
 * its length (lengthWords; a class's own length, not the estimate).
 */
function aboutParts(session: WhenSession, baseline: boolean): string[] {
	const n = session.kind === 'strength' ? session.exercises.length : 0;
	const what =
		session.kind !== 'strength'
			? null
			: baseline
				? 'week 1'
				: `${inWords(n)} ${n === 1 ? 'exercise' : 'exercises'}`;
	const estMinutes =
		session.kind === 'other' ? session.details.durationMinutes : session.estMinutes;
	const length = lengthWords({ estMinutes, source: session.source });
	return what === null ? [length] : [what, length];
}

/**
 * The line under the session's title, in parts joined by ' · ' (whenText): its day (sessionDay),
 * its time of day, its status, what it is and its length.
 * - planned: 'Sunday · Morning · five exercises · about 50 min'; 'Today · Evening · 90 min';
 * - moved: 'Saturday · Morning · moved from Mon · week 1 · about 60 min';
 * - done: 'Wednesday · Morning · done in 58 min', or 'done' with no length logged;
 * - skipped: 'Thursday 12 November · skipped', the rest in its 'It was' row (sessionRows).
 */
export function sessionWhen(session: WhenSession, context: WhenContext): WhenPart[] {
	const part = (text: string, status = false): WhenPart => ({ text, status });
	const day = part(sessionDay(session.date, context.today));
	const time = timeOf(session.timeOfDay);
	const timed = time === null ? [] : [part(time)];
	if (session.status === 'skipped') return [day, part('skipped', true)];
	if (session.status === 'completed') {
		const { seconds } = context;
		const done = seconds === null ? 'done' : `done in ${minutesWords(Math.round(seconds / 60))}`;
		return [day, ...timed, part(done, true)];
	}
	const moved = statusWords(session);
	const status = moved ? [part(moved.charAt(0).toLowerCase() + moved.slice(1), true)] : [];
	const about = aboutParts(session, context.baseline).map((text) => part(text));
	return [day, ...timed, ...status, ...about];
}

/** The line's parts as one string: what `when` says. */
export const whenText = (parts: readonly WhenPart[]) => parts.map((p) => p.text).join(' · ');

// ---- An exercise's row and its step in Change ----

/** An exercise in the page's words: its row, and what Change's exercise step says. */
export interface ExerciseWords {
	/** The row: '4 × 5' and its load ('72.5 kg', 'find it', '72%', 'RPE 8'), or none. */
	line: { sets: string; load: string | null; loadQuiet: boolean };
	/** '4 sets of 5 at 72.5 kg', '1 set of 8–12'. */
	summary: string;
	/** Its other prescriptions, the main one's basis, rest, tempo and instruction, then the coach's words. */
	detail: string[];
}

/** What exerciseWords reads beyond the prescriptions: the owner's unit and a baseline week. */
export interface ExerciseWordsOptions extends PrescriptionOptions {
	baseline: boolean;
}

/** The prescription an exercise's row shows: its first working or top set, else its first. */
const mainOf = (sets: readonly SetPrescription[]) =>
	Math.max(
		0,
		sets.findIndex((p) => p.role === 'working' || p.role === 'top')
	);

/**
 * The load column: describe's load when it can be computed; else 'find it' in a baseline week for
 * a set counted in reps (quiet: a timed or distance set has no load to find, so it falls through);
 * a relative load with no estimate yet as its fraction ('72%'); an RPE-set load as its RPE
 * ('RPE 8'); otherwise none.
 */
function loadColumn(p: SetPrescription, options: ExerciseWordsOptions): ExerciseWords['line'] {
	const sets = `${p.sets} × ${prescriptionAmount(p)}`;
	const load = prescribedLoad(p, options);
	if (load !== null) return { sets, load: formatWeight(load, options.unit), loadQuiet: false };
	if (options.baseline && p.seconds === null && p.metres === null) {
		return { sets, load: 'find it', loadQuiet: true };
	}
	const relative = p.loadKind === 'percent_1rm' || p.loadKind === 'from_e1rm';
	if (relative && p.loadValue !== null) {
		return { sets, load: `${cleanFloat(p.loadValue * 100, 1)}%`, loadQuiet: false };
	}
	if (p.loadKind === 'rpe_based' && p.targetRpe !== null) {
		return { sets, load: `RPE ${p.targetRpe}`, loadQuiet: false };
	}
	return { sets, load: null, loadQuiet: false };
}

/** An exercise's row, its summary and its detail lines, in the owner's unit. */
export function exerciseWords(
	exercise: Pick<ExerciseSource, 'sets' | 'instructions' | 'notes'>,
	options: ExerciseWordsOptions
): ExerciseWords {
	const { sets } = exercise;
	const k = mainOf(sets);
	const main = sets[k];
	const coach = [exercise.instructions, exercise.notes].filter((line) => line !== null);
	if (!main)
		return { line: { sets: '', load: null, loadQuiet: false }, summary: '', detail: coach };
	const words = describePrescription(main, options);
	const others = sets.flatMap((p, i) => {
		if (i === k) return [];
		const other = describePrescription(p, options);
		return [
			[SET_ROLE_LABEL[p.role], other.headline, other.load ?? other.basis, other.rest, other.tempo]
				.filter(Boolean)
				.join(' · ')
		];
	});
	const own = [words.basis, words.rest, words.tempo, words.instruction].filter(
		(line) => line !== null
	);
	const count = plural(main.sets, 'set', 'sets');
	return {
		line: loadColumn(main, options),
		// The target RPE is the step's to say: the row has no room for it, and a baseline week's
		// 'find it' is found by it.
		summary: `${count} of ${prescriptionAmount(main)}${words.load ? ` at ${words.load}` : ''}${main.targetRpe !== null ? `, RPE ${main.targetRpe}` : ''}`,
		detail: [...others, ...own, ...coach]
	};
}

// ---- A run's and a class's rows ----

/** One row of a run's or a class's page: 'Distance' / '8 km', with a run part's pace and effort. */
export interface SessionRow {
	label: string;
	value: string;
	/** A repeat group's work part ('6 × 400 m'), set in 600. */
	strong: boolean;
	/** A run part's pace and effort: '3:45 to 4:00 per km · Zone 4 · 160–172 bpm'. */
	detail: string | null;
}

/** What sessionRows reads: a planned session, or its fields. */
export type RowsSession = WhenSession &
	Pick<SessionView, 'intensity' | 'targetRpe'> &
	(
		| { kind: 'strength' }
		| { kind: 'run'; segments: readonly RunSegment[] }
		| { kind: 'other'; details: OtherDetails }
	);

/** What sessionRows needs beyond the session. */
export interface RowsContext {
	baseline: boolean;
	distanceUnit: ProfileDistanceUnit;
	zones: ZoneBands | null;
}

/** A time: whole minutes as '10 min', otherwise a clock ('1:30'). */
const timeWords = (seconds: number) =>
	seconds % 60 === 0 ? `${seconds / 60} min` : formatDuration(seconds);

/** '5:50 to 6:10 per km', or one pace '5:30 per km'; none without a target pace. */
export function paceWords(
	{ paceMinSecondsPerKm: min, paceMaxSecondsPerKm: max }: RunSegment,
	unit: ProfileDistanceUnit
): string | null {
	const clock = (secondsPerKm: number | null) =>
		secondsPerKm === null ? null : formatDuration(convertPace(secondsPerKm, 'km', unit));
	const [fast, slow] = [clock(min), clock(max)];
	if (fast && slow && fast !== slow) return `${fast} to ${slow} per ${unit}`;
	const one = fast ?? slow;
	return one === null ? null : `${one} per ${unit}`;
}

/** A segment's size: '10 min', '400 m', '5 km in 22:30'. */
function sizeOf(s: RunSegment, unit: ProfileDistanceUnit): string {
	return [
		s.distanceMetres === null ? null : distance(s.distanceMetres, unit),
		s.durationSeconds === null ? null : timeWords(s.durationSeconds)
	]
		.filter((part) => part !== null)
		.join(' in ');
}

/** The session's effort: 'Hard · RPE 8'. */
const effortOf = (intensity: SessionIntensity, rpe: number) =>
	`${SESSION_INTENSITY_LABEL[intensity]} · RPE ${rpe}`;

function runRows(
	session: Extract<RowsSession, { kind: 'run' }>,
	{ distanceUnit: unit, zones }: RowsContext
): SessionRow[] {
	const row = (label: string, value: string, strong = false, detail: string | null = null) => ({
		label,
		value,
		strong,
		detail
	});
	const { segments } = session;
	const only = segments.length === 1 && (segments[0]!.repeats ?? 1) <= 1 ? segments[0] : null;
	if (only) {
		const pace = paceWords(only, unit);
		return [
			...(only.distanceMetres === null
				? []
				: [row('Distance', distance(only.distanceMetres, unit))]),
			...(only.durationSeconds === null ? [] : [row('Time', timeWords(only.durationSeconds))]),
			...(pace === null ? [] : [row('Pace', pace)]),
			row('Effort', effortWords(only, zones) ?? SESSION_INTENSITY_LABEL[session.intensity])
		];
	}
	const rows = segments.map((s, i) => {
		const detail = [paceWords(s, unit), effortWords(s, zones)].filter(Boolean).join(' · ') || null;
		const group = s.repeatGroup;
		const repeats = s.repeats ?? 1;
		const first = group === null || segments[i - 1]?.repeatGroup !== group;
		if (group === null || repeats <= 1) {
			return row(RUN_SEGMENT_KIND_LABEL[s.kind], sizeOf(s, unit), false, detail);
		}
		return first
			? row(RUN_SEGMENT_KIND_LABEL[s.kind], `${repeats} × ${sizeOf(s, unit)}`, true, detail)
			: row('Between', sizeOf(s, unit), false, detail);
	});
	return [...rows, row('Effort', effortOf(session.intensity, session.targetRpe))];
}

/**
 * A run's or a class's rows on its page; none for strength, whose exercises are its rows. A
 * skipped session of any kind has one row, 'It was', with its line's other parts.
 * - one run part: Distance, Time, Pace and Effort, each when it has one ('Zone 2 · RPE 3', or the
 *   session's intensity with no effort set);
 * - several: a row per part by its kind ('Warm-up' / '10 min'), a repeat group's first as
 *   '6 × 400 m' and the rest as 'Between', each with its pace and effort under it, then 'Effort' /
 *   'Hard · RPE 8';
 * - a class: 'Effort' / 'Hard · RPE 7', then a row per metric ('Rounds' / '6').
 */
export function sessionRows(session: RowsSession, context: RowsContext): SessionRow[] {
	if (session.status === 'skipped') {
		const time = timeOf(session.timeOfDay);
		const was = [...(time ? [time] : []), ...aboutParts(session, context.baseline)].join(' · ');
		return [{ label: 'It was', value: was, strong: false, detail: null }];
	}
	if (session.kind === 'run') return runRows(session, context);
	if (session.kind === 'strength') return [];
	const { details } = session;
	return [
		{
			label: 'Effort',
			value: effortOf(session.intensity, details.targetRpe ?? session.targetRpe),
			strong: false,
			detail: null
		},
		...details.metrics.map((m) => ({
			label: m.label,
			value: metricValue(m),
			strong: false,
			detail: null
		}))
	];
}

// ---- Change ----

/** What Change calls the session, and the sheets it opens: 'Change Saturday’s run'. */
export interface ChangeWords {
	/** 'Change Saturday’s run', 'Change today’s session'. */
	title: string;
	noun: 'run' | 'class' | 'session';
	/** 'Move the run to'. */
	moveTitle: string;
	/** 'Skip Saturday’s run'. */
	skipTitle: string;
	/**
	 * What Move says when no day of the week is left (v2/08b1): 'The other days have passed or are
	 * full. If you can’t run on Saturday, skip it instead.'
	 */
	noDayLeft: string;
	/** The coach with the question asked for the owner: 'Can we change Saturday’s Long run?'. */
	askHref: string;
}

/** What changeWords reads: a planned session, or its fields. */
export type ChangeSession = Pick<SessionView, 'date' | 'title'> &
	({ kind: 'strength' | 'run' } | { kind: 'other'; details: Pick<OtherDetails, 'kind'> });

/**
 * Change's words for a session that can still change: the noun is 'run' for a run, 'class' for
 * a class, 'session' for anything else; the day is 'today’s' or the weekday's ('Saturday’s').
 * With no day left to move to, a run is one you can't run, anything else one you can't train.
 */
export function changeWords(session: ChangeSession, today: IsoDate): ChangeWords {
	const noun =
		session.kind === 'run'
			? 'run'
			: session.kind === 'other' && session.details.kind === 'class'
				? 'class'
				: 'session';
	const isToday = session.date === today;
	const day = isToday ? 'today' : WEEKDAY_INFO[weekdayOf(session.date)].label;
	const possessive = `${day}’s`;
	const ask = `Can we change ${possessive} ${session.title}?`;
	const cant = `If you can’t ${noun === 'run' ? 'run' : 'train'} ${isToday ? 'today' : `on ${day}`}`;
	return {
		title: `Change ${possessive} ${noun}`,
		noun,
		moveTitle: `Move the ${noun} to`,
		skipTitle: `Skip ${possessive} ${noun}`,
		noDayLeft: `The other days have passed or are full. ${cant}, skip it instead.`,
		askHref: `/coach?ask=${encodeURIComponent(ask)}`
	};
}

// ---- The session's week, beside it at a desk (v2/08c) ----

/** The session's week as its column says it from 1024 px: Train's head, reduced, and its lines. */
export interface SessionWeekView {
	/** The top line: 'Week 3 of 14 · Build'. */
	position: string;
	/** 'This week', 'Last week', 'Next week' or 'Week 9'. */
	title: string;
	/** What is done ('Two of six done', 'Five sessions this week'), or 'Starts Monday 23 November'. */
	status: string;
	/** One line per session, a day off one line of its own, Monday first (weekLines). */
	lines: WeekLine[];
	/** The arrows: Train's week either side ('/train?week=2'), or null at either end. */
	previous: string | null;
	next: string | null;
}

/** What sessionWeek reads of the program: a CurrentProgram fits. */
export interface WeekProgram {
	/** Week 1's Monday. */
	startsOn: IsoDate;
	firstPlannedDay: IsoDate;
	blocks: readonly { endsOn: IsoDate }[];
}

/** What it reads of the session's week: a planned TrainingWeek fits. */
export interface SessionWeekSource {
	startsOn: IsoDate;
	blockName: string;
	days: readonly LineDay[];
}

/**
 * The session's week in Train's words (week-lines.ts), as Train says a planned week
 * (week.server.ts): its number counts the weeks from the program's first Monday, the program runs
 * to its last block's end, and the arrows lead to Train's week either side of it.
 */
export function sessionWeek(
	program: WeekProgram,
	week: SessionWeekSource,
	today: IsoDate
): SessionWeekView {
	const number = daysBetween(program.startsOn, week.startsOn) / 7 + 1;
	const lastDay = program.blocks.reduce((end, b) => (b.endsOn > end ? b.endsOn : end), '');
	const totalWeeks = (daysBetween(program.startsOn, lastDay) + 1) / 7;
	const trainWeek = (n: number) => `/train?week=${n}`;
	return {
		position: weekPosition(number, totalWeeks, week.blockName),
		title: weekTitle(week.startsOn, today, number),
		status: weekStatus(week.days, today, program.firstPlannedDay),
		lines: weekLines(week.days, today),
		previous: number > 1 ? trainWeek(Math.min(number - 1, totalWeeks)) : null,
		next: number < totalWeeks ? trainWeek(number + 1) : null
	};
}
