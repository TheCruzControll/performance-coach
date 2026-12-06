<!--
  @component
  The run workout (PRD §7, §8), one segment to a screen (v2/13d, Paper 5 · Workout "Run" and "Runs
  and classes"), as the strength workout is one set: the device's position (so a reload returns to
  it) is the screen, and the app keeps its time. Which screen shows (spec 4.1):
  1. Segments, when the owner opened it from the segment's label or dashes (local state: a reload
     returns to the segment). The top line holds its way back ('‹ Interval 3', ActiveWorkout.back);
  2. else the recovery screen (RecoveryScreen.svelte) while the segment at hand is a planned
     recovery with a time, not logged: the resting screen again, over the device's rest. Arriving
     with no rest held (a reload after it was cleared, a skip to it) starts one at the target's
     time, once per recovery. While it shows ActiveWorkout.resting is the device's rest, so the
     clock's sheet reads 'Pause the recovery'. Start logs the recovery (its kept time and planned
     distance) and moves on;
  3. else the segment screen (SegmentScreen.svelte): the segment, its kept time, one Done.
  Done and Finished are the Shell's FinishScreen (Done shows when `active.finishing` is set, with
  this view kept under it); the run's effort and note are asked there, once.
  - The kept time (run-screen.ts keptSeconds) is the run's stopwatch less what is logged, ticking
    on the stopwatch's whole seconds. Done logs it (a planned segment's own distance, or the
    target's time when none has run yet) in one dispatch with its run.segment, the totals' run.log
    and the move to the next segment (run-log.ts segmentActions), and a recovery's rest.start when
    the next segment is a timed recovery. A segment of your own, or one with no distance or time to
    log, opens the entry sheet instead (D10). When no planned segment is left to log Done opens
    Finish, counting any it skipped.
  - The entry sheet (RunEntrySheet.svelte, 'What actually happened'): a numeral, Change on the
    recovery, a done row of Segments, or What happened?'s 'I ran it differently' opens it on one
    segment; Use is its one save (a correction when the segment is logged, even after it synced).
  - What happened? (SessionActionsSheet.svelte): skipping, the swap to a zone 2 bike, Something
    hurts and Ask the coach. Add a segment (AddSegmentSheet.svelte) picks the kind of a segment of
    your own. Each is loaded on its opener's first intent (pointer or key).
  - A change this device could not save is the one red line on the segment screen, with Try again
    (4.9).
  - A screen a tap swaps in takes no touch for half a second (settle.ts, D9): the second click of a
    double tap lands on nothing, never on the next segment's Done; the Shell holds Done, when the
    last Done opens it, the same way. Keys and focus never wait, but a key held down presses
    nothing again (the Shell, held-key.ts isHeldPress): the focus has moved to the next Done.
  - The focus never falls to the page: after a screen changes (or its sheet closes) it lands on
    the new screen's Done, Start or title, once no dialog holds the page.
  Escape on Segments goes back. One column at every width: the Shell's focus layout.
