<!--
  @component
  The plan changed (A5, Instrument v2, v2/11i): the sheet the Shell asks once, before the first
  set, when the fresh kit for a session the owner has not started logging is another planned
  session's (kit-refresh.ts 'replanned'). One question and its two answers: Use the new plan (the
  one filled button, which discards this untouched workout and starts the session again from the
  fresh kit) or Keep this one, a link. Escape, the scrim, × and a swipe are Keep this one, and
  the Shell then stops asking (it asks once per start). The sentence is neutral: the edit may be
  the owner's own, made in Train. A BottomSheet: a centred 480 px dialog from 1024 px, over the set
  with the set unmoved. In WorkoutMenu's module, so it loads with the menu, after the first paint.
-->
<script lang="ts">
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';

	interface Props {
		/** The offer stands: the plan changed and nothing is logged yet. */
		open: boolean;
		/** Use the new plan: resolves once the workout has been replaced, or could not be. */
		onuse: () => Promise<void>;
		/** Keep this one, or any other way of closing the sheet. */
		onkeep: () => void;
	}

	let { open, onuse, onkeep }: Props = $props();

	// The sheet's own state: it closes itself on Escape, the scrim and ×, which `open` then follows.
	let shown = $derived(open);
	let busy = $state(false);

	/** Closed while the new plan is being started: the answer decides, so it stays up. */
	function close() {
		if (busy) shown = true;
		else onkeep();
	}

	async function use() {
		if (!shown || busy) return;
		busy = true;
		try {
			await onuse();
		} finally {
			busy = false;
		}
	}
</script>

<BottomSheet
	bind:open={shown}
	title="The plan changed"
	onclose={close}
	data-testid="workout-replanned"
>
	<p class="sentence">
		This session changed after this device saved it. Nothing is logged yet, so nothing is lost.
	</p>
	<div class="action">
		<Button size="lg" block loading={busy} onclick={use} data-testid="replanned-use"
			>Use the new plan</Button
		>
		<div class="keep">
			<Button variant="link" onclick={() => shown && !busy && onkeep()} data-testid="replanned-keep"
				>Keep this one</Button
			>
		</div>
	</div>
</BottomSheet>

<style>
	.sentence {
		margin-bottom: var(--space-7);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.action {
		display: flex;
		flex-direction: column;
	}

	.keep {
		display: flex;
		justify-content: center;
		margin-top: var(--space-5);
	}
</style>
