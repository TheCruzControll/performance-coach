<!--
  @component
  Add my own exercise (PRD §7; custom-exercise.ts says what is asked and what defaults), loaded
  when the picker's or the nothing-fits state's Add my own is tapped, never before. Two shapes of
  one form (`as`):
  - 'screen' (v2/11e, D4): 'Your own exercise', a screen beside the set that the strength view
    (StrengthView.svelte) draws in the set's place, with the top line's × and the set kept under
    it. Its heading is the page's one h1 and takes the focus.
  - 'sheet': a BottomSheet (a centred dialog from 1024 px), for Fix (fix/exercises.ts), with the
    same rows.
  - The name, then a row each for how it is measured, how it is loaded and its movement (a tap
    opens the choice), a time-measured exercise's bout or hold (a number row), the movement pattern
    (prefilled from the exercise being replaced); then 'Muscles and gear', whose row says what
    they are now and opens the main muscles (from the pattern) and the equipment.
  - Save checks it here first, the name against the cached library (`exercises`), so a clash
    shows before anything is sent; the error is one red line under its row, and the first row it
    names takes the focus. It then hands back exercise.create's payload (`oncreate`), and the
    caller adds it to the session or swaps to it in one dispatch.
  - Fix (fix/exercises.ts) opens it on a refused exercise.create, `m`: its values, the server's
    errors in place, and Save hands back the same change under its id with the new values.
  Every control is 44 px or more, with hover and :focus-visible states.
-->
<script lang="ts">
	import { EQUIPMENT, EQUIPMENT_LABEL } from '#lib/domain/profile/catalog.ts';
	import type { CustomExercise } from '#lib/domain/training/types.ts';
	import { formatDuration } from '#lib/domain/units.ts';
	import {
		LOAD_TYPE_LABEL,
		LOAD_TYPES,
		MEASURE_LABEL,
		MEASURES,
		MOVEMENT_PATTERN_LABEL,
		MOVEMENT_PATTERNS,
		MUSCLE_LABEL,
		MUSCLES
	} from '#lib/domain/training/vocabulary.ts';
	import type { FieldErrors } from '#lib/domain/validation.ts';
	import type { LibraryExercise, Mutation } from '#lib/domain/workout/index.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import PickRow from '#lib/ui/components/PickRow.svelte';
	import SheetRow from '#lib/ui/components/SheetRow.svelte';
	import StepperRow from '#lib/ui/components/StepperRow.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import { tick, untrack } from 'svelte';
	import {
		checkDraft,
		DEFAULT_BOUT_SECONDS,
		draftFor,
		draftOf,
		NAME_MAX,
		parseBout,
		PATTERN_MUSCLES,
		SECONDS_MAX,
		type DraftField,
		type Replaced
	} from './custom-exercise.ts';

	interface Props {
		/** The sheet Fix opens (the default), or the screen beside the set (the strength view's). */
		as?: 'sheet' | 'screen';
		/** The sheet's: whether it is open. A screen is open while it is drawn. */
		open?: boolean;
		/** The cached library, for the name check; none in Fix, where the server checks it. */
		exercises?: readonly LibraryExercise[];
		/** The flow: what the name starts as, the exercise being replaced, where the payload goes. */
		name?: string;
		replaced?: (Replaced & { name: string }) | null;
		oncreate?: (exercise: CustomExercise) => void;
		/** Fix: the refused exercise.create, why, the server's errors and where the change goes. */
		m?: Mutation;
		problem?: string;
		errors?: FieldErrors;
		onsave?: (next: Mutation) => void;
	}

	let {
		as = 'sheet',
		open = $bindable(false),
		exercises = [],
		name = '',
		replaced = null,
		oncreate,
		m,
		problem,
		errors: refusedErrors,
		onsave
	}: Props = $props();

	const screen = $derived(as === 'screen');
	const live = $derived(screen || open);
	const refused = $derived(m?.type === 'exercise.create' ? m : null);
	const options = <K extends string>(keys: readonly K[], labels: Record<K, string>) =>
		keys.map((value) => ({ value, label: labels[value] }));

	// Each time it opens: the flow's defaults, or the refused exercise's values.
	const starting = () => (refused ? draftOf(refused.payload) : { ...draftFor(replaced), name });
	let draft = $state(starting());
	let errors = $state<Partial<Record<DraftField, string>>>({});
	let musclesTouched = false;
	let more = $state(false);
	$effect.pre(() => {
		if (!live) return;
		untrack(() => {
			draft = starting();
			const server = refusedErrors ?? {};
			errors = Object.fromEntries(
				Object.entries(server).flatMap(([path, text]) =>
					path.startsWith('payload.') ? [[path.slice(8).split('.')[0], text]] : []
				)
			);
			musclesTouched = Boolean(refused);
			more = false;
		});
	});

	/** A new pattern brings its muscles, until the owner picks their own. */
	function patternChanged() {
		if (draft.pattern && !musclesTouched) draft.muscles = [...PATTERN_MUSCLES[draft.pattern]];
		errors.pattern = undefined;
	}

	function musclesChanged() {
		musclesTouched = true;
		errors.primaryMuscles = undefined;
	}

	const summary = $derived(
		[
			draft.muscles.map((m) => MUSCLE_LABEL[m]).join(', ') || 'No muscles yet',
			draft.equipment.map((e) => EQUIPMENT_LABEL[e]).join(', ') || 'No equipment'
		].join(' · ')
	);

	let form: HTMLFormElement | undefined = $state();

	async function save() {
		const checked = checkDraft(draft, exercises, {
			base: refused?.payload,
			except: refused?.entityId
		});
		if (!checked.ok) {
			errors = checked.errors;
			// The first row that is wrong takes the focus, in the order they are drawn.
			await tick();
			form?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
			return;
		}
		if (!screen) open = false;
		if (refused) onsave?.({ ...refused, payload: checked.exercise });
		else oncreate?.(checked.exercise);
	}

	const title = $derived(refused ? 'Fix your exercise' : 'Your own exercise');
	const saveWords = $derived(refused ? 'Save' : replaced ? 'Use it instead' : 'Add it');
