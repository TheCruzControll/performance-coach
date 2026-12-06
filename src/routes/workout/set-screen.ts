/**
 * The set screen's facts, read from the view (v2/10d, spec 4): the set at hand of the exercise on
 * screen, prefilled (prefill.ts's nextSet, as the logger read it), with its label line, its
 * dashes, its numerals and the hint under them, all in set-screen-words.ts's words. Also what
 * Done logs (doneValues). Pure: the view is the one on screen. It loads with the strength view
 * (imported statically, so the first render paints the numerals), never in /workout's initial
 * JavaScript.
 * - The set at hand is the exercise's first planned set not logged or skipped; an exercise added
 *   to the session always has one; once every planned set is done, an extra set when one was asked
 *   for (Add a set), else none (null: the view shows the exercise's state instead).
 * - A set this device could not save (W8) takes the screen until it is saved: its own values, the
 *   one red line in the hint's place, and Try again.
 * - A timed set's Done is Start (v2/10f): its hold's label line and target (8.2).
 * - An exercise with no set at hand (v2/10g, 12): its dashes and counts (exerciseStateOf).
 */
import { NON_WORKING_ROLES } from '#lib/domain/training/metrics.ts';
import { DEFAULT_LOAD_INCREMENT } from '#lib/domain/units.ts';
import { groups } from '#lib/domain/workout/groups.ts';
import type { LoggedSet, SlotView, WorkoutView } from '#lib/domain/workout/index.ts';
import type { SetFields } from '#lib/domain/workout/logging.ts';
import { nextSet, type Prefill } from '#lib/domain/workout/prefill.ts';
import { currentExercise, previousFor } from '#lib/domain/workout/selectors.ts';
import { valuesOf } from '#lib/domain/workout/set-values.ts';
import type { KitSet } from '#lib/domain/workout/types.ts';
import { missingToLog } from '#lib/ui/workout/set-input.ts';
import {
	blankLoadHint,
	dashesName,
	dashesOf,
	findWeightHint,
	historyWords,
	notSavedLine,
	numeralsOf,
	previousDetail,
	setHint,
	setLabel,
	slotStateLine,
	type DashState,
	type Numerals,
	type SetStatus
} from '#lib/ui/workout/set-screen-words.ts';

export interface SetScreenInput {
	/** The exercise on screen (slotOnScreen). */
	slot: SlotView;
	/** What this device could not save: the set ids among it, and why. Null when all is saved. */
	unsaved?: { sets: ReadonlySet<string>; reason: 'quota' | 'other' } | null;
	/** Last time for a substitute or an added exercise (previous.ts): being fetched, or not here. */
	lookup?: 'pending' | 'unavailable';
	/** Add a set asked for an extra set beyond the plan. */
	extra?: boolean;
	/** What N1 kept for a set (its key and values): this set's, when the key is its own. */
	kept?: { key: string; values: LoggedSet } | null;
}

export interface SetScreen {
	/** `position:exerciseId:setIndex`, with `:extra` or `:unsaved`: a new key is a new screen. */
	key: string;
	position: number;
	exerciseId: string;
	setIndex: number;
	/** The heading: the name, with the superset label first (`A2 Plank`). */
	name: string;
	/** The first working set of an exercise with nothing logged: the heading is drawn (W2). */
	first: boolean;
	/** The label line: `Back squat · set 2 of 4`. */
	line: string;
	/** A changed slot's quiet line, or null. */
	state: string | null;
	dashes: DashState[];
	/** The dashes' accessible name: `Sets so far: 1 done, set 2 now, 2 to do`. */
	dashesName: string;
	fields: SetFields;
	/** The values Done logs: the prefill, with what N1 kept for this set. */
	values: LoggedSet;
	increment: number;
	numerals: Numerals;
	/** The hint under the numerals: its words, and every planned set's, whose tallest it keeps. */
	hint: string;
	hints: string[];
	/** The hint reads last time: it opens the exercise's history. */
	history: boolean;
	/** N1's name: `Set 2 of 4`. */
	title: string;
	/** A set beyond the plan, asked for with Add a set: its link is Not now. */
	extra: boolean;
	/** A planned set at hand: What happened? offers Skip this set. */
	planned: boolean;
	/** The planned reps of a reps set, or null: What happened? offers I got fewer reps for it. */
	plannedReps: number | null;
	/** This device could not save the set shown (W8): the red line, and Try again. */
	unsaved: boolean;
	/**
	 * A timed set (W6, 8): Done reads Start and begins a hold against `target` seconds, its block
	 * under the label line `line` (B4: the set's count, never the exercises' as a first set's line
	 * reads). Null for every other set, and for one this device could not save (Try again alone).
	 */
	hold: { line: string; target: number } | null;
}

