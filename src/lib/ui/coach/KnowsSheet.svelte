<!--
  @component
  One thing the coach knows (v2/20b, section 4.7.2; Forget in v2/20c): a sheet titled with the thing
  in its own words and described by where it came from and what else is known of it. Its rows:
  - the way to its source ('Change it in Profile' for what Profile holds, 'See the workout', 'See it
    in your plan', 'See the proposal'): a link, which closes the sheet with its navigation. A
    decision has none.
  - 'Forget this', for what the coach picked up (a pain report, a decision, a proposal turned
    down; `item.forget`), never for what Profile holds. It posts the page's `?/forget` and hands
    the record back to the page (`onforgot`), which closes the sheet and draws the row as a line
    with Undo. Only an action's own success counts: a refusal (a failure, an error) leaves the
    sheet up with 'That didn’t go through. Nothing has changed.', and pressing Forget again is the
    retry; a redirect (an expired session) is the router's. While it goes, the row is aria-busy
    and a second press sends nothing. A tertiary line says what it does: the record leaves the
    coach's memory and stays in the history.
  The response belongs to the item that was sent, not to the one open when it arrives: the page keeps
  one sheet while the owner closes it and opens another row, so the item is captured at the press.
  Busy is the sent item's alone, and a refusal is shown only while that item's sheet is still open.
  The page that lists what the coach knows fetches this on first intent, so the list costs no sheet
  code (profile/coach/+page.svelte); the item is the page's own, nothing is read here. The module
  also hands the page `forms` (`enhance` and `applyAction`, for Undo), so `$app/forms` is fetched with the
  sheet and not with the list.
-->
<script lang="ts" module>
	import { applyAction, enhance } from '$app/forms';

	/** What the page's Undo needs of `$app/forms`, fetched with this sheet. */
	export const forms = { applyAction, enhance };
</script>

<script lang="ts">
	import type { SubmitFunction } from '$app/forms';
	import BottomSheet from '../components/BottomSheet.svelte';
	import ListRow from '../components/ListRow.svelte';
	import type { KnowsItem } from './knows.ts';

	interface Props {
		open: boolean;
		item: KnowsItem;
		/** The record is forgotten: the page draws its line with Undo and closes this sheet. */
		onforgot?: (item: KnowsItem) => void;
		/** It has closed, by any means, and focus is back on what opened it (if that is still there). */
		onclosed?: () => void;
	}

	let { open = $bindable(), item, onforgot, onclosed }: Props = $props();

	const description = $derived(item.from + (item.detail ? ` · ${item.detail}` : ''));

	let form = $state<HTMLFormElement>();
	/** The item whose Forget is on its way: another item's row is not busy with it. */
	let sending = $state.raw<KnowsItem | null>(null);
	const busy = $derived(sending === item);
	/** The item whose Forget was refused: another item's sheet starts clean. */
	let refused = $state.raw<KnowsItem | null>(null);
	const failed = $derived(refused === item);

	// A refusal is said once: closing the sheet drops it, so reopening the row does not announce it again.
	$effect(() => {
		if (!open) refused = null;
	});

	const forget: SubmitFunction = () => {
		// The item sent, kept for the response: `item` is the one open when it arrives.
		const target = item;
		sending = target;
		refused = null;
		return async ({ result }) => {
			if (sending === target) sending = null;
			if (result.type === 'success') onforgot?.(target);
			else if (result.type === 'redirect') await applyAction(result);
			else if (open && item === target) refused = target;
		};
	};
</script>

<BottomSheet bind:open title={item.title} {description} {onclosed} data-testid="knows-sheet">
	{#if item.link}
		<ListRow title={item.link.words} href={item.link.href} data-testid="knows-change" />
	{/if}
	{#if item.forget}
		<form bind:this={form} method="post" action="?/forget" use:enhance={forget}>
			<input type="hidden" name="type" value={item.forget.type} />
			<input type="hidden" name="id" value={item.forget.id} />
			<ListRow
				title="Forget this"
				trailing={plain}
				aria-busy={busy}
				onclick={() => {
					if (!busy) form?.requestSubmit();
				}}
				data-testid="forget"
			/>
		</form>
		<p class="what">New conversations won’t start from it. Your history keeps it.</p>
		{#if failed}
			<p class="error" role="alert" data-testid="forget-failed">
				That didn’t go through. Nothing has changed.
			</p>
		{/if}
	{/if}
</BottomSheet>

{#snippet plain()}{/snippet}

<style>
	.what,
	.error {
		padding-top: var(--space-3);
		font: var(--type-secondary);
	}

	.what {
		color: var(--color-text-tertiary);
	}

	.error {
		color: var(--color-danger);
	}
</style>
