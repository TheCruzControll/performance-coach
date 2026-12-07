<!--
  @component
  A tappable row for tools and destinations (Instrument v2): a title, one line of supporting
  text, an optional trailing value and a chevron (or a `trailing` snippet such as a "Soon"
  badge). A hairline sits under each row but a list's last. Renders a link with `href`, a button
  with `onclick`, a static row when `disabled` (not yet available), or a status row with `static`
  (a fact, "Backups · 6 h ago": no chevron, full contrast). `danger` draws the title in
  the danger colour with no chevron ("Sign out"); `strong` sets the title in semibold, the row a
  sheet keeps first ("Stay signed in"); `muted` the title in secondary (a past item), and
  `valueTone="muted"` the value in tertiary (a placeholder, "Choose"). `lead` puts a word in a
  fixed column before the title, in tertiary `--type-secondary` ("First", "Then"), as wide as the
  caller's `--row-lead` (6 rem unless set); an empty lead keeps the column, so a row without one
  lines up with those that have it. Without `lead` there is no column. Full-width, at least 60 px
  tall: an easy thumb target.
-->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { IconName } from '../icons/icons';
	import Icon from './Icon.svelte';

	type Tone = 'accent' | 'strength' | 'running' | 'combat' | 'hypertrophy' | 'conditioning';

	interface Props {
		title: string;
		subtitle?: string;
		/**
		 * A word in a fixed column before the title ("First", "Then"), `--row-lead` wide; '' keeps
		 * the column empty. Left out, the row has no column.
		 */
		lead?: string;
		/**
		 * @deprecated v2 rows have no icon tiles: the icon is accepted and not drawn. Removed when
		 * the last screen row drops it.
		 */
		icon?: IconName;
		/** @deprecated Only the icon tile used it, and v2 rows have none. Accepted and not drawn. */
		tone?: Tone;
		/** The trailing value text ("kg, km", "3"), before the chevron. */
		value?: string;
		/**
		 * `warning` draws the value in the warning colour; its words must say why on their own.
		 * `muted` draws it in tertiary: a placeholder ("Choose") or a past item's detail.
		 */
		valueTone?: 'warning' | 'muted';
		/** A past or set-aside item: the title in secondary (Injuries' "Better now"). */
		muted?: boolean;
		/** A status row: no action and no chevron, at full contrast (unlike `disabled`). */
		static?: boolean;
		/** The title in the danger colour, with no chevron ("Sign out"). */
		danger?: boolean;
		/** The title in semibold: the one row a sheet keeps first. */
		strong?: boolean;
		href?: string;
		onclick?: (event: MouseEvent) => void;
		/** Shown but not actionable yet; pair with a "Soon" badge in `trailing`. */
		disabled?: boolean;
		trailing?: Snippet;
		onpointerdown?: (event: PointerEvent) => void;
		onpointerenter?: (event: PointerEvent) => void;
		/** The destination open beside a list of rows (a section beside its editor). */
		'aria-current'?: 'page';
		/** A status row whose value is still loading (a Skeleton in `trailing`). */
		'aria-busy'?: boolean;
		/** A row that opens a sheet (PickRow, SheetRow). */
		'aria-haspopup'?: 'dialog';
		/** The row's error line, and the error it marks (PickRow, SheetRow). */
		'aria-describedby'?: string;
		'aria-invalid'?: 'true';
		/** The id of the sub-screen this row opens, so closing it can put the focus back here. */
		'data-opens'?: string;
		'data-testid'?: string;
		/** SvelteKit's preload mode for this link ('off' for a page whose load writes). */
		'data-sveltekit-preload-data'?: 'hover' | 'tap' | 'off';
	}

	let {
		title,
		subtitle,
		lead,
		icon: _icon,
		tone: _tone,
		value,
		valueTone,
		static: isStatic = false,
		danger = false,
		strong = false,
		muted = false,
		href,
		onclick,
		disabled = false,
		trailing,
		...rest
	}: Props = $props();
</script>

