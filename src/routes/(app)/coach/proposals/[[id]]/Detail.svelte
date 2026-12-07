<!--
  @component
  A proposal's own page (Instrument v2, v2/19e): its title as the page's one heading, then one line
  that says where it stands (its kind and the day it was proposed, or where its decision left it:
  'Accepted on Tue 10 Nov. Your plan is now version 4.', 'Not now, on Tue 10 Nov. Your plan stayed
  as it was.', 'This no longer applies. …', ending with the review that took it over), the owner's
  reason for a rejection under 'Your reason' (their own words, shown as text), 'Open the
  conversation' as a row, and the body of the same ProposalCard a conversation shows (its `page`
  layout), with all its decisions. A decision that lands moves focus to that line, as the button
  pressed is gone. 'Open the conversation' is not offered on an open proposal the conversation
  opened (`fromChat`), whose back link leads there:
  - Accept goes by id; the card then shows the proposal as the server answered (applied as version
    N, waiting for the cycle review, or superseded), and History's list is read again so it moves
    under Past proposals.
  - Not now opens RejectSheet, loaded on the first tap (v2/19f): Keep my plan rejects it by id with
    the owner's words as its reason; Ask for a new version opens the conversation it came from
    with that sheet and the words (`?revise=<id>`), where the coach drafts the revision; only while
    the coach can answer, and never for a review's, which has no conversation.
  - A decision that failed on the way says so on the card, whose Try again sends the same
    decision again; while offline nothing can be decided.
  - A stale re-plan offers Propose again: the page's `?/proposeAgain` action asks for it again
    from today. Its answer is a fresh proposal (the page opens it), or a note on the card (a
    source that cannot be asked again says so), or Couldn’t prepare it with Try again, which sends
    the same request; a second tap while it runs is ignored, and an answer moves focus to the
    note or to Try again.
  This file is the inbox's code on demand (+page.svelte imports it once a proposal is open), so
  the card comes with it; the sheet's code loads with the first Not now, and a failed fetch is a
  notice with Retry, failing again while online reloading the page.
