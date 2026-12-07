<!--
  @component
  Next week's decision in a weekly review (spec v2/17, section 7): a row for each change, a sheet
  for each one, and one button that changes next week. What was decided, or why there is nothing
  to decide, is a row of the review's facts (WeeklyReview, next-week-facts.ts); this is only a
  decision still to make:
  - changes (`open`, `partly_past`): 'For next week' and a row each, '{before} to {after}'. A row
    opens its sheet (NextWeekSheets), where the owner takes the change, takes half of it or leaves
    it out; the row then says so. Nothing is saved until the amber 'Change next week', which posts
    exactly the changes taken (?/decide, one version); 'Keep next week as planned' under it opens
    the Keep sheet. With every change left out the amber is Keep and the link is gone: one way to
    save. A change whose session has passed is a static muted row that says so, and takes no part.
  - a proposed deload (`deload`): its headline, the signals that led to it, what changes (DiffRows
    as a page), and 'Accept the deload' with 'Keep the plan' under it.
  - a stale or late deload (`late_deload`, `superseded_deload`): the coach's own row, 'Ask for a new
    one', under the facts. It posts Propose again (next-week-actions.svelte.ts): a fresh proposal
    opens its page, any other answer is a line under the row, and a failure is a red line with Try
    again; a post's answer takes the focus. Until this code runs, and without JavaScript, the row
    is disabled: posted as sent, its answer would have nowhere to show.
  The foot holds the controls, one filled button, at the bottom of the screen (WeeklyReview's
  `.foot`). While it posts the form is aria-busy and the amber busy, and a second tap posts
  nothing; offline both are disabled and the picks kept; a failure says why above the amber, which
  reads Try again. The picks are kept for this visit (picks.ts): reading one of the review's parts
  unmounts this, and it comes back as the owner left it, not as the server sent it.

  The markup is the server's, which posts without JavaScript: each change taken is an `item` the
  form carries, and a `<noscript>` fieldset of three radios (take it, half, leave it) under each
  row decides it, `leave` over the item (forms/reviews.ts choicesOf). Its code loads after the page
  hydrates (ReviewBody, review-body.ts), so until it takes the markup over the form posts as sent:
  every change taken, no toast, Keep with no reason. What it does once its code runs (posting in
  place, the toast, the sheets) is next-week-actions.svelte.ts, fetched on the first tap. Should
  that fetch fail, the form posts as it would without.
