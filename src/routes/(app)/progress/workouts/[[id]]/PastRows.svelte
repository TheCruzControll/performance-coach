<!--
  @component
  Past rows (Instrument v2, spec v2/16 3.1): the one component that draws every plain row of
  History, FigureRows' conventions with History's columns. A row is, in order, an optional day
  (`lead`, the list's), its name, and up to two value columns at the row's end; a link when it has
  an href, a button that opens a sheet when the list has an `onselect` (the session's exercises),
  else a div (a row for reading). Each row is 60 px with a hairline under it but the last, kept
  inside this component's own list: a rule across two components sharing a container would not
  hold (v2/14).
  - `columns`: 'auto' puts one value at the row's end, as wide as it needs and wrapping past 60% of
    the row (a sentence in What happened; a duration never reaches that); 'exercise' (64 and 80
    px, 72 and 88 from 1024 px) and 'segment' (84 and 104 px) give each value its own column.
  - A row's `figure` and `hidden` words are for assistive technology only, drawn after a visually
    hidden comma in one element, so a name reads "Wed Full body 58 min , 3 sets" and starts with
    its drawn words (WCAG 2.5.3).
  - Hover (a fine pointer) takes the row's own colour to secondary, so the name follows and the
    values keep theirs; focus is the amber ring, inset; `aria-current` sets the name in 600;
    `aria-busy` (its workout loads) sets the name in secondary. No press state: a row is not a card.
  - A row's `note` (a session's exercise, v2/11k) is one paragraph under it, inside its hairline,
    in the detail's note style: body text, line breaks kept.
  - The list is a `role="list"` (Safari drops the semantics of a list with no markers), and its
    rows are keyed by their `key`, which must be unique within it.
  Route-local to History.
-->
<script lang="ts">
	import type { PastRow } from './history.server';

	interface Props {
		rows: readonly PastRow[];
		columns?: 'auto' | 'exercise' | 'segment';
		/** A row without an href becomes a button that calls this (the exercise opens its sheet). */
		onselect?: (row: PastRow, event: MouseEvent) => void;
		/** The pointer came to a row, or it took focus: load what its sheet needs. */
		onintent?: (row: PastRow) => void;
		'data-testid'?: string;
	}

	let { rows, columns = 'auto', onselect, onintent, 'data-testid': testId }: Props = $props();

	/** A row's data as attributes: { exercise: 'squat' } is data-exercise="squat". */
	const dataset = (data: PastRow['data']) =>
		Object.fromEntries(Object.entries(data ?? {}).map(([key, value]) => [`data-${key}`, value]));

	const tagOf = (row: PastRow) => (row.href ? 'a' : onselect ? 'button' : 'div');
</script>

<ul class="rows {columns}" role="list" data-testid={testId}>
	{#each rows as row (row.key)}
		{@const tag = tagOf(row)}
		<li>
			<!-- eslint-disable svelte/no-navigation-without-resolve -- the href is resolved by the list (WorkoutList) -->
			<svelte:element
				this={tag}
				class="row"
				href={row.href}
				type={tag === 'button' ? 'button' : undefined}
				aria-haspopup={tag === 'button' ? 'dialog' : undefined}
				aria-current={row.current ? 'page' : undefined}
				aria-busy={row.busy ? 'true' : undefined}
				data-testid={row.testid}
				onclick={tag === 'button' ? (event: MouseEvent) => onselect?.(row, event) : undefined}
				onpointerenter={tag === 'div' ? undefined : () => onintent?.(row)}
				onfocus={tag === 'div' ? undefined : () => onintent?.(row)}
				{...dataset(row.data)}
			>
				{#if row.lead !== undefined}<span class="lead">{row.lead}</span>{/if}
				<span class="title">{row.name}</span>{#each row.cols as col, j (j)}
					<!-- eslint-disable-next-line svelte/no-useless-mustaches -- a block trims its edge's whitespace; this space is the one separator between the name and each value in the row's text and name -->
					{' '}<span class={j === 0 ? 'value' : 'value-2'}>{col}</span>
				{/each}
				{#if row.figure !== undefined}
					<span class="visually-hidden">, <span class="figure">{row.figure}</span></span>
				{/if}
				{#if row.hidden !== undefined}<span class="visually-hidden">{row.hidden}</span>{/if}
			</svelte:element>
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
			{#if row.note}<p class="note" data-testid="exercise-note-line">{row.note}</p>{/if}
		</li>
	{/each}
</ul>

<style>
	.rows {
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
		box-sizing: border-box;
		width: 100%;
		min-height: 3.75rem; /* 60, Paper */
		margin: 0;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--color-text);
		font: inherit;
		text-align: start;
		text-decoration: none;
	}

	a.row,
	button.row {
		cursor: pointer;
	}

	/* Under the name: the row's own text, a little closer than the next row. */
	.note {
		margin: 0;
		padding: 0 0 var(--space-4);
		font: var(--type-body);
		color: var(--color-text);
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	.lead {
		flex: none;
		width: 3.5rem; /* 56, Paper: no token */
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		white-space: nowrap;
	}

	.title {
		flex: 1 1 0;
		min-width: 0;
		overflow-wrap: anywhere;
		font: var(--type-row);
		color: inherit;
	}

	.value,
	.value-2 {
		flex: none;
		text-align: end;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	/*
	 * One value at the row's end, as wide as it needs, up to 60%. It wraps past that: a list's
	 * duration is short and stays on one line, but What happened and a class's facts are sentences.
	 */
	.auto .value {
		max-width: 60%;
		padding-left: var(--space-3);
		white-space: normal;
		overflow-wrap: anywhere;
	}

	.exercise .value {
		width: 4rem;
	}

	.exercise .value-2 {
		width: 5rem;
	}

	.segment .value {
		width: 5.25rem;
	}

	.segment .value-2 {
		width: 6.5rem;
	}

	.row[aria-busy='true'] {
		color: var(--color-text-secondary);
	}

	/* After the shorthands above, which reset the weight. */
	.row[aria-current='page'] .title {
		font-weight: var(--weight-semibold);
	}

	@media (hover: hover) and (pointer: fine) {
		a.row:hover,
		button.row:hover {
			color: var(--color-text-secondary);
		}
	}

	a.row:focus-visible,
	button.row:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	@media (width >= 64rem) {
		.exercise .value {
			width: 4.5rem;
		}

		.exercise .value-2 {
			width: 5.5rem;
		}
	}
</style>
