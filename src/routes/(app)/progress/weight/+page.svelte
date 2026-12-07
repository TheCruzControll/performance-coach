<!--
  Weigh-ins (Instrument v2, spec v2/18 6; Paper 7 · "Earlier entries"): every weigh-in, a day and a
  weight, by calendar month, newest first. The log book: tap one to change it (the same sheet as on
  Body weight, WeightSheet, fetched on intent) or delete it. Three months, then three more for each
  Show older, which keeps the page's place and puts the focus on the first row it brought. A tab's
  sub-page, one readable column with its way back to Body weight, which keeps the period it was left
  from. The server builds every word (screens/weigh-ins.ts); nothing here formats. Route-local to
  Progress.
-->
<script lang="ts">
	import { onMount, tick, type ComponentProps } from 'svelte';
	import { afterNavigate, beforeNavigate, invalidateAll } from '$app/navigation';
	import Button from '#lib/ui/components/Button.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import Notice from '#lib/ui/components/Notice.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import { LazySheet } from '../../train/lazy-sheet.svelte.ts';
	import type { WeightEntryRow, WeightMode } from '../screen.ts';
	import type WeightSheetType from '../WeightSheet.svelte';
	import WeightRows from '../WeightRows.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** The sheet that changes a weigh-in, fetched on intent: this page ships and hydrates without it. */
	const sheet = new LazySheet<ComponentProps<typeof WeightSheetType>>(
		() =>
			import.meta.env.SSR
				? Promise.reject(new Error('client only'))
				: import('../WeightSheet.svelte'),
		'weight'
	);
	let mode = $state.raw<WeightMode>({ kind: 'log' });

	const empty = $derived(!data.failed && data.groups.length === 0 && !data.older);
	/** The page says what it holds in a statement: nothing yet, or it did not load. */
	const stated = $derived(data.failed || empty);

	// A late failure of the sheet's code must not replace the address of a page the owner went to.
	onMount(() => () => sheet.leave());

	let reloading = $state(false);
	async function reload() {
		reloading = true;
		try {
			await invalidateAll();
		} finally {
			reloading = false;
		}
		// The Try again that held the focus is gone with the failure: the focus goes to the first row,
		// or with none the way back (each selector in turn: a list of them would find the back link,
		// first in the page). Only when it fell with the button: a focus the owner moved stays.
		await tick();
		const at = document.activeElement;
		if (!data.failed && (!at || at === document.body)) {
			(
				document.querySelector<HTMLElement>('[data-testid="weigh-in"]') ??
				document.querySelector<HTMLElement>('[data-testid="back-to-weight"]')
			)?.focus();
		}
	}

	/** The weigh-in pressed: the sheet changes it. */
	function open(entry: WeightEntryRow) {
		mode = { kind: 'edit', entry: { id: entry.id, day: entry.day, weight: entry.weight } };
		sheet.show();
	}

	// Show older keeps the place and the focus (its link is dropped from the list as it brings more):
	// the focus goes to the first row it brought, as History's does.
	let shown = 0;
	beforeNavigate(() => {
		shown = document.querySelectorAll('[data-testid="weigh-in"]').length;
	});
	afterNavigate(({ type, from, to }) => {
		if (type !== 'link' || from?.url.pathname !== to?.url.pathname) return;
		document.querySelectorAll<HTMLElement>('[data-testid="weigh-in"]')[shown]?.focus();
	});
</script>

<svelte:head>
	<title>Weigh-ins · Progress · Performance Coach</title>
</svelte:head>

<div class="weigh-ins" class:state={stated} data-testid="weigh-ins">
	{#if data.weight}
		<sheet.component
			bind:open={sheet.open}
			weight={data.weight}
			{mode}
			onsaved={(words) => toast.show(words)}
		/>
	{/if}

	<!-- eslint-disable svelte/no-navigation-without-resolve -- built on the server (screens/weigh-ins.ts) -->
	<a class="back-link" href={data.back} data-testid="back-to-weight">
		<Icon name="chevron-left" size={16} /> Body weight
	</a>
	<!-- eslint-enable svelte/no-navigation-without-resolve -->
	<h1 class:visually-hidden={stated}>Weigh-ins</h1>

	{#if sheet.failed}
		<div class="sheet-failed">
			<Notice tone="danger" title="Couldn’t open that weigh-in" data-testid="weight-sheet-failed">
				<Button variant="link" onclick={sheet.show}>Try again</Button>
			</Notice>
		</div>
	{/if}

	{#if data.failed}
		<div class="statement" data-testid="weigh-ins-failed">
			<h2>Your weigh-ins didn’t load</h2>
			<p>They’re safe. Try again in a moment.</p>
			<div class="action">
				<Button
					variant="secondary"
					size="lg"
					block
					loading={reloading}
					onclick={reload}
					data-testid="weigh-ins-retry"
				>
					Try again
				</Button>
			</div>
		</div>
	{:else if empty}
		<div class="statement" data-testid="weigh-ins-empty">
			<h2>No weigh-ins yet</h2>
			<p>Log one on Body weight.</p>
		</div>
	{:else}
		{#each data.groups as group, i (group.month)}
			<section
				class="month"
				aria-labelledby="weigh-ins-{group.month}"
				data-testid="weigh-ins-month"
				data-month={group.month}
			>
				<p class="label" id="weigh-ins-{group.month}">{group.label}</p>
				<WeightRows
					rows={data.older && i === data.groups.length - 1
						? [...group.rows, data.older]
						: group.rows}
					onentry={open}
					onintent={sheet.prefetch}
					busy={sheet.busy && mode.kind === 'edit' ? mode.entry.id : null}
				/>
			</section>
		{/each}
		{#if data.groups.length === 0 && data.older}
			<!-- Months with nothing in them, and older ones that have: the way on is all there is. -->
			<section class="month" data-testid="weigh-ins-month">
				<p class="label">Nothing in these months.</p>
				<WeightRows rows={[data.older]} />
			</section>
		{/if}
	{/if}
</div>

<style>
	.weigh-ins {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		min-width: 0;
	}

	h1 {
		margin: 0;
	}

	h1:not(.visually-hidden) {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	/* The month: 36 above its name, 6 under it, then its rows (Paper). */
	.month {
		min-width: 0;
		padding-top: var(--space-9);
	}

	.label {
		margin: 0;
		padding-bottom: var(--space-1-5);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.sheet-failed {
		padding-top: var(--space-6);
	}

	/* Nothing yet, or a read that failed: the statement at the foot of a phone's window, as Today's. */
	.weigh-ins.state {
		display: flex;
		flex-direction: column;
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top) - var(--space-12));
	}

	.statement {
		display: grid;
		gap: var(--space-3);
		margin-top: auto;
		padding-bottom: var(--space-10);
	}

	.statement h2 {
		margin: 0;
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.statement p {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.action {
		padding-top: var(--space-6);
	}

	/* One readable column: the way back is the views' top line, 48 down (Q11). */
	@media (width >= 64rem) {
		.back-link {
			margin-top: var(--space-12);
		}

		.weigh-ins.state {
			min-height: 0;
		}

		.statement {
			margin-top: 0;
			padding-top: var(--space-12);
		}

		.action :global(.btn) {
			width: 16.25rem; /* 260, the screens' button: no token */
		}
	}
</style>
