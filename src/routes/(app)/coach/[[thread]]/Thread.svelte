<!--
  @component
  One conversation, oldest first: the owner's messages in a bubble, the coach's answers through
  AnswerBlocks as plain text (each block opens with its kind word; 'Where this comes from' opens
  its sources in SourcesSheet), and an answer that did not complete marked with how it ended, in
  words. A stopped one says 'You stopped this answer' with 'Ask again', which puts the question back
  in the composer (`onaskagain`) and sends nothing.
  An exercise source opens M4's exercise history sheet by exercise id alone, shallow-routed
  (pushState) so Back closes it; a reload shows the conversation without it. Its code is fetched
  on the first tap, so the conversation's chunk ships without it, and the thread is busy until it
  arrives. A failed fetch is the chunk-failed toast with Try again, raised once the sources sheet
  has closed (a toast under it could not be pressed); Try again puts focus on the answer's 'Where
  this comes from' row first, so closing the history returns there. Failing again while online
  reloads the conversation asking for the sheet (`?exercise=`, with the answer it came from,
  `&answer=`), which opens once its code arrives, as Chromium keeps a failed module fetch for the
  document's lifetime.
  The turns asked here (`live`, client/coach/turn.svelte.ts) follow the stored messages: the
  owner's words at once, one quiet step line ('Thinking…', then the newest step, StepLine), each
  block's words as they arrive in the answer's own type, then the checked block in their place. A
  shown answer stays as it streamed (its stored copy is not drawn twice); a turn that ended
  otherwise gives way to what the server stored, and keeps only how it ended when nothing was
  stored. An interrupted or failed last answer offers Retry, which asks the same question again
  under its own id.
  A turn that ended on an error shows it as its notice (coach-notices.ts), in place of an answer
  or below the partial it stored: busy, timed out, a failure on the coach's side or no
  connection offer Retry, which asks the same question again under the same id, in the turn's
  place, so the conversation keeps one copy of it; a rate limit counts down to when it can be
  asked again, then offers Retry; an unavailable coach or a spent budget links to Today and
  Train, which keep working. An archived conversation is read-only: its banner
  (ArchivedBanner) offers Unarchive. While an answer streams the page follows it down, unless the
  owner has scrolled up.
  A proposal shows as a card after the answer of the run that made it (a turn's, once the stored
  proposal is read). Such an answer says things once (proposal-thread.ts): its plain
  recommendation, a program adjustment card's pitch, is left out, its plain notes are footnotes
  under the card, and the conversation is titled by its newest proposal not declined. The card's code loads with the first card; a failed fetch is the chunk-failed
  notice with Retry, and failing again while online reloads the conversation. Accept goes by id;
  the card then shows the proposal as the server answered (applied as version N, or superseded).
  Reject and 'Ask for changes' open RejectSheet, loaded on the first tap: a rejection goes by id
  with its optional reason, and 'Ask for changes' asks the coach (`onask`) in a turn about the
  proposal, whose revision replaces it. A decision that failed on the way (a server failure, no
  connection) shows 'Couldn’t save' on its card, whose Retry sends the same decision again. While
  offline no card can be decided. RejectSheet failing to load is the chunk-failed notice with
  Retry; failing again while online reloads the conversation asking for the sheet
  (`?reject=<id>` or `?revise=<id>`).