-->
<script lang="ts">
	import { onMount, tick, type Component } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		carryReviseWords,
		decideProposal,
		proposeAgainRequest,
		type Decision
	} from '#lib/client/coach/proposals.ts';
	import { cardState, type ProposalCardView } from '#lib/domain/coach/cards.ts';
	import type { ProposeAgainOutcome } from '#lib/domain/coach/propose-again.ts';
	import { reviewLinkPreload } from '#lib/ui/analytics/review-link.ts';
	import ProposalCard from '#lib/ui/coach/ProposalCard.svelte';
	import { focusNowhere } from '#lib/ui/coach/focus-nowhere.ts';
	import { pageLine } from '#lib/ui/coach/proposal-page.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { InboxDetail } from './inbox.server';

	interface Props {
		detail: InboxDetail;
		/** The coach can answer now: Not now offers Ask for a new version. */
		canAsk: boolean;
		/** Opened from its conversation (`?from=chat`): the page's back link leads there. */
		fromChat: boolean;
	}

	let { detail, canAsk, fromChat }: Props = $props();

	/** A refused decision, as the Coach screen words it (coach-notices.ts, not imported: its chunk). */
	const ACTION_FAILED = 'That didn’t go through';
	type RejectSheet = Component<{
		open: boolean;
		pending?: boolean;
		onreject: (words: string | null) => void;
		onrevise?: (words: string) => void;
	}>;

	/**
	 * What a decision here answered, until the page's own data catches up: then the server's card,
	 * which also names the review a next cycle was folded into.
	 */
	let answered = $state.raw<ProposalCardView | null>(null);
	const card = $derived(
		answered?.id === detail.card.id && answered.status !== detail.card.status
			? answered
			: detail.card
	);
	let pending = $state<Decision['action'] | null>(null);
	let failure = $state.raw<Decision | null>(null);
	let online = $state(true);

	async function decide(decision: Decision) {
		if (pending) return; // a second tap while the first is on its way
		const id = card.id;
		pending = decision.action;
		failure = null;
		const result = await decideProposal(id, decision);
		pending = null;
		if (result.kind === 'decided') {
			answered = result.card;
			void invalidateAll(); // the list moves it under Past proposals
			focusOutcome();
		} else if (result.retry) failure = decision;
		else toast.show(ACTION_FAILED, { tone: 'danger' });
	}

	// ---- The line under the title ---------------------------------------------------------------

	const shown = $derived(cardState(card));
	/** The day in one of the load's dates ('Proposed Mon 9 Nov': inbox.server.ts detailOf). */
	const dayOf = (words: string | undefined) => words?.replace(/^\S+\s+/, '') ?? null;
	const line = $derived(
		pageLine(shown, detail.kind, dayOf(detail.dates[0]), dayOf(detail.dates[1]))
	);
	let lineEl = $state<HTMLElement>();

	/**
	 * The button that decided is gone once the decision lands, so focus goes to the line that says
	 * where it left the proposal. Not Now's sheet is still closing then and holds focus: it is tried
	 * again each frame until the sheet lets it go (focus-return.ts). Focus the owner has put
	 * anywhere else while the decision was on its way stays there, as on the conversation's card.
	 */
	function focusOutcome() {
		void tick().then(() => {
			if (!lineEl || !focusNowhere()) return;
			returnFocus(lineEl, () => focusNowhere());
		});
	}

	// ---- Reject's sheet, on demand ----------------------------------------------------------------

	// Left out of the server build, which never renders it, and kept apart from .then(): Vite moves
	// `import(…).then(…)` whole into its preloader.
	const loadSheet = (): Promise<{ default: RejectSheet }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/coach/RejectSheet.svelte');

	let Sheet = $state.raw<RejectSheet | null>(null);
	let sheetOpen = $state(false);
	let sheetFailed = $state(false);
	let failures = 0;

	function reject() {
		sheetFailed = false;
		if (Sheet) return void (sheetOpen = true);
		loadSheet().then(
			(module) => {
				Sheet = module.default;
				sheetOpen = true;
			},
			() => {
				// Chromium keeps a failed module fetch for the document's lifetime: start again.
				if (++failures >= 2 && navigator.onLine) return location.reload();
				sheetFailed = true;
			}
		);
	}

	// ---- Propose again, on a stale re-plan ---------------------------------------------------

	let proposing = $state(false);
	let proposed = $state.raw<ProposeAgainOutcome | null>(null);

	/**
	 * Asks for the stale re-plan again. A fresh proposal opens at once (the page of its id); the
	 * other answers stay on the card. While it runs nothing else is sent: a second tap is ignored.
	 */
	async function proposeAgain() {
		if (proposing) return;
		proposing = true;
		proposed = null;
		try {
			const outcome = await proposeAgainRequest();
			if (outcome.status === 'proposed') {
				await goto(resolve('/(app)/coach/proposals/[[id]]', { id: outcome.id }));
				return;
			}
			proposed = outcome;
		} finally {
			// Always: a navigation that fails must not leave the card busy for good.
			proposing = false;
		}
	}

	onMount(() => (online = navigator.onLine));

	const conversation = $derived(
		detail.threadId ? resolve('/(app)/coach/[[thread]]', { thread: detail.threadId }) : null
	);
	/**
	 * Ask for a new version, in the conversation the proposal came from: it opens there with Not now
	 * and the words typed here, as only the conversation can ask the coach. Not for a review's
	 * proposal, which has no conversation, nor while the coach cannot answer.
	 */
	const revise = $derived(
		conversation && canAsk
			? (words: string) => {
					carryReviseWords(card.id, words);
					location.assign(`${conversation}?revise=${encodeURIComponent(card.id)}`);
				}
			: undefined
	);

	/** Every decided proposal leads back to its conversation; an open one unless it came from it. */
	const showConversation = $derived(
		conversation !== null && (!fromChat || (shown.kind !== 'proposed' && shown.kind !== 'choose'))
	);
