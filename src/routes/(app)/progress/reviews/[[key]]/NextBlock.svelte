<!--
  @component
  Starting the next block from a block review (spec v2/17, 8.2): the foot of the review while the
  next block is still to decide, one amber button and 'Not now' under it. What the block is, why it
  changes and its easier week are the page the review's 'What changes in Build' row opens (Parts).

  - 'Start Build on Monday' (or 'today', or 'Start your next block on Monday' with no name) posts
    the start the rules chose, with its preview's fingerprint and the owner's picks (the exercises
    kept, the easier week moved or skipped: they travel in the URL, review-links.ts, are said in a
    line above Start, and are posted as hidden inputs). With two starts on offer (this week, next Monday) the same words open the
    start sheet (NextBlockSheets), whose row posts the one chosen; without JavaScript the amber
    posts the default.
  - 'Not now' leaves it waiting, as the reviews list.
  - Pending: aria-busy on the form and the amber, which stays enabled (busy, not loading) so it
    keeps the focus; a second tap posts nothing (generating takes about a second). It stays busy
    until the answer has reloaded the review. A start whose preview has gone stale (the profile or
    training changed) reloads with the fresh one and says so in a tertiary line, the amber reads
    Try again; any other failure is a red line and Try again. Offline: the amber is disabled and
    says why. Planned: the toast 'Next block planned · version 3' and /train/plan.

  CycleReview loads this after hydration, in place of the same form as the server sent it (which
  posts natively), so its code and its sheets are neither initial JS nor render-blocking CSS. Posting
  in place is next-week-actions.svelte.ts's send, fetched on the first tap; should that fetch fail,
  the form posts natively.
-->
<script lang="ts">
	import { onMount, type Component } from 'svelte';
	import { resolve } from '$app/paths';
	import Button from '#lib/ui/components/Button.svelte';
	import type { NextWeekUi } from './next-week-actions.svelte.ts';
	import type { BlockSheetsProps } from './NextBlockSheets.svelte';
	import type { NextCycleView } from './next-cycle-data';
	import type { Choices } from './review-links';

	interface Props {
		next: NextCycleView;
		reviewId: string;
		/** The owner's picks, from the URL. */
		choices: Choices;
		/** What the picks say (pickWords): above Start, so what it posts is on screen. */
		picks?: string | null;
		/** The server's button had the focus when this arrived: it is put back on this one's. */
		refocus?: boolean;
	}

	let { next, reviewId, choices, picks = null, refocus = false }: Props = $props();

	const OFFLINE = 'You’re offline. Start it once you’re back online.';
	const ui: NextWeekUi = $state({ pending: null, failure: null, failed: null });
	let online = $state(true);
	let foot = $state<HTMLElement>();
	/** The hidden `start` input: the form's own start, which a native post reads (`natively`). */
	let startInput = $state<HTMLInputElement>();
	let plain = false;

	/** A post is starting: its code is being fetched, and the first tap has no `ui.pending` yet. */
	let starting = $state(false);

	const busy = $derived(ui.pending === 'startCycle' || starting);

	/** The start the rules chose, and whether there is another on offer (this week, next Monday). */
	const first = $derived(next.previews[0]);
	const several = $derived(next.previews.length > 1);

	onMount(() => {
		online = navigator.onLine;
		// The button the server sent is gone with its form: the focus must not fall to the page.
		if (refocus && document.activeElement === document.body)
			foot?.querySelector<HTMLElement>('button')?.focus();
	});

	/** The start sheet's code, fetched with the first tap on Start (two starts only). */
	let Sheets = $state<Component<BlockSheetsProps>>();
	let startOpen = $state(false);

	/**
	 * Post as the form is, natively: what `send` does when its code cannot be fetched. The start is
	 * set on the hidden input itself: while the sheet's rows are in the DOM (each a button named
	 * `start`) `form.elements.namedItem('start')` is a RadioNodeList, which sets nothing.
	 */
	function natively(form: HTMLFormElement, start: string) {
		plain = true;
		if (startInput) startInput.value = start;
		form.requestSubmit();
	}

	/** Post the start in place; its answer is the review's to show (send). */
	async function post(form: HTMLFormElement, start: string) {
		if (ui.pending || starting || !online) return;
		// Busy from the tap, not from `send`: the first tap fetches its code first.
		starting = true;
		try {
			const { send } = await import('./next-week-actions.svelte.ts');
			await send(form, ui, 'startCycle', undefined, { start });
		} catch {
			natively(form, start);
		} finally {
			starting = false;
		}
	}

	/** Two starts on offer: Start opens the sheet whose row starts the block. */
	async function ask(form: HTMLFormElement) {
		if (ui.pending || !online) return;
		try {
			Sheets ??= (await import('./NextBlockSheets.svelte'))
				.default as unknown as Component<BlockSheetsProps>;
			startOpen = true;
		} catch {
			// As the other sheets do when their module fails to load: Start posts as it would without JavaScript.
			natively(form, first!.start);
		}
	}

	function submit(event: SubmitEvent) {
		if (plain) return;
		event.preventDefault();
		const form = event.currentTarget as HTMLFormElement;
		const row = (event.submitter as HTMLElement | null)?.dataset['start'];
		if (row === undefined) {
			void (several ? ask(form) : post(form, first!.start));
		} else if (startOpen) {
			// A row of the open sheet starts that block, and the sheet closes as it posts; a closed
			// sheet starts nothing.
			startOpen = false;
			void post(form, row);
		}
	}
