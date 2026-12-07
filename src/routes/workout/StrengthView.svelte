<!--
  @component
  The strength workout (PRD §7), one screen at a time (v2/10d, spec 4.1): the device's current
  exercise (its position, so a reload returns to it) shows, as the whole screen,
  1. the resting screen (RestScreen.svelte, v2/10b) while the device holds a rest that the newest
     set done started (resting.ts): how hard that set was (EffortRow, a set.edit of that set), the
     set the rest leads to, and Start next set, which clears it and, when that set is another
     exercise's (an extra set's rest), goes there (restCleared). Its time adds 30 seconds when
     tapped; Pause, Resume and Start the rest again are the clock sheet's rows (ActiveWorkout.resting).
     At zero (feedback.ts, loaded after the first paint): a vibration and a tone as the device's
     settings allow, the screen kept awake during the rest when they ask for it;
  2. else the set at hand (SetScreen.svelte; set-screen.ts reads it from the view, prefilled by
     prefill.ts's nextSet): its numerals, its dashes, its hint and one Done. Done logs it in one tap
     (set-actions.ts, loaded once the first render has painted; a tap before then waits for it, and
     one before the store opens waits for that, each at the time of the tap), and the flow moves on
     by itself (log.ts): the next set, the superset's partner, or once the exercise is done the next
     exercise, with the rest the settings start. A weighted set with no weight opens Changing a
     number on the weight instead, asking for one. A timed set's Done is Start (v2/10f, 8): it
     begins a hold of that set, page state kept for the tab (hold.ts), so a reload resumes it;
     the set screen is the hold then (keyed by its start), the focus on Stop, and Stop logs the
     whole seconds held, as Done logs a set; one within half a second of Start, a double tap's
     second, is no Stop. Its target reached while the page is open, a pulse and the tone as the
     settings allow, and the screen kept awake while it is held when they ask for it, as during a
     rest. Logging, skipping or leaving the set drops its hold, and so does leaving the workout in
     the app, as the navigation starts (a navigation SvelteKit turns into a full load too);
  3. else, once every planned set of every exercise is done or skipped, That was the last set
     (v2/10g, L1): the count ('Sixteen of sixteen sets.'), Finish, which opens Done (the Shell's
     FinishScreen), and Add an exercise. The last Done starts no rest, so it follows that Done at
     once. Going to an exercise from All exercises shows that exercise instead, until another set
     is done;
  4. else the exercise's state (v2/10g, 12, L1's shape): its name, its dashes (Sets so far),
     Skipped or Stopped with how many of its sets were done, or 'All 4 sets done', then Start the
     exercise Up next names, or Finish once nothing is left, and Add a set once its planned sets
     are done. While it has not ended its name is a button to its options, as the label line is.
  Each screen is its own keyed subtree, so a change replaces it and never moves what stays, and
  screen changes are instant (15.2).
  - A set this device could not save says so where the owner looks: the resting screen, when the
    set's rest shows, or the set screen otherwise, in one red line with Try again (W8), which alone
    writes that set: neither Skip this set nor I got fewer reps is offered for it.
  - Done taps the iPhone's haptic in the tap (haptic.ts), before its handlers have loaded too.
  - The set's sheets (v2/10c), each loaded on intent and opened from its place on the screen:
    a numeral opens Changing a number (StepperSheet, N1: Use keeps the numbers for this set only;
    a timed set's Log logs it; Done opens it on a weight or reps not given yet); 'Something went
    differently' opens What happened? (I got fewer reps, N2; Skip this set; Skip this exercise;
    Something hurts, the pain sheet); the dashes open Sets so far (SetsSheet: a logged or
    skipped row opens its editor, SetEditor.svelte, whose Save
    sends a set.edit and whose Delete, confirmed, a set.delete; Add a set the extra set, whose
    link is Not now); the label line the exercise's options (ExerciseActionsSheet: swap, plates,
    Ask the coach, dislike, and, where What happened? is out of reach, Something hurts and Skip
    this exercise); the hint, when it
    reads last time, the exercise's history (ExerciseHistorySheet; offline, the previous session
    this device holds). A chunk that cannot load turns the page to 'App updated'.
  - The clock's sheet (ClockSheet.svelte, in the Shell) gets this view's rows (ActiveWorkout.strength):
    All exercises and Add an exercise (ExercisePicker, over the library cached on this device).
  - All exercises, Add an exercise and Add my own (v2/11d, v2/11e: ExercisesScreen.svelte,
    ExercisePicker.svelte, CustomExerciseSheet.svelte as a screen) are screens in the set's place,
    not sheets: the set's screens stay mounted under them, hidden, so its typed numbers, its rest
    and its hold go on. The top line shows their way back (ActiveWorkout.aside: '‹ Back squat' for
    All exercises, a × named Close for the other two) with no status and no clock. Back and Escape
    return to where the screen was opened from (Add my own to the picker it came from, with its
    search; the picker to All exercises or the set), the focus on the control that opened it; a row
    of All exercises is a goTo (stored with the workout) and the focus lands on the set screen's
    heading. An exercise added, or one of the owner's own made, closes the screen and is the set.
    The page's title is the screen's while it shows.
  - An empty session (v2/11e, D5) says 'No exercises yet' with one Add an exercise.
  - A substitute's or an added exercise's last session is not in the kit: when such a slot is
    current, its previous sets are fetched and attached to the workout (previous.ts, loaded then,
    or with the picker); offline, the hint says 'No earlier sets on this device'.
  - Once a set is logged, a polite status says where the workout went (the partner, or the next
    exercise), as the next set shows: after a rest, when Start next set ends it.
  - Each render keeps the set screen's words on the device (prepaint.ts), so the next load paints
    the set at hand before the app starts (Prepaint.svelte).
