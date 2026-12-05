<script lang="ts">
	import { onMount } from 'svelte';
	import { afterNavigate, invalidateAll, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { deviceWorkout } from '#lib/client/workout/device-workout.svelte.ts';
	import Badge from '#lib/ui/components/Badge.svelte';
	import Chip from '#lib/ui/components/Chip.svelte';
	import EmptyState from '#lib/ui/components/EmptyState.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import PageHeader from '#lib/ui/components/PageHeader.svelte';
	import Section from '#lib/ui/components/Section.svelte';
	import Surface from '#lib/ui/components/Surface.svelte';
	import type { IconName } from '#lib/ui/icons/icons.ts';
	import BaselineCallout from '#lib/ui/program/BaselineCallout.svelte';
	import ExerciseBlock from '#lib/ui/program/ExerciseBlock.svelte';
	import RunSegments from '#lib/ui/program/RunSegments.svelte';
	import SessionDetails from '#lib/ui/program/SessionDetails.svelte';
	import type ChangeSheet from '#lib/ui/program/ChangeSheet.svelte';
	import type { MenuStep } from '#lib/ui/program/ChangeSheet.svelte';
	import type { EditKind } from '#lib/ui/program/EditSheetHost.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const session = $derived(data.state === 'session' ? data : null);
	const edits = $derived(session?.edits);

	/** Its status as SessionCard words it; a planned session shows none. */
	const STATUS: Record<string, { tone: 'neutral' | 'positive'; icon: IconName }> = {
		skipped: { tone: 'neutral', icon: 'close' },
		moved: { tone: 'neutral', icon: 'today' },
		completed: { tone: 'positive', icon: 'check' }
	};
	const status = $derived(session && STATUS[session.status]);

	/**
	 * Decision (desk-train-detail): on a desktop window the session details sit in the side column,
	 * except a class's: its metrics (rounds, sparring, focus) are what it asks of the owner, so they
	 * take the main column, where a lift's exercises and a run's steps go.
	 */
	const detailsInMain = $derived(!!session?.details.metrics.length);

	/**
	 * Start workout or Done · View, composed on the server (start-link.ts), or Resume when it is the
	 * workout in progress on this device, as the resume bar's idle probe read it
	 * (device-workout.svelte.ts): resumeLink's rule, written out because importing it would cost
	 * this route a chunk. The screen never opens the database itself.
	 */
	const go = $derived(
		session?.start && deviceWorkout.active?.plannedLineage === session.lineage
			? {
					id: 'resume-workout',
					label: 'Resume',
					href: deviceWorkout.active.href,
					icon: 'play' as const
				}
			: session?.start
	);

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
	// same).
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
	/** The menu's openers, for an arrival's `?edit=`: Change, and each exercise's pill by lineage. */
	let changeButton = $state<HTMLButtonElement>();
	const pills: Record<string, HTMLButtonElement> = {};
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

	/** What reopens the menu after a reload: its step, or the edit it opened over. */
	function reopenUrl(): string {
		const kind = menuAsked ?? (menuStep === 'exercise' ? 'exercise' : 'change');
		return menuAbout ? `?edit=${kind}&exercise=${menuAbout}` : `?edit=${kind}`;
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

	/**
	 * Focus is on the body, with no sheet open, because the menu's opener has left the page (a
	 * skipped session has no Change): Back takes it. While a sheet is still closing, its own focus
	 * return comes first.
	 */
	function backIfLost() {
		const at = document.activeElement;
		const nowhere = !at || at === document.body;
		if (nowhere && !menuOpener?.isConnected && !document.querySelector('dialog[open]')) {
			backLink?.focus();
		}
	}

	/**
	 * The menu closed: a `?edit=` URL goes back to the screen's own, and focus goes to Back if its
	 * opener is gone once the sheet has handed the focus back (BottomSheet's 420 ms at most): the
	 * opener left first, as a fast reload after a skip takes Change away.
	 */
	function menuClosed() {
		if (session && page.url.searchParams.has('edit')) {
			replaceState(resolve('/(app)/train/session/[key]', { key: session.lineage }), {});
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
		if (!asked || !session?.edits || session.edits.locked) return;
		// Only a lineage the screen has: an exercise's Change is there.
		const lineage = page.url.searchParams.get('exercise');
		const exercise = session.exercises.some((e) => e.lineage === lineage) ? lineage : null;
		// The opener a tap would have been, so focus goes back to it: the exercise's pill, or Change.
		const pill = (exercise && pills[exercise]) || changeButton;
		if (asked === 'change') {
			openMenu('change', null, changeButton);
		} else if (asked === 'exercise') {
			if (exercise) openMenu('exercise', exercise, pill);
		} else if (isEdit(asked)) {
			// An edit of one exercise opens on its step; the session's own edits on the menu's first.
			const onExercise = (asked === 'adjust' || asked === 'swap') && exercise !== null;
			if (onExercise) openMenu('exercise', exercise, pill, asked);
			else openMenu('change', null, changeButton, asked);
		}
	});
</script>

<svelte:head>
	<title>{session?.title ?? 'Session'} · Train · Performance Coach</title>
</svelte:head>

<a class="back-link" href={TRAIN} onclick={back} bind:this={backLink} data-testid="back-to-train">
	<Icon name="chevron-left" size={16} /> Train
</a>

{#if session}
	<PageHeader title={session.title} eyebrow={session.when} />

	<!-- Wide from 1024 px (docs/design-system.md, Responsive layout → Screens): the side column
	     (what it is and what can change) beside the main one (what to do). Below that the columns
	     are no boxes, so the phone's one column reads in the same order. -->
	<div class="stack" data-layout="wide" data-testid="session-detail">
		<div class="meta">
			<Chip tone={session.tone}>{session.discipline}</Chip>
			{#if session.baseline}<Badge icon="target">Baseline</Badge>{/if}
			{#if status}
				<Badge tone={status.tone} icon={status.icon} data-testid="session-status">
					{session.statusWords}
				</Badge>
			{/if}
		</div>

		{#if session.older}
			{@const older = session.older}
			<div class="banner">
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

		<div class="side" data-testid="session-side">
			{#if go}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- app paths from start-link.ts and the resume bar -->
				<a class="edit go" class:done={go.icon === 'check'} href={go.href} data-testid={go.id}>
					<Icon name={go.icon} size={20} />
					{go.label}
				</a>
			{/if}

			{#if session.status === 'skipped'}
				<Notice icon="close" title="Skipped" data-testid="session-skipped">
					It’s off your week and stays as it was planned: a skipped session can’t be moved or
					changed. The reason, if you gave one, is kept with the change.
					<a class="current" href={resolve('/(app)/train/history/[[version]]', {})}
						>See why in History</a
					>
				</Notice>
			{:else if edits}
				<div class="edits" role="group" aria-label="Change this session">
					<button
						type="button"
						class="edit"
						disabled={!!edits.locked}
						aria-haspopup="dialog"
						aria-busy={asking === 'change'}
						aria-describedby={edits.locked ? 'edits-locked' : undefined}
						onpointerdown={loadMenu}
						onpointerenter={loadMenu}
						onclick={(event) => openMenu('change', null, event.currentTarget)}
						bind:this={changeButton}
						data-testid="change-session"
					>
						<Icon name="pencil" size={20} />
						Change
					</button>
					{#if edits.locked}<p class="locked" id="edits-locked">{edits.locked}</p>{/if}
				</div>
			{/if}

			{#if !detailsInMain}
				<SessionDetails details={session.details} data-testid="session-facts" />
			{/if}

			{#if session.baseline}
				<BaselineCallout {...session.baseline} data-testid="baseline-callout" />
			{/if}
		</div>

		<div class="main" data-testid="session-main">
			{#if detailsInMain}
				<SessionDetails details={session.details} data-testid="session-facts" />
			{/if}

			{#if session.instructions || session.notes}
				<div class="notes">
					{#if session.instructions}<p>{session.instructions}</p>{/if}
					{#if session.notes}<p>{session.notes}</p>{/if}
				</div>
			{/if}

			{#if session.exercises.length}
				<Section title="Exercises" gap="md" data-testid="exercises">
					{#each session.exercises as exercise (exercise.lineage)}
						<ExerciseBlock {exercise} data-testid="exercise">
							{#snippet action()}
								{#if session.adjust?.kind === 'strength' || session.swaps}
									<div class="exercise-edits">
										<!-- One pill for the exercise's edits: its menu step offers Adjust and Swap. -->
										<button
											type="button"
											class="edit small"
											aria-haspopup="dialog"
											aria-label={`Change ${exercise.name}`}
											aria-busy={asking === `exercise:${exercise.lineage}`}
											onpointerdown={loadMenu}
											onpointerenter={loadMenu}
											onclick={(event) =>
												openMenu('exercise', exercise.lineage, event.currentTarget)}
											bind:this={pills[exercise.lineage]}
											data-testid="change-exercise"
										>
											<Icon name="pencil" size={18} />
											Change
										</button>
									</div>
								{/if}
							{/snippet}
						</ExerciseBlock>
					{/each}
				</Section>
			{/if}

			{#if session.steps.length}
				<Section title="The run" data-testid="run">
					<Surface>
						<RunSegments label={session.title} steps={session.steps} />
					</Surface>
				</Section>
			{/if}
		</div>
	</div>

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

<style>
	.stack {
		display: grid;
		gap: var(--space-6);
	}

	/* On a phone or a tablet the columns are no boxes: their parts are the stack's, in order. */
	.side,
	.main {
		display: contents;
	}

	/*
	 * Desktop (wide): the chips span the content; the side column (the edits, the details, the
	 * baseline callout), at least --content-list, sits left of the main column (the exercises, the
	 * run, a class's metrics), at most the readable width. Side first, as in the markup, so Tab and
	 * the eye go the same way. An older version's banner tops the main column.
	 */
	@media (width >= 64rem) {
		.stack {
			grid-template-columns: minmax(var(--content-list), 1fr) minmax(0, var(--content-readable));
			grid-template-areas: 'meta meta' 'side main';
			column-gap: var(--space-8);
			align-items: start;
		}

		.stack:has(> .banner) {
			grid-template-areas: 'meta meta' 'side banner' 'side main';
		}

		.meta {
			grid-area: meta;
		}

		.banner {
			grid-area: banner;
		}

		.side,
		.main {
			display: grid;
			gap: var(--space-6);
			min-width: 0;
		}

		.side {
			grid-area: side;
		}

		.main {
			grid-area: main;
		}
	}

	/* Under the title, the eyebrow and the title already spaced by PageHeader. */
	.meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
		margin-top: calc(var(--space-3) * -1);
	}

	.notes {
		display: grid;
		gap: var(--space-2);
		font-size: var(--text-sm);
		line-height: var(--leading-normal);
		color: var(--color-text-secondary);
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

	/* The edit row: quiet pill actions with a 44 px target, as Button's secondary variant looks,
	   drawn here so the screen ships no Button. */
	.edits {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2) var(--space-3);
	}

	.edit {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
		min-height: var(--touch-target);
		padding: 0 var(--space-5) 0 var(--space-4);
		border: 1px solid var(--color-border);
		border-radius: var(--radius-full);
		background: var(--color-surface-2);
		font-size: var(--text-sm);
		font-weight: var(--weight-semibold);
		color: var(--color-text);
		transition:
			background-color var(--duration-fast) var(--ease-standard),
			transform var(--duration-fast) var(--ease-out);
	}

	/* Start or Resume: the screen's one primary action, the width of the column. */
	.go {
		justify-content: center;
	}

	.go:not(.done) {
		border-color: transparent;
		background: var(--color-accent);
		color: var(--color-on-accent);
	}

	.edit:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	.edit:active:not(:disabled) {
		transform: scale(0.97);
	}

	.edit:disabled {
		cursor: not-allowed;
		opacity: 0.5;
	}

	/* Its sheet's code on the way: a beat later, so a fast fetch shows nothing. */
	.edit[aria-busy='true'] {
		cursor: progress;
		animation: busy var(--duration-base) var(--ease-standard) 150ms forwards;
	}

	@keyframes busy {
		to {
			opacity: 0.6;
		}
	}

	@media (hover: hover) and (pointer: fine) {
		.edit:hover:not(:disabled) {
			background: var(--color-surface-3);
		}

		.go:not(.done):hover {
			background: var(--color-accent-hover);
		}
	}

	/* Beside an exercise's name: the same quiet pills, a step smaller. */
	.exercise-edits {
		display: flex;
		flex: none;
		gap: var(--space-2);
	}

	.small {
		flex: none;
		gap: var(--space-1-5);
		padding: 0 var(--space-4) 0 var(--space-3);
	}

	.locked {
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	/* The notice styles its links (accent, underlined): on a line of its own, a 44 px target. */
	.current {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
		margin-bottom: calc(var(--space-2) * -1);
		font-weight: var(--weight-semibold);
	}
</style>
