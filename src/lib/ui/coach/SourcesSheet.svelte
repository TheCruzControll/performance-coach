<!--
  @component
  "Where this comes from" (v2/19b, section 4.4): one answer's sources, and how its metrics were
  calculated, in a BottomSheet. Code-split: AnswerBlocks loads it on the first press. Each source
  is a row: a link follows its page and closes the sheet; an exercise opens its history over this
  sheet (`onopenexercise`), and the row takes focus first, so closing that history returns focus
  to the row; plain words are a static row. A metric's method is a paragraph under the rows.
-->
<script lang="ts">
	import { sourceAction, type SourceRef } from '#lib/domain/coach/index.ts';
	import { reviewLinkPreload } from '../analytics/review-link.ts';
	import BottomSheet from '../components/BottomSheet.svelte';
	import Icon from '../components/Icon.svelte';
	import { sourceName, sourceValue, sourceWords } from './answer-words.ts';

	interface Props {
		open?: boolean;
		sources: readonly SourceRef[];
		methods: readonly string[];
		onopenexercise?: (exerciseId: string) => void;
		/** It has closed and given focus back (BottomSheet's `onclosed`). */
		onclosed?: () => void;
	}

	let { open = $bindable(false), sources, methods, onopenexercise, onclosed }: Props = $props();
</script>

<BottomSheet bind:open title="Where this comes from" {onclosed} data-testid="sources-sheet">
	{#if sources.length}
		<ul class="sources" aria-label="Sources">
			{#each sources as ref (`${ref.type}:${ref.id}`)}
				{@const words = sourceWords(ref)}
				{@const action = sourceAction(ref)}
				{@const value = sourceValue(ref)}
				{#snippet content()}
					<span class="title">{words.title}</span>
					{#if value && words.day}
						<time class="value" datetime={words.day}>{value}</time>
					{:else if value}
						<span class="value">{value}</span>
					{/if}
					{#if action}<Icon name="chevron-right" size={14} />{/if}
				{/snippet}
				<li>
					{#if action?.kind === 'link'}
						<a
							class="row"
							href={action.href}
							data-sveltekit-preload-data={reviewLinkPreload(action.href)}
							aria-label={sourceName(ref)}
							onclick={() => (open = false)}>{@render content()}</a
						>
					{:else if action?.kind === 'exercise_history'}
						<button
							type="button"
							class="row"
							aria-label={sourceName(ref)}
							onclick={(event) => {
								event.currentTarget.focus();
								onopenexercise?.(action.exerciseId);
							}}>{@render content()}</button
						>
					{:else}
						<div class="row static">{@render content()}</div>
					{/if}
				</li>
			{/each}
		</ul>
	{/if}
	{#each methods as method, i (i)}
		<p class="method">{method}</p>
	{/each}
</BottomSheet>

<style>
	.sources {
		display: grid;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.sources li:not(:last-child) {
		border-bottom: 1px solid var(--color-hairline);
	}

	.row {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		min-height: 3.75rem;
		padding: var(--space-2) 0;
		border: 0;
		background: none;
		color: var(--color-text);
		text-align: left;
		text-decoration: none;
		cursor: pointer;
	}

	.row.static {
		cursor: default;
	}

	.title {
		flex: 1;
		min-width: 0;
		font: var(--type-row);
		overflow-wrap: anywhere;
	}

	.value {
		padding-right: var(--space-3-5);
		font: var(--type-secondary);
		line-height: 1.2;
		color: var(--color-text-secondary);
		text-align: right;
	}

	.row :global(.icon) {
		flex: none;
		color: var(--color-text-tertiary);
	}

	.method {
		padding-top: var(--space-5);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		overflow-wrap: anywhere;
	}

	/* A row that opens something takes ListRow's tint, as the rows of the sheets it sits beside do. */
	.row:not(.static):active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	@media (hover: hover) and (pointer: fine) {
		.row:not(.static):hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}
</style>
