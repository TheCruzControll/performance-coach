<script module lang="ts">
	// The run logger, its pace maths and its mutation builder stay out of the initial JavaScript:
	// fetched at once, while the Shell restores the workout, which keeps its skeleton until both are
	// done. A chunk gone after a deploy turns the page to 'App updated' (the Shell's load).
	// Asked as the route's module is evaluated, before the page hydrates, so the view's chunks
	// load while the app starts rather than after it.
	const view = import.meta.env.SSR ? null : import('./RunView.svelte');
	// Handled when the Shell mounts; until then a failure is not unhandled.
	view?.catch(() => {});
</script>

<script lang="ts">
	import Shell from '../Shell.svelte';
	import TopLine from '../TopLine.svelte';
	import type RunViewComponent from './RunView.svelte';

	// The route's reducer table: loaded while the Shell restores, with the projection.
	const table = () => import('#lib/domain/workout/reducers/run.ts').then((m) => m.runTable);
	let RunView = $state.raw<typeof RunViewComponent | null>(null);
	const ready = () => view!.then((module) => (RunView = module.default));
</script>

<svelte:head>
	<title>Run · Performance Coach</title>
</svelte:head>

<!-- Focus mode (v2/13d): the top line, and the segment as the whole screen. -->
<Shell focus={TopLine} {table} {ready}>
	{#snippet children(snapshot, load, active)}
		{#if RunView}
			<RunView {snapshot} {load} {active} />
		{/if}
	{/snippet}
</Shell>
