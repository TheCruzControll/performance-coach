<!--
  @component
  A proposal in the conversation (M5 plan, coach-proposal-cards): its title, what changes (its
  rows), why, and the impact on each week it touches, or that the week's totals stay as they
  were. Nothing changes until Accept; then it says where it went: 'Applied as version N' with a
  link to that version in Train, 'Waits for your cycle review' for an accepted next cycle, or why
  it was superseded. A proposal the rules made for one of M6's reviews names it under the title
  ('From your weekly review · Week of 2 Nov', a link to the review); M6's superseded reasons, and
  'Waits for your cycle review', link to the review that took it over, and the review's own next
  cycle leads to the review to choose its start instead of offering Accept. A re-plan's rows that
  were capped say how many more there are under them, and a deload says which week it makes a
  deload. A stale re-plan (superseded as profile_changed, plan_changed, start_passed,
  sessions_passed or program_changed) offers Propose again (`onproposeagain`), which asks for it
  again from today: its answer is `proposeOutcome`, a note on a neutral line, or Couldn’t prepare
  it with Try again, which sends the same request again. While it runs the block is aria-busy.
  Once an answer other than a fresh proposal lands, focus moves to what it left: Try again after a
  failure, else the note. While the failure shows, Try again is the only button. Loaded on demand
  with the first card a conversation shows. Accept, Reject and 'Ask for changes' are the screen's
  (`onaccept`, `onreject`, `onrevise`); while a decision is on its way its button is busy and
  nothing else can be pressed. A decision that did not go through (`failed`) says so in place with
  Retry (`onretry`), which sends the same decision again: the server never applies it twice.
  Offline, nothing can be decided, and the card says why. The outcome is announced through the
  card's one status line, which is always in the page and only its text changes.

  `layout="page"` is the body of a proposal's own page (Instrument v2, v2/19e; Detail.svelte gives
  it its heading and the line under it), with the same decisions and rules:
  - Open: where it came from as a row, what changes as one table (DiffRows), Why, What it does to
    your weeks and the heads-ups, then a foot with 'Nothing changes until you accept.', one amber
    Accept and Not now as a text button (it opens the screen's sheet). Accept that did not go
    through says so on one red line, and its button reads Try again. A review's next cycle reads
    'Choose a start', to the review, over Not now.
  - Decided: rows only. 'Ask for a new one' (Propose again, on a stale re-plan), 'See it in your
    plan' (the version), 'Open the review' (a next cycle waiting for it), and what it changes,
    changed or would have changed in a native <details>, with its impact and why.
  - Propose again's note, or its failure with Try again, sits first, under the page's line.
  The page's own parts go in through `reason` (the owner's reason, over the rows) and `links`
  (its rows after the card's).
-->
<script lang="ts">
	import { tick, untrack, type Snippet } from 'svelte';
	import { cardState, OPEN_REVIEW, type ProposalCardView } from '#lib/domain/coach/cards.ts';
	import {
		COULDNT_PREPARE,
		PROPOSE_AGAIN,
		PROPOSE_AGAIN_FAILED,
		PROPOSE_AGAIN_OFFLINE,
		proposeNote,
		type ProposeAgainOutcome
	} from '#lib/domain/coach/propose-again.ts';
	import Badge from '../components/Badge.svelte';
	import Button from '../components/Button.svelte';
	import Icon from '../components/Icon.svelte';
	import ListRow from '../components/ListRow.svelte';
	import Notice from '../components/Notice.svelte';
	import { sheetAlert } from '../sheet-alert.ts';
	import DiffRows from './DiffRows.svelte';
	import {
		ASK_AGAIN,
		changesWords,
		CHOOSE_A_START,
		CHOOSE_HINT,
		DID_NOT_SAVE,
		NOTHING_CHANGES,
		OPEN_THE_REVIEW,
		PREPARING_AGAIN,
		rowDays,
		SEE_IN_PLAN
	} from './proposal-page.ts';

	interface Props {
		card: ProposalCardView;
		/**
		 * 'thread' (the default): the card in the conversation. 'page': the body of the proposal's
		 * own page, whose heading and the line under it are the page's.
		 */
		layout?: 'thread' | 'page';
		/** The page's: the owner's reason for a rejection, over the rows a decision leads to. */
		reason?: Snippet;
		/** The page's own rows, after the card's ('Open the conversation'). */
		links?: Snippet;
		/** Accept, by id only; absent while the card cannot be decided here. */
		onaccept?: () => void;
		/** Opens the rejection's sheet (a reason is optional). */
		onreject?: () => void;
		/** Opens 'Ask for changes': the coach drafts a revision that replaces this proposal. */
		onrevise?: () => void;
		/** An Accept is on its way. */
		accepting?: boolean;
		/** A rejection is on its way. */
		rejecting?: boolean;
		/** The last decision did not go through, and sending it again may: Retry offers that. */
		failed?: boolean;
		/** The decision that did not go through was an Accept: the page's one button retries it. */
		failedAccept?: boolean;
		onretry?: () => void;
		/** No connection: nothing can be decided until it is back. */
		offline?: boolean;
		/** Propose again on a stale re-plan: sends the same request (the card's own and Try again). */
		onproposeagain?: () => void;
		/** A Propose again is on its way. */
		proposing?: boolean;
		/** The last Propose again's answer: a note, or the failure Try again answers. */
		proposeOutcome?: ProposeAgainOutcome | null;
		'data-testid'?: string;
	}

	let {
		card,
		layout = 'thread',
		reason,
		links,
		onaccept,
		onreject,
		onrevise,
		accepting = false,
		rejecting = false,
		failed = false,
		failedAccept = true,
		onretry,
		offline = false,
		onproposeagain,
		proposing = false,
		proposeOutcome = null,
		'data-testid': testId = 'proposal-card'
	}: Props = $props();

	const busy = $derived(accepting || rejecting);
	/** A decision can be sent from here now. */
	const open = $derived(!busy && !offline);
	/** The neutral line a Propose again answer leaves: the engine's sentence, or none. */
	const note = $derived(proposeNote(proposeOutcome));
	/** Propose again can be sent from here now: not while it runs, nor offline. */
	const askable = $derived(!proposing && !offline);
	/** The last Propose again failed and nothing is running: Try again is all the block offers. */
	const askFailed = $derived(proposeOutcome?.status === 'failed' && !proposing);

	const id = $props.id();
	const shown = $derived(cardState(card));
	/** Where accepting it left the program: the version in Train. */
	const versionHref = $derived(
		shown.kind === 'applied' && shown.version !== null ? `/train/history/${shown.version}` : null
	);
	/** It was decided or closed: the page shows what it led to, and nothing to decide. */
	const decided = $derived(shown.kind !== 'proposed' && shown.kind !== 'choose');
	/** A stale re-plan the screen can ask for again (Propose again; the page's 'Ask for a new one'). */
	const offersAgain = $derived(
		shown.kind === 'superseded' && !!card.proposeAgain && onproposeagain !== undefined
	);
	/** The page's table puts each row's weekday under its label when the rows span days. */
	const days = $derived(layout === 'page' ? rowDays(card.rows) : undefined);

	/** Focus goes where a Propose again answer leaves the owner: its Try again, or its note. */
	let retryWrap = $state<HTMLElement>();
	let noteEl = $state<HTMLElement>();

	// The button that was pressed is busy and then gone, so focus would fall to the page's top: an
	// answer other than a fresh proposal (which opens its own page) moves it. Only the answer's
	// status is tracked, so a busy change does not move it.
	$effect(() => {
		const status = proposeOutcome?.status;
		untrack(() => {
			if (!status || status === 'proposed' || proposing) return;
			void tick().then(() => {
				if (status === 'failed') retryWrap?.querySelector('button')?.focus();
				else noteEl?.focus();
			});
		});
	});
</script>

<!-- The card's one live region: always in the page, only its text changes. -->
{#snippet status()}
	<p class="visually-hidden" role="status">
		{proposing
			? PREPARING_AGAIN
			: note
				? note
				: shown.kind !== 'proposed' && shown.kind !== 'choose'
					? `${card.title}: ${shown.words}`
					: accepting
						? 'Accepting…'
						: rejecting
							? 'Rejecting…'
							: ''}
	</p>
{/snippet}

<!-- A line in the page's foot: a decision that did not go through, the offline reason, or `idle`. -->
{#snippet footLine(idle: string, retry: boolean)}
	{#if failed && !busy}
		<!-- A Not now that did not save lands while its sheet is still open over the page: the
		     sheet says it too (sheet-alert.ts). -->
		<p
			id="{id}-hint"
			class="hint danger"
			role="alert"
			data-testid="proposal-failure"
			{@attach sheetAlert(DID_NOT_SAVE)}
		>
			<span>{DID_NOT_SAVE}</span>
			{#if retry}
				<span class="action"
					><button
						type="button"
						class="text-link"
						data-strong
						disabled={offline}
						onclick={() => !offline && onretry?.()}
						data-testid="proposal-retry">Try again</button
					></span
				>
			{/if}
		</p>
	{:else if offline}
		<p id="{id}-hint" class="hint" data-testid="proposal-offline">
			You’re offline. Decide once you’re back online.
		</p>
	{:else}
		<p id="{id}-hint" class="hint">{idle}</p>
	{/if}
{/snippet}

<!-- What changes: the table, or that nothing moves, and how many more there are. -->
{#snippet table()}
	{#if card.rows.length}
		<DiffRows rows={card.rows} layout="page" {days} />
	{:else}
		<p class="aside">Nothing in your plan moves.</p>
	{/if}
	{#if card.moreRows}
		<p class="aside more" data-testid="proposal-more">{card.moreRows}</p>
	{/if}
{/snippet}

{#snippet why()}
	<div class="block why-block">
		<p class="cue">Why</p>
		<p class="says" data-testid="proposal-why">{card.rationale}</p>
	</div>
{/snippet}

{#snippet impact()}
	<div class="block impact-block" data-testid="proposal-impact">
		<p class="cue">What it does to your weeks</p>
		{#if card.deloadLine}
			<p class="says" data-testid="proposal-deload">{card.deloadLine}</p>
		{/if}
		{#each card.impactLines as line, i (i)}
			<p class="says">{line}</p>
		{:else}
			{#if !card.deloadLine}
				<p class="says">Your weekly sets, minutes and load stay as they are.</p>
			{/if}
		{/each}
	</div>
{/snippet}

{#snippet page()}
	<div class="page" data-status={card.status} data-testid={testId}>
		{#if offersAgain}
			<!-- Propose again's answer, under the page's line; not a live region of its own. -->
			{#if askFailed}
				<p class="said danger" role="alert" data-testid="proposal-propose-failure">
					<span>{COULDNT_PREPARE}. {PROPOSE_AGAIN_FAILED}</span>
					<span class="action" bind:this={retryWrap}
						><button
							type="button"
							class="text-link"
							data-strong
							disabled={!askable}
							onclick={() => askable && onproposeagain?.()}
							data-testid="proposal-propose-retry">Try again</button
						></span
					>
				</p>
			{:else if note && !proposing}
				<p class="said" tabindex="-1" bind:this={noteEl} data-testid="proposal-propose-note">
					{note}
				</p>
			{/if}
		{/if}

		{#if card.origin}
			<div class="from">
				<ListRow title={card.origin.words} href={card.origin.href} data-testid="proposal-origin" />
			</div>
		{/if}

		{#if decided}
			{@render reason?.()}
			<div class="rows">
				{#if offersAgain && !askFailed}
					<div class="ask" aria-busy={proposing || undefined} data-testid="proposal-again">
						{#if proposing || offline}
							<ListRow title={ASK_AGAIN} disabled data-testid="proposal-propose-again">
								{#snippet trailing()}
									<span
										class="value"
										data-testid={proposing ? undefined : 'proposal-propose-offline'}
										>{proposing ? PREPARING_AGAIN : 'Offline'}</span
									>
								{/snippet}
							</ListRow>
						{:else}
							<ListRow
								title={ASK_AGAIN}
								onclick={() => askable && onproposeagain?.()}
								data-testid="proposal-propose-again"
							/>
						{/if}
					</div>
				{/if}
				{#if versionHref}
					<ListRow title={SEE_IN_PLAN} href={versionHref} data-testid="proposal-version" />
				{/if}
				{#if shown.kind === 'waiting' && shown.href}
					<ListRow title={OPEN_THE_REVIEW} href={shown.href} data-testid="proposal-review" />
				{/if}
				<details class="changes" data-testid="proposal-changes">
					<summary class="summary"
						><span class="summary-words">{changesWords(shown.kind)}</span><span class="turn"
							><Icon name="chevron-right" size={14} /></span
						></summary
					>
					<div class="changed">
						{@render table()}
						{@render impact()}
						{@render why()}
					</div>
				</details>
				{@render links?.()}
			</div>
		{:else}
			<div class="what">{@render table()}</div>
			{#if shown.kind === 'proposed'}
				{@render why()}
				{@render impact()}
				{#if card.warnings.length}
					<div class="block warnings">
						<p class="cue">Heads-up</p>
						{#each card.warnings as warning, i (i)}<p class="says">{warning}</p>{/each}
					</div>
				{/if}
			{/if}
			{#if (shown.kind === 'proposed' && onrevise) || links}
				<div class="rows">
					{#if shown.kind === 'proposed' && onrevise}
						<!-- Until the Not now sheet takes it (v2/19f): the coach drafts a revision. -->
						{#if open}
							<ListRow title="Ask for changes" onclick={onrevise} data-testid="proposal-revise" />
						{:else}
							<ListRow title="Ask for changes" disabled data-testid="proposal-revise" />
						{/if}
					{/if}
					{@render links?.()}
				</div>
			{/if}
			<footer class="end">
				{#if shown.kind === 'choose'}
					{@render footLine(CHOOSE_HINT, true)}
					<Button
						size="lg"
						block
						href={shown.href}
						aria-describedby="{id}-hint"
						data-testid="proposal-choose-start">{CHOOSE_A_START}</Button
					>
				{:else if failed && failedAccept && !busy}
					{@render footLine(NOTHING_CHANGES, false)}
					<Button
						size="lg"
						block
						disabled={offline}
						onclick={() => !offline && onretry?.()}
						aria-describedby="{id}-hint"
						data-testid="proposal-retry">Try again</Button
					>
				{:else}
					<!-- A Not now that did not save keeps Accept: its own Try again is a link on the line. -->
					{@render footLine(NOTHING_CHANGES, failed)}
					<Button
						size="lg"
						block
						loading={accepting}
						disabled={!onaccept || (!accepting && !open)}
						onclick={() => open && onaccept?.()}
						aria-describedby="{id}-hint"
						data-testid="proposal-accept">Accept</Button
					>
				{/if}
				<span class="action not-now"
					><button
						type="button"
						class="text-link"
						aria-haspopup="dialog"
						aria-busy={rejecting || undefined}
						disabled={!onreject || !open}
						onclick={() => open && onreject?.()}
						data-testid="proposal-reject">Not now</button
					></span
				>
			</footer>
		{/if}
		{@render status()}
	</div>
{/snippet}

{#if layout === 'page'}
	{@render page()}
{:else}
	<article
		class="proposal"
		aria-labelledby="{id}-title"
		data-status={card.status}
		data-testid={testId}
	>
		<header class="head">
			<span class="eyebrow"><Icon name="sparkle" size={14} /> Proposed change</span>
			<h3 id="{id}-title" class="title">{card.title}</h3>
			{#if card.origin}
				<a class="view origin" href={card.origin.href} data-testid="proposal-origin"
					>{card.origin.words}<Icon name="chevron-right" size={14} /></a
				>
			{/if}
		</header>

		<section class="part" aria-labelledby="{id}-what">
			<h4 id="{id}-what" class="label">What changes</h4>
			{#if card.rows.length}
				<DiffRows rows={card.rows} />
			{:else}
				<p class="quiet">Nothing in your plan moves.</p>
			{/if}
			{#if card.moreRows}
				<p class="quiet" data-testid="proposal-more">{card.moreRows}</p>
			{/if}
		</section>

		<section class="part" aria-labelledby="{id}-why">
			<h4 id="{id}-why" class="label">Why</h4>
			<p class="why" data-testid="proposal-why">{card.rationale}</p>
		</section>

		<section class="part" aria-labelledby="{id}-impact">
			<h4 id="{id}-impact" class="label">Impact</h4>
			{#if card.deloadLine}
				<p class="why" data-testid="proposal-deload">{card.deloadLine}</p>
			{/if}
			{#if card.impactLines.length}
				<ul class="impact" data-testid="proposal-impact">
					{#each card.impactLines as line, i (i)}<li>{line}</li>{/each}
				</ul>
			{:else if !card.deloadLine}
				<p class="quiet" data-testid="proposal-impact">
					Your weekly sets, minutes and load stay as they are.
				</p>
			{/if}
			{#each card.warnings as warning, i (i)}
				<p class="warning">
					<span class="mark" aria-hidden="true"><Icon name="alert" size={14} /></span>{warning}
				</p>
			{/each}
		</section>

		<footer class="foot" data-testid="proposal-state">
			<!-- A decision that did not go through, or the offline hint; else `idle`. -->
			{#snippet hint(idle: string)}
				{#if failed && !busy}
					<div
						class="failure"
						{@attach sheetAlert(
							'Couldn’t save. Check your connection and try again. It’s never applied twice.'
						)}
					>
						<Notice tone="danger" title="Couldn’t save" data-testid="proposal-failure">
							<span id="{id}-hint"
								>Check your connection and try again. It’s never applied twice.</span
							>
							<span class="retry">
								<Button
									variant="secondary"
									size="sm"
									icon="refresh"
									disabled={offline}
									onclick={() => !offline && onretry?.()}
									data-testid="proposal-retry">Try again</Button
								>
							</span>
						</Notice>
					</div>
				{:else if offline}
					<p id="{id}-hint" class="quiet offline" data-testid="proposal-offline">
						<Icon name="wifi-off" size={14} /> You’re offline. Decide once you’re back online.
					</p>
				{:else}
					<p id="{id}-hint" class="quiet">{idle}</p>
				{/if}
			{/snippet}
			{#if shown.kind === 'choose'}
				<div class="actions choose">
					<Button href={shown.href} iconEnd="chevron-right" data-testid="proposal-choose-start"
						>{shown.words}</Button
					>
					<Button
						variant="secondary"
						loading={rejecting}
						disabled={!onreject || (!rejecting && !open)}
						onclick={() => open && onreject?.()}
						data-testid="proposal-reject">Reject</Button
					>
				</div>
				{@render hint('Its start and a fresh preview are chosen in the review.')}
			{:else if shown.kind === 'proposed'}
				<div class="actions">
					<Button
						icon="check"
						loading={accepting}
						disabled={!onaccept || (!accepting && !open)}
						onclick={() => open && onaccept?.()}
						aria-describedby="{id}-hint"
						data-testid="proposal-accept">Accept</Button
					>
					<Button
						variant="secondary"
						loading={rejecting}
						disabled={!onreject || (!rejecting && !open)}
						onclick={() => open && onreject?.()}
						data-testid="proposal-reject">Reject</Button
					>
					<Button
						variant="ghost"
						icon="pencil"
						disabled={!onrevise || !open}
						onclick={() => open && onrevise?.()}
						data-testid="proposal-revise">Ask for changes</Button
					>
				</div>
				{@render hint('Nothing changes until you accept.')}
			{:else if shown.kind === 'applied'}
				<p class="outcome">
					<Badge tone="positive" icon="check">{shown.words}</Badge>
					{#if versionHref}
						<span class="dot" aria-hidden="true">·</span>
						<a class="view" href={versionHref} data-testid="proposal-version"
							>View in Train <Icon name="chevron-right" size={14} /></a
						>
					{/if}
				</p>
			{:else if shown.kind === 'waiting'}
				{#if shown.href}
					<a class="view" href={shown.href} data-testid="proposal-review"
						><Badge tone="accent" icon="clock">{shown.words}</Badge>
						<Icon name="chevron-right" size={14} /></a
					>
				{:else}
					<Badge tone="accent" icon="clock">{shown.words}</Badge>
				{/if}
			{:else if shown.kind === 'superseded'}
				<Badge tone="warning" icon="alert">Superseded</Badge>
				<p class="quiet" data-testid="proposal-superseded-reason">
					<!-- The words, the dot and the link are siblings, so the spaces between them stay. -->
					{#if shown.link}
						{shown.words}
						<span class="dot" aria-hidden="true">·</span>
						<a class="view" href={shown.link.href} data-testid="proposal-review"
							>{#if shown.link.words === OPEN_REVIEW}{shown.link.words}
								<span class="visually-hidden">the review</span>{:else}{shown.link.words}{/if}</a
						>
					{:else}
						{shown.words}
					{/if}
				</p>
				{#if card.proposeAgain && onproposeagain}
					<div class="again" aria-busy={proposing || undefined} data-testid="proposal-again">
						{#if askFailed}
							<div class="failure">
								<Notice
									tone="danger"
									title={COULDNT_PREPARE}
									data-testid="proposal-propose-failure"
								>
									<span>{PROPOSE_AGAIN_FAILED}</span>
									<span class="retry" bind:this={retryWrap}>
										<Button
											variant="secondary"
											size="sm"
											icon="refresh"
											disabled={!askable}
											onclick={() => askable && onproposeagain?.()}
											data-testid="proposal-propose-retry">Try again</Button
										>
									</span>
								</Notice>
							</div>
						{:else if note && !proposing}
							<!-- Not a live region of its own: the card's status line announces it. -->
							<p
								class="quiet note"
								tabindex="-1"
								bind:this={noteEl}
								data-testid="proposal-propose-note"
							>
								{note}
							</p>
						{/if}
						{#if offline}
							<p class="quiet offline" data-testid="proposal-propose-offline">
								<Icon name="wifi-off" size={14} />
								{PROPOSE_AGAIN_OFFLINE}
							</p>
						{/if}
						{#if !askFailed}
							<div class="actions">
								<Button
									variant="secondary"
									icon="refresh"
									loading={proposing}
									disabled={!askable}
									onclick={() => askable && onproposeagain?.()}
									data-testid="proposal-propose-again">{PROPOSE_AGAIN}</Button
								>
							</div>
						{/if}
					</div>
				{/if}
			{:else}
				<Badge tone="neutral">{shown.words}</Badge>
			{/if}
		</footer>
		{@render status()}
	</article>
{/if}

<style>
	.proposal {
		display: grid;
		gap: var(--space-4);
		min-width: 0;
		padding: var(--space-4);
		border-radius: var(--radius-lg);
		border: 1px solid var(--color-border);
		border-left: 3px solid var(--color-accent);
		background: var(--color-surface-1);
	}

	.proposal:not([data-status='proposed']) {
		border-left-color: var(--color-border-strong);
	}

	.head,
	.part {
		display: grid;
		gap: var(--space-1-5);
		min-width: 0;
	}

	.eyebrow,
	.label {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
		color: var(--color-text-secondary);
		font-size: var(--text-xs);
		font-weight: var(--weight-semibold);
	}

	.title {
		font-size: var(--text-lg);
		font-weight: var(--weight-semibold);
		letter-spacing: var(--tracking-tight);
		line-height: var(--leading-snug);
		overflow-wrap: anywhere;
	}

	.why,
	.impact {
		color: var(--color-text);
		font-size: var(--text-sm);
		line-height: var(--leading-normal);
		overflow-wrap: anywhere;
	}

	.impact {
		display: grid;
		gap: var(--space-1);
		margin: 0;
		padding-left: var(--space-4);
	}

	.quiet {
		color: var(--color-text-secondary);
		font-size: var(--text-sm);
	}

	/* Focus lands here after an answer: the words are the focus, so no ring is drawn around them. */
	.note {
		outline: none;
	}

	.warning {
		display: flex;
		align-items: baseline;
		gap: var(--space-1-5);
		color: var(--color-text);
		font-size: var(--text-sm);
	}

	.mark {
		display: inline-flex;
		align-self: center;
		color: var(--color-warning);
	}

	.foot {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
		padding-top: var(--space-3);
		border-top: 1px solid var(--color-border);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}

	/* The review link's label is long: on a phone it wraps inside the card, not past its edge. */
	.actions.choose > :global(.btn) {
		max-width: 100%;
		white-space: normal;
		text-align: center;
	}

	/* Propose again's block: its note, a failure and the button stack under the reason. */
	.again {
		display: grid;
		gap: var(--space-2);
		width: 100%;
		min-width: 0;
		justify-items: start;
	}

	.failure {
		width: 100%;
	}

	.retry {
		display: block;
		margin-top: var(--space-2);
	}

	.offline {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
	}

	.outcome {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.dot {
		color: var(--color-text-tertiary);
	}

	.origin {
		justify-self: start;
		font-weight: var(--weight-medium);
	}

	.view {
		display: inline-flex;
		align-items: center;
		gap: var(--space-0-5);
		min-height: var(--touch-target);
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--color-accent-text);
	}

	.view:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
		border-radius: var(--radius-xs);
	}

	@media (hover: hover) and (pointer: fine) {
		.view:hover {
			text-decoration: underline;
			text-underline-offset: 3px;
		}
	}

	/* ---- The page (layout="page", spec 8): flat on the canvas, the foot at the column's end ---- */

	.page {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	/* Propose again's note or its failure, under the page's line. */
	.said {
		padding-top: var(--space-5);
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.said.danger {
		font: var(--type-secondary);
	}

	/* Focus lands on the note after an answer: the words are the focus, so no ring is drawn. */
	.said:focus {
		outline: none;
	}

	.danger {
		color: var(--color-danger);
	}

	.from {
		padding-top: var(--space-5);
	}

	.what,
	.why-block,
	.rows {
		padding-top: var(--space-7);
	}

	.aside {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.aside.more {
		padding-top: var(--space-3);
	}

	.block {
		display: grid;
		gap: var(--space-1-5);
		min-width: 0;
	}

	.impact-block,
	.warnings {
		padding-top: var(--space-6);
	}

	.cue {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.says {
		font: var(--type-body);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	/* 'Ask for a new one' sits in a busy wrapper of its own: it keeps the hairline of a row that is
	   not the list's last (ListRow draws none on its parent's last child). */
	.rows .ask > :global(.row) {
		border-bottom-color: var(--color-hairline);
	}

	.value {
		flex: none;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* What it changes, changed or would have changed: a 60 px row like ListRow's, its chevron
	   turning to point down when open. No JavaScript. */
	.changes:not(:last-child) {
		border-bottom: 1px solid var(--color-hairline);
	}

	.summary {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		min-height: 3.75rem; /* 60, ListRow's row: no token */
		padding: var(--space-2) 0;
		border-radius: var(--radius-sm);
		font: var(--type-row);
		color: var(--color-text);
		cursor: pointer;
		list-style: none;
	}

	.summary::-webkit-details-marker {
		display: none;
	}

	.summary:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.summary:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.summary-words {
		flex: 1;
		min-width: 0;
	}

	.turn {
		display: grid;
		color: var(--color-text-tertiary);
		transition: transform var(--duration-fast) var(--ease-standard);
	}

	.changes[open] .turn {
		transform: rotate(90deg);
	}

	.changed {
		display: grid;
		padding-bottom: var(--space-5);
	}

	/* The foot sits at the column's end on a phone (the page's column fills the screen). */
	.end {
		display: flex;
		flex-direction: column;
		margin-top: auto;
		padding-top: var(--space-8);
		padding-bottom: var(--space-11);
	}

	.hint {
		padding-bottom: var(--space-5);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		overflow-wrap: anywhere;
	}

	.hint.danger {
		color: var(--color-danger);
	}

	/* A text action with a 44 px hit area through ::after, its line's height unchanged. */
	.action {
		position: relative;
		display: inline-block;
	}

	.action .text-link {
		position: relative;
		font: var(--type-secondary);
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

	.action .text-link:disabled {
		color: var(--color-text-disabled);
		text-decoration: none;
		cursor: not-allowed;
	}

	.not-now {
		align-self: center;
		margin-top: var(--space-5);
	}
</style>