-->
<script lang="ts">
	import type {
		ActiveSnapshot,
		ActiveWorkout,
		ChunkLoad
	} from '#lib/client/workout/active.svelte.ts';
	import type { HistoryRequest } from '#lib/client/workout/exercise-history.ts';
	import type * as Feedback from '#lib/client/workout/feedback.ts';
	import { haptic } from '#lib/client/workout/haptic.ts';
	import type { Library } from '#lib/client/workout/library.ts';
	import {
		clearHold,
		heldSeconds,
		HOLD_VIBRATION,
		holdIsOf,
		readHold,
		stopTooSoon,
		writeHold,
		type Hold
	} from '#lib/client/workout/hold.ts';
	import { clearPrepaint, prepaintCard, writePrepaint } from '#lib/client/workout/prepaint.ts';
	import { readWorkoutSettings } from '#lib/client/workout/settings.ts';
	import { toDo } from '#lib/domain/workout/flow.ts';
	import { groups } from '#lib/domain/workout/groups.ts';
	import type { LocalAction, LoggedSet, SlotView } from '#lib/domain/workout/index.ts';
	import type { CanonicalSet } from '#lib/domain/workout/protocol.ts';
	import {
		currentExercise,
		plannedVsLogged,
		previousFor,
		setTally
	} from '#lib/domain/workout/selectors.ts';
	import { REST_STEP_MS } from '#lib/domain/workout/timers.ts';
	import type { PainChoice } from '#lib/domain/workout/substitution.ts';
	import type { CustomExercise } from '#lib/domain/training/types.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import type ExerciseHistorySheet from '#lib/ui/workout/ExerciseHistorySheet.svelte';
	import {
		exerciseStateWords,
		lastSetWords,
		notSavedLine,
		overviewRow
	} from '#lib/ui/workout/set-screen-words.ts';
	import { SET_STATE_WORDS, setRows } from '#lib/ui/workout/set-words.ts';
	import { announcement, upNextWords } from '#lib/ui/workout/up-next-words.ts';
	import { beforeNavigate } from '$app/navigation';
	import { onMount, tick, untrack } from 'svelte';
	import type * as OwnActions from './actions.ts';
	import type { PainDetails } from './actions.ts';
	import type { Replaced } from './custom-exercise.ts';
	import type CustomExerciseSheet from './CustomExerciseSheet.svelte';
	import type ExerciseActionsSheet from './ExerciseActionsSheet.svelte';
	import type ExercisePicker from './ExercisePicker.svelte';
	import type ExercisesScreen from './ExercisesScreen.svelte';
	import { afterPaint } from './lazy.ts';
	import { effortEdit } from './log.ts';
	import type PainSheet from './PainSheet.svelte';
	import type PlateSheet from './PlateSheet.svelte';
	import RestScreen from './RestScreen.svelte';
	import { restCleared, restFeedback, restingOf } from './resting.ts';
	import type * as SetActions from './set-actions.ts';
	import type SetEditor from './SetEditor.svelte';
	import { createSettle, followsTap, type SettleMode } from './settle.ts';
	import SetScreen from './SetScreen.svelte';
	import {
		doneValues,
		exerciseStateOf,
		setScreenOf,
		slotOnScreen,
		unsavedOf,
		type SetScreen as SetScreenFacts
	} from './set-screen.ts';
	import type SetsSheet from './SetsSheet.svelte';
	import type { ExerciseItem, PlatesRequest, SetsRow } from './sheet-rows.ts';
	import type StepperSheet from './StepperSheet.svelte';
	import type WhatHappenedSheet from './WhatHappenedSheet.svelte';

	interface Props {
		snapshot: ActiveSnapshot;
		/** The page's chunk loader, for the set's handlers and sheets. */
		load: ChunkLoad;
		active: ActiveWorkout;
	}

	let { snapshot, load, active }: Props = $props();
	const view = $derived(snapshot.view);
	const unit = $derived(view.kit?.units.weight ?? 'kg');

	/** What this device could not save: the sets among it, and why (the store's snapshot). */
	const unsaved = $derived(unsavedOf(snapshot.notSaved));

	const labels = $derived(
		new Map(
			groups({ exercises: view.slots }).flatMap((group) =>
				group.members.map((member) => [member.position, member.label] as const)
			)
		)
	);

	// The projection names every exercise a slot performs, the kit's and the canonical rows'.
	const nameOf = (exerciseId: string) => view.exercises[exerciseId]?.name ?? 'Exercise';

	// All exercises: each exercise's planned sets and how many are logged or skipped (extra sets
	// never count), what became of it, its plan's scheme, and the set at hand on the current one.
	// Read only while the screen shows.
	const items = $derived(
		view.slots.map((slot): ExerciseItem => {
			const total = slot.kit?.sets.length || slot.sets.length;
			return {
				position: slot.position,
				label: labels.get(slot.position),
				name: nameOf(slot.exerciseId),
				done: Math.min(total, slot.sets.filter((set) => !set.isExtra).length),
				total,
				state: slot.state,
				scheme: slot.kit ? overviewRow(slot.kit, null).sets : '',
				added: slot.kit === null,
				set: screen?.position === slot.position ? screen.title : undefined
			};
		})
	);

	// Last time for a substitute or an added exercise (previous.ts): being fetched, or unavailable.
	let lookups = $state<Record<string, 'pending' | 'unavailable'>>({});

	/**
	 * The exercise on screen: the device's position, or, while a set this device could not save
	 * waits, that set's exercise (W8 takes the screen until it is saved, slotOnScreen).
	 */
	const slot = $derived(slotOnScreen(view, unsaved));
	const ended = $derived(slot?.state === 'skipped' || slot?.state === 'stopped');

	/** Add a set: the exercise (`position:exerciseId`) an extra set was asked for in, until logged. */
	let adding = $state<string | null>(null);
	/** What Changing a number kept for a set: that set's alone, by its key. */
	let kept = $state.raw<{ key: string; values: LoggedSet } | null>(null);

	const screen = $derived.by(() => {
		if (!slot) return null;
		const lookup =
			view.device.attached[slot.exerciseId] === undefined ? lookups[slot.exerciseId] : undefined;
		const extra = adding === `${slot.position}:${slot.exerciseId}`;
		return setScreenOf(view, { slot, unsaved, lookup, extra, kept });
	});

	/** Sets so far's rows: what each set asked for or did, and the set it edits. */
	const rows = $derived.by((): SetsRow[] => {
		if (!slot) return [];
		// A substitute never shows the planned exercise's load: its own comes from its own sets.
		const planned = slot.kit?.exercise.id === slot.exerciseId;
		const paired = plannedVsLogged(view, slot.position).map((pair) =>
			planned || !pair.planned
				? pair
				: { ...pair, planned: { ...pair.planned, prescribedWeight: null } }
		);
		// A set not logged, or not saved here, has nothing to edit.
		return setRows(paired, ended).map((row, i) => {
			const set = paired[i]!.logged;
			return set && unsaved?.sets.has(set.id)
				? { ...row, state: 'not-saved' as const, word: SET_STATE_WORDS['not-saved'] }
				: { ...row, set: set ?? undefined };
		});
	});
	/** Every planned set done or skipped, the exercise not ended: Add a set. */
	const adds = $derived(
		!!slot?.kit && !ended && !rows.some((row) => row.state === 'current') && !screen?.extra
	);

	// ---- The rest ---------------------------------------------------------------------------

	const rest = $derived(view.device.rest);
	/**
	 * The resting screen, when the rest is the one a set's Done started and a set comes after it
	 * (resting.ts): then it is the whole screen. A set not saved meanwhile says so on it.
	 */
	const resting = $derived(restingOf(view, rest));

	// The clock sheet's rest rows (ClockSheet.svelte, in the Shell) follow the rest that is running.
	$effect(() => {
		active.resting = resting?.rest ?? null;
	});
	onMount(() => () => (active.resting = null));

	// ---- The hold of a timed set (8.2) ---------------------------------------------------------

	/** The hold this tab keeps (hold.ts), read in the first render: a reload resumes it. */
	let hold = $state.raw<Hold | null>(readHold());
	/**
	 * The hold of the set on screen: this tab's, while that set is the timed set it is of. Another
	 * workout's, exercise's or set's is none, and so is one while a rest takes the screen.
	 */
	const holding = $derived(
		hold && screen?.hold && !resting && holdIsOf(hold, view.workout.id, screen) ? hold : null
	);
	// The set logged, skipped or left (another set, exercise or screen): its hold goes.
	$effect(() => {
		if (hold && !holding) {
			hold = null;
			clearHold();
		}
	});
	// The workout left in the app (Minimise, the coach from the pain sheet) leaves the set too: its
	// hold goes as the navigation starts (8.2), so one SvelteKit turns into a full page load on the
	// way (a new deploy found as the next page loads) drops it as well: that page unloads with no
	// teardown. A reload or a closed tab unloads the page (willUnload), and the tab keeps the hold
	// for the next load; so does a navigation within the workout pages. Nothing on /workout cancels
	// a navigation, so none started here is one the owner stays for.
	beforeNavigate(({ willUnload, to }) => {
		if (!willUnload && !/^\/workout(\/|$)/.test(to?.url.pathname ?? '')) clearHold();
	});

	// ---- That was the last set (L1, 9.1) ---------------------------------------------------------

	/** The newest set done or skipped, by its time: That was the last set follows it. */
	const newest = $derived.by(() => {
		let found: { id: string; at: string } | null = null;
		for (const set of view.slots.flatMap((s) => s.sets))
			if (!found || set.performedAt > found.at) found = { id: set.id, at: set.performedAt };
		return found?.id ?? null;
	});
	/**
	 * The newest set when the owner last went to an exercise (All exercises, Start the next one):
	 * that exercise shows, not That was the last set, until another set is done.
	 */
	let chosen = $state<string | null>(null);
	/** No set at hand, every planned set of every exercise done or skipped, and no rest held. */
	const last = $derived(
		!resting &&
			!screen &&
			!!slot &&
			newest !== null &&
			newest !== chosen &&
			view.slots.every((s) => toDo(s) === null)
	);

	/** Which screen shows, keyed: a new key is a new subtree (4.1). */
	const screenKey = $derived(
		resting
			? `rest:${resting.rest.startedAt}`
			: holding
				? `hold:${holding.startedAt}`
				: screen
					? `set:${screen.key}`
					: last
						? 'last'
						: slot
							? `ended:${slot.position}`
							: 'empty'
	);

	// The set screen kept for the next load to paint before the app starts (prepaint.ts), written
	// again from each render: the store drops it on every change. Only a workout in progress with
	// every change written here (none pending), and no set this device could not save on screen:
	// any other would not be there after a reload. With a rest shown, the next load restores the
	// resting screen: none is painted (data-rest). So with a set held: its clock is the app's too.
	$effect(() => {
		if (
			screen &&
			!screen.unsaved &&
			snapshot.pending === 0 &&
			view.workout.status === 'in_progress'
		) {
			writePrepaint({
				workoutId: view.workout.id,
				rest: resting !== null || holding !== null,
				card: prepaintCard(screen)
			});
		} else {
			clearPrepaint();
		}
	});

	// ---- The set's handlers (set-actions.ts), loaded once the first render has painted --------

	let actions = $state.raw<typeof SetActions | null>(null);
	let actionsLoaded: Promise<typeof SetActions | null> | null = null;
	const loadActions = () =>
		(actionsLoaded ??= load(() => import('./set-actions.ts')).then((module) => {
			if (module) {
				actions = module;
				module.ready();
			}
			return module;
		}));
	/** A Done tapped before the handlers loaded, by its set: once, however often it is tapped. */
	let waiting = $state<string | null>(null);

	onMount(() => {
		if (import.meta.env.SSR) return;
		// The logger kept its space here before v2/10d: Done is in the first render now.
		try {
			localStorage.removeItem('pc:workout-logger-space:v1');
		} catch {
			// Storage refused: nothing kept to drop.
		}
		afterPaint(() => void loadActions());
	});

	/** Runs `run` with the handlers: at once once loaded, else as they arrive. */
	function withActions(run: (actions: typeof SetActions) => void) {
		if (actions) return run(actions);
		void loadActions().then((module) => module && run(module));
	}

	const focusOn = (selector: string) => document.querySelector<HTMLElement>(selector)?.focus();

	/**
	 * Logs the set on screen with `values`, at the time of the tap, through the store (Done, a
	 * timed set's Log, I got fewer reps's Log). By keyboard, the focus follows to the next screen's
	 * first control: Start next set when a rest began, else the next Done, or after the last set
	 * its Finish; an extra set's, to Add a set.
	 */
	function logSet(set: SetScreenFacts, values: LoggedSet, event: MouseEvent) {
		// A set this device could not save is written by Try again alone (W8), never logged again.
		if (set.unsaved) return;
		const tapped = event.timeStamp;
		const at = new Date().toISOString();
		// Done by keyboard (focused from the keys, then Enter or Space), read at the tap.
		const keyboard =
			document.activeElement?.matches('[data-testid="complete-set"]:focus-visible') ?? false;
		const place = { position: set.position, setIndex: set.setIndex };
		const key = `set:${set.position}:${set.exerciseId}:${set.setIndex}`;
		const run = (handlers: typeof SetActions) =>
			active.write((store) => {
				handlers.logAtHand(store, view, place, values, at, tapped);
				if (set.extra) adding = null;
				if (!keyboard && !set.extra) return;
				void tick().then(() => {
					// A rest began: the resting screen's Start next set, rather than the page.
					const next = document.querySelector<HTMLElement>('[data-testid="start-next"]');
					if (next) {
						if (keyboard) next.focus();
						return;
					}
					// An extra set closes: Add a set, for another; else the next set's Done, or the
					// last set's Finish.
					if (set.extra) focusOn('[data-testid="add-set"], [data-testid="up-next-finish"]');
					else focusOn('[data-testid="complete-set"], [data-testid="up-next-finish"]');
				});
			}, key);
		if (actions) {
			run(actions);
			buzz();
			return;
		}
		if (waiting === key) return;
		waiting = key;
		// The haptic now, in the tap: the set is written once its handlers arrive.
		buzz();
		void loadActions().then((module) => {
			waiting = null;
			if (module) run(module);
		});
	}

	/** The iPhone's haptic (4.6), in the tap's user activation, which iOS needs for it. */
	function buzz() {
		if (readWorkoutSettings().vibration) haptic();
	}

	/**
	 * Done: the set logged as shown; a timed set's Start begins its hold, and Stop logs it with the
	 * whole seconds held to the tap (8.2). A Stop within half a second of Start is the second tap of
	 * a double tap on Start, which lands on Stop in its place: the hold goes on (hold.ts).
	 */
	function done(event: MouseEvent) {
		const set = screen;
		if (!set) return;
		if (set.unsaved) return retry();
		const result = doneValues(set);
		if ('missing' in result) return openNumbers(result.missing, event, result.missing);
		if (holding) {
			const at = Date.now();
			if (stopTooSoon(holding.startedAt, at)) return;
			const seconds = heldSeconds(holding.startedAt, at);
			return logSet(set, { ...result.values, seconds }, event);
		}
		if (set.hold) return startHold(set);
		logSet(set, result.values, event);
	}

	/**
	 * Start (8.1): the timed set on screen is held from the tap, kept for the tab, so a reload
	 * resumes it. Nothing is written: no device action, no mutation. The keyed screen replaces
	 * Start's button, so the focus follows to Stop in its place, for the next key or the screen
	 * reader's next tap: with its ring when the keys brought it, else none (focusVisible, where the
	 * browser takes it) and no scroll.
	 */
	function startHold(set: SetScreenFacts) {
		const keyboard =
			document.activeElement?.matches('[data-testid="complete-set"]:focus-visible') ?? false;
		const { position, exerciseId, setIndex } = set;
		hold = { workoutId: view.workout.id, position, exerciseId, setIndex, startedAt: Date.now() };
		writeHold(hold);
		const options = keyboard ? undefined : { focusVisible: false, preventScroll: true };
		void tick().then(() =>
			document.querySelector<HTMLElement>('[data-testid="complete-set"]')?.focus(options)
		);
	}

	const retry = () =>
		active.write(async (store) => {
			for (const { id } of snapshot.notSaved) await store.retry(id);
		});

	/** Not now: the extra set is not wanted after all. */
	async function notNow() {
		adding = null;
		await tick();
		focusOn('[data-testid="add-set"]');
	}

	/** Add a set (Sets so far, the exercise's state): an extra set beyond the plan. */
	async function addSet() {
		if (!slot) return;
		adding = `${slot.position}:${slot.exerciseId}`;
		await tick();
		focusOn('[data-testid="complete-set"]');
	}

	function skipThisSet() {
		const set = screen;
		if (!set || !set.planned) return;
		const at = new Date().toISOString();
		const place = { position: set.position, setIndex: set.setIndex };
		const key = `set:${set.position}:${set.exerciseId}:${set.setIndex}`;
		withActions((handlers) =>
			active.write((store) => handlers.skipAtHand(store, view, place, set.values.unit, at), key)
		);
	}

	async function skipThisExercise() {
		const position = slot?.position;
		if (position === undefined) return;
		const at = new Date().toISOString();
		const module = await load(() => import('./actions.ts'));
		if (!module) return;
		active.write((store) => {
			const { mutation, followUps } = module.skipExercise(view, position, at);
			store.dispatch(mutation, ...followUps);
		});
	}

	/**
	 * Makes the exercise at `position` current (All exercises, Start the next exercise): it shows,
	 * even once every set is done (not That was the last set, until another set is).
	 */
	function goTo(position: number) {
		adding = null;
		chosen = newest;
		if (position === slot?.position) return;
		const workoutId = view.workout.id;
		active.write((store) => store.dispatch({ type: 'goTo', workoutId, position }));
	}

	// ---- The set's sheets, each fetched on its first intent -----------------------------------

	/** Safari never focuses a tapped button: a sheet returns focus to what has it. */
	const focusTapped = (event: MouseEvent) => (event.currentTarget as HTMLElement).focus();

	// Changing a number (N1) and I got fewer reps (N2).
	let Stepper = $state.raw<typeof StepperSheet | null>(null);
	let stepping = $state(false);
	let stepper = $state.raw<{
		mode: 'numbers' | 'fewer';
		focus?: 'load' | 'amount';
		error?: 'load' | 'amount' | null;
	}>({ mode: 'numbers' });
	const prefetchStepper = () =>
		void load(() => import('./StepperSheet.svelte')).then((module) => {
			if (module) Stepper = module.default;
		});
	function openNumbers(
		field: 'load' | 'amount',
		event: MouseEvent,
		error: 'load' | 'amount' | null = null
	) {
		focusTapped(event);
		prefetchStepper();
		stepper = { mode: 'numbers', focus: field, error };
		stepping = true;
	}
	function openFewer(event: MouseEvent) {
		focusTapped(event);
		prefetchStepper();
		stepper = { mode: 'fewer' };
		stepping = true;
	}

	// What happened? (M1), and the pain sheet over it.
	let Happened = $state.raw<typeof WhatHappenedSheet | null>(null);
	let happening = $state(false);
	function openHappened(event: MouseEvent) {
		focusTapped(event);
		void load(() => import('./WhatHappenedSheet.svelte')).then((module) => {
			if (module) Happened = module.default;
		});
		happening = true;
	}
	let Pain = $state.raw<typeof PainSheet | null>(null);
	let hurting = $state(false);
	/** The exercise that hurts, as it was when the row was tapped. */
	let hurtAt = $state<number | null>(null);
	function openPain() {
		hurtAt = slot?.position ?? null;
		void load(() => import('./PainSheet.svelte')).then((module) => {
			if (module) [Pain, hurting] = [module.default, true];
		});
	}
	async function report(choice: PainChoice, details: PainDetails) {
		const position = hurtAt;
		if (position === null) return;
		const at = new Date().toISOString();
		const module = await load(() => import('./actions.ts'));
		if (!module) return;
		active.write((store) => {
			const { mutations, followUps } = module.reportPain(view, position, choice, details, at);
			const [first, ...rest] = mutations;
			if (first) store.dispatch(first, ...rest, ...followUps);
		});
		happening = false;
		// The exercise sheet unmounts with no motion of its own to settle: its pain row is gone when
		// the pain sheet has closed, so the focus has nowhere to return to. Stop moves on to the next
		// exercise (or leaves the exercise's own state), and the focus follows to its heading, once
		// no dialog holds the page.
		acting = null;
		if (choice.action === 'ended_workout') active.finishing = true;
		else void focusWhenFree(setHeading);
	}

	// Sets so far (M2), its editor and its plate calculator over it.
	let Sets = $state.raw<typeof SetsSheet | null>(null);
	let listing = $state(false);
	function openSets(event: MouseEvent) {
		focusTapped(event);
		void load(() => import('./SetsSheet.svelte')).then((module) => {
			if (module) Sets = module.default;
		});
		listing = true;
	}
	let Editor = $state.raw<typeof SetEditor | null>(null);
	/** The set being edited, as it was when its row was tapped; a new object per tap. */
	let editing = $state.raw<{ set: CanonicalSet } | null>(null);
	const prefetchEditor = () =>
		void load(() => import('./SetEditor.svelte')).then((module) => {
			if (module) Editor = module.default;
		});
	function edit(set: CanonicalSet) {
		prefetchEditor();
		editing = { set };
	}
	let Plates = $state.raw<typeof PlateSheet | null>(null);
	let weighing = $state.raw<PlatesRequest | null>(null);
	const prefetchPlates = () =>
		void load(() => import('./PlateSheet.svelte')).then((module) => {
			if (module) Plates = module.default;
		});
	function weigh(request: PlatesRequest) {
		prefetchPlates();
		weighing = { ...request };
	}

	// The exercise's options: fetched on the label line's first intent, opened on each tap.
	let Actions = $state.raw<typeof ExerciseActionsSheet | null>(null);
	let acting = $state.raw<{
		position: number;
		plates: PlatesRequest | false;
		more: boolean;
	} | null>(null);
	const prefetchOptions = () =>
		void load(() => import('./ExerciseActionsSheet.svelte')).then((module) => {
			if (module) Actions = module.default;
		});
	/**
	 * C5's plates row, for an exercise loaded with a bar or plates: the calculator at the set at
	 * hand's weight (the numerals' own), and with no weight yet there, "Plates for this bar" (spec
	 * 8.1, D14). With no set at hand, at the heaviest weight this exercise's own logged working sets
	 * show, in the owner's unit (the top set, the one that is loaded last): never the planned
	 * exercise's after a swap, and never a warm-up's, a skipped set's or another unit's.
	 */
	function platesOf(current: SlotView): PlatesRequest | false {
		if (view.exercises[current.exerciseId]?.loadType !== 'external') return false;
		const label = nameOf(current.exerciseId);
		const shown = screen?.values;
		if (shown) {
			const weight = shown.weight ?? 0;
			return { target: weight > 0 ? weight : undefined, unit: shown.unit, label };
		}
		const heaviest = current.sets.reduce<(typeof current.sets)[number] | null>(
			(top, set) =>
				set.exerciseId === current.exerciseId &&
				!set.isSkipped &&
				!set.isWarmup &&
				set.unit === unit &&
				(set.weight ?? 0) > (top?.weight ?? 0)
					? set
					: top,
			null
		);
		return { target: heaviest?.weight ?? undefined, unit, label };
	}
	function openOptions(event: MouseEvent) {
		if (!slot) return;
		focusTapped(event);
		prefetchOptions();
		// With no set screen, or an extra set, What happened? is out of reach (the set's link says
		// Not now): the sheet has Something hurts and Skip this exercise itself. An exercise added
		// to the session, and a set this device could not save, have What happened? and so no rows.
		acting = { position: slot.position, plates: platesOf(slot), more: !screen || screen.extra };
	}

	// The exercise's history: fetched on the hint's first intent, opened on each tap.
	let History = $state.raw<typeof ExerciseHistorySheet | null>(null);
	let viewing = $state.raw<HistoryRequest | null>(null);
	const prefetchHistory = () =>
		void load(() => import('#lib/ui/workout/ExerciseHistorySheet.svelte')).then((module) => {
			if (module) History = module.default;
		});
	function openHistory(event: MouseEvent) {
		const current: SlotView | null = slot;
		if (!current) return;
		focusTapped(event);
		prefetchHistory();
		const fallback = previousFor(view, current.position);
		const known = view.exercises[current.exerciseId];
		viewing = {
			exerciseId: current.exerciseId,
			name: nameOf(current.exerciseId),
			fallback,
			exercise: known && { measure: known.measure, loadType: known.loadType }
		};
	}

	// ---- Screens in the set's place: All exercises, Add an exercise, Add my own (v2/11d, v2/11e) ---

	type Aside = 'exercises' | 'add' | 'own';
	let Exercises = $state.raw<typeof ExercisesScreen | null>(null);
	let Picker = $state.raw<typeof ExercisePicker | null>(null);
	let Custom = $state.raw<typeof CustomExerciseSheet | null>(null);
	/** The screen in the set's place, once its chunk has loaded; null shows the set. */
	let aside = $state<Aside | null>(null);
	const asideShown = $derived(
		(aside === 'exercises' && Exercises !== null) ||
			(aside === 'add' && Picker !== null && active.store !== null) ||
			(aside === 'own' && Custom !== null)
	);
	/** The set's screens' headings, which a goTo lands on. */
	const SET_HEADING = '[data-testid="set-name"], #last-title';

	/**
	 * Focuses what `find` names once it is there and no dialog holds the page: the clock's sheet
	 * keeps its modal dialog through its closing motion, which leaves the page inert and the focus
	 * where the dialog drops it. Each frame until it has landed, for about a second.
	 */
	async function focusWhenFree(find: () => HTMLElement | null) {
		await tick();
		// A second, by the clock: the set's screens are inert for 400 ms after the aside closes, and
		// a count of frames runs out sooner on a 120 Hz or faster screen.
		const until = performance.now() + 1000;
		while (performance.now() < until) {
			const target = find();
			if (target && !document.querySelector('dialog[open]')) {
				target.focus({ preventScroll: true });
				if (document.activeElement === target) return;
			}
			await new Promise(requestAnimationFrame);
		}
	}

	/**
	 * Waits until no modal dialog holds the page (at most a second): a sheet that opened a screen
	 * (the clock's Add an exercise, a swap's Add my own) keeps its dialog through its closing motion,
	 * and the page under it is inert, so a screen drawn at once would take no typing and no focus.
	 */
	async function dialogsClosed() {
		const until = performance.now() + 1000;
		while (document.querySelector('dialog[open]') && performance.now() < until)
			await new Promise(requestAnimationFrame);
	}

	const byId = (id: string) => () => document.getElementById(id);
	const byTestId = (id: string) => () =>
		document.querySelector<HTMLElement>(`[data-testid="${id}"]`);
	/** The set screen's heading, which a goTo or a new exercise lands on. */
	const setHeading = () =>
		document.querySelector<HTMLElement>(SET_HEADING) ?? document.getElementById('main');

	async function openExercises() {
		const module = await load(() => import('./ExercisesScreen.svelte'));
		if (!module) return;
		Exercises = module.default;
		aside = 'exercises';
		void focusWhenFree(byId('exercises-title'));
	}

	/**
	 * The set's screens take no touch for a double tap's interval after one is drawn in another's
	 * place (settle.ts): the second click of a double tap on a row, the way back, Done, Start next
	 * set or an effort would land on what the new screen drew under the finger, and log a set or
	 * pick an effort nobody chose. (The old sheet's modal dialog held the page through its closing
	 * motion.) A fresh tap's window blocks the pointer alone: focus and keys never wait for it. The
	 * aside's close holds the screens `inert`, as v2/11d drew it, and focusWhenFree retries.
	 */
	let settling = $state<SettleMode | null>(null);
	const settle = createSettle((mode) => (settling = mode));
	onMount(() => () => settle.stop());

	/**
	 * When the last pointerdown came (performance.now()): only a screen swapped in just after a tap
	 * opens a window. A swap no tap caused (another device's change, a refusal turning Done into Try
	 * again, a sync) has no finger under it. Not state: nothing is drawn from it.
	 */
	let lastPointerDown: number | null = null;

	/**
	 * What is drawn in the screens' place, by the screen's kind and set, not the rest's clock: a
	 * rest's +30 s once it is over moves its start, and is no new screen. A new value is a new
	 * screen under the finger.
	 */
	const drawn = $derived(
		resting ? `rest:${resting.set.id}${unsaved ? ':unsaved' : ''}` : screenKey
	);
	let drawnBefore: string | null = null;
	// Before the screen is drawn, so the window opens with it: Done, Start next set and Add a set
	// (each a new screen, a rest or another set's), and Try again saving (the same button, then
	// another action), when a tap just came. Not the first screen, drawn before any tap.
	$effect.pre(() => {
		const now = drawn;
		const before = drawnBefore;
		drawnBefore = now;
		if (before !== null && before !== now && followsTap(lastPointerDown, performance.now()))
			settle.start();
	});

	/** Where Add an exercise was asked from: what Back returns to, and where the focus goes. */
	type AddFrom = 'clock' | 'exercises' | 'empty' | 'last';
	let addFrom: AddFrom = 'clock';
	/** The control each opener of the picker gets the focus back on. */
	const ADD_OPENER: Record<AddFrom, string> = {
		clock: 'workout-clock',
		exercises: 'exercise-list-add',
		empty: 'add-first-exercise',
		last: 'add-exercise'
	};

	/** Add my own, while its screen shows. */
	interface Own {
		/** What the name starts as: the search that found nothing. */
		name: string;
		/** Where Back returns to: the picker it came from, or the set (a swap's Add my own). */
		from: 'add' | 'set';
		/** The exercise at this position is replaced, for this session (C6, C7): its swap follows. */
		replacing: { position: number } | null;
		/** What it replaces, for the form's defaults and its Use it instead. */
		replaced: (Replaced & { name: string }) | null;
		/** The cached library, for the name check and to join it. */
		library: Library | null;
	}
	let owning = $state.raw<Own | null>(null);
	/** The code that makes the exercise, loaded with the form so Save is one synchronous dispatch. */
	let ownCode: typeof OwnActions | null = null;

	/** The screen leaves for the set at once: the aside closes, and `focus` is where the focus goes. */
	function leaveAside(focus: () => HTMLElement | null) {
		aside = null;
		owning = null;
		settle.start('inert');
		void focusWhenFree(focus);
	}

	/** Back from the top line's × or way back, or Escape: to where the screen was opened from. */
	function closeAside() {
		if (aside === null) return;
		if (aside === 'own' && owning?.from === 'add') {
			aside = 'add';
			owning = null;
			void focusWhenFree(byTestId('picker-add-own'));
		} else if (aside === 'add' && addFrom === 'exercises') {
			aside = 'exercises';
			void focusWhenFree(byTestId(ADD_OPENER.exercises));
		} else {
			const opener =
				aside === 'own' ? 'exercise-line' : ADD_OPENER[aside === 'add' ? addFrom : 'clock'];
			leaveAside(byTestId(opener));
		}
	}

	/** A row of All exercises: that exercise is the set, the focus on its heading. */
	function goToExercise(position: number) {
		if (aside === null) return;
		leaveAside(setHeading);
		goTo(position);
	}

	// The top line's way back while a screen shows (the Shell draws it, with no status or clock).
	$effect(() => {
		if (!asideShown) return;
		active.aside =
			aside === 'exercises'
				? {
						mark: 'back',
						label: slot ? nameOf(slot.exerciseId) : 'Workout',
						'data-testid': 'exercises-back',
						onback: closeAside
					}
				: { mark: 'close', label: 'Close', 'data-testid': 'screen-close', onback: closeAside };
		return () => (active.aside = null);
	});

	// The page's title is the screen's while it shows. Not a <title> element: Svelte never puts a
	// page's title back, and the workout's own must come back.
	const ASIDE_TITLE = {
		exercises: 'All exercises',
		add: 'Add an exercise',
		own: 'Your own exercise'
	} as const;
	$effect(() => {
		if (!asideShown || aside === null) return;
		const before = document.title;
		document.title = `${ASIDE_TITLE[aside]} · Performance Coach`;
		return () => (document.title = before);
	});

	/** Escape goes back, unless a dialog is open (it is Escape's) or something has handled the key. */
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !asideShown || event.defaultPrevented) return;
		if (!document.querySelector('dialog[open]')) closeAside();
	}

	// Add an exercise: the picker, fetched on a button's first intent, mounted afresh on each tap. The
	// exercise picked is current at once and asks for its last session (lookUp), so previous.ts
	// comes with the picker: a session with no lookup yet (an empty one) adds offline too.
	function prefetchPicker() {
		void load(() => import('./ExercisePicker.svelte')).then((module) => {
			if (module) Picker = module.default;
		});
		void load(() => import('#lib/client/workout/previous.ts'));
	}
	async function openAdd(from: AddFrom) {
		prefetchPicker();
		const module = await load(() => import('./ExercisePicker.svelte'));
		if (!module) return;
		await dialogsClosed();
		addFrom = from;
		Picker = module.default;
		aside = 'add';
		void focusWhenFree(byId('picker-title'));
	}

	/**
	 * Add my own, from the picker (`name` is what its search found nothing for) or a swap that found
	 * nothing (`position`: the exercise it replaces for this session): the form, in the set's place,
	 * with the cached library for its name check and the exercise being replaced for its defaults.
	 */
	async function openOwn(
		from: 'add' | 'set',
		name = '',
		position: number | null = null,
		library: Library | null = null
	) {
		const store = active.store;
		if (!store) return;
		const [module, actions] = await Promise.all([
			load(() => import('./CustomExerciseSheet.svelte')),
			load(() => import('./actions.ts'))
		]);
		if (!module || !actions) return;
		const cached = library ?? (await store.getLibrary().catch(() => null));
		await dialogsClosed();
		ownCode = actions;
		owning = {
			name,
			from,
			replacing: position === null ? null : { position },
			replaced: position === null ? null : actions.ownTarget(view, position, cached),
			library: cached
		};
		Custom = module.default;
		aside = 'own';
		void focusWhenFree(byId('custom-title'));
	}

	/**
	 * Save on the form: the new exercise (exercise.create) is added after the last one and current
	 * (from the picker), or replaces what the swap was for, today only (from a swap that found
	 * nothing), in one dispatch; the set it makes is the screen.
	 */
	function createOwn(exercise: CustomExercise) {
		const own = owning;
		const code = ownCode;
		if (!own || !code) return;
		const { replacing, library } = own;
		if (!replacing && !library) return;
		const at = new Date().toISOString();
		active.write((store) =>
			code.saveOwn(store, view, exercise, { library, replacing: replacing?.position ?? null }, at)
		);
		leaveAside(setHeading);
	}

	// The clock sheet's rows for this view: All exercises and Add an exercise.
	$effect(() => {
		active.strength = {
			exercises: view.slots.length > 0,
			onexercises: () => void openExercises(),
			onadd: () => void openAdd('clock'),
			onaddintent: prefetchPicker
		};
	});
	onMount(() => () => (active.strength = null));

	// ---- Last time, for a substitute or an added exercise -------------------------------------

	// Asked again each time a slot (or the exercise it performs) becomes current, never per set.
	const lookupKey = $derived(slot && `${slot.position}:${slot.exerciseId}`);
	$effect(() => {
		const store = active.store;
		if (lookupKey && store) untrack(() => void lookUp(store, slot!));
	});

	async function lookUp(store: NonNullable<typeof active.store>, current: SlotView) {
		const id = current.exerciseId;
		const asking = () => lookups[id] === 'pending';
		if (asking()) return;
		const module = await load(() => import('#lib/client/workout/previous.ts'));
		// Asked again meanwhile, and that ask got here first.
		if (!module || !module.needsPrevious(view, current) || asking()) return;
		lookups[id] = 'pending';
		const found = await module.attachPrevious(store, view, current).catch(() => 'unavailable');
		if (found === 'attached') delete lookups[id];
		else lookups[id] = 'unavailable';
	}

	// ---- The rest's controls and its feedback -------------------------------------------------

	/** Add 30 seconds, or Start next set (clears the rest), at the time of the tap. */
	function restAction(type: 'rest.add' | 'rest.clear') {
		const workoutId = view.workout.id;
		const at = Date.now();
		if (type === 'rest.add') {
			active.write((store) => store.dispatch({ type, workoutId, at, ms: REST_STEP_MS }));
			return;
		}
		// The timer goes with the button a keyboard focused: the focus moves on to logging (Add a
		// set once the exercise's planned sets are done), or the page.
		const focused = document.activeElement;
		const keyboard =
			focused?.closest('[data-testid="rest-timer"]') && focused.matches(':focus-visible');
		// The rest cleared, and the goTo to the set the Next row names when it is another
		// exercise's (an extra set's rest), in one dispatch.
		const [clear, ...move]: [LocalAction, ...LocalAction[]] = resting
			? restCleared(view, resting)
			: [{ type, workoutId }];
		active.write((store) => {
			store.dispatch(clear, ...move);
			if (!keyboard) return;
			void tick().then(() => {
				const next = document.querySelector<HTMLElement>(
					'[data-testid="complete-set"], [data-testid="add-set"]'
				);
				(next ?? document.getElementById('main'))?.focus();
			});
		});
	}

	/**
	 * An effort picked for the set the rest follows (6.4): one set.edit of that set with its rpe, at
	 * once through the store (the tap waits for it, as Done's does). Picked again, it is edited
	 * again; the store orders the edits after the set's log.
	 */
	function pickEffort(effort: number) {
		const set = resting?.set;
		if (!set) return;
		const at = new Date().toISOString();
		active.write((store) => store.dispatch(effortEdit(view, set, effort, at)));
	}

	// Where the workout went once a set is logged, said politely (up-next-words.ts's announcement:
	// the partner a superset moved to, or the next exercise). Said as the set's next screen shows:
	// at once, or after a rest when Start next set ends it (the resting screen's Next row shows
	// what follows meanwhile). Nothing on restore. The region stays while the screens change, so
	// what it says is heard.
	let said = $state('');
	let seen: { sets: number; position: number } | null = null;
	let owed: { moved: boolean } | null = null;
	$effect(() => {
		const sets = view.slots.reduce((n, s) => n + s.sets.length, 0);
		const position = currentExercise(view)?.position ?? 0;
		if (seen && sets > seen.sets) owed = { moved: position !== seen.position || !!owed?.moved };
		seen = { sets, position };
		if (owed === null || resting !== null) return;
		const line = announcement(view, owed.moved);
		owed = null;
		if (line) said = line;
	});

	let feedback = $state.raw<{
		vibrate: typeof Feedback.vibrate;
		tone: Feedback.Tone;
		wakeLock: Feedback.ScreenWakeLock;
	} | null>(null);

	onMount(() => {
		if (import.meta.env.SSR) return;
		let gone = false;
		// The tone listens for the page's first tap, which browsers ask before it may sound. After
		// the first paint, as the set's handlers.
		afterPaint(
			() =>
				void import('#lib/client/workout/feedback.ts')
					.then((module) => {
						if (gone) return;
						const { vibrate, createTone, createWakeLock } = module;
						feedback = { vibrate, tone: createTone(), wakeLock: createWakeLock() };
					})
					// Feedback is a nicety: the timer on screen is what tells the rest is over.
					.catch(() => {})
		);
		return () => {
			gone = true;
			feedback?.tone.dispose();
			void feedback?.wakeLock.release();
		};
	});

	// Awake during rest, and while a set is held, when the settings ask; at zero, the vibration and
	// the tone they allow. Only a rest that ends while the page is open: one that ended while it was
	// closed says so on screen. Only the rest that is running (restFeedback): a stale one, which
	// another device's newer set left behind, would buzz for nothing on screen.
	$effect(() => {
		const plan = restFeedback(resting?.rest ?? null, Date.now());
		const fx = feedback;
		if (!fx) return;
		if ((plan.awake || holding !== null) && readWorkoutSettings().keepAwake)
			void fx.wakeLock.acquire();
		else void fx.wakeLock.release();
		if (plan.endsIn === null) return;
		const timer = setTimeout(() => {
			const settings = readWorkoutSettings();
			if (settings.vibration) fx.vibrate();
			if (settings.sound) fx.tone.play();
			void fx.wakeLock.release();
		}, plan.endsIn);
		return () => clearTimeout(timer);
	});

	// A hold reaching its target while the page is open (8.2): one pulse and the tone, as the
	// settings allow, the rest's rules; one reached before the page opened says so on screen alone.
	// The hold goes on, so the screen stays awake.
	$effect(() => {
		const fx = feedback;
		const target = screen?.hold?.target;
		if (!fx || !holding || !target) return;
		const reachedIn = holding.startedAt + target * 1000 - Date.now();
		if (reachedIn <= 0) return;
		const timer = setTimeout(() => {
			const settings = readWorkoutSettings();
			if (settings.vibration) fx.vibrate(HOLD_VIBRATION);
			if (settings.sound) fx.tone.play();
		}, reachedIn);
		return () => clearTimeout(timer);
	});

	// ---- The last set's count, and an exercise with no set at hand (12) ------------------------

	const lastWords = $derived(last ? lastSetWords(setTally(view)) : '');
	const next = $derived(screen || resting || last ? null : upNextWords(view));
	const stateName = $derived(
		slot
			? `${labels.get(slot.position) ? `${labels.get(slot.position)} ` : ''}${nameOf(slot.exerciseId)}`
			: ''
	);
	const exercise = $derived(slot && !screen && !last ? exerciseStateOf(slot) : null);
	const stateWords = $derived(
		slot && exercise
			? exerciseStateWords({ state: slot.state, done: exercise.done, planned: exercise.planned })
			: null
	);
