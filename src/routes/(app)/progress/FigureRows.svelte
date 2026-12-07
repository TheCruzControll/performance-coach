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
  A row with no href in a list that has `onopen` is a button that opens something (a sheet): named
  as a link is, by its label, with `aria-haspopup="dialog"`; `onopen` is called with the row's
  index, and `onintent` as a finger or a button goes down on it (to fetch what it opens).
  A null value reads "—" with "No data yet" for a screen reader. A row with a `valueTestid` gives
  its value cell that kept test id and the row's data-value (best-e1rm, pace, longest-run). The
  row whose key is `current` is the page shown (a view beside the list at a desk, 8.2):
  `aria-current="page"`, its name and value in 600. `quiet` rows say their value in 15/18
  secondary (the home's recent weeks at a desk, 8.2). Route-local to Progress.

  Its columns and rows are options (v2/15 4.1), each a custom property or a class, so nothing else
  moves: `valueWidth` (the value column, 3.5, 6 or 6.875 rem; `wide` is the last's alias) and
  `changeWidth` (the third column, 4 rem, 5.5 for a date, 6 for a word) are `--value-w` and
  `--change-w` on the list; `compact` makes its rows 56 px. A row can be `strong` (name and value
  in 600, the third column in secondary: the row Paper sets apart) and its value a `valueTone`:
  `quiet` (a row's size in secondary: "No back squat this week") or `note` (the secondary size,
  wrapping, at the end: "Estimated max 110 kg, was 107.5").
-->
<script lang="ts">
	import type { ChangeWidth, FigureRow, ValueWidth } from './screen.ts';

	/** Each option's column, in rem; 'default' leaves the stylesheet's own (6 rem, 4 rem). */
	const VALUE_WIDTH: Record<ValueWidth, string | undefined> = {
		narrow: '3.5rem',
		default: undefined,
		wide: '6.875rem' // 110, the paces
	};
	const CHANGE_WIDTH: Record<ChangeWidth, string | undefined> = {
		default: undefined,
		date: '5.5rem', // 88
		word: '6rem' // 96
	};

	interface Props {
		rows: FigureRow[];
		/** The value column takes 110 px: a view whose rows carry paces (3.2). Alias of valueWidth 'wide'. */
		wide?: boolean;
		/** The value column: 56 px, Paper's 96, or 110 (v2/15 4.1). */
		valueWidth?: ValueWidth;
		/** The third column: 64 px (72 from 1024), 88 for a date, 96 for a word. */
		changeWidth?: ChangeWidth;
		/** Rows 56 px tall, not 60 (Paper's "As numbers"). */
		compact?: boolean;
		/** The key of the row whose page is shown: that link is the page. */
		current?: string;
		/** The value is 15/18 secondary: rows that are a chart's points, not figures (8.2). */
		quiet?: boolean;
		/** Every row without an href is a button, which calls this with its index (Body weight's entries). */
		onopen?: (index: number) => void;
		/** A pointer went down on a button row: the sheet it opens can start loading. */
		onintent?: () => void;
		'data-testid'?: string;
	}

	let {
		rows,
		wide = false,
		valueWidth,
		changeWidth = 'default',
		compact = false,
		current,
		quiet = false,
		onopen,
		onintent,
		'data-testid': testId
	}: Props = $props();

	/** The value column asked for: the option, else `wide`'s alias, else the default. */
	const valueSize = $derived<ValueWidth>(valueWidth ?? (wide ? 'wide' : 'default'));

	/** The change column is kept for every row when one of them has a change, and dropped when none does. */
	const hasChange = $derived(rows.some((row) => row.change !== null));
	/**
	 * Two columns, the value at the row's end as wide as it needs: a list with no change (3.2). A
	 * wide list (paces), or one with a width asked for, keeps its value column, so its values line
	 * up with or without a change.
	 */
	const two = $derived(!hasChange && valueSize === 'default');

	/** A row's data as attributes: { area: 'strength' } is data-area="strength". */
	const dataset = (data: FigureRow['data']) =>
		Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [`data-${key}`, value]));

	/** What a plain row's label says after its name: ", 5:58 per km, 12 seconds quicker"; '' for none. */
	const restOf = (row: FigureRow) =>
		!row.href && !onopen && row.label.startsWith(row.name) ? row.label.slice(row.name.length) : '';
