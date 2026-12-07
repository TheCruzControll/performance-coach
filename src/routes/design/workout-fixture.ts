/**
 * /design → Workout's fixtures: one state of each workout component per entry, in the words the
 * strength view would give them (set-screen-words.ts, set-words.ts, sync-words.ts), so each can
 * be audited and screenshotted on its own. Sets so far's rows are real projections of a small
 * strength kit (a straight exercise, then a superset), replayed as the workout page does.
 */
import type { LoadType, Measure } from '#lib/domain/training/vocabulary.ts';
import type {
	KitExercise,
	KitSet,
	LoggedSet,
	PreviousPerformance,
	StrengthKit,
	WorkoutView
} from '#lib/domain/workout/index.ts';
import { setFields } from '#lib/domain/workout/logging.ts';
import { createMutation, type Mutation } from '#lib/domain/workout/mutations.ts';
import { applyLocal, replay, viewOf } from '#lib/domain/workout/project.ts';
import { strengthTable } from '#lib/domain/workout/reducers/tables.ts';
import { plannedVsLogged } from '#lib/domain/workout/selectors.ts';
import {
	discard,
	queued,
	replaceInPlace,
	tryAgain,
	type OutboxEntry,
	type OutboxStatus
} from '#lib/client/workout/outbox-rules.ts';
import {
	dashesName,
	findWeightHint,
	notSavedLine,
	numeralsOf,
	type DashState
} from '#lib/ui/workout/set-screen-words.ts';
import { setRows, type SetRowWords } from '#lib/ui/workout/set-words.ts';
import type { SetScreen } from '../workout/set-screen.ts';
import type { SyncSheetStore } from '../workout/sync-store.ts';
import type { ExerciseItem, SetsRow } from '../workout/sheet-rows.ts';

/** Every set row state, in the order a session meets them. */
export const SET_ROWS: readonly SetRowWords[] = [
	{ setIndex: 1, state: 'done', text: '100 kg × 5 reps · RPE 8', word: 'Done' },
	{ setIndex: 2, state: 'missed', text: '97.5 kg × 3 reps · RPE 10', word: '2 missed' },
	{ setIndex: 3, state: 'skipped', text: '5 reps · ≈ 97.5 kg', word: 'Skipped' },
	{ setIndex: 4, state: 'current', text: '5 reps · ≈ 97.5 kg', word: 'Now' },
	{ setIndex: 5, state: 'todo', text: '5 reps · ≈ 97.5 kg', word: 'To do' },
	{ setIndex: 6, state: 'extra', text: '80 kg × 8 reps', word: 'Extra set' },
	{ setIndex: 7, state: 'not-saved', text: '80 kg × 8 reps', word: 'Not saved on this device' }
];

/** Every sync pill state, its 'needs attention' included. */
export const SYNC_STATES: readonly OutboxStatus[] = [
	{ state: 'synced' },
	{ state: 'saving', pending: 2 },
	{ state: 'offline', pending: 3 },
	{ state: 'unreachable', waiting: 3 },
	{ state: 'retrying', seconds: 12, pending: 3 },
	{ state: 'attention', count: 2 },
	{ state: 'signed-out', waiting: 4 },
	{ state: 'passkey', waiting: 0 }
];

const set = (values: Partial<LoggedSet>): LoggedSet => ({
	reps: null,
	seconds: null,
	metres: null,
	weight: null,
	assistance: null,
	unit: 'kg',
	rpe: null,
	missedReps: 0,
	isWarmup: false,
	isExtra: false,
	...values
});

/** The session this device holds of the history sheet's exercise, shown offline. */
export const HISTORY_FALLBACK: PreviousPerformance = {
	date: '2026-10-30',
	sets: [set({ reps: 5, weight: 100, rpe: 8 }), set({ reps: 5, weight: 85, rpe: 7 })]
};

export interface SetScreenFixture {
	label: string;
	screen: SetScreen;
}

