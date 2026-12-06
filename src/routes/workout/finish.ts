/**
 * Finishing a workout (PRD §7, §9; the M4 plan's finish-workout slice), loaded only with the finish
 * sheet or the completed state, never in a workout route's first render:
 * - openSets: the planned sets still open, which Finish asks about first
 * - the summary's fields (duration from the stopwatch, or the time logged when that is more;
 *   session RPE; notes), as they start and as the finish carries them
 * - finishWorkout: Done. The finish and the stopwatch's pause go through the store in one write
 *   (the engine flushes it); online, it opens the History detail only if the server takes it
 *   within FINISH_SYNC_WAIT_MS of Done, so the detail has the workout and the page never jumps
 *   late. Offline, refused or slow, the page stays on its completed state, the summary at once,
 *   with 'View in History' ('See it in history' on Finished, v2/10g) when the sync confirms.
 * - the summary in words (domain summary.ts's numbers): an e1RM and a PR from one always say
 *   'estimated', because both come from RPE estimates, and an estimate is shown to 0.5 kg or 1 lb
 *   (units.ts roundEstimate), as Progress and the coach show one; nothing here says 'record'.
 * - the strength finish's three facts and its sentence (v2/10g, FinishScreen.svelte): the sets
 *   against the plan, the heaviest set or the new best, the average effort (which the finish
 *   carries as the session RPE, spec Q2), and a new best in one sentence; Finished's line.
 * - a run's and a class's facts and a run's open-segments sentence (v2/13): the distance, the time
 *   and the interval pace or the pace; the class's effort and its first two metrics.
 * Plain .ts with no runes: the store and the clock are given.
 */
import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
import type { NotSaved, WorkoutStore } from '#lib/client/workout/store.ts';
import type { ProfileDistanceUnit } from '#lib/domain/profile/types.ts';
import { OTHER_SESSION_KIND_LABEL } from '#lib/domain/training/vocabulary.ts';
import {
	cleanFloat,
	convertWeight,
	formatDuration,
	formatWeight,
	fromMetres,
	roundEstimate
} from '#lib/domain/units.ts';
import type { WeightUnit } from '#lib/domain/units.ts';
import type { FieldErrors } from '#lib/domain/validation.ts';
import { createMutation } from '#lib/domain/workout/index.ts';
import type { KitUnits, Mutation, WorkoutFields, WorkoutView } from '#lib/domain/workout/index.ts';
import { setFields, type Totals } from '#lib/domain/workout/logging.ts';
import { setTally } from '#lib/domain/workout/selectors.ts';
import { unfinishedSets } from '#lib/domain/workout/substitution.ts';
import { kitBests, summarizeWorkout, workoutDuration } from '#lib/domain/workout/summary.ts';
import type { BestSet, ExerciseResult, Pr, WorkoutSummary } from '#lib/domain/workout/summary.ts';
import { FINISHED_WORDS, numberWord } from '#lib/ui/workout/set-screen-words.ts';
import { distanceText, segmentItems } from './run/run-log.ts';
import { paceWords } from './run/run-screen.ts';
import { metricValue } from './session/session-words.ts';

/** The session RPE chips: 1 to 10. */
export const FINISH_RPE_CHIPS: readonly number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/**
 * How long, from Done, the server has to take the finish for the page to open the History detail
 * by itself: about as long as a navigation still feels like Done's answer. Past it (a slow or
 * lying connection) the page stays on its completed state, the local summary shown at once, which
 * offers 'View in History' once the workout has synced: never a page jump seconds after Done.
 */
export const FINISH_SYNC_WAIT_MS = 300;

/** M3's finishWorkoutSchema: a duration up to a day, notes up to 500 characters. */
export const DURATION_MINUTES = [1, 24 * 60] as const;
export const NOTES_MAX = 500;

/** Units for a view with no kit (a purge took it): the server's defaults. */
const FALLBACK_UNITS: KitUnits = { weight: 'kg', distance: 'km' };

export const unitsOf = (view: WorkoutView): KitUnits => view.kit?.units ?? FALLBACK_UNITS;

/**
 * `view` as the summary reads it. A finish the server refused can hold a session RPE outside
 * 0–10 or a negative duration (another tab's): the summary reads neither, so the page still opens
 * for Fix instead of throwing.
 */
