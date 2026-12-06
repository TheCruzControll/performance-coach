<!--
  @component
  One completed workout, as rows (Instrument v2, spec v2/16 5 to 7): what was done and how it went.
  A strength session is one row per exercise (sets and its heaviest load), a sentence against the
  plan, What happened (a record, a swap, pain and the plan, one row each) and the owner's note; a
  run is one row per segment and its sentence; a class is its rows (how it felt, each metric, the
  plan). Every number the page used to show stays one tap away, under 'Every set and number' (a
  run's and a class's 'Every number'), closed: the technical figures, each set with its RPE and
  marks, the estimated 1RM, every record with what it beat, swaps, pain with its action and note,
  and the plan line by line. The words are composed on the server (history.server.ts).

  The title takes focus (tabindex -1) when a phone opens the workout, and the page's own way back
  ('History') leads the top line there; from 1024 px the list is beside it and the link is gone.
  An exercise row opens its last times (ExerciseHistorySheet.svelte, loaded on intent),
  shallow-routed (pushState) so Back closes it; a reload shows the detail without it, and clears
  the reloaded entry's sheet so a later Back does not reopen it.

  Fix (spec v2/16 9) ends the top line on a strength session with a set to correct. It is drawn
  after hydration only: it opens a sheet, which needs JavaScript (FixSheet.svelte, loaded when Fix
  is pointed at, focused or pressed).
-->
<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import Icon from '#lib/ui/components/Icon.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type ExerciseHistorySheet from '#lib/ui/workout/ExerciseHistorySheet.svelte';
	import type FixSheet from './FixSheet.svelte';
	import type { PastRow, WorkoutDetailView } from './history.server';
	import PastRows from './PastRows.svelte';

	let { detail }: { detail: WorkoutDetailView } = $props();

	const LIST = resolve('/(app)/progress/workouts/[[id]]', {});
	const { numbers } = $derived(detail);

	let Sheet = $state.raw<typeof ExerciseHistorySheet | null>(null);
	const loadSheet = () =>
		import('#lib/ui/workout/ExerciseHistorySheet.svelte').then((m) => (Sheet = m.default));

	async function openHistory(row: PastRow, event: MouseEvent) {
		const exercise = detail.exercises.find((e) => e.key === row.key);
		if (!exercise) return;
		// WebKit does not focus a clicked button: focus it, so closing the sheet returns focus here.
		(event.currentTarget as HTMLElement).focus();
		if (await loadSheet().catch(() => null))
			pushState('', {
				exerciseHistory: { exerciseId: exercise.exerciseId, name: exercise.exerciseName }
			});
		else toast.show('Couldn’t open its history. Try again.', { tone: 'danger' });
	}

	// ---- Fix ---------------------------------------------------------------------------------

	/** Drawn after hydration only: without JavaScript Fix would do nothing. */
	let mounted = $state(false);
	onMount(() => (mounted = true));

	let Fix = $state.raw<typeof FixSheet | null>(null);
	let fixOpen = $state(false);
	let fixButton = $state<HTMLButtonElement | null>(null);
	const loadFix = () => import('./FixSheet.svelte').then((m) => (Fix = m.default));

	async function openFix(event: MouseEvent) {
		// WebKit does not focus a clicked button: focus it, so closing the sheet returns focus here.
		(event.currentTarget as HTMLElement).focus();
		if (await loadFix().catch(() => null)) fixOpen = true;
		else toast.show('Couldn’t open Fix. Try again.', { tone: 'danger' });
	}

	// A reload keeps an open sheet's state in its history entry, though not in page.state (SvelteKit
	// restores it only with persistState): Back from the next sheet would bring it back. Clear it.
	afterNavigate(({ type }) => {
		if (type === 'enter' && !page.state.exerciseHistory) void replaceState('', {});
	});
</script>

<article
	class="detail"
	class:sentenced={detail.sentence !== null}
	data-kind={detail.kind}
	aria-labelledby="workout-title"
	data-testid="workout-detail"