</script>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

<form
	id="next-cycle-form"
	class="decision"
	method="POST"
	action="?/startCycle"
	onsubmit={submit}
	aria-busy={ui.pending || starting ? 'true' : undefined}
	data-testid="next-cycle-form"
	data-live
>
	<input type="hidden" name="reviewId" value={reviewId} />
	<input type="hidden" name="start" value={first?.start} bind:this={startInput} />
	{#each next.previews as p (p.start)}
		<input type="hidden" name="fingerprint:{p.start}" value={p.fingerprint} />
	{/each}
	{#each choices.keep as id (id)}<input type="hidden" name="keep" value={id} />{/each}
	{#if choices.deload}<input type="hidden" name="deload" value={choices.deload} />{/if}

	<div class="foot" data-foot="button" data-start bind:this={foot}>
		{#if ui.failed === 'startCycle' && !ui.refused}
			<p class="line failure" role="alert" data-testid="next-cycle-failure">{ui.failure}</p>
		{:else if ui.failed !== 'startCycle' && !online}
			<p class="line" data-testid="next-cycle-offline">{OFFLINE}</p>
		{/if}
		<!-- A refusal that says why (a stale preview) is a status. The region stands empty first and is
		     filled when the refusal comes: one that appears already holding its words is not announced. -->
		<div role="status" data-testid="next-cycle-status">
			{#if ui.failed === 'startCycle' && ui.refused}
				<p class="line" data-testid="next-cycle-failure">{ui.failure}</p>
			{/if}
		</div>
		{#if picks}<p class="line" data-testid="next-cycle-picks">{picks}</p>{/if}
		<Button
			type="submit"
			size="lg"
			block
			{busy}
			disabled={!online}
			data-testid="next-cycle-start-block"
			>{ui.failed === 'startCycle' ? 'Try again' : first?.button}</Button
		>
		<div class="under">
			<Button
				variant="link"
				href={resolve('/(app)/progress/reviews/[[key]]', {})}
				data-sveltekit-preload-data="off"
				data-testid="next-cycle-not-now">Not now</Button
			>
		</div>
	</div>

	{#if Sheets}
		<Sheets bind:startOpen starts={next.previews} {online} pending={!!ui.pending || starting} />
	{/if}
</form>

<style>
	/* The form is not a box of the layout: its foot is the review's own. */
	.decision {
		display: contents;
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

	/* Centred, 20 px under the amber (Paper, 'Block review'). */
	.under {
		align-self: center;
		padding-top: var(--space-5);
	}
</style>
