<!--
  @component
  The exercise sheet (v2/11f, Paper C5–C8): the set screen's exercise line opens it, titled by the
  exercise, in a BottomSheet (a centred dialog from 1024 px), code-split and loaded on the line's
  first intent. Each tap opens it afresh at its rows, in Paper's order, each a sentence with a
  chevron:
  - Swap it for today opens the kit's alternatives (AlternativeList, ranked for equipment that is
    unavailable, which is the reason the swap records); choosing one swaps the exercise for this
    session only. "Add my own" and, when nothing fits, Add my own exercise hand the form to the
    strength view (`onaddown`: a screen in the set's place, actions.ts replaceWithOwn) and Skip
    skips its remaining sets and moves on.
  - Plates for 100 kg (an exercise loaded with a bar or plates, `request.plates`) opens the plate
    calculator over this sheet at the set at hand's weight (`onplates`; the strength view hosts it).
  - Ask the coach about it opens Coach with 'Can we change today's workout?' about this workout (a
    link: ui/ask-link.ts, so the workout loads no coach module; the workout stays on the device).
  - Don't give me this again opens the same alternatives as "Pick a replacement", then asks first:
    Cancel changes nothing, and only the confirmation sends the dislike, which also stops it being
    prescribed.
  This hurts and Skip exercise are What happened?'s now. No row goes Back: Escape and × close the
  whole sheet. Everything comes from the start kit, so it all works offline. Each change is one
  dispatch, written on the device first.
-->
<script lang="ts">
	import type { WorkoutStore } from '#lib/client/workout/store.ts';
	import { ASK_QUESTIONS, askHref } from '#lib/ui/ask-link.ts';
	import { ALTERNATIVES_COPY, dislikeConfirmation } from '#lib/domain/workout/copy.ts';
	import type { KitAlternative, WorkoutView } from '#lib/domain/workout/index.ts';
	import { slotAt } from '#lib/domain/workout/selectors.ts';
	import { effectsOf } from '#lib/domain/workout/substitution.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import { inSentence } from '#lib/ui/workout/set-screen-words.ts';
	import { tick } from 'svelte';
	import { alternativesFor, dislike, skipExercise, substitute } from './actions.ts';
	import type { SwapAction } from './actions.ts';
	import AlternativeList from './AlternativeList.svelte';
	import MenuRow from './MenuRow.svelte';
	import type { PlatesRequest } from './sheet-rows.ts';
	import { platesLabel } from './sheet-words.ts';

	interface Props {
		view: WorkoutView;
		/**
		 * The exercise line's slot and its plates, a new object per tap: each opens the sheet afresh.
		 * `plates` is the calculator's request for the set at hand, or false for an exercise with
		 * no bar or plates.
		 */
		request: { position: number; plates: PlatesRequest | false };
		store: WorkoutStore;
		/** Add my own exercise, in place of the one at `position` for this session: the form. */
		onaddown: (position: number) => void;
		/** Plates for the set at hand: the calculator, over this sheet. */
		onplates: (request: PlatesRequest) => void;
		/** The plates row's first touch: fetch the calculator. */
		onplatesintent?: () => void;
	}

	let { view, request, store, onaddown, onplates, onplatesintent }: Props = $props();

	type Step =
		| { kind: 'menu' }
		| { kind: 'swap'; action: Extract<SwapAction, 'machine_unavailable' | 'dislike'> }
		| { kind: 'confirm'; replacement: KitAlternative };

	let open = $state(false);
	let step = $state.raw<Step>({ kind: 'menu' });
	let body: HTMLDivElement | undefined = $state();
	$effect.pre(() => {
		void request;
		step = { kind: 'menu' };
		open = true;
	});

	const position = $derived(request.position);
	const slot = $derived(slotAt(view, position));
	const name = $derived((slot && view.exercises[slot.exerciseId]?.name) ?? 'Exercise');
	const alternatives = $derived(
		step.kind === 'swap' && slot ? alternativesFor(slot, step.action) : []
	);

	/** Moves to a step, focus on its safe control: its first row, and C8's Cancel. */
	async function go(next: Step) {
		step = next;
		await tick();
		const safe = next.kind === 'confirm' ? '[data-testid="dislike-cancel"]' : 'button';
		body?.querySelector<HTMLElement>(safe)?.focus();
	}

	function send(...actions: Parameters<WorkoutStore['dispatch']>) {
		store.dispatch(...actions);
		open = false;
	}

	const now = () => new Date().toISOString();

	function skip() {
		const { mutation, followUps } = skipExercise(view, position, now());
		send(mutation, ...followUps);
	}

	function pick(action: SwapAction, alternative: KitAlternative) {
		const to = alternative.exercise.id;
		if (action === 'dislike') return void go({ kind: 'confirm', replacement: alternative });
		send(substitute(view, position, to, action, now()));
	}

	// Add my own exercise: the strength view draws the form in the set's place.
	function addOwn() {
		open = false;
		onaddown(position);
	}

	/** The plates row opens a calculator over this sheet, which gives the focus back to the row. */
	function weigh(plates: PlatesRequest) {
		return (event: MouseEvent) => {
			// Safari never focuses a tapped button.
			(event.currentTarget as HTMLElement).focus();
			onplates(plates);
		};
	}

	const confirmation = $derived(
		step.kind === 'confirm' && slot
			? dislikeConfirmation(
					inSentence(name),
					inSentence(step.replacement.exercise.name),
					effectsOf('dislike', slot).changesProgram
				)
			: null
	);
	const title = $derived.by(() => {
		if (step.kind === 'confirm') return `No more ${inSentence(name)}?`;
		if (step.kind !== 'swap') return name;
		if (alternatives.length === 0) return ALTERNATIVES_COPY.empty.title;
		return step.action === 'dislike' ? ALTERNATIVES_COPY.dislike.title : `Swap ${inSentence(name)}`;
	});
