<script lang="ts">
	import { onMount, untrack, type Component } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import type { TurnRef } from '#lib/client/coach/stream.ts';
	import type { CoachTurn, CoachTurns } from '#lib/client/coach/turn.svelte.ts';
	import { keepUnsent, takeUnsent } from '#lib/client/coach/unsent.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import CoachNotice from '#lib/ui/coach/CoachNotice.svelte';
	import Composer from '#lib/ui/coach/Composer.svelte';
	import {
		COACH_NOTICES,
		CONVERSATION_FAILED,
		composerHeld,
		composerHold,
		composerPlaceholder,
		openingWords,
		waitUntilOf
	} from '#lib/ui/coach/coach-notices.ts';
	import ServedInPlace from '../../today/panels/ServedInPlace.svelte';
	import ServedMarkup from '../../today/panels/ServedMarkup.svelte';
	import ContextChip from './ContextChip.svelte';
	import Suggestions from './Suggestions.svelte';
	import TopLine from './TopLine.svelte';
	import { outcomeTitle } from './proposal-thread.ts';
	import { importThread } from './thread-code';
	import type { PageData, PageProps } from './$types';

	let { data }: PageProps = $props();

	const ROUTE = '/(app)/coach/[[thread]]';

	const ready = $derived(data.failed ? null : data);

	/**
	 * Why the coach cannot answer, as the statement the screen says in its place (section 3.5):
	 * not launched and switched off have their own words, every other reason the unavailable one.
	 * The composer stays disabled for the first two and the misconfigured ones still answer.
	 */
	const unavailable = $derived.by(() => {
		if (data.coach.status === 'ready') return null;
		const { reason } = data.coach;
		if (reason === 'not_launched') return COACH_NOTICES.not_launched;
		if (reason === 'disabled') return COACH_NOTICES.disabled;
		return COACH_NOTICES.unavailable;
	});

	let retrying = $state(false);
	async function retry() {
		retrying = true;
		await invalidateAll();
		retrying = false;
	}

	// ---- Asking ----------------------------------------------------------------------------

	/**
	 * The stream client (client/coach/turn.svelte.ts and stream.ts) loads on demand, on idle or
	 * with the first send, never in the initial JavaScript. An entry point's question waits in the
	 * composer; the page opens fresh with each.
	 */
	// svelte-ignore state_referenced_locally
	let draft = $state.raw(data.prefill?.text ?? '');
	let live = $state.raw<CoachTurns | null>(null);
	let loading: Promise<CoachTurns> | undefined;
	// A failed import is forgotten, so the next Send imports again.
	const loadLive = () =>
		(loading ??= (import.meta.env.SSR ? never() : import('#lib/client/coach/turn.svelte.ts')).then(
			(module) => (live = module.coachTurns),
			(error: unknown) => {
				loading = undefined;
				throw error;
			}
		));
	// A misconfigured coach still answers lookups (askable); an archived conversation is
	// read-only until brought back (Thread's foot, ArchivedFoot, stands where the composer would be).
	const canAsk = $derived(data.askable && !ready?.thread?.archived);

	/**
	 * How the conversation's last turn left the composer (v2/19d, section 5.5): after the daily
	 * limit it is shut with 'Back tomorrow' (D13); while a rate limit waits it is shut and its
	 * placeholder counts down, once a second, to the end of the wait (D14). Offline it stays open
	 * and says so (D12): a question asked then ends on the offline reply, with Try again.
	 * The conversation reads the same clock (Thread's `now`), so the reply's Try again shows on the
	 * tick the composer opens.
	 */
	const last = $derived(live?.visible.at(-1));
	const waitUntil = $derived(waitUntilOf(last));
	let now = $state(Date.now());
	$effect(() => {
		const until = waitUntil;
		// Set first, so a wait that has already ended is read against the time it is now.
		const at = Date.now();
		now = at;
		if (until <= at) return;
		const second = setInterval(() => {
			now = Date.now();
			if (now >= until) clearInterval(second);
		}, 1000);
		return () => clearInterval(second);
	});
	/**
	 * navigator.onLine and its events, read here rather than through client/connectivity, as the
	 * review list reads them (ReviewList.svelte): sharing that module with the shell would split it
	 * into a chunk of its own on every route.
	 */
	let online = $state(true);
	const hold = $derived(composerHold(last, now, online));
	const held = $derived(composerHeld(hold));
	/** Why the composer cannot send, or what asking now meets, in its placeholder (section 6). */
	const placeholder = $derived(
		composerPlaceholder(
			data.coach.status === 'ready' ? null : data.coach.reason,
			Boolean(ready?.thread?.archived),
			hold
		)
	);

	/**
	 * The stream client failing to load on a Send is the chunk-failed notice, whose Retry sends
	 * again; failing again while online reloads the page with the question kept in the composer
	 * (sessionStorage, unsent.ts, which loses it rather than throw where storage is blocked), as
	 * Chromium keeps a failed module fetch for the document's lifetime.
	 */
	let liveFailed = $state.raw<string | null>(null);
	let liveFailures = 0;
	let starting = $state(false);
	let entered: PageData['prefill'] | undefined;
	async function send(text: string) {
		if (starting) return; // a second press while the client loads
		starting = true;
		const turns = await loadLive().catch(() => null);
		starting = false;
		if (!turns) {
			if (++liveFailures >= 2 && navigator.onLine) {
				keepUnsent(text);
				return location.reload();
			}
			liveFailed = text;
			return;
		}
		liveFailed = null;
		draft = '';
		// An entry (where Coach was opened from, and about what) goes with its first question.
		const entry = data.prefill === entered ? null : data.prefill;
		entered = data.prefill;
		void turns.send(text, entry?.from, entry?.ref ?? null);
	}

	/**
	 * A turn about something on screen: 'Ask for changes' sends the proposal it revises. Thread is
	 * given it only while the coach can answer: not while the daily limit or a rate limit's wait
	 * holds the composer (spec 7.4), when Not now's Ask for a new version waits too.
	 */
	async function ask(text: string, from: string, ref: TurnRef) {
		const turns = await loadLive().catch(() => null);
		void turns?.send(text, from, ref);
	}

	onMount(() => {
		online = navigator.onLine;
		const kept = takeUnsent();
		if (kept && !draft) draft = kept;
		if (canAsk) (window.requestIdleCallback ?? setTimeout)(() => loadLive().catch(() => {}));
		return () => live?.leave();
	});

	/**
	 * Opening a conversation, or going back to the list: the screen is busy until it renders. Not
	 * while an answer streams: a new conversation's page opens under it.
	 */
	const switching = $derived(
		!live?.running &&
			navigating.to?.route.id === ROUTE &&
			navigating.to.url.pathname !== page.url.pathname
	);
	/** Only a conversation's opening says so (going back to the greeting shows it when it arrives). */
	const opening = $derived(switching && Boolean(navigating.to?.params?.thread));

	// ---- The conversation's code -------------------------------------------------------------

	/**
	 * A conversation's code (its answer blocks, their words and dates) loads on demand, in the
	 * browser only, so the screen's initial JavaScript stays within budget (docs/performance.md).
	 * It starts with the navigation that opens one, alongside its data; until it arrives the
	 * conversation shows one quiet line, and a failed import offers Retry, which imports again. On
	 * the page the server rendered, the conversation is its static markup instead (thread-code.ts,
	 * +page.ts), kept as sent and inert until the live conversation takes its place.
	 */
	const never = () => new Promise<never>(() => {});
	const wantsThread = $derived(Boolean(page.params.thread) || switching || live?.asking);
	let threadAttempt = $state(0);
	const threadCode = $derived.by(() => {
		void threadAttempt;
		if (!wantsThread) return null;
		return import.meta.env.SSR ? never() : importThread();
	});
	/** The markup on the server; in the browser, the same element kept as sent (no props). */
	const Served: Component<{ markup: string }> = import.meta.env.SSR
		? ServedMarkup
		: (ServedInPlace as Component<{ markup: string }>);
	/** The server's conversation, until the first import of its code settles. */
	const served = $derived(threadAttempt === 0 ? data.served : undefined);

	// ---- The name in the top line -----------------------------------------------------------

	/**
	 * The conversation's name as its Thread computes it (its newest proposal not declined) once
	 * its code runs: Thread writes it here (bind:title). It is forgotten whenever the code is asked
	 * for again, since a Thread that unmounts then no longer owns the name.
	 */
	let threadName = $state<string | undefined>(undefined);
	$effect.pre(() => {
		void threadCode;
		threadName = undefined;
	});

	/** Until Thread runs (and on the server), the name of the stored conversation. */
	const storedName = $derived(
		ready?.thread
			? outcomeTitle(
					ready.thread.title,
					ready.thread.messages.flatMap((m) => (m.from === 'proposal' ? [m.card] : [])),
					ready.thread.named
				)
			: undefined
	);
	/** The top line's name: 'Coach' on the greeting, and while another conversation opens. */
	const name = $derived.by(() => {
		if (switching) return 'Coach';
		if (page.params.thread) return threadName ?? storedName ?? 'Coach';
		return live?.asking ? (threadName ?? 'New conversation') : 'Coach';
	});

	/**
	 * The stored conversation the top line belongs to: History's link leads back to it, and its name
	 * opens Manage while it is open (an archived one is read-only), not while another opens and not
	 * while a new conversation's first answer still streams (its page opened under it, at once).
	 */
	const threadId = $derived(page.params.thread && !switching ? ready?.thread?.id : undefined);
	const streamingFirst = $derived(
		Boolean(live?.visible.some((turn) => turn.request.threadId === null && turn.running))
	);
	/**
	 * An archived conversation, opened: its top line is the way back to Archived. Not while another
	 * conversation opens.
	 */
	const archived = $derived(Boolean(threadId) && Boolean(ready?.thread?.archived));
	/**
	 * An archived conversation has no composer: its foot (ArchivedFoot, drawn by Thread, whose chunk
	 * already holds the conversation) stands in the composer's place. It follows the data on screen,
	 * not the URL, so it holds until the next page's data lands (`archived` above is false while
	 * another conversation opens, and a composer would show for the length of the switch). So the
	 * composer's 'Archived' placeholder is never drawn: a composer is drawn only for an open
	 * conversation.
	 */
	const footed = $derived(Boolean(ready?.thread?.archived));
	const manageable = $derived(Boolean(threadId) && !archived && !streamingFirst);

	/**
	 * The daily limit or a rate limit shuts the composer as the coach's reply arrives: the field or
	 * its button had focus, and a disabled control drops it to the page. It moves to the reply once
	 * Thread has drawn it (`onreply`), however late the conversation's code arrives (a first
	 * question on /coach can be refused before it has): to its first row or link ('Today’s
	 * workout'), or to the reply itself while a rate limit waits with none. Only for a turn this
	 * screen saw on its way (`awaited`), once: not for a limit read again on arriving, on switching
	 * back to a conversation, as Thread mounts again or as the clock ticks. Focus the owner has put
	 * anywhere else stays there.
	 */
	let awaited: CoachTurn | undefined;
	$effect.pre(() => {
		const turn = last;
		if (turn && !turn.settled) awaited = turn;
		else if (turn !== awaited) awaited = undefined;
	});
	function replied(turn: CoachTurn, reply: HTMLElement) {
		// Called from the reply's attachment, an effect: nothing read here may run it again.
		untrack(() => {
			if (turn !== awaited) return;
			awaited = undefined;
			if (!held) return;
			const at = document.activeElement;
			const composer = document.querySelector('[data-testid="composer"]');
			if (at && at !== document.body && !composer?.contains(at)) return;
			(reply.querySelector<HTMLElement>('a[href], button:enabled') ?? reply).focus();
		});
	}

	/** The greeting and its questions wait while a prefilled question is in the composer (D18). */
	const prefilling = $derived(Boolean(data.prefill) && draft !== '');

	/**
	 * A question fills the composer and sends nothing; focus moves to the composer's field. So does
	 * Ask again under a stopped answer, with its question.
	 */
	function pick(text: string) {
		draft = text;
		document.querySelector<HTMLTextAreaElement>('[data-testid="composer"] textarea')?.focus();
	}
