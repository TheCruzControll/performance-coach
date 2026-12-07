<!--
  @component
  An other session, a class or a session of your own (PRD §7, §8; Instrument v2, Paper F7 "A class,
  live" and F8 "A class, after", v2/13e and v2/13f): two steps in the Shell's focus column, `step`,
  local state that is 'live' on mount (a reload on How was it? returns to the live screen; what was
  changed there is the device's draft, so Finish shows it again).
  - live (F7): the workout's title, the class clock in 112 px numerals (Stopwatch variant "xl"),
    one hint (the plan's minutes and effort, or the session of your own's line, or that the clock
    is paused), Finish and 'Something hurts'. Finish goes to How was it?, as the × menu's Finish
    workout does (`active.finishing`); Something hurts opens the pain sheet, whose report goes there
    too. While it shows `active.session` carries the × menu's Swap to a lighter session (when a
    lighter format exists; the type it picks sets What kind, a draft) and Ask the coach. It takes no
    touch for half a second after it shows (D9), so a double tap on Start never lands on Finish.
  - after (F8, How was it?): the duration's stepper (the stopwatch's minutes, read when Finish was
    tapped, until changed), the effort question inline (EffortRow, 1 to 10 in two rows, Leave it
    out), What kind and the plan's metrics or the owner's own as rows (KeepRows, inline; 'Add
    something to track' on a session of your own), Save at the foot with 'Add a note' under it, a
    sheet for the one note. The top line holds `‹ Workout` (`active.back`), back to the live step.
  - Every change is a draft on this device (session.draft), so a reload restores it; nothing is
    sent until Save. Save is the one way to save and ends the class: one other.log with every value
    and the draft cleared, then the finish (finish.ts, as Done does) with the duration as minutes
    and the effort, in the same write; online, once the server has it the page opens its History
    detail, else the Shell shows Finished. Its words are Save class, or Save session for any other
    kind (session-words.ts saveWords).
  - A value Save cannot send is marked at its row (and in its sheet), and the first such row takes
    the focus; a change this device could not save says so, with Try again.
  - The focus never falls to the page when a step changes: it lands on How was it?'s heading, or on
    Finish, once no dialog holds the page (the pain sheet fades as the step changes).
  One column at every width: the Shell's focus layout. Every control has hover and :focus-visible
  states (the primitives').
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { onMount, tick, untrack } from 'svelte';
	import type {
		ActiveSnapshot,
		ActiveWorkout,
		ChunkLoad
	} from '#lib/client/workout/active.svelte.ts';
	import type { OtherFields } from '#lib/domain/workout/index.ts';
	import { lighterKinds, type PainChoice } from '#lib/domain/workout/substitution.ts';
	import { startStopwatch } from '#lib/domain/workout/timers.ts';
	import { ASK_QUESTIONS, askHref } from '#lib/ui/ask-link.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import PickRow from '#lib/ui/components/PickRow.svelte';
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import EffortRow from '#lib/ui/workout/EffortRow.svelte';
	import Stopwatch from '#lib/ui/workout/Stopwatch.svelte';
	import type { PainDetails } from '../actions.ts';
	import { finishMutation, finishWorkout } from '../finish.ts';
	import type PainSheet from '../PainSheet.svelte';
	import { createSettle, type SettleMode } from '../settle.ts';
	import type SessionActionsSheet from '../SessionActionsSheet.svelte';
	import type * as SessionActions from '../session-actions.ts';
	import KeepRows from './KeepRows.svelte';
	import { saveActions, SESSION_MINUTES, shownValues, templateOf } from './session-log.ts';
	import type { SessionErrors } from './session-log.ts';
	import {
		AFTER_WORDS,
		CLASS_PAUSED_HINT,
		classHint,
		KIND_CHOICES,
		noteLink,
		saveWords
	} from './session-words.ts';

	interface Props {
		snapshot: ActiveSnapshot;
		/** The page's chunk loader, for the sheets. */
		load: ChunkLoad;
		active: ActiveWorkout;
	}

	let { snapshot, load, active }: Props = $props();
	const view = $derived(snapshot.view);
	const workoutId = $derived(view.workout.id);
	const template = $derived(templateOf(view));

	let step = $state<'live' | 'after'>('live');

	/** The stopwatch's minutes are read when Finish is tapped, and stand while How was it? shows. */
	let now = $state(Date.now());

	/** What this page changed since its last Save, over the device's draft until the store has it. */
	let changed = $state.raw<Partial<OtherFields>>({});
	const values = $derived<OtherFields>({ ...shownValues(view, now), ...changed });
	let errors = $state.raw<SessionErrors>({});

	/** The draft, kept on this device; a page opened before the store connects keeps it on arrival. */
	function persist() {
		if (Object.keys(changed).length === 0) return;
		const draft = { ...view.device.session, ...changed };
		active.store?.dispatch({ type: 'session.draft', workoutId: view.workout.id, draft });
	}
	$effect(() => {
		if (active.store) untrack(persist);
	});

	function edit(change: Partial<OtherFields>) {
		changed = { ...changed, ...change };
		const cleared = { ...errors };
		for (const key of Object.keys(change)) delete cleared[key];
		if (change.metrics)
			for (const key of Object.keys(cleared)) {
				if (key.startsWith('metric:')) delete cleared[key];
			}
		errors = cleared;
		persist();
	}

	// ---- Which step ---------------------------------------------------------------------------

	/** Safari never focuses a tapped button: a sheet returns focus to what has it. */
	const focusTapped = (event: MouseEvent) => (event.currentTarget as HTMLElement).focus();

	/** Finish: How was it?, with the duration the stopwatch reads now. Ignored once there. */
	function toAfter() {
		if (step !== 'live') return;
		now = Date.now();
		step = 'after';
	}

	/** The top line's ‹ Workout. */
	function toLive() {
		step = 'live';
	}

	function finish(event: MouseEvent) {
		focusTapped(event);
		toAfter();
	}

	// The × menu's Finish workout: this view answers it, never Done.
	$effect(() => {
		if (!active.finishing) return;
		active.finishing = false;
		untrack(toAfter);
	});

	// The top line's way back while How was it? shows, '‹ Workout'.
	$effect(() => {
		if (step !== 'after') return;
		active.back = { label: 'Workout', go: toLive };
		return () => (active.back = null);
	});

	// The × menu's class rows while the live screen shows.
	const lighter = $derived(lighterKinds(values.kind, view.workout.discipline).length > 0);
	const ask = $derived(
		askHref(ASK_QUESTIONS.workout, 'workout', { type: 'workout', id: workoutId })
	);
	$effect(() => {
		if (step !== 'live') return;
		active.session = { onswap: lighter ? openSwap : null, askHref: ask };
		return () => (active.session = null);
	});

	// A step drawn takes no touch for half a second (D9): the second tap of a double tap on Start or
	// on Finish lands on nothing, never on this screen's control in the same place.
	let settling = $state<SettleMode | null>(null);
	const settle = createSettle((mode) => (settling = mode), undefined, 500);
	onMount(() => () => settle.stop());
	let drawn: string | null = null;
	$effect.pre(() => {
		const current = step;
		if (drawn !== current) settle.start();
		drawn = current;
	});

	/**
	 * Puts the focus on the step that has just been drawn, once no dialog holds the page (a sheet
	 * keeps its modal dialog through its closing motion, and returns focus to what opened it, which
	 * the new step has replaced): only when it would otherwise be nowhere.
	 */
	async function focusScreen() {
		await tick();
		const until = performance.now() + 1000;
		while (performance.now() < until) {
			if (!document.querySelector('dialog[open]')) {
				const at = document.activeElement;
				if (at && at !== document.body && at.isConnected) return;
				const selector = step === 'after' ? '#session-after-title' : '[data-testid="class-finish"]';
				document.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true });
				return;
			}
			await new Promise(requestAnimationFrame);
		}
	}
	let focusedFor: string | null = null;
	$effect(() => {
		const current = step;
		const before = focusedFor;
		focusedFor = current;
		if (before !== null && before !== current) void focusScreen();
	});

	// ---- The live screen ----------------------------------------------------------------------

	/** The workout's own clock, or the time since it started until this device has one. */
	const stopwatch = $derived(
		view.device.stopwatch.startedAt === null
			? startStopwatch(Date.parse(view.workout.startedAt))
			: view.device.stopwatch
	);
	const paused = $derived(stopwatch.runningSince === null);
	/** The hint's two words, in one cell so the room of the longer is kept and nothing above it moves. */
	const hints = $derived({ running: classHint(view), paused: CLASS_PAUSED_HINT });
	const liveTitle = $derived(`${view.workout.title} · Session · Performance Coach`);
	const title = $derived(
		step === 'live' ? liveTitle : `${AFTER_WORDS.title} · Session · Performance Coach`
	);

	// The page's title is the screen's while it shows. Not a <title> element: Svelte never puts a
	// page's title back, so leaving for the empty page or Finished would keep this one in the tab.
	$effect(() => {
		const before = document.title;
		const mine = title;
		document.title = mine;
		return () => {
			// Whatever took the screen's place may have set its own title already.
			if (document.title === mine) document.title = before;
		};
	});

	// Something hurts: the pain sheet, then How was it?.
	let Pain = $state.raw<typeof PainSheet | null>(null);
	let sessionPain = $state.raw<typeof SessionActions.sessionPain | null>(null);
	let hurting = $state(false);
	const fetchPain = () =>
		Promise.all([
			load(() => import('../PainSheet.svelte')),
			load(() => import('../session-actions.ts'))
		]).then(([sheet, actions]) => {
			if (!sheet || !actions) return false;
			[Pain, sessionPain] = [sheet.default, actions.sessionPain];
			return true;
		});
	async function hurts(event: MouseEvent) {
		focusTapped(event);
		if (await fetchPain()) hurting = true;
	}
	function report(_choice: PainChoice, details: PainDetails) {
		if (!sessionPain) return;
		// Through the write queue: a report made before the store opens is written as it opens.
		const action = sessionPain(view, details, new Date().toISOString());
		active.write((store) => store.dispatch(action));
		toAfter();
	}

	// The quick actions, opened at the swap by the × menu's Swap to a lighter session.
	let Actions = $state.raw<typeof SessionActionsSheet | null>(null);
	let acting = $state.raw<object | null>(null);
	const prefetchActions = () =>
		void load(() => import('../SessionActionsSheet.svelte')).then((module) => {
			if (module) Actions = module.default;
		});
	function openSwap() {
		prefetchActions();
		acting = {};
	}

	// ---- How was it? --------------------------------------------------------------------------

	let main: HTMLElement | undefined = $state();
	let sending = false;

	/**
	 * Save ends the class (v2/13f, one way to save): the other.log with every value and the draft
	 * cleared, then the finish, in one write through the store, now or once it opens. A value Save
	 * refuses is marked at its row; the first takes the focus.
	 */
	async function save() {
		if (!active.store || sending) return;
		const result = saveActions(view, values, new Date().toISOString());
		if (!result.ok) {
			errors = result.errors;
			// The first value Save refused: its field, or the row that opens it.
			await tick();
			main?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		sending = true;
		const id = workoutId;
		const fields = {
			durationSeconds: values.durationMinutes * 60,
			sessionRpe: values.rpe,
			notes: null
		};
		active.write((store) => {
			store.dispatch(...result.actions);
			const outcome = finishWorkout(store, finishMutation(id, fields, Date.now()));
			changed = {};
			errors = {};
			void outcome.then(async (where) => {
				if (where === 'history') await goto(resolve('/(app)/progress/workouts/[[id]]', { id }));
			});
		}, 'finish');
	}

	const retry = async () => {
		for (const { id } of snapshot.notSaved) await active.store?.retry(id);
	};

	// The note: its sheet edits a copy, and Save note sets the value (a draft, as any change).
	let noting = $state(false);
	let noteDraft = $state('');
	function openNote(event: MouseEvent) {
		focusTapped(event);
		noteDraft = values.notes ?? '';
		noting = true;
	}
	function saveNote() {
		edit({ notes: noteDraft });
		noting = false;
	}
</script>

<div class="main">
	<!-- A fresh step's window (settle.ts): no pointer reaches it; a key or a focus move still does. -->
	<div class="screens" class:settling={settling === 'pointer'}>
		{#if step === 'live'}
			<section class="live" aria-labelledby="session-label" data-testid="session-entry">
				<div class="room" aria-hidden="true"></div>
				<div class="block">
					<h2 id="session-label" class="label" data-testid="session-label">{view.workout.title}</h2>
					<div class="clock">
						<Stopwatch {stopwatch} variant="xl" label="Class time" />
					</div>
					<div class="hints">
						<p class="ghost" aria-hidden="true">{paused ? hints.running : hints.paused}</p>
						<p class="hint" data-testid="session-hint">{paused ? hints.paused : hints.running}</p>
					</div>
				</div>
				<div class="action">
					<button type="button" class="done" onclick={finish} data-testid="class-finish"
						>Finish</button
					>
					<button
						type="button"
						class="link"
						aria-haspopup="dialog"
						onclick={hurts}
						onpointerdown={() => void fetchPain()}
						data-testid="session-hurts">Something hurts</button
					>
				</div>
			</section>
		{:else}
			<section
				class="after"
				aria-labelledby="session-after-title"
				bind:this={main}
				data-testid="session-after"
			>
				<div class="head">
					<h2 id="session-after-title" class="title" tabindex="-1">{AFTER_WORDS.title}</h2>
				</div>
				<div class="duration">
					<NumberStepper
						label="Duration"
						size="lg"
						value={values.durationMinutes}
						min={SESSION_MINUTES[0]}
						max={SESSION_MINUTES[1]}
						step={1}
						bigStep={5}
						chars={3}
						unit="min"
						error={errors.durationMinutes}
						onchange={(durationMinutes) => edit({ durationMinutes })}
						ondraft={(durationMinutes) => durationMinutes !== null && edit({ durationMinutes })}
						data-testid="session-duration"
					/>
				</div>
				<div class="effort">
					<EffortRow
						scale="ten"
						clearable
						legend={AFTER_WORDS.effort}
						value={values.rpe}
						error={errors.rpe}
						onpick={(rpe) => edit({ rpe })}
						onclear={() => edit({ rpe: null })}
					/>
				</div>
				<div class="rows">
					<PickRow
						label="What kind"
						options={KIND_CHOICES}
						bind:value={() => values.kind, (kind) => kind !== null && edit({ kind })}
						error={errors.kind}
						data-testid="session-kind"
					/>
					<KeepRows
						metrics={values.metrics}
						{template}
						{errors}
						onchange={(metrics) => edit({ metrics })}
					/>
				</div>
				<div class="room" aria-hidden="true"></div>
				<div class="action" data-testid="session-save">
					{#if snapshot.notSaved.length > 0}
						<Notice tone="danger" title="Not saved on this device" data-testid="not-saved">
							This browser couldn't save it.
							<Button size="sm" variant="secondary" icon="refresh" onclick={retry}>Try again</Button
							>
						</Notice>
					{/if}
					<Button
						size="lg"
						block
						disabled={!active.store}
						onclick={save}
						data-testid="save-session"
					>
						{saveWords(values.kind)}
					</Button>
					<button
						type="button"
						class="link"
						aria-haspopup="dialog"
						onclick={openNote}
						data-testid="session-note">{noteLink(values.notes)}</button
					>
				</div>
			</section>
		{/if}
	</div>

	<!-- The note's sheet is outside the step's window, which holds no pointer for half a second. -->
	{#if step === 'after'}
		<BottomSheet bind:open={noting} title={AFTER_WORDS.noteTitle} data-testid="session-note-sheet">
			<TextArea
				label="Note"
				maxlength={500}
				error={errors.notes}
				bind:value={noteDraft}
				data-testid="session-notes"
			/>
			{#snippet footer()}
				<Button size="lg" block onclick={saveNote} data-testid="save-note">Save note</Button>
			{/snippet}
		</BottomSheet>
	{/if}
	{#if Pain}
		<Pain bind:open={hurting} {view} onreport={report} />
	{/if}
	{#if Actions && acting && active.store}
		<Actions
			{view}
			request={acting}
			store={active.store}
			{load}
			start="swap"
			skipTo={null}
			minutesLeft={null}
			sessionKind={values.kind}
			onlighter={(kind) => edit({ kind })}
			onfinish={toAfter}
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

	/* The step as one box that fills the column, as the run's screens do. */
	.screens {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	/* A fresh step's window (settle.ts): no pointer reaches it, and a key or a focus move still does. */
	.screens.settling {
		pointer-events: none;
	}

	.live,
	.after {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.room {
		flex: 1;
		min-height: var(--space-8);
	}

	.live > .room {
		min-height: 0;
	}

	/* ---- F7: the live screen ---- */

	/* Paper "Block": 48 under it, the gutter at the sides; the clock sizes to its width. */
	.block {
		padding: 0 max(var(--gutter), var(--safe-right)) var(--space-12)
			max(var(--gutter), var(--safe-left));
		container-type: inline-size;
	}

	.label {
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	/* The clock 8 under the label; a flex box, so its line carries no strut of its own. */
	.clock {
		display: flex;
		padding-top: var(--space-2);
	}

	.hints {
		display: grid;
		padding-top: var(--space-4);
	}

	.hints > * {
		grid-area: 1 / 1;
	}

	.ghost {
		visibility: hidden;
	}

	.ghost,
	.hint {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* Paper "Action": gap 20, 40 above the home indicator. */
	.action {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding: 0 max(var(--gutter), var(--safe-right))
			max(var(--space-10), calc(var(--safe-bottom) + var(--space-2-5)))
			max(var(--gutter), var(--safe-left));
	}

	/* The one filled button: 72 px, radius 18. */
	.done {
		width: 100%;
		min-height: 4.5rem; /* 72, Paper */
		margin: 0;
		border: 0;
		border-radius: var(--radius-action-lg);
		background: var(--color-accent);
		color: var(--color-on-accent);
		font: var(--type-button-lg);
		cursor: pointer;
		transition:
			background-color var(--duration-fast) var(--ease-standard),
			transform var(--duration-fast) var(--ease-out);
	}

	@media (hover: hover) and (pointer: fine) {
		.done:hover {
			background: var(--color-accent-hover);
		}
	}

	.done:active {
		background: var(--color-accent-pressed);
		transform: scale(0.98);
	}

	.done:focus-visible,
	.link:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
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

	@media (hover: hover) and (pointer: fine) {
		.link:hover {
			color: var(--color-text);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.done {
			transition: none;
		}

		.done:active {
			transform: none;
		}
	}

	/* ---- F8: How was it? ---- */

	/* Paper F8: the statement 32/38 in Hubot, 40 under the top line. */
	.head {
		padding: var(--space-10) max(var(--gutter), var(--safe-right)) 0
			max(var(--gutter), var(--safe-left));
	}

	.title {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.title:focus {
		outline: none;
	}

	.duration {
		padding: var(--space-7) max(var(--gutter), var(--safe-right)) 0
			max(var(--gutter), var(--safe-left));
	}

	/* The scale's legend 17/26 with 16 under it; 24 under the scale, then the rows' hairline. */
	.effort {
		padding: var(--space-8) max(var(--gutter), var(--safe-right)) var(--space-6)
			max(var(--gutter), var(--safe-left));
	}

	.rows {
		display: grid;
		margin: 0 max(var(--gutter), var(--safe-right)) 0 max(var(--gutter), var(--safe-left));
		border-top: 1px solid var(--color-hairline);
	}
</style>