const SOURCES = new Set(['top_set_today', 'previous_set', 'last_top_set'] as const);
type Source = typeof SOURCES extends Set<infer S> ? S : never;
const isSource = (from: Prefill['loadFrom']): from is Source =>
	from !== null && SOURCES.has(from as Source);

const isWarmUp = (set: KitSet | null | undefined) => !!set && NON_WORKING_ROLES.includes(set.role);

/** A planned set's target, as the hint says it (13). */
function targetOf(set: KitSet | null | undefined) {
	const min = set?.repsMin ?? null;
	const max = set?.repsMax ?? null;
	return {
		rpe: set?.targetRpe ?? null,
		reps: min !== null && max !== null && min !== max ? { min, max } : null
	};
}

/** The superset label of the exercise at `position`, or null. */
function labelOf(view: WorkoutView, position: number): string | null {
	for (const group of groups({ exercises: view.slots }))
		for (const member of group.members) if (member.position === position) return member.label;
	return null;
}

/**
 * What this device could not save, as the set screen reads it (the store's snapshot's notSaved):
 * the sets any such change touches, a set.log's or an edit's alike (an effort picked on the
 * resting screen is an edit), and why; null when everything is saved. A set among them takes the
 * screen until Try again saves it (W8), and nothing else there writes it.
 */
export function unsavedOf(
	notSaved: readonly { entities: readonly string[]; reason: 'quota' | 'storage' }[]
): SetScreenInput['unsaved'] {
	if (notSaved.length === 0) return null;
	return {
		sets: new Set(
			notSaved.flatMap((n) =>
				n.entities.filter((key) => key.startsWith('set:')).map((key) => key.slice(4))
			)
		),
		reason: notSaved.some((n) => n.reason === 'quota') ? 'quota' : 'other'
	};
}

/**
 * The exercise on screen: the device's position (currentExercise), unless a set this device could
 * not save waits; then that set's exercise, the newest such set's, wherever the flow went after it
 * (W8 takes the screen until it is saved).
 */
export function slotOnScreen(
	view: WorkoutView,
	unsaved: SetScreenInput['unsaved'] = null
): SlotView | null {
	if (unsaved) {
		let holding: { slot: SlotView; at: string } | null = null;
		for (const slot of view.slots)
			for (const set of slot.sets)
				if (unsaved.sets.has(set.id) && (!holding || set.performedAt > holding.at))
					holding = { slot, at: set.performedAt };
		if (holding) return holding.slot;
	}
	return currentExercise(view);
}

/**
 * The set screen for the exercise `input.slot` (4): null when it has no set at hand (every planned
 * set done or skipped, or the exercise ended) and no extra set was asked for, and nothing there
 * waits unsaved.
 */
