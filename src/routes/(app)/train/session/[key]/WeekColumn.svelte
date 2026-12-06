<!--
  @component
  The session's week beside it at a desk (Instrument v2, v2/08c; Paper, 11 · Desktop "Train"):
  Train's head, reduced (spec D12: no week line and no More, which stay on Train), from the
  server's words (detail.server.ts, sessionWeek). The week's place with its arrows, which lead to
  Train's week either side; its title and what is done; and `WeekLines`, each session's line a
  link to its page, the session shown marked as the page (`current`). Markup and CSS mirror
  Train's (src/routes/(app)/train/+page.svelte); Train itself is unchanged. In the HTML at every
  width and shown only from 1024 px, so the layout changes in CSS alone.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { navigating } from '$app/state';
	import Icon from '#lib/ui/components/Icon.svelte';
	import type { IconName } from '#lib/ui/icons/icons.ts';
	import type { SessionWeekView } from '#lib/ui/program/session-words.ts';
	import WeekLines from '#lib/ui/program/WeekLines.svelte';

	interface Props {
		week: SessionWeekView;
		/** The session shown: its line is the page's. */
		current: string;
	}

	let { week, current }: Props = $props();

	const sessionHref = (lineage: string) => resolve('/(app)/train/session/[key]', { key: lineage });
</script>

{#snippet arrow(href: string | null, label: string, icon: IconName, testId: string)}
	{#if href}
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- Train's week, from session-words.ts -->
		<a class="arrow" {href} aria-label={label} data-testid={testId}>
			<Icon name={icon} size={16} />
		</a>
	{:else}
		<span class="arrow" aria-hidden="true" data-off><Icon name={icon} size={16} /></span>
	{/if}
{/snippet}

<aside class="week" aria-labelledby="session-week-title" data-testid="session-week">
	<header class="top">
		<p class="position" data-testid="session-week-position">{week.position}</p>
		<nav aria-label="Weeks" class="arrows">
			{@render arrow(week.previous, 'Previous week', 'chevron-left', 'session-week-previous')}
			{@render arrow(week.next, 'Next week', 'chevron-right', 'session-week-next')}
		</nav>
	</header>
	<h2 id="session-week-title" class="title" data-testid="session-week-title">{week.title}</h2>
	<p class="status" data-testid="session-week-status">{week.status}</p>
	<WeekLines
		lines={week.lines}
		label={week.position}
		href={sessionHref}
		{current}
		pending={navigating.to && `${navigating.to.url.pathname}${navigating.to.url.search}`}
	/>
</aside>

<style>
	/* Below 1024 px the session stands alone: the week is in the HTML, not drawn. */
	.week {
		display: none;
	}

	@media (width >= 64rem) {
		.week {
			display: flex;
			flex-direction: column;
		}
	}

	/* The top line: the week's place, and the arrows at the end, their glyphs on the column's
	   edge (Train's). */
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-4);
		min-height: var(--touch-target);
		margin-top: var(--space-3);
	}

	.position {
		min-width: 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.arrows {
		display: flex;
		flex: none;
		margin-right: calc((var(--touch-target) - 1rem) / -2);
	}

	.arrow {
		display: grid;
		place-items: center;
		width: var(--touch-target);
		height: var(--touch-target);
		color: var(--color-text-secondary);
	}

	.arrow[data-off] {
		opacity: 0.35;
	}

	.title {
		margin-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	.status {
		margin-top: var(--space-2);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.week > :global(.week-lines) {
		margin-top: var(--space-8);
	}

	@media (hover: hover) and (pointer: fine) {
		.arrow:is(a):hover {
			color: var(--color-text);
		}
	}
</style>
