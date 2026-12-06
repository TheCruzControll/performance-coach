<!--
  @component
  What changes next block (Instrument v2, spec v2/17 9.7), the page `?part=next` of a block review whose
  next block is still to decide: one of Parts' pages in a chunk of its own (review-body.ts
  importParts), because it is the biggest of them and the budget counts the largest one awaited.
  - the block's name, how long it is and when it starts, and what a late start costs
  - each significant change a row that opens its why (PRD 11: explain significant changes), then the
    head's targets as rows
  - the easier week: a row that opens its sheet (NextBlockSheets, fetched with the first tap: three
    links to this page, as planned, moved to the other end or skipped); without JavaScript the three
    are links under the row. The pick is in the URL (review-links.ts) and the review's Start posts it
  - the starting loads (each with its reason; estimated ones say so) and week 1, as the week's lines,
    under two disclosures
  Words are next-cycle-data.ts's; nothing here formats or computes. Same props as Parts.
-->
<script lang="ts">
	import type { Component } from 'svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import WeekLines from '#lib/ui/program/WeekLines.svelte';
	import type { CycleReviewData } from './cycle-data';
	import type { WeeklyReviewData } from './load';
	import type { BlockSheetsProps } from './NextBlockSheets.svelte';
	import {
		backOf,
		detailLabel,
		NO_CHOICES,
		partHref,
		withChoices,
		withDeload,
		type Choices
	} from './review-links';

	let {
		review,
		part,
		choices = NO_CHOICES
	}: { review: WeeklyReviewData | CycleReviewData; part: string; choices?: Choices } = $props();

	const words = $derived(review.parts.find((p) => p.id === part)!);
	const back = $derived(backOf(review.key, part, detailLabel(review), choices));
	const plan = $derived(review.kind === 'cycle' ? (review.next?.plan ?? null) : null);
	/** Where the easier week is now: the owner's pick, else as planned. */
	const placed = $derived(
		plan?.deload?.find((place) => place.value === (choices.deload ?? 'planned')) ?? null
	);
	/** `href` of this page with the easier week moved to `value`: as planned is no pick. */
	const easierHref = (value: string) =>
		withChoices(
			partHref(review.key, 'next'),
			withDeload(choices, value === 'planned' ? null : (value as NonNullable<Choices['deload']>))
		);

	/**
	 * The easier week's sheet: its code arrives with the first tap on its row. Not imported where the
	 * server can reach it, or its styles, with BottomSheet's, would be render-blocking on every review
	 * page (SvelteKit links the CSS of every dynamic import its server build can reach).
	 */
	const sheets = import.meta.env.SSR ? undefined : () => import('./NextBlockSheets.svelte');
	let Sheets = $state<Component<BlockSheetsProps>>();
	let easierOpen = $state(false);
	let sheetFailed = $state(false);
	function openEasier() {
		sheetFailed = false;
		sheets?.().then(
			(m) => {
				Sheets = m.default as unknown as Component<BlockSheetsProps>;
				easierOpen = true;
			},
			() => (sheetFailed = true)
		);
	}
</script>