function readable(view: WorkoutView): WorkoutView {
	const { sessionRpe, durationSeconds } = view.workout;
	const workout = {
		...view.workout,
		sessionRpe: sessionRpe !== null && sessionRpe >= 0 && sessionRpe <= 10 ? sessionRpe : null,
		durationSeconds: durationSeconds !== null && durationSeconds >= 0 ? durationSeconds : null
	};
	return { ...view, workout };
}

/** The summary of `view`, against the bests its kit carried, at `now` on this device's clock. */
export function summaryOf(view: WorkoutView, now: number): WorkoutSummary {
	return summarizeWorkout(readable(view), kitBests(view.kit), unitsOf(view), now);
}

/** The planned sets with no row yet, logged or skipped, across every exercise. */
export const openSets = (view: WorkoutView): number =>
	view.slots.reduce((n, slot) => n + unfinishedSets(slot).length, 0);

/**
 * Done's open sets (v2/10g): the planned working sets neither done nor skipped, by setTally's rule
 * (warm-ups and ramps aside), so Done's sentence and its Sets fact add up to the plan.
 */
export function openWorkingSets(view: WorkoutView): number {
	const { planned, done, skipped, extra } = setTally(view);
	return Math.max(0, planned - (done - extra) - skipped);
}

/**
 * What the summary's fields start from: what the workout carries, else the RPE a run or a session
 * was logged with, and the duration as the summary reads it (domain workoutDuration): the
 * stopwatch's, or the time logged inside the workout when that is more. A duration starts at no
 * less than the field's minute, so the summary's Duration line, the field and Done agree.
 */
export function finishValues(view: WorkoutView, now: number): WorkoutFields {
	const { workout, run, other } = view;
	const seconds = workoutDuration(readable(view), now)?.seconds;
	const [least, most] = DURATION_MINUTES;
	return {
		durationSeconds:
			seconds && seconds >= 1 ? Math.min(Math.max(seconds, least * 60), most * 60) : null,
		sessionRpe: workout.sessionRpe ?? run?.rpe ?? other?.rpe ?? null,
		notes: workout.notes
	};
}

/** What the duration field says its figure is from, as finishValues worked it out. */
export const DURATION_HINT = {
	stopwatch: 'From the stopwatch, pauses left out',
	logged: 'From the time you logged'
} as const;

/**
 * Where finishValues' duration at `now` came from, in words: the stopwatch, or the time logged
 * (more than the stopwatch, or with no stopwatch on this device). None for a duration already
 * recorded, which the field shows as it is, or when there is no figure to start from.
 */
export function durationHint(view: WorkoutView, now: number): string | undefined {
	if (finishValues(view, now).durationSeconds === null) return undefined;
	const from = workoutDuration(readable(view), now)?.from;
	return from === 'stopwatch' || from === 'logged' ? DURATION_HINT[from] : undefined;
}

/** What the finish sheet starts from: the fields a refused change carries, over finishValues. */
export function valuesOf(m: Mutation | undefined, view: WorkoutView | null, now: number) {
	const start: WorkoutFields = view
		? finishValues(view, now)
		: { durationSeconds: null, sessionRpe: null, notes: null };
	return m?.type === 'workout.update' || m?.type === 'workout.finish'
		? { ...start, ...m.payload }
		: start;
}

/** The finish sheet as it opens: its fields, and the duration's hint when there is one. */
export interface FinishStart {
	values: WorkoutFields;
	/** durationHint's words, while the field holds the figure they describe; none on Fix's own. */
	hint?: string;
}

/**
 * The finish sheet's start at `now` (valuesOf): no hint when the refused change being fixed, `m`,
 * carries the duration, since the field then shows that and not finishValues' figure.
 */
export function finishStart(
	m: Mutation | undefined,
	view: WorkoutView | null,
	now: number
): FinishStart {
	const values = valuesOf(m, view, now);
	const fixed =
		(m?.type === 'workout.update' || m?.type === 'workout.finish') &&
		m.payload.durationSeconds !== undefined;
	const hint = view && !fixed ? durationHint(view, now) : undefined;
	return hint === undefined ? { values } : { values, hint };
}

