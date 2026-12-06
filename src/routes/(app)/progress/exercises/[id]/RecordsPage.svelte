<!--
  @component
  All records for a lift (Instrument v2, spec v2/15 10.3; Paper 6 · Progress Row 3 "All records"):
  its title and what it lists, the heaviest load for each rep count the lift has a record at (the
  newest in 600, its day in the third column), "Records broken" (every record the lift has beaten,
  newest first, each saying what was set and what it beat), and the row to the sessions with the
  lift. A lift with no record says so in one line in place of both lists; a lift that cannot hold
  a rep max (a bodyweight lift's records are its most reps) or has broken none leaves that list and
  its label out. Records are every workout's, all time: no period. The words and numbers are the
  server's (LiftRecords): this formats nothing. Route-local to the lift's page.
-->
<script lang="ts">
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import FigureRows from '../../FigureRows.svelte';
	import type { LiftRecords } from './lift-screen.ts';

	interface Props {
		records: LiftRecords;
		/** The sessions page's address. */
		sessionsHref: string;
	}

	let { records, sessionsHref }: Props = $props();
</script>

<div class="records" data-testid="records-page">
	<div class="title">
		<h1 data-testid="records-title">Records</h1>
		<p class="lead">{records.lead}</p>
	</div>

	{#if records.kind === 'none'}
		<p class="none" data-testid="records-none">{records.line}</p>
	{:else}
		{#if records.repMaxes.length > 0}
			<div class="rep-maxes">
				<FigureRows rows={records.repMaxes} changeWidth="date" data-testid="rep-maxes" />
			</div>
		{/if}
		{#if records.broken.length > 0}
			<section class="broken" aria-labelledby="records-broken-label" data-testid="records-broken">
				<p class="label" id="records-broken-label">Records broken</p>
				<FigureRows rows={records.broken} />
			</section>
		{/if}
	{/if}

	<div class="sessions">
		<!-- eslint-disable svelte/no-navigation-without-resolve -- built by lift-page.ts (liftHref) -->
		<ListRow title="Sessions with this lift" href={sessionsHref} data-testid="lift-sessions" />
		<!-- eslint-enable svelte/no-navigation-without-resolve -->
	</div>
</div>

<style>
	.records {
		display: grid;
		min-width: 0;
		/* The last part clears the tab bar's inset (v2/15 4.3). */
		padding-bottom: var(--space-11);
	}

	.title {
		display: grid;
		gap: var(--space-2);
		padding-top: var(--space-10);
	}

	h1 {
		margin: 0;
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
		overflow-wrap: anywhere;
	}

	.lead,
	.none,
	.label {
		margin: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.lead {
		font: var(--type-body);
	}

	.none {
		padding-top: var(--space-7);
	}

	.rep-maxes {
		padding-top: var(--space-7);
		min-width: 0;
	}

	.broken {
		padding-top: var(--space-9);
		min-width: 0;
	}

	.label {
		padding-bottom: var(--space-1-5);
	}

	.sessions {
		padding-top: var(--space-9);
		min-width: 0;
	}
</style>
