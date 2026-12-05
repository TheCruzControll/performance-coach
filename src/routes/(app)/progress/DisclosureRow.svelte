<!--
  @component
  A "Look closer" row (Instrument v2, spec v2/14 3.3): a disclosure drawn as a ListRow, its title,
  its answer in secondary and the chevron, which turns as it opens. Its body holds the section's
  figures as plain rows (FigureRows), its lines, the rows that go to a page (ListRow) and its table
  twins (ChartTable), with no chart: a chart is one series, and these sections are many. v2/15
  turns each into a link to its own page and keeps its test id (closer-{key}). The body carries the
  test id of the section it replaces (strength-groups, running-hr …). Route-local to Progress.
-->
<script lang="ts">
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import FigureRows from './FigureRows.svelte';
	import type { Closer } from './screen.ts';

	interface Props {
		closer: Closer;
	}

	let { closer }: Props = $props();
</script>

<details class="closer" data-testid="closer-{closer.key}">
	<summary>
		<span class="title">{closer.title}</span>
		{#if closer.answer}<span class="answer">{closer.answer}</span>{/if}
		<span class="chevron" aria-hidden="true"><Icon name="chevron-right" size={14} /></span>
	</summary>
	<!-- Keyed by position: the lists are the server's and never reorder (each_key_duplicate). -->
	<div class="body" data-testid={closer.testid}>
		{#if closer.rows.length > 0}
			<FigureRows rows={closer.rows} wide={closer.wide ?? false} />
		{/if}
		{#each closer.lines as line, i (i)}
			<p class="line" data-testid={line.testid}>{line.text}</p>
		{/each}
		{#if closer.links.length > 0}
			<div class="links">
				{#each closer.links as link, i (i)}
					<ListRow
						title={link.name}
						value={link.value ?? undefined}
						href={link.href ?? undefined}
						static={link.href === null}
						data-testid={link.testid ?? `row-${link.key}`}
					/>
				{/each}
			</div>
		{/if}
		{#each closer.twins as twin, i (i)}
			<div class="twin" data-testid={twin.testid}>
				<ChartTable title={twin.title} label={twin.label} {...twin.table} />
			</div>
		{/each}
	</div>
</details>

<style>
	.closer {
		border-bottom: 1px solid var(--color-hairline);
	}

	.closer:last-child {
		border-bottom: 0;
	}

	/* Laid out as a ListRow: 60 px, the title, the answer in secondary, the chevron. */
	summary {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		min-height: 3.75rem; /* 60, ListRow's */
		padding: var(--space-2) 0;
		border-radius: var(--radius-sm);
		color: var(--color-text);
		list-style: none;
		cursor: pointer;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	/* The tint reaches 8 px past the text, as ListRow's, so it never moves the layout. */
	summary:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		summary:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.title {
		flex: 1;
		min-width: 0;
		font: var(--type-row);
	}

	.answer {
		flex: none;
		max-width: 60%;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
		text-align: end;
	}

	.chevron {
		display: grid;
		color: var(--color-text-tertiary);
		transition: transform var(--duration-fast) var(--ease-standard);
	}

	.closer[open] .chevron {
		transform: rotate(90deg);
	}

	.body {
		display: grid;
		gap: var(--space-5);
		min-width: 0;
		padding-bottom: var(--space-5);
	}

	.line {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.links {
		display: grid;
	}

	.twin {
		min-width: 0;
	}

	@media (prefers-reduced-motion: reduce) {
		.chevron {
			transition: none;
		}
	}
</style>
