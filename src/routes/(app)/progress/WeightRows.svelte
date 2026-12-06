<!--
  @component
  The rows of Body weight (Instrument v2, spec v2/18 3.5): the weigh-ins as a day and a weight, a
  hairline rule under each but the last. The words are the server's (WeightRow, screen.ts):
  nothing here formats. An entry is a plain row today. What goes further comes with its sheets and
  pages, and with the one `ul` that draws every kind of row so the rule stays one list's: an entry
  that opens its sheet, named by its words ("Monday 16 November, 78.4 kg", an aria-label that
  starts with the drawn words, because hidden words in a name are read with a space before the
  comma) and the link and goal rows (Earlier entries, Show older, Set a goal, What next) come with
  v2/18d, v2/18e and v2/18f, each inside the 62 KB the page may ship. Route-local to Progress.
-->
<script lang="ts">
	import type { WeightRow } from './screen.ts';

	interface Props {
		rows: WeightRow[];
		'data-testid'?: string;
	}

	let { rows, 'data-testid': testId }: Props = $props();
</script>

<ul class="weight-rows" data-testid={testId}>
	{#each rows as row, i (i)}
		{#if row.kind === 'entry'}
			<li>
				<div class="row" data-testid="weigh-in" data-day={row.day} data-value={row.weight}>
					<span class="name">{row.name}</span>
					<span class="visually-hidden">, </span>
					<span class="value">{row.value}</span>
				</div>
			</li>
		{/if}
	{/each}
</ul>

<style>
	.weight-rows {
		min-width: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		border-bottom: 1px solid var(--color-hairline);
	}

	li:last-child {
		border-bottom: 0;
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		width: 100%;
		min-height: 3.75rem; /* 60, Paper: no token */
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: inherit;
		font: inherit;
		text-align: start;
		text-decoration: none;
	}

	.name {
		flex: 1 1 0;
		min-width: 0;
		overflow-wrap: anywhere;
		font: var(--type-row);
		color: var(--color-text);
	}

	.value {
		flex: none;
		font: var(--type-row);
		/* After the shorthand, which resets the figures' variant. */
		font-variant-numeric: tabular-nums;
		color: var(--color-text);
		text-align: end;
		white-space: nowrap;
	}
</style>
