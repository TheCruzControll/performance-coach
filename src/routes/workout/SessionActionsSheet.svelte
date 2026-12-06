<!--
  @component
  What happened? (v2/13b, Paper F6): a run's or a class's quick actions (PRD §6;
  session-actions.ts), in a BottomSheet (a centred dialog from 1024 px), code-split and loaded on
  its opener's first intent. Each tap opens it afresh at its rows, or, with `start="swap"`, at the
  swap (the class's × menu row). Plain rows, no lines under them, the pain, swap and entry rows
  with a chevron:
  - I ran it differently, when the run view gives `ondifferent`, which opens its entry sheet over
    this one on the segment at hand (the sheet stays under it: Use there closes both).
  - Skip this interval (or the warm-up, the cool-down, this recovery, this part), in a run with
    another segment still to log, moves to it (`skipTo`); Skip to the cool-down, while a planned
    cool-down is still to run, moves to that (happenedSkips). Nothing is recorded: what is
    skipped stays unlogged, and Done counts it open.
  - Swap, where a lighter choice exists (`swapOptions`), opens its options in this sheet, Back
    returning to the rows. In a run, Swap to a zone 2 bike ends the run where it is (its finish,
    or its abandon when nothing was run) and starts the bike session in its place, then opens
    /workout/session. In a class, a lighter type goes to the class view (`onlighter`), which
    sets its type field; nothing is sent until Save.
  - Something hurts opens the pain sheet over it (PainSheet.svelte, loaded then) in its session
    form. Its one choice, End the workout here, sends the report (sessionPain) and opens Finish
    (`onfinish`).
  - Ask the coach, as in the exercise sheet.
  Everything works offline, and each change is one dispatch, written on the device first.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import type { ChunkLoad } from '#lib/client/workout/active.svelte.ts';
	import { WORKOUT_PATHS } from '#lib/client/workout/kinds.ts';
	import type { WorkoutStore, WriteOutcome } from '#lib/client/workout/store.ts';
	import {
		OTHER_SESSION_KIND_LABEL,
		type OtherSessionKind
	} from '#lib/domain/training/vocabulary.ts';
	import { SESSION_ACTION_COPY } from '#lib/domain/workout/copy.ts';
	import type { WorkoutView } from '#lib/domain/workout/index.ts';
	import type { PainChoice } from '#lib/domain/workout/substitution.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { ASK_QUESTIONS, askHref } from '#lib/ui/ask-link.ts';
	import type { PainDetails } from './actions.ts';
	import MenuRow from './MenuRow.svelte';
	import type PainSheet from './PainSheet.svelte';
	import {
		bikeStart,
		happenedSkips,
		runEnd,
		sessionPain,
		swapOptions,
		type SwapChoice
	} from './session-actions.ts';

	interface Props {
		view: WorkoutView;
		/** A new object per tap: each opens the sheet afresh. */
		request: object;
		store: WorkoutStore;
		/** The page's chunk loader, for the pain sheet. */
		load: ChunkLoad;
		/** Skip's segment (run-log.ts nextToLog); null hides Skip, and is always null for a class. */
		skipTo: number | null;
		/** I ran it differently: the run view opens its entry sheet over this one; left out, no row. */
		ondifferent?: () => void;
		/** Where it opens: its rows (the default), or straight into the swap (the class's × menu). */
		start?: 'menu' | 'swap';
		/** A run's planned minutes still to run (run-log.ts minutesToRun); null when unknown or in a class. */
		minutesLeft: number | null;
		/** A class's type as its fields show it; null in a run. */
		sessionKind: OtherSessionKind | null;
		/** A lighter class type picked: the class view sets its type field. */
		onlighter: (kind: OtherSessionKind) => void;
		/** Opens Finish, after End the workout here. */
		onfinish: () => void;
	}

	let {
		view,
		request,
		store,
		load,
		skipTo,
		ondifferent,
		start = 'menu',
		minutesLeft,
		sessionKind,
		onlighter,
		onfinish
	}: Props = $props();

	let open = $state(false);
	let swapping = $state(false);
	$effect.pre(() => {
		void request;
		open = true;
		swapping = untrack(() => start) === 'swap';
	});

	const title = $derived(SESSION_ACTION_COPY.title[view.workout.kind === 'run' ? 'run' : 'other']);
	const skips = $derived(happenedSkips(view, skipTo));
	const swapWords = $derived(
		SESSION_ACTION_COPY.swap[view.workout.kind === 'run' ? 'run' : 'other']
	);
	const options = $derived(swapOptions(view, sessionKind, minutesLeft));
	const choiceLabel = (choice: SwapChoice) =>
		choice.to === 'bike'
			? `${SESSION_ACTION_COPY.swap.bike} · ${choice.minutes} min`
			: OTHER_SESSION_KIND_LABEL[choice.kind];

	let Pain = $state.raw<typeof PainSheet | null>(null);
	let hurting = $state(false);

	function hurts() {
		void load(() => import('./PainSheet.svelte')).then((module) => {
			if (module) [Pain, hurting] = [module.default, true];
		});
	}

	function goTo(position: number | null) {
		if (position !== null) store.dispatch({ type: 'goTo', workoutId: view.workout.id, position });
		open = false;
	}

	function report(_choice: PainChoice, details: PainDetails) {
		store.dispatch(sessionPain(view, details, new Date().toISOString()));
		open = false;
		onfinish();
	}

	/**
	 * Swap to the bike: the run ends and the bike starts, both dispatched before either is awaited
	 * (the first ends the run in memory, so the second may start); then the page moves to the
	 * class route, which shows the bike. Another tab's workout refuses the start: the run is still
	 * ended, and the page shows it completed.
	 */
	async function swapToBike(minutes: number) {
		const before = view;
		const kit = before.kit;
		open = false;
		if (kit?.kind !== 'run') return;
		const at = Date.now();
		const ended = store.dispatch(...runEnd(before, at)).saved;
		let started: Promise<WriteOutcome>;
		try {
			started = store.dispatch(...bikeStart(before, kit, minutes, at)).saved;
		} catch {
			return;
		}
		if ((await ended) === 'saved' && (await started) === 'saved')
			location.replace(WORKOUT_PATHS.other);
	}

	function swapTo(choice: SwapChoice) {
		if (choice.to === 'bike') return void swapToBike(choice.minutes);
		onlighter(choice.kind);
		open = false;
	}
</script>

<BottomSheet bind:open {title} data-testid="session-actions-sheet">
	{#if swapping}
		<div class="body" data-testid="session-swap">
			<p class="note">{swapWords.note}</p>
			<div class="rows">
				{#each options as choice (choice.to === 'bike' ? 'bike' : choice.kind)}
					<MenuRow onclick={() => swapTo(choice)} data-testid="session-swap-option"
						>{choiceLabel(choice)}</MenuRow
					>
				{/each}
			</div>
			<button type="button" class="back" onclick={() => (swapping = false)}>
				{SESSION_ACTION_COPY.swap.back}
			</button>
		</div>
	{:else}
		<div class="body">
			<div class="rows">
				{#if ondifferent}
					<MenuRow opens onclick={ondifferent} data-testid="happened-entry"
						>{SESSION_ACTION_COPY.differently}</MenuRow
					>
				{/if}
				{#if skips.skip !== null}
					<MenuRow onclick={() => goTo(skipTo)} data-testid="session-action-skip"
						>{skips.skip}</MenuRow
					>
				{/if}
				{#if skips.coolDown !== null}
					<MenuRow onclick={() => goTo(skips.coolDown)} data-testid="session-action-cool-down"
						>{SESSION_ACTION_COPY.coolDown}</MenuRow
					>
				{/if}
				{#if options.length > 0}
					<MenuRow next onclick={() => (swapping = true)} data-testid="session-action-swap"
						>{swapWords.label}</MenuRow
					>
				{/if}
				<MenuRow opens onclick={hurts} data-testid="session-action-pain"
					>{SESSION_ACTION_COPY.pain.label}</MenuRow
				>
				<ListRow
					icon="coach"
					title="Ask the coach"
					subtitle={ASK_QUESTIONS.workout}
					href={askHref(ASK_QUESTIONS.workout, 'workout', { type: 'workout', id: view.workout.id })}
					data-testid="ask-coach"
				/>
			</div>
		</div>
	{/if}
</BottomSheet>

{#if Pain}
	<Pain bind:open={hurting} {view} onreport={report} />
{/if}

<style>
	.body {
		display: grid;
	}

	/* The swap's note: a secondary line over its options, 16 under it. */
	.note {
		margin: 0 0 var(--space-4);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* Back, a text link under the options: a 44 px box each way, the words where the line is. */
	.back {
		justify-self: start;
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		text-align: start;
		margin: var(--space-2) 0 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-secondary);
		font: var(--type-secondary);
		cursor: pointer;
	}

	.back:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.back:hover {
			color: var(--color-text);
		}
	}
</style>
