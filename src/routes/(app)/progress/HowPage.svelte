<!--
  @component
  How it's worked out, as a page of its own (Instrument v2, spec v2/15 5; Paper 6 · Progress Row 3
  "How it's worked out"): the title, the method in plain terms, then "The figures" (the technical
  numbers as static rows, each with its change in words, verdict and so-far line), the lines
  (context, caveats), then one row to "See the numbers": the chart's table twins have their own
  page (NumbersPage, v2/15b). Every view's page and the home's draw it from the screen's `how`
  (ProgressScreen, screen.ts); the frame around it (the top line, the period sheet, the failed
  state) is the route's. The words and numbers are the server's: this formats nothing.
  Route-local to Progress.
-->
<script lang="ts">
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import FigureRows from './FigureRows.svelte';
	import type { ProgressScreen } from './screen.ts';

	interface Props {
		/** The screen's How without its twins, which are the numbers page's. */
		how: Omit<ProgressScreen['how'], 'twins'>;
		/** The numbers page over the period shown (detail.ts detailHref). */
		numbersHref: string;
	}

	let { how, numbersHref }: Props = $props();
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

	<div class="numbers">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- built by detail.ts (detailHref) -->
		<ListRow title="See the numbers" href={numbersHref} data-testid="see-numbers" />
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>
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

	/* 28 under the last part, then the row under its hairline (Paper's "See the numbers"). */
	.numbers {
		padding-top: var(--space-7);
		min-width: 0;
	}

	.numbers > :global(.row) {
		border-top: 1px solid var(--color-hairline);
	}
</style>
