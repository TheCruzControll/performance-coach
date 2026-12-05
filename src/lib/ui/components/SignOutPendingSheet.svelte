<!--
  @component
  Asks before signing out deletes the workout changes this device has not synced (the offline
  workout sync ADR, 'Losing the session'): sign out and delete them, or stay signed in and keep
  every one. Two rows (Instrument v2, v2/04b): the stay row in semibold, then the delete row in the
  danger colour. Shared by Security and the recovery screen, which load it only when they need to
  ask. `stay` names the first row: "Stay signed in" (Security), "Stay and make a passkey" (the
  recovery screen). The counts are words.
-->
<script lang="ts">
	import { inWords } from '../count-words.ts';
	import BottomSheet from './BottomSheet.svelte';
	import ListRow from './ListRow.svelte';

	interface Props {
		open: boolean;
		/** How many workout changes have not reached the server. */
		count: number;
		onconfirm: () => void;
		/** The first row, which keeps every change. */
		stay?: string;
	}

	let { open = $bindable(), count, onconfirm, stay = 'Stay signed in' }: Props = $props();

	const words = $derived(inWords(count));
	const counted = $derived(words.charAt(0).toUpperCase() + words.slice(1));
	const title = $derived(
		count === 1 ? 'Sign out and lose one change?' : `Sign out and lose ${words} changes?`
	);
	const description = $derived(
		count === 1
			? 'One workout change on this phone hasn’t been sent yet. Signing out deletes it.'
			: `${counted} workout changes on this phone haven’t been sent yet. Signing out deletes them.`
	);
</script>

<BottomSheet bind:open {title} {description} data-testid="signout-pending-sheet">
	<ul class="rows">
		<li>
			<ListRow strong title={stay} onclick={() => (open = false)} data-testid="signout-stay">
				{#snippet trailing()}{/snippet}
			</ListRow>
		</li>
		<li>
			<ListRow
				danger
				title="Sign out and delete"
				onclick={onconfirm}
				data-testid="signout-delete"
			/>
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
