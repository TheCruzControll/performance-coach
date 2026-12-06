<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { afterNavigate, invalidateAll, replaceState } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { deviceWorkout } from '#lib/client/workout/device-workout.svelte.ts';
	import Icon from '#lib/ui/components/Icon.svelte';
	import { returnFocus } from '#lib/ui/focus-return.ts';
	import type ChangeSheet from '#lib/ui/program/ChangeSheet.svelte';
	import type { MenuStep } from '#lib/ui/program/ChangeSheet.svelte';
	import type { EditKind } from '#lib/ui/program/EditSheetHost.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type { PageProps } from './$types';
	import { footAction } from './foot.ts';
	import WeekColumn from './WeekColumn.svelte';

	let { data }: PageProps = $props();

	const session = $derived(data.state === 'session' ? data : null);
	/** The session's week, beside it from 1024 px (v2/08c); none on an older version or a failed read. */
	const week = $derived(session?.week ?? null);
	const edits = $derived(session?.edits);
	/** Change is offered while the session can change, and only then. */
	const canChange = $derived(!!edits && !edits.locked);
	const skipped = $derived(session?.status === 'skipped');
	const done = $derived(session?.status === 'completed');
	/** The exercises drawn as rows: none once skipped, whose rows are what it was ('It was'). */
	const exercises = $derived(skipped ? [] : (session?.exercises ?? []));
	/** The tab's title, which SvelteKit's route announcer reads: the session's, or the error's. */
	const heading = $derived(data.state === 'session' ? data.title : data.error.title);

	/**
	 * The one action at the foot (foot.ts): Resume for the workout in progress on this device,
	 * Start (amber on its day) or Start it today; none once done, skipped or on an older version.
	 * The screen never opens the database itself.
	 */
	const action = $derived(session && footAction(session, deviceWorkout.active));

	/** What a baseline week's strength session says while its loads are still to find (Paper). */
	const BASELINE_LEAD = 'No weights yet. Work up to each lift’s target effort, and log it.';

	/** An older version's sentence: which version, and whether the current plan still has it. */
	const olderWords = $derived.by(() => {
		const older = session?.older;
		if (!older) return null;
		const gone = older.inCurrent ? '' : ' Your current plan no longer has this session.';
		return `Version ${older.number} of your plan, as it was then.${gone}`;
	});

	/**
	 * The one sentence under the rows (Paper, 4 · Train row 3): why a done or a passed session
	 * stays as it is (EDITS_LOCKED, from the server), else how a baseline week finds its loads. An
	 * older version and a skipped session say so above the rows instead.
	 */
	const lead = $derived.by(() => {
		if (!session || session.older || skipped) return null;
		return edits?.locked ?? (session.baseline ? BASELINE_LEAD : null);
	});

	/**
	 * The one link row after the rows: the current version from an older one (when it still has
	 * the session), Changes from a skipped session, the workout from a done one, else a baseline
	 * week's why.
	 */
	const more = $derived.by(() => {
		if (!session) return null;
		if (session.older) return session.older.inCurrent ? 'current' : null;
		if (skipped) return 'changes';
		if (session.start?.id === 'done-workout') return 'done';
		return session.baseline ? 'baseline' : null;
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
	let title = $state<HTMLElement>();
	let retryButton = $state<HTMLButtonElement>();

	/**
	 * Try again on a failed load: busy while it reloads, and never left so if the reload rejects.
	 * Loaded, Try again leaves the page and focus would drop to the body: the session's title takes
	 * it. Failed again, Try again has it back (disabled while busy, it lost it).
	 */
	async function reload() {
		reloading = true;
		try {
			await invalidateAll();
		} finally {
			reloading = false;
		}
		await tick();
		if (session) title?.focus();
		else if (document.activeElement === document.body) retryButton?.focus();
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
	 * made just after a modal closed (focus-return.ts). At a desk beside the week, where Back is
	 * not drawn (the rail is the way back), the session's title takes it. While a sheet is still
	 * closing, its own focus return comes first.
	 */
	function backIfLost() {
		const drawn = backLink?.getClientRects().length ? backLink : title;
		if (drawn && !menuOpener?.isConnected && focusNowhere()) {
			returnFocus(drawn, focusNowhere);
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
		// Only a lineage the screen draws as a row (none once skipped): its row is there.
		const lineage = page.url.searchParams.get('exercise');
		const exercise = exercises.some((e) => e.lineage === lineage) ? lineage : null;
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
	<title>{heading} · Train · Performance Coach</title>
</svelte:head>

<!-- Instrument v2 (Paper, 4 · Train "A session"): what this session is, in its title and one
     line, then one plain row per exercise, run part or metric, and the one action at the foot.
     Every change starts from Change, top right. A readable screen below 1024 px; from there the
     session sits beside its week (Paper, 11 · Desktop "Train", v2/08c), in a measure of its own,
     and stays one readable column when there is no week to show (an older version, a failed
     read). The week comes first, so Tab goes from the rail through the week to Change. -->
<div
	class="session"
	data-layout={week ? 'wide' : 'readable'}
	data-split={week ? '' : undefined}
	data-testid={session ? 'session-detail' : undefined}
>
	{#if session && week}
		<WeekColumn {week} current={session.lineage} />
	{/if}
	<div class="column" data-testid="session-column">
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
			<!-- A skipped session's rows are what it was ('It was', the server's), not its exercises.
		     The title takes the focus after Try again loads the session. -->
			<header class="head">
				<h1 class:skipped tabindex="-1" bind:this={title}>{session.title}</h1>
				<p class="when" data-testid="session-when">
					{#each session.whenParts as part, i (i)}{i ? ' · ' : ''}{#if part.status}<span
								data-testid="session-status">{part.text}</span
							>{:else}{part.text}{/if}{/each}
				</p>
			</header>

			<!-- An older version and a skipped session say so first, in one sentence above the rows. -->
			{#if olderWords}
				<p class="lead" data-testid="older-version">{olderWords}</p>
			{:else if skipped}
				<p class="lead" data-testid="session-skipped">
					It stays in the plan as it was. A skipped session can’t be moved or changed.
				</p>
			{/if}

			<!-- A strength session's exercises, each a row that opens Change on it (its words, and its
		     edits while the session can change); a run's parts or a class's metrics, each a plain
		     row. Their words are the server's (session-words.ts). Done, they are quiet, each with a
		     tick. -->
			{#if exercises.length || session.rows.length}
				<div class="rows" class:done data-testid="session-rows">
					{#each exercises as exercise (exercise.lineage)}
						<button
							type="button"
							class="exercise"
							class:done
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
							{#if done}<span class="tick"><Icon name="check" size={16} /></span>{/if}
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

			<!-- Why a done or a passed session stays as it is (Change is gone), or how a baseline
		     week's loads are found. -->
			{#if lead}
				<p class="lead" data-testid="session-lead">{lead}</p>
			{/if}

			{#if session.instructions || session.notes}
				<div class="coach">
					{#if session.instructions}<p>{session.instructions}</p>{/if}
					{#if session.notes}<p>{session.notes}</p>{/if}
				</div>
			{/if}

			<!-- The one link row (Paper, 4 · Train "A baseline session", "A done session", "A skipped
		     session"). A baseline week's why opens in place, with no JavaScript. -->
			{#if more}
				<div class="more">
					{#if more === 'current'}
						<a
							class="link"
							href={resolve('/(app)/train/session/[key]', { key: session.lineage })}
							data-testid="current-version"
						>
							See the current version {@render chevron()}
						</a>
					{:else if more === 'changes'}
						<a class="link changes" href={resolve('/(app)/train/history/[[version]]', {})}>
							See it in Changes {@render chevron()}
						</a>
					{:else if more === 'done' && session.start}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- an app path from start-link.ts -->
						<a class="link" href={session.start.href} data-testid="done-workout">
							See the workout {@render chevron()}
						</a>
					{:else if session.baseline}
						<details class="baseline" data-testid="baseline-callout">
							<summary class="link">What a baseline week is for {@render chevron()}</summary>
							<div class="why">
								<p>{session.baseline.lead}</p>
								<ol>
									{#each session.baseline.points as point, i (i)}<li>{point}</li>{/each}
								</ol>
							</div>
						</details>
					{/if}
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
			<!-- One statement at the column's foot and the one thing to do (Train's state, v2/07a1):
		     the screen's heading, since there is no session to title it. -->
			<section class="state" data-testid="session-error" aria-labelledby="session-error-title">
				<h1 id="session-error-title" class="statement">{data.error.title}</h1>
				<p class="said">{data.error.description}</p>
				<!-- The strong text link (an error line's Try again), not a Button: the route stays in
			     budget. -->
				<button
					type="button"
					class="text-link again"
					data-strong
					aria-busy={reloading}
					disabled={reloading}
					onclick={reload}
					bind:this={retryButton}
					data-testid="session-retry">Try again</button
				>
			</section>
		{/if}
	</div>
</div>

{#snippet chevron()}
	<Icon name="chevron-right" size={14} class="chevron" />
{/snippet}

<style>
	/* The screen fills the window above the tab bar, so the action stands at its foot (Today's).
	   The week beside it is not drawn below 1024 px (WeekColumn). */
	.session {
		display: flex;
		flex-direction: column;
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top) - var(--space-12));
	}

	/* The session's own column: the whole screen below 1024 px. */
	.column {
		display: flex;
		flex: 1 0 auto;
		flex-direction: column;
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

	/* A skipped session's title steps back (Paper, "A skipped session"). */
	h1.skipped {
		color: var(--color-text-tertiary);
	}

	.when {
		font: var(--type-body);
		color: var(--color-text-secondary);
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

	/* Done (Paper, "A done session"): the name and load secondary, the sets tertiary, and a tick
	   in a 30 px slot at the end, as Train's week marks a done day. */
	.exercise.done .name,
	.rows.done .value {
		color: var(--color-text-secondary);
	}

	.exercise.done .sets {
		color: var(--color-text-tertiary);
	}

	.tick {
		display: flex;
		flex: none;
		justify-content: flex-end;
		width: 1.875rem; /* 30, Paper */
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

	/* The link row: its words, then the chevron at the end; a 44 px target. */
	.more {
		padding-top: var(--space-5);
	}

	.link {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: var(--touch-target);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		text-decoration: none;
		cursor: pointer;
		transition: color var(--duration-fast) var(--ease-standard);
	}

	/* 'See it in Changes' (Paper, "A skipped session"): a 60 px row in the rows' words. */
	.link.changes {
		min-height: 3.75rem; /* 60, Paper */
		font: var(--type-row);
		color: var(--color-text);
	}

	.link :global(.chevron) {
		flex: none;
		color: var(--color-text-tertiary);
		transition: transform var(--duration-fast) var(--ease-out);
	}

	/* A baseline week's why: a native disclosure, its chevron turned while open. */
	summary.link {
		list-style: none;
	}

	summary.link::-webkit-details-marker {
		display: none;
	}

	.baseline[open] > summary :global(.chevron) {
		transform: rotate(90deg);
	}

	.why {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-2);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.why ol {
		display: grid;
		gap: var(--space-2);
		margin: 0;
		padding-left: var(--space-5);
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

		/* A done row's name is already secondary: it brightens instead. */
		.exercise.done:hover .name,
		.link:hover {
			color: var(--color-text);
		}

		.link.changes:hover {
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
		.go:active,
		.baseline[open] > summary :global(.chevron) {
			transform: none;
		}
	}

	/* The load failed (Train's state, v2/07a1): one statement at the column's foot, its lead,
	   and Try again. */
	.state {
		margin-top: auto;
		padding-top: var(--space-10);
		padding-bottom: var(--space-11);
	}

	.statement {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.said {
		padding: var(--space-3) 0 var(--space-7);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* The strong text link (.text-link[data-strong]) with a 44 px target. */
	.again {
		display: inline-flex;
		align-items: center;
		min-height: var(--touch-target);
		font: var(--type-button);
	}

	.again:disabled {
		cursor: progress;
		opacity: 0.6;
	}

	/*
	 * At a desk, beside its week (Paper, 11 · Desktop "Train"; v2/08c): the week's 440 px column,
	 * 56 px, then the session's 496 px column behind a hairline, its words 56 px in. The measure is
	 * the route's own, not layout.css's (the root layout's inlined sheet is at its budget): those
	 * 992 px inside the 28 px gutters, on <main> and on the root, so the shell places <main> and
	 * fixed chrome by it (--main-max). A narrower window narrows both columns alike.
	 */
	@media (width >= 64rem) {
		:global(#main:has(.session[data-split])) {
			--main-max: 65.5rem;
			max-width: 65.5rem;
		}

		:global(:root:has(#main .session[data-split])) {
			--main-max: 65.5rem;
		}

		.session[data-split] {
			display: grid;
			grid-template-columns: minmax(0, 27.5rem) minmax(0, 31rem);
			column-gap: var(--space-14);
			align-items: start;
		}

		/* The session's column: the line under the title starts its top line and Change ends it
		   (grid areas; the DOM order stays Back, Change, title, line), and the title is a
		   statement. Back is not drawn: the rail is the way back. */
		[data-split] > .column {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			grid-template-areas:
				'when change'
				'title title';
			align-content: start;
			align-self: stretch;
			padding-top: var(--space-3);
			padding-left: var(--space-14);
			border-left: 1px solid var(--color-hairline);
		}

		[data-split] > .column > * {
			grid-column: 1 / -1;
		}

		[data-split] :is(.top, .head) {
			display: contents;
		}

		[data-split] .back-link {
			display: none;
		}

		[data-split] .change {
			grid-area: change;
		}

		[data-split] .when {
			grid-area: when;
			align-self: center;
			font: var(--type-secondary);
		}

		[data-split] h1 {
			grid-area: title;
			padding: var(--space-10) 0 var(--space-3-5);
			font: var(--type-statement);
			letter-spacing: var(--tracking-statement);
		}

		[data-split] .rows {
			padding-bottom: var(--space-10);
		}

		[data-split] .sets {
			min-width: 4.5rem; /* 72, Paper's desktop */
		}

		[data-split] .load {
			min-width: 5rem; /* 80, Paper's desktop */
		}

		/* The action in the column's flow, 260 px at its start: right under the rows when it
		   follows them. */
		[data-split] .foot {
			margin-top: 0;
		}

		[data-split] .rows + .foot {
			padding-top: 0;
		}

		[data-split] .go {
			width: 16.25rem; /* 260, Paper */
		}
	}
</style>