>
	<a class="back-link back" href={LIST} data-testid="back-to-list">
		<Icon name="chevron-left" size={16} /> History
	</a>
	{#if mounted && detail.fix}
		<button
			type="button"
			class="fix"
			aria-haspopup="dialog"
			bind:this={fixButton}
			onpointerdown={() => void loadFix().catch(() => {})}
			onpointerenter={() => void loadFix().catch(() => {})}
			onfocus={() => void loadFix().catch(() => {})}
			onclick={openFix}
			data-testid="fix-open"
		>
			Fix<span class="visually-hidden"> this session</span>
		</button>
	{/if}
	<h2 id="workout-title" class="title" tabindex="-1">{detail.title}</h2>
	<p class="when" data-testid="workout-when">{detail.when}</p>

	{#if detail.exercises.length > 0}
		<div class="rows">
			<PastRows
				rows={detail.exercises}
				columns="exercise"
				onselect={openHistory}
				onintent={() => void loadSheet().catch(() => {})}
				data-testid="workout-exercises"
			/>
		</div>
	{:else if detail.segments.length > 0}
		<div class="rows">
			<PastRows rows={detail.segments} columns="segment" data-testid="workout-segments" />
		</div>
	{:else if detail.facts.length > 0}
		<div class="rows">
			<PastRows rows={detail.facts} data-testid="workout-metrics" />
		</div>
	{/if}

	{#if detail.sentence}
		<p class="sentence" data-testid="workout-sentence">{detail.sentence}</p>
	{/if}

	{#if detail.happened.length > 0}
		<section class="happened" aria-labelledby="happened-label" data-testid="workout-happened">
			<p class="label" id="happened-label">What happened</p>
			<PastRows rows={detail.happened} />
		</section>
	{/if}

	{#if detail.notes.length > 0}
		<section class="note" aria-labelledby="note-label" data-testid="workout-notes">
			<p class="label" id="note-label">Your note</p>
			{#each detail.notes as note, i (i)}<p class="text">{note}</p>{/each}
		</section>
	{/if}

	<details class="numbers" data-testid="workout-numbers">
		<summary>{numbers.summary}</summary>
		<div class="numbers-body">
			{#if numbers.stats.length > 0}
				<dl class="stats" data-testid="workout-stats">
					{#each numbers.stats as stat (stat.label)}
						<div class="stat">
							<dt class="label">{stat.label}</dt>
							<dd class="value">{stat.value}</dd>
						</div>
					{/each}
				</dl>
			{/if}

			{#each numbers.exercises as exercise (exercise.key)}
				<section class="exercise" data-testid="workout-exercise">
					<h3 class="exercise-name">{exercise.name}</h3>
					{#if exercise.best}<p class="best" data-testid="best-e1rm">{exercise.best}</p>{/if}
					<ol class="sets">
						{#each exercise.sets as set (set.key)}
							<li class="set" data-testid="workout-set">
								<span class="label">{set.label}</span>
								<span class="value">{set.value}</span>
								{#if set.rpe}<span class="rpe">{set.rpe}</span>{/if}
								{#if set.mark}<span class="mark">{set.mark}</span>{/if}
							</li>
						{/each}
					</ol>
				</section>
			{/each}

			{#if numbers.segments.length > 0}
				<section aria-labelledby="segments-label" data-testid="workout-segment-lines">
					<p class="label" id="segments-label">Segments</p>
					<div class="lines">
						{#each numbers.segments as segment (segment.key)}
							<p class="line" data-testid="segment-detail">{segment.label} · {segment.value}</p>
						{/each}
					</div>
				</section>
			{/if}

			{#if numbers.prs.length > 0}
				<section aria-labelledby="records-label" data-testid="workout-prs">
					<p class="label" id="records-label">Records</p>
					<div class="lines">
						{#each numbers.prs as pr, i (i)}<p class="line">{pr}</p>{/each}
					</div>
				</section>
			{/if}

			{#if numbers.substitutions.length > 0}
				<section aria-labelledby="swaps-label" data-testid="workout-substitutions">
					<p class="label" id="swaps-label">Swaps</p>
					<div class="lines">
						{#each numbers.substitutions as swap, i (i)}<p class="line">{swap}</p>{/each}
					</div>
				</section>
			{/if}

			{#if numbers.pain.length > 0}
				<section aria-labelledby="pain-label" data-testid="workout-pain">
					<p class="label" id="pain-label">Pain</p>
					<div class="lines">
						{#each numbers.pain as report (report.key)}
							<div class="report">
								<p class="line">{report.title}</p>
								{#if report.note}<p class="report-note">{report.note}</p>{/if}
							</div>
						{/each}
					</div>
				</section>
			{/if}

			{#if numbers.planned}
				<section aria-labelledby="planned-label" data-testid="workout-planned">
					<p class="label" id="planned-label">Planned against done</p>
					<p class="planned-title">Planned: {numbers.planned.title}</p>
					<dl class="pairs">
						{#each numbers.planned.lines as line, i (i)}
							<div class="pair">
								<dt>{line.label}</dt>
								<dd>{line.value}</dd>
							</div>
						{/each}
					</dl>
				</section>
			{/if}
		</div>
	</details>
</article>

{#if Fix && detail.fix}
	<Fix bind:open={fixOpen} fix={detail.fix} returnTo={() => fixButton} />
{/if}

{#if Sheet}
	<Sheet request={page.state.exerciseHistory ?? null} onclose={() => history.back()} />
{/if}

<style>
	/* One grid places the same markup at both widths (spec v2/16 5.1, 10.1): the way back, the
	   title, the when-line, then the rows and what follows them. A part a workout lacks is an
	   empty row of no height, so nothing spaces itself except by its own padding. */
	.detail {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		grid-template-areas:
			'back fix'
			'title title'
			'when when'
			'rows rows'
			'sentence sentence'
			'happened happened'
			'note note'
			'numbers numbers';
		align-content: start;
		min-width: 0;
		padding-bottom: var(--space-11);
	}

	.back {
		grid-area: back;
	}

	/* The top line's end: as tall as the back link beside it, a hit area wider than the word. */
	.fix {
		grid-area: fix;
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-self: end;
		min-height: var(--touch-target);
		margin: var(--space-3) 0 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		cursor: pointer;
	}

	.fix::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: max(100%, var(--touch-target));
		height: var(--touch-target);
		transform: translate(-50%, -50%);
	}

	.fix:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.fix:hover {
			color: var(--color-text);
		}
	}

	.title {
		grid-area: title;
		margin: 0;
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.title:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.when {
		grid-area: when;
		margin: 0;
		padding-top: var(--space-2);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.rows {
		grid-area: rows;
		min-width: 0;
		padding-top: var(--space-9);
	}

	/* A class's rows start 28 under its title block, a session's and a run's 36 (Paper D4, D1). */
	.detail[data-kind='other'] .rows {
		padding-top: var(--space-7);
	}

	.sentence {
		grid-area: sentence;
		margin: 0;
		padding-top: var(--space-7);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.happened {
		grid-area: happened;
		min-width: 0;
		padding-top: var(--space-11);
	}

	.label {
		margin: 0;
		padding-bottom: var(--space-1-5);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.note {
		grid-area: note;
		display: grid;
		gap: var(--space-1-5);
		padding-top: var(--space-7);
	}

	.note .label {
		padding-bottom: 0;
	}

	.text {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text);
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	/* ---- Every set and number ---- */

	.numbers {
		grid-area: numbers;
		min-width: 0;
		padding-top: var(--space-9);
	}

	summary {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		list-style: none;
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-sm);
	}

	@media (hover: hover) and (pointer: fine) {
		summary:hover {
			color: var(--color-text-secondary);
		}
	}

	.numbers-body {
		display: grid;
		gap: var(--space-7);
		padding-top: var(--space-5);
		min-width: 0;
	}

	.numbers-body section {
		min-width: 0;
	}

	.stats,
	.pairs {
		margin: 0;
	}

	.stat,
	.pair,
	.set {
		display: flex;
		align-items: center;
		min-height: 3.75rem; /* 60, Paper */
		border-bottom: 1px solid var(--color-hairline);
	}

	.stat:last-child,
	.pair:last-child,
	.set:last-child {
		border-bottom: 0;
	}

	.stat .label,
	.pair dt {
		flex: 1 1 0;
		min-width: 0;
		margin: 0;
		padding: 0;
		font: var(--type-row);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.stat .value,
	.pair dd {
		flex: none;
		max-width: 60%;
		margin: 0;
		padding-left: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: end;
	}

	/* After the shorthand above, which resets the figures' variant. */
	.stat .value,
	.set .value {
		font-variant-numeric: tabular-nums;
	}

	.exercise-name {
		margin: 0;
		font: var(--type-row);
		font-weight: var(--weight-semibold);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.best {
		margin: 0;
		padding-top: var(--space-1);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.sets {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.set {
		flex-wrap: wrap;
		column-gap: var(--space-3);
	}

	.set .label {
		flex: none;
		width: 3.5rem; /* 56, Paper: no token */
		padding: 0;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		white-space: nowrap;
	}

	.set .value {
		flex: 1 1 0;
		min-width: 0;
		font: var(--type-row);
		color: var(--color-text);
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}

	.rpe,
	.mark {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.lines {
		display: grid;
		gap: var(--space-3);
	}

	.line {
		margin: 0;
		font: var(--type-row);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.report {
		display: grid;
		gap: var(--space-1);
	}

	.report-note,
	.planned-title {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.planned-title {
		padding-bottom: var(--space-2);
	}

	/* Beside the list the way back is the list itself: the when-line leads the top row, a 44 px
	   row as the list's back link is, so both titles start together (10.2). */
	@media (width >= 64rem) {
		.detail {
			grid-template-areas:
				'when fix'
				'title title'
				'sentence sentence'
				'rows rows'
				'happened happened'
				'note note'
				'numbers numbers';
		}

		.back {
			display: none;
		}

		.fix {
			align-self: center;
			margin-top: 0;
		}

		.when {
			display: flex;
			align-items: center;
			min-height: var(--touch-target);
			padding-top: 0;
			font: var(--type-secondary);
		}

		.title {
			padding: var(--space-10) 0 var(--space-3-5);
			font: var(--type-statement);
			letter-spacing: var(--tracking-statement);
		}

		.sentence {
			padding: 0 0 var(--space-8);
			font: var(--type-body);
			color: var(--color-text-secondary);
		}

		.rows,
		.detail[data-kind='other'] .rows {
			padding-top: var(--space-5);
		}

		.sentenced .rows {
			padding-top: 0;
		}
	}
</style>