export function setScreenOf(view: WorkoutView, input: SetScreenInput): SetScreen | null {
	const { slot, unsaved = null, lookup, extra: asked = false, kept = null } = input;
	const unit = view.kit?.units.weight ?? 'kg';
	const exercise = view.exercises[slot.exerciseId];
	const name = exercise?.name ?? 'Exercise';
	const label = labelOf(view, slot.position);
	const ended = slot.state === 'skipped' || slot.state === 'stopped';
	const increment = slot.kit?.exercise.increment ?? DEFAULT_LOAD_INCREMENT[unit];
	const prefill = nextSet(
		{
			exerciseId: slot.exerciseId,
			measure: exercise?.measure ?? 'reps',
			loadType: exercise?.loadType ?? 'external',
			attached: view.device.attached[slot.exerciseId]
		},
		slot.sets,
		slot.kit,
		unit
	);
	// A set this device could not save, in this exercise: the newest, shown until it is saved.
	const failed = unsaved
		? [...slot.sets].reverse().find((set) => unsaved.sets.has(set.id))
		: undefined;
	const open = !ended && (prefill.planned !== null || slot.kit === null);
	const extra = !failed && !open && !ended && asked && slot.kit !== null;
	if (!failed && !open && !extra) return null;

	const setIndex = failed?.setIndex ?? prefill.setIndex;
	const kitSet = slot.kit?.sets[setIndex - 1] ?? null;
	const key = `${slot.position}:${slot.exerciseId}:${setIndex}${failed ? ':unsaved' : extra ? ':extra' : ''}`;
	const values = failed ? valuesOf(failed) : kept?.key === key ? kept.values : prefill.values;
	const kind = isWarmUp(kitSet) ? 'warm-up' : slot.kit !== null && !kitSet ? 'extra' : 'working';

	// The working planned sets, in order: the dashes and the count.
	const working = (slot.kit?.sets ?? []).flatMap((set, i) =>
		isWarmUp(set) ? [] : [{ set, setIndex: i + 1 }]
	);
	const statuses = working.map(({ setIndex: index }): SetStatus => {
		const logged = slot.sets.find((set) => set.setIndex === index && !set.isExtra);
		if (!logged || logged === failed) return 'open';
		return logged.isSkipped ? 'skipped' : 'done';
	});
	const dashes = dashesOf(statuses).map((dash) =>
		kind === 'warm-up' && dash === 'now' ? 'todo' : dash
	);
	const at = working.findIndex((w) => w.setIndex === setIndex) + 1;
	const number = slot.kit === null ? setIndex : at;
	const of = slot.kit === null ? null : working.length;
	const first = kind === 'working' && !failed && slot.sets.length === 0;
	const line = setLabel({
		name,
		label,
		kind,
		set: number,
		of,
		first: first ? { exercise: view.slots.indexOf(slot) + 1, exercises: view.slots.length } : null
	});

	const { fields } = prefill;
	const amount = fields.amount;
	const previous = previousFor(view, slot.position);
	const said = { amount, load: fields.load, increment };
	/** A planned set's hint, from the plan and last time: the history line, at its place. */
	const hintFor = (set: KitSet | null, index: number, current: boolean) => {
		const warmUp = isWarmUp(set);
		const target = targetOf(set);
		const shown = current ? values : null;
		const blankWeight = !!shown && fields.load === 'weight' && !((shown.weight ?? 0) > 0);
		if (current && blankWeight && target.rpe !== null && !warmUp)
			return { words: findWeightHint(target.rpe), history: false };
		const place = working.findIndex((w) => w.setIndex === index) + 1 || index;
		const detail = previous && previousDetail(previous.sets, place, said);
		const lastTime =
			detail &&
			historyWords({
				kind: 'previous',
				date: previous.date,
				workoutDate: view.kit?.date ?? null,
				detail
			});
		// The history line, the first that applies (12, 13): an optional load set above nothing says
		// what nothing means (B2; at nothing, the M row already says Bodyweight or No help); then
		// last time, which says more than where the load comes from; then that; then why there is
		// no last time.
		const optional =
			fields.load === 'added'
				? shown?.weight
				: fields.load === 'assistance'
					? shown?.assistance
					: 0;
		const blank =
			(fields.load === 'added' || fields.load === 'assistance') && (optional ?? 0) > 0
				? blankLoadHint(fields.load, optional ?? 0)
				: null;
		const source =
			isSource(prefill.loadFrom) && !failed
				? historyWords({ kind: 'source', from: prefill.loadFrom })
				: null;
		const history = !current
			? lastTime
			: (blank ??
				lastTime ??
				source ??
				(lookup === 'pending'
					? historyWords({ kind: 'checking' })
					: lookup === 'unavailable'
						? historyWords({ kind: 'device' })
						: historyWords({ kind: 'none', blankWeight })));
		const estimated =
			current &&
			!failed &&
			prefill.loadFrom === 'prescribed' &&
			set?.prescribedWeight?.basis === 'estimated';
		return {
			words: setHint({ warmUp, estimated, target, history }),
			// A button to the history only when its words say last time: a warm-up's say only that it
			// does not count (setHint stops there), so it is no button.
			history: current && !warmUp && !!lastTime && history === lastTime
		};
	};
	const here = hintFor(kitSet, setIndex, true);
	const hint = failed ? notSavedLine(unsaved!.reason) : here.words;
	const others = (slot.kit?.sets ?? []).map((set, i) => hintFor(set, i + 1, false).words);

	const plannedReps = amount === 'reps' ? (kitSet?.repsMin ?? kitSet?.repsMax ?? null) : null;
	const hold =
		amount === 'seconds' && !failed
			? {
					line: setLabel({ name, label, kind, set: number, of, first: null }),
					target: values.seconds ?? 0
				}
			: null;
	return {
		key,
		position: slot.position,
		exerciseId: slot.exerciseId,
		setIndex,
		name: `${label ? `${label} ` : ''}${name}`,
		first,
		line,
		state: slotStateLine(slot.state, slot.kit?.exercise.name ?? name),
		dashes,
		dashesName: dashesName(dashes),
		fields,
		values,
		increment,
		numerals: numeralsOf({ amount, load: fields.load, unit: values.unit, increment, values }),
		hint,
		hints: [hint, ...others],
		history: !failed && here.history,
		title:
			kind === 'warm-up'
				? 'Warm-up set'
				: of === null || kind === 'extra'
					? `Set ${setIndex}`
					: `Set ${number} of ${of}`,
		extra: kind === 'extra',
		// A set this device could not save is not at hand: only Try again writes it (W8), so neither
		// Skip this set nor I got fewer reps logs it a second time under a new id.
		planned: !failed && kitSet !== null,
		plannedReps: !failed && plannedReps !== null && plannedReps > 0 ? plannedReps : null,
		unsaved: !!failed,
		hold
	};
}

