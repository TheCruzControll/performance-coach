<!--
  @component
  Leaving the recovery codes before they are saved (Instrument v2, v2/04c, U5): go back and save
  them, or leave anyway, which the codes do not survive. Two rows, as the pending-changes sheet is:
  the stay row in semibold, then the danger row. The setup screen loads it on intent, the first
  time the owner tries to leave with the codes unsaved; it replaces the browser's confirm().
-->
<script lang="ts">
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { LEAVE_CODES } from '../auth-words.ts';

	interface Props {
		open: boolean;
		/** "Leave anyway": the setup screen lets the navigation go on. */
		onleave: () => void;
	}

	let { open = $bindable(), onleave }: Props = $props();
</script>

<BottomSheet
	bind:open
	title={LEAVE_CODES.title}
	description={LEAVE_CODES.description}
	data-testid="leave-codes-sheet"
>
	<ul class="rows">
		<li>
			<ListRow
				strong
				title={LEAVE_CODES.stay}
				onclick={() => (open = false)}
				data-testid="leave-stay"
			>
				{#snippet trailing()}{/snippet}
			</ListRow>
		</li>
		<li>
			<ListRow danger title={LEAVE_CODES.leave} onclick={onleave} data-testid="leave-anyway" />
		</li>
	</ul>
</BottomSheet>

<style>
	.rows {
		margin: 0;
		padding: 0 0 var(--space-2);
		list-style: none;
	}
</style>