/** The whole minutes the duration field shows for `seconds`, at least its least; null for none. */
export const fieldMinutes = (seconds: number | null): number | null =>
	seconds === null ? null : Math.max(DURATION_MINUTES[0], Math.round(seconds / 60));

/**
 * The hint beside the field's `values`: the start's, until an edit changes the minutes the field
 * shows. The field steps whole minutes, so a stopwatch's 3127 s stepped up and back down reads
 * 52 min again, and its hint with it.
 */
export const hintFor = (start: FinishStart, values: WorkoutFields): string | undefined =>
	fieldMinutes(values.durationSeconds) === fieldMinutes(start.values.durationSeconds)
		? start.hint
		: undefined;

/** Notes as stored: trimmed, and null when empty. */
export const noteOf = (text: string | null) => text?.trim() || null;

/** The server's error for one of the fields, from a refused change ('payload.sessionRpe'). */
export const fieldError = (errors: FieldErrors | undefined, field: keyof WorkoutFields) =>
	errors?.[`payload.${field}`] ?? null;

/** Done's finish, under a fresh id, carrying the summary's fields. */
export const finishMutation = (workoutId: string, values: WorkoutFields, at: number) =>
	createMutation('workout.finish', {
		workoutId,
		at: new Date(at).toISOString(),
		payload: { ...values, notes: noteOf(values.notes) }
	});

export interface FinishOptions {
	online?: () => boolean;
	waitMs?: number;
	now?: () => number;
}

/**
 * Settles true once the outbox holds no change of the workout (the server took them all), false
 * when one is parked (refused, or failing past the cap), or after `waitMs`.
 */
export function synced(store: WorkoutStore, workoutId: string, waitMs: number): Promise<boolean> {
	return new Promise((resolve) => {
		let done = false;
		const end = (outcome: boolean) => {
			if (done) return;
			done = true;
			clearTimeout(timer);
			unsubscribe();
			resolve(outcome);
		};
		const check = () =>
			store.outbox().then(
				(entries) => {
					const mine = entries.filter((e) => e.envelope.workoutId === workoutId);
					if (mine.length === 0) end(true);
					else if (mine.some((e) => e.parked)) end(false);
				},
				() => end(false)
			);
		const timer = setTimeout(() => end(false), waitMs);
		const unsubscribe = store.onChange(() => void check());
		void check();
	});
}

/**
 * Done: `finish` and the stopwatch's pause in one write. 'history' once the server has the
 * finished workout within `waitMs` of Done, the write on this device included (online only);
 * 'stay' offline, refused or past the wait, on the completed state; 'not-saved' when this
 * browser refused the write.
 */
export async function finishWorkout(
	store: WorkoutStore,
	finish: Mutation,
	{
		online = () => navigator.onLine,
		waitMs = FINISH_SYNC_WAIT_MS,
		now = Date.now
	}: FinishOptions = {}
): Promise<'history' | 'stay' | 'not-saved'> {
	const { workoutId } = finish;
	const tapped = now();
	const { saved } = store.dispatch(finish, { type: 'stopwatch.pause', workoutId, at: tapped });
	if ((await saved) !== 'saved') return 'not-saved';
	if (!online()) return 'stay';
	const left = waitMs - (now() - tapped);
	if (left <= 0) return 'stay';
	return (await synced(store, workoutId, left)) ? 'history' : 'stay';
}

// ---- In words -------------------------------------------------------------------------------

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** '52 min', '1 h 05 min'. */
export function durationWords(seconds: number): string {
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes} min`;
	return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`;
}

const distanceWords = (metres: number, { distance }: KitUnits) =>
	`${cleanFloat(fromMetres(metres, distance), 2)} ${distance}`;

/** Reps, seconds and metres totals, the non-zero ones: '24 reps', '2:30', '400 m'. */
function totalsWords(totals: Totals): string[] {
	return [
		totals.reps > 0 && count(totals.reps, 'rep'),
		totals.seconds > 0 && formatDuration(totals.seconds),
		totals.metres > 0 && `${cleanFloat(totals.metres, 2)} m`
	].filter((x): x is string => typeof x === 'string');
}

export interface Labelled {
	label: string;
	value: string;
}

