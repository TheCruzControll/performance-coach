<!--
  @component
  A lift's last times (Instrument v2, spec v2/16 section 8), in a BottomSheet (a centred dialog
  from 1024 px), code-split and loaded when an exercise is tapped: in a History workout's detail,
  on the workout screen (the set screen's hint), and by exercise id alone (no name, no session on
  the device) from an exercise source in a coach answer.
  - A lead with its best estimated max ('Best estimated max 123.5 kg'), then one row a session,
    newest first: its day, its sets ('4 × 5') and its heaviest load, a page at a time (Show older).
    A page is 20 sets, so while one follows, the session the last set belongs to may go on there:
    it waits for Show older rather than be summed from part of its sets.
    A row is not a link: from the workout it must not leave the workout. Every set stays on that
    session's History page, and the rep maxes on the exercise's Progress page.
  - Each state is one line and at most one thing to do. Offline it asks nothing: it shows the
    session this device already has (`fallback`: the kit's previous session, or the one attached
    to the workout) as one row and says so, or that it has none. By exercise id alone it says the
    history needs a connection, with Try again.
  - A request that fails, or gets no answer within HISTORY_TIMEOUT_MS, is one red line with Try again.
  - See this lift in Progress opens the exercise's Progress page (/progress/exercises/[id]) from
    any of its states, but not for an exercise that is gone.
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
	import { tick, untrack } from 'svelte';
	import {
		bestWords,
		deviceSessionWords,
		offlineWords,
		sessionWords,
		sheetTitle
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
			...sessionWords(session, history?.exercise)
		}))
	);
	const best = $derived(history?.records.bestE1rm && bestWords(history.records.bestE1rm));
	const fallback = $derived(shown?.fallback ?? null);
	const device = $derived(fallback && deviceSessionWords(fallback, shown?.exercise));
	const offline = $derived(offlineWords(shown));
	const question = $derived(shown?.name === undefined ? null : ASK_QUESTIONS.exercise(shown.name));
</script>

<BottomSheet
	bind:open
	title={sheetTitle(shown, history)}
	description="Last performances"
	{onclose}
	data-testid="exercise-history-sheet"
>
	<div class="body" data-state={status} bind:this={content}>
		{#if status === 'loading'}
			<p class="visually-hidden" role="status">Loading history…</p>
			<ul class="sessions" role="list" aria-busy="true" data-testid="exercise-history-loading">
				<li class="session"></li>
				<li class="session"></li>
				<li class="session"></li>
			</ul>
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
			<ul class="sessions" role="list">
				<li class="session" data-testid="history-session">
					{@render columns(device)}
				</li>
			</ul>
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
			{#if best}<p class="lead" data-testid="history-best">{best}</p>{/if}
			{#if rows.length === 0}
				<p class="line" data-testid="history-none">
					No sets logged yet. They show here after your first session.
				</p>
			{:else}
				<ul class="sessions" role="list">
					{#each rows as row (row.key)}
						<li class="session" data-testid="history-session">
							{@render columns(row)}
						</li>
					{/each}
				</ul>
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
		{/if}
		{#if shown && status !== 'not-found'}
			<ListRow
				title="See this lift in Progress"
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
</BottomSheet>

{#snippet columns(words: { day: string; sets: string; load: string })}
	<span class="day">{words.day}</span>
	<span class="sets">{words.sets}</span>
	<span class="load">{words.load}</span>
{/snippet}

<style>
	.body {
		min-height: 16rem;
	}

	/* The best estimated max: a lead over the rows, as quiet as their sets. */
	.lead {
		margin: 0;
		padding: var(--space-1-5) 0 var(--space-4);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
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
	 * Rows of 60 px with a hairline under each, the last session's too: the link rows follow in the
	 * same list, and the last of them (a ListRow) has none.
	 */
	.sessions {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.session {
		display: flex;
		align-items: center;
		min-height: 3.75rem; /* 60, Paper: no token */
		border-bottom: 1px solid var(--color-hairline);
	}

	.day {
		flex: 1 1 0;
		min-width: 0;
		overflow-wrap: anywhere;
		font: var(--type-row);
		color: var(--color-text);
	}

	/* Columns of 64 and 88 px (Paper: no tokens) that give way to a longer word ('Warm-up only'). */
	.sets,
	.load {
		flex: none;
		text-align: end;
		white-space: nowrap;
	}

	.sets {
		min-width: 4rem;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.load {
		min-width: 5.5rem;
		font: var(--type-row);
		color: var(--color-text);
	}

	/* After the shorthands above, which reset it. */
	.sets,
	.load {
		font-variant-numeric: tabular-nums;
	}

	/* Show older: a 60 px row in words, as the History list's. */
	.older {
		display: block;
		box-sizing: border-box;
		width: 100%;
		min-height: 3.75rem; /* 60, Paper */
		margin: 0;
		padding: 0;
		border: 0;
		border-bottom: 1px solid var(--color-hairline);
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
