<!--
  @component
  An answer block's words (domain/coach/rich.ts) as elements: paragraphs, lists, emphasis,
  strong, code, links and refs. Never `{@html}`: every string is a text node, so markup, entities
  and markdown the server left literal stay literal. A link renders only for an app path (the
  server sends no other, see sourceAction); anything else shows its words as text. A ref shows its
  label; its action lives in the block's sources.
  `lead` is the block's kind word ('Fact'): it starts the first paragraph, or stands on a line of
  its own above a block that opens with a list (v2/19b, section 4.3). `rows` draws the lists as
  hairline rows, as an answer does; without it the lists are the ones every other screen shows.
-->
<script lang="ts">
	import type { RichNode } from '#lib/domain/coach/index.ts';
	import { reviewLinkPreload } from '../analytics/review-link.ts';

	interface Props {
		nodes: readonly RichNode[];
		lead?: string;
		rows?: boolean;
	}

	let { nodes, lead, rows = false }: Props = $props();

	/** An app path: one leading slash, never `//` or a backslash that a browser reads as one. */
	const appPath = (href: string) => /^\/(?![/\\])/.test(href) && !href.includes('\\');
</script>

{#snippet node(n: RichNode)}
	{#if n.type === 'paragraph'}
		<p>
			{#each n.children as child, i (i)}{@render node(child)}{/each}
		</p>
	{:else if n.type === 'list' && n.ordered}
		<ol>
			{#each n.children as child, i (i)}{@render node(child)}{/each}
		</ol>
	{:else if n.type === 'list'}
		<ul>
			{#each n.children as child, i (i)}{@render node(child)}{/each}
		</ul>
	{:else if n.type === 'item' && rows}
		<li>
			<span
				>{#each n.children as child, i (i)}{@render node(child)}{/each}</span
			>
		</li>
	{:else if n.type === 'item'}
		<li>
			{#each n.children as child, i (i)}{@render node(child)}{/each}
		</li>
	{:else if n.type === 'emphasis'}
		<em
			>{#each n.children as child, i (i)}{@render node(child)}{/each}</em
		>
	{:else if n.type === 'strong'}
		<strong
			>{#each n.children as child, i (i)}{@render node(child)}{/each}</strong
		>
	{:else if n.type === 'link' && appPath(n.href)}
		<a href={n.href} data-sveltekit-preload-data={reviewLinkPreload(n.href)}
			>{#each n.children as child, i (i)}{@render node(child)}{/each}</a
		>
	{:else if n.type === 'link'}
		{#each n.children as child, i (i)}{@render node(child)}{/each}
	{:else if n.type === 'code'}
		<code>{n.text}</code>
	{:else if n.type === 'ref'}
		<span class="ref">{n.label}</span>
	{:else}
		{n.text}
	{/if}
{/snippet}

<div class={['rich', rows && 'rows']}>
	{#if lead && nodes[0]?.type !== 'paragraph'}
		<p><span class="kind">{lead}</span></p>
	{/if}
	{#each nodes as n, i (i)}
		{#if i === 0 && lead && n.type === 'paragraph'}
			<p>
				<span class="kind">{lead}</span>
				{#each n.children as child, j (j)}{@render node(child)}{/each}
			</p>
		{:else}
			{@render node(n)}
		{/if}
	{/each}
</div>

<style>
	.rich {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
		overflow-wrap: anywhere;
		line-height: var(--leading-normal);
	}

	/* The server keeps a single newline inside a paragraph as '\n'. */
	p,
	li {
		white-space: pre-line;
	}

	ul,
	ol {
		display: grid;
		gap: var(--space-1);
		padding-left: var(--space-5);
	}

	ul {
		list-style: disc;
	}

	ol {
		list-style: decimal;
	}

	strong {
		font-weight: var(--weight-semibold);
	}

	/* Only the upright font ships: let the browser slant it rather than drop the emphasis. */
	em {
		font-style: italic;
		font-synthesis-style: auto;
	}

	code {
		padding: 0 var(--space-1);
		border-radius: var(--radius-xs);
		background: var(--color-surface-2);
		font-family: var(--font-numeric);
		font-size: 0.92em;
	}

	.ref {
		font-weight: var(--weight-medium);
	}

	/* The kind word: the block's own size, in tertiary, so it marks the words without shouting. */
	.kind {
		color: var(--color-text-tertiary);
	}

	/* An answer's lists: rows on the canvas, a hairline under each but the last. */
	.rows ul,
	.rows ol {
		gap: 0;
		padding-left: 0;
	}

	.rows ul {
		list-style: none;
	}

	.rows ol {
		list-style: decimal inside;
	}

	.rows li {
		min-height: 3.125rem;
		padding-block: var(--space-3-5);
		border-bottom: 1px solid var(--color-hairline);
		font: var(--type-secondary);
		line-height: 1.2;
		color: var(--color-text);
		font-variant-numeric: tabular-nums;
	}

	.rows li:last-child {
		border-bottom: 0;
	}

	.rows ul > li {
		display: flex;
		align-items: center;
	}

	.rows ol > li {
		display: list-item;
	}

	.rows ol > li::marker {
		color: var(--color-text-tertiary);
	}

	.rows ul + p,
	.rows ol + p {
		padding-top: var(--space-5);
	}

	a {
		color: var(--color-accent-text);
		text-decoration: underline;
		text-underline-offset: 0.18em;
	}

	@media (hover: hover) and (pointer: fine) {
		a:hover {
			text-decoration-thickness: 2px;
		}
	}
</style>