export interface ExerciseWords {
	key: string;
	name: string;
	/** '3 sets · 1,500 kg', '3 sets · 2:15', '2 sets · 1 skipped'. */
	done: string;
	/** '100 kg × 5 · Estimated 1RM 116.7 kg', 'First time'; null with no working set. */
	best: string | null;
}

export interface PrWords {
	key: string;
	/** 'New estimated best · Back squat'. */
	title: string;
	/** 'Estimated 1RM 116.7 kg, was 110 kg'. */
	detail: string;
}

export interface SummaryWords {
	stats: Labelled[];
	exercises: ExerciseWords[];
	prs: PrWords[];
}

const PR_TITLE: Record<Pr['kind'], string> = {
	e1rm: 'New estimated best',
	rep_max: 'New best for its reps',
	most_reps: 'Most reps yet'
};

/** An estimated max, already in `unit`, as it is shown: '123.5 kg', never '123.32 kg'. */
export const estimateWords = (value: number, unit: WeightUnit): string =>
	formatWeight(roundEstimate(value, unit), unit);

function prWords(pr: Pr, { weight }: KitUnits): PrWords {
	const amount = (n: number) =>
		pr.kind === 'most_reps'
			? count(n, 'rep')
			: pr.estimated
				? estimateWords(n, weight)
				: formatWeight(n, weight);
	const what =
		pr.kind === 'e1rm' ? 'Estimated 1RM' : pr.reps !== null ? `${count(pr.reps, 'rep')} at` : '';
	return {
		key: `${pr.exerciseId}:${pr.kind}:${pr.reps ?? ''}`,
		title: `${PR_TITLE[pr.kind]} · ${pr.name}`,
		detail: `${what ? `${what} ` : ''}${amount(pr.value)}, was ${amount(pr.previous)}`
	};
}

function exerciseWords(e: ExerciseResult, { weight }: KitUnits): ExerciseWords {
	const amount = e.volume !== null ? [formatWeight(e.volume, weight)] : totalsWords(e.totals);
	const done = [
		count(e.sets.done, 'set'),
		...(e.sets.skipped > 0 ? [`${e.sets.skipped} skipped`] : []),
		...amount
	].join(' · ');
	const { best } = e;
	const set =
		best &&
		(best.weight !== null
			? `${formatWeight(best.weight, best.unit)} × ${best.reps ?? best.seconds ?? best.metres}`
			: best.seconds !== null
				? formatDuration(best.seconds)
				: best.metres !== null
					? `${best.metres} m`
					: count(best.reps ?? 0, 'rep'));
	const e1rm = best?.e1rm && `Estimated 1RM ${estimateWords(best.e1rm.value, weight)}`;
	const parts = [set, e1rm, e.firstTime && 'First time'].filter((x) => typeof x === 'string');
	return { key: e.exerciseId, name: e.name, done, best: parts.join(' · ') || null };
}

/** The summary in words: its stats, each exercise, and the PRs. */
export function summaryWords(summary: WorkoutSummary): SummaryWords {
	const { units, run, other, sets } = summary;
	const stats: [string, string | null][] = [
		['Duration', summary.durationSeconds !== null ? durationWords(summary.durationSeconds) : null],
		[
			'Sets',
			summary.kind === 'strength'
				? `${sets.done} done${sets.skipped > 0 ? ` · ${sets.skipped} skipped` : ''}`
				: null
		],
		['Volume', summary.volume !== null ? formatWeight(summary.volume, units.weight) : null],
		['Distance', run?.distanceMetres != null ? distanceWords(run.distanceMetres, units) : null],
		['Run time', run?.durationSeconds != null ? formatDuration(run.durationSeconds) : null],
		['Pace', run?.pace != null ? `${formatDuration(run.pace)} /${units.distance}` : null],
		['Avg HR', run?.avgHr != null ? `${run.avgHr} bpm` : null],
		[
			other ? OTHER_SESSION_KIND_LABEL[other.kind] : '',
			other ? `${other.durationMinutes} min` : null
		]
	];
	return {
		stats: stats.flatMap(([label, value]) => (value === null ? [] : [{ label, value }])),
		exercises: summary.exercises.map((e) => exerciseWords(e, units)),
		prs: summary.prs.map((pr) => prWords(pr, units))
	};
}