/** A set screen as the strength view gives it (set-screen.ts), for one kind of set. */
const screenOf = (
	label: string,
	[measure, loadType]: [Measure, LoadType],
	values: Partial<LoggedSet>,
	more: Partial<SetScreen> & Pick<SetScreen, 'line' | 'hint'>
): SetScreenFixture => {
	const fields = setFields(measure, loadType);
	const all = set(values);
	const dashes: DashState[] = more.dashes ?? ['done', 'now', 'todo', 'todo'];
	const numerals = numeralsOf({
		amount: fields.amount,
		load: fields.load,
		unit: 'kg',
		increment: 2.5,
		values: all
	});
	return {
		label,
		screen: {
			key: `design:${label}`,
			position: 1,
			exerciseId: 'design',
			setIndex: 2,
			name: 'Back squat',
			first: false,
			state: null,
			dashes,
			dashesName: dashesName(dashes),
			fields,
			values: all,
			increment: 2.5,
			numerals,
			hints: [more.hint],
			history: false,
			title: 'Set 2 of 4',
			extra: false,
			planned: true,
			plannedReps: all.reps,
			unsaved: false,
			hold: null,
			...more
		}
	};
};

/** The set screen for each kind of set (4.3), its first set, an extra set and one not saved. */
export const SET_SCREENS = {
	barbell: screenOf(
		'Barbell',
		['reps', 'external'],
		{ reps: 5, weight: 102.5 },
		{
			line: 'Back squat · set 2 of 4',
			hint: 'Effort 8 · last week 100 kg × 5',
			hints: ['Effort 8 · last week 100 kg × 5', 'Last week 85 kg × 5'],
			history: true
		}
	),
	first: screenOf(
		'First set',
		['reps', 'external'],
		{ reps: 5, weight: 100 },
		{
			first: true,
			line: 'Exercise 1 of 5 · set 1 of 4',
			title: 'Set 1 of 4',
			dashes: ['now', 'todo', 'todo', 'todo'],
			hint: 'Effort 7 · last week 100 kg × 5',
			history: true
		}
	),
	bodyweight: screenOf(
		'Bodyweight',
		['reps', 'bodyweight'],
		{ reps: 6 },
		{
			name: 'A1 Pull-up',
			line: 'A1 Pull-up · set 2 of 3',
			title: 'Set 2 of 3',
			dashes: ['done', 'now', 'todo'],
			hint: '6–10 reps · last week 6, 6, 5'
		}
	),
	added: screenOf(
		'Added',
		['reps', 'bodyweight'],
		{ reps: 5, weight: 10 },
		{
			name: 'Dip',
			line: 'Dip · set 2 of 3',
			dashes: ['done', 'now', 'todo'],
			hint: 'Leave it at nothing for bodyweight only'
		}
	),
	assisted: screenOf(
		'Assisted',
		['reps', 'assisted'],
		{ reps: 8, assistance: 20 },
		{
			name: 'Assisted pull-up',
			line: 'Assisted pull-up · set 2 of 3',
			dashes: ['done', 'now', 'todo'],
			hint: 'Less help is harder'
		}
	),
	timed: screenOf(
		'Timed',
		['time', 'bodyweight'],
		{ seconds: 45 },
		{
			name: 'A2 Plank',
			line: 'A2 Plank · set 2 of 3',
			dashes: ['done', 'now', 'todo'],
			hint: 'Effort 7 · last week 0:45, 0:45, 0:38',
			plannedReps: null,
			// Its Done is Start, which holds it against its 0:45 (v2/10f).
			hold: { line: 'A2 Plank · set 2 of 3', target: 45 }
		}
	),
	distance: screenOf(
		'Distance',
		['distance', 'external'],
		{ metres: 40, weight: 24 },
		{
			name: 'Farmer’s carry',
			line: 'Farmer’s carry · set 2 of 2',
			dashes: ['done', 'now'],
			hint: 'No earlier sets',
			plannedReps: null
		}
	),
	warmUp: screenOf(
		'Warm-up',
		['reps', 'external'],
		{ reps: 5, weight: 60, isWarmup: true },
		{
			line: 'Back squat · warm-up',
			title: 'Warm-up set',
			dashes: ['todo', 'todo', 'todo', 'todo'],
			hint: 'Warm-ups don’t count toward records'
		}
	),
	noWeight: screenOf(
		'No weight',
		['reps', 'external'],
		{ reps: 10 },
		{
			name: 'Leg press',
			line: 'Leg press · set 1 of 3',
			title: 'Set 1 of 3',
			dashes: ['now', 'todo', 'todo'],
			hint: findWeightHint(7)
		}
	),
	extra: screenOf(
		'Extra set',
		['reps', 'external'],
		{ reps: 5, weight: 97.5, isExtra: true },
		{
			line: 'Back squat · extra set',
			title: 'Set 5',
			dashes: ['done', 'done', 'done', 'done'],
			hint: 'From today’s top set',
			extra: true,
			planned: false
		}
	),
	unsaved: screenOf(
		'Not saved',
		['reps', 'external'],
		{ reps: 5, weight: 100 },
		{
			line: 'Back squat · set 1 of 4',
			dashes: ['now', 'todo', 'todo', 'todo'],
			hint: notSavedLine('quota'),
			unsaved: true,
			// Try again alone writes it: neither Skip this set nor I got fewer reps (W8).
			planned: false,
			plannedReps: null
		}
	)
} satisfies Record<string, SetScreenFixture>;