-->
<script lang="ts">
	import { onMount, tick, untrack } from 'svelte';
	import type {
		ActiveSnapshot,
		ActiveWorkout,
		ChunkLoad
	} from '#lib/client/workout/active.svelte.ts';
	import type { RunSegmentKind } from '#lib/domain/training/vocabulary.ts';
	import { formatDuration } from '#lib/domain/units.ts';
	import type { LocalAction, Mutation } from '#lib/domain/workout/index.ts';
	import type { RestState } from '#lib/domain/workout/types.ts';
	import { REST_STEP_MS, startRest, stopwatchElapsed } from '#lib/domain/workout/timers.ts';
	import { clock } from '#lib/ui/workout/clock.ts';
	import type SessionActionsSheet from '../SessionActionsSheet.svelte';
	import { createSettle, followsTap, type SettleMode } from '../settle.ts';
	import type AddSegmentSheet from './AddSegmentSheet.svelte';
	import RecoveryScreen from './RecoveryScreen.svelte';
	import {
		freeItem,
		minutesToRun,
		nextFreePosition,
		nextToLog,
		prefillOf,
		segmentActions,
		segmentItems,
		segmentTitle,
		normalized,
		type SegmentItem,
		type SegmentValues
	} from './run-log.ts';
	import {
		keptSeconds,
		lastLogged,
		LOGGED_HINT,
		NOT_SAVED_SEGMENT,
		runStopwatch,
		segmentScreen,
		segmentsRows,
		withoutOf,
		type SegmentsRow
	} from './run-screen.ts';
	import type RunEntrySheet from './RunEntrySheet.svelte';
	import SegmentScreen from './SegmentScreen.svelte';
	import SegmentsScreen from './SegmentsScreen.svelte';

	type Field = 'distance' | 'time';

	interface Props {
		snapshot: ActiveSnapshot;
		/** The page's chunk loader, for the sheets. */
		load: ChunkLoad;
		active: ActiveWorkout;
	}

	let { snapshot, load, active }: Props = $props();
	const view = $derived(snapshot.view);
	const workoutId = $derived(view.workout.id);
	const unit = $derived(view.kit?.units.distance ?? 'km');
	const items = $derived(segmentItems(view));
	const position = $derived(view.device.position);
	const skipTo = $derived(nextToLog(items, position));
	/** The kind a segment of your own takes: the one picked last in Add a segment. */
	let freeKind = $state<RunSegmentKind>('easy');
	const item = $derived(items.find((i) => i.position === position) ?? freeItem(position, freeKind));
	/** A segment's screen key: its position and logged id, so logging it is a new screen. */
	const keyOf = (i: SegmentItem) => `${i.position}:${i.logged?.id ?? 'new'}`;
	const key = $derived(keyOf(item));
	/** The segment at hand, when it is a planned recovery with a time still to run: the resting screen. */
	const recovery = $derived(
		item.kind === 'recovery' && item.target?.durationSeconds != null && item.logged === null
			? item
			: null
	);

	// ---- The kept time ---------------------------------------------------------------------

	/** The stopwatch's anchor: the instant its reading turns over from; null while it is paused. */
	const anchor = $derived.by(() => {
		const { runningSince, accumulatedMs } = runStopwatch(view);
		return runningSince === null ? null : runningSince - accumulatedMs;
	});
	let now = $state(Date.now());
	// Ticks on the stopwatch's whole seconds, as the top line's clock does; paused, it stands.
	$effect(() => {
		const from = anchor;
		now = Date.now();
		if (from === null) return;
		return clock.join({ anchor: from, tick: (at) => (now = at) });
	});
	const kept = $derived(keptSeconds(view, now));
	/** The run's time, for Segments' subline. */
	const runTime = $derived(
		formatDuration(Math.floor(stopwatchElapsed(runStopwatch(view), now) / 1000))
	);

	const unsaved = $derived(snapshot.notSaved.length > 0);
	const words = $derived(segmentScreen(view, items, item, unit, kept));
	/** The hint this segment shows unlogged: the room of the longest one is kept (4.4). */
	const keptHint = $derived(segmentScreen(view, items, { ...item, logged: null }, unit, kept).hint);
	const ghosts = $derived([LOGGED_HINT, NOT_SAVED_SEGMENT, keptHint]);

	// ---- Which screen -----------------------------------------------------------------------

	let screen = $state<'segment' | 'segments'>('segment');
	const drawn = $derived(
		screen === 'segments' ? 'segments' : `${recovery ? 'recovery' : 'segment'}:${key}`
	);

	// ---- Dispatching ------------------------------------------------------------------------

	function send(...actions: [Mutation | LocalAction, ...(Mutation | LocalAction)[]]) {
		active.store?.dispatch(...actions);
	}

	const goTo = (to: number) => send({ type: 'goTo', workoutId, position: to });

	const retry = () =>
		active.write(async (store) => {
			for (const { id } of snapshot.notSaved) await store.retry(id);
		});

	/** No planned segment after this one is left to log: Done (Finish) comes next. */
	const nothingLeftAfter = (target: SegmentItem) =>
		!items.some((i) => i.position > target.position && i.target !== null && !i.logged);

	/**
	 * Logs `target` with `values`, or corrects it when it is logged: its run.segment, the totals'
	 * run.log and the move to the next segment (segmentActions), then the rest the next recovery
	 * starts (or the one this recovery was, cleared), all in one dispatch. Logging the last planned
	 * segment opens Done.
	 */
	function commit(target: SegmentItem, values: SegmentValues) {
		if (!active.store) return;
		const actions = segmentActions(
			view,
			items,
			target,
			normalized(values),
			new Date().toISOString()
		);
		if (target.logged) return void send(...actions);
		const next = items.find((i) => i.position > target.position && !i.logged);
		const wait = next?.kind === 'recovery' ? (next.target?.durationSeconds ?? null) : null;
		if (wait !== null) {
			actions.push({ type: 'rest.start', workoutId, at: Date.now(), durationMs: wait * 1000 });
		} else if (target.kind === 'recovery') {
			actions.push({ type: 'rest.clear', workoutId });
		}
		send(...actions);
		if (nothingLeftAfter(target)) active.finishing = true;
	}

	// ---- The segment screen's handlers ------------------------------------------------------

	/** Safari never focuses a tapped button: a sheet returns focus to what has it. */
	const focusTapped = (event: MouseEvent) => (event.currentTarget as HTMLElement).focus();

	/** Done: the segment logged with what the app kept (4.7). */
	function done() {
		if (!active.store) return;
		if (unsaved) return void retry();
		if (item.logged) {
			if (skipTo === null) active.finishing = true;
			else goTo(skipTo);
			return;
		}
		// A segment of your own asks for its distance.
		if (!item.target) return openEntry(item, 'distance');
		const prefill = prefillOf(item);
		const seconds = keptSeconds(view, Date.now());
		const values: SegmentValues = {
			distanceMetres: prefill.distanceMetres,
			durationSeconds: seconds > 0 ? seconds : prefill.durationSeconds,
			avgHr: null
		};
		if (!values.distanceMetres && !values.durationSeconds) return openEntry(item, words.editable);
		commit(item, values);
	}

	/** Start (or Done, with nothing after): the recovery logged with its kept time. */
	function startNext() {
		if (!recovery || !recovery.target) return;
		const seconds = keptSeconds(view, Date.now());
		commit(recovery, {
			distanceMetres: recovery.target.distanceMetres,
			durationSeconds: seconds > 0 ? seconds : recovery.target.durationSeconds,
			avgHr: null
		});
	}

	// ---- The recovery -----------------------------------------------------------------------

	const last = $derived(recovery ? lastLogged(items, recovery.position) : null);
	const after = $derived(
		recovery ? (items.find((i) => i.position > recovery.position && !i.logged) ?? null) : null
	);
	/** The rest this arrival started, until the device's own is read back (the store was not open). */
	let arrived = $state.raw<{ key: string; rest: RestState } | null>(null);
	const recoveryRest = $derived(
		recovery ? (view.device.rest ?? (arrived?.key === key ? arrived.rest : null)) : null
	);
	let startedFor: string | null = null;
	// Arriving on a recovery with no rest held starts one at its time, once per recovery (5.1).
	$effect(() => {
		const target = recovery?.target?.durationSeconds;
		if (target == null || view.device.rest !== null || startedFor === key) return;
		startedFor = key;
		const at = Date.now();
		const durationMs = target * 1000;
		arrived = { key, rest: startRest(at, durationMs) };
		const id = workoutId;
		active.write((store) => store.dispatch({ type: 'rest.start', workoutId: id, at, durationMs }));
	});

	// A recovery left behind unlogged (skipped past through What happened?, or a Done on a logged
	// segment that goes to the next to log) takes its rest with it: the next recovery reached by
	// goTo starts its own, never the held one's countdown.
	let recoveryShown: { key: string; position: number } | null = null;
	$effect(() => {
		const before = recoveryShown;
		recoveryShown = recovery ? { key, position: recovery.position } : null;
		if (!before || before.key === key) return;
		const left = untrack(() => items.find((i) => i.position === before.position));
		if (left && !left.logged && untrack(() => view.device.rest) !== null) {
			const id = workoutId;
			active.write((store) => store.dispatch({ type: 'rest.clear', workoutId: id }));
		}
	});

	// The clock's sheet's rest rows follow the recovery that is running, never a stale rest.
	$effect(() => {
		active.resting = recovery ? view.device.rest : null;
	});
	onMount(() => () => (active.resting = null));

	function addThirty() {
		const at = Date.now();
		active.write((store) => store.dispatch({ type: 'rest.add', workoutId, at, ms: REST_STEP_MS }));
	}

	function changeLast(event: MouseEvent) {
		if (!last) return;
		focusTapped(event);
		openEntry(last, 'time');
	}

	// ---- The entry sheet --------------------------------------------------------------------

	let Entry = $state.raw<typeof RunEntrySheet | null>(null);
	let entering = $state(false);
	/** The segment the sheet is for, as it was when it opened, and what it opened with. */
	let entry = $state.raw<{
		position: number;
		item: SegmentItem;
		initial: SegmentValues;
		focus: Field;
	} | null>(null);
	const entryKey = $derived(
		entry ? keyOf(items.find((i) => i.position === entry!.position) ?? entry.item) : ''
	);
	const prefetchEntry = () =>
		void load(() => import('./RunEntrySheet.svelte')).then((module) => {
			if (module) Entry = module.default;
		});

	/**
	 * Opens the sheet on `target`: from what it logged, else from the screen's values (6.2), the
	 * target's distance and the time kept, as Done logs them: the target's time only while none is
	 * kept. Use would otherwise log the plan's time, and the rest of the kept time would fall into
	 * the next segment.
	 */
	function openEntry(target: SegmentItem, focus: Field) {
		prefetchEntry();
		const prefill = prefillOf(target);
		const seconds = keptSeconds(view, Date.now());
		const initial = target.logged
			? prefill
			: { ...prefill, durationSeconds: seconds > 0 ? seconds : prefill.durationSeconds };
		entry = { position: target.position, item: target, initial, focus };
		entering = true;
	}

	/** Use: the one way to save. It closes What happened? too, if it was opened from there. */
	function use(values: SegmentValues) {
		const opened = entry;
		if (!opened) return;
		commit(items.find((i) => i.position === opened.position) ?? opened.item, values);
		acting = null;
	}

	// ---- What happened? ---------------------------------------------------------------------

	let Actions = $state.raw<typeof SessionActionsSheet | null>(null);
	let acting = $state.raw<object | null>(null);
	const prefetchActions = () =>
		void load(() => import('../SessionActionsSheet.svelte')).then((module) => {
			if (module) Actions = module.default;
		});
	function openActions(event: MouseEvent) {
		focusTapped(event);
		prefetchActions();
		acting = {};
	}

	// ---- Segments, and Add a segment --------------------------------------------------------

	let Add = $state.raw<typeof AddSegmentSheet | null>(null);
	let adding = $state(false);
	const prefetchAdd = () =>
		void load(() => import('./AddSegmentSheet.svelte')).then((module) => {
			if (module) Add = module.default;
		});
	function openAdd(event: MouseEvent) {
		focusTapped(event);
		prefetchAdd();
		adding = true;
	}

	/** A kind picked: a segment of your own of that kind, at the end, and the segment screen for it. */
	function pickKind(kind: RunSegmentKind) {
		freeKind = kind;
		goTo(nextFreePosition(items));
		screen = 'segment';
	}

	/** The element the focus goes back to as Segments closes, once. */
	let prefer: string | null = null;
	function closeSegments() {
		prefer = '[data-testid="run-label"]';
		screen = 'segment';
	}

	function pick(row: SegmentsRow, event: MouseEvent) {
		if (row.state === 'current') return closeSegments();
		if (row.state === 'todo') {
			goTo(row.position);
			screen = 'segment';
			return;
		}
		const target = items.find((i) => i.position === row.position);
		if (!target) return;
		focusTapped(event);
		openEntry(target, target.logged?.distanceMetres != null ? 'distance' : 'time');
	}

	// The top line's way back while Segments shows, worded by the segment it came from.
	$effect(() => {
		if (screen !== 'segments') return;
		active.back = { label: withoutOf(segmentTitle(item)), go: closeSegments };
		return () => (active.back = null);
	});

	/** Escape goes back from Segments, unless a dialog holds it (Escape is its) or it was handled. */
	function onkeydown(event: KeyboardEvent) {
		if (event.key !== 'Escape' || screen !== 'segments' || event.defaultPrevented) return;
		if (!document.querySelector('dialog[open]')) closeSegments();
	}

	// ---- A tap's screen swap holds the pointer (D9), and the focus follows ------------------

	let settling = $state<SettleMode | null>(null);
	// D9's half second, not the strength screens' 400 ms.
	const settle = createSettle((mode) => (settling = mode), undefined, 500);
	onMount(() => () => settle.stop());

	/** When the last pointerdown came (performance.now()): only a swap just after a tap holds the pointer. */
	let lastPointerDown: number | null = null;
	let drawnBefore: string | null = null;
	// Before the screen is drawn, so the window opens with it. Not the first screen: no tap made it.
	$effect.pre(() => {
		const current = drawn;
		const before = drawnBefore;
		drawnBefore = current;
		if (before !== null && before !== current && followsTap(lastPointerDown, performance.now()))
			settle.start();
	});

	/**
	 * Puts the focus on the screen that has just been drawn, once no dialog holds the page (a sheet
	 * keeps its modal dialog through its closing motion, and returns focus to what opened it, which
	 * a new screen has replaced): only when it would otherwise be nowhere. Done's own heading takes
	 * the focus when Finish shows.
	 */
	async function focusScreen() {
		// Read once, before any early return: the wish is for this change alone.
		const wanted = prefer;
		prefer = null;
		await tick();
		const until = performance.now() + 1000;
		while (performance.now() < until) {
			if (active.finishing) return;
			if (!document.querySelector('dialog[open]')) {
				const at = document.activeElement;
				if (at && at !== document.body && at.isConnected) return;
				const selector =
					wanted ??
					(screen === 'segments'
						? '#segments-title'
						: '[data-testid="log-segment"], [data-testid="start-next"]');
				const target =
					document.querySelector<HTMLElement>(selector) ??
					document.querySelector<HTMLElement>(
						'[data-testid="log-segment"], [data-testid="start-next"]'
					);
				target?.focus({ preventScroll: true });
				return;
			}
			await new Promise(requestAnimationFrame);
		}
	}

	let focusedFor: string | null = null;
	$effect(() => {
		const current = drawn;
		const before = focusedFor;
		focusedFor = current;
		if (before !== null && before !== current) void focusScreen();
	});

	// A sheet closed with the screen unchanged (a correction through What happened?, which takes its
	// opener with it; Done on a segment of your own): the focus is on no one unless the sheet gave it
	// back, and focusScreen only acts when it is.
	let sheetOpen = false;
	$effect(() => {
		const open = entering || adding || acting !== null;
		const was = sheetOpen;
		sheetOpen = open;
		if (was && !open) void focusScreen();
	});
