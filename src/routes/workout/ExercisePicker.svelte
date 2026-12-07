<!--
  @component
  Add an exercise (PRD §7, v2/11e D2 and D3): a searchable picker over the exercise library this
  device caches (library.ts), as a screen beside the set, not a sheet. The strength view
  (StrengthView.svelte) draws it in the set's place with the top line's ×, and keeps the set under
  it; it is code-split and loaded on the first intent of an Add an exercise row or button. Each
  opening mounts it afresh. The heading is the page's one h1 and takes the focus; the search
  follows it.
  - It lists the cached copy at once, and revalidates it when online: a new library replaces the
    list. With nothing cached, three skeleton rows (aria-busy) while the server is asked.
  - The search matches names and aliases ('RDL'), best first. Each result is a row with the
    equipment it needs under its name. ArrowDown moves from the search to the results, the arrows,
    Home and End move along them, ArrowUp from the first returns to the search; Enter in the
    search adds the first result, Enter or a tap on a result adds that.
  - Picking one adds it after the session's last exercise and makes it current, on this device
    only until its first set is logged (`onpicked`: the view closes the screen).
  - Nothing matches: 'Nothing called yoke walk.' and a row that adds it as the owner's own.
  - No library on this device and offline: 'Your exercise list isn’t on this device yet', with Try
    again. Online with no answer: the list couldn’t load, with Try again. No Add my own without the
    list (the form checks the name against it).
  - Add my own (`onown`, with the name when nothing matched) hands over to the form, which the view
    draws in its place; back from it returns here with the search kept, so the screen stays
    mounted, hidden (`hidden`).
-->
<script lang="ts">
	import {
		addExercise,
		refreshLibrary,
		searchLibrary,
		type Library
	} from '#lib/client/workout/library.ts';
	import type { WorkoutStore } from '#lib/client/workout/store.ts';
	import { needsLine } from '#lib/domain/workout/copy.ts';
	import type { WorkoutView } from '#lib/domain/workout/index.ts';
	import Skeleton from '#lib/ui/components/Skeleton.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import { tick, untrack } from 'svelte';
	import MenuRow from './MenuRow.svelte';

	interface Props {
		view: WorkoutView;
		store: WorkoutStore;
		/** Kept mounted while the form shows in its place. */
		hidden?: boolean;
		/** An exercise was added: the view goes back to the set. */
		onpicked: () => void;
		/** Add my own: the form, named after the search when nothing matched, with the list held. */
		onown: (name: string, library: Library) => void;
	}

	let { view, store, hidden = false, onpicked, onown }: Props = $props();

	type Shown =
		| { status: 'loading' }
		| { status: 'ready'; library: Library }
		/** Nothing cached here: offline ('missing'), or the server did not answer ('failed'). */
		| { status: 'missing' | 'failed' };

	let shown = $state.raw<Shown>({ status: 'loading' });
	let query = $state('');
	let search = $state<HTMLInputElement>();
	let list = $state<HTMLUListElement>();
	/** Each load's number: an earlier one that answers late changes nothing. Declared before the
	   effect below, which runs load() as the component starts. */
	let loads = 0;

	$effect.pre(() => untrack(() => void load()));

	/**
	 * The cached list at once, then the server's when it answers. A retry (`again`) unmounts the
	 * Try again row that had the focus, so the focus returns to the search once the list arrives, or
	 * to the new Try again if it did not. Only when the focus has fallen to the page: a refresh that
	 * answers late never takes it from where the owner has put it meanwhile.
	 */
	async function load(again = false) {
		const mine = ++loads;
		const cached = await store.getLibrary().catch(() => null);
		if (mine !== loads) return;
		shown = cached ? { status: 'ready', library: cached } : { status: 'loading' };
		const library = await refreshLibrary(store).catch(() => cached);
		if (mine !== loads) return;
		if (library) shown = { status: 'ready', library };
		else shown = { status: navigator.onLine ? 'failed' : 'missing' };
		if (!again) return;
		await tick();
		if (mine !== loads) return;
		const at = document.activeElement;
		if (at && at !== document.body) return;
		const target = search?.isConnected
			? search
			: document.querySelector<HTMLElement>('[data-testid="picker-retry"]');
		target?.focus();
	}

	const found = $derived(
		shown.status === 'ready' ? searchLibrary(shown.library.exercises, query) : null
	);
	const asked = $derived(query.trim());
	/** Nothing matches what was typed. */
	const none = $derived(found !== null && found.results.length === 0);

	function pick(index: number) {
		const exercise = found?.results[index];
		if (!exercise || shown.status !== 'ready') return;
		addExercise(store, view, exercise, shown.library.units);
		onpicked();
	}

	const options = () => [
		...(list?.querySelectorAll<HTMLElement>('[data-testid="picker-option"]') ?? [])
	];

	/** The search's keys: ArrowDown to the results, Enter adds the first. */
	function searchKey(event: KeyboardEvent) {
		if (event.target !== search) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			options()[0]?.focus();
		} else if (event.key === 'Enter') {
			event.preventDefault();
			pick(0);
		}
	}

	/** The results' keys: the arrows, Home and End; ArrowUp from the first returns to the search. */
	function listKey(event: KeyboardEvent) {
		const all = options();
		const at = all.indexOf(document.activeElement as HTMLElement);
		const last = all.length - 1;
		const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: last }[event.key];
		if (at < 0 || to === undefined) return;
		event.preventDefault();
		if (to < 0) search?.focus();
		else all[Math.min(last, to)]?.focus();
	}
