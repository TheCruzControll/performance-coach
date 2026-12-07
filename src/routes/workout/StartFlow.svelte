<!--
  @component
  Starting a workout from /workout?start=<lineage> or ?new=strength|run|other (start.ts), loaded
  only then, through the Shell's chunk loader (a chunk gone after a deploy shows 'App updated').
  In the Shell's body, at the readable width, centred from 1024 px.
  - Getting your session ready: a skeleton with aria-busy while the kit is read, from the kit saved
    on this device at once, or else from the fetched kit (at most 1.5 s).
  - A planned strength session or run then shows Before you start (BeforeStart.svelte, v2/10h and
    v2/13g): the whole session read once, and Start writes the workout, one workout.start, from
    that kit. Opening it starts nothing. A planned class, and every ad-hoc start, write the
    workout at once, as before. Either way the kind's route then replaces this URL, which fetches a saved kit's fresh
    copy (kit-mark.ts).
  - A workout already in progress (v2/11i, A2): one page, no sheet, no second step: '{title} is
    still going', when it was started and what Discard does, Resume (the one filled button) and a
    link, Discard it and start this one (which starts at once: it is what was asked for). It is
    answered before the overview, as before.
  - Can't start (A3): unreachable with no kit saved on this device, or a session no longer in the
    plan, each with its quiet button and, but for the last, Log one of your own (the empty page,
    which asks what kind); not saved: this browser refused the write, with Try again.
  - Signed out (A4, the kit answered 401): Sign in returns to this URL, which starts the workout.
  The five share one shape, a statement at the foot of the window with its action under it: a
  snippet here, and SignedOutState.svelte repeats it, in another chunk. A2 and A3 draw their own
  top line (a way back to Today), as Before you start does, so the Shell's is hidden then.
  Ad-hoc links reload the page (data-sveltekit-reload): the flow reads the query once mounted.
  Every control is a primitive Button: 44 px, with hover and :focus-visible states. The heading
  takes the focus where the owner's own tap replaced the screen (Start, Discard) and for a
  conflict; a state that simply replaces the skeleton leaves the focus alone.
  The store this opens is closed when the flow goes: Back and Change leave it by client
  navigation, which keeps the document. Where Start's write answers with anything but a started
  workout, the new screen's heading takes the focus (the Start button it was on is gone).
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { onMount, tick, type Snippet } from 'svelte';
	import { preferences } from '#lib/client/preferences.svelte.ts';
	import type { ChunkLoad } from '#lib/client/workout/active.svelte.ts';
	import { workoutPath } from '#lib/client/workout/kinds.ts';
	import { markKitRefresh } from '#lib/client/workout/kit-mark.ts';
	import type * as Starter from '#lib/client/workout/start.ts';
	import type { InProgress, StartOutcome } from '#lib/client/workout/start.ts';
	import type { WorkoutStore } from '#lib/client/workout/store.ts';
	import type { RunKit, StrengthKit } from '#lib/domain/workout/types.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import Skeleton from '#lib/ui/components/Skeleton.svelte';
	import { inSentence } from '#lib/ui/workout/set-screen-words.ts';
	import BeforeStart from './BeforeStart.svelte';
	import { conflictWords } from './sheet-words.ts';

	/**
	 * inApp: arrived from another page of the app, so Before you start's Back goes back there.
	 * onheading: a screen of the flow draws the page's h1 (every one but the skeleton), so the
	 * Shell's top line draws none.
	 */
	let {
		load,
		inApp = false,
		onheading
	}: { load: ChunkLoad; inApp?: boolean; onheading?: (own: boolean) => void } = $props();

	/** A planned strength session or run, read and not started: Before you start. */
	type Ready = { status: 'ready'; kit: StrengthKit | RunKit; fromSaved: boolean };
	type Shown = { status: 'loading' } | Ready | Exclude<StartOutcome, { status: 'started' }>;
	let shown = $state.raw<Shown>({ status: 'loading' });
	let discarding = $state(false);
	/** Start has been tapped: the workout is being written. */
	let writing = $state(false);
	let starter: typeof Starter | null = null;
	let store: WorkoutStore | null = null;
	/** The flow has gone: a store still opening is closed as it opens. */
	let gone = false;
	let root: HTMLElement;

	// Only ever rendered in the browser, once the page has read the query.
	const next = encodeURIComponent(`${location.pathname}${location.search}`);
	const workoutHome = resolve('/workout');

	/** Only when the server never gave this device the owner's training-profile units (start.ts). */
	function deviceUnits() {
		preferences.load();
		return { weight: preferences.units, distance: preferences.distance };
	}

	/**
	 * Reads what the link asks for and starts it, or stops at Before you start for a planned
	 * strength session or run. `chosen`: that screen's Start, which writes it. `direct`: start at once, as
	 * Discard and start asked.
	 */
	async function begin(chosen?: Ready, direct = false) {
		if (chosen) {
			if (writing) return;
			writing = true;
		} else shown = { status: 'loading' };
		starter ??= await load(() => import('#lib/client/workout/start.ts'));
		if (!starter) return;
		const request = starter.startRequestOf(location.search);
		if (!request) return location.replace(workoutHome);
		let outcome: StartOutcome;
		try {
			store ??= await starter.openStartStore();
			if (gone) return store.close();
			if ('lineage' in request) {
				const planned = chosen ?? (await starter.planPlanned(request.lineage, { store }));
				if (planned.status !== 'ready') outcome = planned;
				else if (
					(planned.kit.kind === 'strength' || planned.kit.kind === 'run') &&
					!chosen &&
					!direct
				) {
					shown = { status: 'ready', kit: planned.kit, fromSaved: planned.fromSaved };
					return;
				} else outcome = await starter.beginPlanned(planned.kit, { store }, planned.fromSaved);
			} else {
				outcome = await starter.startAdHoc(
					request.kind,
					deviceUnits(),
					{ store },
					'session' in request ? request.session : undefined
				);
			}
		} catch {
			outcome = { status: 'not-saved' };
		}
		if (outcome.status === 'started') {
			if (outcome.refresh) markKitRefresh(outcome.refresh);
			return location.replace(outcome.path);
		}
		writing = false;
		shown = outcome;
		if (chosen || direct || outcome.status === 'conflict') void focusHeading();
	}

	/** The screen that replaced Start's: its heading, so the focus does not fall to the page. */
	async function focusHeading() {
		await tick();
		const heading = root.querySelector<HTMLElement>('h1');
		if (!heading) return;
		heading.style.outline = 'none';
		heading.focus({ preventScroll: true });
	}

	const resume = (active: InProgress) => location.replace(workoutPath(active.kind));

	async function discard(active: InProgress) {
		discarding = true;
		const done = await starter!.discardInProgress(active, { store: store! }).catch(() => false);
		discarding = false;
		if (done) await begin(undefined, true);
		else {
			shown = { status: 'not-saved' };
			void focusHeading();
		}
	}

	/** A2's sentence (§4.3), with the start's clock reading as this device formats it. */
	function conflictSentence(active: InProgress) {
		const time = new Date(active.startedAt).toLocaleTimeString([], {
			hour: 'numeric',
			minute: '2-digit'
		});
		return conflictWords(active, new Date(), time);
	}

	const reload = () => location.reload();

	// One h1 on the page: Before you start's and each statement's, never the Shell's beside it.
	$effect(() => {
		onheading?.(shown.status !== 'loading');
		return () => onheading?.(false);
	});

	onMount(() => {
		void begin();
		return () => {
			gone = true;
			store?.close();
		};
	});
