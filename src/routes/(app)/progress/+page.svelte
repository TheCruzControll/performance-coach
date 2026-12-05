<!--
  Progress (Instrument v2, spec v2/14c). The home is one sentence, one chart and the list of views
  (ProgressScreen, ProgressList), each built on the server (screens/home.ts). A view keeps its own
  markup under the period line and a back link to the home; the view nav is gone. A failed load is
  the "Your progress didn’t load" state with Try again, never the error page. Offline, a period or
  view switch is cancelled and the numbers stay, with a notice. The period picker is the chip row
  until v2/14d makes it one quiet line and a sheet.
-->
<script lang="ts">
	import { beforeNavigate, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { Period } from '#lib/domain/analytics/periods.ts';
	import PeriodPicker from '#lib/ui/analytics/PeriodPicker.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import type { PageProps } from './$types';
	import type { ViewComponent } from './screen.ts';
	import { DEFAULT_VIEW, progressQuery } from './params';
	import ProgressList from './ProgressList.svelte';
	import ProgressScreen from './ProgressScreen.svelte';

	let { data }: PageProps = $props();

	/** What the offline notice says is still shown. */
	const SHOWING: Readonly<Record<Period, string>> = {
		'4w': '4 weeks',
		'12w': '12 weeks',
		'26w': '26 weeks',
		'52w': '52 weeks',
		all: 'all time'
	};

	let offline = $state(false);
	let retrying = $state(false);

	/** The stage the page's data is in: the home's, or the view's (its markup says it too). */
	function stageOf(d: PageProps['data']): string | undefined {
		if (d.failed) return undefined;
		switch (d.view) {
			case 'overview':
				return d.home.screen.stage;
			case 'strength':
				return d.strength.stage;
			case 'running':
				return d.running.stage;
			case 'general':
				return d.general.stage;
		}
	}

	// A view or period switch made offline would fail to load: keep the frame and the numbers.
	beforeNavigate(({ to, cancel }) => {
		if (to?.url.pathname !== page.url.pathname || navigator.onLine) return;
		cancel();
		offline = true;
	});

	async function retry() {
		retrying = true;
		try {
			await invalidateAll();
		} finally {
			retrying = false;
		}
	}
</script>

<svelte:head>
	<title>Progress · Performance Coach</title>
</svelte:head>

<svelte:window ononline={() => (offline = false)} />

<!-- The home is the readable column until v2/14g. A view keeps its markup and so its width: wide
     from 1024 px (docs/design-system.md, Responsive layout), which its tiles and sections need to
     sit side by side. -->
<div
	class="progress pc-progress-screen"
	data-layout={data.view === DEFAULT_VIEW ? undefined : 'wide'}
	data-testid="progress-screen"
	data-page={data.view === 'overview' ? 'home' : 'view'}
	data-view={data.view}
	data-stage={stageOf(data)}
>
	<h1 class="visually-hidden">Progress</h1>

	{#if data.view !== DEFAULT_VIEW}
		<a
			class="back-link"
			href="{resolve('/(app)/progress')}{progressQuery({
				view: DEFAULT_VIEW,
				period: data.period
			})}"
			data-testid="progress-back">Progress</a
		>
	{/if}

	{#if offline}
		<div class="notice">
			<Notice tone="warning" icon="wifi-off" data-testid="progress-offline">
				You’re offline — showing {SHOWING[data.period]}
			</Notice>
		</div>
	{/if}

	<PeriodPicker
		current={data.period}
		keep={data.view === DEFAULT_VIEW ? '' : `view=${data.view}&`}
		data-testid="progress-period"
	>
		{#if data.failed}
			<section class="failed" data-testid="progress-failed">
				<h2 class="statement">Your progress didn’t load</h2>
				<p class="lead">Your training is safe. Try again in a moment.</p>
				<Button
					variant="secondary"
					size="lg"
					block
					loading={retrying}
					onclick={retry}
					data-testid="progress-retry"
				>
					Try again
				</Button>
			</section>
		{:else if data.view === 'overview'}
			<ProgressScreen screen={data.home.screen}>
				{#snippet list()}
					<ProgressList list={data.home.list} views={!data.home.screen.state} />
				{/snippet}
			</ProgressScreen>
		{:else}
			{@const View = data.View as unknown as ViewComponent | null}
			<div class="history">
				<ListRow
					title="Workout history"
					icon="clock"
					href={resolve('/(app)/progress/workouts/[[id]]', {})}
					data-testid="workout-history-row"
				/>
				<ListRow
					title="Reviews"
					icon="sparkle"
					href={resolve('/(app)/progress/reviews/[[key]]', {})}
					data-testid="reviews-row"
				/>
			</div>
			{#if View}
				{#if data.view === 'strength'}
					<View strength={data.strength} served={data.served} />
				{:else if data.view === 'running'}
					<View running={data.running} served={data.served} />
				{:else if data.view === 'general'}
					<View general={data.general} served={data.served} />
				{/if}
			{/if}
		{/if}
	</PeriodPicker>
</div>

<style>
	.progress:global(.pc-progress-screen) {
		display: grid;
		gap: var(--space-5);
		min-width: 0;
		margin-top: var(--space-3);
	}

	.history {
		display: grid;
		gap: var(--space-2);
	}

	.failed {
		display: grid;
		justify-items: start;
		gap: var(--space-3);
		padding-top: var(--space-10);
	}

	.statement {
		margin: 0;
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.lead {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* A view at a desk: the period picker keeps the 24 rem it had beside the view nav, not the
	   wide column's whole width. */
	@media (width >= 64rem) {
		.progress[data-layout='wide'] :global(.period-view > .picker) {
			width: 24rem;
		}
	}
</style>
