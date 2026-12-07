/**
 * What workout History (/progress/workouts/[[id]]) renders, in words composed on the server, so
 * they cost the screen no JavaScript: the owner's completed workouts, newest first,
 * WORKOUT_PAGE_SIZE at a time (listWorkouts), and with an id that workout's detail
 * (getWorkoutDetail), beside the list from 1024 px. Kept out of +page.server.ts so integration
 * tests can run it with an unreachable database.
 *
 * - `?before=<id>` is the page after that workout, the cursor a page gives: 'Show older' reads it
 *   without navigating (preloadData). A malformed cursor is the first page.
 * - A malformed or unknown id is the 404 page in the shell. The route has no param matcher, which
 *   would cost every route JavaScript (docs/performance.md).
 * - It fails soft: a read that fails is recorded as a server error (kind 'load') and History shows
 *   its designed error with Retry, inside the shell, instead of the 500 page.
 * - Loads read in the training profile's units, dates and times in its time zone.
 */
import { error, isHttpError } from '@sveltejs/kit';
import type { IsoDate } from '#lib/domain/calendar.ts';
import { localDay } from '#lib/domain/dates.ts';
import { BODY_AREA_LABEL, SEVERITY_INFO } from '#lib/domain/profile/catalog.ts';
import {
	OTHER_SESSION_KIND_LABEL,
	RUN_SEGMENT_KIND_LABEL,
	SUBSTITUTION_REASON_LABEL
} from '#lib/domain/training/vocabulary.ts';
import type { LoadType, Measure } from '#lib/domain/training/vocabulary.ts';
import {
	cleanFloat,
	convertPace,
	formatDuration,
	formatWeight,
	fromMetres,
	roundEstimate
} from '#lib/domain/units.ts';
import { setValues } from '#lib/domain/workout/describe.ts';
import type {
	CanonicalSet,
	CanonicalWorkout,
	KitUnits,
	LoggedSet,
	PainAction
} from '#lib/domain/workout/index.ts';
import { setFields } from '#lib/domain/workout/logging.ts';
import { latestNote } from '#lib/domain/workout/project.ts';
import { expandSegments } from '#lib/domain/workout/run.ts';
import { valuesOf } from '#lib/domain/workout/set-values.ts';
import type { WorkoutSummary } from '#lib/domain/workout/summary.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import { getAthleteProfile } from '#lib/server/services/profile/index.ts';
import type { TrainingDeps } from '#lib/server/services/training/shared.ts';
import {
	getWorkoutDetail,
	listWorkouts,
	type WorkoutDetail,
	type WorkoutListItem
} from '#lib/server/services/workouts/history.ts';
import {
	classRows,
	dayLead,
	durationWords as spokenDuration,
	groupOf,
	happenedRows,
	loadWords,
	plannedOtherWords,
	runSentence,
	setsWords,
	strengthClause,
	strengthSentence,
	whenWords,
	type PlannedOther,
	type WhenInput,
	type WorkoutGroup
} from './past-words.ts';

export interface SetView {
	key: string;
	/** 'Set 2' or 'Warm-up'. */
	label: string;
	/** '100 kg × 5', '0:45'; 'Not done' for a skipped set. */
	value: string;
	rpe: string | null;
	/** Skipped, extra and missed in words: 'Extra set · 2 missed'; null for a plain set. */
	mark: string | null;
}

export interface ExerciseView {
	key: string;
	/** What its history (the exercise-history sheet) is asked for. */
	exerciseId: string;
	name: string;
	/** 'Estimated 1RM · 117.5 kg': the best set's, always an estimate; null where none applies. */
	best: string | null;
	sets: SetView[];
}

/** A labelled value: a stat tile, a metric, a planned exercise and what became of it. */
export interface Labelled {
	label: string;
	value: string;
}

/** A list row (spec v2/16 4.2): what the History list draws of one workout. */
export interface PastListRow {
	id: string;
	/** Its week or month (4.3). */
	group: WorkoutGroup;
	/** 'Today', 'Wed', 'Sat 3'. */
	lead: string;
	title: string;
	/** '58 min', '1 h 02'; null when no duration is known. */
	value: string | null;
	/** The number that matters for its kind: '3 sets', '1.4 km', 'RPE 7'; read to screen readers only. */
	figure: string | null;
}