-->
<script lang="ts">
	import { onMount, type Component } from 'svelte';
	import { pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { decideProposal, type Decision } from '#lib/client/coach/proposals.ts';
	import type { CoachTurn, CoachTurns, StoredQuestion } from '#lib/client/coach/turn.svelte.ts';
	import type { TurnRef } from '#lib/client/coach/stream.ts';
	import type { HistoryRequest } from '#lib/client/workout/exercise-history.ts';
	import { ASK_FOR_CHANGES, type ProposalCardView } from '#lib/domain/coach/cards.ts';
	import { weighInKey } from '#lib/domain/coach/recorded.ts';
	import {
		COACH_ERROR_KIND_LABEL,
		MESSAGE_STATUS_LABEL,
		type CoachErrorKind,
		type CompletedBlock
	} from '#lib/domain/coach/index.ts';
	import Badge from '#lib/ui/components/Badge.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import AnswerBlocks, { sourcesRowId } from '#lib/ui/coach/AnswerBlocks.svelte';
	import CoachNotice from '#lib/ui/coach/CoachNotice.svelte';
	import LoadingRows from '#lib/ui/coach/LoadingRows.svelte';
	import LiveAnnouncer from '#lib/ui/coach/LiveAnnouncer.svelte';
	import RecordedCard from '#lib/ui/coach/RecordedCard.svelte';
	import RichText from '#lib/ui/coach/RichText.svelte';
	import StepLine from '#lib/ui/coach/StepLine.svelte';
	import {
		MOCK_ANSWER,
		SCREEN_FAILURE_LABEL,
		STOPPED,
		waitUntilWords,
		waitWords
	} from '#lib/ui/coach/coach-notices.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import ArchivedBanner from './ArchivedBanner.svelte';
	import type { ThreadView } from './coach.server';
	import { outcomeTitle, pitchFolded, proposalAnswer, proposalRuns } from './proposal-thread.ts';

	interface Props {
		/** None while a new conversation's first answer streams, before its page opens. */
		thread?: ThreadView;
		/** The screen's turns; null until the stream client has loaded. */
		live?: CoachTurns | null;
		/** Ask the coach in this conversation, from `from` and about `ref` ('Ask for changes'). */
		onask?: (text: string, from: string, ref: TurnRef) => void;
		/**
		 * The conversation's name, as its top line shows it: the title it is given, or the newest
		 * proposal's that was not declined. Written here; the page reads it.
		 */
		title?: string;
		/** A test build's provider is the mock: each answer it wrote says so (v2/19b, section 3.7). */
		practice?: boolean;
		/** Ask again under a stopped answer: its question goes back in the composer, unsent. */
		onaskagain?: (text: string) => void;
	}

	const NEW: ThreadView = { id: '', title: 'New conversation', archived: false, messages: [] };
	// No fallback: the page binds it, and a bound prop with a fallback that starts undefined throws
	// props_invalid_value. Thread only writes it ($effect.pre below), so the page's fallback shows.
	let {
		thread = NEW,
		live = null,
		onask,
		title = $bindable(),
		practice = false,
		onaskagain
	}: Props = $props();

	const turns = $derived(live?.visible ?? []);
	const ownerOf = (turn: CoachTurn) =>
		thread.messages.findIndex(
			(m) => m.from === 'owner' && m.clientId === turn.request.clientMessageId
		);

	/** Ends the stored partial's own label already words ('Stopped', 'Interrupted'). */
	const QUIET: readonly CoachErrorKind[] = ['cancelled', 'interrupted'];
	/** Ends that asking the same question again can fix: Retry is offered. */
	const AGAIN: readonly CoachErrorKind[] = ['provider', 'timeout', 'busy', 'offline'];

	/**
	 * How a turn shows: whole while it runs or once its answer is shown; after it ended otherwise,
	 * only how it ended, below what it stored (the last turn's error), else not at all when an
	 * answer to it is stored.
	 */
	function modeOf(turn: CoachTurn): 'whole' | 'ended' | null {
		const at = turn.settled && !turn.answered ? ownerOf(turn) : -1;
		if (at < 0) return 'whole';
		if (thread.messages[at + 1]?.from !== 'coach') return 'ended';
		return turn.error && !QUIET.includes(turn.error) && turn === turns.at(-1) ? 'ended' : null;
	}

	/** Now, a second at a time while a rate-limited turn counts down, from when it starts. */
	let now = $state(Date.now());
	$effect(() => {
		const until = Math.max(0, ...turns.map((turn) => turn.retryAt ?? 0));
		if (until <= Date.now()) return;
		now = Date.now();
		const tick = setInterval(() => {
			now = Date.now();
			if (now >= until) clearInterval(tick);
		}, 1000);
		return () => clearInterval(tick);
	});

	/** Stored messages a whole turn already shows: its question, its answer and its cards. */
	const hidden = $derived(
		new Set(
			turns.flatMap((turn) => {
				if (modeOf(turn) !== 'whole') return [];
				const owner = turn.retry ? undefined : thread.messages[ownerOf(turn)]?.id;
				return [
					owner,
					turn.answered ? turn.answerMessageId : null,
					...turn.proposals.map((p) => p.id),
					...turn.recorded.map((r) => weighInKey(r.id, r.runId))
				].filter((id) => id != null);
			})
		)
	);

	/** The last owner message or answer: the cards after it do not count. */
	const lastShown = $derived(
		thread.messages.findLast((m) => m.from !== 'proposal' && m.from !== 'recorded')
	);

	/**
	 * A turn of this visit that was answered in full before the last question stored: it still
	 * shows, above, and does not stop the last answer from offering its own action.
	 */
	const answeredEarlier = (turn: CoachTurn) => {
		const at = turn.settled && turn.answered ? ownerOf(turn) : -1;
		return at >= 0 && at < thread.messages.findLastIndex((m) => m.from === 'owner');
	};

	/**
	 * The question behind an interrupted or failed last answer, when it can be asked again: the
	 * last owner message (a failed Retry leaves the earlier partial before its own). Not while a
	 * turn here still shows.
	 */
	const retryable = $derived.by((): StoredQuestion | null => {
		const last = lastShown;
		const owner = thread.messages.findLast((m) => m.from === 'owner');
		const showing = turns.some((turn) => modeOf(turn) && !answeredEarlier(turn));
		if (showing || last?.from !== 'coach' || !last.retryable || owner?.from !== 'owner')
			return null;
		return owner.clientId ? { clientMessageId: owner.clientId, text: owner.text } : null;
	});

	/**
	 * The question behind a stopped last answer, which Ask again puts back in the composer: the
	 * last owner message. Not while a turn here still shows (only the last turn offers its action).
	 */
	const stoppedQuestion = $derived.by((): string | null => {
		const last = lastShown;
		const owner = thread.messages.findLast((m) => m.from === 'owner');
		const showing = turns.some((turn) => modeOf(turn) && !answeredEarlier(turn));
		if (showing || last?.from !== 'coach' || last.ended !== MESSAGE_STATUS_LABEL.stopped)
			return null;
		return owner?.from === 'owner' ? owner.text : null;
	});

	// ---- Following the answer down -----------------------------------------------------------

	let pinned = true;
	let count = 0;
	$effect(() => {
		for (const turn of turns) void [turn.chips, turn.drafts, turn.blocks, turn.running];
		if (turns.length !== count) pinned = true; // a new question: show it
		count = turns.length;
		if (pinned && turns.length) scrollTo({ top: document.documentElement.scrollHeight });
	});
	/** Near the end of the page: the answer is followed down; scrolled up, it is left alone. */
	function onscroll() {
		const { scrollTop, clientHeight, scrollHeight } = document.documentElement;
		pinned = scrollTop + clientHeight >= scrollHeight - 96;
	}

	// ---- Proposal cards ------------------------------------------------------------------------

	type CardComponent = Component<{
		card: ProposalCardView;
		onaccept?: () => void;
		onreject?: () => void;
		onrevise?: () => void;
		accepting?: boolean;
		rejecting?: boolean;
		failed?: boolean;
		onretry?: () => void;
		offline?: boolean;
	}>;

	/** Each stored card by proposal id, and what a decision here answered since. */
	const stored = $derived(
		new Map(thread.messages.flatMap((m) => (m.from === 'proposal' ? [[m.id, m.card]] : [])))
	);
	let decided = $state.raw<Record<string, ProposalCardView>>({});
	/** The decisions on their way, by proposal id. */
	let pending = $state.raw<Record<string, Decision['action']>>({});
	/** The decisions that failed on the way and may go through if sent again, by proposal id. */
	let failures = $state.raw<Record<string, Decision>>({});
	const cardFor = (id: string): ProposalCardView | undefined => decided[id] ?? stored.get(id);

	/** The stored answers that made proposals, as shown, and the footnotes under their cards. */
	const runs = $derived(proposalRuns(thread.messages));
	const outcome = $derived(
		outcomeTitle(thread.title, [
			...thread.messages.flatMap((m) =>
				m.from === 'proposal' && !hidden.has(m.id) ? [cardFor(m.id) ?? m.card] : []
			),
			...turns.flatMap((turn) =>
				modeOf(turn) === 'whole'
					? turn.proposals.map(
							(p) => cardFor(p.id) ?? { title: p.title, status: 'proposed' as const }
						)
					: []
			)
		])
	);
	$effect.pre(() => {
		title = outcome;
	});
	const without = <T,>(record: Record<string, T>, id: string) =>
		Object.fromEntries(Object.entries(record).filter(([key]) => key !== id));

	let online = $state(true);

	/** Send a decision by id; Retry sends the same one again, which the server never applies twice. */
	async function decide(id: string, decision: Decision) {
		if (pending[id]) return; // a second tap while the first is on its way
		pending = { ...pending, [id]: decision.action };
		failures = without(failures, id);
		const result = await decideProposal(id, decision);
		pending = without(pending, id);
		if (result.kind === 'decided') decided = { ...decided, [id]: result.card };
		else if (result.retry) failures = { ...failures, [id]: decision };
		else toast.show(SCREEN_FAILURE_LABEL.action_failed, { tone: 'danger' });
	}

	// ---- Reject and 'Ask for changes' ----------------------------------------------------------

	type DecisionSheet = Component<{
		open: boolean;
		mode: 'reject' | 'revise';
		title: string;
		pending?: boolean;
		onsubmit: (words: string | null) => void;
		onclose?: () => void;
	}>;
	type SheetMode = 'reject' | 'revise';

	let DecisionSheetCode = $state.raw<DecisionSheet | null>(null);
	let sheetFor = $state.raw<{ id: string; mode: SheetMode } | null>(null);
	let sheetOpen = $state(false);
	/** The card whose sheet failed to load, offered again by Retry. */
	let sheetFailed = $state.raw<{ id: string; mode: SheetMode } | null>(null);
	let sheetFailures = 0;
	let sheetLoading = false;
	const loadDecisionSheet = (): Promise<{ default: DecisionSheet }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/coach/RejectSheet.svelte');

	function openSheet(id: string, mode: SheetMode) {
		if (sheetLoading) return;
		sheetFailed = null;
		if (DecisionSheetCode) {
			sheetFor = { id, mode };
			sheetOpen = true;
			return;
		}
		sheetLoading = true;
		loadDecisionSheet().then(
			(module) => {
				sheetLoading = false;
				DecisionSheetCode = module.default;
				sheetFor = { id, mode };
				sheetOpen = true;
			},
			() => {
				sheetLoading = false;
				// Chromium keeps a failed module fetch for the document's lifetime: start again.
				if (++sheetFailures >= 2 && navigator.onLine)
					return location.replace(`?${mode}=${encodeURIComponent(id)}`);
				sheetFailed = { id, mode };
			}
		);
	}

	async function submitSheet(words: string | null) {
		const target = sheetFor;
		const card = target && cardFor(target.id);
		if (!target || !card) return;
		if (target.mode === 'revise') {
			sheetOpen = false;
			if (words)
				onask?.(words, ASK_FOR_CHANGES, { type: 'proposal', id: card.id, label: card.title });
			return;
		}
		await decide(target.id, { action: 'reject', reason: words });
		sheetOpen = false;
	}

	let Card = $state.raw<CardComponent | null>(null);
	let cardFailed = $state(false);
	let cardLoading = false;
	let cardFailures = 0;
	const loadCard = (): Promise<{ default: CardComponent }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/coach/ProposalCard.svelte');

	function fetchCard() {
		if (Card || cardLoading) return;
		cardLoading = true;
		cardFailed = false;
		loadCard().then(
			(module) => {
				cardLoading = false;
				Card = module.default;
			},
			() => {
				cardLoading = false;
				// Chromium keeps a failed module fetch for the document's lifetime: start again.
				if (++cardFailures >= 2 && navigator.onLine) return location.reload();
				cardFailed = true;
			}
		);
	}

	const wantsCards = $derived(
		stored.size > 0 || turns.some((turn) => modeOf(turn) === 'whole' && turn.proposals.length)
	);
	$effect(() => {
		if (wantsCards) fetchCard();
	});

	type HistorySheet = Component<{ request: HistoryRequest | null; onclose?: () => void }>;

	/** The query a reload asks for an exercise's sheet with, after its code failed twice. */
	const REOPEN = 'exercise';
	/** With it, the answer whose 'Where this comes from' row the sheet gives focus back to. */
	const FROM_ANSWER = 'answer';

	/**
	 * Focus the 'Where this comes from' row of answer `answerId`, so a history opened now returns
	 * focus there when it closes (BottomSheet gives it back to what had focus).
	 */
	const focusSourcesRow = (answerId: string | null) => {
		if (answerId) document.getElementById(sourcesRowId(answerId))?.focus({ preventScroll: true });
	};

	let Sheet = $state.raw<HistorySheet | null>(null);
	let opening = $state(false);
	let failed = false;

	// Left out of the server build, which never renders it (UsageButton.svelte), and kept apart
	// from .then(): Vite moves `import(…).then(…)` whole into its preloader.
	const loadSheet = (): Promise<{ default: HistorySheet }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/workout/ExerciseHistorySheet.svelte');

	/**
	 * Opens the history of `exerciseId`, chosen in answer `answerId`'s sources. Resolves to null
	 * once it opens, or once a reload will open it. When its code did not arrive, to the function
	 * that raises the chunk-failed toast, so a caller under a modal sheet can close it first.
	 */
	function openExercise(
		exerciseId: string,
		answerId: string | null = null
	): Promise<(() => void) | null> {
		if (opening) return Promise.resolve(null); // a second tap while its code is on the way
		opening = true;
		return loadSheet().then(
			(module) => {
				opening = false;
				Sheet = module.default;
				void pushState('', { coachExercise: { exerciseId } });
				return null;
			},
			() => {
				opening = false;
				if (failed && navigator.onLine) {
					const from = answerId ? `&${FROM_ANSWER}=${encodeURIComponent(answerId)}` : '';
					location.replace(`?${REOPEN}=${encodeURIComponent(exerciseId)}${from}`);
					return null;
				}
				failed = true;
				return () => raiseExerciseFailed(exerciseId, answerId);
			}
		);
	}

	/** The toast for a history whose code did not arrive: Try again opens it from the answer's row. */
	function raiseExerciseFailed(exerciseId: string, answerId: string | null) {
		toast.show(SCREEN_FAILURE_LABEL.chunk_failed, {
			tone: 'danger',
			duration: 0,
			action: {
				label: 'Try again',
				onclick: () => {
					focusSourcesRow(answerId);
					void openExercise(exerciseId, answerId).then((raise) => raise?.());
				}
			}
		});
	}

	onMount(async () => {
		online = navigator.onLine;
		const asked = page.url.searchParams.get(REOPEN);
		const answer = page.url.searchParams.get(FROM_ANSWER);
		const reject = page.url.searchParams.get('reject');
		const revise = page.url.searchParams.get('revise');
		// A reload keeps an open sheet's state in its history entry, though not in page.state:
		// Back from the next sheet would bring it back. Clear it, and the reload's question.
		if (thread.id && !page.state.coachExercise)
			await replaceState(resolve('/(app)/coach/[[thread]]', { thread: thread.id }), {});
		if (asked) {
			focusSourcesRow(answer);
			void openExercise(asked, answer).then((raise) => raise?.());
		}
		if (reject ?? revise) openSheet((reject ?? revise)!, reject ? 'reject' : 'revise');
	});
</script>

<svelte:window {onscroll} ononline={() => (online = true)} onoffline={() => (online = false)} />

{#snippet proposal(id: string, title: string)}
	{@const card = cardFor(id)}
	{#if Card && card}
		<Card
			{card}
			accepting={pending[id] === 'accept'}
			rejecting={pending[id] === 'reject'}
			failed={id in failures}
			offline={!online}
			onaccept={() => decide(id, { action: 'accept' })}
			onreject={() => openSheet(id, 'reject')}
			onrevise={onask && !live?.running ? () => openSheet(id, 'revise') : undefined}
			onretry={() => failures[id] && decide(id, failures[id])}
		/>
		{#if sheetFailed?.id === id}
			<CoachNotice
				kind="chunk_failed"
				onretry={() => openSheet(id, sheetFailed!.mode)}
				data-testid="decision-sheet-failed"
			/>
		{/if}
	{:else if cardFailed}
		<CoachNotice kind="chunk_failed" onretry={fetchCard} data-testid="proposal-failed" />
	{:else}
		<LoadingRows label="Loading the proposal “{title}”…" rows={2} data-testid="proposal-loading" />
	{/if}
{/snippet}

{#snippet footnotes(blocks: readonly CompletedBlock[] | undefined)}
	{#each blocks ?? [] as block (block.block)}
		<div class="footnote" data-testid="answer-footnote">
			<Icon name="info" size={14} strokeWidth={2} />
			<div><span class="visually-hidden">Coach’s note:</span><RichText nodes={block.ast} /></div>
		</div>
	{/each}
{/snippet}

{#snippet stopped(question: string | null)}
	<!-- What was written stays; one quiet line says why (v2/19c, section 5.4). -->
	<p class="ended quiet" data-testid="answer-ended">
		<span>{STOPPED.line}</span>
		{#if question !== null && onaskagain}
			<button type="button" class="text-link again" onclick={() => onaskagain(question)}
				>{STOPPED.again}</button
			>
		{/if}
	</p>
{/snippet}

{#snippet ended(label: string, question: StoredQuestion | null, threadId = thread.id)}
	<p class="ended">
		<Badge tone="warning" icon="alert" data-testid="answer-ended">{label}</Badge>
		{#if question && live}
			<Button variant="secondary" size="sm" onclick={() => live.retry(question, threadId)}
				>Try again</Button
			>
		{/if}
	</p>
{/snippet}

{#snippet notice(turn: CoachTurn, end: CoachErrorKind)}
	{@const wait = end === 'rate_limited' && turn.retryAt !== null ? turn.retryAt - now : null}
	{@const again = turn === turns.at(-1) && (AGAIN.includes(end) || (wait !== null && wait <= 0))}
	<CoachNotice
		kind={end}
		retry={again}
		onretry={again ? () => live?.again(turn) : undefined}
		data-testid="turn-notice"
	>
		{#if wait !== null}
			<!-- A countdown in a live region would be read out every second. -->
			<p class="wait" aria-hidden="true" data-testid="turn-wait">{waitWords(wait)}</p>
			<p class="visually-hidden">{waitUntilWords(turn.retryAt!)}</p>
		{:else if end === 'unavailable' || end === 'budget'}
			<div class="elsewhere">
				<Button variant="secondary" size="sm" icon="today" href={resolve('/(app)/today')}
					>Today’s workout</Button
				>
				<Button variant="secondary" size="sm" icon="train" href={resolve('/(app)/train')}
					>Train</Button
				>
			</div>
		{/if}
	</CoachNotice>
{/snippet}

<article
	class="thread"
	aria-labelledby="thread-title"
	aria-busy={opening ? 'true' : undefined}
	data-testid="thread"
>
	{#if thread.archived}<ArchivedBanner id={thread.id} />{/if}
	<ol class="messages">
		{#each thread.messages as message (message.id)}
			{#if hidden.has(message.id)}
				<!-- shown by its turn below -->
			{:else if message.from === 'proposal'}
				<li class="coach" data-testid="proposal">
					{@render proposal(message.id, message.card.title)}
					{@render footnotes(runs.footnotes.get(message.id))}
				</li>
			{:else if message.from === 'recorded'}
				<li class="coach" data-testid="recorded">
					<RecordedCard id={message.entryId} label={message.label} runId={message.runId} />
				</li>
			{:else if message.from === 'owner'}
				<li class="owner" data-testid="owner-message">
					<span class="visually-hidden">You:</span>
					<p class="bubble">{message.text}</p>
				</li>
			{:else}
				{@const blocks = runs.answers.get(message.id) ?? message.blocks}
				{#if blocks.length || message.ended}
					<li class="coach" data-testid="coach-message">
						<span class="visually-hidden">Coach:</span>
						<AnswerBlocks {blocks} onopenexercise={openExercise} sourcesId={message.id} />
						{#if practice && blocks.length}
							<p class="practice" data-testid="mock-answer">{MOCK_ANSWER}</p>
						{/if}
						{#if message.ended === MESSAGE_STATUS_LABEL.stopped}
							{@render stopped(message === lastShown ? stoppedQuestion : null)}
						{:else if message.ended}
							{@render ended(message.ended, message === lastShown ? retryable : null)}
						{/if}
					</li>
				{/if}
			{/if}
		{/each}
		{#each turns as turn (turn)}
			{@const mode = modeOf(turn)}
			{@const end = turn.settled && !turn.answered && turn.error}
			{@const asked = turn.proposals.length
				? proposalAnswer(
						turn.blocks,
						turn.proposals.map((p) => p.kind)
					)
				: null}
			{#if mode === 'whole' && !turn.retry}
				<li class="owner" data-testid="owner-message">
					<span class="visually-hidden">You:</span>
					<p class="bubble">{turn.request.text}</p>
				</li>
			{/if}
			{#if mode}
				<li
					class="coach"
					aria-busy={turn.settled ? undefined : 'true'}
					data-testid={mode === 'whole' ? 'live-answer' : 'live-ended'}
				>
					<span class="visually-hidden">Coach:</span>
					{#if mode === 'whole'}
						{@const blocks = asked?.blocks ?? turn.blocks}
						<!-- A proposal's note or pitch, on its way to a footnote or left out, is not drafted. -->
						{@const drafts = asked
							? turn.drafts.filter(
									(d) =>
										d.kind !== 'note' &&
										!(d.kind === 'recommendation' && pitchFolded(turn.proposals.map((p) => p.kind)))
								)
							: turn.drafts}
						<!-- Where the first words go: it gives way to them (section 5.2). -->
						<StepLine
							running={turn.running}
							steps={turn.chips}
							answering={drafts.length > 0 || blocks.length > 0}
						/>
						{#if blocks.length || drafts.length}
							<!-- The drafts inside it: its sources row and the line under it come after them. -->
							<AnswerBlocks
								{blocks}
								{drafts}
								onopenexercise={openExercise}
								sourcesId={turn.answerMessageId}
							/>
							{#if practice && blocks.length}
								<p class="practice" data-testid="mock-answer">{MOCK_ANSWER}</p>
							{/if}
						{/if}
						<LiveAnnouncer
							blocks={asked
								? turn.blocks.filter((b) => blocks.includes(b) || asked.footnotes.includes(b))
								: turn.blocks}
							complete={turn.answered}
						/>
						{#each turn.proposals as each (each.id)}
							<div data-testid="proposal">{@render proposal(each.id, each.title)}</div>
						{/each}
						{@render footnotes(asked?.footnotes)}
						{#each turn.recorded as each (weighInKey(each.id, each.runId))}
							<div data-testid="recorded">
								<RecordedCard id={each.id} label={each.label} runId={each.runId} />
							</div>
						{/each}
					{/if}
					{#if end === 'cancelled'}
						{@render stopped(turn === turns.at(-1) ? turn.request.text : null)}
					{:else if end && QUIET.includes(end)}
						{@render ended(
							COACH_ERROR_KIND_LABEL[end],
							turn === turns.at(-1) && turn.threadId && end === 'interrupted'
								? { clientMessageId: turn.request.clientMessageId, text: turn.request.text }
								: null,
							turn.threadId ?? undefined
						)}
					{:else if end}
						{@render notice(turn, end)}
					{/if}
				</li>
			{/if}
		{/each}
	</ol>
	<p class="visually-hidden" role="status">{opening ? 'Opening its history…' : ''}</p>
</article>

{#if Sheet}
	<Sheet request={page.state.coachExercise ?? null} onclose={() => history.back()} />
{/if}

{#if DecisionSheetCode && sheetFor}
	<DecisionSheetCode
		bind:open={sheetOpen}
		mode={sheetFor.mode}
		title={cardFor(sheetFor.id)?.title ?? ''}
		pending={pending[sheetFor.id] === 'reject'}
		onsubmit={submitSheet}
	/>
{/if}

<style>
	/* The column's free height is the space above the conversation, so it sits at the foot. */
	.thread {
		display: flex;
		flex: 1 0 auto;
		flex-direction: column;
		gap: var(--space-4);
	}

	/* The sheet's code on its way after a tap. */
	.thread[aria-busy='true'] {
		cursor: progress;
	}

	.messages {
		display: flex;
		flex-direction: column;
		gap: var(--space-9);
		margin: auto 0 0;
		padding: 0;
		list-style: none;
	}

	.owner {
		display: flex;
		justify-content: flex-end;
	}

	/* Your words in a bubble (v2/19b, section 4.2): no border, one corner shape, 270 px wide. */
	.bubble {
		max-width: 16.875rem; /* 270, Paper */
		padding: var(--space-3-5) var(--space-4-5);
		border-radius: var(--radius-lg);
		background: var(--color-surface-2);
		color: var(--color-text);
		font: var(--type-body);
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}

	.coach {
		display: grid;
		gap: var(--space-2);
	}

	/* From 1024 px the bubble is 400 px and the coach's words 500 px at most (section 9.1). */
	@media (width >= 64rem) {
		.bubble {
			max-width: 25rem; /* 400, board 14 */
		}

		.coach > :global(.answer) {
			max-width: 31.25rem; /* 500, board 14 */
		}
	}

	/* The line under an answer the practice (mock) coach wrote (section 3.7). */
	.practice {
		margin-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* A note the proposal card makes no room for: small, quiet, under the card. */
	.footnote {
		display: flex;
		gap: var(--space-1-5);
		align-items: flex-start;
		color: var(--color-text-secondary);
		font-size: var(--text-sm);
		line-height: var(--leading-snug);
		overflow-wrap: anywhere;
	}

	.footnote :global(svg) {
		flex: none;
		margin-top: 0.2em;
	}

	.ended {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		justify-self: start;
	}

	/* A stopped answer: one tertiary line 16 px under its words, Ask again at its end. */
	.ended.quiet {
		justify-content: space-between;
		gap: var(--space-3);
		justify-self: stretch;
		margin-top: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* A 44 px hit area through ::after, the line's height unchanged. */
	.again {
		position: relative;
	}

	.again::after {
		content: '';
		position: absolute;
		top: 50%;
		right: -0.5rem;
		left: -0.5rem;
		height: var(--touch-target);
		transform: translateY(-50%);
	}

	.wait {
		font-variant-numeric: tabular-nums;
	}

	.elsewhere {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		margin-top: var(--space-2);
	}
</style>
