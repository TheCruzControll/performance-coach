<!--
  @component
  Adjust a session's prescription, inside EditSheetHost, which loads it when the sheet opens.
  Instrument v2 (Paper, 4 · Train "Shorter or easier", "Weight", "Another field", "Pace and
  effort"; v2/08b2): one number to step, the other fields a row away. The fields are
  adjust-fields.ts's for what it adjusts (`values`, adjustValues in session-words.ts): an
  exercise's set prescription (`exercise`), a run segment (its whole repeat group's repeats too),
  or another session's length and RPE. An exercise or run with several prescriptions or segments picks one first, as cards.
  - One field is a NumberStepper, its label kept for assistive tech, with 'Planned 8 km' under it;
    each other field is a row with its value as stepped so far. Tapping a row makes it the stepper,
    its input focused; the steps taken on the others are kept, and so is a number half typed in the
    stepper it replaces. A reload that brings the same values keeps them too; a new version,
    another prescription or segment, or other values stored start them again from what is stored.
  - The host titles the sheet from `title()`: the exercise's name, or for a run or a class the
    stepper's question ('How far instead'). Its one button is `action()`: 'Save 75 kg', 'Run 6 km
    instead', 'Save changes', or 'Save' with nothing changed (the service then says so); its Add a
    reason takes the reason, posted with the adjustment.
  - Save checks every value with the services' own schema (zod, loaded with the sheet) before
    anything is posted: a refused value makes its field the stepper, its error in place of
    'Planned', announced and focused. The server checks again, the row whole (reps low to high, a
    load in range for its unit). A save refused under the host's 'Why' step draws its red line
    once the body shows again, so it is announced. A version conflict is the host's to say: this
    sheet reports it and drops what it stepped.
  Each stepper stops at its lowest valid value; above, a typed or stepped value is never silently
  clamped, only refused. A typed value rounds to its field's step, which holds every value the
  planner writes (adjust-fields.ts). Only the values the row has get a field, so nothing is ever
  posted as 0 for a value the row does not have.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { applyAction, type ActionResult } from '$app/forms';
	import { focusFirstError, post } from '#lib/client/profile-form.ts';
	import type { FieldErrors } from '#lib/domain/validation.ts';
	import ChoiceGroup from '../components/ChoiceGroup.svelte';
	import ListRow from '../components/ListRow.svelte';
	import Notice from '../components/Notice.svelte';
	import NumberStepper from '../components/NumberStepper.svelte';
	import {
		adjustFields,
		adjustRows,
		defaultRow,
		draftFrom,
		draftOrigin,
		leadField,
		saveLabel,
		storedValues,
		type AdjustField
	} from './adjust-fields';
	import type { EditAction } from './EditSheetHost.svelte';
	import type { AdjustValues } from './session-words';

	interface Props {
		/** The session, by lineage, on the version the screen shows. */
		sessionLineage: string;
		version: number;
		values: AdjustValues;
		/** The planned exercise adjusted, by lineage: a strength session's sheet is about one. */
		exercise?: string;
		/** What the toast names, and a strength sheet's title: the exercise, or the session. */
		name: string;
		/** The plan changed since the screen loaded: the host says so, and loads the latest. */
		onconflict?: () => void;
	}

	let { sessionLineage, version, values, exercise, name, onconflict }: Props = $props();

	const UNREACHABLE = 'Can’t reach the server. Check your connection, then try again.';
	const NOT_SAVED = 'That didn’t save. Try again.';

	/** Where each kind posts, and the schema it is checked with first. */
	const ACTION = { strength: 'adjust', run: 'adjustSegment', other: 'adjustDetails' } as const;
	const SCHEMA = {
		strength: 'adjustSetSchema',
		run: 'adjustRunSegmentSchema',
		other: 'adjustDetailsSchema'
	} as const;

	const checker = Promise.all([
		import('#lib/domain/training/edits.ts'),
		import('#lib/domain/validation.ts')
	]).then(
		([edits, { validate }]) =>
			(value: unknown) =>
				validate(edits[SCHEMA[values.kind]], value)
	);
	checker.catch(() => {});

	const id = $props.id();
	const rows = $derived(adjustRows(values, exercise));

	/** The row adjusted, by position: by default a run's first repeated segment. */
	let picked = $state<string | null>(null);
	const row = $derived(rows.find((r) => String(r.position) === picked) ?? defaultRow(rows));
	const fields = $derived(adjustFields(values, row));
	/** The row's values as stored: what 'Planned' says, and what Save compares with. */
	const stored = $derived(storedValues(values, row, fields));

	/**
	 * The values as stepped: the row's stored ones until changed. They start again from what is
	 * stored only when the version, the row or a stored value changes (draftOrigin): a reload that
	 * brings the same values, in new objects, keeps every step.
	 */
	const origin = $derived(draftOrigin(version, row, stored));
	let draft = $derived<Record<string, number>>(draftFrom(origin));

	/** The field that is the stepper, by key: the row's leading field until a row is tapped. */
	let activeKey = $state<string | null>(null);
	const active = $derived(fields.find((f) => f.key === activeKey) ?? leadField(values, fields));
	/** The other fields, as rows, in the fields' order. */
	const others = $derived(fields.filter((f) => f.key !== active?.key));

	let errors = $state<FieldErrors>({});
	let failure = $state<string | null>(null);
	let form = $state<HTMLElement>();

	/** Another prescription or segment: its stored values, its leading field, nothing to fix. */
	function pick(position: string | null) {
		picked = position;
		activeKey = null;
		errors = {};
		raise(null);
	}

	/**
	 * A row becomes the stepper, and its input takes the focus. A number being typed in the stepper
	 * it replaces is committed first, by that input's blur, while it is still that field's: a tap that
	 * leaves the focus where it was (iOS Safari does not focus a tapped button) loses nothing.
	 */
	async function activate(field: AdjustField) {
		const typing =
			active && form?.querySelector<HTMLInputElement>(`[data-testid="adjust-${active.key}"] input`);
		if (typing && typing === document.activeElement) typing.blur();
		activeKey = field.key;
		await tick();
		form?.querySelector<HTMLInputElement>(`[data-testid="adjust-${field.key}"] input`)?.focus();
	}

	/** A stepped value, written to each payload field the stepper holds (both ends of equal reps). */
	function setDraft(field: AdjustField, value: number) {
		draft = { ...draft, ...Object.fromEntries(field.keys.map((k) => [k, value])) };
	}

	function payload(reason: string) {
		const target =
			values.kind === 'strength'
				? { plannedExerciseLineage: exercise, position: row?.position }
				: values.kind === 'run'
					? { position: row?.position }
					: {};
		return { sessionLineage, ...target, ...draft, reason: reason || undefined };
	}

	/** After a refused Save, each change checks again, so a fixed value loses its error. */
	async function recheck() {
		if (!Object.keys(errors).length) return;
		const checked = (await checker.catch(() => null))?.(payload(''));
		errors = checked && !checked.ok ? checked.errors : {};
	}

	const errorOf = (field: AdjustField) => field.keys.map((k) => errors[k]).find(Boolean) ?? null;

	/** The last red line asked for: one asked for after it replaces it, or clears it. */
	let raised = 0;

	/**
	 * The red line, or none. Under the host's 'Why' step the body is hidden, and an alert inserted
	 * there is not announced when it shows: the line is drawn in the frame after, once the host has
	 * shown the body again (it does as soon as the save comes back refused).
	 */
	function raise(message: string | null) {
		const asked = ++raised;
		failure = null;
		if (message === null) return;
		if (!form?.closest('[hidden]')) failure = message;
		else
			requestAnimationFrame(() => {
				if (asked === raised) failure = message;
			});
	}

	/**
	 * Field errors: the first refused field becomes the stepper, its error in place of 'Planned', and
	 * takes the focus; the session's, the row's, a form's or the reason's (kept by the host's Add a
	 * reason, its length capped there) is the red line.
	 */
	function showErrors(found: FieldErrors) {
		errors = found;
		const first = fields.find((f) => errorOf(f));
		if (first) activeKey = first.key;
		raise(
			found.sessionLineage ??
				found.plannedExerciseLineage ??
				found.position ??
				found.reason ??
				found[''] ??
				null
		);
		focusFirstError(form);
	}

	/** The plan changed: the host says so; what was stepped goes, to be stepped again on the latest. */
	function conflicted() {
		picked = null;
		activeKey = null;
		errors = {};
		draft = { ...stored };
		onconflict?.();
	}

	/** EditSheetHost's title: the exercise's name, or the stepper's question for a run or a class. */
	export function title(): string {
		return values.kind === 'strength' ? name : (active?.question ?? name);
	}

	/** EditSheetHost's button: what Save would save. */
	export function action(): EditAction {
		return { label: saveLabel(fields, draft, stored), variant: 'primary' };
	}

	/** EditSheetHost's save: validate, then post the adjustment with the version shown and its reason. */
	export async function submit(reason: string): Promise<string | null> {
		raise(null);
		const adjustment = payload(reason);
		const checked = (await checker.catch(() => null))?.(adjustment);
		if (checked && !checked.ok) {
			showErrors(checked.errors);
			return null;
		}
		errors = {};
		let result: ActionResult;
		try {
			result = await post(`?/${ACTION[values.kind]}`, { ...adjustment, version });
		} catch {
			raise(UNREACHABLE);
			return null;
		}
		if (result.type === 'success') {
			return `Adjusted ${name} · version ${(result.data as { version: number }).version}`;
		}
		if (result.type === 'failure') {
			const data = result.data;
			const found = (data?.errors ?? {}) as FieldErrors;
			if (data?.reason === 'version') conflicted();
			else if (Object.keys(found).length) showErrors(found);
			else raise(typeof data?.message === 'string' ? data.message : NOT_SAVED);
		} else await applyAction(result);
		return null;
	}