</script>

<svelte:head>
	<title>{ready?.thread ? `${ready.thread.title} · Coach` : 'Coach'} · Performance Coach</title>
</svelte:head>

<svelte:window ononline={() => (online = true)} onoffline={() => (online = false)} />

{#snippet statement(testId: string | undefined, title: string, body: string)}
	<section class="statement" data-testid={testId}>
		<h2 class="statement-title">{title}</h2>
		<p class="statement-body">{body}</p>
	</section>
{/snippet}

{#snippet cannot()}
	{#if unavailable}
		{@render statement('coach-unavailable', unavailable.title, unavailable.body)}
	{/if}
{/snippet}

{#snippet failure(testId: string, onretry: () => void, busy: boolean)}
	<section class="statement failed" role="alert" data-testid={testId}>
		<h2 class="statement-title">{CONVERSATION_FAILED.title}</h2>
		<p class="statement-body">{CONVERSATION_FAILED.body}</p>
		<div class="again">
			<Button variant="secondary" size="lg" block loading={busy} onclick={onretry}>Try again</Button
			>
		</div>
	</section>
{/snippet}

<div
	class="coach"
	class:archived={footed}
	aria-busy={switching ? 'true' : undefined}
	data-testid="coach-screen"
>
	<TopLine {name} practice={data.coach.mockBadge} {threadId} manage={manageable} {archived} />
	{#if switching}
		{#if opening}
			<p class="opening" role="status" data-testid="coach-loading">{openingWords()}</p>
		{/if}
	{:else if page.params.thread || live?.asking}
		{#if ready?.thread || live?.asking}
			{#await threadCode}
				{#if served}
					<div class="served" inert data-testid="thread-loading"><Served markup={served} /></div>
				{:else}
					<p class="opening" role="status" data-testid="thread-loading">
						{openingWords(storedName)}
					</p>
				{/if}
			{:then code}
				{#if code}<code.default
						thread={ready?.thread ?? undefined}
						{live}
						onask={canAsk && !held ? ask : undefined}
						practice={data.coach.mockBadge}
						onaskagain={canAsk ? pick : undefined}
						{now}
						onreply={replied}
						bind:title={threadName}
					/>{/if}
			{:catch}
				{@render failure('thread-failed', () => threadAttempt++, false)}
			{/await}
		{:else}
			{@render failure('load-failed', retry, retrying)}
		{/if}
		{@render cannot()}
	{:else}
		{#if data.askable && !prefilling}<Suggestions onpick={pick} />{/if}
		{#if data.prefill?.label}<ContextChip label={data.prefill.label} />{/if}
		{@render cannot()}
	{/if}
	{#if liveFailed !== null}
		<CoachNotice
			kind="chunk_failed"
			onretry={() => send(liveFailed!)}
			retrying={starting}
			data-testid="stream-failed"
		/>
	{/if}
</div>

{#if !footed}
	<Composer
		bind:value={draft}
		{placeholder}
		disabled={!canAsk || held}
		running={live?.running}
		onsend={send}
		onstop={() => live?.stop()}
		data-testid="composer"
	/>
{/if}

<style>
	/* The column fills the screen's height, so a conversation sits over the composer and the
	   greeting and statements sit at its foot. Its padding reserves the composer: the 56 px pill,
	   the band's 8 px above it, the 14 px (a phone) or 40 px (a desk) under it, and 28 px of air
	   between the last line and the band (Paper, spec D1). */
	.coach {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top));
		padding-bottom: calc(
			var(--space-14) + var(--space-2) + var(--composer-foot, var(--space-3-5)) + var(--space-7)
		);
	}

	@media (width >= 64rem) {
		.coach {
			--composer-foot: var(--space-10);
		}
	}

	/* No composer to reserve: the conversation's foot stands in its place and pads itself. */
	.coach.archived {
		padding-bottom: 0;
	}

	/* A split screen (its open proposal beside the conversation, v2/19g) takes the shell's grid:
	   this rule makes it a grid with no minimum height. It does not keep the shell's gap: the base
	   .coach gap (--space-5) beats the shell's [data-layout='split'] gap (--space-8), and v2/19g
	   settles which gap the split screen uses. The foot placement does not apply there: the
	   min-height would stretch the grid's one row, and the greeting's margin-top: auto would drop
	   it to that row's foot, so the columns would not start at the top. v2/19g opens the proposal
	   in the right-hand panel instead (Q5), so no Coach screen declares split today; the shell's
	   contract test (shell.desktop.e2e.ts, 'a screen that declares wide or split') still does. */
	@media (width >= 64rem) {
		.coach:global([data-layout='split']) {
			display: grid;
			min-height: 0;
		}
	}

	/* The served conversation lays out as the live one does, in its place in the column. */
	.served {
		display: contents;
	}

	.opening {
		margin: auto 0 0;
		padding-bottom: var(--space-5);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.statement {
		display: grid;
		gap: var(--space-3);
		margin-top: auto;
		padding-bottom: var(--space-10);
	}

	.statement-title {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.statement-body {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.failed {
		padding-bottom: var(--space-11);
	}

	.again {
		padding-top: var(--space-8);
	}
</style>