/** A plain row (PastRows, 3.1): the list's, a session's exercises, segments, facts and What happened. */
export interface PastRow {
	key: string;
	/** The day column (the list only). */
	lead?: string;
	/** Rendered in span.title. */
	name: string;
	/** 0 to 2 value columns. */
	cols: string[];
	/** Rendered as a visually hidden ', ' then span.figure. */
	figure?: string;
	/** A visually hidden tail: ', last times'. */
	hidden?: string;
	/** An <a> row. */
	href?: string;
	/** aria-current="page". */
	current?: boolean;
	/** aria-busy="true". */
	busy?: boolean;
	testid?: string;
	/** data-exercise, data-kind and the like. */
	data?: Record<string, string>;
	/** The owner's note, one line under the row (a session's exercises; v2/11k). */
	note?: string;
}

/** A past session as rows (spec v2/16 5 to 7): what was done, one sentence, every number one tap away. */
export interface WorkoutDetailView {
	id: string;
	kind: 'strength' | 'run' | 'other';
	title: string;
	/** 5.2, 6.2 and 7.2. */
	when: string;
	sentence: string | null;
	/** Strength: one per exercise done, with what its last-times sheet needs. */
	exercises: (PastRow & { exerciseId: string; exerciseName: string })[];
	/** A run's rows, one per segment. */
	segments: PastRow[];
	/** A class's rows. */
	facts: PastRow[];
	/** Record, swap, pain and the plan, one row each. */
	happened: PastRow[];
	notes: string[];
	numbers: {
		summary: 'Every set and number' | 'Every number';
		/** Today's labels, and Started. */
		stats: Labelled[];
		/** Today's, the best estimate rounded. */
		exercises: ExerciseView[];
		prs: string[];
		substitutions: string[];
		pain: { key: string; title: string; note: string | null }[];
		segments: (Labelled & { key: string })[];
		planned: { title: string; lines: (Labelled & { key: string })[] } | null;
	};
	/** The sets Fix can correct, by exercise; null where Fix is not offered (spec v2/16 9). */
	fix: {
		groups: {
			exercise: { name: string; measure: Measure; loadType: LoadType };
			sets: FixSetView[];
		}[];
	} | null;
}

/** One set Fix can correct (spec v2/16 9.2), with its values as logged for the editor. */
export interface FixSetView {
	/** The set's client id: what the fix action names. */
	id: string;
	setIndex: number;
	/** 'Set 2' or 'Warm-up'. */
	label: string;
	/** '100 kg × 5'. */
	what: string;
	/** 'RPE 8'. */
	rpe: string | null;
	values: LoggedSet;
}

export type WorkoutHistoryData =
	| {
			state: 'ready';
			rows: PastListRow[];
			/** The `before` that gives the next page; null on the last. */
			next: string | null;
			/** The first page is empty: nothing has been finished yet. */
			empty: boolean;
			detail: WorkoutDetailView | null;
	  }
	| { state: 'error' };

