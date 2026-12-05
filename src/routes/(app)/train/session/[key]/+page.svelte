<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, invalidateAll, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { deviceWorkout } from '#lib/client/workout/device-workout.svelte.ts';
	import EmptyState from '#lib/ui/components/EmptyState.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import PageHeader from '#lib/ui/components/PageHeader.svelte';
	import Surface from '#lib/ui/components/Surface.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import BaselineCallout from '#lib/ui/program/BaselineCallout.svelte';
	import type ChangeSheet from '#lib/ui/program/ChangeSheet.svelte';
	import type { MenuStep } from '#lib/ui/program/ChangeSheet.svelte';
	import type { EditKind } from '#lib/ui/program/EditSheetHost.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const session = $derived(data.state === 'session' ? data : null);
	const edits = $derived(session?.edits);
	/** Change is offered while the session can change, and only then. */
	const canChange = $derived(!!edits && !edits.locked);

	/**
	 * The one action at the foot (Instrument v2, Paper 4 · Train "A session"): Resume when it is
	 * the workout in progress on this device, as the resume bar's idle probe read it
	 * (device-workout.svelte.ts; resumeLink's rule, written out because importing it would cost
	 * this route a chunk); otherwise the server's way in (start-link.ts), worded here: Start, in
	 * amber, on the session's own day, and a quiet Start it today on any other. Done stays quiet.
	 * The screen never opens the database itself.
	 */
	const action = $derived.by(() => {
		if (!session?.start) return null;
		if (deviceWorkout.active?.plannedLineage === session.lineage) {
			const href = deviceWorkout.active.href;
			return { id: 'resume-workout', label: 'Resume', href, primary: true };
		}
		const { id, label, href } = session.start;
		if (id !== 'start-workout') return { id, label, href, primary: false };
		const today = session.date === session.today;
		return { id, label: today ? 'Start' : 'Start it today', href, primary: today };
	});

	// ---- Back -------------------------------------------------------------------------------

	/**
	 * Decision: opened from Train, Back goes back in history, to the same week, day (Train's
	 * snapshot) and scroll; opened any other way (a link, a reload), it is Train's current week.
	 */
	const TRAIN = resolve('/(app)/train');
	let fromTrain = false;
	afterNavigate(({ from }) => (fromTrain = from?.route.id === '/(app)/train'));
	let backLink: HTMLAnchorElement | undefined;

	function back(event: MouseEvent) {
		const modified = event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
		if (!fromTrain || modified || event.button !== 0) return;
		event.preventDefault();
		history.back();
	}

	let reloading = $state(false);
	async function reload() {
		reloading = true;
		await invalidateAll();
		reloading = false;
	}

	// ---- Change -----------------------------------------------------------------------------

	// Change, the one menu of a session's edits, is code-split with the sheets it opens
	// (ChangeSheet, and the edit's host it imports): fetched on intent (pointerdown, hover) or on
	// tap, so the screen ships neither. A failed fetch is a toast with Try again, which fetches
	// again in place (WebKit fetches anew); failing again online, the screen reloads asking for the
	// menu (?edit=change, or ?edit=exercise&exercise=…), which opens once its code arrives: Chromium
	// keeps a failed module fetch for the document's lifetime (Train's plate calculator does the
	// same). An exercise's row opens the menu on that exercise: read-only, with no edit, once the
	// session can no longer change.
	const EDITS: readonly EditKind[] = ['move', 'adjust', 'swap', 'skip'];
	const isEdit = (name: string | null): name is EditKind => EDITS.some((kind) => kind === name);

	let Menu = $state.raw<typeof ChangeSheet>();
	let menuLoading: Promise<{ default: typeof ChangeSheet }> | undefined;
	let menuOpen = $state(false);
	let menuStep = $state<MenuStep>('change');
	/** The exercise the menu's exercise step is about, and the edit it opens over on arrival. */
	let menuAbout = $state<string | null>(null);
	let menuAsked = $state<EditKind | null>(null);
	/** What opened the menu: focus goes back to it. */
	let menuOpener: HTMLElement | undefined;
	/** The menu's openers, for an arrival's `?edit=`: Change, and each exercise's row by lineage. */
	let changeButton = $state<HTMLButtonElement>();
	const rows: Record<string, HTMLButtonElement> = {};
	/** The tap waiting on the menu's code: 'change', or 'exercise:' and the exercise's lineage. */
	let asking = $state<string | null>(null);
	let retried = false;

	function loadMenu() {
		if (menuLoading) return;
		// Never in the server build: SvelteKit would link the menu's CSS into this page.
		menuLoading = import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/program/ChangeSheet.svelte');
		// Kept apart from the import() expression, which Vite would move into its preloader.
		menuLoading.then((module) => {
			Menu = module.default;
			if (asking) showMenu();
		}, unloaded);
	}

	function unloaded() {
		menuLoading = undefined;
		if (!asking) return; // a prefetch on hover says nothing
		asking = null;
		if (retried && navigator.onLine) return location.replace(reopenUrl());
		toast.show('Couldn’t open the editor. Check your connection.', {
			tone: 'danger',
			action: {
				label: 'Try again',
				onclick: () => {
					retried = true;
					openMenu(menuStep, menuAbout, menuOpener, menuAsked);
				}
			}
		});
	}

	/** What reopens the menu after a reload: its step, or the edit it opened over, on this version. */
	function reopenUrl(): string {
		const version = page.url.searchParams.get('v');
		const kind = menuAsked ?? (menuStep === 'exercise' ? 'exercise' : 'change');
		const asked = [version && `v=${version}`, `edit=${kind}`, menuAbout && `exercise=${menuAbout}`];
		return `?${asked.filter(Boolean).join('&')}`;
	}

	function showMenu() {
		asking = null;
		// Focus goes to the opener first, so the menu hands it back there (Safari does not focus a
		// tapped button).
		menuOpener?.focus({ preventScroll: true });
		menuOpen = true;
	}

	/** Open the menu at a step, and the edit over it when one is asked for. */
	function openMenu(
		step: MenuStep,
		about: string | null,
		opener: HTMLElement | undefined,
		asked: EditKind | null = null
	) {
		menuStep = step;
		menuAbout = about;
		menuOpener = opener;
		menuAsked = asked;
		asking = step === 'change' ? 'change' : `exercise:${about}`;
		if (Menu) showMenu();
		else loadMenu();
	}

	/** The menu has closed since it opened: its opener may yet leave the page. */
	let menuWasClosed = false;

	/** No sheet is open and the focus is on the body, or in a sheet that has closed. */
	function focusNowhere(): boolean {
		if (document.querySelector('dialog[open]')) return false;
		const at = document.activeElement;
		return !at || at === document.body || !!at.closest('dialog');
	}

	/**
	 * Focus is nowhere, with no sheet open, because the menu's opener has left the page (a skipped
	 * session has no Change): Back takes it, again on the next frames while WebKit refuses a focus
	 * made just after a modal closed (focus-return.ts). While a sheet is still closing, its own
	 * focus return comes first.
	 */
	function backIfLost() {
		if (backLink && !menuOpener?.isConnected && focusNowhere()) {
			returnFocus(backLink, focusNowhere);
		}
	}

	/**
	 * The menu closed: a `?edit=` URL goes back to the screen's own (on the version shown), and
	 * focus goes to Back if its opener is gone once the sheet has handed the focus back
	 * (BottomSheet's 420 ms at most): the opener left first, as a fast reload after a skip takes
	 * Change away.
	 */
	function menuClosed() {
		if (session && page.url.searchParams.has('edit')) {
			const screen = resolve('/(app)/train/session/[key]', { key: session.lineage });
			const version = page.url.searchParams.get('v');
			// eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved above, with its ?v
			replaceState(version ? `${screen}?v=${version}` : screen, {});
		}
		menuWasClosed = true;
		setTimeout(backIfLost, 500);
	}

	// The screen's data reloaded (a save invalidates it): the menu's opener may leave with it after
	// the sheet has handed it the focus, as a slow reload after a skip takes Change away, and the
	// focus drops to the body.
	$effect(() => {
		if (session && menuWasClosed) backIfLost();
	});

	onMount(() => {
		const asked = page.url.searchParams.get('edit');
		if (!asked || !session) return;
		// Only a lineage the screen has: an exercise's row is there.
		const lineage = page.url.searchParams.get('exercise');
		const exercise = session.exercises.some((e) => e.lineage === lineage) ? lineage : null;
		// The opener a tap would have been, so focus goes back to it: the exercise's row, or Change.
		const row = (exercise && rows[exercise]) || changeButton;
		// An exercise's step opens on any session, read-only once it can no longer change; the
		// menu's first step and the edits only while it can.
		if (asked === 'exercise') {
			if (exercise) openMenu('exercise', exercise, row);
		} else if (!canChange) {
			return;
		} else if (asked === 'change') {
			openMenu('change', null, changeButton);
		} else if (isEdit(asked)) {
			// An edit of one exercise opens on its step; the session's own edits on the menu's first.
			const onExercise = (asked === 'adjust' || asked === 'swap') && exercise !== null;
			if (onExercise) openMenu('exercise', exercise, row, asked);
			else openMenu('change', null, changeButton, asked);
		}
	});
