<!--
  @component
  The two sheets of next week's decision (spec v2/17, 7.2 and 7.3), one module, mounted by
  next-week-actions with the first tap on a change or on Keep:
  - a change's sheet: why it is proposed, and three rows to take it, take half of it or leave it
    (ChoiceGroup's card). Picking one sets the change's choice and closes the sheet; nothing is
    saved until 'Change next week'. A tap on the choice already made closes it the same way. A
    closed sheet picks nothing. The arrow keys only move the selection among the three; Space or
    Enter on one picks it, as a tap does.
  - both close when the page navigates (Back too): a sheet is mounted on the body, not on the
    page, so it would otherwise stay over the page the owner went to.
  - Keep's sheet: what stays as it is, the owner's optional reason (stored with the decision, where
    the coach reads it) and one amber button. While it is on its way the form is aria-busy and the
    button is busy, so a second tap sends nothing; offline, it is disabled; if it fails, the sheet
    says why and the button reads Try again. Once kept, the sheet closes and the review shows it.
-->
<script lang="ts">
	import { REJECT_REASON_MAX } from '#lib/domain/coach/cards.ts';
	import { beforeNavigate } from '$app/navigation';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import type { SheetsProps } from './next-week-actions.svelte.ts';
	import type { Choice } from './next-week-words.ts';

	let {
		changeOpen = $bindable(),
		label,
		why,
		options,
		picked = $bindable(),
		onpick,
		keepOpen = $bindable(),
		keepTitle,
		keepLead,
		note = $bindable(),
		ui,
		onkeep
	}: SheetsProps = $props();

	const pending = $derived(ui.pending === 'keep');
	const failure = $derived(ui.failed === 'keep' ? ui.failure : null);
	let online = $state(navigator.onLine);

	// Mounted on the body, not on a page: it outlives the page it was opened from.
	beforeNavigate(() => {
		changeOpen = keepOpen = false;
	});

	/** An arrow key moved the selection: the click the browser fires for it is not a pick. */
	let arrowed = false;

	const radioOf = (event: Event) => {
		const target = event.target;
		return changeOpen && target instanceof HTMLInputElement && target.type === 'radio'
			? target
			: null;
	};

	/** The choice is made: it is the row's, and the sheet closes. */
	function choose(radio: HTMLInputElement) {
		picked = radio.value as Choice;
		onpick(picked);
		changeOpen = false;
	}

	/** Space or Enter on a choice picks it, the one already made too; an arrow only moves the selection. */
	function press(event: KeyboardEvent) {
		const radio = radioOf(event);
		if (!radio) return;
		arrowed = event.key.startsWith('Arrow');
		if (event.key !== ' ' && event.key !== 'Enter') return;
		event.preventDefault();
		choose(radio);
	}

	/** A tap (or an assistive technology's press) on a row of the change's sheet, the choice made too. */
	function pick(event: MouseEvent) {
		const radio = radioOf(event);
		if (!radio) return;
		if (arrowed) arrowed = false;
		else choose(radio);
	}
</script>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

<BottomSheet bind:open={changeOpen} title={label} data-testid="change-sheet">
	{#if why}<p class="lead">{why}</p>{/if}
	<!-- The radios are the keyboard's way in; this only hears their keys, taps and presses. -->
	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<div class="choices" onclick={pick} onkeydown={press} onpointerdown={() => (arrowed = false)}>
		<ChoiceGroup
			variant="card"
			legend={label}
			hideLegend
			{options}
			bind:value={picked}
			name="pick"
			data-testid="change-choices"
		/>
	</div>
</BottomSheet>

<BottomSheet bind:open={keepOpen} title={keepTitle} data-testid="keep-sheet">
	<div class="form" aria-busy={pending ? 'true' : undefined}>
		<p class="lead">{keepLead}</p>
		<TextArea
			label="Why? You can leave this empty"
			bind:value={note}
			placeholder="A busy week, a race coming up"
			maxlength={REJECT_REASON_MAX}
			rows={1}
			data-testid="keep-note"
		/>
	</div>
	{#snippet footer()}
		<div class="foot">
			{#if failure}<p class="line failure" role="alert" data-testid="keep-failure">
					{failure}
				</p>{/if}
			{#if !online}
				<p class="line" data-testid="keep-offline">
					You’re offline. Keep it once you’re back online.
				</p>
			{/if}
			<Button
				size="lg"
				block
				loading={pending}
				disabled={!online}
				onclick={() => pending || !keepOpen || onkeep()}
				data-testid="keep-submit">{failure ? 'Try again' : 'Keep as planned'}</Button
			>
		</div>
	{/snippet}
</BottomSheet>

<style>
	/* 17/26 secondary under the title (Paper, 'One change sheet' and 'Keep as planned sheet'). */
	.lead {
		margin: 0;
		padding-bottom: var(--space-4);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.form {
		display: grid;
		padding-bottom: var(--space-7);
	}

	.form .lead {
		padding-bottom: var(--space-6);
	}

	.foot {
		display: grid;
	}

	/* 15/22 over the button: tertiary, red for a failure. */
	.line {
		margin: 0;
		padding-bottom: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.failure {
		color: var(--color-danger);
	}
</style>