</script>

<svelte:window {onkeydown} onpointerdown={() => (lastPointerDown = performance.now())} />

<div class="main">
	<!-- A fresh tap's window (settle.ts): no pointer reaches the screens; a key or a focus move still does. -->
	<div
		class="screens"
		class:settling={settling === 'pointer'}
		inert={settling === 'inert' || undefined}
	>
		{#key drawn}
			{#if screen === 'segments'}
				<SegmentsScreen
					words={segmentsRows(view, items, position, unit, freeKind)}
					time={runTime}
					onpick={pick}
					onadd={openAdd}
					onaddintent={prefetchAdd}
				/>
			{:else if recovery}
				{#if recoveryRest}
					<RecoveryScreen
						rest={recoveryRest}
						title={view.workout.title}
						{unit}
						last={last?.logged ?? null}
						next={after}
						disabled={!active.store}
						onadd={addThirty}
						onstart={startNext}
						onchange={changeLast}
						onchangeintent={prefetchEntry}
					/>
				{/if}
			{:else}
				<SegmentScreen
					{words}
					title={view.workout.title}
					{unsaved}
					disabled={!active.store}
					{ghosts}
					ondone={(event) => {
						focusTapped(event);
						done();
					}}
					onmore={openActions}
					onmoreintent={prefetchActions}
					onnumber={(field, event) => {
						focusTapped(event);
						openEntry(item, field);
					}}
					onnumberintent={prefetchEntry}
					onsegments={(event) => {
						focusTapped(event);
						screen = 'segments';
					}}
				/>
			{/if}
		{/key}
	</div>

	{#if Entry && entry}
		<Entry
			bind:open={entering}
			itemKey={entryKey}
			{unit}
			initial={entry.initial}
			focus={entry.focus}
			disabled={!active.store}
			onuse={use}
		/>
	{/if}
	{#if Add}
		<Add bind:open={adding} current={freeKind} onpick={pickKind} />
	{/if}
	{#if Actions && acting && active.store}
		<Actions
			{view}
			request={acting}
			store={active.store}
			{load}
			{skipTo}
			ondifferent={() => openEntry(item, words.editable)}
			minutesLeft={minutesToRun(items)}
			sessionKind={null}
			onlighter={() => {}}
			onfinish={() => (active.finishing = true)}
		/>
	{/if}
</div>

<style>
	.main {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	/* The screens as one box that fills the column, as the set's do. */
	.screens {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	/* A fresh tap's window (settle.ts): no pointer reaches the screens, and a key or a focus move
	   still does. */
	.screens.settling {
		pointer-events: none;
	}
</style>