</script>

<section aria-labelledby="picker-title" data-aside {hidden} data-testid="exercise-picker">
	<header>
		<h1 id="picker-title" tabindex="-1">Add an exercise</h1>
		{#if shown.status === 'ready'}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div class="search" onkeydown={searchKey}>
				<TextField
					label="Search exercises"
					hideLabel
					type="search"
					placeholder="Name, or short name like RDL"
					autocomplete="off"
					autocapitalize="none"
					spellcheck={false}
					enterkeyhint="go"
					bind:value={query}
					bind:input={search}
					data-testid="picker-search"
				/>
			</div>
		{/if}
	</header>
	<div class="list">
		{#if shown.status === 'ready' && found}
			{@const library = shown.library}
			{#if found.results.length > 0}
				<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
				<ul
					aria-label="Exercises"
					bind:this={list}
					onkeydown={listKey}
					data-testid="picker-results"
				>
					{#each found.results as exercise, i (exercise.id)}
						<li>
							<MenuRow
								line={needsLine(exercise.equipment)}
								onclick={() => pick(i)}
								data-testid="picker-option">{exercise.name}</MenuRow
							>
						</li>
					{/each}
				</ul>
				{#if found.more > 0}
					<p class="more" data-testid="picker-more">Keep typing to narrow {found.more} more</p>
				{/if}
			{:else}
				<p class="sentence" role="status" data-testid="picker-none">Nothing called {asked}.</p>
			{/if}
			<div class="rows">
				<MenuRow
					quiet
					next
					onclick={() => onown(none ? asked : '', library)}
					data-testid="picker-add-own"
					>{none && asked ? `Add ${asked} as my own` : 'Add my own'}</MenuRow
				>
			</div>
		{:else if shown.status === 'loading'}
			<div class="loading" role="status" aria-busy="true" data-testid="picker-loading">
				<span class="visually-hidden">Getting your exercises</span>
				<Skeleton height="4.5rem" radius="var(--radius-sm)" />
				<Skeleton height="4.5rem" radius="var(--radius-sm)" />
				<Skeleton height="4.5rem" radius="var(--radius-sm)" />
			</div>
		{:else}
			<div data-testid={shown.status === 'missing' ? 'picker-no-library' : 'picker-failed'}>
				<p class="sentence">
					{shown.status === 'missing'
						? 'Your exercise list isn’t on this device yet. Connect once to download it. After that, adding an exercise works offline too.'
						: 'Your exercise list couldn’t load. The server didn’t answer.'}
				</p>
				<div class="rows">
					<MenuRow onclick={() => void load(true)} data-testid="picker-retry">Try again</MenuRow>
				</div>
			</div>
		{/if}
	</div>
</section>

<style>
	/* The gutters at the sides, as the screens beside the set. */
	section {
		padding-inline: max(var(--gutter), var(--safe-left)) max(var(--gutter), var(--safe-right));
	}

	/* Paper D2: the title 40 under the top line, 20 between it and the field. */
	header {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		padding-top: var(--space-10);
	}

	h1 {
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		overflow-wrap: anywhere;
	}

	/* Paper D2: the rows 16 under the field; the home indicator's inset under the last. */
	.list {
		padding-block: var(--space-4) max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* The last result keeps its hairline, before Add my own, which has none. */
	.list ul > li:last-child > :global(.row) {
		border-bottom-color: var(--color-hairline);
	}

	.more {
		padding-block: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* Paper D3: 28 under the field, 12 above Add as my own. */
	.sentence {
		margin: var(--space-7) 0 var(--space-3);
		font: var(--type-body);
		color: var(--color-text-secondary);
	}

	.loading {
		display: grid;
		gap: var(--space-2);
	}
</style>
