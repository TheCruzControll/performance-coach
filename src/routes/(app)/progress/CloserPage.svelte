<!--
  @component
  A Look closer row's page, as a page of its own (Instrument v2, spec v2/15 7.1; Paper 6 · Progress
  Row 3 "Muscle groups"): the page's sentence, then its rows (a label over them when it has one,
  the figures as plain rows, the lines under them and the rows that go to a page), then each chart's
  table twin in its kept wrapper, closed. The words and numbers are the server's (Closer,
  screen.ts): this formats nothing. The page's name is its h1, visually hidden under the sentence
  (All lifts' page, which has no sentence, draws it as its title), and the same in every state, so
  the title SvelteKit announces and the h1 agree. A closer this period does not have (the view is in
  a state, or it has nothing of it) is the view's state words when it has them, with the rows they
  point at (the first week's "Here is the week so far"), else "Nothing to show here for the last 12
  weeks", and a row back to the view. A line is secondary under its rows, tertiary when it is a
  note under them (Best efforts' race line), and a written note (Your notes) is a text line in body
  size with its day under it. The frame around it (the top line,
  the period sheet, the failed state) is the route's. Route-local to Progress.
-->
<script lang="ts">
	import ChartTable from '#lib/ui/charts/ChartTable.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import type { Period } from '#lib/domain/analytics/period-names.ts';
	import type { CloserDetail } from './detail.ts';
	import { closerEmpty, detailName } from './detail-page.ts';
	import FigureRows from './FigureRows.svelte';
	import type { Closer, FigureRow } from './screen.ts';

	interface Props {
		detail: CloserDetail;
		/** The closer, or null when the view has none for this period. */
		closer: Closer | null;
		/** The view's own state words, for a page with no closer. */
		state: { statement: string; lead: string; rows: FigureRow[] } | null;
		/** The way back to the view: its row names it. */
		back: { href: string; label: string };
		period: Period;
	}

	let { detail, closer, state, back, period }: Props = $props();

	const name = $derived(detailName(detail));
	const empty = $derived(closerEmpty(period, state));
</script>

<!-- The lists are the server's and never reorder; keyed by position, so a repeated word in them
     must not throw at hydration (each_key_duplicate). -->
<div class="closer-page" data-testid="closer-page" data-detail={detail}>
	{#if closer}
		{#if detail === 'lifts'}
			<h1 class="title" data-testid="detail-title">{name}</h1>
		{:else}
			<h1 class="visually-hidden">{name}</h1>
			<h2 class="statement" data-testid="detail-statement">{closer.statement}</h2>
		{/if}

		<section class="rows" class:titled={detail === 'lifts'} data-testid={closer.testid}>
			{#if closer.heading && closer.rows.length > 0}
				<p class="label">{closer.heading}</p>
			{/if}
			{#if closer.rows.length > 0}
				<FigureRows
					rows={closer.rows}
					wide={closer.wide}
					valueWidth={closer.valueWidth}
					changeWidth={closer.changeWidth}
				/>
			{/if}
			{#if closer.lines.length > 0}
				<div class="lines" class:written={closer.lines.some((line) => line.day)}>
					{#each closer.lines as line, i (i)}
						{#if line.day}
							<div class="written-note" data-testid={line.testid}>
								<p class="note">{line.text}</p>
								<p class="day">{line.day}</p>
							</div>
						{:else}
							<p class="line" class:quiet={line.tone === 'note'} data-testid={line.testid}>
								{line.text}
							</p>
						{/if}
					{/each}
				</div>
			{/if}
			{#if closer.links.length > 0}
				<div class="links">
					{#each closer.links as link, i (i)}
						<!-- eslint-disable svelte/no-navigation-without-resolve -- built on the server (screens/strength.ts) -->
						<ListRow title={link.title} href={link.href} data-testid={link.testid} />
						<!-- eslint-enable svelte/no-navigation-without-resolve -->
					{/each}
				</div>
			{/if}
		</section>

		{#if closer.twins.length > 0}
			<div class="twins">
				{#each closer.twins as twin, i (i)}
					<div class="twin" data-testid={twin.testid}>
						{#if twin.note}<p class="line">{twin.note}</p>{/if}
						<ChartTable title={twin.title} label={twin.label} {...twin.table} />
					</div>
				{/each}
			</div>
		{/if}
	{:else}
		<h1 class="visually-hidden">{name}</h1>
		<h2 class="statement" data-testid="detail-statement">{empty.statement}</h2>
		<p class="lead">{empty.lead}</p>
		{#if empty.rows.length > 0}
			<div class="week">
				<FigureRows rows={empty.rows} />
			</div>
		{/if}
		<div class="back">
			<!-- eslint-disable svelte/no-navigation-without-resolve -- built by detail-page.ts (detailBack) -->
			<ListRow title={back.label} href={back.href} data-testid="detail-empty" />
			<!-- eslint-enable svelte/no-navigation-without-resolve -->
		</div>
	{/if}
</div>

<style>
	.closer-page {
		display: grid;
		align-content: start;
		min-width: 0;
		/* The last part clears the tab bar's inset (v2/15 4.3). */
		padding-bottom: var(--space-11);
	}

	.statement,
	.title {
		margin: 0;
		padding-top: var(--space-10);
		overflow-wrap: anywhere;
		color: var(--color-text);
	}

	.statement {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
	}

	.title {
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
	}

	.lead {
		margin: 0;
		padding-top: var(--space-3);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.rows {
		padding-top: var(--space-8);
		min-width: 0;
	}

	/* Under a title, not a sentence: 28, as the title block's rows in Paper's All lifts. */
	.rows.titled {
		padding-top: var(--space-7);
	}

	.label,
	.line,
	.day {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* A note under rows (Best efforts' race line) is quieter than a line that says what the rows are. */
	.line.quiet {
		color: var(--color-text-tertiary);
	}

	/* A written note: its words as text in body size (17/26), its day under it. Never markup. */
	.note {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.written-note {
		display: grid;
		gap: var(--space-1);
	}

	.lines.written {
		gap: var(--space-6);
	}

	.label {
		padding-bottom: var(--space-1-5);
	}

	/* 28 under the rows, 12 between lines. */
	.lines {
		display: grid;
		gap: var(--space-3);
		padding-top: var(--space-7);
	}

	.links {
		padding-top: var(--space-4);
	}

	.twins {
		display: grid;
		gap: var(--space-5);
		padding-top: var(--space-9);
		min-width: 0;
	}

	.twin {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}

	.week {
		padding-top: var(--space-8);
	}

	.back {
		padding-top: var(--space-8);
	}
</style>
