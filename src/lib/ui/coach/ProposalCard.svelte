<!--
  @component
  A coach proposal, with every decision on it (M5 plan, coach-proposal-cards). Nothing changes
  until Accept, which goes by id; the server checks it again, so a proposal the program moved on
  from comes back superseded, never applied. A decision on its way makes its button busy and
  nothing else can be pressed; one that did not go through (`failed`) says so on one red line and
  Try again (`onretry`) sends the same decision again, which the server never applies twice: after
  an Accept the button itself reads Try again, after a Not now the line ends with it. Offline,
  nothing can be decided and the card says why. Not now (`onreject`) opens the screen's sheet,
  where the owner keeps their plan or asks for a new version. A review's own next cycle leads to
  the review to choose its start instead of offering Accept. The outcome is announced through the
  card's one status line, always in the page, of which only the text changes. Loaded on demand.

  `layout="thread"` (the default) is the card in the conversation (Instrument v2, v2/19f, spec
  7.1–7.3): its title is the article's name, hidden (the coach's sentence before it says it); where
  it came from as a row; what changes as one table (DiffRows); the heads-ups; 'Why, and what stays
  the same', a row to its page; then Accept and Not now. 'Nothing changes until you accept.' is
  Accept's description, not drawn. Only one card of a conversation has the amber Accept, the
  newest open one (`primary`); the others' is quiet. Decided, the card is one sentence ('Done.
  Applied as version 4.', 'Not now. Your plan stays as it is.', 'This no longer applies. …') and
  the row it leads to (See it in your plan, Open the review, or See why, its page, where its Why is
  kept); after a decision made here focus moves to that sentence, as the button pressed is gone,
  and so it does when a revision replaces the card while focus is on it. An Accept that did not
  save keeps its button, which reads Try again, so focus stays on it. Focus the owner has put
  anywhere else since is never taken.
  At a desk (v2/19g, spec 9.2), given `onopen`, the conversation's card is also one row: its title,
  'Proposal' (or where it stands: Accepted, Not now, Superseded) and a chevron, which opens it in
  the desk's panel. From 1024 px the row is drawn and the card is not; below, the card and not the
  row: both are in the page, switched in CSS. Its status line sits beside both, so it is heard at
  every width, and a decision moves focus to whichever of the sentence and the row is drawn. A
  decision that did not go through while the panel was closed says so on the row ('Didn’t save',
  and one alert, drawn only where the row is), which opens the panel on its Try again. While the
  panel is up (`panelShows`) the conversation's copy is inert under it: it moves no focus and says
  no alert into a sheet, as the panel does both; once the panel that showed it has closed, focus
  goes back to whichever of the row and the card is drawn.

  `layout="panel"` is the body of that panel (ProposalPanel.svelte, whose title names it): 'Nothing
  changes until you accept.' drawn under the title, as Accept's description, then what the
  conversation's card shows, with Accept and Not now in a 260 px column; decided, its outcome. The
  panel is a sheet of its own: focus the owner has put in it is never taken. Opened on a decision
  that did not go through, focus starts on its Try again, which the red line describes: the line
  is an alert again only for a decision that fails while the panel is open.
  Only the copy whose control the owner pressed (Accept, Try again, Not now) moves focus once the
  decision lands.

  `layout="page"` is the body of a proposal's own page (v2/19e; Detail.svelte gives it its heading
  and the line under it), with the same decisions and rules:
  - Open: where it came from as a row, what changes as one table, Why, What it does to your weeks
    and the heads-ups, then a foot with 'Nothing changes until you accept.', one amber Accept and
    Not now. A review's next cycle reads 'Choose a start', to the review, over Not now.
  - Decided: rows only. 'Ask for a new one' (Propose again, on a stale re-plan, `onproposeagain`),
    'See it in your plan' (the version), 'Open the review' (a next cycle waiting for it), and what
    it changes, changed or would have changed in a native <details>, with its impact and why.
  - Propose again asks for a stale re-plan again from today: its answer is `proposeOutcome`, a
    note on a neutral line, or Couldn’t prepare it with Try again, which sends the same request
    again; while it runs the row is aria-busy. Once an answer other than a fresh proposal lands,
    focus moves to what it left: Try again after a failure, else the note. Both sit first, under
    the page's line.
  The page's own parts go in through `reason` (the owner's reason, over the rows) and `links`
  (its rows after the card's).
-->
<script lang="ts">
	import { onMount, tick, untrack, type Snippet } from 'svelte';
	import { cardState, type ProposalCardView } from '#lib/domain/coach/cards.ts';
	import {
		COULDNT_PREPARE,
		PROPOSE_AGAIN_FAILED,
		proposeNote,
		type ProposeAgainOutcome
	} from '#lib/domain/coach/propose-again.ts';
	import { reviewLinkPreload } from '../analytics/review-link.ts';
	import Button from '../components/Button.svelte';
	import Icon from '../components/Icon.svelte';
	import ListRow from '../components/ListRow.svelte';
	import { returnFocus } from '../focus-return.ts';
	import { sheetAlert } from '../sheet-alert.ts';
	import DiffRows from './DiffRows.svelte';
	import { focusNowhere } from './focus-nowhere.ts';
	import {
		ASK_AGAIN,
		changesWords,
		CHOOSE_A_START,
		CHOOSE_HINT,
		DID_NOT_SAVE,
		NOTHING_CHANGES,
		OPEN_THE_REVIEW,
		PREPARING_AGAIN,
		proposalPage,
		rowDays,
		rowWord,
		SEE_IN_PLAN,
		SEE_WHY,
		threadLine,
		WHY_ROW
	} from './proposal-page.ts';

	interface Props {
		card: ProposalCardView;
		/**
		 * 'thread' (the default): the card in the conversation. 'page': the body of the proposal's
		 * own page, whose heading and the line under it are the page's. 'panel': the body of the
		 * desk's panel (ProposalPanel), whose title names it.
		 */
		layout?: 'thread' | 'page' | 'panel';
		/**
		 * The conversation's card: from 1024 px it is drawn as one row, which this opens in the
		 * desk's panel (v2/19g); below 1024 px the card is drawn. Without it, the card alone.
		 */
		onopen?: () => void;
		/**
		 * `onopen`'s copy: while the desk's panel is up over the conversation (from its opening until
		 * it has closed), what it shows, this proposal or another. The conversation is inert under
		 * it, so this copy moves no focus and says no alert into a sheet: the panel does both.
		 */
		panelShows?: 'this' | 'another';
		/**
		 * Its Accept is the screen's one amber button: the conversation's newest open proposal
		 * (spec 7.2). The others' is quiet, and can still accept.
		 */
		primary?: boolean;
		/** The page's: the owner's reason for a rejection, over the rows a decision leads to. */
		reason?: Snippet;
		/** The page's own rows, after the card's ('Open the conversation'). */
		links?: Snippet;
		/** Accept, by id only; absent while the card cannot be decided here. */
		onaccept?: () => void;
		/** Not now: opens the screen's sheet (keep the plan, or ask for a new version). */
		onreject?: () => void;
		/** An Accept is on its way. */
		accepting?: boolean;
		/** A rejection is on its way. */
		rejecting?: boolean;
		/** The last decision did not go through, and sending it again may: Try again offers that. */
		failed?: boolean;
		/** The decision that did not go through was an Accept: the card's one button retries it. */
		failedAccept?: boolean;
		onretry?: () => void;
		/** No connection: nothing can be decided until it is back. */
		offline?: boolean;
		/** Propose again on a stale re-plan (the page's 'Ask for a new one'). */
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
		onopen,
		panelShows,
		primary = true,
		reason,
		links,
		onaccept,
		onreject,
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
	/** The body of the desk's panel, under its title. */
	const panel = $derived(layout === 'panel');
	/** The line over Accept says something of its own (a decision that did not go through, offline). */
	const footSays = $derived((failed && !busy) || offline);
	/** The card's Accept, or the Try again in its place: amber for the newest open proposal only. */
	const accent = $derived(primary ? 'primary' : 'secondary');
	/** An Accept did not save and nothing is on its way: the same button reads Try again. */
	const acceptFailed = $derived(failed && failedAccept && !busy);
	/** The last decision did not go through and nothing is on its way: its red line is drawn. */
	const didNotSave = $derived(failed && !busy);
	/**
	 * The panel opened on a decision that did not go through (its row said so): focus starts on its
	 * Try again, which the red line describes, so the line is not said again as an alert. A decision
	 * sent from here that fails again is.
	 */
	let reopened = $state(untrack(() => layout === 'panel' && failed && !accepting && !rejecting));
	$effect(() => {
		if (busy) reopened = false;
	});
	/** The card's page, from the conversation, where Why and the impact are. */
	const whyHref = $derived(proposalPage(card.id));
	/** What a decided card in the conversation says. */
	const outcome = $derived(threadLine(shown));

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

	/** The card, whose controls focus may be on as it turns into its outcome. */
	let root = $state<HTMLElement>();
	/** The sentence a decided card in the conversation says, which takes focus after a decision. */
	let outcomeEl = $state<HTMLElement>();
	/** The row that stands for the conversation's card from 1024 px (`onopen`). */
	let rowEl = $state<HTMLElement>();
	/**
	 * This copy's own control sent the decision, or opened Not now's sheet that sends it: the card
	 * in the conversation and the desk's panel share one decision, and only the copy the owner
	 * pressed moves focus once it lands.
	 */
	let acted = false;
	/** A decision from this card is on its way. */
	let deciding = false;
	/** Focus was on this card, or in the sheet closing over it, as it was decided elsewhere. */
	let focusWas = false;

	/**
	 * Focus is nowhere the owner has put it: the page's body, or a sheet that is closing over the
	 * page; in the desk's panel, focus inside the panel is somewhere (focus-nowhere.ts).
	 */
	const nowhere = () => focusNowhere(root?.closest('dialog') ?? null);
	/** Drawn at this width (an element under display: none has no boxes). */
	const drawn = (el: HTMLElement | undefined): el is HTMLElement =>
		el !== undefined && el.getClientRects().length > 0;

	// Read before the card redraws as its outcome (its buttons still in the page): a revision the
	// coach made, read with the conversation, decides it with focus still on its Not now.
	$effect.pre(() => {
		if (!decided) return;
		untrack(() => {
			const at = document.activeElement;
			focusWas = Boolean(root && at && (root.contains(at) || at.closest('dialog')));
		});
	});

	// In the conversation the button that decided is gone once the decision lands (spec 7.3), so
	// focus goes to the sentence that says where it left the proposal; so it does when a revision
	// replaces the card while focus is on it. Not now's sheet is still closing then and holds
	// focus: it is tried again each frame until the sheet lets it go (focus-return.ts). An Accept
	// that did not save leaves its button in place, reading Try again: focus stays on it, or goes
	// back to it where the busy button lost it. Focus the owner has put anywhere else stays there.
	// From 1024 px the conversation draws the row instead of the card (v2/19g): focus goes to the
	// row. Only the copy the owner pressed moves it, and never the conversation's while the desk's
	// panel is up over it: the panel's own copy moves it there, and the row is inert under it.
	$effect(() => {
		const sending = busy;
		const landed = decided;
		const refused = failed && failedAccept;
		untrack(() => {
			if (sending) return void (deciding = acted);
			const mine = deciding;
			const was = focusWas;
			deciding = false;
			focusWas = false;
			acted = false;
			if (panelShows || (!mine && !(landed && was))) return;
			void tick().then(() => {
				if (panelShows || !nowhere()) return;
				if (landed) {
					const target = layout === 'page' ? undefined : [outcomeEl, rowEl].find(drawn);
					if (target) returnFocus(target, nowhere);
				} else if (refused) {
					root?.querySelector<HTMLElement>('[data-testid="proposal-retry"]')?.focus();
				}
			});
		});
	});

	/** In the card, where focus goes when it stands in for its row (`cardFocus`), first found first. */
	const STAND_IN = [
		'[data-testid="proposal-retry"]',
		'[data-testid="proposal-accept"]',
		'[data-testid="proposal-choose-start"]',
		'[data-testid="proposal-reject"]',
		'a[href]'
	].map((selector) => `${selector}:not(:disabled)`);

	/**
	 * Where focus goes in the conversation's card: its sentence once decided, else what decides it
	 * (Try again, Accept, Choose a start or Not now, the first that can be pressed), else its first
	 * link.
	 */
	function cardFocus(): HTMLElement | undefined {
		if (decided && outcomeEl) return outcomeEl;
		for (const selector of STAND_IN) {
			const found = root?.querySelector<HTMLElement>(selector);
			if (found) return found;
		}
		return undefined;
	}

	// The panel gives focus back to the row that opened it once it has closed. In a window narrowed
	// below 1024 px with the panel open the card is drawn instead, and the row, with no boxes, cannot
	// take it: focus goes to the card, unless the owner has put it somewhere since.
	let shownHere = false;
	$effect(() => {
		const here = panelShows === 'this';
		untrack(() => {
			const closed = shownHere && !here;
			shownHere = here;
			if (!closed || !rowEl || drawn(rowEl) || !focusNowhere()) return;
			const target = cardFocus();
			if (target) returnFocus(target, () => focusNowhere());
		});
	});

	// Opened on a decision that did not go through, the panel starts on its Try again: the way back
	// to it from the row that says so. BottomSheet has put focus on the sheet by now.
	onMount(() => {
		if (!reopened) return;
		void tick().then(() => {
			if (reopened) root?.querySelector<HTMLElement>('[data-testid="proposal-retry"]')?.focus();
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

<!--
  The line over Accept, which describes it: a decision that did not go through, the offline
  reason, or `idle`: drawn, only read where Paper draws none (the conversation's 'Nothing changes
  until you accept.'), or said by the panel's lead line under its title instead.
-->
{#snippet footLine(idle: string, retry: boolean, say: 'drawn' | 'hidden' | 'lead')}
	{#if didNotSave}
		<!-- A Not now that did not save lands while its sheet is still open over the page: the
		     sheet says it too (sheet-alert.ts), from the copy that owns it, the panel's while the
		     panel is up over the conversation. -->
		<p
			id="{id}-hint"
			class="hint danger"
			role={reopened ? undefined : 'alert'}
			data-testid="proposal-failure"
			{@attach !reopened && !panelShows && sheetAlert(DID_NOT_SAVE)}
		>
			<span>{DID_NOT_SAVE}</span>
			{#if retry}
				<span class="action"
					><button
						type="button"
						class="text-link"
						data-strong
						disabled={offline}
						onclick={() => {
							if (offline) return;
							acted = true;
							onretry?.();
						}}
						data-testid="proposal-retry">Try again</button
					></span
				>
			{/if}
		</p>
	{:else if offline}
		<p id="{id}-hint" class="hint" data-testid="proposal-offline">
			You’re offline. Decide once you’re back online.
		</p>
	{:else if say === 'hidden'}
		<p id="{id}-hint" class="visually-hidden">{idle}</p>
	{:else if say === 'drawn'}
		<p id="{id}-hint" class="hint">{idle}</p>
	{/if}
{/snippet}

<!-- Accept (or Try again, or a review's Choose a start) and Not now: an open card's decisions. -->
{#snippet decide(say: 'drawn' | 'hidden' | 'lead')}
	{#if shown.kind === 'choose'}
		{@render footLine(CHOOSE_HINT, true, 'drawn')}
		<Button
			size="lg"
			block
			href={shown.href}
			data-sveltekit-preload-data={reviewLinkPreload(shown.href)}
			aria-describedby="{id}-hint"
			data-testid="proposal-choose-start">{CHOOSE_A_START}</Button
		>
	{:else}
		<!-- One button: an Accept that did not save reads Try again and sends it again, so the
		     button pressed keeps focus. A Not now that did not save keeps Accept: its own Try again
		     is a link on the line. -->
		{@render footLine(NOTHING_CHANGES, failed && !acceptFailed, say)}
		<Button
			size="lg"
			block
			variant={accent}
			loading={accepting}
			disabled={acceptFailed ? offline : !onaccept || (!accepting && !open)}
			onclick={() => {
				const send = acceptFailed ? (offline ? undefined : onretry) : open ? onaccept : undefined;
				if (!send) return;
				acted = true;
				send();
			}}
			aria-describedby="{id}-hint"
			data-testid={acceptFailed ? 'proposal-retry' : 'proposal-accept'}
			>{acceptFailed ? 'Try again' : 'Accept'}</Button
		>
	{/if}
	<span class="action not-now"
		><button
			type="button"
			class="text-link"
			aria-haspopup="dialog"
			aria-busy={rejecting || undefined}
			disabled={!onreject || !open}
			onclick={() => {
				if (!open || !onreject) return;
				acted = true;
				onreject();
			}}
			data-testid="proposal-reject">Not now</button
		></span
	>
{/snippet}

<!-- What changes: the table, or that nothing moves, and how many more there are. -->
{#snippet table()}
	{#if card.rows.length}
		<DiffRows rows={card.rows} layout={layout === 'page' ? 'page' : 'thread'} {days} />
	{:else}
		<p class="aside">Nothing in your plan moves.</p>
	{/if}
	{#if card.moreRows}
		<p class="aside more" data-testid="proposal-more">{card.moreRows}</p>
	{/if}
{/snippet}

{#snippet origin()}
	{#if card.origin}
		<div class="from">
			<ListRow
				title={card.origin.words}
				href={card.origin.href}
				data-sveltekit-preload-data={reviewLinkPreload(card.origin.href)}
				data-testid="proposal-origin"
			/>
		</div>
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
	<div class="page" data-status={card.status} data-testid={testId} bind:this={root}>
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

		{@render origin()}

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
					<ListRow
						title={OPEN_THE_REVIEW}
						href={shown.href}
						data-sveltekit-preload-data={reviewLinkPreload(shown.href)}
						data-testid="proposal-review"
					/>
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
			{#if links}
				<div class="rows">{@render links()}</div>
			{/if}
			<footer class="end">{@render decide('drawn')}</footer>
		{/if}
		{@render status()}
	</div>
{/snippet}

<!-- The conversation's card and the desk's panel: decided, one sentence and the row it leads to;
     open, its rows and its decisions. -->
{#snippet body()}
	{#if decided}
		<div class="outcome" data-testid="proposal-state">
			<p class="said" data-quiet={outcome.quiet || undefined} tabindex="-1" bind:this={outcomeEl}>
				{#if shown.kind === 'superseded'}
					<!-- The words, the space and the link are siblings, so the space between them stays. -->
					<span data-testid="proposal-superseded-reason">{outcome.words}</span>
					{#if outcome.link}
						<span class="action"
							><a
								class="text-link"
								data-strong
								href={outcome.link.href}
								data-sveltekit-preload-data={reviewLinkPreload(outcome.link.href)}
								data-testid="proposal-review">{outcome.link.words}</a
							></span
						>
					{/if}
				{:else}
					{outcome.words}
				{/if}
			</p>
			<!-- Where it led: Train's version, which says why; else its page, which keeps its Why. -->
			<div class="rows led">
				{#if versionHref}
					<ListRow title={SEE_IN_PLAN} href={versionHref} data-testid="proposal-version" />
				{:else}
					{#if shown.kind === 'waiting' && shown.href}
						<ListRow
							title={OPEN_THE_REVIEW}
							href={shown.href}
							data-sveltekit-preload-data={reviewLinkPreload(shown.href)}
							data-testid="proposal-review"
						/>
					{/if}
					<ListRow title={SEE_WHY} href={whyHref} data-testid="proposal-see-why" />
				{/if}
			</div>
		</div>
	{:else}
		{#if panel && shown.kind === 'proposed'}
			<!-- Drawn under the panel's title (Paper, board 11): Accept's description while the line
			     over Accept says nothing of its own. -->
			<p id={footSays ? undefined : `${id}-hint`} class="lead">{NOTHING_CHANGES}</p>
		{/if}
		{@render origin()}
		{@render table()}
		{#if shown.kind === 'proposed'}
			{#each card.warnings as warning, i (i)}<p class="warning">{warning}</p>{/each}
			<a class="why-row" href={whyHref} data-testid="proposal-why-link"
				><span>{WHY_ROW}</span><span class="chevron"><Icon name="chevron-right" size={14} /></span
				></a
			>
		{/if}
		<footer class="foot" data-testid="proposal-state">
			{@render decide(panel ? 'lead' : 'hidden')}
		</footer>
	{/if}
{/snippet}

{#snippet article(saysStatus: boolean)}
	<article
		class="proposal"
		aria-labelledby="{id}-title"
		data-status={card.status}
		data-testid={testId}
		bind:this={root}
	>
		<!-- The coach's sentence before the card says what it is: the title names it, unseen. -->
		<h3 id="{id}-title" class="visually-hidden">{card.title}</h3>
		{@render body()}
		{#if saysStatus}{@render status()}{/if}
	</article>
{/snippet}

{#if layout === 'page'}
	{@render page()}
{:else if panel}
	<!-- The desk's panel names it by its title (ProposalPanel): no heading of its own. -->
	<div class="proposal in-panel" data-status={card.status} data-testid={testId} bind:this={root}>
		{@render body()}
		{@render status()}
	</div>
{:else if onopen}
	<!-- From 1024 px the row, below it the card: both in the page, switched in CSS (spec 9.2). The
	     status line is beside both, so it is heard at every width. -->
	<div class="desk">
		<button
			type="button"
			class="proposal-row"
			aria-haspopup="dialog"
			onclick={() => onopen?.()}
			bind:this={rowEl}
			data-testid="proposal-row"
		>
			<span class="row-title">{card.title}</span>
			<span class="row-word" data-failed={didNotSave || undefined}
				>{rowWord(shown.kind, didNotSave)}</span
			>
			<span class="chevron"><Icon name="chevron-right" size={14} /></span>
		</button>
		{#if didNotSave}
			<!-- The card's red line is not drawn where the row is: the row says it, as one alert drawn
			     only from 1024 px, so each width says it once. Pressed, the row opens the panel on
			     its Try again. -->
			<p class="visually-hidden row-alert" role="alert" data-testid="proposal-row-failure">
				{card.title}: {DID_NOT_SAVE}
			</p>
		{/if}
		{@render article(false)}
		{@render status()}
	</div>
{:else}
	{@render article(true)}
{/if}

<style>
	/* ---- The conversation's card (layout="thread", spec 7.1–7.3): flat on the canvas ---- */

	.proposal {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	/* A heads-up the change newly breaks: plain words in the text colour (D16). */
	.warning {
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	/* 'Why, and what stays the same': a 56 px row, 15/18 secondary, its chevron at the end. */
	.why-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3-5);
		min-height: 3.5rem; /* 56, Paper: no token */
		border-radius: var(--radius-sm);
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18, Paper: no token */
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.why-row:focus-visible {
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.why-row:hover {
			color: var(--color-text);
		}
	}

	.chevron {
		display: grid;
		flex: none;
		color: var(--color-text-tertiary);
	}

	/* Accept 12 px under the rows, Not now 20 px under Accept. */
	.foot {
		display: flex;
		flex-direction: column;
		padding-top: var(--space-3);
	}

	/* A decided card: one sentence, then the row it leads to, 8 px under it. */
	.outcome {
		display: grid;
		min-width: 0;
	}

	.outcome .said {
		padding-top: 0;
		color: var(--color-text);
	}

	.outcome .said[data-quiet] {
		color: var(--color-text-secondary);
	}

	.led {
		padding-top: var(--space-2);
	}

	/* Its last row keeps its hairline: a footnote or the next message follows it. */
	.led > :global(.row:last-child) {
		border-bottom-color: var(--color-hairline);
	}

	/* ---- The page (layout="page", spec 8): flat on the canvas, the foot at the column's end ---- */

	.page {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}

	/* Propose again's note or its failure, under the page's line; a decided card's sentence. */
	.said {
		padding-top: var(--space-5);
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.said.danger {
		font: var(--type-secondary);
	}

	/* Focus lands on the words after an answer or a decision: after a key the ring is drawn around
	   them (base.css's :focus-visible); after a tap or a click, none. */
	.said:focus-visible {
		outline-offset: 2px;
	}

	.danger {
		color: var(--color-danger);
	}

	.page .from {
		padding-top: var(--space-5);
	}

	.what,
	.why-block,
	.page .rows {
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

	/* ---- Both: the line over Accept, and the text actions ---- */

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

	/* The superseded sentence's review link reads at the sentence's own size. */
	.outcome .action .text-link {
		font: inherit;
	}

	.not-now {
		align-self: center;
		margin-top: var(--space-5);
	}

	/* ---- At a desk (v2/19g, spec 9.2) ---- */

	/* From 1024 px a proposal in the conversation is one 60 px row, a hairline above and below,
	   that opens it in the panel; below 1024 px the card is drawn and the row is not. Both are in
	   the page, switched here: the layout rules keep window sizes out of JavaScript. */
	.proposal-row {
		display: none;
		align-items: center;
		width: 100%;
		min-height: 3.75rem; /* 60, Paper: no token */
		padding: var(--space-2) 0;
		border: 0;
		border-block: 1px solid var(--color-hairline);
		background: transparent;
		color: var(--color-text);
		text-align: start;
		cursor: pointer;
	}

	/* The row's alert for a decision that did not go through: in the page only where the row is. */
	.row-alert {
		display: none;
	}

	@media (width >= 64rem) {
		.proposal-row {
			display: flex;
		}

		.row-alert {
			display: block;
		}

		.desk > .proposal {
			display: none;
		}
	}

	/* ListRow's tint, 8 px past the text, so it never moves the layout. */
	.proposal-row:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.proposal-row:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	/* The title 17/22 600 takes the room; the word after it 15/18 tertiary, 16 px before the
	   chevron. */
	.row-title {
		flex: 1;
		min-width: 0;
		padding-right: var(--space-3);
		font: var(--type-button);
		overflow-wrap: anywhere;
	}

	.row-word {
		flex: none;
		padding-right: var(--space-4);
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18, Paper: no token */
		color: var(--color-text-tertiary);
	}

	/* 'Didn’t save': the red of the card's line, which the row stands for. */
	.row-word[data-failed] {
		color: var(--color-danger);
	}

	/* The panel's body: 'Nothing changes until you accept.' under its title, 17/26 secondary,
	   32 px over the rows, whose header row starts at the top here. */
	.lead {
		padding-bottom: var(--space-8);
		font: var(--type-body);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	.in-panel :global(.diff thead th) {
		padding-top: 0;
	}

	/* Accept and Not now in a 260 px column at the panel's left (Paper, board 11 "Coach"). */
	.in-panel .foot {
		width: min(100%, 16.25rem); /* 260, Paper: no token */
	}
</style>