</script>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

{#snippet reason()}
	<div class="note" data-testid="decision-note">
		<p class="cue">Your reason</p>
		<p class="words">{detail.note}</p>
	</div>
{/snippet}

{#snippet conversationRow()}
	<ListRow
		title="Open the conversation"
		href={conversation ?? undefined}
		data-testid="open-conversation"
	/>
{/snippet}

<section class="detail" aria-labelledby="proposal-title" data-testid="inbox-detail">
	<header class="head">
		<h1 id="proposal-title" class="title" tabindex="-1">{card.title}</h1>
		<p class="line" tabindex="-1" bind:this={lineEl} data-testid="proposal-state">
			{#if shown.kind === 'superseded'}
				<span data-testid="proposal-superseded-reason">{line.words}</span>
				{#if line.link}
					<span class="action"
						><!-- eslint-disable svelte/no-navigation-without-resolve -- the review's app path, from the card -->
						<a
							class="text-link"
							data-strong
							href={line.link.href}
							data-sveltekit-preload-data={reviewLinkPreload(line.link.href)}
							data-testid="proposal-review">{line.link.words}</a
						><!-- eslint-enable svelte/no-navigation-without-resolve --></span
					>
				{/if}
			{:else}
				{line.words}
			{/if}
		</p>
	</header>

	<ProposalCard
		layout="page"
		reason={detail.note ? reason : undefined}
		links={showConversation ? conversationRow : undefined}
		{card}
		accepting={pending === 'accept'}
		rejecting={pending === 'reject'}
		failed={failure !== null}
		failedAccept={failure?.action === 'accept'}
		offline={!online}
		onaccept={() => decide({ action: 'accept' })}
		onreject={reject}
		onretry={() => failure && decide(failure)}
		onproposeagain={proposeAgain}
		{proposing}
		proposeOutcome={proposed}
	/>
	{#if sheetFailed}
		<Notice tone="danger" title="Couldn’t load this part of the coach" data-testid="sheet-failed">
			<p>Check your connection, then try again. Nothing was lost.</p>
			<Button variant="secondary" size="sm" icon="refresh" onclick={reject}>Try again</Button>
		</Notice>
	{/if}
</section>

{#if Sheet}
	<Sheet
		bind:open={sheetOpen}
		pending={pending === 'reject'}
		onreject={async (words) => {
			await decide({ action: 'reject', reason: words });
			sheetOpen = false;
		}}
		onrevise={revise}
	/>
{/if}

<style>
	/* A column the page's foot can sit at the end of: on a phone it fills the screen (+page.svelte). */
	.detail {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	.head {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-7);
	}

	/* Beside History's list the back link is gone and the title is 40 px under where it was (Paper,
	   14: the pane pads 48 + 22, +page.svelte). */
	@media (width >= 64rem) {
		.head {
			padding-top: var(--space-10);
		}
	}

	.title,
	.line {
		overflow-wrap: anywhere;
	}

	/* Focus lands on the title on opening, and on the line after a decision: after a key the ring
	   is drawn around the words (base.css's :focus-visible), as on the conversation's card; after a
	   tap or a click, none. */
	.title:focus-visible,
	.line:focus-visible {
		outline-offset: 2px;
	}

	.title {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.line {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.note {
		display: grid;
		gap: var(--space-1);
		padding-top: var(--space-8);
	}

	.cue {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.words {
		font: var(--type-body);
		color: var(--color-text);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	/* The review's link ends the line: a 44 px hit area through ::after, the line's height kept. */
	.action {
		position: relative;
		display: inline-block;
	}

	.action .text-link::after {
		content: '';
		position: absolute;
		top: 50%;
		right: -0.5rem;
		left: -0.5rem;
		height: var(--touch-target);
		transform: translateY(-50%);
	}
</style>