// ---- The strength finish (v2/10g) -----------------------------------------------------------

/**
 * How hard the workout was: the mean of its rated working sets' effort (each set's RPE, asked on
 * the resting screen), rounded half up to a whole number. The finish's Average effort, and the
 * session RPE the finish carries (spec Q2: Paper asks no session question). Null with no set rated.
 */
export function averageEffort(view: WorkoutView): number | null {
	const rated = view.slots
		.flatMap((slot) => slot.sets)
		.filter((set) => !set.isSkipped && !set.isWarmup && set.rpe !== null);
	if (rated.length === 0) return null;
	const mean = rated.reduce((sum, set) => sum + (set.rpe ?? 0), 0) / rated.length;
	return Math.floor(cleanFloat(mean) + 0.5);
}

/** The question a run's Done asks, once (spec 9.2): its answer is the run's effort, 1 to 10. */
export const RUN_EFFORT_LEGEND = 'How hard was the run?';

/**
 * The session RPE Finish carries (spec Q2, 9.3): a strength workout's average effort; a run's the
 * one effort it was asked, and a class's its own. Null for none.
 */
export function finishRpe(view: WorkoutView): number | null {
	const { kind } = view.workout;
	if (kind === 'run') return view.run?.rpe ?? null;
	if (kind === 'other') return view.other?.rpe ?? null;
	return averageEffort(view);
}

/** The kinds of new best, in the order the finish names one (D14). */
const RECORD_ORDER: readonly Pr['kind'][] = ['e1rm', 'rep_max', 'most_reps'];

/** The new best the finish names: the first by e1RM, else by reps at a weight, else most reps. */
export function recordOf(prs: readonly Pr[]): Pr | null {
	for (const kind of RECORD_ORDER) {
		const found = prs.find((pr) => pr.kind === kind);
		if (found) return found;
	}
	return null;
}

/** The heaviest working set a weight was lifted for, compared in kg, shown in its own unit. */
function heaviestSet(view: WorkoutView): { name: string; weight: number; unit: WeightUnit } | null {
	let heaviest: { name: string; weight: number; unit: WeightUnit; kg: number } | null = null;
	for (const set of view.slots.flatMap((slot) => slot.sets)) {
		const exercise = view.exercises[set.exerciseId];
		if (set.isSkipped || set.isWarmup || set.weight === null || set.weight <= 0) continue;
		if (!exercise || setFields(exercise.measure, exercise.loadType).load !== 'weight') continue;
		const kg = convertWeight(set.weight, set.unit, 'kg');
		if (!heaviest || kg > heaviest.kg)
			heaviest = { name: exercise.name, weight: set.weight, unit: set.unit, kg };
	}
	return heaviest && { name: heaviest.name, weight: heaviest.weight, unit: heaviest.unit };
}

/**
 * The finish's facts (9.2), each a label and its value, the rows of Done and Finished:
 * - Sets: '16 of 16', '14 of 16 · 2 skipped', '17 of 16' (no plan: '5');
 * - a new best ('New best, estimated': 'Back squat 128.5 kg', its estimate rounded as Progress
 *   shows one; 'New best for 5 reps'; 'Most reps yet'), ', and one more' for each other; else
 *   Heaviest, the heaviest weight lifted: 'Back squat 102.5 kg'; neither with no weight lifted;
 * - Average effort: '7 of 10', with at least one set rated.
 */
export function finishFacts(view: WorkoutView, summary: WorkoutSummary): Labelled[] {
	const { planned, done, skipped } = setTally(view);
	const facts: Labelled[] = [
		{
			label: 'Sets',
			value: `${planned > 0 ? `${done} of ${planned}` : done}${skipped > 0 ? ` · ${skipped} skipped` : ''}`
		}
	];
	const record = recordOf(summary.prs);
	const heaviest = record ? null : heaviestSet(view);
	if (record) facts.push(recordFact(record, summary.prs.length - 1, summary.units.weight));
	else if (heaviest)
		facts.push({
			label: 'Heaviest',
			value: `${heaviest.name} ${formatWeight(heaviest.weight, heaviest.unit)}`
		});
	const effort = averageEffort(view);
	if (effort !== null) facts.push({ label: 'Average effort', value: `${effort} of 10` });
	return facts;
}