// ---- A real projection, for Sets so far ------------------------------------------------------

const WORKOUT = '00000000-0000-4000-8000-0000000d0001';
/** An ad-hoc session's: no plan behind it. */
const NO_PLAN = { plannedLineage: null, plannedSessionId: null, programId: null } as const;
const WORKING: Omit<KitSet, 'line'> = {
	role: 'working',
	repsMin: null,
	repsMax: null,
	seconds: null,
	metres: null,
	targetRpe: 7,
	prescribedWeight: null,
	restSeconds: 90,
	instruction: null
};

const PATTERN = {
	romanian_deadlift: 'hinge',
	pull_up: 'vertical_pull',
	plank: 'anti_extension'
} as const;

/** A kit exercise of two sets of one line, no load prescribed. */
const slot = (
	position: number,
	[key, name, measure, loadType]: [
		'romanian_deadlift' | 'pull_up' | 'plank',
		string,
		Measure,
		LoadType
	],
	set: Partial<KitSet> & Pick<KitSet, 'line'>,
	superset: number | null = null
): KitExercise => ({
	position,
	plannedLineage: null,
	superset,
	exercise: {
		id: key,
		key,
		name,
		measure,
		loadType,
		unilateral: false,
		pattern: PATTERN[key],
		tags: [],
		restClass: measure === 'time' ? 'timed' : 'compound',
		increment: 2.5
	},
	sets: [1, 2].map(() => ({ ...WORKING, ...set })),
	instructions: null,
	previous: null,
	bestE1rm: null,
	priorBests: [],
	mostReps: null
});

const SESSION = {
	title: 'Lower body & pull',
	sessionType: 'strength',
	discipline: 'strength',
	...NO_PLAN
} as const;

export const UP_NEXT_KIT: StrengthKit = {
	v: 1,
	kind: 'strength',
	...SESSION,
	date: '2026-11-06',
	versionNumber: null,
	units: { weight: 'kg', distance: 'km' },
	exercises: [
		slot(1, ['romanian_deadlift', 'Romanian deadlift', 'reps', 'external'], {
			repsMin: 8,
			repsMax: 8,
			line: '2 × 8 @ RPE 7'
		}),
		slot(
			2,
			['pull_up', 'Pull-up', 'reps', 'bodyweight'],
			{
				repsMin: 6,
				repsMax: 10,
				targetRpe: 8,
				restSeconds: 0,
				line: '2 × 6–10 @ RPE 8'
			},
			1
		),
		slot(3, ['plank', 'Plank', 'time', 'bodyweight'], { seconds: 45, line: '2 × 0:45 @ RPE 7' }, 1)
	]
};

