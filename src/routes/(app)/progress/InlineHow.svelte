<!--
  @component
  How it's worked out for a view with no How page of its own (Body weight, v2/18 3.7): what
  HowPage holds, in the screen's words. The method, the lines, the figures (`figures`, drawn by the
  screen) and the chart's table twins, inside the screen's disclosure (ProgressScreen).

  Code-split from Progress's precached leaf, which draws it on one view alone and closed: the
  server renders it in place, the browser keeps that markup as sent (HowInPlace) while it is the
  screen's How, and this is drawn where there is none (docs/performance.md, "Room on Progress's
  home").
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import type { ProgressScreen } from './screen.ts';

	interface Props {
		how: ProgressScreen['how'];
		/** The figures, between the lines and the twins: the screen's FigureRows. */
		figures?: Snippet;
	}

	let { how, figures }: Props = $props();
</script>

<!-- Keyed by position: the lists are the server's and never reorder, and a repeated word in them
     must not throw at hydration (each_key_duplicate). -->
<div class="how-body">
	<dl class="method">
		{#each how.method as item, i (i)}
			<div class="item" data-testid={item.testid}>
				<dt>{item.term}</dt>
				<dd>{item.text}</dd>
			</div>
		{/each}
	</dl>
	{#each how.lines as line, i (i)}
		<p class="line" data-testid={line.testid}>{line.text}</p>
	{/each}
	{@render figures?.()}
	{#each how.twins as twin, i (i)}
		<div class="twin" data-testid={twin.testid}>
			{#if twin.note}<p class="line">{twin.note}</p>{/if}
			<ChartTable title={twin.title} label={twin.label} {...twin.table} />
		</div>
	{/each}
</div>

<style>
	/* Body weight's How, a disclosure (v2/18 3.7): what it holds is HowPage's, in this screen's words. */
	.how-body {
		display: grid;
		gap: var(--space-7);
		padding-top: var(--space-5);
	}

	.line {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.method {
		display: grid;
		gap: var(--space-4);
		margin: 0;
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

	.twin {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}
</style>