-->
<script lang="ts">
	import DiffRows from '#lib/ui/coach/DiffRows.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { onMount, tick, untrack } from 'svelte';
	import { COULDNT_PREPARE, PROPOSE_AGAIN_FAILED } from '#lib/domain/coach/propose-again.ts';
	import type { NextWeekItemView, NextWeekView } from './load';
	import type { NextWeekFact } from './next-week-facts';
	import type { NextWeekUi } from './next-week-actions.svelte.ts';
	import {
		choiceOptions,
		choicesFrom,
		choiceValue,
		decidable,
		picksOf,
		type Choice
	} from './next-week-words';
	import { recalledPicks, rememberPicks } from './picks';

	interface Props {
		next: NextWeekView;
		fact: NextWeekFact;
		reviewId: string;
		online: boolean;
	}

	let { next, fact, reviewId, online }: Props = $props();

	/** Between the line's sentence and its control: a space the template would trim as a literal. */
	const SPACE = ' ';
	const DECIDE_OFFLINE = 'You’re offline. Decide once you’re back online.';
	const OPEN_FAILED = 'Couldn’t open it. Check your connection, then try again.';
	const deload = $derived(next.state === 'deload');
	const ui: NextWeekUi = $state({ pending: null, failure: null, failed: null });
	let plain = false;
	/** The sheets' code could not be fetched: the row's tap did nothing, and this says so. */
	let sheetFailed = $state(false);

	// As the server sent them, or as the owner left them (picks.ts): the decision's first showing only.
	let choices = $state<Record<string, Choice>>(
		untrack(() => choicesFrom(next.items, recalledPicks(reviewId)))
	);
	const choiceOf = (item: NextWeekItemView): Choice => choices[item.id] ?? 'proposed';
	const ahead = $derived(decidable(next.items));
	/** Keep failed after its sheet was closed: the line says so here, and Keep is the Try again. */
	const keepFailed = $derived(ui.failed === 'keep' && !!ui.onPage);
	/** Every change is left out: the amber keeps next week as planned. */
	const everyLeft = $derived(ahead.length > 0 && ahead.every((item) => choiceOf(item) === 'leave'));

	/** Remembered as each pick is made (and as shown first), so a part read meanwhile does not lose them. */
	const remember = () => rememberPicks(reviewId, picksOf(next.items, choices));
	onMount(() => {
		live = true;
		remember();
	});

	/** This code runs: until then, and without JavaScript, asking again is disabled. */
	let live = $state(false);
	const ask: NextWeekUi = $state({ pending: null, failure: null, failed: null, note: null });
	let noteEl = $state<HTMLElement>();
	let retryEl = $state<HTMLElement>();
	let asking = false;
	// The row is busy and then back: once the post ends, a failure focuses its Try again, an answer its note.
	$effect(() => {
		if (ask.pending) asking = true;
		else if (asking) {
			asking = false;
			void tick().then(() => (ask.failed ? retryEl : noteEl)?.focus());
		}
	});
	/** What the polite region says: the post's progress, its failure, or its note. */
	const announce = $derived(
		ask.pending
			? (fact.ask?.busy ?? '')
			: ask.failed
				? `${COULDNT_PREPARE}. ${PROPOSE_AGAIN_FAILED}`
				: (ask.note ?? '')
	);
	function again() {
		import('./next-week-actions.svelte.ts').then(
			(m) => m.proposeAgain(ask),
			() => {
				[ask.failure, ask.failed] = [PROPOSE_AGAIN_FAILED, 'proposeAgain'];
			}
		);
	}

	function pick(item: NextWeekItemView, choice: Choice) {
		choices[item.id] = choice;
		// What failed was the post of the choices before this one: it is not this decision's answer.
		ui.failure = ui.failed = null;
		remember();
	}

	/** A row was tapped: its sheet, fetched with the first tap. */
	function open(item: NextWeekItemView) {
		sheetFailed = false;
		import('./next-week-actions.svelte.ts')
			.then((m) => m.openChange(item, choiceOf(item), (choice) => pick(item, choice)))
			.catch(() => (sheetFailed = true));
	}

	/** Change or Keep: in place once next-week-actions loads, posted as it is should it not. */
	function submit(event: SubmitEvent) {
		if (plain) return;
		event.preventDefault();
		const target = event.currentTarget as HTMLFormElement;
		const submitter = event.submitter;
		import('./next-week-actions.svelte.ts').then(
			async (m) => {
				await m.act(target, ui, submitter, fact.keep!);
				// A failed post leaves the focus on the button that now reads Try again.
				if (ui.failed === 'decide' && document.activeElement === document.body) {
					await tick();
					submitter?.focus();
				}
			},
			() => ((plain = true), target.requestSubmit(submitter))
		);
	}
</script>

