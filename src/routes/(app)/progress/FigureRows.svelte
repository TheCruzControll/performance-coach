<!--
  @component
  Figure rows (Instrument v2, spec v2/14 3.2): a name, a value and a change, in three columns, one
  row a link when it has an href. A row whose change is null keeps the change column when another
  row of the list has one. A link is named by its label, which starts with the row's name
  ("Running", WCAG 2.5.3) and says the value and the change in words: the label is the link's own
  text, visually hidden, and the three drawn columns are hidden from assistive technology, so "+6"
  is never read as it is drawn. The link takes no aria-label: a name set that way must repeat the
  drawn words in order, which a sentence does not. A null value reads "—" with "No data yet" for a screen
  reader. A row with a `valueTestid` gives its value cell that kept test id and the row's
  data-value (best-e1rm, pace, longest-run). Route-local to Progress.
-->
<script lang="ts">
	import type { FigureRow } from './screen.ts';

	interface Props {
		rows: FigureRow[];
		/** The value column takes 110 px: a view whose rows carry paces (3.2). */
		wide?: boolean;
		'data-testid'?: string;
	}

	let { rows, wide = false, 'data-testid': testId }: Props = $props();

	/** The change column is kept for every row when one of them has a change, and dropped when none does. */
	const hasChange = $derived(rows.some((row) => row.change !== null));

	/** A row's data as attributes: { area: 'strength' } is data-area="strength". */
	const dataset = (data: FigureRow['data']) =>
		Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [`data-${key}`, value]));
</script>

<!-- `labelled`: the row is a link, named by its label; the drawn columns are for the eye only. -->
{#snippet cells(row: FigureRow, labelled: boolean)}
	<span class="name" aria-hidden={labelled ? 'true' : undefined}>
		{row.name}
		{#each row.notes ?? [] as note, i (i)}
			<span class="note" data-testid={note.testid}>{note.text}</span>
		{/each}
	</span>
	<span
		class="value"
		aria-hidden={labelled ? 'true' : undefined}
		data-testid={row.valueTestid}
		data-value={row.valueTestid ? (row.dataValue ?? undefined) : undefined}
	>
		{#if row.value === null}
			<span aria-hidden="true">—</span><span class="visually-hidden">No data yet</span>
		{:else}
			{row.value}
		{/if}
	</span>
	{#if hasChange}
		<span class="change" aria-hidden={labelled ? 'true' : undefined}>{row.change ?? ''}</span>
	{/if}
{/snippet}

<ul class="rows" class:wide data-testid={testId}>
	{#each rows as row, i (i)}
		<li>
			{#if row.href}
				<!-- eslint-disable svelte/no-navigation-without-resolve -- the href is built on the server (progressQuery, screen.ts) -->
				<a
					class="row"
					href={row.href}
					data-testid={row.testid ?? `row-${row.key}`}
					data-value={row.dataValue ?? undefined}
					{...dataset(row.data)}
				>
					<span class="visually-hidden">{row.label}</span>
					{@render cells(row, true)}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{:else}
				<div
					class="row"
					data-testid={row.testid ?? `row-${row.key}`}
					data-value={row.dataValue ?? undefined}
					{...dataset(row.data)}
				>
					{@render cells(row, false)}
				</div>
			{/if}
		</li>
	{/each}
</ul>

<style>
	.rows {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
		min-width: 0;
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
		gap: 0;
		min-height: 3.75rem; /* 60, Paper */
		color: inherit;
		text-decoration: none;
		border-radius: var(--radius-sm);
	}

	.name {
		flex: 1 1 0;
		min-width: 0;
		overflow-wrap: anywhere;
		font: var(--type-row);
		color: var(--color-text);
	}

	.note {
		display: block;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.value {
		flex: none;
		width: 6rem; /* Paper's value column */
		text-align: end;
		font: var(--type-row);
		color: var(--color-text);
		font-variant-numeric: tabular-nums;
	}

	.rows.wide .value {
		width: 6.875rem; /* 110, the paces */
	}

	.change {
		flex: none;
		width: 4rem; /* Paper's change column */
		text-align: end;
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18: no token, WeekLines' convention */
		color: var(--color-text-tertiary);
		font-variant-numeric: tabular-nums;
	}

	@media (hover: hover) and (pointer: fine) {
		a.row:hover .name {
			color: var(--color-text-secondary);
		}
	}

	a.row:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	@media (width >= 64rem) {
		.change {
			width: 4.5rem; /* 72, Paper's desktop column */
		}
	}
</style>
