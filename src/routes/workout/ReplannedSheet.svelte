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
  Use the new plan that could not be done (the workout was touched, or the discard was not saved)
  keeps the sheet open with a red line saying the workout is as it was: Keep this one is there.
  It opens by itself, with no opener to give the focus back to, so once it has closed with the
  focus nowhere (the body, or still inside the closed dialog) the focus goes to the page's h1, and
  the page is where it was.
-->
<script lang="ts">
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';

	interface Props {
		/** The offer stands: the plan changed and nothing is logged yet. */
		open: boolean;
		/** Use the new plan: false once the workout could not be replaced, and stays as it was. */
		onuse: () => Promise<boolean>;
		/** Keep this one, or any other way of closing the sheet. */
		onkeep: () => void;
	}

	let { open, onuse, onkeep }: Props = $props();

	// The sheet's own state: it closes itself on Escape, the scrim and ×, which `open` then follows.
	let shown = $derived(open);
	let busy = $state(false);
	/** Use the new plan was answered with a workout that stays. */
	let stayed = $state(false);

	/** Closed while the new plan is being started: the answer decides, so it stays up. */
	function close() {
		if (busy) shown = true;
		else onkeep();
	}

	/** The focus is nowhere: on the page's body, or still inside the sheet that has just closed. */
	function nowhere() {
		const at = document.activeElement;
		return !at || at === document.body || !!at.closest('dialog:not([open])');
	}

	/**
	 * It has closed and the focus is on nothing (it opened by itself, so no control opened it): the
	 * page's h1, the same place a screen reader starts. BottomSheet calls this as the dialog closes,
	 * with the focus still on Keep this one (or the sheet, after Escape) inside it: that is nowhere
	 * too. Again on the next frames while WebKit refuses it (focus-return.ts).
	 */
	function closed() {
		stayed = false;
		if (!nowhere()) return;
		const heading = document.querySelector<HTMLElement>('main h1');
		if (!heading) return;
		heading.tabIndex = -1;
		heading.style.outline = 'none';
		returnFocus(heading, nowhere);
	}

	async function use() {
		if (!shown || busy) return;
		busy = true;
		stayed = false;
		try {
			stayed = !(await onuse());
		} catch {
			stayed = true;
		} finally {
			busy = false;
		}
	}
</script>

<BottomSheet
	bind:open={shown}
	title="The plan changed"
	onclose={close}
	onclosed={closed}
	data-testid="workout-replanned"
>
	<p class="sentence">
		This session changed after this device saved it. Nothing is logged yet, so nothing is lost.
	</p>
	{#if stayed}
		<p class="error" role="alert" data-testid="replanned-stayed">
			Couldn’t start the new plan. This workout is as you left it.
		</p>
	{/if}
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

	/* The red line sits under the sentence, and takes the gap above the buttons. */
	.sentence:has(+ .error) {
		margin-bottom: var(--space-3);
	}

	.error {
		margin-bottom: var(--space-7);
		font: var(--type-secondary);
		font-weight: var(--weight-medium);
		color: var(--color-danger);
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
