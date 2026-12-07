<!--
  @component
  The workout pages' shell, shared by the three prerendered workout routes (/workout,
  /workout/run, /workout/session). Outside (app): no tab bar or rail, so the thumb zone belongs to
  logging, and no shell applies the safe areas, so it does (header: --safe-top; content:
  --safe-left and --safe-right; foot: --safe-bottom).
  - It renders <main id='main'>, the root layout's skip-link target (prerendering needs it).
  - It restores the workout from IndexedDB alone (active.svelte.ts), loading the projection, the
    route's reducer table and the header's stopwatch (WorkoutClock.svelte) meanwhile: a skeleton
    that reserves the header, then the view, 'What did you do' (no workout), 'This browser can't keep a workout' or 'App
    updated — reload to continue'. A workout of another kind is sent to its own route first.
  - Once the first render (data-ready, which waits for the view and stopwatch chunks too, not
    only the restore) has painted, on every engine (afterPaint: WebKit has no idle callback), the
    store loads (its write path stays out of the first render) with the page's one sync engine
    (online.ts), which every change the store reports flushes, from any view or sheet; unmounting
    stops it. A tap that comes first waits for it (ActiveWorkout.write). RUM loads on idle, so
    INP is attributed to the workout route. data-store and performance.mark('pc:store-open',
    once per page) mark the store open; the view gets the active workout, to write through it.
    A workout the start flow began from a saved kit (kit-mark.ts) then has its fresh kit fetched
    in the background (kit-refresh.ts, loaded then). A fresh kit for an edited plan (replanned)
    shows 'Your plan changed' while nothing is done in the workout: Use the new plan discards it
    and starts the session again from the fresh kit.
  - The sync status loads after the engine (sync-ui.ts): the header's pill, which opens the
    sync sheet. After a 401 the page shows the signed-out state instead of the workout: no workout
    details, only the changes waiting. A page restored after a 401 (active.signedOut) shows none
    of it before the engine has said otherwise.
  - Finish and Discard: the header's More button opens the workout menu (WorkoutMenu.svelte, loaded
    with the store), and Finish (from it, the header's visible Finish once a set is logged,
    HeaderFinish.svelte, which loads with it, or the strength view's after the last exercise)
    the finish sheet (FinishSheet.svelte, loaded then). Done sends the finish through the store
    (finish.ts); online, once the server has it, the sheet opens its History detail. Otherwise
    the page shows its completed state (Summary.svelte, loaded then): the summary, read-only,
    from IndexedDB and the precache, so an offline reload keeps it, with 'View in History' once
    the workout has synced.
  - Nothing reads the URL while prerendering: the HTML is the same, data-free, for everyone.
  - prepaint: the page's current exercise, painted before the app starts from what this device
    kept (Prepaint.svelte, /workout's), in the skeleton's place while restoring; from 1024 px it
    takes the view's columns, so the view replaces it in place. Any phase but a workout in progress
    drops what the device kept (prepaint.ts).
  - start: /workout?start= or ?new=, which the page reads once mounted. The start flow's chunk
    (StartFlow.svelte) is shown instead of any workout, through the page's chunk loader, told
    whether the owner came from the app (`inApp`, for Before you start's Back, v2/10h); the
    page neither connects its own store nor sends a workout of another kind to its route. Before
    you start draws its own top line, so it hides this one while it shows (BeforeStart.svelte).
  - No workout on this device: the empty page (EmptyWorkout.svelte, 'What did you do') with no
    header (bare), its own × going back where the owner came from in the app, or to Today. The
    header's sync status moves into its top line once the outbox is not quiet (a discard still
    waiting to sync, offline or not), and stays, so the sync sheet stays reachable.
  - Layout: one column below 1024 px; from there the header spans the page, and the view's side
    and main columns sit side by side, centred, at --content-list beside --content-readable.
  - Each route passes the line at its top: the class page its `header` (WorkoutHeader.svelte), the
    strength and run routes their `focus` top line. The Shell imports neither, so no workout page
    carries the other's code: the Shell's stylesheet is inlined into all three prerendered pages
    and precached once more (docs/performance.md).
  - focus (the strength route, v2/10d, spec 3.1; the run's, v2/13d): the top line (TopLine.svelte:
    the menu's ghost ×, the sync status, the plain clock, which opens the clock's sheet,
    ClockSheet.svelte, loaded with the menu and rendered here while the strength or the run view is
    on screen; no title drawn, no Minimise, no visible Finish) in the header's place, the 28 px
    gutter, and, while the view (or its prepainted set) is on screen, a body that is one
    full-height column with no padding of its own, so the view's screens pad themselves and anchor
    at the foot; every other state keeps the body's gutter and the foot's inset, and from 1024 px
    the readable column inside them. At a desk (v2/10e) the view and its prepainted set are one
    390 px column centred across the window and down the room under the top line, which sits at
    the window's corners. Those rules are at the foot of this file, for both routes; the class
    page keeps the header, the 20 px gutter and its columns until v2/13f.
  - focus, finishing (v2/10g, spec 9): no finish sheet and no summary. Finish asked for shows Done
    (FinishScreen.svelte, loaded then) in the view's place, the view kept hidden under it so a rest
    or a hold it runs goes on, with the top line's way back in the ×'s place and no clock; once
    finished, the completed state is FinishScreen's Finished, the top line showing the sync status
    alone once a change has waited. Both are the view's full-height column, at a desk its centred
    one.
  - focus, a screen in the set's place (v2/11d, ActiveWorkout.aside): the strength view's All
    exercises. The top line holds its way back ('‹ Back squat') in the ×'s place, with no clock
    and no title of its own (the screen's heading is the page's one h1), and the sync word only
    while a change needs a look or a set is not saved; the set is kept under it, hidden.
  - Holding a key down on a control presses it once (FocusGuards.svelte, loaded with the menu, so no
    page's initial JS carries it): the repeats are ignored, so a held Enter on Done never goes on to
    the next screen's Done or Start, where the focus has moved. A tap that opens Done holds its
    pointer for half a second (D9, `finishSettling`), so a double tap's second click never lands
    on Finish.
  - focus, a view's own back (v2/13, ActiveWorkout.back): a screen that is not the workout's main
    one (the run's Segments, a class's How was it?) takes the ×'s place for a back link worded as
    it asks ('‹ Interval 3'), with no clock. A class has no clock in the line at all, whatever it
    shows: its clock is its screen. Finish asked for on a class is the view's to answer, never
    Done's.
-->
<script module lang="ts">
	// The header's stopwatch, which the first paint waits for: asked as the module is evaluated,
	// before the page hydrates, as the routes ask for their views. Handled when the Shell mounts.
	const clock = import.meta.env.SSR ? null : import('./WorkoutClock.svelte');
	clock?.catch(() => {});
</script>

<script lang="ts">
	import { onMount, tick, untrack, type Component, type Snippet } from 'svelte';
	import { afterNavigate } from '$app/navigation';
	import {
		ActiveWorkout,
		type ActiveSnapshot,
		type ChunkLoad
	} from '#lib/client/workout/active.svelte.ts';
	import { workoutPath } from '#lib/client/workout/kinds.ts';
	import { kitRefreshMarked } from '#lib/client/workout/kit-mark.ts';
	import type * as KitRefresh from '#lib/client/workout/kit-refresh.ts';
	import type { AnyTable } from '#lib/domain/workout/project.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import EmptyState from '#lib/ui/components/EmptyState.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import Skeleton from '#lib/ui/components/Skeleton.svelte';
	import EmptyWorkout from './EmptyWorkout.svelte';
	import type ClockSheetComponent from './ClockSheet.svelte';
	import type FinishScreenComponent from './FinishScreen.svelte';
	import type FocusGuardsComponent from './FocusGuards.svelte';
	import type FinishSheet from './FinishSheet.svelte';
	import type HeaderFinishComponent from './HeaderFinish.svelte';
	import type Summary from './Summary.svelte';
	import { afterPaint, chunkLoader } from './lazy.ts';
	import type * as SyncUi from './sync-ui.ts';
	import type TopLine from './TopLine.svelte';
	import type WorkoutClock from './WorkoutClock.svelte';
	import type WorkoutHeader from './WorkoutHeader.svelte';
	import type WorkoutMenu from './WorkoutMenu.svelte';

	interface Props {
		/**
		 * The strength route's focus mode (v2/10d): its top line (TopLine.svelte), drawn in the
		 * header's place, and the view's own full screen.
		 */
		focus?: typeof TopLine;
		/** The run and class pages' header (WorkoutHeader.svelte); without focus. */
		header?: typeof WorkoutHeader;
		/** Loads the route's reducer table (reducers/tables.ts): it decides the kind this page shows. */
		table: () => Promise<AnyTable>;
		/** The view: its side column (if any), then its main column, as siblings. */
		children: Snippet<[ActiveSnapshot, ChunkLoad, ActiveWorkout]>;
		/** A lazy view's chunk: the restoring skeleton stays until it has loaded. */
		ready?: () => Promise<unknown>;
		/** The start flow's chunk, once the page has read ?start or ?new. */
		start?: () => Promise<{ default: Component<{ load: ChunkLoad; inApp?: boolean }> }>;
		/** The current exercise painted before the app starts, shown while restoring. */
		prepaint?: Snippet;
	}

	let { focus: Focus, header: Header, table, children, ready, start, prepaint }: Props = $props();
	const focus = $derived(!!Focus);

	// A route's table never changes: read once.
	const active = new ActiveWorkout(untrack(() => table));
	const load = chunkLoader(() => active.stale());
	const restore = $derived(active.current);
	const view = $derived('snapshot' in restore ? restore.snapshot.view : null);
	let Completed = $state.raw<typeof Summary | null>(null);
	/** Focus mode's Done and Finished (FinishScreen.svelte), loaded when Finish is asked or done. */
	let Finished = $state.raw<typeof FinishScreenComponent | null>(null);
	let viewLoaded = $state(!untrack(() => ready));
	let Clock = $state.raw<typeof WorkoutClock | null>(null);
	const viewReady = $derived(viewLoaded && Clock !== null);
	const waiting = $derived(
		restore.phase === 'loading' ||
			restore.phase === 'elsewhere' ||
			(restore.phase === 'active' && !viewReady) ||
			(restore.phase === 'completed' && !(focus ? Finished : Completed))
	);
	let ui = $state.raw<typeof SyncUi | null>(null);
	let Menu = $state.raw<typeof WorkoutMenu | null>(null);
	/**
	 * The clock's sheet (v2/11a), which loads with the menu; opened by the top line's clock, and
	 * drawn while the strength view is on screen (it alone sets `active.strength`) or a run is (its
	 * clock is the same sheet, with no list rows: v2/13d).
	 */
	let ClockSheet = $state.raw<typeof ClockSheetComponent | null>(null);
	let clockOpen = $state(false);
	/** The header's visible Finish, which loads with the menu. */
	let HeaderFinish = $state.raw<typeof HeaderFinishComponent | null>(null);
	let Finish = $state.raw<typeof FinishSheet | null>(null);
	const sync = $derived(ui?.outboxStatus.current);
	const signedOut = $derived(sync?.state === 'signed-out' ? sync.waiting : null);
	/**
	 * The empty page shows the sync status from the first change it sees waiting, and keeps it
	 * (Saved, once synced), so the sync sheet it opens never goes from under the owner. Quiet until
	 * then: nothing to show.
	 */
	let syncWaited = $state(false);
	$effect(() => {
		if (sync && sync.state !== 'synced') syncWaited = true;
	});
	const hidden = $derived(signedOut !== null || (active.signedOut && !sync));
	let Start = $state.raw<Component<{ load: ChunkLoad; inApp?: boolean }> | null>(null);
	const starting = $derived(!!start && restore.phase !== 'app-updated');
	/** What the page may show of the workout: nothing once signed out, or while starting one. */
	const shown = $derived(hidden || start ? null : view);
	/** The empty page (EmptyWorkout.svelte) draws its own ×: no header there. */
	const bare = $derived(
		restore.phase === 'empty' && !waiting && !hidden && !starting && signedOut === null
	);
	/** Arrived from another page of the app, so the empty page's × goes back there. */
	let inApp = $state(false);
	afterNavigate(({ from, type }) => {
		if (type !== 'popstate') inApp = from !== null;
	});
	/** kit-refresh.ts once the fresh kit pins an edited plan's session (replanned). */
	let replanned = $state.raw<typeof KitRefresh | null>(null);
	const offerFresh = $derived(!!replanned && !!shown && replanned.untouched(shown));
	/** The view is on screen: in focus mode its screens pad themselves (every other state keeps the
	 * body's gutter and the foot's inset). */
	const viewShown = $derived(restore.phase === 'active' && viewReady && !hidden && !starting);
	// The view's seams (ActiveWorkout.back, .session) end with the view: one that forgot to clear
	// them on its way out never leaves a back link or class rows on the next screen.
	$effect(() => {
		if (!viewShown) active.leaveView();
	});
	/** Focus mode's Done (v2/10g, F1): Finish asked for, in the view's place, which it keeps. */
	const reviewing = $derived(
		focus && viewShown && active.finishing && Finished !== null && view?.workout.kind !== 'other'
	);
	/** Focus mode's Finished (F3): the completed state, as the view's screens draw. */
	const finishedShown = $derived(
		focus && restore.phase === 'completed' && Finished !== null && !hidden && !starting
	);
	/** Finished came from this page's Finish: its heading takes the focus. */
	let landed = $state(false);

	/**
	 * A change the server refused stays in the top line under a screen in the set's place
	 * (ActiveWorkout.aside): the sync word, when a change needs a look. (Departs from Paper D1, which
	 * draws none.) A set this device could not save never reaches the outbox, so the word would say
	 * 'Saved': the screen itself says so, with its Try again (ExercisesScreen `unsaved`).
	 */
	const asideNeedsLook = $derived(sync?.state === 'attention');

	/**
	 * The top line's way back, in the ×'s place (TopLine.svelte): Done's, else a screen in the set's
	 * place (ActiveWorkout.aside, All exercises v2/11d), else a view's own (ActiveWorkout.back).
	 */
	const topBack = $derived.by(() => {
		const { aside, back } = active;
		if (reviewing) return { label: 'Workout', testid: 'keep-going', onclick: keepGoing };
		if (aside) {
			return {
				label: aside.label,
				testid: aside['data-testid'],
				mark: aside.mark,
				onclick: aside.onback
			};
		}
		return back ? { label: back.label, testid: 'keep-going', onclick: back.go } : undefined;
	});

	/**
	 * The page's title as Done found it. Svelte's <title> sets document.title and never puts it back
	 * (a static one runs once, at mount), so FinishScreen's own title would outlast it. Saved by the
	 * pre-effect as Done is drawn; restored by keepGoing, or by the effect below when Done closes any
	 * other way; never by FinishScreen (Done's swap for Finished sets its title).
	 */
	let titleBeforeDone: string | null = null;

	// Done can also close with no keepGoing or Finish (the workout discarded elsewhere, signed out):
	// the page's title comes back then too, once Done's title effect has gone.
	let wasReviewing = false;
	$effect(() => {
		const now = reviewing;
		if (wasReviewing && !now && titleBeforeDone !== null) {
			// Finished elsewhere (another tab): the completed screen keeps its own title.
			if (untrack(() => restore.phase) === 'completed') {
				titleBeforeDone = null;
				wasReviewing = now;
				return;
			}
			void tick().then(() => {
				if (titleBeforeDone === null) return;
				document.title = titleBeforeDone;
				titleBeforeDone = null;
			});
		}
		wasReviewing = now;
	});

	/**
	 * FocusGuards.svelte, loaded with the menu (no page's initial JS carries it): a held key presses
	 * once, and a tap that opens Done holds its pointer for half a second (`finishSettling`).
	 */
	let Guards = $state.raw<typeof FocusGuardsComponent | null>(null);
	let finishSettling = $state(false);

	/** Done's Finish went through: Finished, with its own title, takes Done's place. */
	function finished() {
		[landed, active.finishing, titleBeforeDone] = [true, false, null];
	}

	/** Done's way back: the workout again, the focus on what opened Done. */
	async function keepGoing() {
		active.finishing = false;
		await tick();
		// Done is gone, with its title effect: put the page's title back.
		if (titleBeforeDone !== null) document.title = titleBeforeDone;
		titleBeforeDone = null;
		const opener =
			document.querySelector<HTMLElement>('[data-testid="up-next-finish"]') ??
			document.querySelector<HTMLElement>('[data-testid="workout-menu-button"]') ??
			document.getElementById('main');
		opener?.focus({ preventScroll: true });
	}

	const idle = (run: () => void) => {
		if ('requestIdleCallback' in window) requestIdleCallback(run, { timeout: 2000 });
		else setTimeout(run, 500);
	};

	onMount(() => {
		if (ready) void load(ready).then((module) => (viewLoaded = module !== null));
		void load(() => clock!).then((module) => {
			if (module) Clock = module.default;
		});
		void active.restore(load);
		return () => active.close();
	});

	let connecting = false;
	$effect(() => {
		if (waiting || connecting) return;
		connecting = true;
		// RUM once the page shows what it restored, never before: its chunks would compete with
		// the view's. Its observers are buffered, so it still reports the load's paints.
		idle(() => {
			void import('#lib/client/vitals.ts')
				.then((rum) => rum.startVitalsReporting())
				.catch(() => {});
		});
		afterPaint(async () => {
			if (start) return;
			const opened = await active.connect(load);
			// Once per page, as pc:logger-ready (set-actions.ts): the first load's figure.
			if (opened && performance.getEntriesByName('pc:store-open', 'mark').length === 0)
				performance.mark('pc:store-open');
			const shownId = 'snapshot' in active.current ? active.current.snapshot.workoutId : null;
			if (opened && shownId && kitRefreshMarked(shownId)) {
				void load(() => import('#lib/client/workout/kit-refresh.ts'))
					.then(async (module) => {
						if ((await module?.refreshMarked(opened, shownId)) === 'replanned') replanned = module;
					})
					.catch(() => {});
			}
			ui = await load(() => import('./sync-ui.ts'));
			const menu = await load(() => import('./WorkoutMenu.svelte'));
			Menu = menu?.default ?? null;
			ClockSheet = menu?.ClockSheet ?? null;
			HeaderFinish = menu?.HeaderFinish ?? null;
			Guards = menu?.Guards ?? null;
		});
	});

	// Save the page's title before Done mounts. A pre-effect runs ahead of the template's blocks in
	// the same flush, so once FinishScreen is loaded (a second Done) it still reads the page's title,
	// not Done's: a plain $effect runs after Done's head effect has set it.
	$effect.pre(() => {
		if (reviewing && titleBeforeDone === null) titleBeforeDone = document.title;
	});

	// The finish sheet once Finish is asked for; the summary once the workout is finished. In focus
	// mode, the finish's screen for both (v2/10g).
	$effect(() => {
		if (!active.finishing && restore.phase !== 'completed') return;
		// A class's Finish is its view's (How was it?), which ends it: Done is not drawn for it.
		if (focus && restore.phase !== 'completed' && view?.workout.kind === 'other') return;
		if (focus) {
			void load(() => import('./FinishScreen.svelte')).then((m) => m && (Finished = m.default));
		} else if (active.finishing)
			void load(() => import('./FinishSheet.svelte')).then((m) => m && (Finish = m.default));
	});
	$effect(() => {
		if (restore.phase === 'completed' && !focus)
			void load(() => import('./Summary.svelte')).then((m) => m && (Completed = m.default));
	});

	// The start flow, once the page asks for it; a chunk that is gone shows 'App updated'.
	$effect(() => {
		if (start) void load(start).then((module) => module && (Start = module.default));
	});

	// Another kind's workout: its own route, before any view renders, keeping this page's query.
	// A full navigation to a prerendered page (from the precache offline); goto() would reject a
	// route this build does not have yet (/workout/run and /workout/session land later). Never
	// while starting: the start flow answers a workout in progress itself.
	$effect(() => {
		if (start || restore.phase !== 'elsewhere') return;
		location.replace(`${workoutPath(restore.kind)}${location.search}`);
	});

	// No workout in progress here (none, finished, another kind's, or no storage): the next load
	// paints the skeleton, not a card this device kept. Loaded then, so no workout page's first
	// render carries it.
	$effect(() => {
		if (restore.phase === 'loading' || restore.phase === 'active') return;
		void import('#lib/client/workout/prepaint.ts')
			.then((module) => module.clearPrepaint())
			.catch(() => {});
	});

	const reload = () => location.reload();

	async function startAfresh() {
		const id = 'snapshot' in restore ? restore.snapshot.workoutId : null;
		const url = id && active.store ? await replanned?.startAfresh(active.store, id) : null;
		if (url) location.replace(url);
		else replanned = null;
	}
</script>

<main
	id="main"
	class="workout"
	tabindex="-1"
	data-phase={restore.phase}
	data-ready={waiting ? undefined : ''}
	data-store={active.store ? '' : undefined}
	data-bare={bare ? '' : undefined}
	data-focus={focus ? '' : undefined}
>
	<!-- The empty page (bare) draws its own ×. -->
	{#if !bare && Focus}
		<!-- Done, and a view's own screen (ActiveWorkout.back), have the way back in the ×'s place, and
		     no clock; Finished, the sync status alone, once a change has waited (v2/10g). A class has
		     no clock in the line (v2/13, F7). -->
		<Focus
			title={waiting ? null : (shown?.workout.title ?? 'Workout')}
			heading={!active.aside}
			back={topBack}
		>
			{#snippet close()}
				{#if shown && restore.phase === 'active' && Menu && active.store}
					<Menu
						view={shown}
						store={active.store}
						onfinish={() => (active.finishing = true)}
						trigger="close"
						session={active.session}
					/>
				{/if}
			{/snippet}
			{#snippet status()}
				{#if (!active.aside || asideNeedsLook) && (restore.phase !== 'completed' || syncWaited)}{@render syncStatus()}{/if}
			{/snippet}
			{#snippet time()}
				{#if shown && Clock && restore.phase === 'active' && !reviewing && !active.back && !active.aside && shown.workout.kind !== 'other'}<Clock
						view={shown}
						write={active.write}
						{load}
						variant="plain"
						onopen={() => (clockOpen = true)}
					/>{/if}
			{/snippet}
		</Focus>
	{:else if !bare && Header}
		<Header title={waiting ? null : (shown?.workout.title ?? 'Workout')}>
			{#snippet time()}
				{#if shown && Clock && restore.phase === 'active'}<Clock
						view={shown}
						write={active.write}
						{load}
					/>{/if}
			{/snippet}
			{#snippet status()}{@render syncStatus()}{/snippet}
			{#snippet menu()}
				{#if shown && restore.phase === 'active'}
					<span class="menu">
						{#if Menu && active.store}
							<Menu view={shown} store={active.store} onfinish={() => (active.finishing = true)} />
						{/if}
					</span>
				{/if}
			{/snippet}
			{#snippet finish()}
				{#if shown && restore.phase === 'active' && HeaderFinish && active.store}
					<HeaderFinish view={shown} onfinish={() => (active.finishing = true)} />
				{/if}
			{/snippet}
		</Header>
	{/if}

	<div class="body" data-view={focus && (viewShown || finishedShown) ? '' : undefined}>
		{#if starting && Start}
			<Start {load} {inApp} />
		{:else if ui && signedOut !== null}
			<ui.SignedOutState waiting={signedOut} />
		{:else if restore.phase === 'active' && viewShown}
			{#if offerFresh && !reviewing}
				<div class="replanned">
					<Notice icon="refresh" title="Your plan changed" data-testid="workout-replanned">
						This session was edited after this device saved it.
						<Button size="sm" variant="secondary" onclick={startAfresh}>Use the new plan</Button>
					</Notice>
				</div>
			{/if}
			<!-- While Done shows, the view stays (hidden), so a rest or a hold it runs goes on. -->
			<div class="columns" hidden={reviewing || undefined}>
				{@render children(restore.snapshot, load, active)}
			</div>
			{#if reviewing && Finished}
				<div class="columns" class:settling={finishSettling}>
					<Finished
						view={restore.snapshot.view}
						write={active.write}
						onback={keepGoing}
						onfinish={finished}
					/>
				</div>
			{/if}
		{:else if restore.phase === 'completed' && focus && Finished && !hidden && !starting}
			{@const { view: done, notSaved, pending } = restore.snapshot}
			<div class="columns">
				<Finished
					view={done}
					completed={{ status: sync, notSaved, pending, store: active.store }}
					{landed}
				/>
			</div>
		{:else if restore.phase === 'completed' && !focus && Completed && !hidden && !starting}
			{@const { view: done, notSaved } = restore.snapshot}
			<div class="columns">
				<Completed view={done} completed={{ status: sync, notSaved, store: active.store }} />
			</div>
		{:else if waiting || hidden || starting}
			<div class="restoring" role="status" aria-busy="true" data-testid="workout-restoring">
				<span class="visually-hidden">Restoring your workout</span>
				{@render prepaint?.()}
				{#each [0, 1, 2] as card (card)}
					<Skeleton height="10rem" radius="var(--radius-lg)" />
				{/each}
			</div>
		{:else if restore.phase === 'empty'}
			<EmptyWorkout {inApp} status={syncWaited ? syncStatus : undefined} />
		{:else if restore.phase === 'no-storage'}
			<EmptyState
				icon="database"
				tone="neutral"
				title="This browser can't keep a workout"
				description="A workout is saved on this device as you log it, and this browser won't let the app save anything. Private browsing is the usual cause: open the app in a normal window, or from your Home Screen, then try again."
				data-testid="workout-no-storage"
			>
				{#snippet actions()}
					<Button variant="secondary" icon="refresh" onclick={reload}>Try again</Button>
				{/snippet}
			</EmptyState>
		{:else}
			<EmptyState
				icon="refresh"
				title="App updated — reload to continue"
				description="A newer version of the app is running on this device. Everything you logged is saved here, so reloading picks up exactly where you left off."
				data-testid="workout-app-updated"
			>
				{#snippet actions()}
					<Button icon="refresh" onclick={reload}>Reload</Button>
				{/snippet}
			</EmptyState>
		{/if}
	</div>

	<div class="foot" data-testid="workout-foot"></div>
	{#if ClockSheet && shown && (active.strength || shown.workout.kind === 'run')}
		<ClockSheet
			bind:open={clockOpen}
			view={shown}
			write={active.write}
			status={sync}
			rest={active.resting}
			strength={active.strength}
		/>
	{/if}
	{#if Guards && focus}
		<Guards {reviewing} bind:settling={finishSettling} />
	{/if}
	{#if Finish && shown && !focus}
		<Finish bind:open={active.finishing} view={shown} store={active.store} />
	{/if}
</main>

<!-- The sync status: in the header, or in the empty page's top line while a change waits. The strength route's
     focus mode draws it as a word, the run and class pages as the pill (v2/12a, spec 3.4). -->
{#snippet syncStatus()}
	{#if ui && active.store}
		<ui.SyncStatus store={active.store} view={shown} {load} variant={focus ? 'word' : 'pill'} />
	{/if}
{/snippet}

<style>
	.workout {
		/* The two columns from 1024 px: the side list beside a readable column. */
		--workout-width: calc(var(--content-list) + var(--space-8) + var(--content-readable));
		display: grid;
		grid-template-rows: auto 1fr auto;
		min-height: 100dvh;
		outline: none;
	}

	/* v2/03: the run and class pages keep the 20 px gutter until v2/13 redesigns them
	   (docs/known-issues.md). The strength route's focus mode has the app's 28 px (v2/10d). */
	.workout:not([data-focus]) {
		--gutter: 1.25rem;
	}

	/* No header on the empty page: the body takes the room. */
	.workout[data-bare] {
		grid-template-rows: 1fr auto;
	}

	/* v2/03c: the run and class pages keep the 640 px readable column from 1024 px (the shell's is
	   616) until v2/13. On the root, so --content-column, the header and a spec's token probe all
	   read the width the workout lays out. */
	:global(:root:has(main.workout:not([data-focus]))) {
		--content-readable: 40rem;
	}

	/* Below 1024 px the view's main column fills the screen, so its logger reaches the foot. */
	.body {
		display: flex;
		flex-direction: column;
		width: 100%;
		max-width: var(--content-column);
		margin: 0 auto;
		padding: var(--space-2) max(var(--gutter), var(--safe-right)) var(--space-8)
			max(var(--gutter), var(--safe-left));
	}

	.columns {
		display: flex;
		flex: 1;
		flex-direction: column;
	}

	/* Done, a fresh tap's half second (D9): no pointer reaches it; a key or a focus move still does. */
	.columns.settling {
		pointer-events: none;
	}

	.replanned {
		margin-bottom: var(--space-4);
	}

	.restoring {
		display: grid;
		gap: var(--space-4);
	}

	/* The More button's place, kept while it loads: the title's line height, so the header never
	   moves; the 44 px button overhangs it. */
	.menu {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: var(--touch-target);
		height: 2.5rem;
		margin-right: calc(-1 * var(--space-2));
	}

	/* Reserved for the fixed bottom controls (the logger) and the home indicator. */
	.foot {
		padding-bottom: var(--safe-bottom);
	}

	/* Focus mode's layout (v2/10d, spec 3.1), shared by the strength and run pages (v2/13d; the class
	   page's v2/13f): the Shell's stylesheet is inlined into the three prerendered pages and
	   precached once more, so it carries what two of three use. Qualified by data-focus, as a
	   stylesheet stays in the document after the app navigates to another workout page. */
	:global {
		/* While the view (or the set prepainted for it), or Finished (v2/10g), is on screen: one
		   full-height column with no padding of its own. Each screen's blocks pad themselves by the
		   gutter and keep the home indicator's inset, anchored at the foot. Every other state (the
		   start flow, the empty page, signed out, App updated, no storage, the skeleton) keeps the
		   body's gutter and the foot's inset, as without focus. */
		main.workout[data-focus] > .body[data-view],
		main.workout[data-focus] > .body:has(> .restoring > .prepaint:not([hidden])) {
			padding: 0;
		}

		main.workout[data-focus]:has(> .body[data-view]) > .foot,
		main.workout[data-focus]:has(> .body > .restoring > .prepaint:not([hidden])) > .foot {
			padding-bottom: 0;
		}

		main.workout[data-focus] > .body > .replanned {
			margin: var(--space-2) max(var(--gutter), var(--safe-right)) 0
				max(var(--gutter), var(--safe-left));
		}

		main.workout[data-focus] > .body > .restoring:has(> .prepaint:not([hidden])) {
			display: flex;
			flex: 1;
			flex-direction: column;
		}

		/* The view kept under Done (v2/10g): hidden, at every width. */
		main.workout[data-focus] > .body > .columns[hidden] {
			display: none;
		}
	}

	/* One column at every width. At a desk the view, or the set prepainted for it, is Paper's 390 px
	   column (11 "Workout" › Centre, v2/10e): centred across the window and down the room under the
	   top line, 40 above its foot, its blocks padding themselves as on the phone. Taller than the
	   room (a short window, large text), it starts under the top line and the page scrolls. Every
	   other state keeps the readable column inside the body's gutters. No positioned ancestor: the
	   plan's notice is placed in the window. */
	@media (width >= 64rem) {
		:global {
			main.workout[data-focus] {
				--workout-focus: 24.375rem; /* 390, Paper */
			}

			main.workout[data-focus] > .body {
				max-width: calc(var(--content-readable) + 2 * var(--gutter));
			}

			main.workout[data-focus] > .body[data-view],
			main.workout[data-focus] > .body:has(> .restoring > .prepaint:not([hidden])) {
				max-width: var(--workout-focus);
				padding-bottom: var(--space-10);
			}

			main.workout[data-focus] > .body > .columns {
				display: flex;
			}

			/* Its own height, centred by the room it leaves above and under it. */
			main.workout[data-focus] > .body[data-view] > .columns,
			main.workout[data-focus] > .body > .restoring:has(> .prepaint:not([hidden])) {
				flex: none;
				max-width: none;
				margin: auto 0;
			}

			/* A screen beside the set (All exercises, v2/11d, its root is `data-aside`) is read from the
			   top: the column starts under the top line, and the screen's own heading pads it 40. */
			main.workout[data-focus]
				> .body[data-view]
				> .columns:has(> [data-testid='workout-main'] > [data-aside]) {
				margin: 0 0 auto;
			}

			/* 'Your plan changed' arrives after the set has painted: above the centred column it would
			   move the set down by half its height. It sits out of the flow instead, under the × in the
			   room left of the column (64rem wide at least: that room is 15rem or more). */
			main.workout[data-focus] > .body[data-view] > .replanned {
				position: absolute;
				top: calc(var(--safe-top) + var(--space-10) + var(--touch-target) + var(--space-4));
				left: max(var(--space-12), var(--safe-left));
				width: min(
					20rem,
					calc((100% - var(--workout-focus)) / 2 - var(--space-12) - var(--space-6))
				);
				margin: 0;
			}
		}
	}

	@media (width >= 64rem) {
		.body {
			max-width: calc(var(--workout-width) + 2 * var(--gutter));
			padding-top: var(--space-6);
		}

		.columns {
			display: grid;
			grid-template-columns: var(--content-list) minmax(0, var(--content-readable));
			justify-content: center;
			align-items: start;
			gap: var(--space-8);
		}

		/* A view without a side column keeps the readable column, centred. */
		.columns > :global(:only-child) {
			grid-column: 1 / -1;
			justify-self: center;
			width: min(100%, var(--content-readable));
		}

		.replanned {
			margin-bottom: var(--space-4);
		}

		.restoring {
			max-width: var(--content-readable);
			margin: 0 auto;
		}
	}
</style>