/** The kit's workout with one set logged at each position given, in order, then at `at`. */
export function upNextView({ logged, at }: { logged: readonly number[]; at: number }): WorkoutView {
	const now = '2026-11-06T18:00:00.000Z';
	const start = createMutation('workout.start', {
		workoutId: WORKOUT,
		entityId: WORKOUT,
		at: now,
		payload: { kind: 'strength', ...SESSION }
	});
	const counts = new Map<number, number>();
	const logs: Mutation[] = logged.map((position) => {
		const { exercise } = UP_NEXT_KIT.exercises[position - 1]!;
		const setIndex = (counts.get(position) ?? 0) + 1;
		counts.set(position, setIndex);
		const time = exercise.measure === 'time';
		const done = set({ reps: time ? null : 8, seconds: time ? 45 : null, rpe: 7 });
		return createMutation('set.log', {
			workoutId: WORKOUT,
			at: now,
			payload: { ...done, position, plannedLineage: null, setIndex, exerciseId: exercise.id }
		});
	});
	const state = replay(strengthTable, {
		workoutId: WORKOUT,
		kit: UP_NEXT_KIT,
		canonical: null,
		pending: [start, ...logs]
	});
	return viewOf(
		strengthTable,
		applyLocal(strengthTable, state, { type: 'goTo', workoutId: WORKOUT, position: at })
	)!;
}

// ---- The set's sheets (v2/10c) -------------------------------------------------------------

/** The set N1 changes and N2 logs with fewer reps: a barbell set, 102.5 kg × 5. */
export const NUMBERS = {
	title: 'Set 2 of 4',
	setKey: '1:back_squat:2',
	fields: setFields('reps', 'external'),
	values: set({ reps: 5, weight: 102.5 }),
	increment: 2.5
};

/** A bodyweight hold, whose numbers log the set at once (nothing was held). */
export const HOLD = {
	title: 'Set 1 of 3',
	setKey: '3:plank:1',
	fields: setFields('time', 'bodyweight'),
	values: set({ seconds: 40 }),
	increment: 2.5
};

/**
 * Sets so far for the kit's Romanian deadlift with `logged` of its two sets done: its rows in the
 * strength view's words, from the real projection, each logged one editable and each with its
 * plate button (a barbell lift).
 */
export function setsSoFar(logged: 1 | 2): SetsRow[] {
	const paired = plannedVsLogged(upNextView({ logged: logged === 1 ? [1] : [1, 1], at: 1 }), 1);
	return setRows(paired).map((row, i) => {
		const set = paired[i]!.logged ?? undefined;
		const label = `Set ${row.setIndex} · Romanian deadlift`;
		return { ...row, set, plates: { target: set?.weight ?? undefined, unit: 'kg', label } };
	});
}

/** All exercises (v2/11d): the kit's session, one set of the superset done and the second of it at hand. */
export const EXERCISE_ITEMS: readonly ExerciseItem[] = [
	{
		position: 1,
		label: null,
		name: 'Romanian deadlift',
		done: 2,
		total: 2,
		state: 'planned',
		scheme: '2 × 8',
		added: false
	},
	{
		position: 2,
		label: 'A1',
		name: 'Pull-up',
		done: 1,
		total: 2,
		state: 'planned',
		scheme: '2 × 6–10',
		added: false,
		set: 'Set 2 of 2'
	},
	{
		position: 3,
		label: 'A2',
		name: 'Plank',
		done: 0,
		total: 2,
		state: 'planned',
		scheme: '2 × 0:45',
		added: false
	}
];

/** The workout behind All exercises' specimen: three sets done, the clock paused at 12:40. */
export function exercisesView(): WorkoutView {
	const view = upNextView({ logged: [1, 1, 2], at: 2 });
	const stopwatch = { startedAt: 0, accumulatedMs: 760_000, runningSince: null };
	return { ...view, device: { ...view.device, stopwatch } };
}

// ---- The sync sheet (v2/12c) ----------------------------------------------------------------

export type SyncSpecimenKind = 'attention' | 'fix' | 'kept' | 'signed-out' | 'passkey';

export interface SyncSpecimen {
	/** In memory: the sheet's own pure rules (outbox-rules.ts) answer Fix, Discard and Try again. */
	store: SyncSheetStore;
	/** The names the sheet's words use; null for the signed-out sheet, which shows none. */
	view: WorkoutView | null;
	/** The status the engine would show for what the store holds now. */
	status(): OutboxStatus;
}

const SYNC_AT = '2026-11-06T18:00:00.000Z';