{#if plan}
	<section
		class="part"
		aria-labelledby="part-title"
		data-part={part}
		data-testid="next-cycle-preview"
	>
		<div class="top">
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by backOf (review-links.ts) -->
			<a class="back-link" href={back.href} data-testid="part-back">
				<Icon name="chevron-left" size={16} />{back.label}
			</a>
		</div>
		<header class="head">
			<h2 id="part-title" class="title" tabindex="-1">{words.statement}</h2>
			<p class="subline">{words.lead}</p>
		</header>
		{#each plan.notes as note (note.id)}
			<p class="notes" data-testid="next-cycle-{note.id}">{note.words}</p>
		{/each}
		<ul class="rows" data-testid="next-cycle-changes">
			{#each plan.changes as change, i (i)}
				<li data-testid="next-cycle-change">
					<!-- Each why one tap away (PRD 11: explain significant changes). -->
					<details class="change">
						<summary>
							<span class="name">{change.title}</span>
							{#if change.value}<span class="figure">{change.value}</span>{/if}
							<Icon name="chevron-right" size={14} />
						</summary>
						<p class="why">{change.why}</p>
					</details>
				</li>
			{/each}
			{#if plan.quiet}
				<li>
					<ListRow static title={plan.quiet.title} subtitle={plan.quiet.why} />
				</li>
			{/if}
			{#each plan.targets as target, i (i)}
				<li data-testid="next-cycle-target">
					<ListRow static title={target.label} value={target.value} />
				</li>
			{/each}
			<li>
				{#if plan.deload && placed}
					<ListRow
						title="Easier week"
						value={placed.row}
						aria-haspopup="dialog"
						onclick={openEasier}
						data-testid="next-cycle-deload"
					/>
					<!-- Without JavaScript a row opens nothing: its three places are links. -->
					<noscript>
						<ul
							class="places"
							data-sveltekit-replacestate
							data-sveltekit-noscroll
							data-sveltekit-keepfocus
						>
							{#each plan.deload as place (place.value)}
								<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by partHref (review-links.ts) -->
								<li><a href={easierHref(place.value)}>{place.label}</a></li>
							{/each}
						</ul>
					</noscript>
				{:else}
					<ListRow static title="No easier week" data-testid="next-cycle-deload" />
				{/if}
			</li>
		</ul>
		{#if sheetFailed}
			<p class="failure" role="alert" data-testid="next-cycle-open-failure">
				Couldn’t open it. Check your connection, then try again.
			</p>
		{/if}
		{#if plan.loads.length}
			<details class="more" data-testid="next-cycle-loads">
				<summary><Icon name="chevron-right" size={16} strokeWidth={2} />Starting loads</summary>
				<ul class="rows">
					{#each plan.loads as load, i (i)}
						<li>
							<ListRow
								static
								title={load.title}
								subtitle={load.why}
								value={load.estimated ? 'Estimated' : undefined}
							/>
						</li>
					{/each}
				</ul>
			</details>
		{/if}
		<details class="more" data-testid="next-cycle-week">
			<summary><Icon name="chevron-right" size={16} strokeWidth={2} />Week 1</summary>
			<WeekLines lines={plan.week} label="Week 1" />
		</details>
		<p class="note">Everything else stays as it was. Ask the coach why for any line</p>
		{#if Sheets && plan.deload && placed}
			<Sheets bind:easierOpen deload={plan.deload} picked={placed.value} hrefOf={easierHref} />
		{/if}
	</section>
{/if}

<style>
	.part {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.top {
		display: flex;
		align-items: center;
		min-height: var(--touch-target);
	}

	.top .back-link {
		margin-top: 0;
	}

	.back-link:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	h2:focus {
		outline: none;
	}

	.head {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	.title {
		margin: 0;
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	.subline {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.rows {
		margin: 0;
		padding: var(--space-9) 0 0;
		list-style: none;
	}

	/* A value that is a list wraps at 320 px, ending at the row's edge, and never truncates. */
	.rows :global(.value) {
		flex: 0 1 auto;
		max-width: 65%;
		text-align: end;
	}

	/* The two disclosures: a summary drawn as ChartTable's. */
	summary {
		display: flex;
		align-items: center;
		gap: var(--space-1-5);
		min-height: var(--touch-target);
		width: fit-content;
		color: var(--color-text-secondary);
		font-size: var(--text-sm);
		font-weight: var(--weight-medium);
		cursor: pointer;
		list-style: none;
	}

	summary::-webkit-details-marker {
		display: none;
	}

	summary:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	summary :global(.icon) {
		transition: transform var(--duration-fast) var(--ease-standard);
	}

	[open] > summary :global(.icon) {
		transform: rotate(90deg);
	}

	/* A significant change is a row that opens its why: the look of a ListRow, the chevron turning. */
	.notes {
		margin: 0;
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.change {
		border-bottom: 1px solid var(--color-hairline);
	}

	li:last-child > .change {
		border-bottom: 0;
	}

	.change summary {
		gap: var(--space-3-5);
		width: auto;
		min-height: 3.75rem; /* 60, as a row */
		font: var(--type-row);
		color: var(--color-text);
	}

	.change .name {
		flex: 1;
		min-width: 0;
	}

	.change .figure {
		max-width: 65%;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		font-variant-numeric: tabular-nums;
		text-align: end;
	}

	.change summary :global(.icon) {
		flex: none;
		color: var(--color-text-tertiary);
	}

	.why {
		margin: 0;
		padding: 0 0 var(--space-4);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.more {
		padding-top: var(--space-7);
	}

	.more + .more {
		padding-top: 0;
	}

	.more .rows {
		padding-top: 0;
	}

	.note {
		margin: 0;
		padding-top: var(--space-7);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.failure {
		margin: 0;
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	.places {
		margin: 0;
		padding: 0 0 var(--space-3);
		list-style: none;
		font: var(--type-secondary);
	}

	@media (width >= 64rem) {
		/* The pane's first line at 48: the link's text, not its 44 px box, as the list's (12.2). */
		.part {
			padding-top: calc(var(--space-12) - 0.6875rem);
		}
	}
</style>