function recordFact(pr: Pr, others: number, unit: WeightUnit): Labelled {
	const more = others > 0 ? `, and ${numberWord(others)} more` : '';
	const [label, amount] =
		pr.kind === 'e1rm'
			? ['New best, estimated', estimateWords(pr.value, unit)]
			: pr.kind === 'rep_max'
				? [`New best for ${count(pr.reps ?? 0, 'rep')}`, formatWeight(pr.value, unit)]
				: ['Most reps yet', String(pr.value)];
	return { label, value: `${pr.name} ${amount}${more}` };
}

/**
 * The catalogue's first words that keep their capital inside a sentence: proper adjectives, names
 * and a brand ('Romanian deadlift', 'Pallof press', 'SkiErg'), as
 * `src/lib/domain/exercises/catalogue` names them.
 */
const PROPER_FIRST_WORDS: ReadonlySet<string> = new Set([
	'Bulgarian',
	'Copenhagen',
	'Cossack',
	'Nordic',
	'Pallof',
	'Romanian',
	'Russian',
	'SkiErg',
	'Smith'
]);

/**
 * A name inside a sentence: 'back squat', where an initialism keeps its capitals ('RDL') and a
 * proper first word its capital ('Romanian deadlift').
 */
const inSentence = (name: string) =>
	/^[A-Z][a-z]/.test(name) && !PROPER_FIRST_WORDS.has(name.split(' ')[0]!)
		? `${name[0]!.toLowerCase()}${name.slice(1)}`
		: name;

const upperFirst = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/**
 * A new best in one sentence (F2), from the set that made it (`best`, the exercise's best set):
 * - by e1RM: '100 kg for five is your best back squat yet, about 115 kg estimated.';
 * - by reps at a weight: '110 kg for five is your heaviest back squat for five yet.';
 * - by most reps: 'Twelve reps of pull-up in one set, your most yet.'
 * Nothing in it says 'record': the e1RM is an estimate.
 */
export function recordSentence(pr: Pr, best: BestSet | null, { weight: unit }: KitUnits): string {
	const name = inSentence(pr.name);
	if (pr.kind === 'most_reps')
		return `${upperFirst(numberWord(pr.value))} reps of ${name} in one set, your most yet.`;
	if (pr.kind === 'rep_max') {
		const reps = numberWord(pr.reps ?? 0);
		return `${formatWeight(pr.value, unit)} for ${reps} is your heaviest ${name} for ${reps} yet.`;
	}
	const estimate = `about ${estimateWords(pr.value, unit)} estimated`;
	return best?.weight != null && best.reps != null
		? `${formatWeight(best.weight, best.unit)} for ${numberWord(best.reps)} is your best ${name} yet, ${estimate}.`
		: `Your best ${name} yet, ${estimate}.`;
}

/** The finish's record sentence for `summary`'s new best, or null with none. */
export function recordLine(summary: WorkoutSummary): string | null {
	const record = recordOf(summary.prs);
	if (!record) return null;
	const exercise = summary.exercises.find((e) => e.exerciseId === record.exerciseId);
	return recordSentence(record, exercise?.best ?? null, summary.units);
}

// ---- A run's and a class's finish (v2/13) ----------------------------------------------------

/**
 * The pace of the intervals the run logged: their time over their distance, in seconds per km;
 * null with no interval logged with both. A run of intervals is judged by them, not by its
 * warm-up and its recoveries, which have a time and no distance.
 */
export function intervalPace(view: WorkoutView): number | null {
	const logged = (view.run?.segments ?? []).filter(
		(s) => s.kind === 'interval' && (s.distanceMetres ?? 0) > 0 && s.durationSeconds !== null
	);
	const metres = logged.reduce((sum, s) => sum + s.distanceMetres!, 0);
	const seconds = logged.reduce((sum, s) => sum + s.durationSeconds!, 0);
	return metres > 0 ? (seconds * 1000) / metres : null;
}

/**
 * A run's facts (9.3), each left out without its value: Distance '5.8 km', Time '38:00', and
 * 'Interval pace' '3:45 per km' when an interval was logged with both, else the run's 'Pace'.
 * Heart rate is not a fact: it stays on the segment and in History.
 */
