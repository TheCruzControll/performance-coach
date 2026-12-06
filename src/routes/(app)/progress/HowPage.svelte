<!--
  @component
  How it's worked out, as a page of its own (Instrument v2, spec v2/15 5; Paper 6 · Progress Row 3
  "How it's worked out"): the title, the method in plain terms, then "The figures" (the technical
  numbers as static rows, each with its change in words, verdict and so-far line), the lines
  (context, caveats) and, until v2/15b gives them a page, the table twins. Every view's page and
  the home's draw it from the screen's `how` (ProgressScreen, screen.ts); the frame around it (the
  top line, the period sheet, the failed state) is the route's. The words and numbers are the
  server's: this formats nothing. Route-local to Progress.
-->
<script lang="ts">
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import FigureRows from './FigureRows.svelte';
	import type { ProgressScreen } from './screen.ts';

	interface Props {
		how: ProgressScreen['how'];
	}

	let { how }: Props = $props();
</script>

<!-- Keyed by position: the lists are the server's and never reorder, and a repeated word in them
     must not throw at hydration (each_key_duplicate). -->
<div class="how" data-testid="how-page">
	<h1 class="statement" data-testid="how-title">How the numbers are worked out</h1>

	{#if how.method.length > 0}
		<dl class="method">
			{#each how.method as item, i (i)}
				<div class="item" data-testid={item.testid}>
					<dt>{item.term}</dt>
					<dd>{item.text}</dd>
				</div>
			{/each}
		</dl>
	{/if}

	{#if how.figures.length > 0}
		<section class="figures" aria-labelledby="how-figures-label" data-testid="how-figures">
			<p class="label" id="how-figures-label">The figures</p>
			<FigureRows rows={how.figures} />
		</section>
	{/if}

	{#each how.lines as line, i (i)}
		<p class="line" data-testid={line.testid}>{line.text}</p>
	{/each}

	{#if how.twins.length > 0}
		<div class="twins">
			{#each how.twins as twin, i (i)}
				<div class="twin" data-testid={twin.testid}>
					{#if twin.note}<p class="line">{twin.note}</p>{/if}
					<ChartTable title={twin.title} label={twin.label} {...twin.table} />
				</div>
			{/each}
		</div>
	{/if}
</div>

<style>
	.how {
		display: grid;
		min-width: 0;
		/* The last part clears the tab bar's inset (v2/15 4.3). */
		padding-bottom: var(--space-11);
	}

	.statement {
		margin: 0;
		padding-top: var(--space-10);
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.method {
		display: grid;
		gap: var(--space-7);
		margin: 0;
		padding-top: var(--space-9);
	}

	.item {
		display: grid;
		gap: var(--space-1-5);
	}

	dt {
		font: var(--type-row);
		font-weight: 600;
		line-height: 1.4118; /* 24, no token */
		color: var(--color-text);
	}

	dd {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.figures {
		padding-top: var(--space-9);
		min-width: 0;
	}

	.label,
	.line {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.label {
		padding-bottom: var(--space-1-5);
	}

	.line {
		padding-top: var(--space-3);
	}

	.twins {
		display: grid;
		gap: var(--space-5);
		padding-top: var(--space-9);
		min-width: 0;
	}

	.twin {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}

	.twin > .line {
		padding-top: 0;
	}
</style>
