<!--
  @component
  Onboarding's exercises (Paper, 2 · First run, "Exercises", "Exercise sheet"; the v2/05 spec
  §4.8): one list under a 60 px lead column. The exercises the owner enjoys, each a line led by
  "More", then "Add one you like"; the ones they'd rather swap out, each led by "Less", then "Add
  one to swap out". Each exercise has a remove × (derived: Paper draws no way to remove one, spec
  Q21). An add line opens Profile's exercise search (ExerciseSearch) as a sub-screen asking "Which
  do you like?" or "Which would you swap out?", its back link "Favourites"; a pick joins its list,
  once in any case, 30 a list at most, as on Profile. The draft, schema and payload are Profile's
  (bodies.ts), so the step stores what Profile → Exercises stores, and Profile edits what it
  entered.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import IconButton from '#lib/ui/components/IconButton.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import type { EditorProps } from '#lib/ui/profile/editors.ts';
	import ExerciseSearch from '#lib/ui/profile/ExerciseSearch.svelte';
	import {
		LIST_MAX,
		listErrors,
		type ExercisesDraft
	} from '#lib/ui/profile/exercise-preferences.ts';
	import { useSubScreens } from '#lib/ui/profile/subscreens.svelte.ts';

	let { value = $bindable(), errors = {} }: EditorProps<ExercisesDraft> = $props();

	const SCREEN = 'add:';

	const LISTS = [
		{ key: 'likes', lead: 'More', add: 'Add one you like', question: 'Which do you like?' },
		{
			key: 'dislikes',
			lead: 'Less',
			add: 'Add one to swap out',
			question: 'Which would you swap out?'
		}
	] as const;
	type List = (typeof LISTS)[number];

	/** The host's sub-screens: none where a body is rendered alone (a test). */
	const subs = useSubScreens();
	/** The list whose search is open, if one is. */
	const adding = $derived(LISTS.find((l) => subs?.top?.id === SCREEN + l.key));
	const shown = $derived(listErrors(errors, value.likes.length));

	let root = $state<HTMLElement>();
	let announcement = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => () => clearTimeout(timer));

	/** Clear, then set: a live region speaks only when its text changes, even to the same words. */
	function announce(text: string) {
		announcement = '';
		clearTimeout(timer);
		timer = setTimeout(() => (announcement = text), 100);
	}

	const addLine = (list: List) => () =>
		document.querySelector<HTMLElement>(`[data-testid="add-${list.key}"]`);
	/** The list's last ×: where the focus goes once the list is full and its add line is not. */
	const lastRemove = (list: List) =>
		[...(root?.querySelectorAll<HTMLElement>(`.remove[data-list="${list.key}"] button`) ?? [])].at(
			-1
		);

	function search(list: List) {
		subs?.open({ id: SCREEN + list.key, title: list.question, back: 'Favourites' });
	}

	/**
	 * The picked name joins the list, once in any case; the search closes on its add line, or on
	 * the list's last × once the pick has filled it (the add line is then no control to focus, and
	 * opens nothing).
	 */
	function pick(list: List, name: string) {
		const names = value[list.key];
		const held = names.some((n) => n.toLowerCase() === name.toLowerCase());
		if (held) announce(`${name} is already there`);
		else if (names.length < LIST_MAX) {
			names.push(name);
			announce(`Added ${name}`);
		}
		subs?.close(() => lastRemove(list) ?? addLine(list)());
	}

	/** The line goes: the focus to the next one's remove, the one before, or the list's add line. */
	async function remove(list: List, name: string) {
		const names = value[list.key];
		const i = names.indexOf(name);
		names.splice(i, 1);
		announce(`Removed ${name}`);
		await tick();
		const removes =
			root?.querySelectorAll<HTMLElement>(`.remove[data-list="${list.key}"] button`) ?? [];
		(removes[i] ?? removes[i - 1] ?? addLine(list)())?.focus();
	}
</script>

<!-- A line that is a way in, not an answer: no chevron. -->
{#snippet plain()}{/snippet}

<div class="favourites" bind:this={root}>
	{#if adding}
		{#key adding.key}
			<ExerciseSearch
				taken={[...value.likes, ...value.dislikes]}
				onpick={(name) => pick(adding, name)}
			/>
		{/key}
	{:else}
		<div class="rows">
			{#each LISTS as list (list.key)}
				{@const names = value[list.key]}
				{@const full = names.length >= LIST_MAX}
				<!-- Keyed by name: a list holds each name once, in any case (pick; the database's
				     unique index on the name across both lists). -->
				{#each names as name (name)}
					<ListRow lead={list.lead} title={name} static data-testid="{list.key}-row">
						{#snippet trailing()}
							<span class="remove" data-list={list.key}>
								<IconButton
									icon="close"
									size="sm"
									variant="ghost"
									label="Remove {name}"
									onclick={() => remove(list, name)}
								/>
							</span>
						{/snippet}
					</ListRow>
				{/each}
				<ListRow
					lead=""
					title={list.add}
					muted
					trailing={plain}
					disabled={full}
					onclick={() => search(list)}
					data-opens={full ? undefined : SCREEN + list.key}
					data-testid="add-{list.key}"
				/>
				{#if full}<p class="note">That’s the most a list holds.</p>{/if}
				{#if shown[list.key]}<p class="error" role="alert">{shown[list.key]}</p>{/if}
			{/each}
		</div>
	{/if}

	<p class="visually-hidden" role="status">{announcement}</p>
</div>

<style>
	/* The lead column is 60 px (Paper, "Exercises"): the add lines keep it empty, so every title
	   starts in one place. */
	.favourites {
		--row-lead: 3.75rem;
		display: grid;
	}

	.rows {
		display: grid;
	}

	.remove {
		display: grid;
		flex: none;
	}

	/* Under the add line, in Profile's words and type (ExercisesEditor's note). */
	.note {
		padding: var(--space-2) 0;
		font: var(--type-caption);
		color: var(--color-text-tertiary);
	}

	/* One red line under the list it is about. */
	.error {
		padding: var(--space-2) 0;
		font: var(--type-caption);
		color: var(--color-danger);
	}
</style>
