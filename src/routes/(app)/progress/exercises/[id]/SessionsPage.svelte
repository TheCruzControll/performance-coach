<!--
  @component
  Sessions with this lift (Instrument v2, spec v2/15 10.4; not drawn in Paper, so Records' shape): its
  title, "Your last five back squat sessions", then one row for each, its day and what was done
  ('4 sets · best 102.5 kg × 5'), each opening that workout. A lift with no session says so in one
  line. The words are the server's (LiftSessions): this formats nothing. Route-local to the lift's
  page.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import type { LiftSessions } from './lift-screen.ts';

	interface Props {
		sessions: LiftSessions;
	}

	let { sessions }: Props = $props();
</script>

<!-- Keyed by position: two sessions can share a day, and a repeated key must not throw at
     hydration (each_key_duplicate). -->
<div class="sessions" data-testid="sessions-page">
	<div class="title">
		<h1 data-testid="sessions-title">Sessions</h1>
		{#if sessions.kind === 'some'}<p class="lead">{sessions.lead}</p>{/if}
	</div>

	{#if sessions.kind === 'none'}
		<p class="none" data-testid="sessions-none">{sessions.line}</p>
	{:else}
		<ul class="list" data-testid="sessions-list">
			{#each sessions.rows as session, i (i)}
				<li>
					<ListRow
						title={session.title}
						value={session.summary}
						href={resolve('/(app)/progress/workouts/[[id]]', { id: session.id })}
						data-testid="recent-session"
					/>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.sessions {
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
	}

	.lead {
		margin: 0;
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.none {
		margin: 0;
		padding-top: var(--space-7);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.list {
		margin: 0;
		padding: var(--space-7) 0 0;
		list-style: none;
	}
</style>
