<!--
  @component
  A row of the set's sheets (v2/10c): What happened?'s rows, Sets so far's Add a set and All
  exercises' rows. ListRow's look (60 px, 17/22 text, a hairline under each but the last, the
  surface-2 hover tint, the amber ring) as a plain button, not ListRow itself: ListRow draws a
  chevron on every action row, and Paper draws one only on a row that opens another sheet
  (`opens`, which also says so with aria-haspopup) or moves on (`next`, v2/11a: the row goes on to
  a screen or another step, so the chevron without a popup). `trailing` is quiet words at its end
  ('1 of 2 sets'); `current` marks the one current row aria-current="step", its words in 600.
  `onpointerdown` is a row's first touch, for fetching what it opens (Add an exercise's picker).
-->
<script lang="ts">
	import Icon from '#lib/ui/components/Icon.svelte';
	import type { Snippet } from 'svelte';

	interface Props {
		onclick: (event: MouseEvent) => void;
		/** It opens another sheet over this one: a chevron at its end. */
		opens?: boolean;
		/** It moves on, to a screen or another step: a chevron, and no popup. */
		next?: boolean;
		/** Its first touch: fetch what it opens. */
		onpointerdown?: () => void;
		/** Quiet words at its end. */
		trailing?: string;
		/** The current one of its rows (All exercises' current exercise). */
		current?: boolean;
		'data-testid'?: string;
		children: Snippet;
	}

	let {
		onclick,
		opens = false,
		next = false,
		onpointerdown,
		trailing,
		current = false,
		'data-testid': testId,
		children
	}: Props = $props();
</script>

<button
	type="button"
	class="row"
	{onclick}
	{onpointerdown}
	aria-haspopup={opens ? 'dialog' : undefined}
	aria-current={current ? 'step' : undefined}
	data-testid={testId}
>
	<span class="words">{@render children()}</span>
	{#if trailing}<span class="trailing">{trailing}</span>{/if}
	{#if opens || next}<span class="chevron"><Icon name="chevron-right" size={14} /></span>{/if}
</button>

<style>
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		width: 100%;
		min-height: 3.75rem; /* 60, Paper (WeekLines' convention) */
		margin: 0;
		padding: var(--space-2) 0;
		border: 0;
		border-bottom: 1px solid var(--color-hairline);
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-text);
		font: var(--type-row);
		text-align: start;
		cursor: pointer;
	}

	/* The last row has no hairline; in a list item, the list's last item's row. */
	.row:last-child {
		border-bottom-color: transparent;
	}

	:global(li) > .row:last-child {
		border-bottom-color: var(--color-hairline);
	}

	:global(li:last-child) > .row {
		border-bottom-color: transparent;
	}

	/* ListRow's tint, 8 px past the words (the box-shadow spread), so it never moves the layout. */
	.row:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.words {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.row[aria-current] .words {
		font-weight: var(--weight-semibold);
	}

	.trailing {
		flex: none;
		font: var(--type-secondary);
		/* After the shorthand, which resets the numerals' variant. */
		font-variant-numeric: lining-nums tabular-nums;
		color: var(--color-text-secondary);
	}

	.chevron {
		display: grid;
		color: var(--color-text-tertiary);
	}
</style>
