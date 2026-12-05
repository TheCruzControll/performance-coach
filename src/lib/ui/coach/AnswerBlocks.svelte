<!--
  @component
  A coach answer's finished blocks as plain text (v2/19b, section 4.3): paragraphs and lists on the
  canvas, with no box, edge, icon or label. Each block that is not a note opens with its kind word
  (Fact, Calculated, Recommendation, Safety), so the owner can tell a fact from a metric and a
  recommendation (PRD §12); the sources and methods are one tap away in SourcesSheet, opened by
  'Where this comes from'. A block the policy could not check (`grounded` false) carries
  'Not checked against your data' on a line of its own. Lists are rows. Over ANSWER_BLOCKS_SHOWN
  blocks, the rest wait behind 'Show all'.
  `drafts` are the blocks still arriving (v2/19c, section 5.3): each is drawn as a finished block's
  first paragraph, its kind word then its words so far, after the finished blocks and before 'Show
  all' and 'Where this comes from', so the swap when it completes moves no text.
  `sourcesId` is the answer's stored message id. A sheet whose code fails twice reloads the page
  with `?sources=<id>`, and the answer that id names opens its sheet once the code arrives. Its
  'Where this comes from' row takes focus first, so closing the sheet, or a history opened from
  a toast's Try again, returns focus there.
-->
<script lang="ts" module>
	/** The DOM id of the 'Where this comes from' row of answer `id` (its stored message id). */
	export const sourcesRowId = (id: string): string => `sources-${id}`;
</script>

<script lang="ts">
	import { onMount, tick, type Component } from 'svelte';
	import { page } from '$app/state';
	import {
		ANSWER_BLOCK_KIND_LABEL,
		type AnswerBlockKind,
		type CompletedBlock,
		type SourceRef
	} from '#lib/domain/coach/index.ts';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import Button from '../components/Button.svelte';
	import Icon from '../components/Icon.svelte';
	import RichText from './RichText.svelte';
	import { SCREEN_FAILURE_LABEL } from './coach-notices.ts';
	import {
		ANSWER_BLOCKS_SHOWN,
		UNCHECKED_LABEL,
		answerMethods,
		answerSources
	} from './answer-words.ts';

	/** A block still arriving: its kind and its words so far (the turn's draft). */
	interface Draft {
		block: number;
		kind: AnswerBlockKind;
		text: string;
	}

	interface Props {
		blocks: readonly CompletedBlock[];
		/** The blocks still arriving, after the finished ones (a live answer). */
		drafts?: readonly Draft[];
		/**
		 * An exercise source was chosen: the page opens that exercise's history over the sheet,
		 * given the answer's id (`sourcesId`). It may resolve to a function when the history's code
		 * did not arrive: the sheet closes, then the function raises the toast that says so, whose
		 * Try again a modal sheet would keep out of reach.
		 */
		onopenexercise?: (exerciseId: string, answerId: string | null) => unknown;
		/** The answer's stored message id: the `?sources=` reload names it. */
		sourcesId?: string | null;
		'data-testid'?: string;
	}

	let { blocks, drafts = [], onopenexercise, sourcesId = null, ...rest }: Props = $props();

	type SourcesSheetComponent = Component<{
		open: boolean;
		sources: readonly SourceRef[];
		methods: readonly string[];
		onopenexercise?: (exerciseId: string) => void;
		onclosed?: () => void;
	}>;

	let expanded = $state(false);
	const shown = $derived(expanded ? blocks : blocks.slice(0, ANSWER_BLOCKS_SHOWN));
	const hidden = $derived(blocks.length - shown.length);
	let items: HTMLElement[] = $state([]);

	const sources = $derived(answerSources(blocks));
	const methods = $derived(answerMethods(blocks));

	/** Reveal the rest, and take focus to the first block that was hidden. */
	async function showAll() {
		expanded = true;
		await tick();
		items[ANSWER_BLOCKS_SHOWN]?.focus();
	}

	// ---- The sources sheet, loaded on the first press ----------------------------------------

	let Sheet = $state.raw<SourcesSheetComponent | null>(null);
	let sheetOpen = $state(false);
	let loading = false;
	let failures = 0;
	/** The 'Where this comes from' row: the sheet opens from it, and gives focus back to it. */
	let row = $state<HTMLButtonElement>();
	/** What waits for the sheet to have closed: the toast a history that did not open raises. */
	let afterClose: (() => void) | null = null;

	// Left out of the server build and kept apart from .then(), as Thread's loaders are.
	const loadSheet = (): Promise<{ default: SourcesSheetComponent }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('./SourcesSheet.svelte');

	/**
	 * A source's exercise, opened over the sheet. When its code does not arrive the failure is a
	 * toast with Try again, which a modal sheet would keep out of reach, and which on a phone would
	 * sit at the top until the sheet goes: the sheet closes first, then the toast is raised.
	 */
	async function openExerciseFromSheet(exerciseId: string) {
		const raise = await onopenexercise?.(exerciseId, sourcesId);
		if (!isRaise(raise)) return;
		if (!sheetOpen) return raise();
		afterClose = raise;
		sheetOpen = false;
	}

	const isRaise = (value: unknown): value is () => void => typeof value === 'function';

	function closed() {
		const then = afterClose;
		afterClose = null;
		then?.();
	}

	/** Opens the sheet; `from` is the row pressed, which takes focus so closing returns to it. */
	function openSources(from?: HTMLElement | null) {
		from?.focus(); // WebKit does not focus a pressed button
		if (Sheet) {
			sheetOpen = true;
			return;
		}
		if (loading) return;
		loading = true;
		loadSheet().then(
			(module) => {
				loading = false;
				Sheet = module.default;
				sheetOpen = true;
			},
			() => {
				loading = false;
				// Chromium keeps a failed module fetch for the document's lifetime: start again.
				if (++failures >= 2 && sourcesId && navigator.onLine)
					return location.replace(`?sources=${encodeURIComponent(sourcesId)}`);
				toast.show(SCREEN_FAILURE_LABEL.chunk_failed, {
					tone: 'danger',
					duration: 0,
					action: { label: 'Try again', onclick: () => openSources(row) }
				});
			}
		);
	}

	onMount(() => {
		if (sourcesId && page.url.searchParams.get('sources') === sourcesId) openSources(row);
	});
