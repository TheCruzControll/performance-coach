<!--
  @component
  What a proposal changes, as one table (Instrument v2, v2/19e): a header row with `Now` and
  `After` over their columns, then a row a change, its label as the row's header, what it was
  under Now and what it becomes under After. A real table, so a screen reader reads "Sets, Now,
  3 × 8 a side, After, 3 × 8 a side". An added change's Now reads 'Not planned'; a removed one's
  After reads 'Removed', with what it was struck through under Now. Every cell wraps: a row grows
  past its 50 px when its words are long ('1 × 5 @ RPE 8, 100 kg, rest 3:00').
  - `thread` (the default): the header row sits 24 px down, and the last row keeps its hairline,
    since a row follows it (the card in the conversation, the weekly review's deload card).
  - `page`: the proposal's own page, whose header row starts at the top and whose last row has
    no hairline. `days` puts each row's weekday under its label ('Wed'), when the page's rows fall
    on more than one day.
  Rows are keyed by their place: two changes can carry the same label.
-->
<script lang="ts">
	import type { ProposalCardRow } from '#lib/domain/coach/cards.ts';

	interface Props {
		rows: readonly ProposalCardRow[];
		layout?: 'thread' | 'page';
		/** Each row's weekday ('Wed'), by its place in `rows`; null for a row with none. */
		days?: readonly (string | null)[];
	}

	let { rows, layout = 'thread', days }: Props = $props();
</script>

<table class="diff" data-layout={layout} data-testid="diff-rows">
	<thead>
		<tr>
			<td class="corner"></td>
			<th scope="col" class="now">Now</th>
			<th scope="col">After</th>
		</tr>
	</thead>
	<tbody>
		{#each rows as row, i (i)}
			<tr class="row" data-testid="diff-row">
				<th scope="row" class="cell head"
					><span class="label">{row.label}</span>{#if days?.[i]}<span class="day">{days[i]}</span
						>{/if}</th
				>
				<td class="cell before"
					>{#if row.before === null}Not planned{:else if row.after === null}<del>{row.before}</del
						>{:else}{row.before}{/if}</td
				>
				<td class="cell after">{row.after ?? 'Removed'}</td>
			</tr>
		{/each}
	</tbody>
</table>

<style>
	.diff {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}

	/* Paper's columns: the label in 76 px, Now in 120 px, After in the rest. A narrower box (a
	   card's at 320 px) shares its width out so After keeps room for its words. */
	.corner {
		width: min(4.75rem, 28%); /* 76, Paper: no token */
		padding: 0;
	}

	.now {
		width: min(7.5rem, 36%); /* 120, Paper: no token */
	}

	thead th {
		padding: var(--space-6) var(--space-3) 0 0;
		font: var(--type-caption);
		color: var(--color-text-tertiary);
		text-align: start;
	}

	.diff[data-layout='page'] thead th {
		padding-top: 0;
	}

	.row {
		border-bottom: 1px solid var(--color-hairline);
	}

	.diff[data-layout='page'] .row:last-child {
		border-bottom: 0;
	}

	/* 16 px over and under a line of 18 is Paper's 50 px row; a longer one grows. The font
	   shorthand resets the figures, so tabular ones are set after it. */
	.cell {
		padding: var(--space-4) var(--space-3) var(--space-4) 0;
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18, Paper: no token */
		font-variant-numeric: tabular-nums;
		text-align: start;
		vertical-align: baseline;
		overflow-wrap: anywhere;
	}

	.cell:last-child {
		padding-right: 0;
	}

	.head,
	.before {
		color: var(--color-text-tertiary);
	}

	.after {
		color: var(--color-text);
	}

	.label,
	.day {
		display: block;
	}

	.day {
		font: var(--type-caption);
	}

	del {
		text-decoration-thickness: 1px;
	}
</style>
