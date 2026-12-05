<!--
  @component
  The greeting of an empty conversation (v2/19a, section 3.3): 'Ask me about your training' and
  three questions to tap, one column at every width. A tap fills the composer (`onpick`) and sends
  nothing; with no `onpick` the questions are disabled. Each question keeps its words as its
  accessible name and its `prompt` class (the specs find them by it).
-->
<script lang="ts">
	let { onpick }: { onpick?: (text: string) => void } = $props();

	/** Paper's three questions (Q14); the composer takes the one tapped. */
	const SUGGESTIONS = [
		'How has my bench moved this month?',
		'Should I add weight to my squat?',
		'What should I focus on next week?'
	];
</script>

<section class="empty-conversation" aria-labelledby="prompts-heading">
	<h2 id="prompts-heading" class="greeting">Ask me about your training</h2>
	<ul class="prompts">
		{#each SUGGESTIONS as prompt (prompt)}
			<li>
				<button type="button" class="prompt" disabled={!onpick} onclick={() => onpick?.(prompt)}
					>{prompt}</button
				>
			</li>
		{/each}
	</ul>
</section>

<style>
	.empty-conversation {
		margin-top: auto;
		padding-bottom: var(--space-7);
	}

	.greeting {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	/* From 1024 px the greeting is the desktop title, at most 30rem wide (v2/19a, section 9.1). */
	@media (width >= 64rem) {
		.greeting {
			font: var(--type-title);
			letter-spacing: var(--tracking-display);
			max-width: 30rem;
			padding-bottom: var(--space-8);
		}
	}

	.prompts {
		display: grid;
		margin: 0;
		padding: var(--space-7) 0 0;
		list-style: none;
	}

	.prompts li {
		border-bottom: 1px solid var(--color-hairline);
	}

	.prompts li:last-child {
		border-bottom: 0;
	}

	.prompt {
		display: flex;
		width: 100%;
		min-height: 3.75rem;
		align-items: center;
		text-align: start;
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		font: var(--type-row);
		color: var(--color-text-secondary);
		cursor: pointer;
	}

	.prompt:disabled {
		cursor: default;
	}

	.prompt:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.prompt:enabled:hover {
			color: var(--color-text);
		}
	}
</style>
