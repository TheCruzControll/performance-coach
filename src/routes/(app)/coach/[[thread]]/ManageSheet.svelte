<!--
  @component
  Managing one conversation (v2/20d, spec 4.4, Paper's "Manage sheet" and "Rename sheet"). Two
  sheets, one at a time: Manage, titled by the conversation's name, with three rows, and Rename,
  which Manage hands over to.
  - Rename (a row with a dialog): Manage closes and Rename opens, one field holding the name as it
    is shown and one filled Save, the only way to save. Save is busy while it is sent; done, the
    page loads again, the sheet closes and focus goes back to what opened Manage (`opener`). A
    refused or failed save adds one red line and changes nothing; Save sends it again.
  - Archive ('Kept, read only'): busy while it is sent ('Archiving…'). Done, the sheet closes and
    a toast offers Undo, which unarchives it (a failed Undo offers Try again). The page loads again,
    or, from the conversation's own name (`archiveTo`), goes to History, but only while the owner
    is still on that conversation's page when the answer comes: a late answer never pulls them off
    wherever they have gone since. A failed archive adds the red line; the row stays and pressing
    it again is the retry. Until History draws the line itself (v2/20f) the toast is the way back.
  - Start a new chat: a link to the greeting; the sheet closes with the navigation.
  A closing sheet stays modal and clickable through its transition, so every action here ignores a
  sheet that is not open. The top line and History's rows fetch this on the first press, so neither
  ships with it. Unbound, the sheet is open as it mounts (the top line mounts a fresh one per press).
-->
<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import { SCREEN_FAILURE_LABEL } from '#lib/ui/coach/coach-notices.ts';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { manageThread, THREAD_TITLE_CHARS, type ThreadAction } from './manage';

	interface Props {
		/** Bound by History's rows; left unbound, open from the start. */
		open?: boolean;
		/** The conversation, and its name as it is shown now (Manage's title, Rename's start). */
		thread: { id: string; title: string };
		/** Called before the page loads again after a change (History's older pages go stale). */
		onchanged?: () => void;
		/**
		 * Where the owner goes once it is archived, if still on this conversation's page: History,
		 * which the sheet waits for before offering Undo. Left out, the page loads again (History's
		 * row: the list shows it gone).
		 */
		archiveTo?: 'history';
		/** What opened Manage: Rename's close puts focus back there, as the sheet's own would. */
		opener?: () => HTMLElement | null | undefined;
	}

	let { open = $bindable(true), thread, onchanged, archiveTo, opener }: Props = $props();

	let renameOpen = $state(false);
	// svelte-ignore state_referenced_locally
	let name = $state(thread.title);
	let sending = $state<ThreadAction | null>(null);
	let failed = $state<ThreadAction | null>(null);
	/** Torn down: the next press mounts a new sheet, which an old answer must not close. */
	let gone = false;
	onDestroy(() => (gone = true));

	const blank = $derived(name.trim() === '');

	/** Rename closes Manage and opens its own sheet, holding the name as it is shown now. */
	function renameIt() {
		if (!open || sending) return;
		name = thread.title;
		failed = null;
		open = false;
		renameOpen = true;
	}

	async function rename(event?: SubmitEvent) {
		event?.preventDefault();
		if (!renameOpen || blank || sending) return;
		sending = 'rename';
		failed = null;
		const done = await manageThread(thread.id, { action: 'rename', title: name });
		if (!done) {
			sending = null;
			if (!gone) failed = 'rename';
			return;
		}
		// Busy until the sheet has closed: a second Save, or Enter, sends nothing while the page loads.
		try {
			onchanged?.();
			await invalidateAll();
			if (!gone) renameOpen = false;
		} finally {
			sending = null;
		}
	}

	/** Rename has closed, by any means: focus goes back to what opened Manage. */
	function renameClosed() {
		const to = opener?.();
		if (to) void tick().then(() => returnFocus(to, nowhere));
	}

	/** Focus is nowhere the owner put it: on the page's body, or in a sheet that is closing. */
	function nowhere() {
		const at = document.activeElement;
		return !at || at === document.body || !!at.closest('dialog');
	}

	async function archive() {
		if (!open || sending) return;
		// The conversation sent, kept for the answer: `thread` is whatever the page shows by then.
		const target = { id: thread.id, title: thread.title };
		sending = 'archive';
		failed = null;
		const done = await manageThread(target.id, { action: 'archive' });
		sending = null;
		if (!done) {
			if (!gone) failed = 'archive';
			return;
		}
		if (!gone) open = false;
		const changed = onchanged; // Undo runs after the sheet has gone
		changed?.();
		// Navigating is the owner's to be taken to only while they are still on this conversation.
		const stays = archiveTo === 'history' && page.params.thread === target.id;
		await (stays
			? goto(resolve('/(app)/coach/history'), { state: { justArchived: target } })
			: invalidateAll());
		toast.show('Conversation archived', {
			duration: 6000,
			action: { label: 'Undo', onclick: () => void undo(target.id, changed) }
		});
	}

	async function undo(id: string, changed?: () => void) {
		if (await manageThread(id, { action: 'unarchive' })) {
			changed?.();
			return invalidateAll();
		}
		toast.show(SCREEN_FAILURE_LABEL.action_failed, {
			tone: 'danger',
			duration: 0,
			action: { label: 'Try again', onclick: () => void undo(id, changed) }
		});
	}

	/** A tap on the closing sheet's link stays put; on the open one the sheet goes with the navigation. */
	function newChat(event: MouseEvent) {
		if (!open) event.preventDefault();
		else open = false;
	}

	const FAILED = 'That didn’t go through. Nothing has changed.';
</script>

{#snippet plain()}{/snippet}

<BottomSheet bind:open title={thread.title} data-testid="manage-sheet">
	<ListRow
		title="Rename"
		trailing={plain}
		aria-haspopup="dialog"
		onclick={renameIt}
		data-testid="rename-thread"
	/>
	<ListRow
		title="Archive"
		value={sending === 'archive' ? 'Archiving…' : 'Kept, read only'}
		valueTone="muted"
		trailing={plain}
		aria-busy={sending === 'archive'}
		onclick={archive}
		data-testid="archive"
	/>
	<!-- A ListRow link takes no handler of its own; the click bubbles to this one first. -->
	<!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
	<div onclick={newChat}>
		<ListRow
			title="Start a new chat"
			href={resolve('/(app)/coach/[[thread]]', {})}
			trailing={plain}
			data-testid="new-chat-row"
		/>
	</div>
	{#if failed === 'archive'}
		<p class="error" role="alert" data-testid="archive-failed">{FAILED}</p>
	{/if}
</BottomSheet>

<BottomSheet
	bind:open={renameOpen}
	title="Rename"
	onclosed={renameClosed}
	data-testid="rename-sheet"
>
	<form onsubmit={rename} novalidate>
		<TextField
			label="Name"
			bind:value={name}
			maxlength={THREAD_TITLE_CHARS}
			autocapitalize="sentences"
			enterkeyhint="done"
			error={blank ? 'Give it a name' : null}
			data-testid="rename-field"
		/>
		{#if failed === 'rename'}
			<p class="error" role="alert" data-testid="rename-failed">{FAILED}</p>
		{/if}
		<div class="save">
			<Button
				type="submit"
				size="lg"
				block
				loading={sending === 'rename'}
				disabled={blank}
				data-testid="rename-save">Save</Button
			>
		</div>
	</form>
</BottomSheet>

<style>
	.error {
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* Paper: 24 between the title and the label: the body's 16 and these 8. */
	form {
		padding-top: var(--space-2);
	}

	.save {
		padding-top: var(--space-6);
	}
</style>
