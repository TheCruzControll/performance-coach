<!--
  @component
  An archived conversation's foot (v2/20e, spec 4.6, Paper's "Archived conversation"): where the
  composer would be, one tertiary line saying when it was archived, and one quiet button,
  'Bring it back'. The conversation reads as it was; nothing can be asked until it is back.
  - Bring it back unarchives it and loads the page again: the conversation is open, with its
    composer, and focus moves to the composer's field. The button is busy while it is sent, and
    stays enabled so it keeps focus.
  - A failure adds one red line (an alert) and changes nothing; the button reads 'Try again' and
    keeps focus, and sends it again.
  - An answer that comes after the owner has left this conversation acts on nothing: the page has
    moved on, and focus is not pulled back.
  Thread draws one per archived conversation (keyed by its id), after the conversation, so it ships
  in the conversation's lazy chunk and a failure never follows the owner to another conversation.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import Button from '#lib/ui/components/Button.svelte';
	import { manageThread } from './manage';

	interface Props {
		/** The archived conversation. */
		id: string;
		/** 'Archived today.', 'Archived on 12 Oct.'; null reads as the bare invitation. */
		archivedOn: string | null;
	}

	let { id, archivedOn }: Props = $props();

	let sending = $state(false);
	let failed = $state(false);

	/** The owner is still on the page this was sent from. */
	const here = () => page.params.thread === id;

	async function bringBack() {
		if (sending) return;
		sending = true;
		failed = false;
		const done = await manageThread(id, { action: 'unarchive' });
		sending = false;
		if (!here()) return;
		if (!done) {
			failed = true;
			return;
		}
		await invalidateAll();
		await tick();
		if (!here()) return;
		document.querySelector<HTMLTextAreaElement>('[data-testid="composer"] textarea')?.focus();
	}
</script>

<section class="foot" data-testid="archived-foot">
	<p class="when">{archivedOn ? `${archivedOn} ` : ''}Bring it back to carry on.</p>
	{#if failed}
		<p class="error" role="alert" data-testid="unarchive-failed">
			That didn’t go through. Nothing has changed.
		</p>
	{/if}
	<Button
		variant="secondary"
		size="lg"
		block
		busy={sending}
		onclick={bringBack}
		data-testid="unarchive">{failed ? 'Try again' : 'Bring it back'}</Button
	>
</section>

<style>
	.foot {
		padding-top: var(--space-7);
		padding-bottom: var(--space-11);
	}

	.when {
		padding-bottom: var(--space-5);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.error {
		padding-bottom: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-danger);
	}
</style>
