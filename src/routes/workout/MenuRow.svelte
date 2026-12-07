<!--
  @component
  A row of the set's sheets (v2/10c): What happened?'s rows, Sets so far's Add a set and All
  exercises' rows. ListRow's look (60 px, 17/22 text, a hairline under each but the last, the
  surface-2 hover tint, the amber ring) as a plain button, not ListRow itself: ListRow draws a
  chevron on every action row, and Paper draws one only on a row that opens another sheet
  (`opens`, which also says so with aria-haspopup) or moves on (`next`, v2/11a: the row goes on to
  a screen or another step, so the chevron without a popup). `trailing` is quiet words at its end
  ('1 of 2 sets'); `current` marks the one current row aria-current="step", its words in 600.
  `onpointerdown` is a row's first touch, and `onfocus` its first key, for fetching what it opens
  (Add an exercise's picker, Add a segment's kinds).
  v2/11b (Leaving): `href` makes it a link (Come back to it later), `danger` puts its words in the
  danger colour (Discard it; never with a chevron), `disabled` holds it while a write is under
  way (dimmed), and `busy` marks the one doing it aria-busy (Discard it; Keep going beside it is
  only held). `describedby` names the sentence that says what the row does.
  v2/11d (All exercises): `quiet` puts the words in the secondary colour (the list's last row,
  Add an exercise), and `plus` draws a + in a 24 px slot where the chevron would be. The current
  row's trailing words are in the text colour.
  v2/13c (Segments): `dim` puts the words and the trailing words in the tertiary colour (a segment
  still to run), `column` sets the trailing words in a 110 px column, right-aligned, so the rows
  of one list line up, and `data-state` is the list's own state word (done, current, todo) for the
  screens and tests that read it. None of the three changes a row that does not use it.
  v2/11e (Add an exercise): `line` is a second line under the words, in the caption size and the
  tertiary colour ('Needs a barbell'), and makes the row 72 px; it is part of the row's name.
-->
<script lang="ts">
	import Icon from '#lib/ui/components/Icon.svelte';
	import type { Snippet } from 'svelte';

	interface Common {
		/** It opens another sheet over this one: a chevron at its end. */
		opens?: boolean;
		/** It moves on, to a screen or another step: a chevron, and no popup. */
		next?: boolean;
		/** It opens a dialog, with the icon it has (Add an exercise's +): aria-haspopup alone. */
		haspopup?: boolean;
		/** Its first touch: fetch what it opens. */
		onpointerdown?: () => void;
		/** Its focus, a key's first touch: fetch what it opens, as a pointer's does. */
		onfocus?: () => void;
		/** Quiet words at its end. */
		trailing?: string;
		/** The current one of its rows (All exercises' current exercise). */
		current?: boolean;
		/** The words in the danger colour: a way out that cannot be taken back. No chevron. */
		danger?: boolean;
		/** The words in the secondary colour: a row that adds, after the list's own rows. */
		quiet?: boolean;
		/** The words and the trailing words in the tertiary colour: a row still to come (Segments' to-do rows). */
		dim?: boolean;
		/** The trailing words in a 110 px column at the row's end, right-aligned (Segments). */
		column?: boolean;
		/** A + in the chevron's place (Add an exercise). */
		plus?: boolean;
		/** Held while a write is under way: dimmed, not pressable. */
		disabled?: boolean;
		/** The row doing the write: aria-busy (the row held beside it is only disabled). */
		busy?: boolean;
		/** A second line under the words (a result's equipment): caption, tertiary, a 72 px row. */
		line?: string;
		/** The id of the words that say what pressing it does (aria-describedby). */
		describedby?: string;
		'data-testid'?: string;
		/** Left on the row as it is, for what reads it (Segments' done, current, todo). */
		'data-state'?: string;
		children: Snippet;
	}

	/** A link goes where it says (`href`); a button does (`onclick`), which it must have. */
	type Props = Common &
		(
			| { href: string; onclick?: (event: MouseEvent) => void }
			| { href?: undefined; onclick: (event: MouseEvent) => void }
		);

	let {
		onclick,
		href,
		opens = false,
		next = false,
		haspopup = false,
		onpointerdown,
		onfocus,
		trailing,
		current = false,
		danger = false,
		quiet = false,
		dim = false,
		column = false,
		plus = false,
		disabled = false,
		busy = false,
		line,
		describedby,
		'data-testid': testId,
		'data-state': state,
		children
	}: Props = $props();
</script>

<!-- A link or a button by `href`, one element: the handlers are a button's or a link's own. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<!-- eslint-disable svelte/no-navigation-without-resolve -- built by the caller with resolve() -->
<svelte:element
	this={href ? 'a' : 'button'}
	type={href ? undefined : 'button'}
	{href}
	class="row"
	class:danger
	class:quiet
	class:dim
	class:lined={line !== undefined}
	{onclick}
	{onpointerdown}
	{onfocus}
	disabled={href ? undefined : disabled}
	aria-busy={busy ? 'true' : undefined}
	aria-describedby={describedby}
	aria-haspopup={opens || haspopup ? 'dialog' : undefined}
	aria-current={current ? 'step' : undefined}
	data-testid={testId}
	data-state={state}
>
	<span class="words"
		>{#if line !== undefined}<span>{@render children()}</span><span class="line">{line}</span
			>{:else}{@render children()}{/if}</span
	>
	{#if trailing}<span class="trailing" class:column>{trailing}</span>{/if}
	{#if opens || next}<span class="chevron"><Icon name="chevron-right" size={14} /></span
		>{:else if plus}<span class="chevron plus"><Icon name="plus" size={14} /></span>{/if}
</svelte:element>

<!-- eslint-enable svelte/no-navigation-without-resolve -->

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

	.danger {
		color: var(--color-danger);
	}

	.quiet {
		color: var(--color-text-secondary);
	}

	/* A row still to come: both its words in tertiary (a segment's trailing words too). */
	.dim,
	.dim .trailing {
		color: var(--color-text-tertiary);
	}

	/* Held (the discard under way): the words go quiet, as Button's disabled. */
	.row:disabled {
		color: var(--color-text-disabled);
		cursor: not-allowed;
	}

	/* The hairline is straight, so the row has no radius at rest. While a tint or a ring is drawn
	   it takes the radius and lets the hairline go, so both are round (ListRow's way). The
	   :not(:disabled) also outweighs the last-row rules above. */
	.row:active:not(:disabled),
	.row:focus-visible:not(:disabled) {
		border-bottom-color: transparent;
		border-radius: var(--radius-sm);
	}

	/* ListRow's tint, 8 px past the words (the box-shadow spread), so it never moves the layout. */
	.row:active:not(:disabled) {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover:not(:disabled) {
			border-bottom-color: transparent;
			border-radius: var(--radius-sm);
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.words {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	/* A second line: the words over it, 4 apart, in a 72 px row (Paper D2). */
	.lined {
		min-height: 4.5rem; /* 72, Paper */
	}

	.lined .words {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}

	.line {
		font: var(--type-caption);
		color: var(--color-text-tertiary);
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

	.row[aria-current] .trailing {
		color: var(--color-text);
	}

	/* Paper's 110 px value column on Segments' rows. */
	.trailing.column {
		flex: 0 0 6.875rem;
		text-align: end;
	}

	.chevron {
		display: grid;
		color: var(--color-text-tertiary);
	}

	/* The + sits in a 24 px slot, so the words end where a chevron's would. */
	.plus {
		justify-items: center;
		width: 1.5rem; /* 24, Paper */
	}
</style>