</script>

<ul
	class="rows"
	class:wide={valueSize === 'wide'}
	class:two
	class:quiet
	class:compact
	style:--value-w={VALUE_WIDTH[valueSize]}
	style:--change-w={CHANGE_WIDTH[changeWidth]}
	data-testid={testId}
>
	{#each rows as row, i (i)}
		{@const rest = restOf(row)}
		{@const opens = !row.href && !!onopen}
		{@const drawn = row.href || opens || rest ? 'true' : undefined}
		<li>
			<!-- The drawn value and change are for the eye only when the label says them (`drawn`). -->
			<!-- eslint-disable svelte/no-navigation-without-resolve -- the href is built on the server (progressQuery, screen.ts) -->
			<svelte:element
				this={row.href ? 'a' : opens ? 'button' : 'div'}
				class="row"
				class:strong={row.strong}
				href={row.href}
				type={opens ? 'button' : undefined}
				aria-haspopup={opens ? 'dialog' : undefined}
				aria-current={row.href && row.key === current ? 'page' : undefined}
				onclick={opens ? () => onopen?.(i) : undefined}
				onpointerdown={opens ? onintent : undefined}
				data-testid={row.testid ?? `row-${row.key}`}
				data-value={row.dataValue}
				{...dataset(row.data)}
			>
				{#if row.href || opens}<span class="visually-hidden">{row.label}</span>{/if}
				<span class="name" aria-hidden={row.href || opens ? 'true' : undefined}>
					{row.name}{#if rest}<span class="visually-hidden">{rest}</span>{/if}
					{#each row.notes ?? [] as note, j (j)}
						<span class="note" data-testid={note.testid}>{note.text}</span>
					{/each}
				</span>
				<span
					class="value"
					class:tone-quiet={row.valueTone === 'quiet'}
					class:tone-note={row.valueTone === 'note'}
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

	/* A button row (an entry that opens its sheet) is a plain row: nothing of a button's own. */
	button.row {
		width: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		text-align: start;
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
		width: var(--value-w, 6rem); /* Paper's value column */
		text-align: end;
		font: var(--type-row);
		color: var(--color-text);
		font-variant-numeric: tabular-nums;
	}

	.rows.compact .row {
		min-height: 3.5rem; /* 56, Paper's "As numbers": no token */
	}

	.rows.quiet .value {
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18: no token, WeekLines' convention */
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	/* Two columns (no change in the list, and not wide): no fixed width, at most 60 % of the row,
	   apart from the name. */
	.rows.two .value {
		width: auto;
		max-width: 60%;
		padding-left: var(--space-3);
	}

	/* A value's tone, after the shorthands above (they reset the weight and the figures). */
	.value.tone-quiet {
		font: var(--type-row);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.rows .value.tone-note {
		width: auto;
		max-width: 60%;
		padding-left: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: end;
		font-variant-numeric: tabular-nums;
	}

	/* The page shown, beside the list (8.2), and the row Paper sets apart (`strong`): after the
	   shorthands above, which reset the weight. */
	a.row[aria-current='page'] :is(.name, .value),
	.row.strong :is(.name, .value) {
		font-weight: var(--weight-semibold);
	}

	.change {
		flex: none;
		width: var(--change-w, 4rem); /* Paper's change column */
		text-align: end;
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18: no token, WeekLines' convention */
		color: var(--color-text-tertiary);
		font-variant-numeric: tabular-nums;
	}

	.row.strong .change {
		color: var(--color-text-secondary);
	}

	@media (hover: hover) and (pointer: fine) {
		:is(a, button).row:hover .name {
			color: var(--color-text-secondary);
		}
	}

	:is(a, button).row:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	@media (width >= 64rem) {
		.change {
			width: var(--change-w, 4.5rem); /* 72, Paper's desktop column */
		}
	}
</style>
