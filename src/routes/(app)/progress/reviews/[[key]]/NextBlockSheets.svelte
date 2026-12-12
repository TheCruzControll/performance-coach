<!--
  @component
  The two sheets of the next block (spec v2/17, 8.3 and 9.7), one module, fetched with the first tap
  that needs either and rendered by the part of the screen that asked:
  - the start sheet (NextBlock, 'When should Build start?'): a row for each start on offer, its
    words and what a late start costs under them (the unplanned weeks, the weeks lost before the
    race), the rules' own start first, in 600 with a check. A row is a submit button of the Start
    form (`next-cycle-form`): it starts the block from that start, and the sheet closes as it posts.
    Offline, or while a post is on its way, the rows are disabled and the note says why.
  - the easier week's sheet (Parts, 'When is the easier week?'): three links to this page, as
    planned, moved to the other end or skipped, the one chosen in 600 with a check. A link closes
    the sheet by navigating (the page stays where it is: replaceState, no scroll).
  Both close when the page navigates (Back too), so none outlives the screen it was opened from.
-->
<script lang="ts" module>
	import type { NextCycleDeload, NextCyclePreviewView } from './next-cycle-data';

	/** What either sheet needs; the caller gives the props of the one it opens. */
	export interface BlockSheetsProps {
		/** The start sheet: whether it is open, the starts on offer (the rules' first), and why not now. */
		startOpen?: boolean;
		starts?: NextCyclePreviewView[];
		online?: boolean;
		pending?: boolean;
		/** The easier week's sheet: whether it is open, its places, the one chosen and each one's link. */
		easierOpen?: boolean;
		deload?: NextCycleDeload[];
		picked?: string;
		hrefOf?: (value: string) => string;
	}
</script>

<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';

	let {
		startOpen = $bindable(false),
		starts,
		online = true,
		pending = false,
		easierOpen = $bindable(false),
		deload,
		picked,
		hrefOf
	}: BlockSheetsProps = $props();

	// A sheet is part of the page it was opened from: leaving it, Back included, closes both.
	beforeNavigate(() => {
		startOpen = easierOpen = false;
	});

	const name = $derived(starts?.[0]?.name || 'your next block');
</script>

{#if starts}
	<BottomSheet bind:open={startOpen} title="When should {name} start?" data-testid="start-sheet">
		<ul class="starts">
			{#each starts as start, i (start.start)}
				<li>
					<button
						type="submit"
						class="pick"
						form="next-cycle-form"
						name="start"
						value={start.start}
						disabled={!online || pending}
						data-strong={i === 0 ? '' : undefined}
						data-start={start.start}
						data-testid="next-cycle-start"
					>
						<span class="text">
							<span class="title">{start.row}</span>
							{#if start.notes.length}
								<span class="subtitle">{start.notes.map((n) => n.words).join(' · ')}</span>
							{/if}
						</span>
						{#if i === 0}<Icon name="check" size={16} />{/if}
					</button>
				</li>
			{/each}
		</ul>
		<p class="note" data-testid="start-note">
			{online
				? 'Your plan gets a new version. Earlier versions stay in History.'
				: 'You’re offline. Starting waits until you’re back online.'}
		</p>
	</BottomSheet>
{/if}

{#if deload && hrefOf}
	<BottomSheet bind:open={easierOpen} title="When is the easier week?" data-testid="easier-sheet">
		<ul class="places" data-sveltekit-replacestate data-sveltekit-reset="false">
			{#each deload as place (place.value)}
				{@const chosen = place.value === picked}
				<li data-testid="next-cycle-deload-place" data-value={place.value}>
					<ListRow href={hrefOf(place.value)} title={place.label} strong={chosen}>
						{#snippet trailing()}{#if chosen}<Icon name="check" size={16} /><span
									class="visually-hidden">, chosen</span
								>{/if}{/snippet}
					</ListRow>
				</li>
			{/each}
		</ul>
	</BottomSheet>
{/if}

<style>
	.starts,
	.places {
		margin: 0;
		padding: var(--space-4) 0 0;
		list-style: none;
	}

	/* A row of ListRow's look, which draws a button of type button: this one submits the Start form. */
	.pick {
		display: flex;
		align-items: center;
		gap: var(--space-3-5);
		width: 100%;
		min-height: 3.75rem; /* 60, Paper */
		padding: var(--space-2) 0;
		border: 0;
		border-bottom: 1px solid var(--color-hairline);
		background: transparent;
		color: var(--color-text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	li:last-child > .pick {
		border-bottom-color: transparent;
	}

	.pick:disabled {
		cursor: default;
		color: var(--color-text-secondary);
	}

	/* The hairline is straight, so the row has no radius at rest. While a tint or a ring is drawn it
	   takes the radius and lets the hairline go (ListRow's way). */
	.pick:focus-visible {
		border-bottom-color: transparent;
		border-radius: var(--radius-sm);
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.pick:not(:disabled):hover {
			border-bottom-color: transparent;
			border-radius: var(--radius-sm);
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.text {
		flex: 1;
		display: grid;
		min-width: 0;
	}

	.title {
		font: var(--type-row);
	}

	.pick[data-strong] .title {
		font-weight: var(--weight-semibold);
	}

	.subtitle {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.pick :global(.icon) {
		flex: none;
	}

	.note {
		margin: 0;
		padding-top: var(--space-4);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}
</style>