export function runFacts(view: WorkoutView, unit: ProfileDistanceUnit): Labelled[] {
	const run = view.run;
	const facts: Labelled[] = [];
	if (run?.distanceMetres != null)
		facts.push({ label: 'Distance', value: distanceText(run.distanceMetres, unit) });
	if (run?.durationSeconds != null)
		facts.push({ label: 'Time', value: formatDuration(run.durationSeconds) });
	const interval = intervalPace(view);
	if (interval !== null) facts.push({ label: 'Interval pace', value: paceWords(interval, unit) });
	else if (run?.paceSecondsPerKm != null)
		facts.push({ label: 'Pace', value: paceWords(run.paceSecondsPerKm, unit) });
	return facts;
}

/**
 * A class's facts (9.4): Effort '8 of 10', then the first two of its metrics that have a value,
 * each by its label ('Rounds' '6', 'Sparred' 'Yes').
 */
export function otherFacts(view: WorkoutView): Labelled[] {
	const { other } = view;
	if (!other) return [];
	const facts: Labelled[] =
		other.rpe !== null ? [{ label: 'Effort', value: `${other.rpe} of 10` }] : [];
	const metrics = other.metrics.filter((m) => typeof m.value !== 'string' || m.value.trim() !== '');
	return [...facts, ...metrics.slice(0, 2).map((m) => ({ label: m.label, value: metricValue(m) }))];
}

/** The planned segments of a run with nothing logged at them: what Finishing leaves not done. */
export const openSegments = (view: WorkoutView): number =>
	segmentItems(view).filter((i) => i.target !== null && i.logged === null).length;

/**
 * Done's sentence when Finish comes before the plan is run (9.3): `3 planned segments are still
 * open. Finishing leaves them not done.`
 */
export const openSegmentsLine = (open: number): string =>
	open === 1
		? '1 planned segment is still open. Finishing leaves it not done.'
		: `${open} planned segments are still open. Finishing leaves them not done.`;

/** What Finished (9.3) reads from the page: the sync status and this device's writes. */
export interface FinishedFrom {
	status: OutboxStatus | null | undefined;
	/** What this device could not save (store.ts), each with the rows it touches. */
	notSaved: readonly NotSaved[];
	/** Changes shown and not written here yet, the not-saved ones included. */
	pending: number;
}

/** Finished's line (9.3): which words it says, and Try again's change when one is not saved. */
export type FinishedLine =
	/** A change is still being written here (the finish just tapped): no words yet, the room kept. */
	| { state: 'writing' }
	/** One red line: the finish itself, or another change this device could not save. */
	| { state: 'not-saved'; id: string; words: string }
	/** The server has the workout. */
	| { state: 'synced' }
	/** Saved on this device and waiting: on its way, for a connection, or for a look. */
	| { state: 'saved-here'; words: string };

/**
 * Finished's line for workout `workoutId`. Nothing while a write is in flight, so neither the
 * saved words nor the red line show before IndexedDB answers. A refusal speaks of the finish only
 * when the finish (the change to the workout's own row) is among the changes refused; Try again
 * writes every change still waiting, in order, so it never sends a second finish. Synced once
 * nothing of the workout waits to sync; otherwise saved here, saying why it waits.
 */
export function finishedLine(
	workoutId: string,
	{ status, notSaved, pending }: FinishedFrom,
	online: boolean
): FinishedLine {
	if (pending > notSaved.length) return { state: 'writing' };
	const finish = notSaved.find((entry) => entry.entities.includes(`workout:${workoutId}`));
	const refused = finish ?? notSaved[0];
	if (refused) {
		const words = finish ? FINISHED_WORDS.notSaved : FINISHED_WORDS.changeNotSaved;
		return { state: 'not-saved', id: refused.id, words };
	}
	if (status?.state === 'synced' || (status?.state === 'offline' && status.pending === 0))
		return { state: 'synced' };
	const offline = status ? status.state === 'offline' : !online;
	return {
		state: 'saved-here',
		words:
			status?.state === 'attention'
				? FINISHED_WORDS.attention
				: offline
					? FINISHED_WORDS.offline
					: FINISHED_WORDS.syncing
	};
}