{#if fact.ask}
	<ul class="ask" data-testid="review-next-ask">
		<li>
			<ListRow
				title={fact.ask.title}
				value={ask.pending ? fact.ask.busy : !online ? 'Offline' : undefined}
				valueTone="muted"
				disabled={!live || !online || !!ask.pending}
				aria-busy={ask.pending ? true : undefined}
				onclick={again}
				data-testid="review-next-propose-again"
			/>
		</li>
		{#if ask.failed}
			<li class="said failure">
				<p role="alert" data-testid="review-next-propose-failure">
					{COULDNT_PREPARE}.{SPACE}<span class="inline"
						><button type="button" class="text-link" data-strong bind:this={retryEl} onclick={again}
							>Try again</button
						></span
					>
				</p>
			</li>
		{:else if ask.note}
			<li class="said big">
				<p tabindex="-1" bind:this={noteEl} data-testid="review-next-propose-note">{ask.note}</p>
			</li>
		{/if}
	</ul>
	<p class="visually-hidden" role="status" data-testid="review-next-status">{announce}</p>
{:else}
	<form
		id="next-week"
		class="decision"
		method="POST"
		action="?/decide"
		onsubmit={submit}
		aria-busy={ui.pending ? 'true' : undefined}
	>
		<input type="hidden" name="reviewId" value={reviewId} />
		{#if deload}
			<input type="hidden" name="accept" value="deload" />
		{:else}
			{#each ahead as item, i (i)}
				{#if choiceOf(item) !== 'leave'}
					<input type="hidden" name="item" value={item.id} />
				{/if}
				{#if choiceOf(item) === 'half_step'}
					<input type="hidden" name="choice:{item.id}" value="half_step" />
				{/if}
			{/each}
		{/if}

		<section
			class="next"
			aria-labelledby={deload ? 'next-title' : 'next-label'}
			data-testid="review-next-week"
			data-state={next.state}
		>
			{#if deload}
				<h3 id="next-title" class="deload">{next.title}</h3>
				{#if next.deload?.evidence.length}
					<ul class="evidence" role="list" data-testid="review-next-evidence">
						{#each next.deload.evidence as line, i (i)}<li>{line}</li>{/each}
					</ul>
				{/if}
				<div class="changes">
					{#if next.deload?.rows.length}
						<DiffRows rows={next.deload.rows} layout="page" />
					{:else if next.deload?.lines.length}
						<ul class="lines" role="list">
							{#each next.deload.lines as line, i (i)}<li>{line}</li>{/each}
						</ul>
					{:else}
						<p class="quiet">Nothing in your plan moves.</p>
					{/if}
				</div>
				{#if next.deload?.more}
					<p class="quiet small" data-testid="review-next-more">{next.deload.more}</p>
				{/if}
			{:else}
				<p id="next-label" class="label">For next week</p>
				<!-- A post in flight carries the choices it started with: none can change meanwhile. -->
				<ul class="items" aria-labelledby="next-label" inert={ui.pending ? true : undefined}>
					{#each next.items as item, i (i)}
						<li data-testid="review-next-item" data-id={item.id}>
							{#if item.passed}
								<ListRow static muted title={item.label} value={item.passed} valueTone="muted" />
							{:else}
								<ListRow
									title={item.label}
									value={choiceValue(item, choiceOf(item))}
									aria-haspopup="dialog"
									onclick={() => open(item)}
								/>
								<!-- Without JavaScript a row opens nothing: its three choices are radios. -->
								<noscript>
									<fieldset class="radios">
										<legend>{item.label}</legend>
										{#each choiceOptions(item) as option (option.value)}
											<label
												><input
													type="radio"
													name="choice:{item.id}"
													value={option.value}
													checked={option.value === 'proposed'}
												/>
												{option.label}</label
											>
										{/each}
									</fieldset>
								</noscript>
							{/if}
						</li>
					{/each}
				</ul>
				{#if sheetFailed}
					<p class="line failure" role="alert" data-testid="review-next-open-failure">
						{OPEN_FAILED}
					</p>
				{/if}
				{#if fact.left}<p class="quiet small left" data-testid="review-next-left">
						{fact.left}
					</p>{/if}
			{/if}
		</section>

		<div class="foot" data-foot="button">
			{#if ui.failed === 'decide' || (ui.failed === 'keep' && ui.onPage)}
				<p class="line failure" role="alert" data-testid="review-next-failure">{ui.failure}</p>
			{/if}
			{#if !online}<p class="line" data-testid="review-next-offline">{DECIDE_OFFLINE}</p>{/if}
			{#if deload}
				<Button
					type="submit"
					size="lg"
					block
					busy={ui.pending === 'decide'}
					disabled={!online}
					data-testid="review-next-accept"
					>{ui.failed === 'decide' ? 'Try again' : 'Accept the deload'}</Button
				>
				<div class="under">
					<Button
						variant="link"
						type="submit"
						formaction="?/keep"
						disabled={!online || !!ui.pending}
						data-testid="review-next-keep">{keepFailed ? 'Try again' : 'Keep the plan'}</Button
					>
				</div>
			{:else if everyLeft}
				<Button
					type="submit"
					size="lg"
					block
					formaction="?/keep"
					disabled={!online || !!ui.pending}
					data-testid="review-next-keep"
					>{keepFailed ? 'Try again' : 'Keep next week as planned'}</Button
				>
			{:else}
				<Button
					type="submit"
					size="lg"
					block
					busy={ui.pending === 'decide'}
					disabled={!online}
					data-testid="review-next-generate"
					>{ui.failed === 'decide' ? 'Try again' : 'Change next week'}</Button
				>
				<div class="under">
					<Button
						variant="link"
						type="submit"
						formaction="?/keep"
						disabled={!online || !!ui.pending}
						data-testid="review-next-keep"
						>{keepFailed ? 'Try again' : 'Keep next week as planned'}</Button
					>
				</div>
			{/if}
		</div>
	</form>
{/if}

<style>
	/* The form is not a box of the layout: its section and its foot are the review's own rows. */
	.decision {
		display: contents;
	}

	.next {
		padding-top: var(--space-7);
	}

	.label {
		margin: 0;
		padding-bottom: var(--space-1-5);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* The coach's own row under the facts: the list above it ends without a hairline. */
	.ask {
		margin: 0;
		padding: 0;
		list-style: none;
		border-top: 1px solid var(--color-hairline);
	}

	.said {
		padding-block: var(--space-3);
		border-bottom: 1px solid var(--color-hairline);
	}

	.said:last-child {
		border-bottom: 0;
	}

	.said p {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.said.big p {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.said.failure p {
		color: var(--color-danger);
	}

	/* Try again, in the line's own size, with a 44 px hit area through ::after (WeeklyReview's Refresh it). */
	.inline {
		position: relative;
		display: inline-block;
	}

	.inline .text-link {
		padding: 0;
		border: 0;
		background: none;
		font: inherit;
		font-weight: var(--weight-semibold);
		cursor: pointer;
	}

	.inline .text-link::after {
		content: '';
		position: absolute;
		top: 50%;
		right: -0.5rem;
		left: -0.5rem;
		height: var(--touch-target);
		transform: translateY(-50%);
	}

	.said p:focus {
		outline: none;
	}

	.items,
	.evidence,
	.lines {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* A value that is two weights or two loads wraps at 320 px, ending at the row's edge. */
	.items :global(.value) {
		flex: 0 1 auto;
		max-width: 65%;
		text-align: end;
		overflow-wrap: anywhere;
	}

	.deload {
		margin: 0;
		font: var(--type-button);
		color: var(--color-text);
	}

	.evidence,
	.lines {
		display: grid;
		gap: var(--space-1-5);
		padding-top: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.changes {
		padding-top: var(--space-5);
	}

	.quiet {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.small {
		padding-top: var(--space-3);
	}

	.line {
		margin: 0;
		padding-bottom: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.failure {
		color: var(--color-danger);
	}

	/* Centred, 20 px under the amber (Paper, 'Review with changes'). */
	.under {
		align-self: center;
		padding-top: var(--space-5);
	}

	.radios {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding: 0 0 var(--space-3);
		border: 0;
		font: var(--type-secondary);
	}

	.radios legend {
		padding: 0;
		color: var(--color-text-secondary);
	}
</style>
