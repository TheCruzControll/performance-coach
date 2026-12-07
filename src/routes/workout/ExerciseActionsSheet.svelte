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
  - Add a note, or Change the note (v2/11k, Paper D6) opens a step with the exercise's note in a
    field, focused: Save note sends one exercise.note (the text trimmed, none when emptied, which
    clears it) and closes; unchanged text sends nothing. It works offline, in the outbox, and the
    row says Change the note at once. A note follows its exercise: after a swap the new one has none.
  - Ask the coach about it opens Coach with 'Can we change today's workout?' about this workout (a
    link: ui/ask-link.ts, so the workout loads no coach module; the workout stays on the device).
  - Don't give me this again opens the same alternatives as "Pick a replacement", then asks first:
    Cancel changes nothing, and only the confirmation sends the dislike, which also stops it being
    prescribed.
  This hurts and Skip exercise are What happened?'s now, so they are here only where What happened?
  is not: with no planned set at hand (an extra set, or every planned set done), as Something hurts
  (the pain sheet, over this one) and Skip this exercise. No row goes Back: Escape and × close the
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
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import { inSentence } from '#lib/ui/workout/set-screen-words.ts';
	import { tick } from 'svelte';
	import {
		alternativesFor,
		dislike,
		NOTE_MAX,
		noteExercise,
		skipExercise,
		substitute
	} from './actions.ts';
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
		 * no bar or plates. `more` is no planned set at hand (an extra set, or every planned set
		 * done): What happened? is not there, so Something hurts and Skip this exercise are.
		 */
		request: { position: number; plates: PlatesRequest | false; more: boolean };
		store: WorkoutStore;
		/** Add my own exercise, in place of the one at `position` for this session: the form. */
		onaddown: (position: number) => void;
		/** Plates for the set at hand: the calculator, over this sheet. */
		onplates: (request: PlatesRequest) => void;
		/** The plates row's first touch: fetch the calculator. */
		onplatesintent?: () => void;
		/** Something hurts, with no planned set at hand: the pain sheet, over this one. */
		onpain: (event: MouseEvent) => void;
	}

	let { view, request, store, onaddown, onplates, onplatesintent, onpain }: Props = $props();

	type Step =
		| { kind: 'menu' }
		| { kind: 'swap'; action: Extract<SwapAction, 'machine_unavailable' | 'dislike'> }
		| { kind: 'note' }
		| { kind: 'confirm'; replacement: KitAlternative };

	let open = $state(false);
	let step = $state.raw<Step>({ kind: 'menu' });
	let body: HTMLDivElement | undefined = $state();
	/**
	 * The view as it was when a change was sent: the sheet is still drawn while it closes, and
	 * must not redraw with the new slot's words (the swapped exercise's name, its own alternatives).
	 */
	let held = $state.raw<WorkoutView | null>(null);
	/** The note step's text: the exercise's note as the step opens, then what the owner types. */
	let draft = $state('');
	$effect.pre(() => {
		void request;
		step = { kind: 'menu' };
		held = null;
		draft = '';
		open = true;
	});

	const position = $derived(request.position);
	const shown = $derived(held ?? view);
	const slot = $derived(slotAt(shown, position));
	const name = $derived((slot && shown.exercises[slot.exerciseId]?.name) ?? 'Exercise');
	const alternatives = $derived(
		step.kind === 'swap' && slot ? alternativesFor(slot, step.action) : []
	);

	/** Moves to a step, focus on its safe control: its first row, C8's Cancel, D6's field. */
	async function go(next: Step) {
		step = next;
		await tick();
		const safe =
			next.kind === 'confirm'
				? '[data-testid="dislike-cancel"]'
				: next.kind === 'note'
					? 'textarea'
					: 'button';
		body?.querySelector<HTMLElement>(safe)?.focus();
	}

	function send(...actions: Parameters<WorkoutStore['dispatch']>) {
		held = view;
		open = false;
		store.dispatch(...actions);
	}

	const now = () => new Date().toISOString();

	function skip() {
		const { mutation, followUps } = skipExercise(view, position, now());
		send(mutation, ...followUps);
	}

	/** The row opens D6 with the note as it is now. */
	function openNote() {
		draft = slot?.note ?? '';
		void go({ kind: 'note' });
	}

	/** Save note: unchanged text sends nothing; the trimmed text, or none when emptied, is sent. */
	function saveNote() {
		// A second tap while the sheet closes would send it twice.
		if (!open) return;
		if (draft.trim() === (slot?.note ?? '')) open = false;
		else send(noteExercise(view, position, draft, now()));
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

	/** A row that opens a sheet over this one, which gives the focus back to the row. */
	function over(opens: (event: MouseEvent) => void) {
		return (event: MouseEvent) => {
			// Safari never focuses a tapped button.
			(event.currentTarget as HTMLElement).focus();
			opens(event);
		};
	}

	/** The plates row opens a calculator over this sheet, which gives the focus back to the row. */
	const weigh = (plates: PlatesRequest) => over(() => onplates(plates));

	const confirmation = $derived(
		step.kind === 'confirm' && slot
			? dislikeConfirmation(
					inSentence(name),
					inSentence(step.replacement.exercise.name),
					effectsOf('dislike', slot).changesProgram
				)
			: null
	);
	/** C8's sentence is the dialog's description, so a screen reader hears it with the title. */
	const description = $derived(step.kind === 'confirm' ? (confirmation ?? undefined) : undefined);
	const title = $derived.by(() => {
		if (step.kind === 'confirm') return `No more ${inSentence(name)}?`;
		if (step.kind === 'note') return `A note on ${inSentence(name)}`;
		if (step.kind !== 'swap') return name;
		if (alternatives.length === 0) return ALTERNATIVES_COPY.empty.title;
		return step.action === 'dislike' ? ALTERNATIVES_COPY.dislike.title : `Swap ${inSentence(name)}`;
	});
</script>

<BottomSheet bind:open {title} {description} data-testid="exercise-actions-sheet">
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
				<MenuRow next onclick={openNote} data-testid="action-note"
					>{slot?.note ? 'Change the note' : 'Add a note'}</MenuRow
				>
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
				{#if request.more}
					<MenuRow opens onclick={over(onpain)} data-testid="action-pain">Something hurts</MenuRow>
					<MenuRow onclick={skip} data-testid="action-skip">Skip this exercise</MenuRow>
				{/if}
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
				onaddown={action === 'dislike' && alternatives.length > 0 ? undefined : addOwn}
			/>
		{:else if step.kind === 'note'}
			<TextArea
				label={`Note on ${name}`}
				hideLabel
				rows={4}
				maxlength={NOTE_MAX}
				bind:value={draft}
				data-testid="exercise-note"
			/>
			<div class="action note-action">
				<Button size="lg" block onclick={saveNote} data-testid="save-exercise-note"
					>Save note</Button
				>
			</div>
		{:else if step.kind === 'confirm' && confirmation}
			{@const to = step.replacement.exercise.id}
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

	/* C6's sentence, 16 above the rows. */
	.sentence {
		margin-bottom: var(--space-4);
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.action {
		display: grid;
		justify-items: center;
		gap: var(--space-2);
	}

	/* D6: the button 28 under the field (Paper). */
	.note-action {
		margin-top: var(--space-7);
	}
</style>
