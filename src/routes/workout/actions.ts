/**
 * The exercise quick actions as mutations (substitution.ts says what each one means): today's
 * swap, a confirmed dislike and Skip exercise, each for the slot at a position of the view on
 * screen. Pure, and loaded with the actions sheet, never before.
 * - A swap or a dislike creates today's substitution under its own client id, from the exercise
 *   the slot performs now to the one chosen.
 * - Skip exercise sends a skipped set for each planned set not done yet (unfinishedSets), each
 *   under its own client id, and moves on to the next exercise with something left to do.
 * - A note on an exercise is one exercise.note, its text trimmed (noteExercise).
 * - This hurts sends the owner's choice with its pain report, the choice first (reportPain).
 * - Add my own exercise, when nothing fits: the new exercise under the device's client id, then
 *   today's swap to it (replaceWithOwn), so its sets log at once, offline too. The form's Save
 *   (saveOwn, v2/11e) makes it, from the picker or a swap, and ownTarget names what it replaces.
 */
import {
	addCustomExercise,
	createExercise,
	customLibraryExercise,
	joinLibrary,
	type Library
} from '#lib/client/workout/library.ts';
import type { WorkoutStore } from '#lib/client/workout/store.ts';
import type { BodyArea, Severity } from '#lib/domain/profile/catalog.ts';
import type { CustomExercise } from '#lib/domain/training/types.ts';
import type {
	KitAlternative,
	LocalAction,
	Mutation,
	MutationOf,
	SlotView,
	WorkoutView
} from '#lib/domain/workout/index.ts';
import { toDo } from '#lib/domain/workout/flow.ts';
import { createMutation } from '#lib/domain/workout/mutations.ts';
import { slotAt } from '#lib/domain/workout/selectors.ts';
import { QUICK_ACTIONS, rankFor, unfinishedSets } from '#lib/domain/workout/substitution.ts';
import type { PainChoice, QuickAction } from '#lib/domain/workout/substitution.ts';
import type { Replaced } from './custom-exercise.ts';

/** The quick actions that pick an alternative first. */
export type SwapAction = Extract<
	QuickAction,
	'machine_unavailable' | 'suggest_alternative' | 'dislike'
>;

function slotOf(view: WorkoutView, position: number): SlotView {
	const slot = slotAt(view, position);
	if (!slot) throw new RangeError(`No exercise at position ${position}`);
	return slot;
}

/**
 * The kit's alternatives an action offers for a slot, in its order (rankFor), leaving out the
 * exercise the slot performs now. An added exercise has none.
 */
export function alternativesFor(slot: SlotView, action: SwapAction): KitAlternative[] {
	const reason = QUICK_ACTIONS[action].reason;
	return rankFor(reason, slot.kit?.alternatives ?? [], slot).filter(
		(a) => a.exercise.id !== slot.exerciseId
	);
}

/** Today's swap at `position` to `toExerciseId`, for Machine unavailable or an alternative. */
export function substitute(
	view: WorkoutView,
	position: number,
	toExerciseId: string,
	action: Exclude<SwapAction, 'dislike'>,
	at: string
): Mutation {
	const { plannedLineage, exerciseId } = slotOf(view, position);
	const payload = {
		position,
		plannedLineage,
		fromExerciseId: exerciseId,
		toExerciseId,
		reason: QUICK_ACTIONS[action].reason
	};
	return createMutation('exercise.substitute', { workoutId: view.workout.id, at, payload });
}

/**
 * The owner's new exercise in place of what `position` performs, for this session only: its
 * exercise.create, then today's swap to it, to send in one dispatch. The swap always counts as
 * an owner's choice, whichever step offered it: Machine unavailable and Dislike record their own
 * reasons (and a dislike's preference) only for an alternative the library lists.
 */
export function replaceWithOwn(
	view: WorkoutView,
	position: number,
	exercise: CustomExercise,
	at: string
): [Mutation, Mutation] {
	const created = createExercise(view.workout.id, exercise, at);
	return [created, substitute(view, position, created.entityId, 'suggest_alternative', at)];
}

/**
 * What the form starts from when it replaces what `position` performs (v2/11e): its name and its
 * movement pattern (the cached library's, else the plan's) and bout; none when no pattern is known.
 */
export function ownTarget(
	view: WorkoutView,
	position: number,
	library: Pick<Library, 'exercises'> | null
): (Replaced & { name: string }) | null {
	const slot = slotAt(view, position);
	if (!slot) return null;
	const listed = library?.exercises.find((e) => e.id === slot.exerciseId);
	const planned = slot.kit?.exercise.id === slot.exerciseId ? slot.kit.exercise : null;
	const pattern = listed?.pattern ?? planned?.pattern;
	const name = view.exercises[slot.exerciseId]?.name ?? 'Exercise';
	return pattern ? { name, pattern, defaultSeconds: listed?.defaultSeconds } : null;
}

/**
 * The form's Save (v2/11e), in one dispatch: with `replacing` (a swap that found nothing fits) the
 * new exercise in place of what that position performs, today only; else (the picker) after the
 * session's last exercise and current. The new exercise joins the cached library too. From the
 * picker there is nothing to add to without a library, which the picker never offers without.
 */
