<script lang="ts">
	import { onMount } from 'svelte';
	import { STEP_INFO } from '#lib/domain/profile/onboarding.ts';
	import Step from './Step.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Signed in (owner only), so real-user monitoring runs here as in the app shell, once idle.
	onMount(() => {
		const start = () =>
			void import('#lib/client/vitals.ts')
				.then((rum) => rum.startVitalsReporting())
				.catch(() => {}); // best effort, as in the app shell
		if ('requestIdleCallback' in window) requestIdleCallback(start, { timeout: 3000 });
		else setTimeout(start, 1500);
	});
</script>

<svelte:head>
	<title>{STEP_INFO[data.step].title} · Set up · Performance Coach</title>
</svelte:head>

<!-- Outside the app shell: no navigation, one readable column centred in the window (from
     64 rem the window itself is the canvas: Step.svelte). -->
<main id="main" class="onboarding" tabindex="-1" data-layout="readable">
	<!-- Another step is another screen, with its own editor and form state: a keyed block of one
	     mounts it afresh. -->
	{#each [data.step] as step (step)}
		<Step
			{step}
			steps={data.steps}
			completed={data.completed}
			skipped={data.skipped}
			key={data.key}
			saved={data.saved}
			context={data.context}
			profile={data.profile}
			fromReview={data.fromReview}
			resume={data.resume}
			question={data.question}
			code={data.code}
			failed={data.failed}
		/>
	{/each}
</main>

<style>
	.onboarding {
		position: relative;
		width: 100%;
		max-width: var(--content-readable);
		margin: 0 auto;
		padding: var(--safe-top) max(var(--gutter), var(--safe-right)) 0
			max(var(--gutter), var(--safe-left));
		outline: none;
	}

	/* From 64 rem the window is the canvas: the step is a column centred in it, Step.svelte. */
	@media (width >= 64rem) {
		.onboarding {
			max-width: none;
			padding: 0;
		}
	}
</style>
