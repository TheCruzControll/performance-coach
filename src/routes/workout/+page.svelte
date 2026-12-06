<script module lang="ts">
	// The strength view, its selectors and its set words stay out of the initial JavaScript, as the
	// run and session views do: fetched at once, while the Shell restores the workout, which keeps
	// its skeleton until both are done. A chunk gone after a deploy turns the page to 'App updated'.
	// Asked as the route's module is evaluated, before the page hydrates, so the view's chunks
	// load while the app starts rather than after it.
	const view = import.meta.env.SSR ? null : import('./StrengthView.svelte');
	// Handled when the Shell mounts; until then a failure is not unhandled.
	view?.catch(() => {});
	// The start flow's chunk, kept out of the server build like the view: a dynamic import the
	// server build can reach has its stylesheet inlined into the prerendered page and precached
	// once more (docs/performance.md), and the start flow is only ever drawn in the browser.
	const startFlow = import.meta.env.SSR ? null : () => import('./StartFlow.svelte');
</script>

<script lang="ts">
	import { onMount } from 'svelte';
	import Prepaint from './Prepaint.svelte';
	import Shell from './Shell.svelte';
	import type * as StartFlow from './StartFlow.svelte';
	import type StrengthViewComponent from './StrengthView.svelte';
	import TopLine from './TopLine.svelte';

	// The route's reducer table: loaded while the Shell restores, with the projection.
	const table = () => import('#lib/domain/workout/reducers/tables.ts').then((m) => m.strengthTable);
	let StrengthView = $state.raw<typeof StrengthViewComponent | null>(null);
	const ready = () => view!.then((module) => (StrengthView = module.default));

	// The Shell's prepaint (Prepaint.svelte): the set screen this device kept, painted before the
	// app starts, in the skeleton's place (prepaint.ts).

	// ?start=<lineage> or ?new=run|other starts a workout (StartFlow.svelte, lazy). Read once
	// mounted, never while prerendering: SvelteKit refuses the query there.
	let start = $state.raw<() => Promise<typeof StartFlow>>();
	onMount(() => {
		if (/[?&](start|new)=/.test(location.search)) start = startFlow!;
	});
</script>

<svelte:head>
	<title>Workout · Performance Coach</title>
</svelte:head>

<!-- Focus mode (v2/10d): the top line, and the set as the whole screen. -->
<Shell focus={TopLine} {table} {ready} {start}>
	{#snippet prepaint()}<Prepaint />{/snippet}
	{#snippet children(snapshot, load, active)}
		{#if StrengthView}
			<StrengthView {snapshot} {load} {active} />
		{/if}
	{/snippet}
</Shell>

<style>
	/* Focus mode's layout (Shell.svelte, spec 3.1), here because only this route has it: in the
	   Shell it would be inlined into the run and class pages too. Qualified by data-focus, as a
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
</style>
