<!--
  @component
  The top line of every Coach screen (v2/19a, section 3.2): the screen's name as the page's one
  heading, the practice coach's two quiet words beside it on a test build, and History at the
  right, the way to the other conversations. The name is 'Coach' on the conversation list and the
  conversation's own name on a conversation (`span.name`, so the owner's rename and Manage can wrap
  it later). It is not a control here.
-->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { MOCK_BADGE } from '#lib/ui/coach/coach-notices.ts';

	let { name, practice = false }: { name: string; practice?: boolean } = $props();
</script>

<header class="top">
	<div class="left">
		<h1 id="thread-title" class="heading"><span class="name">{name}</span></h1>
		{#if practice}
			<span class="practice" data-testid="mock-badge"
				>· {MOCK_BADGE.label}<span class="visually-hidden">: {MOCK_BADGE.description}</span></span
			>
		{/if}
	</div>
	<a class="history" href={resolve('/(app)/coach/history')} data-testid="coach-history">History</a>
</header>

<style>
	.top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 2.75rem;
		padding-top: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.left {
		display: flex;
		align-items: baseline;
		gap: var(--space-1-5);
		min-width: 0;
	}

	/* One heading, one line: a long name ends in an ellipsis, not a second line. */
	.heading {
		min-width: 0;
		font: inherit;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.name {
		color: var(--color-text-secondary);
	}

	.practice {
		flex: none;
		color: var(--color-text-tertiary);
		white-space: nowrap;
	}

	.history {
		display: inline-flex;
		flex: none;
		align-items: center;
		min-width: var(--touch-target);
		min-height: var(--touch-target);
		color: var(--color-text-secondary);
		border-radius: var(--radius-sm);
	}

	.history:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: 2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.history:hover {
			color: var(--color-text);
		}
	}
</style>