</script>

<div class="adjust" bind:this={form} data-testid="adjust-form">
	{#if rows.length > 1}
		<div class="pick">
			<ChoiceGroup
				legend={values.kind === 'run' ? 'Segment' : 'Prescription'}
				variant="card"
				options={rows.map((r) => ({ value: String(r.position), label: r.label }))}
				bind:value={() => (row ? String(row.position) : null), pick}
				data-testid="adjust-rows"
			/>
		</div>
	{/if}

	{#if active}
		{@const field = active}
		{@const error = errorOf(field)}
		<div class="active" class:invalid={!!error}>
			<!-- A new field is a new stepper: nothing half-typed carries from one field to the next. -->
			{#key field.key}
				<NumberStepper
					size="md"
					hideLabel
					label={field.label}
					bind:value={() => draft[field.key] ?? 0, (v) => setDraft(field, v)}
					min={field.min}
					step={field.step}
					bigStep={field.bigStep}
					unit={field.unit?.(draft[field.key] ?? 0)}
					format={field.format}
					parse={field.parse}
					{error}
					onchange={recheck}
					data-testid={`adjust-${field.key}`}
				/>
			{/key}
			{#if !error && stored[field.key] !== undefined}
				<p class="planned">Planned {field.words(stored[field.key]!)}</p>
			{/if}
		</div>
	{/if}

	{#if others.length}
		<ul class="fields" role="list">
			<!-- Keyed by the field's payload key, which no other field of a row has (adjust-fields.test.ts). -->
			{#each others as field (field.key)}
				{@const error = errorOf(field)}
				<li>
					<ListRow
						title={field.title}
						value={field.words(draft[field.key] ?? 0)}
						aria-invalid={error ? 'true' : undefined}
						aria-describedby={error ? `${id}-${field.key}` : undefined}
						onclick={() => activate(field)}
						data-testid={`adjust-row-${field.key}`}
					/>
					{#if error}<p class="error" id={`${id}-${field.key}`}>{error}</p>{/if}
				</li>
			{/each}
		</ul>
	{/if}

	{#if failure}
		<div class="failure"><Notice tone="danger" data-testid="adjust-failure">{failure}</Notice></div>
	{/if}
</div>

<style>
	.adjust {
		display: grid;
		padding-bottom: var(--space-2);
	}

	.pick {
		padding-bottom: var(--space-5);
	}

	/* The one number: the stepper, 'Planned …' centred under it (or its error, in its place). */
	.active {
		display: grid;
	}

	.active.invalid {
		padding-bottom: var(--space-3);
	}

	.planned {
		padding-block: var(--space-3);
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		text-align: center;
	}

	/* The other fields, a hairline above each (Paper): the list's own line, then each row's. */
	.fields {
		display: grid;
		margin: 0;
		padding: 0;
		border-top: 1px solid var(--color-hairline);
		list-style: none;
	}

	.error {
		padding-bottom: var(--space-2);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	.failure {
		padding-top: var(--space-4);
	}
</style>
