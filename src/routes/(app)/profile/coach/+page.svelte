<!--
  What the coach knows (v2/20b, section 4.7; Paper, 8 · Coach "What it knows" and 14 · "Profile, what
  the coach knows"): the coaching memory as one plain list, each row a record in its own words.
  Nine labelled sections are one list; where each thing came from sits at the row's end from
  1024 px, and on a phone a chevron says there is more, which its sheet tells. A row with a place
  to go (Profile for what it holds, the workout, the plan, the proposal) opens that sheet; a plain
  fact is a plain row. Forgetting comes in v2/20c. Knowing nothing yet is a statement at the foot
  with two rows to the places that fill it. Every word is composed in the load (knows.server.ts),
  from structured records only, never a conversation. The sheet's code is fetched on first intent
  (a press or a touch), so the list costs the page none of it. From 1024 px Profile's list sits
  beside it with this row open (Profile's measure, layout.css) and the back link is hidden. From
  History's row the back link goes there, else to Profile.
-->
<script lang="ts">
	import { onMount, type Component } from 'svelte';
	import { resolve } from '$app/paths';
	import { preferences } from '#lib/client/preferences.svelte.ts';
	import Icon from '#lib/ui/components/Icon.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import { SCREEN_FAILURE_LABEL } from '#lib/ui/coach/coach-notices.ts';
	import type { KnowsItem } from '#lib/ui/coach/knows.ts';
	import type { ProfileAnswers } from '#lib/ui/profile/answers.ts';
	import { themeLabel } from '#lib/ui/profile/appearance.ts';
	import ProfileList from '#lib/ui/profile/ProfileList.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import KnowsFailed from './KnowsFailed.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const PROFILE = resolve('/(app)/profile');
	const HISTORY = resolve('/(app)/coach/history');
	const GOALS = resolve('/(app)/profile/[section]', { section: 'goals' });
	const EQUIPMENT = resolve('/(app)/profile/[section]', { section: 'equipment' });

	// This device's theme, for the list's Appearance row: known once the page has mounted.
	let mounted = $state(false);
	onMount(() => {
		preferences.load();
		mounted = true;
	});

	// The rows' answers stream from the Profile layout's load, as on Profile: the list stays
	// mounted and its values fill in. A newer load (after a save) replaces an older one's.
	let answers = $state<ProfileAnswers | null>(null);
	$effect(() => {
		const sent = data.answers;
		void sent.then((a) => {
			if (data.answers === sent) answers = a;
		});
	});

	const items = $derived(data.failed ? [] : data.items);
	/** The heading: where focus goes once Try again has loaded the page. */
	let heading = $state<HTMLElement>();

	// ---- One thing it knows ------------------------------------------------------------------

	type SheetComponent = Component<{ open: boolean; item: KnowsItem }>;
	let Sheet = $state.raw<SheetComponent | null>(null);
	let picked = $state.raw<KnowsItem | null>(null);
	let open = $state(false);
	let failed = false;

	// Client only, and apart from .then(): Vite moves `import(…).then(…)` whole into its preloader,
	// whose own failures would skip the handlers (as ThreadList's sheets explain).
	const load = (): Promise<{ default: SheetComponent }> =>
		import.meta.env.SSR
			? Promise.reject(new Error('client only'))
			: import('#lib/ui/coach/KnowsSheet.svelte');

	/** On first touch: the code starts arriving before the press lands. Quiet if it fails. */
	function warm() {
		if (!Sheet)
			load().then(
				(module) => (Sheet = module.default),
				() => {}
			);
	}

	/** A press opens the sheet; while its code is on the way the sheet waits for it. */
	function show(item: KnowsItem) {
		picked = item;
		open = true;
		if (Sheet) return;
		load().then(
			(module) => (Sheet = module.default),
			() => {
				// Nothing is open without its code: the sheet must not mount later, already open on
				// this item, when another press (or a touch) brings the code in. Try again asks again.
				open = false;
				picked = null;
				// A second failure while online is a deploy that moved the chunk: a reload gets it.
				if (failed && navigator.onLine) return location.reload();
				failed = true;
				toast.show(SCREEN_FAILURE_LABEL.chunk_failed, {
					tone: 'danger',
					duration: 0,
					action: { label: 'Try again', onclick: () => show(item) }
				});
			}
		);
	}
</script>

<svelte:head>
	<title>What the coach knows · Performance Coach</title>
</svelte:head>

<div class="split" data-layout="split" data-measure="profile" data-testid="knows-screen">
	<nav class="sections" aria-label="Profile">
		<ProfileList
			{answers}
			theme={mounted ? themeLabel(preferences.theme) : undefined}
			current="coach"
		/>
	</nav>

	<div class="column" class:empty={!data.failed && items.length === 0}>
		{#if data.failed}
			<KnowsFailed back={data.back} onrecovered={() => heading?.focus()} />
		{:else}
			{#if data.back === 'history'}
				<a class="back-link" href={HISTORY} data-testid="back-to-history">
					<Icon name="chevron-left" size={16} /> History
				</a>
			{:else}
				<a class="back-link" href={PROFILE} data-testid="back-to-profile">
					<Icon name="chevron-left" size={16} /> Profile
				</a>
			{/if}
			<header class="head">
				<h1 class="title" tabindex="-1" bind:this={heading}>What the coach knows</h1>
				<p class="lead">From your profile and training, never from old conversations.</p>
			</header>
			{#if items.length > 0}
				<ol class="knows">
					<!-- Keyed by place: two things can read the same. -->
					{#each items as item, i (i)}
						<li data-testid="knows-row" data-kind={item.key}>
							{#if item.link}
								<button
									type="button"
									class="row interactive"
									aria-haspopup="dialog"
									onpointerdown={warm}
									onclick={() => show(item)}
								>
									<span class="words">{item.title}</span>
									<span class="from">{item.from}</span>
									<span class="chevron"><Icon name="chevron-right" size={18} /></span>
								</button>
							{:else}
								<div class="row plain">
									<span class="words">{item.title}</span>
									<span class="from">{item.from}</span>
								</div>
							{/if}
						</li>
					{/each}
				</ol>
			{:else}
				<section class="statement" data-testid="knows-empty">
					<h2>I don’t know much about you yet</h2>
					<p>Add your goals and equipment, and every conversation starts from them.</p>
				</section>
				<div class="places" data-testid="knows-places">
					<ListRow title="Goals" href={GOALS} />
					<ListRow title="Equipment" href={EQUIPMENT} />
				</div>
			{/if}
		{/if}
	</div>
</div>
{#if Sheet && picked}<Sheet bind:open item={picked} />{/if}

<style>
	.sections {
		display: none;
	}

	.column {
		display: grid;
		align-content: start;
	}

	/* Nothing known yet: the statement sits at the column's foot, over the tab bar. */
	.column.empty {
		display: flex;
		flex-direction: column;
		min-height: calc(100svh - var(--nav-inset-bottom) - var(--safe-top));
	}

	/* In the empty column (a flex column) the link keeps its own width, as it does in the grid. */
	.column.empty .back-link {
		align-self: flex-start;
	}

	.head {
		display: grid;
		gap: var(--space-2);
	}

	/* 40 px under the back link, as a section's title is. */
	.title {
		padding-top: var(--space-10);
		font: var(--type-title);
		letter-spacing: var(--tracking-display);
		color: var(--color-text);
	}

	/* A heading takes focus only from the page (after Try again), and is not a control. */
	.title:focus {
		outline: none;
	}

	.lead {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.knows {
		margin: 0;
		padding: var(--space-4) 0 0;
		list-style: none;
	}

	/* A row is ListRow's: 60 px, a hairline under it but the list's last. Its own markup, because
	   the words wrap (17/26) and a fact has no chevron and no focus. */
	.row {
		display: flex;
		align-items: center;
		gap: var(--space-4);
		width: 100%;
		min-height: 3.75rem;
		padding: var(--space-4) 0;
		border: 0;
		border-bottom: 1px solid var(--color-hairline);
		border-radius: var(--radius-sm);
		background: transparent;
		color: var(--color-text);
		font: var(--type-body);
		text-align: left;
	}

	li:last-child > .row {
		border-bottom-color: transparent;
	}

	.interactive {
		cursor: pointer;
	}

	.interactive:active {
		background: var(--color-surface-2);
		box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
	}

	/* The amber ring, inset: the tint reaches past the row, and the ring must stay in view. */
	.interactive:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.interactive:hover {
			background: var(--color-surface-2);
			box-shadow: 0 0 0 var(--space-2) var(--color-surface-2);
		}
	}

	.words {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	/* Where it came from: at a desk it is drawn beside the words, on a phone a row with a sheet
	   leaves it to the sheet. */
	.from {
		display: none;
		flex: none;
		font: var(--type-secondary);
		line-height: 1.2;
		color: var(--color-text-tertiary);
	}

	/* A fact has no sheet to say where it came from, so on a phone it says it under its words. */
	.plain {
		display: grid;
		align-content: center;
		gap: var(--space-1);
	}

	.plain .from {
		display: block;
	}

	.chevron {
		display: inline-flex;
		flex: none;
		color: var(--color-text-tertiary);
	}

	.statement {
		display: grid;
		gap: var(--space-3);
		margin-top: auto;
	}

	.statement h2 {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		color: var(--color-text);
	}

	.statement p {
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.places {
		padding: var(--space-5) 0 var(--space-12);
	}

	@media (width >= 64rem) {
		.sections {
			display: block;
			/* Level with the open screen's top (Paper, 14: the detail column pads 48 px). */
			padding-top: var(--space-12);
		}

		/* The list says where you are, and the rail is the way out. */
		.back-link {
			display: none;
		}

		/* 32/38 at a desk, as a section's title, and the lead no wider than 440 px. */
		.title {
			font: var(--type-statement);
			letter-spacing: var(--tracking-statement);
		}

		.head {
			padding-bottom: var(--space-4);
		}

		.lead {
			max-width: 27.5rem;
		}

		.row {
			font: var(--type-row);
		}

		.from {
			display: inline;
		}

		/* From 1024 px it is at the row's end, as a row with a sheet's is. */
		.plain {
			display: flex;
			align-content: normal;
			gap: var(--space-4);
		}

		.plain .from {
			display: inline;
		}

		.chevron {
			display: none;
		}
	}
</style>