</script>

<BottomSheet bind:open {title} data-testid="exercise-actions-sheet">
	<div bind:this={body}>
		{#if step.kind === 'menu'}
			<div class="rows">
				<MenuRow
					next
					onclick={() => go({ kind: 'swap', action: 'machine_unavailable' })}
					data-testid="action-machine_unavailable">Swap it for today</MenuRow
				>
				{#if request.plates}
					<MenuRow
						opens
						onclick={weigh(request.plates)}
						onpointerdown={onplatesintent}
						data-testid="action-plates"
						>{platesLabel(request.plates.target, request.plates.unit)}</MenuRow
					>
				{/if}
				<MenuRow
					next
					href={askHref(ASK_QUESTIONS.workout, 'workout', { type: 'workout', id: view.workout.id })}
					data-testid="ask-coach">Ask the coach about it</MenuRow
				>
				<MenuRow
					next
					onclick={() => go({ kind: 'swap', action: 'dislike' })}
					data-testid="action-dislike">Don’t give me this again</MenuRow
				>
			</div>
		{:else if step.kind === 'swap' && slot}
			{@const action = step.action}
			{#if alternatives.length > 0}
				<p class="sentence">{ALTERNATIVES_COPY[action].note}</p>
			{/if}
			<AlternativeList
				{alternatives}
				blocked={slot.kit?.blocked ?? []}
				onchoose={(alternative) => pick(action, alternative)}
				skipLabel={`Skip ${inSentence(name)}`}
				onskip={skip}
				onaddown={addOwn}
			/>
		{:else if step.kind === 'confirm' && confirmation}
			{@const to = step.replacement.exercise.id}
			<p class="sentence confirm" data-testid="dislike-confirmation">{confirmation}</p>
			<div class="action">
				<Button
					size="lg"
					block
					variant="secondary"
					onclick={() => send(dislike(view, position, to, now()))}
					data-testid="dislike-confirm">Stop giving it to me</Button
				>
				<Button variant="link" onclick={() => (open = false)} data-testid="dislike-cancel"
					>Cancel</Button
				>
			</div>
		{/if}
	</div>
</BottomSheet>

<style>
	.rows {
		display: grid;
	}

	/* C6's sentence, 16 above the rows; C8's, 28 above its button (Paper). */
	.sentence {
		margin-bottom: var(--space-4);
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.confirm {
		margin-bottom: var(--space-7);
	}

	.action {
		display: grid;
		justify-items: center;
		gap: var(--space-2);
	}
</style>
