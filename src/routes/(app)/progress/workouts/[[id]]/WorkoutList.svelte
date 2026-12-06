<!--
  @component
  History's list (Instrument v2, spec v2/16 4): one line a session, grouped by week, then by month.
  The workouts finished on this device and not sent yet come first, as one group of rows that are
  not links (the server has no detail for them yet), then each group of the completed ones ('This
  week', 'Last week', 'November', 'October 2025') under its label: a day word, the title and how
  long it took, with the number that matters for its kind read out only. A row is one link,
  60 px, with aria-current on the workout shown beside the list and aria-busy while it loads. A
  group goes on across a page ('Show older' appends), its label shown once. Each group is its own
  PastRows, so no hairline rule reaches across two components. The groups are the children of
  the page's list section, which hides them on a phone once a workout is open.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { navigating } from '$app/state';
	import type { PastListRow, PastRow } from './history.server';
	import { groupRows, listRow } from './past-list.ts';
	import PastRows from './PastRows.svelte';

	interface Props {
		rows: readonly PastListRow[];
		/** The workouts waiting on this device, as rows (past-list.ts waitingRows). */
		waiting: readonly PastRow[];
		/** The workout shown beside the list. */
		selected: string | null;
	}

	let { rows, waiting, selected }: Props = $props();

	const groups = $derived(groupRows(rows));

	/** A group's rows as PastRows draws them: each a link, the one open current, the one loading busy. */
	function linked(group: readonly PastListRow[]): PastRow[] {
		return group.map((row) => {
			const href = resolve('/(app)/progress/workouts/[[id]]', { id: row.id });
			return listRow(row, {
				href,
				current: row.id === selected,
				busy: navigating.to?.url.pathname === href
			});
		});
	}
</script>

{#if waiting.length > 0}
	<section class="group" aria-labelledby="history-label-waiting" data-testid="history-waiting">
		<p class="label" id="history-label-waiting">Waiting to send, saved on this device</p>
		<PastRows rows={waiting} />
	</section>
{/if}
{#each groups as group, i (i)}
	<section
		class="group"
		aria-labelledby="history-label-{i}"
		data-testid="history-group"
		data-group={group.key}
	>
		<p class="label" id="history-label-{i}">{group.label}</p>
		<PastRows rows={linked(group.rows)} />
	</section>
{/each}

<style>
	.group {
		padding-top: var(--space-9);
		min-width: 0;
	}

	.label {
		margin: 0;
		padding-bottom: var(--space-1-5);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}
</style>
