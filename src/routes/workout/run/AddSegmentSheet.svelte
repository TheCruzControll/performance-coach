<!--
  @component
  Add a segment (v2/13c, Paper F5): the kind of the segment about to be run, one MenuRow for each
  of the app's eight kinds in the order SEGMENT_WORDS has them (Paper draws five). The kind picked
  last is the current row, its words in 600 with a check at its end. A tap hands the kind to the
  run view (`onpick`), which makes the segment a free one of that kind, moves the device to it and
  closes Segments; the sheet closes as it is picked. A BottomSheet, a centred 480 px dialog from
  1024 px. Code-split: the run view loads it from its opener.
-->
<script lang="ts">
	import type { RunSegmentKind } from '#lib/domain/training/vocabulary.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import MenuRow from '../MenuRow.svelte';
	import { SEGMENT_WORDS } from './run-log.ts';

	interface Props {
		open: boolean;
		/** The kind picked last: the current row. */
		current: RunSegmentKind;
		/** A kind picked; the sheet closes. */
		onpick: (kind: RunSegmentKind) => void;
	}

	let { open = $bindable(), current, onpick }: Props = $props();

	const kinds = Object.entries(SEGMENT_WORDS) as [RunSegmentKind, string][];

	function pick(kind: RunSegmentKind) {
		// A tap landing while the sheet closes does nothing: it was closed without picking.
		if (!open) return;
		open = false;
		onpick(kind);
	}
</script>

<BottomSheet bind:open title="Add a segment" data-testid="add-segment-sheet">
	<ul class="kinds">
		{#each kinds as [kind, words] (kind)}
			<li>
				<MenuRow
					current={kind === current}
					onclick={() => pick(kind)}
					data-testid="add-segment-kind"
				>
					<span class="kind"
						>{words}{#if kind === current}<Icon name="check" size={16} />{/if}</span
					>
				</MenuRow>
			</li>
		{/each}
	</ul>
</BottomSheet>

<style>
	.kinds {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* The check sits at the row's end, where a chevron would. */
	.kind {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
	}
</style>
