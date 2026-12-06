<!--
  @component
  Fix this session (Instrument v2, spec v2/16 9): the sheet History's Fix button opens on a
  strength session. One row, 'Change a set I logged wrong', then 'Which set?' (the session's
  performed sets, by exercise), then today's set editor (SetEditSheet, without Delete: nothing is
  deleted from History) for the one picked. Code-split: the detail loads it when Fix is pointed at,
  focused or pressed, and this loads the editor only once a set is asked for.

  Save is the one way to save. It posts `{ setId, values }` to the page's `fixSet` action and
  waits: accepted, the editor closes, the detail is read again (its rows, sentence and numbers
  change), and a toast says what changed; refused or offline, the editor stays open with one red
  line (the server's first field error, or the words for no network). Focus goes back to the Fix
  button when the sheet that opened from it closes. This device's own copy of a workout it
  finished keeps the numbers as logged (docs/known-issues.md).
-->
<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { post, toOutcome } from '#lib/client/profile-form.ts';
	import { DEFAULT_LOAD_INCREMENT } from '#lib/domain/units.ts';
	import type { LoggedSet } from '#lib/domain/workout/index.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Icon from '#lib/ui/components/Icon.svelte';
	import { toast } from '#lib/ui/toast.svelte.ts';
	import type SetEditSheet from '../../../../workout/SetEditSheet.svelte';
	import type { FixSetView, WorkoutDetailView } from './history.server';
	import { inSentence } from './past-words.ts';

	interface Props {
		/** The first sheet: Fix this session, then Which set?. */
		open: boolean;
		fix: NonNullable<WorkoutDetailView['fix']>;
		/** Where focus goes once the first sheet has closed on a pick: the Fix button. */
		returnTo: () => HTMLElement | null;
	}

	let { open = $bindable(), fix, returnTo }: Props = $props();

	const NO_SAVE = 'Couldn’t save that change. Check your connection, then try again.';

	let step = $state<'menu' | 'sets'>('menu');
	/** The set asked for, with its exercise: what the editor opens on. */
	let picked = $state.raw<{
		set: FixSetView;
		exercise: NonNullable<WorkoutDetailView['fix']>['groups'][number]['exercise'];
	} | null>(null);
	let Editor = $state.raw<typeof SetEditSheet | null>(null);
	let editing = $state(false);
	let saving = $state(false);
	let saveError = $state<string | undefined>();

	// Each opening starts at the first step, with nothing picked.
	$effect(() => {
		if (!open) return;
		step = 'menu';
		picked = null;
		saveError = undefined;
	});

	const loadEditor = () =>
		import('../../../../workout/SetEditSheet.svelte').then((m) => (Editor = m.default));

	async function pick(set: FixSetView, exercise: NonNullable<typeof picked>['exercise']) {
		if (!(await loadEditor().catch(() => null))) {
			toast.show('Couldn’t open the editor. Try again.', { tone: 'danger' });
			return;
		}
		saveError = undefined;
		picked = { set, exercise };
		open = false;
	}

	/** The first sheet has closed and focus is back on Fix: a pick goes on to the editor. */
	function closed() {
		if (!picked || editing) return;
		returnTo()?.focus();
		editing = true;
	}

	/** 'Set 2 of back squat changed', 'The warm-up of back squat changed'. */
	const changed = (set: FixSetView, name: string) =>
		`${set.label === 'Warm-up' ? 'The warm-up' : set.label} of ${inSentence(name)} changed`;

	async function save(values: LoggedSet) {
		if (!picked || saving) return;
		const { set, exercise } = picked;
		saving = true;
		saveError = undefined;
		try {
			const outcome = toOutcome(await post('?/fixSet', { setId: set.id, values }));
			if (!outcome.ok) {
				saveError = Object.values(outcome.errors)[0] ?? outcome.failed ?? NO_SAVE;
				return;
			}
			editing = false;
			await invalidateAll();
			toast.show(changed(set, exercise.name));
		} catch {
			saveError = NO_SAVE;
		} finally {
			saving = false;
		}
	}
</script>

<BottomSheet
	bind:open
	title={step === 'menu' ? 'Fix this session' : 'Which set?'}
	onclosed={closed}
	data-testid="fix-sheet"
>
	{#if step === 'menu'}
		<ul class="menu">
			<li>
				<button
					type="button"
					class="row"
					data-testid="fix-change-set"
					onpointerenter={() => void loadEditor().catch(() => {})}
					onfocus={() => void loadEditor().catch(() => {})}
					onclick={() => (step = 'sets')}
				>
					Change a set I logged wrong
				</button>
			</li>
		</ul>
	{:else}
		{#each fix.groups as group, g (g)}
			<section class="group" data-testid="fix-sets">
				<p class="label">{group.exercise.name}</p>
				<ul class="menu">
					{#each group.sets as set (set.id)}
						<li>
							<button
								type="button"
								class="row set-row"
								data-testid="fix-set"
								data-set={set.id}
								onclick={() => pick(set, group.exercise)}
							>
								<span class="set">
									{set.label}<span class="visually-hidden"> of {group.exercise.name}</span>
								</span>
								<span class="what">{set.what}</span>
								<span class="rpe">{set.rpe ?? ''}</span>
								<Icon name="chevron-right" size={14} />
							</button>
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	{/if}
</BottomSheet>

{#if Editor && picked}
	<Editor
		bind:open={editing}
		editKey={picked.set.id}
		setIndex={picked.set.setIndex}
		exercise={picked.exercise}
		values={picked.set.values}
		skipped={false}
		increment={DEFAULT_LOAD_INCREMENT[picked.set.values.unit]}
		deletable={false}
		{saving}
		{saveError}
		onsave={save}
	/>
{/if}

<style>
	/* Rows of 60 px, a hairline between them (Paper "Fix sheet", C2 "Sets so far"). */
	.menu {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.menu li {
		border-bottom: 1px solid var(--color-hairline);
	}

	.menu li:last-child {
		border-bottom: 0;
	}

	.row {
		display: flex;
		align-items: center;
		width: 100%;
		min-height: 3.75rem; /* 60, Paper */
		padding: 0;
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		font: var(--type-row);
		color: var(--color-text);
		text-align: start;
		cursor: pointer;
	}

	.row:focus-visible {
		outline: 2px solid var(--color-accent-ring);
		outline-offset: -2px;
	}

	@media (hover: hover) and (pointer: fine) {
		.row:hover {
			color: var(--color-text-secondary);
		}
	}

	.group + .group {
		padding-top: var(--space-5);
	}

	.label {
		margin: 0;
		padding-bottom: var(--space-1-5);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.set {
		flex: none;
		width: 4.5rem; /* 72, C2: no token */
	}

	.what {
		flex: 1 1 0;
		min-width: 0;
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}

	.rpe {
		flex: none;
		padding-right: var(--space-3-5);
		font: var(--type-secondary);
		color: var(--color-text-secondary);
		white-space: nowrap;
	}

	.row :global(svg) {
		flex: none;
		color: var(--color-text-tertiary);
	}
</style>
