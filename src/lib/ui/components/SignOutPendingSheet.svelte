<!--
  @component
  Asks before signing out deletes the workout changes this device has not synced (the offline
  workout sync ADR, 'Losing the session'): sign out and delete them, or stay signed in and keep
  every one. Two rows (Instrument v2, v2/04b): the stay row in semibold, then the delete row in the
  danger colour. Paper's words (9 · Profile, "Sign out with unsent changes", v2/23d), the same on
  both screens that use it, Security and the recovery screen, which load it only when they need to
  ask (`sign-out-words.ts`). `stay` names the first row: "Stay signed in" (Security), "Stay and
  make a passkey" (the recovery screen).
-->
<script lang="ts">
	import { signOutPendingWords } from '../sign-out-words.ts';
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

	const words = $derived(signOutPendingWords(count));
</script>

<BottomSheet
	bind:open
	title={words.title}
	description={words.description}
	data-testid="signout-pending-sheet"
>
	<ul class="rows">
		<li>
			<ListRow strong title={stay} onclick={() => (open = false)} data-testid="signout-stay">
				{#snippet trailing()}{/snippet}
			</ListRow>
		</li>
		<li>
			<ListRow danger title={words.remove} onclick={onconfirm} data-testid="signout-delete" />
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
