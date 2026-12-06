<!--
  @component
  Figure rows (Instrument v2, spec v2/14 3.2): a name, a value and a change, in three columns, one
  row a link when it has an href. A row whose change is null keeps the change column when another
  row of the list has one; a list with no change at all is two columns, its values at the row's
  end as wide as they need (Muay Thai, Training load, Consistency), unless it is wide (paces keep
  their 110 px column). A row's label says its value
  and change in words and starts with its name ("Running", WCAG 2.5.3), so "+6" is never read as
  it is drawn:
  - A link is named by its label, the link's own text, visually hidden; its three drawn columns
    are hidden from assistive technology. It takes no aria-label: a name set that way must repeat
    the drawn words in order, which a sentence does not.
  - A row that links nowhere is a div, which takes no name, so it reads in order: its name, the
    rest of its label (visually hidden), then its notes; its drawn value and change are hidden. A
    row whose label is only its name hides nothing.
  A null value reads "—" with "No data yet" for a screen reader. A row with a `valueTestid` gives
  its value cell that kept test id and the row's data-value (best-e1rm, pace, longest-run). The
  row whose key is `current` is the page shown (a view beside the list at a desk, 8.2):
  `aria-current="page"`, its name and value in 600. `quiet` rows say their value in 15/18
  secondary (the home's recent weeks at a desk, 8.2). Route-local to Progress.
-->
<script lang="ts">
	import type { FigureRow } from './screen.ts';

	interface Props {
		rows: FigureRow[];
		/** The value column takes 110 px: a view whose rows carry paces (3.2). */
		wide?: boolean;
		/** The key of the row whose page is shown: that link is the page. */
		current?: string;
		/** The value is 15/18 secondary: rows that are a chart's points, not figures (8.2). */
		quiet?: boolean;
		'data-testid'?: string;
	}

	let { rows, wide = false, current, quiet = false, 'data-testid': testId }: Props = $props();

	/** The change column is kept for every row when one of them has a change, and dropped when none does. */
	const hasChange = $derived(rows.some((row) => row.change !== null));
	/**
	 * Two columns, the value at the row's end as wide as it needs: a list with no change (3.2). A
	 * wide list (paces) keeps its 110 px value column, so its values line up with or without one.
	 */
	const two = $derived(!hasChange && !wide);

	/** A row's data as attributes: { area: 'strength' } is data-area="strength". */
	const dataset = (data: FigureRow['data']) =>
		Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [`data-${key}`, value]));

	/** What a plain row's label says after its name: ", 5:58 per km, 12 seconds quicker"; '' for none. */
	const restOf = (row: FigureRow) =>
		!row.href && row.label.startsWith(row.name) ? row.label.slice(row.name.length) : '';
</script>

<ul class="rows" class:wide class:two class:quiet data-testid={testId}>
	{#each rows as row, i (i)}
		{@const rest = restOf(row)}
		{@const drawn = row.href || rest ? 'true' : undefined}
		<li>
			<!-- The drawn value and change are for the eye only when the label says them (`drawn`). -->
			<!-- eslint-disable svelte/no-navigation-without-resolve -- the href is built on the server (progressQuery, screen.ts) -->
			<svelte:element
				this={row.href ? 'a' : 'div'}
				class="row"
				href={row.href}
				aria-current={row.href && row.key === current ? 'page' : undefined}
				data-testid={row.testid ?? `row-${row.key}`}
				data-value={row.dataValue}
				{...dataset(row.data)}
			>
				{#if row.href}<span class="visually-hidden">{row.label}</span>{/if}
				<span class="name" aria-hidden={row.href ? 'true' : undefined}>
					{row.name}{#if rest}<span class="visually-hidden">{rest}</span>{/if}
					{#each row.notes ?? [] as note, j (j)}
						<span class="note" data-testid={note.testid}>{note.text}</span>
					{/each}
				</span>
				<span
					class="value"
					aria-hidden={drawn}
					data-testid={row.valueTestid}
					data-value={row.valueTestid && row.dataValue}
				>
					{#if row.value === null}
						<span aria-hidden="true">—</span><span class="visually-hidden">No data yet</span>
					{:else}
						{row.value}
					{/if}
				</span>
				{#if hasChange}
					<span class="change" aria-hidden={drawn}>{row.change ?? ''}</span>
				{/if}
			</svelte:element>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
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

	.rows.quiet .value {
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18: no token, WeekLines' convention */
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	/* The page shown, beside the list (8.2): after the shorthands above, which reset the weight. */
	a.row[aria-current='page'] :is(.name, .value) {
		font-weight: var(--weight-semibold);
	}

	/* Two columns (no change in the list, and not wide): no fixed width, at most 60 % of the row,
	   apart from the name. */
	.rows.two .value {
		width: auto;
		max-width: 60%;
		padding-left: var(--space-3);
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
