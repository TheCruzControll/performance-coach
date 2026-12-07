<!--
  @component
  One set of the exercise, as a list item (set-words.ts's setRows), as Sets so far draws it (v2/10d,
  Paper "C2 Sets so far"): 'Set 2' in its column, what it asks for (or what was done), and its
  state in words at the end, never by colour alone.
  - to do: quiet, with no state word drawn (its name keeps it); current: its numbers and 'Now' in
    600, marked aria-current (v2/11g, Paper C2: 'Set 2' follows the row's colour)
  - done ('Done'), missed ('2 missed'), skipped, extra: said in words; 'Not saved on this device'
    in the danger tone
  A logged or skipped set given `onedit` is a button that opens its editor, named 'Edit set 2 …',
  with a chevron; its first hover or touch (a touch enters it first) calls `onintent`, so the
  editor's code is on its way before the tap lands. From a desktop pointer it tints on hover; the
  keyboard gets the amber ring. Every row reserves the chevron's lane (14 px), so the state words
  of editable and display-only rows end on one line. Rows are 60 px, a hairline under each but the
  last. The plate
  calculator is the exercise sheet's row now (v2/11f), no longer a button beside each set.
-->
<script lang="ts">
	import Icon from '#lib/ui/components/Icon.svelte';
	import type { SetRowWords } from './set-words.ts';

	interface Props {
		row: SetRowWords;
		/** Opens the set's editor; a row without it is display only. */
		onedit?: (event: MouseEvent) => void;
		/** The first sign the owner may tap: load the editor. */
		onintent?: () => void;
	}

	let { row, onedit, onintent }: Props = $props();
</script>

<li
	data-state={row.state}
	aria-current={row.state === 'current' ? 'step' : undefined}
	data-testid="set"
>
	<!-- One element either way (Surface's way): a button to edit, else a plain row. The
	     handlers go through a spread: a row without them is not interactive. No form encloses it,
	     so the button needs no type. A button's name starts 'Edit set 2': the drawn 'Set' is the
	     hidden words' own. -->
	<svelte:element
		this={onedit ? 'button' : 'div'}
		class="set"
		{...{ onclick: onedit, onpointerenter: onintent }}
	>
		{#if onedit}<span class="visually-hidden">Edit set&nbsp;</span>{/if}<span class="index"
			><span aria-hidden={onedit ? 'true' : undefined}>Set&nbsp;</span>{row.setIndex}</span
		>
		<span class="text">{row.text}</span>
		<span class="state" class:visually-hidden={row.state === 'todo'}>{row.word}</span>
		{#if onedit}<span class="chevron" aria-hidden="true"
				><Icon name="chevron-right" size={14} /></span
			>{/if}
	</svelte:element>
</li>

<style>
	li {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 3.75rem; /* 60, Paper (WeekLines' convention) */
		border-bottom: 1px solid var(--color-hairline);
	}

	li:last-child {
		border-bottom-color: transparent;
	}

	.set {
		flex: 1;
		min-width: 0;
		display: grid;
		/* 72, Paper's Set column; the last, the 14 px chevron's lane, kept in every row (no token) */
		grid-template-columns: 4.5rem minmax(0, 1fr) auto 0.875rem;
		align-items: center;
		column-gap: var(--space-3);
		min-height: 3.75rem;
		margin: 0;
		padding: var(--space-2) 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-text);
		font: var(--type-row);
		text-align: start;
	}

	button.set {
		cursor: pointer;
	}

	/* MenuRow's tint, 8 px past the words (the box-shadow spread), so it never moves the layout. */
	button.set:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		button.set:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	button.set:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.index {
		font: var(--type-row);
		/* After the shorthand, which resets the numerals' variant. */
		font-variant-numeric: lining-nums tabular-nums;
		color: var(--color-text);
	}

	/* What is still to come reads quiet: its number too. */
	[data-state='todo'] .index {
		color: var(--color-text-tertiary);
	}

	.text {
		overflow-wrap: anywhere;
	}

	[data-state='current'] .text {
		font-weight: var(--weight-semibold);
	}

	/* What is still to come reads quiet. */
	[data-state='todo'] .text {
		color: var(--color-text-tertiary);
	}

	.state {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: end;
	}

	[data-state='todo'] .state,
	[data-state='skipped'] .state {
		color: var(--color-text-tertiary);
	}

	[data-state='current'] .state {
		color: var(--color-text);
		font-weight: var(--weight-semibold);
	}

	[data-state='not-saved'] .state {
		color: var(--color-danger);
		font-weight: var(--weight-semibold);
	}

	.chevron {
		display: grid;
		color: var(--color-text-tertiary);
	}
</style>