/** The kit's first exercise, whose sets the specimens log. */
const syncSet = (setIndex: number, over: Partial<LoggedSet> = {}) =>
	createMutation('set.log', {
		workoutId: WORKOUT,
		at: SYNC_AT,
		payload: {
			...set({ reps: 5, weight: 100, ...over }),
			position: 1,
			plannedLineage: null,
			setIndex,
			exerciseId: UP_NEXT_KIT.exercises[0]!.exercise.id
		}
	});

/** The workout with these sets logged, as the strength view projects it: the sheet's names. */
function syncView(logs: readonly Mutation[]): WorkoutView {
	const start = createMutation('workout.start', {
		workoutId: WORKOUT,
		entityId: WORKOUT,
		at: SYNC_AT,
		payload: { kind: 'strength', ...SESSION }
	});
	const state = replay(strengthTable, {
		workoutId: WORKOUT,
		kit: UP_NEXT_KIT,
		canonical: null,
		pending: [start, ...logs]
	});
	return viewOf(
		strengthTable,
		applyLocal(strengthTable, state, { type: 'goTo', workoutId: WORKOUT, position: 1 })
	)!;
}

/** What the engine's status says of these entries (outbox-rules' order, less the network). */
function statusOf(entries: readonly OutboxEntry[]): OutboxStatus {
	const parked = entries.filter((e) => e.parked).length;
	if (parked > 0) return { state: 'attention', count: parked };
	if (entries.length === 0) return { state: 'synced' };
	return { state: 'offline', pending: entries.length };
}

/**
 * One kind of the sync sheet's fixtures, each a fresh outbox so Discard and Fix can be tried again:
 * - attention: a set the server refused (1,001 kg) and one waiting behind nothing;
 * - fix: set 2 refused (1,001 kg) behind set 1, which waits; the panel opens its Fix it (v2/12d);
 * - kept: offline, four changes (two sets, an effort edit of the first, a third set);
 * - signed-out: two changes kept, shown nowhere;
 * - passkey: a recovery session, nothing parked.
 */
export function syncSpecimen(kind: SyncSpecimenKind): SyncSpecimen {
	const first = syncSet(1, kind === 'attention' ? { weight: 1001 } : {});
	const second = syncSet(2, kind === 'fix' ? { weight: 1001 } : {});
	const third = syncSet(3);
	const edit = createMutation('set.edit', {
		workoutId: WORKOUT,
		entityId: first.entityId,
		at: SYNC_AT,
		payload: set({ reps: 5, weight: 100, rpe: 8 })
	});
	const refused = (seq: number, m: Mutation): OutboxEntry => ({
		...queued(seq, m),
		parked: {
			reason: 'refused',
			errors: { 'payload.weight': 'Up to 1000 kg' },
			message: 'The server refused this change.'
		}
	});
	let entries: OutboxEntry[] =
		kind === 'attention'
			? [refused(1, first), queued(2, second)]
			: kind === 'fix'
				? [queued(1, first), refused(2, second)]
				: kind === 'kept'
					? [queued(1, first), queued(2, second), queued(3, edit), queued(4, third)]
					: kind === 'signed-out'
						? [queued(1, first), queued(2, second)]
						: [];
	const listeners = new Set<(change: { type: 'saved'; workoutId: string }) => void>();
	const change = async (next: OutboxEntry[]) => {
		entries = next;
		for (const listener of listeners) listener({ type: 'saved', workoutId: WORKOUT });
	};
	const store: SyncSheetStore = {
		outbox: async () => entries,
		heldEnds: async () => new Set(),
		onChange: (listener) => {
			listeners.add(listener);
			return () => void listeners.delete(listener);
		},
		fix: (seq, envelope) => change(replaceInPlace(entries, seq, envelope)),
		discard: (seq) => change(discard(entries, seq)),
		tryAgain: (seq) => change(tryAgain(entries, seq)),
		dispatch: () => {
			throw new Error('The specimen sends nothing.');
		}
	};
	return {
		store,
		view: kind === 'signed-out' ? null : syncView([first, second, third]),
		status: () =>
			kind === 'signed-out'
				? { state: 'signed-out', waiting: entries.length }
				: kind === 'passkey'
					? { state: 'passkey', waiting: entries.length }
					: statusOf(entries)
	};
}
