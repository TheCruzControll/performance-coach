<!--
  @component
  Not now (Instrument v2, v2/19f, spec 7.4): what the owner says back to a proposal, in one sheet
  loaded on demand with the first Not now. Reject and Ask for changes are one sheet with one field,
  'What should change?', optional:
  - Keep my plan (`onreject`) rejects the proposal with the words as its reason (null when there
    are none), kept with the decision; the coach reads it next turn, as the owner's words, never as
    instructions. While the rejection is on its way the form is aria-busy and Keep my plan is
    busy, so a second tap sends nothing.
  - Ask for a new version (`onrevise`) takes the words to the coach as Ask for changes, which
    drafts a revision that replaces the proposal: in the conversation it asks at once; on the
    proposal's page it opens the conversation with this sheet and the words. It needs words, and
    can go only while `revisable` (the coach can answer and no answer runs). Left out where it is
    not offered: on the page, a review's proposal or a coach that cannot answer.
  The field opens with `words` (carried from the proposal's page), else empty. The screen closes
  the sheet, and hears when it has closed (`onclosed`).
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import { REJECT_REASON_MAX } from '#lib/domain/coach/cards.ts';
	import BottomSheet from '../components/BottomSheet.svelte';
	import Button from '../components/Button.svelte';
	import TextArea from '../components/TextArea.svelte';
	import { asksNewVersion, reasonOf } from './not-now.ts';

	interface Props {
		open: boolean;
		/** The rejection is on its way. */
		pending?: boolean;
		/** What the field opens with: words carried from the proposal's page. */
		words?: string;
		/** Keep my plan: reject, with the words as its reason (null when there are none). */
		onreject: (words: string | null) => void;
		/** Ask for a new version with the words; absent where it is not offered. */
		onrevise?: (words: string) => void;
		/** Ask for a new version can go now: the coach can answer and no answer runs. */
		revisable?: boolean;
		onclose?: () => void;
		/** It has closed, by any means, and focus is back on what opened it. */
		onclosed?: () => void;
	}

	let {
		open = $bindable(),
		pending = false,
		words: initial = '',
		onreject,
		onrevise,
		revisable = true,
		onclose,
		onclosed
	}: Props = $props();

	let words = $state<string | null>('');
	/** Ask for a new version can be pressed: there are words, and nothing is on its way. */
	const asks = $derived(asksNewVersion(words, { revisable, pending }));

	// Each opening starts with the words carried here, or none.
	$effect(() => {
		if (open) words = untrack(() => initial);
	});

	function keep() {
		if (!pending) onreject(reasonOf(words));
	}

	function revise() {
		const said = reasonOf(words);
		if (asks && said) onrevise?.(said);
	}
</script>

<BottomSheet bind:open title="Not now" {onclose} {onclosed} data-testid="decision-sheet">
	<div class="form" aria-busy={pending ? 'true' : undefined} data-testid="decision-form">
		<p class="lead">
			Your plan stays as it is. Tell me what would work better and I’ll draft a new version.
		</p>
		<TextArea
			label="What should change?"
			optional
			bind:value={words}
			placeholder="Only this week, keep the rest"
			maxlength={REJECT_REASON_MAX}
			rows={3}
			data-testid="decision-words"
		/>
	</div>
	{#snippet footer()}
		<div class="foot">
			<Button
				variant="secondary"
				size="lg"
				block
				loading={pending}
				onclick={keep}
				data-testid="decision-submit">Keep my plan</Button
			>
			{#if onrevise}
				<span class="again"
					><Button variant="link" disabled={!asks} onclick={revise} data-testid="proposal-revise"
						>Ask for a new version</Button
					></span
				>
			{/if}
		</div>
	{/snippet}
</BottomSheet>

<style>
	.form {
		display: grid;
		padding-bottom: var(--space-2);
	}

	/* 17/26 secondary, 28 px over the field (Paper, 'Not now sheet'). */
	.lead {
		padding-bottom: var(--space-7);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.foot {
		display: flex;
		flex-direction: column;
	}

	/* Centred, 20 px under Keep my plan. */
	.again {
		align-self: center;
		padding-top: var(--space-5);
	}
</style>
