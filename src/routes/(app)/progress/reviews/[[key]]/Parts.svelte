<!--
  @component
  Every page of a weekly or a block review (Instrument v2, spec v2/17 section 9), one component loaded
  only for `?part=` (+page.ts), so a review's own page carries none of it. Each has a back link to its
  parent and an h2 the page focuses on arriving (tabindex -1). What each says is review-words.ts's,
  from the stored snapshot; nothing here formats or computes.

  - the week or block in detail (D1, D2): its title, the days it spans and a line for every section,
    each a link to its page
  - Sessions: planned, completed, skipped and missed as rows, and what the adherence says
  - Trends (a week's): a row for each trend, its word and its words, and under 'How it’s worked out'
    what each counts as good, its period and its caveat
  - Goals (a block's, D3): how many are on course, and a row for each with where it stands
  - Exercises (a block's, D4): the ones to swap first, then the ones that stay, and why; while the
    next block is to decide, a tap on a swap keeps it anyway (a link: the pick travels in the URL,
    review-links.ts, and the Start form posts it)
  - What changes (a block's, D5) is WhatChanges.svelte, its own chunk: the budget's awaited figure is
    the largest page, and this one is the biggest (review-body.ts importParts)
  - a section's page (D6): its statement, what its verdict adds, one item for each finding with its
    figures, and each chart's table twin under 'See the numbers'. No chart is drawn on a review page.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import type { CycleReviewData } from './cycle-data';
	import type { WeeklyReviewData } from './load';
	import {
		backOf,
		DETAIL,
		detailLabel,
		NO_CHOICES,
		partHref,
		partOfSection,
		toggledKeep,
		withChoices,
		type Choices
	} from './review-links';
	import type { SectionView } from './sections';

	let {
		review,
		part,
		choices = NO_CHOICES
	}: { review: WeeklyReviewData | CycleReviewData; part: string; choices?: Choices } = $props();

	const words = $derived(review.parts.find((p) => p.id === part)!);
	const back = $derived(backOf(review.key, part, detailLabel(review), choices));
	const section = $derived(review.sections.find((s) => partOfSection(s.id) === part));
	const adherence = $derived(review.adherence);
	/**
	 * The figure an item's head shows beside its label: its first, except a lift's progression, whose
	 * first is where it began (the page's own figures list all three): there, what it changed by.
	 */
	const headFigure = (item: SectionView['items'][number]) =>
		(item.id.startsWith('progression:') ? item.figures.find((f) => f.label === 'Change') : null) ??
		item.figures[0];
	/**
	 * A section's numbers: every chart's table twin and the table in words. One reads 'See the
	 * numbers'; several (a block's small multiples) each read as their own title.
	 */
	const tables = $derived(
		section
			? [
					...(section.chart ? [section.chart] : []),
					...(section.charts ?? []),
					...(section.table ? [{ title: section.title, table: section.table }] : [])
				]
			: []
	);

	/** The block's next block, while it is still to decide: a swap is a tap that keeps it anyway. */
	const deciding = $derived(
		review.kind === 'cycle' && review.next?.state === 'open' ? review.next : null
	);
</script>

<section
	class="part"
	aria-labelledby="part-title"
	data-part={part}
	data-section={section?.id}
	data-testid={section ? 'review-section' : 'review-part'}
>
	<div class="top">
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- resolved by backOf (review-links.ts) -->
		<a class="back-link" href={back.href} data-testid="part-back">
			<Icon name="chevron-left" size={16} />{back.label}
		</a>
	</div>

	{#if part === DETAIL}
		<header class="head">
			<h2 id="part-title" class="title" tabindex="-1">{words.statement}</h2>
			{#if review.span}<p class="subline">{review.span}</p>{/if}
		</header>
		<ul class="rows" data-testid="detail-lines">
			{#each review.detail as line (line.part)}
				<li data-testid="detail-line" data-part={line.part}>
					<ListRow
						title={line.name}
						value={line.value}
						href={withChoices(partHref(review.key, line.part), choices)}
					/>
				</li>
			{/each}
		</ul>
	{:else if part === 'sessions'}
		<h2 id="part-title" class="statement" tabindex="-1">{words.statement}</h2>
		{#if adherence}
			<ul class="rows">
				{#each adherence.counts as count (count.label)}
					<li data-value={count.value} data-testid="review-count-{count.label.toLowerCase()}">
						<ListRow static title={count.label} value={count.words} />
					</li>
				{/each}
			</ul>
			<p class="body" data-testid="review-adherence-words">{adherence.words}</p>
		{/if}
	{:else if part === 'trends' && review.kind === 'weekly'}
		<h2 id="part-title" class="statement" tabindex="-1">{words.statement}</h2>
		{#each review.notes as note (note.id)}
			<p class="lead" data-testid="review-note">{note.words}</p>
		{/each}
		{#if review.trends.length}
			<ul class="items">
				{#each review.trends as trend (trend.id)}
					<li class="item" data-testid="review-trend" data-id={trend.id}>
						<div class="line">
							<span class="label">{trend.label}</span>
							<span class="value" data-testid="verdict">{trend.word}</span>
						</div>
						<p class="words" data-testid="trend-words">
							{trend.words}{trend.change ? ` · ${trend.change}` : ''}
						</p>
					</li>
				{/each}
			</ul>
			<details class="numbers" data-testid="trend-method">
				<summary><Icon name="chevron-right" size={16} strokeWidth={2} />How it’s worked out</summary
				>
				{#each review.trends as trend (trend.id)}
					<h3>{trend.label}</h3>
					<dl class="method">
						<dt>Period</dt>
						<dd>{trend.context.period}</dd>
						<dt>What counts as good</dt>
						<dd>{trend.context.good}</dd>
						<dt>How it’s worked out</dt>
						<dd>{trend.context.method}</dd>
						{#if trend.context.caveat}
							<dt>Caveat</dt>
							<dd>{trend.context.caveat}</dd>
						{/if}
					</dl>
				{/each}
			</details>
		{/if}
	{:else if part === 'goals' && review.kind === 'cycle' && review.goals}
		{@const goals = review.goals}
		<h2
			id="part-title"
			class="statement"
			tabindex="-1"
			data-level={section?.verdict.level}
			data-testid="section-verdict"
		>
			{goals.statement}
		</h2>
		{#if goals.rows.length}
			<ul class="rows list">
				{#each goals.rows as goal (goal.id)}
					<li data-testid="review-item" data-id={goal.id}>
						<ListRow static strong={goal.behind} title={goal.label} value={goal.value} />
					</li>
				{/each}
			</ul>
		{/if}
		{#if goals.lead}<p class="lead" data-testid="section-words">{goals.lead}</p>{/if}
		{#if !goals.rows.length}
			<ul class="rows">
				<li>
					<ListRow title="Goals" href={resolve('/(app)/profile/[section]', { section: 'goals' })} />
				</li>
			</ul>
		{/if}
	{:else if part === 'effectiveness' && review.kind === 'cycle' && review.exercises}
		{@const exercises = review.exercises}
		<h2
			id="part-title"
			class="statement"
			tabindex="-1"
			data-level={section?.verdict.level}
			data-testid="section-verdict"
		>
			{exercises.statement}
		</h2>
		<ul class="rows list">
			{#each exercises.rows as exercise (exercise.id)}
				{#if deciding && exercise.swap}
					<!-- A tap keeps it anyway, or lets it rotate again: a link, so it works without JavaScript, and
					     the same page again (replaceState, no scroll, the focus where it is) with the pick in its URL. -->
					{@const kept = choices.keep.includes(exercise.id)}
					<li
						data-testid="next-cycle-keep"
						data-exercise={exercise.id}
						data-id={exercise.id}
						data-kept={kept ? '' : undefined}
						data-sveltekit-replacestate
						data-sveltekit-noscroll
						data-sveltekit-keepfocus
					>
						<ListRow
							strong={!kept}
							title={exercise.name}
							value={kept ? 'Stays, your pick' : exercise.value}
							href={withChoices(partHref(review.key, part), toggledKeep(choices, exercise.id))}
							data-sveltekit-preload-data="off"
						/>
					</li>
				{:else}
					<li data-testid="review-item" data-exercise={exercise.id} data-id={exercise.id}>
						<ListRow
							static
							strong={exercise.swap}
							title={exercise.name}
							value={exercise.value}
							valueTone={exercise.swap ? undefined : 'muted'}
						/>
					</li>
				{/if}
			{/each}
		</ul>
		{#if exercises.lead}<p class="lead" data-testid="section-words">{exercises.lead}</p>{/if}
	{:else if section}
		<h2
			id="part-title"
			class="statement"
			tabindex="-1"
			data-level={section.verdict.level}
			data-testid="section-verdict"
		>
			{words.statement}
		</h2>
		{#if words.lead}<p class="lead" data-testid="section-words">{words.lead}</p>{/if}
		{#if section.items.length}
			<ul class="items">
				{#each section.items as item (item.id)}
					<li class="item" data-testid="review-item" data-id={item.id}>
						<div class="line">
							<span class="label">{item.label}</span>
							{#if headFigure(item)}
								<span class="value" aria-hidden="true">{headFigure(item)?.words}</span>
							{/if}
						</div>
						<p class="words" data-testid="item-words">{item.words}</p>
						{#if item.reasons.length}
							<ul class="reasons">
								{#each item.reasons as reason (reason)}<li>{reason}</li>{/each}
							</ul>
						{/if}
						{#if item.figures.length}
							<dl class="figures">
								{#each item.figures as figure (figure.label)}
									<div data-label={figure.label} data-value={figure.value}>
										<dt>{figure.label}</dt>
										<dd>{figure.words}</dd>
									</div>
								{/each}
							</dl>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	{/if}
	{#if tables.length}
		<div class="tables">
			{#each tables as chart, i (i)}
				<ChartTable
					{...chart.table}
					title={chart.title}
					label={tables.length === 1 ? 'See the numbers' : chart.title}
				/>
			{/each}
		</div>
	{/if}
</section>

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

	.title,
	.statement {
		margin: 0;
		color: var(--color-text);
	}

	.title {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	.statement {
		padding-top: var(--space-10);
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
	}

	.subline,
	.lead,
	.body {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.lead {
		padding-top: var(--space-4);
	}

	.body {
		padding-top: var(--space-7);
	}

	.rows,
	.items,
	.reasons {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.rows,
	.items {
		padding-top: var(--space-7);
	}

	/* Goals and exercises stand under their statement a little further, as Paper draws them. */
	.rows.list {
		padding-top: var(--space-8);
	}

	.rows.list + .lead {
		padding-top: var(--space-7);
	}

	.tables {
		display: grid;
		gap: var(--space-2);
	}

	/* A value that is a list wraps at 320 px, ending at the row's edge, and never truncates. */
	.rows :global(.value) {
		flex: 0 1 auto;
		max-width: 65%;
		text-align: end;
	}

	.item {
		padding-block: var(--space-3);
		border-bottom: 1px solid var(--color-hairline);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.item:last-child {
		border-bottom-color: transparent;
	}

	.line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 2.25rem;
	}

	.label {
		font: var(--type-row);
		color: var(--color-text);
	}

	.value {
		flex: none;
		max-width: 50%;
		text-align: end;
		font-variant-numeric: tabular-nums;
	}

	.words {
		margin: 0;
	}

	.figures {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-1) var(--space-4);
		margin: 0;
	}

	.figures dt {
		color: var(--color-text-tertiary);
	}

	.figures dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
	}

	.tables,
	.numbers {
		padding-top: var(--space-7);
	}

	/* The trends' method, under a summary drawn as ChartTable's. */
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

	h3 {
		margin: var(--space-4) 0 var(--space-1);
		font: var(--type-row);
		font-weight: var(--weight-semibold);
	}

	.method {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.method dt {
		color: var(--color-text-tertiary);
	}

	.method dd {
		margin: 0 0 var(--space-2);
	}

	@media (width >= 64rem) {
		/* The pane's first line at 48: the link's text, not its 44 px box, as the list's (12.2). */
		.part {
			padding-top: calc(var(--space-12) - 0.6875rem);
		}

		.statement,
		.lead {
			max-width: 30rem; /* 480, Paper: no token */
		}
	}
</style>