</script>

<svelte:head>
	<title>{session?.title ?? 'Session'} · Train · Performance Coach</title>
</svelte:head>

<!-- Instrument v2 (Paper, 4 · Train "A session"): what this session is, in its title and one
     line, then one plain row per exercise, run part or metric, and the one action at the foot.
     Every change starts from Change, top right. A readable screen: one column at every width
     until the desk's split (v2/08c). -->
<div class="session" data-layout="readable" data-testid={session ? 'session-detail' : undefined}>
	<div class="top">
		<a
			class="back-link"
			href={TRAIN}
			onclick={back}
			bind:this={backLink}
			data-testid="back-to-train"
		>
			<Icon name="chevron-left" size={16} /> Week
		</a>
		{#if session && canChange}
			<button
				type="button"
				class="change"
				aria-haspopup="dialog"
				aria-busy={asking === 'change'}
				onpointerdown={loadMenu}
				onpointerenter={loadMenu}
				onclick={(event) => openMenu('change', null, event.currentTarget)}
				bind:this={changeButton}
				data-testid="change-session">Change</button
			>
		{/if}
	</div>

	{#if session}
		<header class="head">
			<h1>{session.title}</h1>
			<p class="when" data-testid="session-when">
				{#each session.whenParts as part, i (i)}{i ? ' · ' : ''}{#if part.status}<span
							data-testid="session-status">{part.text}</span
						>{:else}{part.text}{/if}{/each}
			</p>
		</header>

		<!-- An older version and a skipped session say so above the rows. -->
		{#if session.older}
			{@const older = session.older}
			<div class="notice">
				<Notice icon="clock" title="Older version · read-only" data-testid="older-version">
					Version {older.number} of your plan, as it was then.
					{#if older.inCurrent}
						<a
							class="current"
							href={resolve('/(app)/train/session/[key]', { key: session.lineage })}
							data-testid="current-version">See the current version</a
						>
					{:else}
						Your current plan no longer has this session.
					{/if}
				</Notice>
			</div>
		{/if}
		{#if session.status === 'skipped'}
			<div class="notice">
				<Notice icon="close" title="Skipped" data-testid="session-skipped">
					It’s off your week and stays as it was planned: a skipped session can’t be moved or
					changed. The reason, if you gave one, is kept with the change.
					<a class="current" href={resolve('/(app)/train/history/[[version]]', {})}
						>See why in History</a
					>
				</Notice>
			</div>
		{/if}

		<!-- A strength session's exercises, each a row that opens Change on it (its words, and its
		     edits while the session can change); a run's parts or a class's metrics, each a plain
		     row. Their words are the server's (session-words.ts). -->
		{#if session.exercises.length || session.rows.length}
			<div class="rows" data-testid="session-rows">
				{#each session.exercises as exercise (exercise.lineage)}
					<button
						type="button"
						class="exercise"
						aria-haspopup="dialog"
						aria-busy={asking === `exercise:${exercise.lineage}`}
						onpointerdown={loadMenu}
						onpointerenter={loadMenu}
						onclick={(event) => openMenu('exercise', exercise.lineage, event.currentTarget)}
						bind:this={rows[exercise.lineage]}
						data-testid="exercise"
					>
						<span class="name">
							{#if exercise.label}<span class="label"
									><span class="visually-hidden">Superset </span>{exercise.label}</span
								>{/if}
							<span class="title" data-testid="exercise-name">{exercise.name}</span>
							{#if exercise.swapped}<span class="swapped" data-testid="exercise-swapped"
									>{exercise.swapped}</span
								>{/if}
						</span>
						<span class="sets">{exercise.line.sets}</span>
						<span class="load" class:quiet={exercise.line.loadQuiet} data-testid="exercise-load"
							>{exercise.line.load ?? ''}</span
						>
					</button>
				{/each}
				{#each session.rows as row, i (i)}
					<div class="fact" data-testid="session-row">
						<span class="label">{row.label}</span>
						<span class="value" class:strong={row.strong}
							>{row.value}{#if row.detail}
								<span class="detail">{row.detail}</span>{/if}</span
						>
					</div>
				{/each}
			</div>
		{/if}

		<!-- Why a done or a passed session stays as it is: Change is gone. -->
		{#if edits?.locked && session.status !== 'skipped'}
			<p class="lead" data-testid="session-lead">{edits.locked}</p>
		{/if}

		{#if session.instructions || session.notes}
			<div class="coach">
				{#if session.instructions}<p>{session.instructions}</p>{/if}
				{#if session.notes}<p>{session.notes}</p>{/if}
			</div>
		{/if}

		{#if session.baseline}
			<div class="callout">
				<BaselineCallout {...session.baseline} data-testid="baseline-callout" />
			</div>
		{/if}

		{#if action}
			<div class="foot">
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- app paths from start-link.ts and the resume bar -->
				<a class="go" class:primary={action.primary} href={action.href} data-testid={action.id}
					>{action.label}</a
				>
			</div>
		{/if}

		<!-- The menu every edit opens from, over the page; its code arrives on the first tap. -->
		{#if Menu}
			<Menu
				bind:open={menuOpen}
				bind:step={menuStep}
				bind:about={menuAbout}
				{session}
				asked={menuAsked}
				onclose={menuClosed}
			/>
		{/if}
	{:else if data.state === 'error'}
		<PageHeader title="Session" eyebrow="Train" />
		<Surface padding="none" radius="xl">
			<EmptyState
				icon="alert"
				tone="combat"
				title={data.error.title}
				description={data.error.description}
				data-testid="session-error"
			>
				{#snippet actions()}
					<!-- Train's inline Retry (its plate notice), not a Button: the route stays in budget. -->
					<button
						type="button"
						class="retry"
						aria-busy={reloading}
						disabled={reloading}
						onclick={reload}
						data-testid="session-retry"
					>
						<Icon name="refresh" size={18} /> Retry
					</button>
				{/snippet}
			</EmptyState>
		</Surface>
	{/if}
</div>

<style>
	/* The screen fills the window above the tab bar, so the action stands at its foot (Today's). */
	.session {
		display: flex;
		flex-direction: column;
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top) - var(--space-12));
	}

	/* Back, and Change at the end: secondary words with 44 px targets. */
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: var(--touch-target);
		margin-top: var(--space-3);
	}

	.top > .back-link {
		margin-top: 0;
	}

	.change {
		display: inline-flex;
		align-items: center;
		justify-content: flex-end;
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		transition: color var(--duration-fast) var(--ease-standard);
	}

	/* The menu's code on the way: a beat later, so a fast fetch shows nothing. */
	:is(.change, .exercise)[aria-busy='true'] {
		cursor: progress;
		animation: busy var(--duration-base) var(--ease-standard) 150ms forwards;
	}

	@keyframes busy {
		to {
			opacity: 0.6;
		}
	}

	.head {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	h1 {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	.when {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.notice {
		padding-top: var(--space-7);
	}

	/* The notice styles its links (accent, underlined): on a line of its own, a 44 px target. */
	.current {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
		margin-bottom: calc(var(--space-2) * -1);
		font-weight: var(--weight-semibold);
	}

	/* Plain 60 px rows (Paper), a hairline under each but the last. */
	.rows {
		display: grid;
		padding-top: var(--space-9);
	}

	.rows > :not(:last-child) {
		border-bottom: 1px solid var(--color-hairline);
	}

	.exercise,
	.fact {
		display: flex;
		align-items: center;
		min-height: 3.75rem; /* 60, Paper */
	}

	/* An exercise: its name (a superset's 'A1' before it, 'This session only' under it), then
	   its sets and its load, right-aligned in two fixed columns. */
	.exercise {
		width: 100%;
		padding-block: var(--space-2);
		text-align: start;
		color: var(--color-text);
	}

	.exercise:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
		border-radius: var(--radius-sm);
	}

	.name {
		flex: 1;
		min-width: 0;
		padding-right: var(--space-2);
		font: var(--type-row);
		overflow-wrap: anywhere;
		transition: color var(--duration-fast) var(--ease-standard);
	}

	/* 8 px before the name (Paper): 4 px and the word space screen readers need. */
	.name > .label {
		margin-right: var(--space-1);
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18 */
		font-variant-numeric: tabular-nums;
		color: var(--color-text-secondary);
	}

	.swapped {
		display: block;
		font: var(--type-caption);
		color: var(--color-text-secondary);
	}

	.sets,
	.load {
		flex: none;
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18 */
		font-variant-numeric: tabular-nums;
		color: var(--color-text-secondary);
		text-align: end;
		white-space: nowrap;
	}

	.sets {
		min-width: 4rem; /* 64, Paper's phone */
	}

	.load {
		min-width: 4.75rem; /* 76, Paper's phone */
	}

	/* 'find it': a load not yet known. */
	.load.quiet {
		color: var(--color-text-tertiary);
	}

	/* A run's part or a class's metric: its label, and its value at the end (a run part's pace
	   and effort under it). */
	.fact {
		gap: var(--space-4);
	}

	.fact:has(.detail) {
		padding-block: var(--space-2);
	}

	.fact > .label {
		flex: 1;
		font: var(--type-secondary);
		line-height: 1.2; /* 15/18 */
		color: var(--color-text-secondary);
	}

	.value {
		min-width: 0;
		font: var(--type-row);
		color: var(--color-text);
		text-align: end;
		overflow-wrap: anywhere;
	}

	.value.strong {
		font-weight: var(--weight-semibold);
	}

	.detail {
		display: block;
		font: var(--type-caption);
		color: var(--color-text-secondary);
	}

	.lead {
		padding-top: var(--space-7);
		font: var(--type-body);
		color: var(--color-text);
	}

	/* The coach's words for the session: its instructions, then its notes. */
	.coach {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-7);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.callout {
		padding-top: var(--space-7);
	}

	/* The one action, at the column's foot: amber for today's session or Resume, quiet otherwise.
	   Drawn here, so the screen ships no Button. */
	.foot {
		margin-top: auto;
		padding-top: var(--space-7);
		padding-bottom: var(--space-11);
	}

	.go {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		min-height: 3.75rem; /* 60, Paper */
		padding: 0 var(--space-5);
		border-radius: var(--radius-md);
		background: var(--color-surface-2);
		font: var(--type-button);
		color: var(--color-text);
		transition:
			background-color var(--duration-fast) var(--ease-standard),
			transform var(--duration-fast) var(--ease-out);
	}

	.go.primary {
		background: var(--color-accent);
		color: var(--color-on-accent);
	}

	.go:focus-visible {
		outline-offset: 2px;
	}

	.go:active {
		transform: scale(0.97);
	}

	@media (hover: hover) and (pointer: fine) {
		.change:hover {
			color: var(--color-text);
		}

		.exercise:hover .name {
			color: var(--color-text-secondary);
		}

		.go:hover {
			background: var(--color-surface-3);
		}

		.go.primary:hover {
			background: var(--color-accent-hover);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.go:active {
			transform: none;
		}
	}

	/* An accent text action with a 44 × 44 px target, as Train's notices word their Retry. */
	.retry {
		display: inline-flex;
		align-items: center;
		gap: var(--space-1-5);
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		padding: 0 var(--space-3);
		font-size: var(--text-sm);
		font-weight: var(--weight-bold);
		color: var(--color-accent-text);
	}

	.retry:disabled {
		cursor: progress;
		opacity: 0.6;
	}

	@media (hover: hover) and (pointer: fine) {
		.retry:hover:not(:disabled) {
			text-decoration: underline;
			text-underline-offset: 3px;
		}
	}
</style>
