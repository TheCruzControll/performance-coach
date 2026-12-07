<!--
  @component
  Segments (v2/13c, Paper F4): the run's segments as one list, a screen of its own beside the
  segment (the top line's back link, '‹ Interval 3', takes the way back). The title is the
  workout's, the subline how many are done and the run's time (`time`, ticking, the view's), and
  one MenuRow per row of run-screen.ts's segmentsRows: done rows in the text colour with their time,
  the current one in 600 with 'Now', the ones to come tertiary with what they ask for, the to-do
  rounds of a repeat group folded into one. Add a segment, the last row, is secondary and has no
  hairline under it. A tap hands the row to the view (`onpick`: a done row's correction, the
  current one back to its screen, a to-do row its position); Add a segment hands `onadd`, and
  fetches its sheet on a first pointer or key (`onaddintent`). The title takes the focus as the
  screen opens (RunView), so the focus never falls to the page.
-->
<script lang="ts">
	import MenuRow from '../MenuRow.svelte';
	import type { SegmentsWords } from './run-screen.ts';

	interface Props {
		words: SegmentsWords;
		/** The run's time, as the top line's clock would say it: '16:05'. */
		time: string;
		/** A row tapped. */
		onpick: (row: SegmentsWords['rows'][number], event: MouseEvent) => void;
		/** Add a segment: the kinds sheet; `onaddintent` fetches it. */
		onadd: (event: MouseEvent) => void;
		onaddintent?: () => void;
	}

	let { words, time, onpick, onadd, onaddintent }: Props = $props();
</script>

<svelte:head>
	<title>Segments · Run · Performance Coach</title>
</svelte:head>

<section class="segments" aria-labelledby="segments-title" data-testid="run-segments">
	<div class="head">
		<h2 id="segments-title" tabindex="-1">{words.title}</h2>
		<p>{words.subline} · {time}</p>
	</div>
	<ul class="rows">
		{#each words.rows as row (row.position)}
			<li>
				<MenuRow
					column
					dim={row.state === 'todo'}
					current={row.state === 'current'}
					trailing={row.trailing}
					data-state={row.state}
					data-testid="run-segment"
					onclick={(event) => onpick(row, event)}>{row.name}</MenuRow
				>
			</li>
		{/each}
		<li>
			<MenuRow
				quiet
				haspopup
				onpointerdown={onaddintent}
				onfocus={onaddintent}
				onclick={onadd}
				data-testid="add-segment">Add a segment</MenuRow
			>
		</li>
	</ul>
</section>

<style>
	.segments {
		min-width: 0;
	}

	/* Paper F4: 40 above the title, 8 between it and the subline, the gutter at the sides. */
	.head {
		display: grid;
		gap: var(--space-2);
		padding: var(--space-10) var(--gutter) 0;
	}

	h2 {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.head p {
		font: var(--type-body);
		font-variant-numeric: lining-nums tabular-nums;
		color: var(--color-text-secondary);
	}

	.rows {
		margin: 0;
		padding: var(--space-7) var(--gutter) 0;
		list-style: none;
	}
</style>
