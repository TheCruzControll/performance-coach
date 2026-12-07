<!--
  @component
  The workout's finish (v2/10g, spec 9.2 and 9.3; a run's and a class's, v2/13b), the whole screen
  in focus mode, loaded by the Shell when Finish is asked for or the workout is finished (it
  replaced FinishSheet and Summary there; both stay for Fix only). Anchored at the foot, as the
  set screen: 'Done', a line, three facts and one filled button with one link. By kind (v2/13b):
  - strength: the facts above, its open sets and new-best sentences, the average effort as the
    session RPE;
  - a run: its Distance, Time and Interval pace (or Pace), the open-segments sentence, and between
    the facts and Finish the one effort question, 'How hard was the run?' (1 to 10, Leave it out):
    a pick is the run's own run.log at once, so a reload keeps it, and Finish carries it as the
    session RPE;
  - a class has no Done (its How was it? ends it); its Finished shows its Effort and first two
    metrics.
  The document's title is its own, 'Done · Workout' (or Run, Session) · Performance Coach.
  - Done (F1, no `completed`), before Finish: the line is the title and the duration (the
    stopwatch's, or the time logged when that is more; its minutes a button that changes it, D13),
    then a sentence: how many planned working sets Finish leaves open (counted as the Sets fact
    counts them), else a new best's (F2), else none.
    The facts (finish.ts finishFacts): the sets against the plan, the heaviest weight or the new
    best, the average effort. Finish sends the workout.finish through the store, as the finish
    sheet's Done did, with the duration, the note and the average effort as the session RPE (Q2);
    online, once the server has it within about 300 ms, the History detail opens; otherwise the
    page shows Finished. A tap before the store opens waits for it, and is taken back if Done is
    left first; a second tap sends nothing.
    'Add a note' opens a sheet that keeps the note for Finish (titled 'A note on {the workout}',
    the exercise note's shape). The way back to the workout is the top line's (TopLine's `back`,
    D12), and Escape.
  - Finished (F3, `completed`): the same heading and facts, the line saying where the workout is
    (finish.ts finishedLine): nothing while this device is still writing the finish; then synced
    (the title and duration, a new best's sentence, and 'See it in history'), saved on this
    device (on its way, waiting for a connection, or a change needing a look), or, when this
    device refused the finish (or another change), one red line with Try again, which writes that
    same finish again and never a second one, the focus then on the heading. The line keeps the
    room of its tallest words, so 'Done' never moves as the sync confirms. Back to Today is the
    filled button. It renders from IndexedDB and the precache alone, so it works offline and after
    an offline reload.
  Its section is the region named 'Done'; the heading takes the focus as Done opens, and as
  Finished follows Finish.
-->
<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { StoreWrite } from '#lib/client/workout/active.svelte.ts';
	import type { WorkoutStore } from '#lib/client/workout/store.ts';
	import type { WorkoutView } from '#lib/domain/workout/index.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import EffortRow from '#lib/ui/workout/EffortRow.svelte';
	import {
		FINISHED_WORDS,
		inSentence,
		minutesLabel,
		openSetsLine,
		SAVED_HERE
	} from '#lib/ui/workout/set-screen-words.ts';
	import { onMount, tick, untrack } from 'svelte';
	import {
		DURATION_MINUTES,
		durationHint,
		durationWords,
		fieldMinutes,
		finishedLine,
		finishFacts,
		finishMutation,
		finishRpe,
		finishValues,
		finishWorkout,
		noteOf,
		NOTES_MAX,
		openSegments,
		openSegmentsLine,
		openWorkingSets,
		otherFacts,
		recordLine,
		RUN_EFFORT_LEGEND,
		runFacts,
		summaryOf,
		unitsOf,
		type FinishedFrom
	} from './finish.ts';
	import { runFieldMutation } from './run/run-log.ts';

	interface Props {
		view: WorkoutView;
		/** Done: Finish's write through the page's store, now or once it opens. */
		write?: StoreWrite;
		/** Done: Finish was sent (the page shows Finished, or History). */
		onfinish?: () => void;
		/** Done: back to the workout (Escape; the top line's back link is the Shell's). */
		onback?: () => void;
		/**
		 * Finished: the sync status, what this device could not save (Try again) and what it is still
		 * writing.
		 */
		completed?: FinishedFrom & { store: WorkoutStore | null };
		/** Finished right after Finish on this page: the heading takes the focus. */
		landed?: boolean;
	}

	let { view, write, onfinish, onback, completed, landed = false }: Props = $props();

	/** Done's moment: its duration, its hint and its facts are read as it opens. */
	const opened = Date.now();
	const start = untrack(() => finishValues(view, opened));
	const summary = $derived(summaryOf(view, opened));
	const kind = $derived(view.workout.kind);
	const facts = $derived(
		kind === 'run'
			? runFacts(view, unitsOf(view).distance)
			: kind === 'other'
				? otherFacts(view)
				: finishFacts(view, summary)
	);
	const title = $derived(view.workout.title);
	/** The page's title for this screen, whichever kind of workout it ends. */
	const documentTitle = $derived(
		`Done · ${kind === 'run' ? 'Run' : kind === 'other' ? 'Session' : 'Workout'} · Performance Coach`
	);

	// ---- Done (F1) ----------------------------------------------------------------------------

	let durationSeconds = $state(start.durationSeconds);
	let note = $state(start.notes);
	/** What Finish leaves open: the working sets of a workout, the planned segments of a run. */
	const left = $derived(
		completed
			? 0
			: kind === 'run'
				? openSegments(view)
				: kind === 'strength'
					? openWorkingSets(view)
					: 0
	);
	const sentence = $derived(
		kind === 'run'
			? left > 0
				? openSegmentsLine(left)
				: null
			: kind === 'strength'
				? left > 0
					? openSetsLine(left)
					: recordLine(summary)
				: null
	);

	let sending = false;
	/** Finish's write while it waits for the store: taken back as Done goes (Escape, the back link). */
	let takeBack = () => {};
	function finish() {
		if (!write || sending) return;
		sending = true;
		const { id } = view.workout;
		takeBack = write((store) => {
			const fields = { durationSeconds, sessionRpe: finishRpe(view), notes: noteOf(note) };
			// The finish is in the store as this returns: the page shows Finished in the same frame.
			const outcome = finishWorkout(store, finishMutation(id, fields, Date.now()));
			onfinish?.();
			void outcome.then(async (where) => {
				if (where === 'history') await goto(resolve('/(app)/progress/workouts/[[id]]', { id }));
			});
		}, 'finish');
	}

	/**
	 * A run's effort, the one question (spec 9.3): a pick, or Leave it out, is the run's own run.log
	 * at once, through the store, now or as it opens, so a reload keeps it; Finish carries it.
	 */
	function rate(rpe: number | null) {
		write?.((store) => {
			const change = runFieldMutation(view, { rpe }, new Date().toISOString());
			if (change) store.dispatch(change);
		});
	}

	/** Safari never focuses a tapped button: a sheet returns focus to what has it. */
	const focusTapped = (event: MouseEvent) => (event.currentTarget as HTMLElement).focus();

	// The minutes (D13): one stepper, its hint the duration's source while it holds that figure.
	let timing = $state(false);
	const computedMinutes = fieldMinutes(start.durationSeconds);
	const source = untrack(() => durationHint(view, opened));
	let minutes = $state(computedMinutes ?? DURATION_MINUTES[0]);
	const minutesHint = $derived(minutes === computedMinutes ? source : undefined);
	function openMinutes(event: MouseEvent) {
		focusTapped(event);
		minutes = fieldMinutes(durationSeconds) ?? DURATION_MINUTES[0];
		timing = true;
	}
	function useMinutes() {
		durationSeconds = minutes * 60;
		timing = false;
	}

	// The note: kept here for Finish.
	let noting = $state(false);
	let draft = $state('');
	function openNote(event: MouseEvent) {
		focusTapped(event);
		draft = note ?? '';
		noting = true;
	}
	function saveNote() {
		note = noteOf(draft);
		noting = false;
	}

	/** Escape goes back to the workout, unless a sheet or dialog is open: Escape is its. */
	function escape(event: KeyboardEvent) {
		if (event.key !== 'Escape' || completed || !onback) return;
		if (document.querySelector('dialog[open]')) return;
		event.preventDefault();
		onback();
	}

	// ---- Finished (F3) ------------------------------------------------------------------------

	/** Where the workout is (finish.ts finishedLine): no words until this device's write answers. */
	const line = $derived(
		completed ? finishedLine(view.workout.id, completed, navigator.onLine) : null
	);
	/**
	 * Try again writes the refused change under its own id, the finish with it: never a second
	 * finish. Once it lands the button goes, and the focus, left on nothing, goes to the heading.
	 */
	async function retry(id: string) {
		if ((await completed?.store?.retry(id)) !== 'saved') return;
		await tick();
		const focused = document.activeElement;
		if (!focused || focused === document.body) heading.focus({ preventScroll: true });
	}
	const doneLine = $derived(
		summary.durationSeconds !== null
			? `${title} · ${durationWords(summary.durationSeconds)}`
			: title
	);
	/** Every line Finished can show without a tap: each keeps its room, so the heading stays. */
	const lines = $derived([
		{ first: doneLine, then: recordLine(summary) },
		...[FINISHED_WORDS.syncing, FINISHED_WORDS.offline, FINISHED_WORDS.attention].map((then) => ({
			first: `${title} · ${SAVED_HERE}`,
			then
		}))
	]);

	// ---- The focus ----------------------------------------------------------------------------

	let heading: HTMLElement;
	onMount(() => {
		if (!completed || landed) heading.focus({ preventScroll: true });
		return () => takeBack();
	});
</script>

<svelte:head>
	<title>{documentTitle}</title>
</svelte:head>

<svelte:window onkeydown={escape} />

<section
	class="finish"
	aria-labelledby="finish-title"
	data-state={completed ? 'finished' : 'done'}
	data-testid={completed ? 'workout-summary' : 'finish-sheet'}
>
	<div class="room" aria-hidden="true"></div>
	<div class="summary" data-testid={completed ? undefined : 'workout-summary'}>
		<h2 id="finish-title" class="title" tabindex="-1" bind:this={heading}>Done</h2>
		{#if completed}
			<div class="lines">
				{#each lines as ghost, i (i)}
					<p class="line ghost" aria-hidden="true">
						<span class="secondary">{ghost.first}</span>{#if ghost.then}<br /><span class="text"
								>{ghost.then}</span
							>{/if}
					</p>
				{/each}
				{#if line?.state === 'not-saved'}
					<p class="line error" role="alert" data-testid="summary-not-saved">
						{line.words}
					</p>
				{:else if line?.state === 'synced'}
					<p class="line" data-testid="summary-synced">
						<span class="secondary">{doneLine}</span>{#if lines[0]?.then}<br /><span class="text"
								>{lines[0].then}</span
							>{/if}
					</p>
				{:else if line?.state === 'saved-here'}
					<p class="line" data-testid="summary-saved-here">
						<span class="secondary">{title} · {SAVED_HERE}</span><br /><span class="text"
							>{line.words}</span
						>
					</p>
				{/if}
			</div>
		{:else}
			<p class="line">
				<span class="secondary"
					>{title} ·
					<button
						type="button"
						class="minutes"
						aria-haspopup="dialog"
						onclick={openMinutes}
						data-testid="finish-minutes"
						>{durationSeconds !== null ? durationWords(durationSeconds) : 'Add the time'}<span
							class="visually-hidden">, change</span
						></button
					></span
				>{#if sentence}<br /><span class="text" data-testid="finish-sentence">{sentence}</span>{/if}
			</p>
		{/if}
	</div>
	<ul class="facts" class:before-effort={kind === 'run' && !completed} data-testid="finish-facts">
		{#each facts as fact, i (i)}
			<li class="fact" data-testid="finish-fact">
				<span class="label">{fact.label}</span>
				<span class="value">{fact.value}</span>
			</li>
		{/each}
	</ul>
	{#if kind === 'run' && !completed}
		<div class="effort-block">
			<EffortRow
				scale="ten"
				clearable
				legend={RUN_EFFORT_LEGEND}
				value={view.run?.rpe ?? null}
				onpick={rate}
				onclear={() => rate(null)}
			/>
		</div>
	{/if}
	<div
		class="action"
		data-link={!line || line.state === 'synced' || line.state === 'not-saved' ? '' : undefined}
	>
		{#if completed}
			<Button size="lg" block href={resolve('/(app)/today')} data-testid="back-to-today"
				>Back to Today</Button
			>
			{#if line?.state === 'not-saved'}
				{@const { id } = line}
				<button
					type="button"
					class="link"
					onclick={() => void retry(id)}
					data-testid="summary-retry">Try again</button
				>
			{:else if line?.state === 'synced'}
				<a
					class="link"
					href={resolve('/(app)/progress/workouts/[[id]]', { id: view.workout.id })}
					data-testid="view-in-history">See it in history</a
				>
			{/if}
		{:else}
			<Button size="lg" block onclick={finish} data-testid="finish-done">Finish</Button>
			<button
				type="button"
				class="link"
				aria-haspopup="dialog"
				onclick={openNote}
				data-testid="summary-notes">{note ? 'Change the note' : 'Add a note'}</button
			>
		{/if}
	</div>
</section>

{#if !completed}
	<BottomSheet bind:open={timing} title="Duration" hideTitle data-testid="finish-minutes-sheet">
		<NumberStepper
			label="Minutes"
			unit="min"
			value={minutes}
			min={DURATION_MINUTES[0]}
			max={DURATION_MINUTES[1]}
			bigStep={5}
			chars={4}
			hint={minutesHint}
			onchange={(value) => (minutes = value)}
			data-testid="finish-minutes-stepper"
		/>
		{#snippet footer()}
			<Button size="lg" block onclick={useMinutes} data-testid="use-minutes"
				>{minutesLabel(minutes)}</Button
			>
		{/snippet}
	</BottomSheet>
	<!-- The workout's note takes the exercise note's shape (v2/11k, Paper D6). -->
	<BottomSheet
		bind:open={noting}
		title={`A note on ${inSentence(title)}`}
		data-testid="finish-note-sheet"
	>
		<TextArea
			label="Note"
			hideLabel
			rows={4}
			maxlength={NOTES_MAX}
			bind:value={draft}
			data-testid="finish-note"
		/>
		<div class="note-action">
			<Button size="lg" block onclick={saveNote} data-testid="save-note">Save note</Button>
		</div>
	</BottomSheet>
{/if}

<style>
	/* The column's whole width whatever sits beside it: Done's sheets are its siblings. The Shell's
	   `.columns` is a plain flex column (v2/13f), which stretches its children; `align-self` keeps
	   that where a rule above it would not. */
	.finish {
		display: flex;
		flex: 1;
		flex-direction: column;
		align-self: stretch;
		min-width: 0;
	}

	.room {
		flex: 1;
	}

	/* The button 28 under the note's field, as the exercise's note (Paper D6). */
	.note-action {
		margin-top: var(--space-7);
	}

	/* Paper "S5 Finished" › Summary: gap 8, 36 under it, the gutter at the sides. */
	.summary {
		display: grid;
		gap: var(--space-2);
		padding: 0 max(var(--gutter), var(--safe-right)) var(--space-9)
			max(var(--gutter), var(--safe-left));
	}

	/* Hubot 56/60. It takes the focus as the screen opens, with no ring: it is no control. */
	.title {
		font: var(--type-display);
		letter-spacing: var(--tracking-display-lg);
		color: var(--color-text);
		outline: none;
	}

	/* 17/26, 12 under the heading: its first part secondary, a break, then the sentence. */
	.line {
		padding-top: var(--space-3);
		font: var(--type-body);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.secondary {
		color: var(--color-text-secondary);
	}

	.line.error {
		color: var(--color-danger);
	}

	/* Finished's line in one cell with every line it can turn to, the tallest keeping its room. */
	.lines {
		display: grid;
	}

	.lines > * {
		grid-area: 1 / 1;
	}

	.ghost {
		visibility: hidden;
	}

	/* The minutes, in the line: a 44 px target on its 26 px line, the line's height unchanged. */
	.minutes {
		display: inline-block;
		min-height: var(--touch-target);
		margin-block: calc((1lh - var(--touch-target)) / 2);
		padding: calc((var(--touch-target) - 1lh) / 2) 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: inherit;
		font: inherit;
		font-variant-numeric: lining-nums tabular-nums;
		cursor: pointer;
	}

	/* Paper › Facts: rows 56 tall, a hairline under each but the last, 40 under them. */
	.facts {
		padding: 0 max(var(--gutter), var(--safe-right)) var(--space-10)
			max(var(--gutter), var(--safe-left));
	}

	/* A run's Done: Paper's facts are 200 tall, so 32 under them, the effort question following. */
	.facts.before-effort {
		padding-bottom: var(--space-8);
	}

	/* Paper › Effort: the question under the facts, 36 above the action. */
	.effort-block {
		padding: 0 max(var(--gutter), var(--safe-right)) var(--space-9)
			max(var(--gutter), var(--safe-left));
	}

	.fact {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		min-height: 3.5rem; /* 56, Paper */
		padding-block: var(--space-2);
		border-bottom: 1px solid var(--color-hairline);
	}

	.fact:last-child {
		border-bottom: 0;
	}

	.label {
		flex: 1 1 auto;
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18 */
		color: var(--color-text-secondary);
	}

	.value {
		flex: 0 1 auto;
		min-width: 0;
		font: var(--type-row);
		font-variant-numeric: lining-nums tabular-nums;
		color: var(--color-text);
		text-align: end;
		overflow-wrap: anywhere;
	}

	/* Paper › Action: gap 20, 40 under the link above the home indicator; with no link, 82, so the
	   filled button keeps its place (E10). */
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

	.action[data-link] {
		padding-bottom: max(var(--space-10), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	/* The one link, centred: its box the 44 px target, the 22 px line where Paper draws it. */
	.link {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		align-self: center;
		margin-block: calc((1.375rem - var(--touch-target)) / 2);
		min-height: var(--touch-target);
		padding: 0 var(--space-2);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text-secondary);
		font: var(--type-secondary);
		text-decoration: none;
		cursor: pointer;
	}

	@media (hover: hover) and (pointer: fine) {
		.link:hover,
		.minutes:hover {
			color: var(--color-text);
		}
	}
</style>