/** An exercise with no set at hand (v2/10g, spec 12): its dashes, with none at hand, and its counts. */
export interface ExerciseState {
	dashes: DashState[];
	/** The dashes' accessible name: `Sets so far: 2 done, 2 to do`. */
	dashesName: string;
	/** Its working sets logged, and planned. */
	done: number;
	planned: number;
}

/**
 * The exercise state of `slot`, every planned set done or skipped, or the exercise ended (skipped,
 * stopped): one dash per working set as the set screen draws them, an open one to do, never at
 * hand.
 */
export function exerciseStateOf(slot: SlotView): ExerciseState {
	const working = (slot.kit?.sets ?? []).flatMap((set, i) => (isWarmUp(set) ? [] : [i + 1]));
	const statuses = working.map((index): SetStatus => {
		const logged = slot.sets.find((set) => set.setIndex === index && !set.isExtra);
		return !logged ? 'open' : logged.isSkipped ? 'skipped' : 'done';
	});
	const dashes = dashesOf(statuses).map((dash): DashState => (dash === 'now' ? 'todo' : dash));
	return {
		dashes,
		dashesName: dashesName(dashes),
		done: statuses.filter((status) => status === 'done').length,
		planned: working.length
	};
}

/**
 * What Done logs for the set on screen (4.6): its values with no effort (asked after the set) and
 * no missed reps; or the field it still needs (missingToLog), which N1 then asks for: a weighted
 * set with no weight, reps not given yet (drawn as a dash: 0 reps is logged only when given), a
 * time or a distance under its minimum.
 */
export function doneValues(
	screen: Pick<SetScreen, 'fields' | 'values'>
): { values: LoggedSet } | { missing: 'load' | 'amount' } {
	const { fields, values } = screen;
	const missing = missingToLog(fields, values);
	if (missing) return { missing };
	return { values: { ...values, missedReps: 0, rpe: null } };
}
