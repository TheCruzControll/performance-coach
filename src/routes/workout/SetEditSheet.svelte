<!--
  @component
  A logged set's editor, in a BottomSheet (a centred dialog from 1024 px): the fields its
  exercise records (logging-rules' setFields: the load, the amount), missed reps on a reps set,
  RPE, and whether it was a warm-up. Save hands back every value (set.edit is absolute); Delete
  asks first, because there is no undo (an undelete would be a new mutation type). A skipped set
  has no values to edit: it offers Delete, after which the set can be logged.
  Code-split: the strength view loads it on intent (a row's hover, focus or touch), so neither it
  nor logging-rules weigh on /workout's initial JavaScript. The sync sheet reuses it as the Fix
  editor for set mutations (v2/12d): `Fix set n`, the sentence the sheet passes (`fix`) on one red
  line ('Not sent. Weight: Up to 1000 kg.'), only the fields that can fix it (the load and the
  amount, and any `fixFields` it names) as 60 px steppers, and Save and send. Discard is the
  sync sheet's, so it offers Delete only for a skip. Editing a logged set keeps 56 px until v2/11.
  History's Fix reuses it for a set of a finished workout (spec v2/16 9.3): `deletable` false
  leaves out Delete and its confirmation (there is no deleting from History), `saving` (given by a
  host whose save takes a request) makes Save busy and leaves closing to the host, which closes the
  sheet only when the save was accepted, and `saveError` is the line shown first when it was refused.
  `deletable`, `saving` and `saveError` must survive a restyle: without `saving`, Save closes the
  sheet before the answer and a refused fix vanishes with it.
-->
<script lang="ts">
	import type { LoggedSet } from '#lib/domain/workout/index.ts';
	import { setFields } from '#lib/domain/workout/logging.ts';
	import { RPE_CHIPS } from '#lib/domain/workout/prefill.ts';
	import type { LoadType, Measure } from '#lib/domain/training/vocabulary.ts';
	import { formatDuration } from '#lib/domain/units.ts';
	import BottomSheet from '#lib/ui/components/BottomSheet.svelte';
	import Button from '#lib/ui/components/Button.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import Toggle from '#lib/ui/components/Toggle.svelte';
	import RpeChips from '#lib/ui/workout/RpeChips.svelte';
	import {
		AMOUNT_STEPS,
		MISSED_REPS_MAX,
		fixShows,
		missingInput,
		NEEDS_AMOUNT,
		NEEDS_WEIGHT,
		parseTime
	} from '#lib/ui/workout/set-input.ts';
	import { tick } from 'svelte';

	interface Props {
		open: boolean;
		/** Which edit this is: a new one starts again from `values`. */
		editKey: string;
		setIndex: number;
		exercise: { name: string; measure: Measure; loadType: LoadType };
		/** The set as it is now. */
		values: LoggedSet;
		skipped: boolean;
		/** The weight step: the exercise's increment. */
		increment: number;
		/** Every value after the edit. */
		onsave: (set: LoggedSet) => void;
		/** Confirmed: the set goes. Never called when `deletable` is false. */
		ondelete?: () => void;
		onclose?: () => void;
		/** Fixing a refused change: why it was refused. */
		fix?: string;
		/**
		 * Fixing: the last segment of each path the refusal names that has a control (`fixableFields`),
		 * such as `rpe`. Empty shows every field: nothing says which one is wrong.
		 */
		fixFields?: readonly string[];
		/** Whether the set can be deleted from here; false in History, where nothing is deleted. */
		deletable?: boolean;
		/** Why the last save was refused, drawn first as one red line. */
		saveError?: string;
		/**
		 * Given by a host whose save takes a request: Save is busy while true, and Save does not
		 * close the sheet (the host does, once the save is accepted). Left out, Save closes it.
		 */
		saving?: boolean;
	}

	let {
		open = $bindable(),
		editKey,
		setIndex,
		exercise,
		values,
		skipped,
		increment,
		onsave,
		ondelete,
		onclose,
		fix,
		fixFields = [],
		deletable = true,
		saveError,
		saving
	}: Props = $props();

	const fields = $derived(setFields(exercise.measure, exercise.loadType));
	const column = $derived(fields.load === 'assistance' ? 'assistance' : 'weight');
	const amount = $derived(fields.amount);

	interface Edits {
		key: string;
		set: Partial<LoggedSet>;
		error: 'load' | 'amount' | null;
		/** Delete was tapped: the confirmation shows. */
		confirming: boolean;
	}
	const fresh = (key: string): Edits => ({ key, set: {}, error: null, confirming: false });
	let edits = $state.raw<Edits>(fresh(''));
	const mine = $derived(edits.key === editKey ? edits : fresh(editKey));
	const set = $derived<LoggedSet>({ ...values, ...mine.set });
	/**
	 * Fixing: whether this field shows. The refusal's named fields only, the others out of the way,
	 * unless it names none the editor can fix: then every field shows.
	 */
	const named = (field: string) => fixShows(fixFields, field);
	const edit = (change: Partial<LoggedSet>) =>
		(edits = { ...mine, set: { ...mine.set, ...change }, error: null });

	let keep: HTMLDivElement | undefined = $state();

	async function confirmDelete(confirming: boolean) {
		edits = { ...mine, confirming };
		await tick();
		// Focus stays in the footer: on Keep it when asked, else back on Delete.
		keep
			?.querySelector<HTMLElement>(
				confirming ? '[data-testid="keep-set"]' : '[data-testid="delete-set"]'
			)
			?.focus();
	}

	function save() {
		if (saving) return;
		const error = missingInput(fields, set);
		if (error) {
			edits = { ...mine, error };
			return;
		}
		onsave({ ...set, missedReps: amount === 'reps' ? set.missedReps : 0 });
		if (saving === undefined) open = false;
	}

	function remove() {
		ondelete?.();
		open = false;
	}
</script>

<BottomSheet
	bind:open
	title={skipped ? `Set ${setIndex} · Skipped` : `${fix ? 'Fix' : 'Edit'} set ${setIndex}`}
	description={fix && !skipped ? undefined : exercise.name}
	{onclose}
	data-testid="set-editor"
>
	{#if saveError}
		<p class="save-error" role="alert" data-testid="fix-error">{saveError}</p>
	{/if}
	{#if fix}
		<p class="fix" role="alert" data-testid="fix-reason">Not sent. {fix}</p>
	{/if}
	{#if skipped}
		<p class="note">You skipped this set. Delete the skip to log the set instead.</p>
	{:else}
		<div class="fields" data-fix={fix ? '' : undefined}>
			{#if fields.load}
				<NumberStepper
					label={fields.labels.load ?? 'Weight'}
					value={set[column] ?? 0}
					step={increment}
					bigStep={increment * 4}
					max={1000}
					unit={set.unit}
					decimals={String(increment).split('.')[1]?.length ?? 0}
					chars={fix ? 5 : undefined}
					error={mine.error === 'load' ? NEEDS_WEIGHT : null}
					onchange={(v) => edit({ [column]: fields.load === 'weight' || v > 0 ? v : null })}
					data-testid="edit-load"
				/>
			{/if}
			<NumberStepper
				label={fields.labels.amount}
				value={set[amount] ?? 0}
				min={AMOUNT_STEPS[amount].min}
				step={AMOUNT_STEPS[amount].step}
				bigStep={AMOUNT_STEPS[amount].bigStep}
				max={AMOUNT_STEPS[amount].max}
				unit={AMOUNT_STEPS[amount].unit}
				format={amount === 'seconds' ? formatDuration : undefined}
				chars={fix ? AMOUNT_STEPS[amount].chars : undefined}
				parse={amount === 'seconds' ? parseTime : undefined}
				error={mine.error === 'amount' && amount !== 'reps' ? NEEDS_AMOUNT[amount] : null}
				onchange={(v) => edit({ [amount]: v })}
				data-testid="edit-amount"
			/>
			{#if amount === 'reps' && (!fix || named('missedReps'))}
				<NumberStepper
					label="Missed reps"
					value={set.missedReps}
					max={MISSED_REPS_MAX}
					hint="Reps you attempted and failed"
					onchange={(v) => edit({ missedReps: v })}
					data-testid="edit-missed"
				/>
			{/if}
			{#if !fix || named('rpe')}
				<RpeChips chips={RPE_CHIPS} value={set.rpe} onchange={(rpe) => edit({ rpe })} />
			{/if}
			{#if !fix || named('isWarmup')}
				<Toggle
					label="Warm-up"
					description="A warm-up counts toward no estimated 1RM, volume or record."
					checked={set.isWarmup}
					onchange={(isWarmup) => edit({ isWarmup })}
					data-testid="edit-warmup"
				/>
			{/if}
		</div>
	{/if}

	{#snippet footer()}
		<div class="actions" bind:this={keep}>
			{#if deletable && mine.confirming}
				<p class="confirm" role="alert">
					{skipped ? `Delete the skip of set ${setIndex}?` : `Delete set ${setIndex}?`} There's no undo.
				</p>
				<div class="row">
					<Button variant="secondary" onclick={() => confirmDelete(false)} data-testid="keep-set">
						Keep it
					</Button>
					<Button variant="danger" icon="trash" onclick={remove} data-testid="confirm-delete">
						{skipped ? 'Delete skip' : 'Delete set'}
					</Button>
				</div>
			{:else if fix && !skipped}
				<Button size="lg" block busy={saving === true} onclick={save} data-testid="save-set"
					>Save and send</Button
				>
			{:else}
				<div class="row">
					{#if deletable && (!fix || skipped)}
						<Button
							variant="ghost"
							icon="trash"
							onclick={() => confirmDelete(true)}
							data-testid="delete-set"
						>
							{skipped ? 'Delete skip' : 'Delete set'}
						</Button>
					{/if}
					{#if !skipped}
						<Button icon="check" busy={saving === true} onclick={save} data-testid="save-set"
							>Save</Button
						>
					{/if}
				</div>
			{/if}
		</div>
	{/snippet}
</BottomSheet>

<style>
	.note {
		color: var(--color-text-secondary);
	}

	.save-error {
		margin-bottom: var(--space-4);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	/* One red line over the fix editor (v2/12d, Paper E4). */
	.fix {
		margin: calc(var(--space-2) - var(--space-4)) 0 var(--space-7);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	.fields {
		display: grid;
		gap: var(--space-4);
	}

	.fields:not([data-fix]) {
		container-type: inline-size;
	}

	/* Fixing a set: StepperSheet's spacing, and the steppers at their own 60 px and numeral sizes. */
	.fields[data-fix] {
		gap: var(--space-8);
	}

	.fields[data-fix] :global(.stepper) {
		gap: var(--space-3);
	}

	/* The steppers keep 56 px controls until v2/11 restyles the editor (docs/known-issues.md): the
	   sheet fits without scrolling at this size. Button and IconButton lg are 60 px elsewhere. */
	.fields:not([data-fix]) :global(.icon-btn[data-size='lg']) {
		--size: 3.5rem;
	}

	/*
	 * v2/02b keeps the stepper text at its pre-v2 size here too, until v2/11: under the 21 rem row
	 * below (a 375 px phone) the value would stack at 64 px and the label at 15 px. The 21 rem row
	 * still sets 32 px, and it comes later, so it wins where it applies.
	 */
	.fields:not([data-fix]) :global(.stepper > .label) {
		font: var(--type-caption);
	}

	.fields:not([data-fix]) :global(.value) {
		font-size: var(--text-5xl);
		line-height: 1;
	}

	/*
	 * Each stepper on one row where the sheet has room (the label beside the controls, the hint
	 * under both), as the logger's are on a phone, so the whole set fits without scrolling; at a
	 * larger text size they stack as usual.
	 */
	@container (width >= 21rem) {
		.fields:not([data-fix]) > :global(.stepper) {
			grid-template-columns: minmax(0, 1fr) auto;
			align-items: center;
			column-gap: var(--space-3);
			row-gap: var(--space-1);
		}

		.fields:not([data-fix]) > :global(.stepper > .label),
		.fields:not([data-fix]) > :global(.stepper > .hint) {
			text-align: start;
		}

		.fields:not([data-fix]) > :global(.stepper > .hint) {
			grid-column: 1 / -1;
		}

		.fields:not([data-fix]) :global(.row) {
			gap: var(--space-2);
		}

		/* Room for most values, so the controls keep their place as the value changes. */
		.fields:not([data-fix]) :global(.value-wrap) {
			min-width: 7.5rem;
		}

		.fields:not([data-fix]) :global(.value) {
			font-size: var(--text-3xl);
		}
	}

	.actions {
		display: grid;
		gap: var(--space-3);
	}

	.confirm {
		font-weight: var(--weight-semibold);
		color: var(--color-danger);
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--space-3);
	}

	.row > :global(:last-child) {
		flex: 1;
		max-width: 14rem;
		margin-left: auto;
	}
</style>