</script>

{#snippet fields()}
	{#if problem}
		<p class="problem" role="alert" data-testid="custom-exercise-problem">Not sent. {problem}</p>
	{/if}
	<TextField
		label="Name"
		bind:value={draft.name}
		error={errors.name}
		maxlength={NAME_MAX}
		autocomplete="off"
		autocapitalize="sentences"
		enterkeyhint="done"
		oninput={() => (errors.name = undefined)}
		data-testid="custom-name"
	/>
	<div class="rows">
		<PickRow
			label="Measured in"
			bind:value={draft.measure}
			error={errors.measure}
			options={options(MEASURES, MEASURE_LABEL)}
			onchange={() => (errors.measure = errors.defaultSeconds = undefined)}
			data-testid="custom-measure"
		/>
		{#if draft.measure === 'time'}
			<StepperRow
				label="One bout or hold"
				question="How long is one bout or hold?"
				bind:value={draft.seconds}
				start={DEFAULT_BOUT_SECONDS}
				min={1}
				max={SECONDS_MAX}
				step={5}
				snap={1}
				bigStep={30}
				format={formatDuration}
				parse={parseBout}
				canClear={false}
				error={errors.defaultSeconds}
				data-testid="custom-seconds"
			/>
		{/if}
		<PickRow
			label="Load"
			bind:value={draft.loadType}
			error={errors.loadType}
			options={options(LOAD_TYPES, LOAD_TYPE_LABEL)}
			onchange={() => (errors.loadType = undefined)}
			data-testid="custom-load"
		/>
		<PickRow
			label="Movement"
			bind:value={draft.pattern}
			error={errors.pattern}
			options={options(MOVEMENT_PATTERNS, MOVEMENT_PATTERN_LABEL)}
			onchange={patternChanged}
			data-testid="custom-pattern"
		/>
		<SheetRow
			label="Muscles and gear"
			value={summary}
			error={errors.primaryMuscles ?? errors.equipment}
			bind:open={more}
			data-testid="custom-more-toggle"
		>
			<ChoiceGroup
				legend="Main muscles"
				multiple
				bind:values={draft.muscles}
				error={errors.primaryMuscles}
				options={options(MUSCLES, MUSCLE_LABEL)}
				onchange={musclesChanged}
				data-testid="custom-muscles"
			/>
			<ChoiceGroup
				legend="Equipment it needs"
				hint="Optional"
				multiple
				bind:values={draft.equipment}
				error={errors.equipment}
				options={options(EQUIPMENT, EQUIPMENT_LABEL)}
				onchange={() => (errors.equipment = undefined)}
				data-testid="custom-equipment"
			/>
		</SheetRow>
	</div>
{/snippet}

{#if screen}
	<section aria-labelledby="custom-title" data-aside data-testid="custom-exercise">
		<form
			bind:this={form}
			novalidate
			onsubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<h1 id="custom-title" tabindex="-1">{title}</h1>
			{@render fields()}
			<div class="room"></div>
			<div class="action">
				<Button type="submit" size="lg" block data-testid="custom-save">{saveWords}</Button>
			</div>
		</form>
	</section>
{:else}
	<BottomSheet
		bind:open
		{title}
		description="Rename it, or change what it is. Its sets stay with it."
		data-testid="custom-exercise"
	>
		<form
			class="sheet"
			bind:this={form}
			novalidate
			onsubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			{@render fields()}
			<Button type="submit" size="lg" block data-testid="custom-save">{saveWords}</Button>
		</form>
	</BottomSheet>
{/if}

<style>
	/* The gutters at the sides, as the screens beside the set; the form fills the column so Add it
	   sits at its foot. */
	section {
		display: flex;
		flex: 1;
		flex-direction: column;
		padding-inline: max(var(--gutter), var(--safe-left)) max(var(--gutter), var(--safe-right));
	}

	/* Paper D4: the title 40 under the top line (on the form, so the heading's box starts there). */
	section form {
		display: flex;
		flex: 1;
		flex-direction: column;
		padding-top: var(--space-10);
	}

	/* Paper D4: 28 between the title and the name. */
	h1 {
		margin-bottom: var(--space-7);
		font: var(--type-statement);
		letter-spacing: var(--tracking-statement);
		overflow-wrap: anywhere;
	}

	/* Paper D4: the rows 20 under the field. */
	.rows {
		margin-top: var(--space-5);
	}

	.room {
		flex: 1;
	}

	/* Add it 44 from the foot, or the home indicator's inset. */
	.action {
		padding-block: var(--space-8) max(var(--space-11), calc(var(--safe-bottom) + var(--space-2-5)));
	}

	.sheet {
		display: grid;
		gap: var(--space-4);
	}

	.sheet .rows {
		margin-top: 0;
	}

	.problem {
		color: var(--color-danger);
		font-weight: var(--weight-medium);
	}
</style>