</script>

<div class="answer" {...rest}>
	{#if shown.length}
		<ol class="blocks">
			{#each shown as block, i (block.block)}
				<li
					bind:this={items[i]}
					class="block"
					data-kind={block.kind}
					data-testid="answer-block"
					tabindex="-1"
				>
					<div class={['body', block.kind === 'metric' && 'tabular']}>
						<RichText
							nodes={block.ast}
							lead={block.kind === 'note' ? undefined : ANSWER_BLOCK_KIND_LABEL[block.kind]}
							rows
						/>
					</div>
					{#if !block.grounded}
						<p class="unchecked" data-testid="unchecked">{UNCHECKED_LABEL}</p>
					{/if}
				</li>
			{/each}
		</ol>
	{/if}
	{#each drafts as draft (draft.block)}
		<div class={['body', 'draft', draft.kind === 'metric' && 'tabular']} data-testid="answer-draft">
			<!-- The kind word, a space, then the words: a finished block's first paragraph. -->
			<p>
				{#if draft.kind !== 'note'}<span class="kind">{ANSWER_BLOCK_KIND_LABEL[draft.kind]}</span
					>{/if}
				{draft.text}
			</p>
		</div>
	{/each}
	{#if hidden > 0}
		<div class="more">
			<Button variant="link" onclick={showAll} data-testid="show-all-blocks"
				>Show all {blocks.length} parts</Button
			>
		</div>
	{/if}
	{#if sources.length > 0 || methods.length > 0}
		<button
			bind:this={row}
			type="button"
			class="sources-row"
			id={sourcesId ? sourcesRowId(sourcesId) : undefined}
			aria-haspopup="dialog"
			data-testid="answer-sources"
			onclick={(event) => openSources(event.currentTarget)}
		>
			<span>Where this comes from</span>
			<Icon name="chevron-right" size={14} />
		</button>
	{/if}
</div>
{#if Sheet}
	<Sheet
		bind:open={sheetOpen}
		{sources}
		{methods}
		onopenexercise={openExerciseFromSheet}
		onclosed={closed}
	/>
{/if}

<style>
	.answer {
		display: grid;
		gap: var(--space-3-5);
		justify-items: start;
		min-width: 0;
	}

	.blocks {
		display: grid;
		gap: var(--space-3-5);
		width: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.block {
		min-width: 0;
	}

	.block:focus-visible {
		outline-offset: 2px;
	}

	.body {
		min-width: 0;
		font: var(--type-body);
		color: var(--color-text);
	}

	/* The font shorthand above resets the numeric variant, so a metric asks for it again. */
	.body.tabular {
		font-variant-numeric: tabular-nums;
	}

	/* The answer's paragraphs are 14 px apart, and take the body's type and leading. */
	.body :global(.rich) {
		gap: var(--space-3-5);
		line-height: inherit;
	}

	/* A block still arriving: drawn as the finished block's first paragraph will be. */
	.draft p {
		margin: 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	.draft .kind {
		color: var(--color-text-tertiary);
	}

	.unchecked {
		margin: var(--space-1) 0 0;
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	.more {
		padding-top: var(--space-2);
	}

	/* A 56 px row, 8 px of it above the words (Paper). */
	.sources-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-2);
		width: 100%;
		min-height: 3.5rem;
		padding: var(--space-2) 0 0;
		border: 0;
		background: none;
		font: var(--type-secondary);
		line-height: 1.2;
		color: var(--color-text-secondary);
		text-align: left;
		cursor: pointer;
	}

	.sources-row :global(.icon) {
		flex: none;
		color: var(--color-text-tertiary);
	}

	.sources-row:focus-visible {
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.sources-row:hover {
			color: var(--color-text);
		}
	}
</style>
