<!--
  @component
  A lift's last times (Instrument v2: v2/16d's rows, v2/11h's lines, Paper S10), in a BottomSheet
  (a centred dialog from 1024 px), code-split and loaded when an exercise is tapped: in a History
  workout's detail, on the workout screen (the set's hint), and by exercise id alone (no name, no
  session on the device) from an exercise source in a coach answer.
  - The best estimated max is the sheet's line under its title ('Best estimated max 123.5 kg'),
    then one line a session, newest first: its day ('Wed 11 Nov'), its heaviest load ('97.5 kg',
    'Bodyweight', or a timed exercise's longest hold) and its sets' amounts ('5, 5, 5, 5'), a page
    at a time (Show older). A page is 20 sets, so while one follows, the session the last set
    belongs to may go on there: it waits for Show older rather than be summed from part of its
    sets. A line is not a link: from the workout it must not leave the workout. Every set stays on
    that session's History page.
  - After the sessions, the heaviest weight lifted for each rep count ('5 reps', '100 kg', the day)
    in the same shape.
  - Each state is one line and at most one thing to do. Offline it asks nothing: it shows the
    session this device already has (`fallback`: the kit's previous session, or the one attached
    to the workout) as one line and says so, or that it has none. By exercise id alone it says the
    history needs a connection, with Try again.
  - A request that fails, or gets no answer within HISTORY_TIMEOUT_MS, is one red line with Try again.
  - See trends opens the exercise's Progress page (/progress/exercises/[id]) from any of its
    states, but not for an exercise that is gone.
  - Ask the coach opens Coach with 'How has my <exercise> progressed?' about it (a link:
    ui/ask-link.ts, so the workout loads no coach module). Not by exercise id alone: that sheet is
    already over a conversation.
  Each new `request` opens it afresh; a null one closes it (History's Back). `onclose` is the
  owner closing it.
-->
<script lang="ts">
	import {
		fetchExerciseHistory,
		settledSessions,
		type ExerciseHistory,
		type HistoryRequest,
		type HistorySet
	} from '#lib/client/workout/exercise-history.ts';
	import { resolve } from '$app/paths';
	import { ASK_QUESTIONS, askHref } from '#lib/ui/ask-link.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Skeleton from '#lib/ui/components/Skeleton.svelte';
	import { tick, untrack } from 'svelte';
	import {
		bestWords,
		deviceRowWords,
		historyRowWords,
		offlineWords,
		repMaxWords,
		sheetTitle,
		type HistoryRowWords
	} from './history-words.ts';

	interface Props {
		/** A new object per tap opens it afresh; null closes it. */
		request: HistoryRequest | null;
		onclose?: () => void;
	}

	let { request, onclose }: Props = $props();

	type State = 'loading' | 'ready' | 'offline' | 'failed' | 'not-found';

	let open = $state(false);
	let shown = $state.raw<HistoryRequest | null>(null);
	let status = $state<State>('loading');
	let history = $state.raw<ExerciseHistory | null>(null);
	let sets = $state.raw<HistorySet[]>([]);
	let older = $state<'idle' | 'loading' | 'failed'>('idle');
	let olderButton = $state<HTMLButtonElement | null>(null);
	let content = $state<HTMLDivElement | null>(null);
	/** Each load's own number: an answer for an earlier request or page is dropped. */
	let ask = 0;

	$effect.pre(() => {
		if (!request) {
			open = false;
			return;
		}
		shown = request;
		// The last exercise's history goes: its name would title this one's sheet while it loads.
		history = null;
		open = true;
		untrack(() => void load());
	});

	/**
	 * A control that holds focus goes as its state changes (Try again as the load starts, Show older
	 * with the last page). Read before it goes: once what it started has settled, focus left on the
	 * page's body returns to the sheet, the target BottomSheet itself focuses on opening. Focus the
	 * owner has put anywhere else stays there.
	 */
	function keepFocus() {
		const had = document.activeElement;
		return async () => {
			await tick();
			const lost = had instanceof HTMLElement && had !== document.body && !had.isConnected;
			if (lost && document.activeElement === document.body) {
				content?.closest<HTMLElement>('.sheet')?.focus({ preventScroll: true });
			}
		};
	}

	async function load() {
		const asked = ++ask;
		const settled = keepFocus();
		status = 'loading';
		older = 'idle';
		const found = await fetchExerciseHistory(shown!.exerciseId);
		if (asked !== ask) return;
		if (found.state === 'ready') {
			history = found.history;
			sets = found.history.sets;
		}
		status = found.state;
		await settled();
	}

	async function showOlder() {
		if (!history || history.next === null || older === 'loading') return;
		const asked = ++ask;
		const settled = keepFocus();
		older = 'loading';
		const found = await fetchExerciseHistory(shown!.exerciseId, { before: history.next });
		if (asked !== ask) return;
		if (found.state !== 'ready') return void (older = 'failed');
		history = { ...history, next: found.history.next };
		sets = [...sets, ...found.history.sets];
		older = 'idle';
		await settled();
	}

	/** Try again takes the focus to Show older first: its failure line goes as the try starts. */
	function retryOlder() {
		olderButton?.focus();
		void showOlder();
	}

	/**
	 * The sessions loaded whole: while a page follows, the one the last set belongs to may go on
	 * there, and is left out until Show older brings it in (settledSessions).
	 */
	const sessions = $derived(settledSessions(sets, history !== null && history.next !== null));
	/** A session is keyed by its workout: `sessionsOf` makes one session of each. */
	const rows = $derived(
		sessions.map((session) => ({
			key: session.workoutId,
			...historyRowWords(session, history?.exercise)
		}))
	);
	/** The heaviest weight for each rep count, fewest reps first. */
	const bests = $derived(
		(history?.records.repMaxes ?? [])
			.toSorted((a, b) => a.reps - b.reps)
			.map((m) => repMaxWords(m, history?.exercise))
	);
	/** The sheet's line under its title: the estimate, once the history is here and has a best. */
	const bestLine = $derived(
		status === 'ready' && history?.records.bestE1rm
			? bestWords(history.records.bestE1rm)
			: undefined
	);
	const fallback = $derived(shown?.fallback ?? null);
	const device = $derived(fallback && deviceRowWords(fallback, shown?.exercise));
	const offline = $derived(offlineWords(shown));
	const question = $derived(shown?.name === undefined ? null : ASK_QUESTIONS.exercise(shown.name));
</script>

<BottomSheet
	bind:open
	title={sheetTitle(shown, history)}
	description={bestLine}
	{onclose}
	data-testid="exercise-history-sheet"
>
	<div class="body" data-state={status} bind:this={content}>
		{#if status === 'loading'}
			<p class="visually-hidden" role="status">Loading history…</p>
			<ol class="sessions" role="list" aria-busy="true" data-testid="exercise-history-loading">
				{#each [0, 1, 2] as n (n)}
					<li class="session"><Skeleton height="1rem" width="60%" /></li>
				{/each}
			</ol>
		{:else if status === 'failed'}
			<div class="line" data-tone="danger" data-testid="exercise-history-error">
				<p role="alert">Couldn’t load this history.</p>
				<Button variant="link" onclick={load} data-testid="exercise-history-retry">Try again</Button
				>
			</div>
		{:else if status === 'offline' && device}
			<p class="line" data-testid="exercise-history-offline">
				You’re offline. Showing the last session saved on this device.
			</p>
			<ol class="sessions" role="list" data-testid="history-sessions">
				<li class="session" data-testid="history-session">
					{@render columns(device)}
				</li>
			</ol>
		{:else if status === 'offline'}
			<div class="line" data-testid="exercise-history-offline">
				<p>{offline}</p>
				<Button variant="link" onclick={load} data-testid="exercise-history-retry">Try again</Button
				>
			</div>
		{:else if status === 'not-found' || !history}
			<p class="line" data-testid="exercise-history-missing">
				This exercise is no longer in your exercises.
			</p>
		{:else}
			{#if rows.length === 0}
				<p class="line" data-testid="history-none">
					No sets logged yet. They show here after your first session.
				</p>
			{:else}
				<ol class="sessions" role="list" data-testid="history-sessions">
					{#each rows as row (row.key)}
						<li class="session" data-testid="history-session">
							{@render columns(row)}
						</li>
					{/each}
				</ol>
			{/if}
			<p class="visually-hidden" role="status">
				{older === 'loading' ? 'Loading older sessions…' : ''}
			</p>
			{#if history.next !== null}
				<button
					type="button"
					class="older"
					bind:this={olderButton}
					aria-busy={older === 'loading' ? 'true' : undefined}
					onclick={showOlder}
					data-testid="history-older">Show older</button
				>
			{/if}
			{#if older === 'failed'}
				<div class="line" data-tone="danger" data-testid="history-older-failed">
					<p role="alert">Couldn’t load older sessions.</p>
					<Button variant="link" onclick={retryOlder}>Try again</Button>
				</div>
			{/if}
			{#if bests.length > 0}
				<ol
					class="bests"
					role="list"
					aria-label="Heaviest for each rep count"
					data-testid="history-rep-prs"
				>
					{#each bests as best, i (i)}
						<li class="session">{@render columns(best)}</li>
					{/each}
				</ol>
			{/if}
		{/if}
		<div class="rows">
			{#if shown && status !== 'not-found'}
				<ListRow
					title="See trends"
					href={resolve('/(app)/progress/exercises/[id]', { id: shown.exerciseId })}
					data-testid="history-trends"
				/>
			{/if}
			{#if question}
				<ListRow
					title="Ask the coach"
					subtitle={question}
					href={askHref(question, 'exercise', { type: 'exercise', id: shown!.exerciseId })}
					data-testid="ask-coach"
				/>
			{/if}
		</div>
	</div>
</BottomSheet>

{#snippet columns(words: HistoryRowWords)}
	<span class="date">{words.date}</span>
	<span class="top">{words.top}</span>
	<span class="amounts">{words.amounts}</span>
{/snippet}

<style>
	.body {
		min-height: 16rem;
	}

	/* A state in one line, and the one thing to do about it beside it. */
	.line {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		column-gap: var(--space-3);
		margin: 0;
		padding: var(--space-1-5) 0 var(--space-4);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.line p {
		margin: 0;
	}

	.line[data-tone='danger'] {
		color: var(--color-danger);
	}

	/*
	 * Lines of 60 px with a hairline under each but the list's last: Show older, the rep bests and
	 * the link rows each start their own block.
	 */
	.sessions,
	.bests {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.bests {
		margin-top: var(--space-5);
	}

	.rows {
		margin-top: var(--space-5);
	}

	.session {
		display: flex;
		align-items: center;
		column-gap: var(--space-3);
		min-height: 3.75rem; /* 60, Paper: no token */
		border-bottom: 1px solid var(--color-hairline);
	}

	.session:last-child {
		border-bottom: 0;
	}

	/* The date: 15/18 secondary in 7 rem (Paper 112, no token). */
	.date {
		flex: none;
		width: 7rem;
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18, v2/10's no-token rule */
		color: var(--color-text-secondary);
	}

	/* The top: 17/22 in the text colour, taking what the others leave. */
	.top {
		flex: 1 1 0;
		min-width: 0;
		overflow-wrap: anywhere;
		font: var(--type-row);
		color: var(--color-text);
	}

	/* The amounts: 15/18 secondary, right-aligned in at least 6 rem (Paper 96), wrapping at a comma. */
	.amounts {
		flex: 0 1 auto;
		min-width: 6rem;
		max-width: 50%;
		text-align: end;
		font: var(--type-secondary);
		line-height: 1.2;
		color: var(--color-text-secondary);
	}

	/* After the shorthands above, which reset it. */
	.date,
	.top,
	.amounts {
		font-variant-numeric: tabular-nums;
	}

	/* Show older: a 60 px row in words, as the History list's, under the sessions' last. */
	.older {
		display: block;
		box-sizing: border-box;
		width: 100%;
		min-height: 3.75rem; /* 60, Paper */
		margin: 0;
		padding: 0;
		border: 0;
		border-top: 1px solid var(--color-hairline);
		background: none;
		font: var(--type-row);
		color: var(--color-text-secondary);
		text-align: start;
		cursor: pointer;
	}

	.older[aria-busy='true'] {
		cursor: progress;
	}

	@media (hover: hover) and (pointer: fine) {
		.older:hover:not([aria-busy='true']) {
			color: var(--color-text);
		}
	}

	.older:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}
</style>