export function saveOwn(
	store: Pick<WorkoutStore, 'dispatch' | 'getLibrary' | 'saveLibrary'>,
	view: WorkoutView,
	exercise: CustomExercise,
	{ library, replacing }: { library: Library | null; replacing: number | null },
	at: string
): void {
	if (replacing === null) {
		if (library) void addCustomExercise(store, view, exercise, library.units, at);
		return;
	}
	const [created, swap] = replaceWithOwn(view, replacing, exercise, at);
	store.dispatch(created, swap);
	if (library) {
		const listed = customLibraryExercise(created.entityId, exercise, library.units);
		void joinLibrary(store, listed).catch(() => {});
	}
}

/** The confirmed dislike of what `position` performs, replaced by `toExerciseId`. */
export function dislike(
	view: WorkoutView,
	position: number,
	toExerciseId: string,
	at: string
): Mutation {
	const { plannedLineage, exerciseId } = slotOf(view, position);
	const payload = {
		position,
		plannedLineage,
		fromExerciseId: exerciseId,
		toExerciseId,
		note: null
	};
	return createMutation('exercise.dislike', { workoutId: view.workout.id, at, payload });
}

/** The longest note, as the exercise.note schema bounds it (actions.test.ts proves they agree). */
export const NOTE_MAX = 500;

/**
 * The owner's note on what `position` performs, as one exercise.note: the text trimmed, null when
 * nothing is left (which clears the note). Stamped `at`, or 1 ms after the slot's latest note
 * where this device's clock is behind it (another device's fast clock must not pin an old note).
 */
export function noteExercise(
	view: WorkoutView,
	position: number,
	note: string,
	at: string
): Mutation {
	const { plannedLineage, exerciseId, notedAt } = slotOf(view, position);
	const stamp = notedAt === null ? at : new Date(Math.max(Date.parse(at), Date.parse(notedAt) + 1));
	return createMutation('exercise.note', {
		workoutId: view.workout.id,
		at: new Date(stamp).toISOString(),
		payload: { position, plannedLineage, exerciseId, note: note.trim() || null }
	});
}

/**
 * The exercise Skip exercise (and Stop, in Something hurts) at `position` goes to: the next one
 * with something to do after it, else the first before it; null when there is none. The pain
 * sheet's sentence names it, so the sentence and the skip agree.
 */
export function nextAfterSkip(view: WorkoutView, position: number): SlotView | null {
	const left = view.slots.filter((s) => s.position !== position && toDo(s) !== null);
	return left.find((s) => s.position > position) ?? left[0] ?? null;
}

/**
 * Skip exercise at `position`: a skipped set for each planned set not done yet, and the move to
 * the next exercise with something to do (nextAfterSkip); none when there is none.
 */
export function skipExercise(
	view: WorkoutView,
	position: number,
	at: string,
	newId: () => string = () => crypto.randomUUID()
): { mutation: Mutation; followUps: LocalAction[] } {
	const slot = slotOf(view, position);
	const sets = unfinishedSets(slot).map((setIndex) => ({ id: newId(), setIndex }));
	const payload = {
		position,
		plannedLineage: slot.plannedLineage,
		exerciseId: slot.exerciseId,
		unit: view.kit?.units.weight ?? 'kg',
		sets
	};
	const mutation = createMutation('exercise.skip', { workoutId: view.workout.id, at, payload });
	const next = nextAfterSkip(view, position);
	const followUps: LocalAction[] = next
		? [{ type: 'goTo', workoutId: view.workout.id, position: next.position }]
		: [];
	return { mutation, followUps };
}

/** What the owner may say about the pain, each optional. */
export interface PainDetails {
	area: BodyArea | null;
	severity: Severity | null;
	note: string | null;
}

/** The details as sent: a blank note is none. */
const sent = (d: PainDetails): PainDetails => ({ ...d, note: d.note?.trim() || null });

/**
 * This hurts at `position`: the pain report, after what the owner chose (a PainChoice), in one
 * dispatch.
 * - Stop this exercise: Skip exercise's skipped sets and its move on, then the report (stopped).
 * - A gentler option: today's swap to it, reason pain, then the report naming the swap.
 * - End the workout here: the report alone (ended_workout); the page then opens the finish.
 * Never a preference or a program change (QUICK_ACTIONS.pain).
 */
export function reportPain(
	view: WorkoutView,
	position: number,
	choice: PainChoice,
	details: PainDetails,
	at: string,
	newId: () => string = () => crypto.randomUUID()
): { mutations: Mutation[]; followUps: LocalAction[] } {
	const { plannedLineage, exerciseId } = slotOf(view, position);
	const stop = choice.action === 'stopped' ? skipExercise(view, position, at, newId) : null;
	const swap =
		choice.action === 'substituted'
			? createMutation('exercise.substitute', {
					workoutId: view.workout.id,
					at,
					payload: {
						position,
						plannedLineage,
						fromExerciseId: exerciseId,
						toExerciseId: choice.option.exercise.id,
						reason: QUICK_ACTIONS.pain.reason
					}
				})
			: null;
	const payload = {
		position,
		plannedLineage,
		exerciseId,
		...sent(details),
		action: choice.action,
		substitutionId: swap?.entityId ?? null
	};
	const report = createMutation('pain.report', { workoutId: view.workout.id, at, payload });
	const first = stop?.mutation ?? swap;
	return { mutations: first ? [first, report] : [report], followUps: stop?.followUps ?? [] };
}

/** Fix: the refused report with corrected details, under its id; what was done stays. */
export function correctedReport(m: MutationOf<'pain.report'>, details: PainDetails): Mutation {
	return { ...m, payload: { ...m.payload, ...sent(details) } };
}
