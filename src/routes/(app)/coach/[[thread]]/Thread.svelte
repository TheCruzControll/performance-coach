<!--
  @component
  One conversation, in the order it was asked: the owner's messages in a bubble, the coach's
  answers through AnswerBlocks as plain text (each block opens with its kind word; 'Where this
  comes from' opens its sources in SourcesSheet), and an answer that did not complete followed by
  how it ended, said once, in its shape (CoachNotice, v2/19d): a stopped one says 'You stopped
  this answer' with 'Ask again', which puts the question back in the composer (`onaskagain`) and
  sends nothing; an interrupted or failed one is a red line with what to do next.
  An exercise source opens M4's exercise history sheet by exercise id alone, shallow-routed
  (pushState) so Back closes it; a reload shows the conversation without it. Its code is fetched
  on the first tap, so the conversation's chunk ships without it, and the thread is busy until it
  arrives. A failed fetch is the chunk-failed toast with Try again, raised once the sources sheet
  has closed (a toast under it could not be pressed); Try again puts focus on the answer's 'Where
  this comes from' row first, so closing the history returns there. Failing again while online
  reloads the conversation asking for the sheet (`?exercise=`, with the answer it came from,
  `&answer=`), which opens once its code arrives, as Chromium keeps a failed module fetch for the
  document's lifetime.
  The turns asked here (`live`, client/coach/turn.svelte.ts) sit among the stored messages in the
  order they were asked (thread-order.ts): the owner's words at once, one quiet step line
  ('Thinking…', then the newest step, StepLine), each block's words as they arrive in the answer's
  own type, then the checked block in their place. A shown answer stays as it streamed (its stored
  copy is not drawn twice); a turn that ended otherwise gives way to what the server stored, and
  keeps only how it ended when nothing was stored, or when what was stored is a partial: right
  under that partial, which then says no ending of its own (the turn knows more: 'The answer took
  too long' for a partial stored as failed), and announced once, as it keeps its place when the
  stored messages arrive. An ending drawn from what was stored is history, read in place and not
  announced. Only the newest question's ending offers its action. An interrupted or failed last
  answer offers Try again, which asks the same question again under its own id.
  A turn that ended on an error says so in its shape (coach-notices.ts), in place of an answer or
  below the partial it stored: busy, timed out, a failure on the coach's side or no connection
  offer Try again, which asks the same question again under the same id, in the turn's place, so
  the conversation keeps one copy of it; a rate limit says when it can be asked again (the
  composer counts down) and then offers Try again; an unavailable coach or the daily limit leads
  to Today's workout and The week, which keep working. An archived conversation is read-only: the page
  draws no composer, and its foot (ArchivedFoot) says when it was archived and brings it back. While an answer streams the page follows it down,
  unless the owner has scrolled up.
  A proposal shows as a card after the answer of the run that made it (a turn's, once the stored
  proposal is read), whether that answer completed or was cut short. Such an answer says things
  once (proposal-thread.ts): its plain recommendation, a program adjustment card's pitch, is left
  out, its plain notes are footnotes under the card, and the conversation is titled by its newest
  proposal not declined. The card (v2/19f) is the coach's sentence, its rows and one Accept: only
  the newest open proposal's Accept is amber, every older open one's quiet. Its code loads with
  the first card, a quiet line ('Opening the proposal “…”') in its place meanwhile; a failed fetch
  is the chunk-failed failure with Try again, and failing again while online reloads the
  conversation. Accept goes by id; the card then shows the proposal as the server answered
  (applied as version N, or superseded). Not now opens RejectSheet, loaded on the first tap: Keep
  my plan rejects it by id with the owner's words as its reason, and Ask for a new version asks the
  coach (`onask`, only while it can answer and no answer runs) in a turn about the proposal, whose
  revision replaces it. A decision that failed on the way (a server failure, no connection) says
  'That didn’t save' on its card, whose Try again sends the same decision again. While offline no
  card can be decided. RejectSheet failing to load is the chunk-failed failure with Try again;
  failing again while online reloads the conversation asking for the sheet (`?reject=<id>`, or
  `?revise=<id>` with the words it was opening with carried again). Arriving with `?reject=<id>`
  or `?revise=<id>` (a proposal's page, with the words typed there) opens Not now for that
  proposal; the words wait with a sheet whose code failed, for that proposal only.
  At a desk (v2/19g, spec 9.2) each proposal is one row in the conversation (the card's own, CSS
  switched from 1024 px), which opens it in the panel beside it (ProposalPanel, loaded with the
  card's code), never by itself. The panel reads the same decisions as the card, from here, so a
  window resized across 1024 px with it open, or with a decision on its way, keeps them and sends
  nothing twice; its Accept is amber by the same rule as the card's. While the panel is up (until
  it has closed) the conversation is inert under it, and its copy of the proposal knows it
  (`panelShows`): the panel says what happens and moves focus. Not now opens over it; its sheet's
  code failing is said in the panel while the panel is up showing that proposal, else under the
  proposal in the conversation, once, where it was raised. Ask for a new version closes the panel
  with Not now, so the coach drafts in the conversation with nothing over it.
  A rate limit's Try again shows when the page's clock (`now`) passes its wait, the same tick the
  composer opens. The newest question's reply tells the page when it is in place (`onreply`).
-->
<script lang="ts">
	import { onMount, type Component, type Snippet } from 'svelte';
	import { pushState, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import {
		decideProposal,
		reopenSheet,
		takeReviseWords,
		type Decision
	} from '#lib/client/coach/proposals.ts';
	import type { CoachTurn, CoachTurns, StoredQuestion } from '#lib/client/coach/turn.svelte.ts';
	import type { TurnRef } from '#lib/client/coach/stream.ts';
	import type { HistoryRequest } from '#lib/client/workout/exercise-history.ts';
	import { ASK_FOR_CHANGES, type ProposalCardView } from '#lib/domain/coach/cards.ts';
	import { weighInKey } from '#lib/domain/coach/recorded.ts';
	import {
		MESSAGE_STATUS_LABEL,
		type CoachErrorKind,
		type CompletedBlock
	} from '#lib/domain/coach/index.ts';
	import AnswerBlocks, { sourcesRowId } from '#lib/ui/coach/AnswerBlocks.svelte';
	import CoachNotice from '#lib/ui/coach/CoachNotice.svelte';
	import LiveAnnouncer from '#lib/ui/coach/LiveAnnouncer.svelte';
	import RecordedCard from '#lib/ui/coach/RecordedCard.svelte';
	import RichText from '#lib/ui/coach/RichText.svelte';
	import StepLine from '#lib/ui/coach/StepLine.svelte';
	import {
		COACH_NOTICES,
		MOCK_ANSWER,
		SCREEN_FAILURE_LABEL,
		waitUntilWords
	} from '#lib/ui/coach/coach-notices.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import ArchivedFoot from './ArchivedFoot.svelte';
	import type { ThreadView } from './coach.server';
	import { outcomeTitle, pitchFolded, proposalAnswer, proposalRuns } from './proposal-thread.ts';
	import { conversation, newestOpen, proposalsOf, type Entry } from './thread-order.ts';
	import type { ShownMessage } from './words.ts';

	interface Props {
		/** None while a new conversation's first answer streams, before its page opens. */
		thread?: ThreadView;
		/** The screen's turns; null until the stream client has loaded. */
		live?: CoachTurns | null;
		/**
		 * Ask the coach in this conversation, from `from` and about `ref` ('Ask for changes'). Absent
		 * while the coach cannot answer (switched off, an archived conversation, the daily limit or a
		 * rate limit's wait): Not now's Ask for a new version waits.
		 */
		onask?: (text: string, from: string, ref: TurnRef) => void;
		/**
		 * The conversation's name, as its top line shows it: the owner's own name (`thread.named`),
		 * else the newest proposal's that was not declined, else the title it was given. Written
		 * here; the page reads it.
		 */
		title?: string;
		/** A test build's provider is the mock: each answer it wrote says so (v2/19b, section 3.7). */
		practice?: boolean;
		/** Ask again under a stopped answer: its question goes back in the composer, unsent. */
		onaskagain?: (text: string) => void;
		/**
		 * The page's clock (epoch milliseconds), a second at a time while a rate limit waits: the
		 * composer reads the same one, so the reply's Try again and the open composer arrive
		 * together. When absent, the time it rendered.
		 */
		now?: number;
		/**
		 * The coach's reply that ends the newest question (Shape R: the daily limit, a rate limit,
		 * offline…) is in the page, as `reply`, however late this conversation's code arrived: the
		 * page moves focus to it when it shut the composer.
		 */
		onreply?: (turn: CoachTurn, reply: HTMLElement) => void;
	}

	const NEW: ThreadView = {
		id: '',
		title: 'New conversation',
		archived: false,
		archivedOn: null,
		named: false,
		messages: []
	};
	// No fallback: the page binds it, and a bound prop with a fallback that starts undefined throws
	// props_invalid_value. Thread only writes it ($effect.pre below), so the page's fallback shows.
	let {
		thread = NEW,
		live = null,
		onask,
		title = $bindable(),
		practice = false,
		onaskagain,
		now = Date.now(),
		onreply
	}: Props = $props();

	const turns = $derived(live?.visible ?? []);

	/**
	 * The stored messages and this visit's turns as they read (thread-order.ts): how each turn
	 * shows, what it hides, the order they were asked in, the stored partials whose ending a turn
	 * says instead, and the one ending that may act, the newest question's.
	 */
	const order = $derived(conversation(thread.messages, turns));
	const modeOf = (turn: CoachTurn) => order.modes.get(turn) ?? null;
	const hidden = $derived(order.hidden);
	const entryKey = (entry: Entry<CoachTurn>) => ('turn' in entry ? entry.turn : entry.message.id);
	/** This turn's ending is the newest question's: it offers its action. */
	const acts = (turn: CoachTurn) =>
		order.acting !== null && 'turn' in order.acting && order.acting.turn === turn;

	/**
	 * The question behind the stored answer whose ending acts: the last owner message. Ask again
	 * puts its words back in the composer; Retry asks it again under its own id.
	 */
	const lastQuestion = $derived.by((): StoredQuestion | null => {
		const owner = thread.messages.findLast((m) => m.from === 'owner');
		return owner?.from === 'owner' && owner.clientId
			? { clientMessageId: owner.clientId, text: owner.text }
			: null;
	});
	const stoppedText = $derived.by((): string | null => {
		const owner = thread.messages.findLast((m) => m.from === 'owner');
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

	/** What a decision on a proposal holds, for its card and its panel alike. */
	interface Decisions {
		card: ProposalCardView;
		onaccept?: () => void;
		onreject?: () => void;
		accepting?: boolean;
		rejecting?: boolean;
		failed?: boolean;
		failedAccept?: boolean;
		onretry?: () => void;
		offline?: boolean;
	}
	type CardComponent = Component<
		Decisions & { primary?: boolean; onopen?: () => void; panelShows?: 'this' | 'another' }
	>;
	type PanelComponent = Component<
		Decisions & { open: boolean; primary?: boolean; onclosed?: () => void; children?: Snippet }
	>;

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
		outcomeTitle(
			thread.title,
			[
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
			],
			thread.named
		)
	);
	$effect.pre(() => {
		title = outcome;
	});

	/**
	 * The newest open proposal in view, whose Accept is the screen's one amber button (spec 7.2,
	 * D15): when it is decided, the next newest open one takes it.
	 */
	const amber = $derived(newestOpen(order.entries.flatMap(proposalsOf).map(cardFor)));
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

	// ---- Not now: keep the plan, or ask for a new version ------------------------------------

	type DecisionSheet = Component<{
		open: boolean;
		pending?: boolean;
		words?: string;
		onreject: (words: string | null) => void;
		onrevise?: (words: string) => void;
		revisable?: boolean;
		onclosed?: () => void;
	}>;

	let DecisionSheetCode = $state.raw<DecisionSheet | null>(null);
	/** The proposal the sheet is open for, and the words it opens with (carried from its page). */
	let sheetFor = $state.raw<{ id: string; words: string } | null>(null);
	let sheetOpen = $state(false);
	/**
	 * The card whose sheet failed to load, offered again by Try again, with the words it was to
	 * open with: words carried from the proposal's page wait here until the sheet has them. `live`
	 * until its notice moves between the conversation and the desk's panel: said where it was
	 * raised, and not again where it moves to.
	 */
	let sheetFailed = $state.raw<{ id: string; words: string; live: boolean } | null>(null);
	let sheetFailures = 0;
	let sheetLoading = false;
	const loadDecisionSheet = (): Promise<{ default: DecisionSheet }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/coach/RejectSheet.svelte');

	/**
	 * Opens Not now for proposal `id`, with `carried` (the words typed on its page) in its field.
	 * Opened again after its code failed to load, it keeps the words that were waiting for it, for
	 * that proposal only; failing again while online reloads with them carried again.
	 */
	function openSheet(id: string, carried?: string) {
		if (sheetLoading) return;
		const words = carried ?? (sheetFailed?.id === id ? sheetFailed.words : '');
		sheetFailed = null;
		if (DecisionSheetCode) {
			sheetFor = { id, words };
			sheetOpen = true;
			return;
		}
		sheetLoading = true;
		loadDecisionSheet().then(
			(module) => {
				sheetLoading = false;
				DecisionSheetCode = module.default;
				sheetFor = { id, words };
				sheetOpen = true;
			},
			() => {
				sheetLoading = false;
				// Chromium keeps a failed module fetch for the document's lifetime: start again.
				if (++sheetFailures >= 2 && navigator.onLine)
					return location.replace(reopenSheet(id, words));
				sheetFailed = { id, words, live: true };
			}
		);
	}

	/** Keep my plan: the rejection goes by id, with the owner's words as its reason. */
	async function keepPlan(words: string | null) {
		const target = sheetFor;
		if (!target || !cardFor(target.id)) return;
		await decide(target.id, { action: 'reject', reason: words });
		sheetOpen = false;
	}

	/** Ask for a new version was sent from the desk's panel: it closes once Not now's dialog has. */
	let closePanel = false;

	/**
	 * Ask for a new version: the coach drafts a revision of the proposal from the owner's words, in
	 * the conversation. Sent from the desk's panel, the panel closes after Not now's dialog, so
	 * nothing covers the answer, the composer or the revision's row, and focus goes back through
	 * the panel's Not now to the proposal's row, as below 1024 px it goes back to the card's Not now.
	 */
	function askNewVersion(words: string) {
		const card = sheetFor && cardFor(sheetFor.id);
		if (!card || !onask || live?.running) return;
		closePanel = panelOpen && panelFor === card.id;
		sheetOpen = false;
		onask(words, ASK_FOR_CHANGES, { type: 'proposal', id: card.id, label: card.title });
	}

	/** Not now's dialog has closed, focus back on what opened it: the panel follows it if asked. */
	function sheetClosed() {
		if (!closePanel) return;
		closePanel = false;
		panelOpen = false;
	}

	let Card = $state.raw<CardComponent | null>(null);
	/** The desk's panel (v2/19g): its code comes with the card's, so a row opens it at once. */
	let Panel = $state.raw<PanelComponent | null>(null);
	let cardFailed = $state(false);
	let cardLoading = false;
	let cardFailures = 0;
	const loadCard = (): Promise<{ default: CardComponent }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/coach/ProposalCard.svelte');
	const loadPanel = (): Promise<{ default: PanelComponent }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/coach/ProposalPanel.svelte');

	function fetchCard() {
		if (Card || cardLoading) return;
		cardLoading = true;
		cardFailed = false;
		Promise.all([loadCard(), loadPanel()]).then(
			([card, panel]) => {
				cardLoading = false;
				Panel = panel.default;
				Card = card.default;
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

	/**
	 * What proposal `id`'s card and its panel both show and send: one source for both, so the
	 * width the window has, or a change of it, decides nothing.
	 */
	const decisionsOf = (id: string, card: ProposalCardView) => ({
		card,
		accepting: pending[id] === 'accept',
		rejecting: pending[id] === 'reject',
		failed: id in failures,
		failedAccept: failures[id]?.action === 'accept',
		offline: !online,
		onaccept: () => decide(id, { action: 'accept' }),
		onreject: () => openSheet(id),
		onretry: () => failures[id] && decide(id, failures[id])
	});

	// ---- At a desk: the open proposal beside the conversation (v2/19g, spec 9.2) -------------

	/** The proposal the panel shows, kept once it closes so it leaves with its content. */
	let panelFor = $state.raw<string | null>(null);
	let panelOpen = $state(false);
	/**
	 * The panel is up over the conversation, from its opening until it has closed (BottomSheet's
	 * `onclosed`, after it slides out): the conversation is inert under it all that time.
	 */
	let panelUp = $state(false);

	/** Not now's failed code moves with its proposal: said where it was raised, not again. */
	const quieten = (id: string | null) => {
		if (sheetFailed && sheetFailed.id === id) sheetFailed = { ...sheetFailed, live: false };
	};

	/** A proposal's row (from 1024 px) opens it in the panel, which takes focus (BottomSheet). */
	function openPanel(id: string) {
		quieten(id);
		panelFor = id;
		panelOpen = true;
		panelUp = true;
	}

	/** The panel has closed, and focus is back on the row that opened it. */
	function panelClosed() {
		quieten(panelFor);
		panelUp = false;
	}

	/** What the panel shows while it is up, as proposal `id`'s card in the conversation reads it. */
	const panelShows = (id: string) =>
		panelUp ? (panelFor === id ? ('this' as const) : ('another' as const)) : undefined;

	/**
	 * Not now's code failing is said where the owner is: in the panel while it is up showing `id`
	 * (closing too, so the two are never drawn at once), else under the proposal in the
	 * conversation.
	 */
	const failedHere = (id: string) => sheetFailed?.id === id && panelShows(id) !== 'this';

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

	// Left out of the server build, which never renders it (ThreadList.svelte), and kept apart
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
		// A reload after the sheet failed to load, or a proposal's page's Ask for a new version with
		// the words typed there: both open Not now.
		if (reject) openSheet(reject);
		else if (revise) openSheet(revise, takeReviseWords(revise));
	});
</script>

<svelte:window {onscroll} ononline={() => (online = true)} onoffline={() => (online = false)} />

{#snippet proposal(id: string, title: string)}
	{@const card = cardFor(id)}
	{#if Card && card}
		<Card
			{...decisionsOf(id, card)}
			primary={id === amber}
			onopen={() => openPanel(id)}
			panelShows={panelShows(id)}
		/>
		{#if failedHere(id)}
			<CoachNotice
				kind="chunk_failed"
				live={sheetFailed?.live}
				onretry={() => openSheet(id)}
				data-testid="decision-sheet-failed"
			/>
		{/if}
	{:else if cardFailed}
		<CoachNotice kind="chunk_failed" onretry={fetchCard} data-testid="proposal-failed" />
	{:else}
		<!-- Where the card will be, until its code arrives: one quiet line, no skeleton. -->
		<p class="opening" role="status" data-testid="proposal-loading">
			Opening the proposal “{title}”
		</p>
	{/if}
{/snippet}

{#snippet footnotes(blocks: readonly CompletedBlock[] | undefined)}
	{#each blocks ?? [] as block (block.block)}
		<div class="footnote" data-testid="answer-footnote">
			<span class="visually-hidden">Coach’s note:</span><RichText nodes={block.ast} />
		</div>
	{/each}
{/snippet}

{#snippet ending(turn: CoachTurn, end: CoachErrorKind)}
	<!-- How a turn of this visit ended, said once; only the newest question's offers its action. -->
	{@const acting = acts(turn)}
	{#if end === 'cancelled'}
		<CoachNotice
			kind="cancelled"
			onretry={acting && onaskagain ? () => onaskagain(turn.request.text) : undefined}
			data-testid="answer-ended"
		/>
	{:else if end === 'interrupted'}
		{@const threadId = turn.threadId}
		<CoachNotice
			kind="interrupted"
			onretry={acting && live && threadId
				? () =>
						live.retry(
							{ clientMessageId: turn.request.clientMessageId, text: turn.request.text },
							threadId
						)
				: undefined}
			data-testid="answer-ended"
		/>
	{:else}
		{@const wait = end === 'rate_limited' && turn.retryAt !== null ? turn.retryAt - now : null}
		{@const again = acting && (COACH_NOTICES[end].retry || (wait !== null && wait <= 0))}
		<CoachNotice
			kind={end}
			retry={again}
			onretry={again ? () => live?.again(turn) : undefined}
			onshown={acting && onreply ? (reply) => onreply?.(turn, reply) : undefined}
			data-testid="turn-notice"
		>
			{#if end === 'rate_limited' && turn.retryAt !== null}
				<!-- The composer counts down (D14); the time it ends is read here, once. -->
				<p class="visually-hidden" data-testid="turn-wait">{waitUntilWords(turn.retryAt)}</p>
			{/if}
		</CoachNotice>
	{/if}
{/snippet}

{#snippet storedItem(message: ShownMessage)}
	{#if message.from === 'proposal'}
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
		{@const acting =
			order.acting !== null && 'answer' in order.acting && order.acting.answer === message.id}
		{#if blocks.length || message.ended}
			<li class="coach" data-testid="coach-message">
				<span class="visually-hidden">Coach:</span>
				<AnswerBlocks {blocks} onopenexercise={openExercise} sourcesId={message.id} />
				{#if practice && blocks.length}
					<p class="practice" data-testid="mock-answer">{MOCK_ANSWER}</p>
				{/if}
				<!-- How a stored answer ended is history: drawn again (read anew, or a Retry in its
				     place) it is not announced again. -->
				{#if order.endedAt.has(message.id)}
					<!-- A turn of this visit says how it ended, right under it (it knows more). -->
				{:else if message.ended === MESSAGE_STATUS_LABEL.stopped}
					<CoachNotice
						kind="cancelled"
						live={false}
						onretry={acting && stoppedText !== null && onaskagain
							? () => onaskagain(stoppedText)
							: undefined}
						data-testid="answer-ended"
					/>
				{:else if message.ended}
					<!-- Stored as interrupted, or as failed (the coach's side). -->
					<CoachNotice
						kind={message.ended === MESSAGE_STATUS_LABEL.interrupted ? 'interrupted' : 'provider'}
						live={false}
						onretry={acting && message.retryable && lastQuestion && live
							? () => live.retry(lastQuestion, thread.id)
							: undefined}
						data-testid="answer-ended"
					/>
				{/if}
			</li>
		{/if}
	{/if}
{/snippet}

{#snippet turnItems(turn: CoachTurn, mode: 'whole' | 'ended', under: boolean)}
	{@const end = turn.settled && !turn.answered ? turn.error : null}
	{@const made = turn.proposals.length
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
	<li
		class="coach"
		class:under
		aria-busy={turn.settled ? undefined : 'true'}
		data-testid={mode === 'whole' ? 'live-answer' : 'live-ended'}
	>
		<span class="visually-hidden">Coach:</span>
		{#if mode === 'whole'}
			{@const blocks = made?.blocks ?? turn.blocks}
			<!-- A proposal's note or pitch, on its way to a footnote or left out, is not drafted. -->
			{@const drafts = made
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
				blocks={made
					? turn.blocks.filter((b) => blocks.includes(b) || made.footnotes.includes(b))
					: turn.blocks}
				complete={turn.answered}
			/>
			{#each turn.proposals as each (each.id)}
				<div data-testid="proposal">{@render proposal(each.id, each.title)}</div>
			{/each}
			{@render footnotes(made?.footnotes)}
			{#each turn.recorded as each (weighInKey(each.id, each.runId))}
				<div data-testid="recorded">
					<RecordedCard id={each.id} label={each.label} runId={each.runId} />
				</div>
			{/each}
		{/if}
		{#if end}{@render ending(turn, end)}{/if}
	</li>
{/snippet}

<article
	class="thread"
	aria-labelledby="thread-title"
	aria-busy={opening ? 'true' : undefined}
	data-testid="thread"
>
	<ol class="messages">
		<!-- In the order they were asked: this visit's turns among the stored messages. -->
		{#each order.entries as entry (entryKey(entry))}
			{#if 'turn' in entry}
				{@render turnItems(entry.turn, entry.mode, entry.ends !== undefined)}
			{:else}
				{@render storedItem(entry.message)}
			{/if}
		{/each}
	</ol>
	<p class="visually-hidden" role="status">{opening ? 'Opening its history…' : ''}</p>
</article>

<!-- An archived conversation is read-only: the page draws no composer, and its foot, here, in the
     column after the conversation, says when it was archived and brings it back. -->
{#if thread.archived}
	{#key thread.id}
		<ArchivedFoot id={thread.id} archivedOn={thread.archivedOn} />
	{/key}
{/if}

{#if Sheet}
	<Sheet request={page.state.coachExercise ?? null} onclose={() => history.back()} />
{/if}

<!-- Before Not now's sheet, which opens over it: the last open dialog is the one on top
     (sheet-alert.ts). -->
{#if Panel && panelFor}
	{@const card = cardFor(panelFor)}
	{#if card}
		{@const id = panelFor}
		<Panel
			bind:open={panelOpen}
			{...decisionsOf(id, card)}
			primary={id === amber}
			onclosed={panelClosed}
		>
			{#if sheetFailed?.id === id}
				<CoachNotice
					kind="chunk_failed"
					live={sheetFailed?.live}
					onretry={() => openSheet(id)}
					data-testid="decision-sheet-failed"
				/>
			{/if}
		</Panel>
	{/if}
{/if}

{#if DecisionSheetCode && sheetFor}
	<DecisionSheetCode
		bind:open={sheetOpen}
		pending={pending[sheetFor.id] === 'reject'}
		words={sheetFor.words}
		onreject={keepPlan}
		onrevise={askNewVersion}
		revisable={Boolean(onask) && !live?.running}
		onclosed={sheetClosed}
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

	/* A note the proposal card makes no room for: one quiet line under the card (spec 7.6). */
	.footnote {
		padding-top: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		overflow-wrap: anywhere;
	}

	/* The card's code on its way: one quiet line where it will be. */
	.opening {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* How an answer ended sits 16 px under the words it ends (section 5.4). */
	.coach > :global(.answer) ~ :global(.ending) {
		margin-top: var(--space-2);
	}

	/* A turn's ending for the stored answer just above it: 16 px under its words, not a message's
	   36 px away. */
	.coach.under {
		margin-top: calc(var(--space-4) - var(--space-9));
	}
</style>
