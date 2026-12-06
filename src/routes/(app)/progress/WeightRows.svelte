<!--
  @component
  The rows of Body weight and of Weigh-ins (Instrument v2, spec v2/18 3.5): the weigh-ins as a day
  and a weight, then the rows that go further (Earlier entries, Show older) and the goal's row (Set
  a goal, What next). One list draws every kind, so its hairline rule (a rule under each row but
  the last) is one `ul`'s, never two components sharing a container. The words are the server's
  (WeightRow, screen.ts): nothing here formats. An entry is a button that opens its sheet when the
  page gives `onentry`, named by its words ("Monday 16 November, 78.4 kg": an aria-label that
  starts with the drawn words, because hidden words in a name are read with a space before the
  comma); without it (before the
  sheets exist, or without JavaScript) it is a plain row. A goal row without `ongoal` is not drawn.
  A row's press and hover tint is ListRow's and never moves the layout. Route-local to Progress.
-->
<script lang="ts">
	import Icon from '#lib/ui/components/Icon.svelte';
	import type { WeightRow } from './screen.ts';

	type Entry = Extract<WeightRow, { kind: 'entry' }>;

	interface Props {
		rows: WeightRow[];
		/** An entry was pressed: open its sheet. Without it an entry is a plain row. */
		onentry?: (row: Entry) => void;
		/** The goal row was pressed: open the goal sheet. Without it the row is not drawn. */
		ongoal?: () => void;
		'data-testid'?: string;
	}

	let { rows, onentry, ongoal, 'data-testid': testId }: Props = $props();
</script>

{#snippet entryBody(row: Entry)}
	<span class="name">{row.name}</span>
	<span class="visually-hidden">, </span>
	<span class="value">{row.value}</span>
{/snippet}

<ul class="weight-rows" data-testid={testId}>
	{#each rows as row, i (i)}
		{#if row.kind === 'entry'}
			<li>
				{#if onentry}
					<button
						type="button"
						class="row"
						aria-haspopup="dialog"
						aria-label="{row.name}, {row.value}"
						data-testid="weigh-in"
						data-day={row.day}
						data-value={row.weight}
						onclick={() => onentry(row)}
					>
						{@render entryBody(row)}
					</button>
				{:else}
					<div class="row" data-testid="weigh-in" data-day={row.day} data-value={row.weight}>
						{@render entryBody(row)}
					</div>
				{/if}
			</li>
		{:else if row.kind === 'link'}
			<li>
				<!-- eslint-disable svelte/no-navigation-without-resolve -- the href is built on the server (progress's own paths) -->
				<a
					class="row"
					href={row.href}
					data-testid={row.key === 'earlier' ? 'weight-earlier' : 'weigh-ins-older'}
					data-sveltekit-noscroll={row.key === 'older' ? '' : undefined}
					data-sveltekit-keepfocus={row.key === 'older' ? '' : undefined}
				>
					<span class="name" class:quiet={row.quiet}>{row.name}</span>
					{#if !row.quiet}<Icon name="chevron-right" size={14} class="chevron" />{/if}
				</a>
				<!-- eslint-enable svelte/no-navigation-without-resolve -->
			</li>
		{:else if ongoal}
			<li>
				<button
					type="button"
					class="row"
					aria-haspopup="dialog"
					data-testid="weight-goal-row"
					onclick={ongoal}
				>
					<span class="name">{row.name}</span>
					<span class="answer">{row.answer}</span>
					<Icon name="chevron-right" size={14} class="chevron" />
				</button>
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

	/* ListRow's tint: it reaches 8 px past the text and never moves the layout. */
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

	/* "Show older": a quiet link, no chevron. */
	.name.quiet {
		color: var(--color-text-secondary);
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

	.answer {
		flex: none;
		max-width: 60%;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-align: end;
	}

	.row :global(.chevron) {
		flex: none;
		color: var(--color-text-tertiary);
	}
</style>
