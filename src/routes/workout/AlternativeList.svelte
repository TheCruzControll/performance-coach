<!--
  @component
  The alternatives a quick action offers for an exercise, best first, as rows (v2/11f, C6): each
  one's name over a line that says why it fits, what it needs and its own last top set when it has
  one (alternativeLine), no chevron. Choosing one hands it back. Tab reaches each option, and the
  arrow keys move between them (Home and End to the ends). `onaddown` adds an "Add my own" row
  under them (a quiet row that goes on to the form).
  When nothing fits (C7), it says so and why: the sentence, the kit's reasons as quiet lines, then
  Add my own exercise and a row that skips the exercise (`onskip`, worded by `skipLabel`). The
  sheet's title ("Nothing fits right now") is the caller's: the exercise sheet's and Fix's.
  `error` is why the server refused the last choice (Fix), shown above the list.
  Loaded with the actions sheet and the substitute's Fix, never before (the pain sheet's gentler
  options went in v2/11h).
-->
<script lang="ts">
	import { ALTERNATIVES_COPY, needsLine } from '#lib/domain/workout/copy.ts';
	import type { KitAlternative } from '#lib/domain/workout/index.ts';
	import { doneText } from '#lib/ui/workout/set-words.ts';
	import MenuRow from './MenuRow.svelte';
	import { alternativeLine } from './sheet-words.ts';

	interface Props {
		alternatives: KitAlternative[];
		/** Why nothing fits, when nothing does. */
		blocked: string[];
		error?: string | null;
		onchoose: (alternative: KitAlternative) => void;
		/** Skip exercise, offered when nothing fits. */
		onskip?: () => void;
		/** The skip row's words ("Skip power clean"). */
		skipLabel?: string;
		/** Add my own exercise: a row under the options, and when nothing fits. */
		onaddown?: () => void;
	}

	let {
		alternatives,
		blocked,
		error = null,
		onchoose,
		onskip,
		skipLabel = 'Skip exercise',
		onaddown
	}: Props = $props();

	const STEPS: Record<string, (i: number, n: number) => number> = {
		ArrowDown: (i, n) => (i + 1) % n,
		ArrowUp: (i, n) => (i - 1 + n) % n,
		Home: () => 0,
		End: (_, n) => n - 1
	};

	function move(event: KeyboardEvent) {
		const step = STEPS[event.key];
		const options = [
			...(event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>(
				'[data-testid="alternative"]'
			)
		];
		const at = options.indexOf(document.activeElement as HTMLElement);
		if (!step || at < 0) return;
		event.preventDefault();
		options[step(at, options.length)]?.focus();
	}

	/** Why it fits, what it needs and its last top set, in one line (or none). */
	const lineOf = (alternative: KitAlternative) =>
		alternativeLine({
			reason: alternative.reasons[0],
			needs: alternative.equipment.length > 0 ? needsLine(alternative.equipment, true) : null,
			last: alternative.lastTopSet
				? `last time ${doneText({ ...alternative.lastTopSet, rpe: null })}`
				: null
		});
</script>

{#if error}
	<p class="error" role="alert" data-testid="alternatives-error">Not sent. {error}</p>
{/if}

{#if alternatives.length > 0}
	<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
	<ul class="rows" aria-label="Alternatives" onkeydown={move} data-testid="alternatives">
		{#each alternatives as alternative (alternative.exercise.id)}
			<li>
				<MenuRow
					line={lineOf(alternative)}
					onclick={() => onchoose(alternative)}
					data-testid="alternative">{alternative.exercise.name}</MenuRow
				>
			</li>
		{/each}
	</ul>
	{#if onaddown}
		<div class="rows">
			<MenuRow quiet next onclick={onaddown} data-testid="swap-add-own">Add my own</MenuRow>
		</div>
	{/if}
{:else}
	<p class="sentence" class:alone={blocked.length === 0} data-testid="alternatives-empty">
		{ALTERNATIVES_COPY.empty.note}
	</p>
	{#if blocked.length > 0}
		<ul class="why" data-testid="alternatives-blocked">
			{#each blocked as reason, i (i)}<li>{reason}</li>{/each}
		</ul>
	{/if}
	<div class="rows">
		{#if onaddown}
			<MenuRow next onclick={onaddown} data-testid="empty-add-own">Add my own exercise</MenuRow>
		{/if}
		{#if onskip}
			<MenuRow onclick={onskip} data-testid="empty-skip">{skipLabel}</MenuRow>
		{/if}
	</div>
{/if}

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.rows {
		display: grid;
	}

	.sentence {
		margin-bottom: var(--space-2);
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.sentence.alone {
		margin-bottom: var(--space-4);
	}

	/* C7's blocked reasons, one a line, under the sentence. */
	.why {
		display: grid;
		gap: var(--space-1);
		margin-bottom: var(--space-4);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		overflow-wrap: anywhere;
	}

	.error {
		margin-bottom: var(--space-3);
		font-size: var(--text-sm);
		color: var(--color-danger);
	}
</style>
