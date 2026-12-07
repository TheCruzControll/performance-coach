<!--
  @component
  The rows of Weigh-ins (Instrument v2, spec v2/18 3.5 and 6): the weigh-ins of a month as a day and
  a weight, a hairline rule under each but the last, in one `ul` so the rule stays one list's. The
  words are the server's (WeightRow, screen.ts): nothing here formats. An entry with `onentry` is a
  button that opens its sheet; without it a plain row. A link row leads on: Earlier entries with its
  chevron, Show older quiet and with none, which keeps the page's place and focus
  (`data-sveltekit-noscroll`, `data-sveltekit-keepfocus`). A button entry is named by an aria-label
  that starts with its drawn words ("Monday 16, 78.4 kg": hidden words inside a name are read with
  a space before them). Progress's home draws its two
  newest weigh-ins with FigureRows instead, for the 62 KB it may ship; this component is Weigh-ins'
  (its own route). An entry's pointerdown is its sheet's intent (`onintent`), and the entry whose
  sheet is on its way shows a spinner and aria-busy (`busy`, its id). Route-local to Progress.
-->
<script lang="ts">
	import Icon from '#lib/ui/components/Icon.svelte';
	import Spinner from '#lib/ui/components/Spinner.svelte';
	import type { WeightEntryRow, WeightRow } from './screen.ts';

	interface Props {
		rows: WeightRow[];
		/** An entry was pressed: it opens its sheet. Without it an entry is a plain row. */
		onentry?: (entry: WeightEntryRow) => void;
		/** An entry is about to be pressed (pointerdown): the page fetches its sheet's code. */
		onintent?: () => void;
		/** The entry whose sheet's code is on its way: it shows a spinner and says it is busy. */
		busy?: number | null;
		'data-testid'?: string;
	}

	let { rows, onentry, onintent, busy = null, 'data-testid': testId }: Props = $props();
</script>

<ul class="weight-rows" data-testid={testId}>
	<!-- Keyed by what a row is, so Show older stays the same element while the rows around it change. -->
	{#each rows as row (row.kind === 'entry' ? `e${row.id}` : row.kind === 'link' ? row.key : 'goal')}
		{#if row.kind === 'entry'}
			<li>
				{#if onentry}
					<button
						type="button"
						class="row"
						aria-haspopup="dialog"
						aria-label="{row.name}, {row.value}"
						aria-busy={busy === row.id || undefined}
						onpointerdown={onintent}
						onclick={() => onentry(row)}
						data-testid="weigh-in"
						data-day={row.day}
						data-value={row.weight}
					>
						<span class="name">{row.name}</span>
						{#if busy === row.id}<span class="busy"><Spinner size={16} /></span>{/if}
						<span class="value">{row.value}</span>
					</button>
				{:else}
					<div class="row" data-testid="weigh-in" data-day={row.day} data-value={row.weight}>
						<span class="name">{row.name}</span>
						<span class="visually-hidden">, </span>
						<span class="value">{row.value}</span>
					</div>
				{/if}
			</li>
		{:else if row.kind === 'link'}
			<li>
				<!-- eslint-disable svelte/no-navigation-without-resolve -- built on the server (screens/weigh-ins.ts) -->
				<a
					class="row link"
					class:quiet={row.quiet}
					href={row.href}
					data-sveltekit-noscroll={row.key === 'older' ? '' : undefined}
					data-sveltekit-keepfocus={row.key === 'older' ? '' : undefined}
					data-testid={row.key === 'older' ? 'weigh-ins-older' : 'weight-earlier'}
				>
					<span class="name">{row.name}</span>
					{#if !row.quiet}<span class="chevron"><Icon name="chevron-right" size={14} /></span>{/if}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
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

	/* A button or a link is pressed, hovered and focused as a ListRow is: a tint that never moves the layout. */
	button.row,
	a.row {
		cursor: pointer;
	}

	button.row:active,
	a.row:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		button.row:hover,
		a.row:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	/* Its sheet's code is on its way: the press stays tinted, with a spinner before the weight. */
	button.row[aria-busy='true'] {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	.busy {
		display: grid;
		flex: none;
		color: var(--color-text-tertiary);
	}

	button.row:focus-visible,
	a.row:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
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

	/* Show older says its words quietly (17/22 secondary, Paper). */
	.quiet .name {
		color: var(--color-text-secondary);
	}

	.chevron {
		display: grid;
		flex: none;
		color: var(--color-text-tertiary);
	}
</style>