{#snippet body()}
	<!-- The lead's space is its own: a row without a lead keeps its text exactly as it was, and one
	     with a lead reads "First Squat 120 kg". -->
	{#if lead !== undefined}<span class="lead">{lead}</span>
	{/if}<span class="text">
		<span class="title">{title}</span>
		{#if subtitle}<span class="subtitle">{subtitle}</span>{/if}
	</span>
	{#if value}<span class="value" data-tone={valueTone}>{value}</span>{/if}
	{#if trailing}{@render trailing()}{:else if !(disabled || danger || isStatic)}<span
			class="chevron"><Icon name="chevron-right" size={14} /></span
		>{/if}
{/snippet}

{#if disabled || isStatic}
	<div
		class="row"
		aria-disabled={disabled ? 'true' : undefined}
		data-danger={danger ? '' : undefined}
		data-strong={strong ? '' : undefined}
		data-muted={muted ? '' : undefined}
		{...rest}
	>
		{@render body()}
	</div>
{:else if href}
	<a
		class="row interactive"
		{href}
		data-danger={danger ? '' : undefined}
		data-strong={strong ? '' : undefined}
		data-muted={muted ? '' : undefined}
		{...rest}
	>
		{@render body()}
	</a>
{:else}
	<button
		type="button"
		class="row interactive"
		{onclick}
		data-danger={danger ? '' : undefined}
		data-strong={strong ? '' : undefined}
		data-muted={muted ? '' : undefined}
		{...rest}
	>
		{@render body()}
	</button>
{/if}

<style>
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		width: 100%;
		min-height: 3.75rem;
		padding: var(--space-2) 0;
		border: 0;
		border-bottom: 1px solid var(--color-hairline);
		background: transparent;
		box-shadow: none;
		color: var(--color-text);
		text-align: left;
	}

	/* The last row of a list has no hairline. A row is last when nothing follows it in its
	   parent; in a list item (li) it is last when its item is the list's last item. */
	.row:last-child {
		border-bottom-color: transparent;
	}

	:global(li) > .row:last-child {
		border-bottom-color: var(--color-hairline);
	}

	:global(li:last-child) > .row {
		border-bottom-color: transparent;
	}

	.interactive {
		cursor: pointer;
	}

	/* The hairline is a straight 1 px line, so the row has no radius at rest (a radius on a lone
	   border-bottom bends the line up at both ends). While a tint or a ring is drawn, the row takes
	   the radius and lets the hairline go, so the tint and the ring are round. The doubled class
	   outweighs the last-row rules above. */
	.row.interactive:active,
	.row.interactive:focus-visible,
	.row.interactive[aria-current='page'] {
		border-bottom-color: transparent;
		border-radius: var(--radius-sm);
	}

	/* The tint reaches 8 px past the text (the box-shadow spread), so it never moves the layout. */
	.interactive:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.row.interactive:hover {
			border-bottom-color: transparent;
			border-radius: var(--radius-sm);
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	/* The open destination: a tint, and aria-current says it too. */
	.row[aria-current='page'] {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	/* The lead column: one word in tertiary, 15/18, as wide as the caller's --row-lead. */
	.lead {
		flex: none;
		width: var(--row-lead, 6rem);
		font: var(--type-secondary);
		line-height: 1.2;
		color: var(--color-text-tertiary);
	}

	.text {
		flex: 1;
		display: grid;
		min-width: 0;
	}

	.title {
		font: var(--type-row);
	}

	.row[aria-current='page'] .title {
		font-weight: var(--weight-semibold);
	}

	.subtitle {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.value {
		flex: none;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
	}

	.value[data-tone='warning'] {
		color: var(--color-warning);
	}

	.value[data-tone='muted'] {
		color: var(--color-text-tertiary);
	}

	.chevron {
		display: grid;
		color: var(--color-text-tertiary);
	}

	.row[data-strong] .title {
		font-weight: var(--weight-semibold);
	}

	.row[data-danger] .title {
		color: var(--color-danger);
	}

	.row[data-muted] .title {
		color: var(--color-text-secondary);
	}

	/* Not available yet: quieter, without lowering text contrast below 4.5:1. */
	.row[aria-disabled='true'] {
		border-style: solid;
	}

	.row[aria-disabled='true'] .title {
		color: var(--color-text-secondary);
	}
</style>
