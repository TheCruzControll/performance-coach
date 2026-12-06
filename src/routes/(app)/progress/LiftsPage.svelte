<!--
  @component
  Strength's All lifts, as a page of its own (Instrument v2, spec v2/15 8; Paper 6 · Progress Row 3
  "All lifts"): the title, one search field, and every lift of the period as a row, alphabetical,
  each a link to its page. Typing filters the rows as it goes (the name, accents and case aside)
  and a status line says how many are left; a search that finds none says so, and offers the same
  list over everything. The text is this page's alone: a period switch or Back starts it empty
  (the route keys the page by its period). Without JavaScript the field filters nothing and every
  row is there. A view with nothing to list (never lifted, its first week, a period with no lift)
  says its sentence and offers the way on, with no search. The words and rows are the server's
  (LiftsPage, screen.ts); the search's own are lifts-search.ts. The frame around it (the top
  line, the period sheet, the failed state) is the route's. Route-local to Progress.
-->
<script lang="ts">
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import type { Period } from '#lib/domain/analytics/period-names.ts';
	import { closerEmpty, detailName } from './detail-page.ts';
	import FigureRows from './FigureRows.svelte';
	import { filterLifts, liftCount, noLiftCalled } from './lifts-search.ts';
	import type { LiftsPage } from './screen.ts';

	interface Props {
		/** The page's rows or its words, or null when the read gave none. */
		lifts: LiftsPage | null;
		/** The way back to the view: the row a page with nothing to list ends in. */
		back: { href: string; label: string };
		period: Period;
	}

	let { lifts, back, period }: Props = $props();

	const name = detailName('lifts');
	let query = $state('');

	/** The rows the search leaves, every one for an empty search. */
	const shown = $derived(lifts?.kind === 'lifts' ? filterLifts(lifts.rows, query) : []);
	/** What a page with nothing to list says, in the view's words when it has none of its own. */
	const empty = $derived(lifts?.kind === 'none' ? lifts : closerEmpty(period, null));
</script>

<div class="lifts-page" data-testid="closer-page" data-detail="lifts">
	{#if lifts?.kind === 'lifts'}
		<h1 class="title" data-testid="lifts-title" tabindex="-1">{name}</h1>
		<div class="search">
			<!-- A search is not a form: nothing is sent, and Enter does nothing more. -->
			<TextField
				type="search"
				hideLabel
				label="Search lifts"
				placeholder="Search lifts"
				icon="search"
				autocomplete="off"
				enterkeyhint="search"
				maxlength={80}
				bind:value={query}
				data-testid="lift-search"
			/>
		</div>
		<p class="visually-hidden" role="status" data-testid="lifts-count">
			{liftCount(shown.length)}
		</p>
		{#if shown.length > 0}
			<div class="rows">
				<FigureRows rows={shown} data-testid="lifts-rows" />
			</div>
		{:else}
			<p class="none" data-testid="lifts-none">{noLiftCalled(query, period)}</p>
			{#if lifts.lookBack}
				<div class="more">
					<!-- eslint-disable svelte/no-navigation-without-resolve -- built on the server (screens/lifts.ts) -->
					<ListRow
						title={lifts.lookBack.label}
						href={lifts.lookBack.href}
						data-testid="lifts-look-back"
					/>
					<!-- eslint-enable svelte/no-navigation-without-resolve -->
				</div>
			{/if}
		{/if}
	{:else}
		<h1 class="visually-hidden" tabindex="-1">{name}</h1>
		<h2 class="statement" data-testid="detail-statement">{empty.statement}</h2>
		<p class="lead">{empty.lead}</p>
		{#if lifts?.kind === 'none' && lifts.rows.length > 0}
			<!-- This week's lifts, under the state's lead: no search, as the page has no period of them. -->
			<div class="rows">
				<FigureRows rows={lifts.rows} data-testid="lifts-rows" />
			</div>
		{/if}
		<div class="back">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- built on the server (screens/lifts.ts) and by detail-page.ts (detailBack) -->
			{#if lifts?.kind === 'none' && lifts.longer}
				<ListRow
					title={lifts.longer.label}
					href={lifts.longer.href}
					data-testid="lifts-look-back"
				/>
			{:else}
				<ListRow title={back.label} href={back.href} data-testid="detail-empty" />
			{/if}
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
	{/if}
</div>

<style>
	.lifts-page {
		display: grid;
		align-content: start;
		min-width: 0;
		/* The last part clears the tab bar's inset (v2/15 4.3). */
		padding-bottom: var(--space-11);
	}

	.title,
	.statement {
		margin: 0;
		padding-top: var(--space-10);
		overflow-wrap: anywhere;
		color: var(--color-text);
	}

	.title {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	.statement {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
	}

	.lead {
		margin: 0;
		padding-top: var(--space-3);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	/* The title takes the focus a "Look back over …" row's link leaves (the route); a key presses it. */
	.title:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	/* 28 under the title, as Paper's All lifts. */
	.search {
		padding-top: var(--space-7);
	}

	/* 16 under the field. */
	.rows {
		padding-top: var(--space-4);
		min-width: 0;
	}

	.none {
		margin: 0;
		padding-top: var(--space-4);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.more {
		padding-top: var(--space-4);
	}

	/* A page with a sentence: its row is 32 under it, as the Look closer pages' back row. */
	.back {
		padding-top: var(--space-8);
	}
</style>