export interface WorkoutHistoryRequest {
	/** The route's optional [[id]], as given. */
	id: string | undefined;
	/** The ?before cursor, as given. */
	before: string | null;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface WorkoutHistoryDeps extends Pick<TrainingDeps, 'db' | 'now'> {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: TrainingDeps['db'];
}

export interface Context {
	units: KitUnits;
	timeZone: string;
}

const count = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

const distanceWords = (metres: number, { distance }: KitUnits) =>
	`${cleanFloat(fromMetres(metres, distance), 2)} ${distance}`;

/** A pace stored per km, in the owner's unit: '4:00 /km', '6:26 /mi'. */
const paceWords = (perKm: number, { distance }: KitUnits) =>
	`${formatDuration(convertPace(perKm, 'km', distance))} /${distance}`;

/** `words(value)` for a value that is known, else null. */
const known = <T>(value: T | null | undefined, words: (value: T) => string) =>
	value === null || value === undefined ? null : words(value);

/** The number that matters for its kind: '12 sets', '8.02 km', 'RPE 7'; null when unknown. */
function figureOf(item: WorkoutListItem, units: KitUnits): string | null {
	const distance = item.run?.distanceMetres ?? null;
	return item.strength
		? count(item.strength.sets, 'set')
		: distance !== null
			? distanceWords(distance, units)
			: item.sessionRpe !== null
				? `RPE ${item.sessionRpe}`
				: null;
}

const SET_MARKS = (set: CanonicalSet) =>
	[
		set.isSkipped && 'Skipped',
		set.isExtra && 'Extra set',
		set.missedReps > 0 && `${set.missedReps} missed`
	].filter(Boolean) as string[];

const PAIN_ACTION_WORDS: Record<PainAction, string> = {
	stopped: 'Stopped the exercise',
	substituted: 'Switched to a gentler option',
	ended_workout: 'Ended the workout'
};

function timeOf(at: Date, timeZone: string) {
	return new Intl.DateTimeFormat('en-GB', {
		timeZone,
		hour: '2-digit',
		minute: '2-digit',
		hourCycle: 'h23'
	}).format(at);
}

const live = <R extends { deletedAt: string | null }>(rows: R[]) =>
	rows.filter((row) => row.deletedAt === null);

/** An exercise's name in the workout's own catalogue. */
const nameIn = (canonical: CanonicalWorkout) => (id: string) =>
	canonical.exercises[id]?.name ?? 'Exercise';

/** Each slot's sets under the exercise they name, in slot then set order. */
function setGroups(canonical: CanonicalWorkout): [key: string, sets: CanonicalSet[]][] {
	const groups = new Map<string, CanonicalSet[]>();
	const sets = live(canonical.sets).toSorted(
		(a, b) => a.position - b.position || a.setIndex - b.setIndex
	);
	for (const set of sets) {
		const key = `${set.position}:${set.exerciseId}`;
		groups.set(key, [...(groups.get(key) ?? []), set]);
	}
	return [...groups];
}

/** Every exercise done, set by set; `best` words an exercise's best estimated 1RM. */
function exerciseViews(
	canonical: CanonicalWorkout,
	summary: WorkoutSummary,
	best: (e1rm: number) => string
): ExerciseView[] {
	const name = nameIn(canonical);
	return setGroups(canonical).map(([key, group]): ExerciseView => {
		const id = group[0]!.exerciseId;
		const e1rm = summary.exercises.find((e) => e.exerciseId === id)?.best?.e1rm;
		return {
			key,
			exerciseId: id,
			name: name(id),
			best: e1rm ? best(e1rm.value) : null,
			sets: group.map((set) => ({
				key: set.id,
				label: set.isWarmup ? 'Warm-up' : `Set ${set.setIndex}`,
				value: set.isSkipped ? 'Not done' : setValues(set),
				rpe: set.rpe !== null && !set.isSkipped ? `RPE ${set.rpe}` : null,
				mark: SET_MARKS(set).join(' · ') || null
			}))
		};
	});
}

/**
 * The sets Fix offers (spec v2/16 9.2): a strength session's performed sets (not skipped, not
 * deleted), by exercise in slot then set order. Null when it has none, or for a run or a class.
 */
function fixView(canonical: CanonicalWorkout): WorkoutDetailView['fix'] {
	if (canonical.workout.kind !== 'strength') return null;
	const groups = setGroups(canonical).flatMap(([, group]) => {
		const performed = group.filter((set) => !set.isSkipped);
		if (performed.length === 0) return [];
		const id = group[0]!.exerciseId;
		const known = canonical.exercises[id];
		return [
			{
				exercise: {
					name: known?.name ?? 'Exercise',
					measure: known?.measure ?? ('reps' as const),
					loadType: known?.loadType ?? ('none' as const)
				},
				sets: performed.map((set): FixSetView => ({
					id: set.id,
					setIndex: set.setIndex,
					label: set.isWarmup ? 'Warm-up' : `Set ${set.setIndex}`,
					what: setValues(set),
					rpe: set.rpe === null ? null : `RPE ${set.rpe}`,
					values: valuesOf(set)
				}))
			}
		];
	});
	return groups.length === 0 ? null : { groups };
}

/** 'Back squat → Leg press · Equipment busy or missing'. */
const substitutionLines = (canonical: CanonicalWorkout) => {
	const name = nameIn(canonical);
	return live(canonical.substitutions).map(
		(s) =>
			`${name(s.fromExerciseId)} → ${name(s.toExerciseId)} · ${SUBSTITUTION_REASON_LABEL[s.reason]}`
	);
};

const painViews = (canonical: CanonicalWorkout) => {
	const name = nameIn(canonical);
	return live(canonical.pain).map((p) => ({
		key: p.id,
		title: [
			p.exerciseId !== null && name(p.exerciseId),
			p.area && BODY_AREA_LABEL[p.area],
			p.severity && SEVERITY_INFO[p.severity].label,
			PAIN_ACTION_WORDS[p.action]
		]
			.filter(Boolean)
			.join(' · '),
		note: p.note
	}));
};

/** A run's segments, each in one line: '1. Warm-up' and '1 km · 6:00 · 6:00 /km · 150 bpm'. */
const segmentLines = (canonical: CanonicalWorkout, units: KitUnits) =>
	(canonical.run?.segments ?? [])
		.toSorted((a, b) => a.position - b.position)
		.map((s) => ({
			key: s.id,
			label: `${s.position}. ${RUN_SEGMENT_KIND_LABEL[s.kind]}`,
			value:
				[
					s.distanceMetres !== null && distanceWords(s.distanceMetres, units),
					s.durationSeconds !== null && formatDuration(s.durationSeconds),
					s.paceSecondsPerKm !== null && paceWords(s.paceSecondsPerKm, units),
					s.avgHr !== null && `${s.avgHr} bpm`,
					s.rpe !== null && `RPE ${s.rpe}`
				]
					.filter(Boolean)
					.join(' · ') || 'Not recorded'
		}));

/** The workout's, the run's and the class's notes, each once. */
const notesOf = (canonical: CanonicalWorkout) =>
	[
		...new Set(
			[canonical.workout.notes, canonical.run?.notes, canonical.other?.notes].filter(Boolean)
		)
	] as string[];

/**
 * The planned session, exercise by exercise, against what was done. A strength exercise reads
 * `done of {working} sets`: the plan's working sets, a ramp's warm-ups left out, as the working
 * sets done are counted (spec v2/16 5.4; the old detail counted every set the plan listed).
 */
function plannedView(
	detail: WorkoutDetail
): NonNullable<WorkoutDetailView['numbers']['planned']> | null {
	const { workout: canonical, planned } = detail;
	if (!planned) return null;
	const { workout } = canonical;
	const name = nameIn(canonical);
	const strength = planned.exercises.map((e) => {
		const value =
			e.state === 'missed'
				? 'Missed'
				: e.state === 'skipped' || e.state === 'stopped'
					? `${e.state === 'skipped' ? 'Skipped' : 'Stopped'} · ${count(e.done, 'set')} done`
					: e.performedId && e.performedId !== e.exerciseId
						? `Done as ${name(e.performedId)} · ${count(e.done, 'set')}`
						: `${e.done} of ${count(e.working, 'set')}`;
		return { key: `p${e.position}`, label: e.name, value };
	});
	const added = planned.added.map((a) => ({
		key: `a${a.position}`,
		label: name(a.exerciseId),
		value: `Added · ${count(a.done, 'set')}`
	}));
	// A class logged as another type reads 'Done as' that type; a bike swapped in for a run
	// reads 'Done as' its title.
	const session = planned.other
		? [
				{
					key: 'other',
					label: OTHER_SESSION_KIND_LABEL[planned.other.kind],
					value: [
						`${planned.other.durationMinutes} min`,
						planned.other.targetRpe !== null && `RPE ${planned.other.targetRpe}`,
						canonical.other &&
							canonical.other.kind !== planned.other.kind &&
							`Done as ${OTHER_SESSION_KIND_LABEL[canonical.other.kind]}`
					]
						.filter(Boolean)
						.join(' · ')
				}
			]
		: planned.run
			? [
					{
						key: 'run',
						label: 'Run',
						value: [
							count(expandSegments(planned.run.segments).length, 'segment'),
							workout.kind === 'other' && `Done as ${workout.title}`
						]
							.filter(Boolean)
							.join(' · ')
					}
				]
			: [];
	return { title: planned.title, lines: [...strength, ...added, ...session] };
}

const labelled = (rows: [string, string | null][]): Labelled[] =>
	rows.flatMap(([label, value]) => (value === null ? [] : [{ label, value }]));

/** The stats of a workout, a label and its value where it has one (the technical words). */
function statRows({ workout: canonical, summary }: WorkoutDetail): [string, string | null][] {
	const { workout } = canonical;
	const units = summary.units;
	const run = summary.run;
	const other = summary.other;
	return [
		[
			'Duration',
			known(
				summary.durationSeconds ??
					run?.durationSeconds ??
					(other ? other.durationMinutes * 60 : null),
				spokenDuration
			)
		],
		['Working sets', workout.kind === 'strength' ? String(summary.sets.done) : null],
		['Volume', known(summary.volume, (kg) => formatWeight(kg, units.weight))],
		['Distance', known(run?.distanceMetres, (m) => distanceWords(m, units))],
		['Pace', known(run?.pace, (s) => `${formatDuration(s)} /${units.distance}`)],
		['Avg HR', known(run?.avgHr, (hr) => `${hr} bpm`)],
		['Session RPE', known(summary.sessionRpe ?? other?.rpe ?? canonical.run?.rpe, String)],
		// Minutes × RPE from a duration in seconds: a fraction, shown whole as everywhere else.
		['Load', known(summary.sessionLoad, (load) => `${Math.round(load)} AU`)]
	];
}

/**
 * Each personal record, in a line: 'Back squat · Rep max (5 reps) 100 kg, was 95 kg'. An
 * estimated 1RM is said through `estimate` (rounded to the half kilo).
 */
function prLines(summary: WorkoutSummary, estimate: (value: number) => number) {
	const unit = summary.units.weight;
	return summary.prs.map(({ name, label, reps, kind, value, previous }) => {
		const amount = (n: number) =>
			kind === 'most_reps'
				? count(n, 'rep')
				: formatWeight(kind === 'e1rm' ? estimate(n) : n, unit);
		const what = reps !== null ? `${label} (${count(reps, 'rep')})` : label;
		return `${name} · ${what} ${amount(value)}, was ${amount(previous)}`;
	});
}

/**
 * A list row (spec v2/16 4.2): the day word, the title, the length, and the figure that is read
 * out, in the owner's time zone. `today` is the owner's calendar day.
 */
export function pastRow(
	item: WorkoutListItem,
	{ units, timeZone }: Context,
	today: IsoDate
): PastListRow {
	const day = localDay(new Date(item.startedAt), timeZone);
	const group = groupOf(day, today);
	// The list's duration already falls back to the time logged (countedLoad).
	const seconds = item.durationSeconds;
	return {
		id: item.id,
		group,
		lead: dayLead(day, today, group.key),
		title: item.title,
		value: seconds === null ? null : spokenDuration(seconds),
		figure: figureOf(item, units)
	};
}

const PACE_UNIT = { km: 'per km', mi: 'per mile' } as const;

/** What a past session says it was done as, against what the plan asked (7.2). */
function plannedAgainstClass(detail: WorkoutDetail): string | null {
	const { planned, summary } = detail;
	const done = summary.other;
	if (!planned || !done) return null;
	const against: PlannedOther | null = planned.other
		? {
				label: OTHER_SESSION_KIND_LABEL[planned.other.kind],
				minutes: planned.other.durationMinutes,
				kind: planned.other.kind
			}
		: planned.run
			? { label: 'Run', minutes: null, kind: null }
			: null;
	return against && plannedOtherWords(against, { kind: done.kind, minutes: done.durationMinutes });
}

/**
 * A strength session's exercise rows, in slot order: each exercise with sets as the page words
 * them, and each exercise with a note and no set (noted, then never started or left) as a row
 * of its name alone, so every noted exercise shows its note (v2/11k). A note is read as the
 * workout does, by position and the exercise it names (latestNote), never through the sets.
 */
function exerciseRows(
	canonical: CanonicalWorkout,
	name: (id: string) => string
): WorkoutDetailView['exercises'] {
	const { exercises: catalogue, exerciseNotes } = canonical;
	const noteOn = (position: number, exerciseId: string) =>
		latestNote(exerciseNotes, position, exerciseId)?.note ?? undefined;
	const row = (
		key: string,
		position: number,
		id: string,
		group: CanonicalSet[]
	): [position: number, WorkoutDetailView['exercises'][number]] => {
		const exercise: { name: string; measure: Measure; loadType: LoadType } = catalogue[id] ?? {
			name: name(id),
			measure: 'reps',
			loadType: 'none'
		};
		const note = noteOn(position, id);
		return [
			position,
			{
				key,
				exerciseId: id,
				exerciseName: exercise.name,
				name: exercise.name,
				cols:
					group.length === 0
						? []
						: [
								setsWords(group, exercise.measure),
								loadWords(group, setFields(exercise.measure, exercise.loadType))
							],
				hidden: ', last times',
				testid: 'exercise-history-open',
				data: { exercise: id },
				...(note === undefined ? {} : { note })
			}
		];
	};
	const done = setGroups(canonical).map(([key, group]) =>
		row(key, group[0]!.position, group[0]!.exerciseId, group)
	);
	const shown = new Set(done.map(([, r]) => r.key));
	const unperformed = live(exerciseNotes ?? []).flatMap(({ position, exerciseId }) => {
		const key = `${position}:${exerciseId}`;
		if (shown.has(key) || noteOn(position, exerciseId) === undefined) return [];
		shown.add(key);
		return [row(key, position, exerciseId, [])];
	});
	return [...done, ...unperformed].sort(([a], [b]) => a - b).map(([, r]) => r);
}

/**
 * A past session in words (spec v2/16 5 to 7): what was done as rows, one sentence, what
 * happened, the notes, and every number under a disclosure. Units come from the summary; dates
 * and times in the owner's time zone.
 */
export function pastDetail(detail: WorkoutDetail, { timeZone }: Context): WorkoutDetailView {
	const { workout: canonical, summary, planned } = detail;
	const { workout } = canonical;
	const units = summary.units;
	const name = nameIn(canonical);
	const started = new Date(workout.startedAt);
	const day = localDay(started, timeZone);
	const run = summary.run;
	const other = summary.other;
	const kind = workout.kind;
	const seconds =
		summary.durationSeconds ?? run?.durationSeconds ?? (other ? other.durationMinutes * 60 : null);

	const when: WhenInput =
		kind === 'run'
			? {
					kind: 'run',
					distance: run?.distanceMetres == null ? null : distanceWords(run.distanceMetres, units),
					seconds
				}
			: kind === 'other' && other
				? { kind: 'other', minutes: other.durationMinutes, session: other.kind }
				: { kind: 'strength', seconds };

	// The plan, exercise by exercise, as the sentence and its row read it (strength only).
	const plan =
		kind === 'strength' && planned
			? planned.exercises.map((e) => ({
					name: e.name,
					working: e.working,
					done: e.done,
					missed: e.state === 'missed'
				}))
			: null;
	const working = summary.sets.done;

	const exercises = kind === 'strength' ? exerciseRows(canonical, name) : [];

	const happened =
		kind === 'strength'
			? happenedRows({
					unit: units.weight,
					records: summary.prs.map(({ kind, name, value, reps }) => ({ kind, name, value, reps })),
					swaps: live(canonical.substitutions).map((s) => ({
						performed: name(s.toExerciseId),
						planned: name(s.fromExerciseId)
					})),
					pain: live(canonical.pain).map((p) => ({
						exercise: p.exerciseId === null ? null : name(p.exerciseId),
						area: p.area,
						severity: p.severity
					})),
					plan: plan === null ? null : strengthClause({ plan, working })
				}).map(({ key, name, value }): PastRow => ({
					key,
					name,
					cols: [value],
					testid: `happened-${key}`
				}))
			: [];

	const segments =
		kind === 'run'
			? (canonical.run?.segments ?? [])
					.toSorted((a, b) => a.position - b.position)
					.map((s): PastRow => ({
						key: s.id,
						name: RUN_SEGMENT_KIND_LABEL[s.kind],
						cols: [
							s.distanceMetres !== null
								? distanceWords(s.distanceMetres, units)
								: s.durationSeconds !== null
									? formatDuration(s.durationSeconds)
									: '',
							s.paceSecondsPerKm === null
								? ''
								: `${formatDuration(convertPace(s.paceSecondsPerKm, 'km', units.distance))} ${PACE_UNIT[units.distance]}`
						],
						testid: 'workout-segment'
					}))
			: [];

	const facts =
		kind === 'other' && other
			? classRows({
					rpe: other.rpe ?? summary.sessionRpe,
					metrics: other.metrics,
					planned: plannedAgainstClass(detail)
				}).map(({ key, name, value }, i): PastRow => ({
					// A custom session may record two metrics under one key: the row's key stays unique.
					key: `${key}:${i}`,
					name,
					cols: [value],
					testid: 'workout-metric'
				}))
			: [];

	const sentence =
		kind === 'strength'
			? strengthSentence({ plan, working, sessionRpe: summary.sessionRpe })
			: kind === 'run'
				? runSentence({
						logged: canonical.run?.segments.length ?? 0,
						planned: planned?.run ? expandSegments(planned.run.segments).length : null,
						avgHr: run?.avgHr ?? null,
						rpe: summary.sessionRpe ?? canonical.run?.rpe ?? null
					})
				: null;

	const roundedEstimate = (kg: number) => roundEstimate(kg, units.weight);
	return {
		id: workout.id,
		kind,
		title: workout.title,
		when: whenWords(day, when),
		sentence,
		exercises,
		segments,
		facts,
		happened,
		notes: notesOf(canonical),
		numbers: {
			summary: kind === 'strength' ? 'Every set and number' : 'Every number',
			stats: labelled([['Started', timeOf(started, timeZone)], ...statRows(detail)]),
			exercises: exerciseViews(
				canonical,
				summary,
				(e1rm) => `Estimated 1RM · ${formatWeight(roundedEstimate(e1rm), units.weight)}`
			),
			prs: prLines(summary, roundedEstimate),
			substitutions: substitutionLines(canonical),
			pain: painViews(canonical),
			segments: segmentLines(canonical, units),
			planned: plannedView(detail)
		},
		fix: fixView(canonical)
	};
}

export async function loadWorkoutHistory(
	ownerId: string,
	{ id, before, origin }: WorkoutHistoryRequest,
	{ db, errorsDb, now = () => new Date() }: WorkoutHistoryDeps = {}
): Promise<WorkoutHistoryData> {
	if (id !== undefined && !isUuid(id)) error(404, 'Not found');
	try {
		const profile = await getAthleteProfile(ownerId, { db });
		const context: Context = {
			units: { weight: profile.weightUnit, distance: profile.distanceUnit },
			timeZone: profile.timeZone
		};
		const cursor = before !== null && isUuid(before) ? before : undefined;
		const page = await listWorkouts(ownerId, { before: cursor }, { db });
		// The owner's today, which the list's weeks and its day words count from (spec v2/16 4.3).
		const today = localDay(now(), context.timeZone);
		const detail = id === undefined ? null : await getWorkoutDetail(ownerId, id, { db });
		if (id !== undefined && !detail) error(404, 'Not found');
		return {
			state: 'ready',
			rows: page.workouts.map((item) => pastRow(item, context, today)),
			next: page.next,
			empty: cursor === undefined && page.workouts.length === 0,
			detail: detail && pastDetail(detail, context)
		};
	} catch (err) {
		if (isHttpError(err)) throw err;
		await recordServerError(
			{ error: err, kind: 'load', status: 500, ...origin, context: { load: 'workout-history' } },
			{ db: errorsDb }
		);
		return { state: 'error' };
	}
}