</script>

<svelte:window {onkeydown} onpointerdown={() => (lastPointerDown = performance.now())} />

<div class="main" data-testid="workout-main">
	<!-- The set's screens stay mounted while All exercises shows, hidden: nothing in them is lost. -->
	<div
		class="screens"
		class:settling={settling === 'pointer'}
		hidden={asideShown || undefined}
		inert={settling === 'inert' || undefined}
	>
		{#key screenKey}
			{#if resting}
				<RestScreen
					rest={resting.rest}
					effort={resting.set.rpe}
					next={resting.next}
					unsaved={unsaved ? notSavedLine(unsaved.reason) : null}
					onadd={() => restAction('rest.add')}
					onpick={pickEffort}
					onnext={() => restAction('rest.clear')}
					onretry={retry}
				/>
			{:else if screen}
				<SetScreen
					{screen}
					hold={holding}
					busy={waiting !== null}
					ondone={done}
					onmore={screen.extra ? notNow : openHappened}
					onnumeral={(field, event) => openNumbers(field, event)}
					onexercise={openOptions}
					onexerciseintent={prefetchOptions}
					ondashes={openSets}
					onhistory={openHistory}
					onhistoryintent={prefetchHistory}
				/>
			{:else if last}
				<!-- That was the last set (L1, Paper B8): no rest, nothing left but Finish. -->
				<section class="state" aria-labelledby="last-title" data-testid="last-set">
					<div class="room" aria-hidden="true"></div>
					<div class="block last">
						<h2 id="last-title" class="statement" tabindex="-1">That was the last set</h2>
						<p class="words" data-testid="last-set-count">{lastWords}</p>
					</div>
					<div class="action">
						<Button
							size="lg"
							block
							onclick={() => (active.finishing = true)}
							data-testid="up-next-finish">Finish</Button
						>
						<button
							type="button"
							class="link"
							onpointerdown={prefetchPicker}
							onfocus={prefetchPicker}
							onclick={() => void openAdd('last')}
							data-testid="add-exercise">Add an exercise</button
						>
					</div>
				</section>
			{:else if slot && exercise && stateWords}
				<!-- An exercise with no set at hand (12, L1's shape): named for assistive tech by its
			     name, as the set screen is. -->
				<section class="state" aria-labelledby="state-name" data-testid="exercise-state">
					<div class="room" aria-hidden="true"></div>
					<div class="block">
						<h2 id="state-name" class="visually-hidden" tabindex="-1" data-testid="set-name">
							{stateName}
						</h2>
						<!-- Its options (swap, pain, Ask the coach) while it has not ended, as the set's label
					     line opens them. -->
						{#if ended}
							<p class="label">{stateName}</p>
						{:else}
							<button
								type="button"
								class="label"
								aria-haspopup="dialog"
								onclick={openOptions}
								onpointerenter={prefetchOptions}
								onpointerdown={prefetchOptions}
								onfocus={prefetchOptions}
								data-testid="exercise-line"
								>{stateName}<span class="visually-hidden">, options</span></button
							>
						{/if}
						<button
							type="button"
							class="dashes"
							aria-haspopup="dialog"
							onclick={openSets}
							data-testid="set-dashes"
							>{#each exercise.dashes as dash, i (i)}<span class="dash" data-state={dash}
								></span>{/each}<span class="visually-hidden">{exercise.dashesName}</span></button
						>
						<p class="statement" role="status" data-testid="exercise-done">{stateWords.title}</p>
						{#if stateWords.count}<p class="words count">{stateWords.count}</p>{/if}
					</div>
					<div class="action">
						{#if next}
							<Button
								size="lg"
								block
								onclick={() => goTo(next.position)}
								data-testid="start-up-next">Start {next.name}</Button
							>
						{:else}
							<Button
								size="lg"
								block
								onclick={() => (active.finishing = true)}
								data-testid="up-next-finish">Finish</Button
							>
						{/if}
						{#if adds}
							<button type="button" class="link" onclick={addSet} data-testid="add-set"
								>Add a set</button
							>
						{/if}
					</div>
				</section>
			{:else}
				<!-- An empty session (D5): the statement shape, one Add an exercise. -->
				<section class="state" aria-labelledby="empty-title" data-testid="workout-no-exercises">
					<div class="room" aria-hidden="true"></div>
					<div class="block empty">
						<h2 id="empty-title" class="statement">No exercises yet</h2>
						<p class="words">Add one from your list. It saves on this device as you go.</p>
					</div>
					<div class="action">
						<Button
							size="lg"
							block
							onpointerdown={prefetchPicker}
							onclick={() => void openAdd('empty')}
							data-testid="add-first-exercise">Add an exercise</Button
						>
					</div>
				</section>
			{/if}
		{/key}
	</div>
	{#if Exercises && aside === 'exercises'}
		<Exercises
			{view}
			{items}
			current={slot?.position}
			ongo={goToExercise}
			onadd={() => void openAdd('exercises')}
			onaddintent={prefetchPicker}
			unsaved={unsaved ? notSavedLine(unsaved.reason) : null}
			onretry={retry}
		/>
	{/if}
	{#if Picker && active.store && (aside === 'add' || (aside === 'own' && owning?.from === 'add'))}
		<!-- Kept mounted, hidden, while its form shows: Back returns to its search. -->
		<Picker
			{view}
			store={active.store}
			hidden={aside !== 'add'}
			onpicked={() => leaveAside(setHeading)}
			onown={(name, library) => void openOwn('add', name, null, library)}
		/>
	{/if}
	{#if Custom && aside === 'own' && owning}
		<Custom
			as="screen"
			exercises={owning.library?.exercises}
			name={owning.name}
			replaced={owning.replaced}
			oncreate={createOwn}
		/>
	{/if}
	{#if Stepper && screen}
		{@const set = screen}
		<Stepper
			bind:open={stepping}
			mode={stepper.mode}
			title={set.title}
			setKey={set.key}
			fields={set.fields}
			values={set.values}
			increment={set.increment}
			focus={stepper.focus}
			error={stepper.error ?? null}
			planned={set.plannedReps ?? undefined}
			onuse={(values) => (kept = { key: set.key, values })}
			onlog={(values, event) => {
				// The set is logged: What happened? under I got fewer reps closes with it.
				happening = false;
				logSet(set, values, event);
			}}
		/>
	{/if}
	{#if Happened && screen}
		<Happened
			bind:open={happening}
			fewer={screen.plannedReps !== null}
			skipSet={screen.planned}
			skipExercise={!ended}
			onfewer={openFewer}
			onskipset={skipThisSet}
			onskipexercise={skipThisExercise}
			onpain={openPain}
		/>
	{/if}
	{#if Pain && hurtAt !== null}
		<Pain bind:open={hurting} {view} position={hurtAt} onreport={report} />
	{/if}
	{#if Sets && slot}
		<Sets
			bind:open={listing}
			title={nameOf(slot.exerciseId)}
			{rows}
			{adds}
			onedit={edit}
			onintent={prefetchEditor}
			onadd={addSet}
		/>
	{/if}
	{#if Editor && editing && active.store}
		<Editor {view} {editing} store={active.store} />
	{/if}
	{#if Plates && weighing}
		<Plates request={weighing} />
	{/if}
	{#if Actions && acting && active.store}
		<Actions
			{view}
			request={acting}
			store={active.store}
			onaddown={(position) => void openOwn('set', '', position)}
			onplates={weigh}
			onplatesintent={prefetchPlates}
			onpain={openPain}
		/>
	{/if}

	{#if History && viewing}<History request={viewing} />{/if}
	<p class="visually-hidden" role="status" data-testid="up-next-said">{said}</p>
</div>

<style>
	.main {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	/* The set's screens as one box that fills the column, as they did under .main; hidden while All
	   exercises shows. */
	.screens {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.screens[hidden] {
		display: none;
	}

	/* A fresh tap's window (settle.ts): no pointer reaches the screens, and a key or a focus move
	   still does. */
	.screens.settling {
		pointer-events: none;
	}

	/* That was the last set (L1) and an exercise's state (12): anchored at the foot, as the set
	   screen is. */
	.state {
		display: flex;
		flex: 1;
		flex-direction: column;
	}

	.room {
		flex: 1;
	}

	/* Paper B8 › Block: 40 under it, the gutter at the sides, 8 between its lines. The name's 44 px
	   box reaches 9 px over and under its 26 px line (--label-overhang), as the set's label line. */
	.block {
		--label-overhang: calc((var(--touch-target) - 1.625rem) / 2);
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		padding: 0 max(var(--gutter), var(--safe-right)) var(--space-10)
			max(var(--gutter), var(--safe-left));
	}

	.block.last {
		gap: var(--space-2);
	}

	/* Hubot 32/38. */
	.statement {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.words {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.count {
		padding-top: var(--space-2);
	}

	/* The name, 17/26 secondary, in a 44 px box around its line, as the set's label line. */
	.label {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
		margin: calc(-1 * var(--label-overhang)) 0 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-secondary);
		font: var(--type-body);
		text-align: start;
		overflow-wrap: anywhere;
	}

	button.label {
		cursor: pointer;
	}

	/* One dash per working set, 28 × 3, 6 apart, as the set screen draws them: 14 above (less the
	   name's box), 36 under. */
	.dashes {
		display: flex;
		gap: var(--space-1-5);
		min-width: var(--touch-target);
		margin: 0;
		padding: calc(var(--space-3-5) - var(--label-overhang)) 0 var(--space-9);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		cursor: pointer;
	}

	.dash {
		width: 1.75rem; /* 28, Paper */
		height: 3px;
		border-radius: var(--radius-xs);
		background: var(--color-track);
	}

	.dash[data-state='done'] {
		background: var(--color-text-tertiary);
	}

	/* The one link, centred: its box the 44 px target, the 22 px line where Paper draws it. */
	.link {
		align-self: center;
		margin-block: calc((1.375rem - var(--touch-target)) / 2);
		min-height: var(--touch-target);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-secondary);
		font: var(--type-secondary);
		cursor: pointer;
	}

	.label:focus-visible,
	.dashes:focus-visible,
	.link:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		button.label:hover,
		.link:hover {
			color: var(--color-text);
		}
	}

	/* Paper "Action": gap 20 and 40 under the link; with no link, 82, so the filled button keeps
	   its place either way (E10). */
	.action {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: 0 max(var(--gutter), var(--safe-right))
			calc(
				max(var(--space-10), calc(var(--safe-bottom) + var(--space-2-5))) + var(--space-5) +
					1.375rem
			)
			max(var(--gutter), var(--safe-left));
	}

	.action:has(> .link) {
		padding-bottom: max(var(--space-10), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	/* D5: the words 12 apart (Paper), the statement above them. */
	.block.empty {
		gap: var(--space-3);
	}
</style>