</script>

<!-- A2, A3 and A4's one shape (§4.2): the statement at the foot, its action under it. -->
{#snippet statement(
	testid: string,
	title: string,
	sentence: string,
	actions: Snippet,
	options: { back?: boolean; sentenceId?: string } = {}
)}
	<section class="statement" data-testid={testid}>
		{#if options.back}
			<div class="top">
				<a class="back-link" href={resolve('/(app)/today')} data-testid="start-back"
					><Icon name="chevron-left" size={16} /> Today</a
				>
			</div>
		{/if}
		<div class="room"></div>
		<div class="words">
			<h1 tabindex="-1">{title}</h1>
			<p data-testid={options.sentenceId}>{sentence}</p>
		</div>
		<div class="action">{@render actions()}</div>
	</section>
{/snippet}

{#snippet logOwn()}
	<div class="link">
		<Button variant="link" href={workoutHome} data-testid="start-log-own"
			>Log one of your own</Button
		>
	</div>
{/snippet}

{#snippet tryAgain()}
	<Button size="lg" block variant="secondary" onclick={reload} data-testid="start-retry"
		>Try again</Button
	>
{/snippet}

{#snippet offlineActions()}
	{@render tryAgain()}
	{@render logOwn()}
{/snippet}

{#snippet missingActions()}
	<Button
		size="lg"
		block
		variant="secondary"
		href={resolve('/(app)/today')}
		data-testid="start-today">Go to Today</Button
	>
	{@render logOwn()}
{/snippet}

{#snippet signInAction()}
	<Button size="lg" block href={`${resolve('/')}?next=${next}`} data-testid="start-sign-in"
		>Sign in</Button
	>
{/snippet}

<div
	class="start"
	data-sveltekit-reload
	data-testid="workout-start"
	data-status={shown.status}
	bind:this={root}
>
	{#if shown.status === 'loading'}
		<div class="loading" role="status" aria-busy="true" data-testid="workout-start-loading">
			<p class="label">Getting your session ready</p>
			<Skeleton height="4.5rem" radius="var(--radius-lg)" />
			<Skeleton height="10rem" radius="var(--radius-lg)" />
			<Skeleton height="10rem" radius="var(--radius-lg)" />
		</div>
	{:else if shown.status === 'ready'}
		{@const ready = shown}
		<BeforeStart kit={ready.kit} {inApp} busy={writing} onstart={() => begin(ready)} />
	{:else if shown.status === 'conflict'}
		{@const active = shown.active}
		{#snippet resumeAction()}
			<Button
				size="lg"
				block
				disabled={discarding}
				onclick={() => resume(active)}
				data-testid="start-resume">Resume {inSentence(active.title)}</Button
			>
			<div class="link">
				<Button
					variant="link"
					loading={discarding}
					onclick={() => discard(active)}
					data-testid="start-discard">Discard it and start this one</Button
				>
			</div>
		{/snippet}
		{@render statement(
			'workout-start-conflict',
			`${active.title} is still going`,
			conflictSentence(active),
			resumeAction,
			{ back: true, sentenceId: 'start-conflict-sentence' }
		)}
	{:else if shown.status === 'signed-out'}
		{@render statement(
			'workout-start-signed-out',
			'Signed out on this device',
			'Sign in and this workout starts straight away.',
			signInAction
		)}
	{:else if shown.status === 'unreachable'}
		{@render statement(
			'workout-start-offline',
			'This session isn’t on this device',
			'There’s no signal, and it wasn’t saved here before the signal went. Log one of your own now and it syncs later.',
			offlineActions,
			{ back: true }
		)}
	{:else if shown.status === 'missing'}
		{@render statement(
			'workout-start-missing',
			'This session isn’t in your plan any more',
			'It may have moved or changed since this link was made. Today shows what’s planned now, or log one of your own.',
			missingActions,
			{ back: true }
		)}
	{:else}
		{@render statement(
			'workout-start-not-saved',
			'The workout couldn’t be saved on this device',
			'This browser wouldn’t store it. Private browsing or a full device are the usual causes: open the app in a normal window, or free some space, then try again.',
			tryAgain,
			{ back: true }
		)}
	{/if}
</div>

<style>
	.start {
		width: 100%;
		max-width: var(--content-readable);
		margin: 0 auto;
	}

	/* Before you start and the statements are the whole window: their column fills the body. */
	.start:not([data-status='loading']) {
		display: flex;
		flex: 1;
		flex-direction: column;
	}

	.loading {
		display: grid;
		gap: var(--space-4);
	}

	.label {
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		color: var(--color-text-secondary);
	}

	/* The statement (§4.2): at the foot of the window, each block padding itself by the gutter (the
	   set screen's way), the room pushing the words and the action down. */
	.statement {
		display: flex;
		flex: 1;
		flex-direction: column;
		padding-inline: max(var(--gutter), var(--safe-left)) max(var(--gutter), var(--safe-right));
	}

	/* Paper "Top": 44 tall, 12 under the status bar, as Before you start's. */
	.top {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
		margin-top: calc(var(--safe-top) + var(--space-3));
	}

	.top .back-link {
		margin-top: 0;
	}

	.room {
		flex: 1;
	}

	.words {
		display: flex;
		flex-direction: column;
		gap: var(--space-3);
		padding-bottom: var(--space-9);
	}

	h1 {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		outline: none;
	}

	.words p {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.action {
		display: flex;
		flex-direction: column;
		padding-bottom: max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	.link {
		display: flex;
		justify-content: center;
		margin-top: var(--space-5);
	}

	/* At a desk a statement is read from the top: the words sit under the top line, not the foot. */
	@media (width >= 64rem) {
		.top {
			margin-top: calc(var(--safe-top) + var(--space-10));
		}

		.room {
			flex: none;
			height: var(--space-12);
		}
	}

	:global {
		/* Under no top line of the Shell's and no padding of its own: the statement pads itself. A2
		   and A3 draw their own top line, so the Shell's gives way (as for Before you start). Here, in
		   the start flow's chunk, not the Shell's stylesheet, which every workout page inlines. Only
		   this flow's statement (`.start > .statement`): the empty page's heading is a `.statement`
		   too, and keeps the body's gutter. */
		main.workout:has(> .body > .start > .statement) > .body {
			padding: 0;
		}

		main.workout:has(> .body > .start > .statement) > .foot {
			padding-bottom: 0;
		}

		main.workout:has(> .body > .start > .statement > .top) {
			grid-template-rows: 1fr auto;
		}

		main.workout:has(> .body > .start > .statement > .top) > header {
			display: none;
		}
	}
</style>
