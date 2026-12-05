<!--
  @component
  Profile → Schedule (Paper, 9 · "Section", "Days and times", "Classes", "A class"): how many days
  a week and how long a session, as two number fields; "When do you usually train?", which opens
  Days and times (a sub-screen, subscreens.svelte.ts: the days as a tick list, then the times as a
  pick-several row); and "Classes already in your week", which opens Classes, a row for each
  commitment (a Muay Thai class on Tue/Thu, a club run) that the plan is built around, each on a
  short screen of its own: what it is, then its kind, days, time, length and how hard as rows.
  Everything is saved with the section's Save. With nothing saved, the two fields show a
  suggestion and say so: Save keeps it, and changing one makes it the owner's own; cleared, a
  field shows the suggestion as its placeholder, which Save still keeps.

  Radios cannot be cleared, so a class's optional single choices each have a way back: its time
  starts unpicked and "It varies" is the answer for no fixed time; how hard offers "Not sure",
  which stores none. Classes are keyed, so removing one never hands its errors to the next.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import {
		DISCIPLINE_INFO,
		INTENSITIES,
		TIMES_OF_DAY,
		TIME_OF_DAY_LABEL,
		WEEKDAYS,
		WEEKDAY_INFO
	} from '#lib/domain/profile/catalog.ts';
	import type { FieldErrors } from '#lib/domain/profile/schemas.ts';
	import Button from '../components/Button.svelte';
	import ChoiceGroup from '../components/ChoiceGroup.svelte';
	import Icon from '../components/Icon.svelte';
	import ListRow from '../components/ListRow.svelte';
	import NumberField from '../components/NumberField.svelte';
	import PickRow from '../components/PickRow.svelte';
	import SheetRow from '../components/SheetRow.svelte';
	import TextArea from '../components/TextArea.svelte';
	import TextField from '../components/TextField.svelte';
	import type { EditorProps } from './editors';
	import {
		SUGGESTED,
		blankCommitment,
		classValue,
		commitmentDisciplines,
		commitmentErrors,
		daysAndTimesValue,
		suggestedDays,
		timesValue,
		type CommitmentDraft,
		type ScheduleDraft
	} from './schedule';
	import { useSubScreens } from './subscreens.svelte.ts';

	let { value = $bindable(), errors = {}, context }: EditorProps<ScheduleDraft> = $props();

	/** The schema's limit (src/lib/domain/profile/schemas.ts). */
	const MAX_COMMITMENTS = 20;
	const uid = $props.id();
	const days = WEEKDAYS.map((d) => ({ value: d, label: WEEKDAY_INFO[d].label }));
	const times = TIMES_OF_DAY.map((t) => ({ value: t, label: TIME_OF_DAY_LABEL[t] }));
	const intensities = [
		...INTENSITIES.map((i) => ({ value: i, label: i[0]!.toUpperCase() + i.slice(1) })),
		{ value: 'unsure' as const, label: 'Not sure' }
	];
	const disciplines = (c: CommitmentDraft) =>
		commitmentDisciplines(context.disciplines, c.discipline).map((d) => ({
			value: d,
			label: d === 'custom' ? DISCIPLINE_INFO[d].label : DISCIPLINE_INFO[d].short,
			tone: DISCIPLINE_INFO[d].tone
		}));
	/** A class's row and screen title: its name, or "New class" until it has one. */
	const nameOf = (c: CommitmentDraft) => c.label.trim() || 'New class';

	/** The host's sub-screens: none where an editor is rendered alone (a test). */
	const subs = useSubScreens();
	const WHEN = 'when';
	const CLASSES = 'classes';
	const CLASS = 'class:';
	const CLASSES_SCREEN = {
		id: CLASSES,
		title: 'Classes',
		back: 'Schedule',
		lede: 'Fixed things in your week. The plan is built around them.'
	};

	/** The class whose own screen is open, if one is. */
	const open = $derived.by(() => {
		const top = subs?.top?.id;
		return top?.startsWith(CLASS)
			? value.commitments.find((c) => CLASS + c.key === top)
			: undefined;
	});

	/**
	 * A cleared field shows nothing (its placeholder is the suggestion) rather than the suggestion
	 * coming straight back under the cursor; Save keeps the suggestion all the same.
	 */
	let cleared = $state({ days: false, minutes: false });

	/**
	 * A save's errors, pinned to the classes that were there when they came back (and only then:
	 * not again when classes come and go), so a class removed afterwards takes its errors with it
	 * instead of handing them to the class that moves up.
	 */
	let pinnedFrom: FieldErrors | undefined;
	let pinned: Record<string, FieldErrors> = {};
	const classErrors = $derived.by(() => {
		if (errors !== pinnedFrom) {
			pinnedFrom = errors;
			pinned = commitmentErrors(errors, value.commitments);
		}
		return pinned;
	});
	const whenError = $derived(errors.availableDays ?? errors.preferredTimes);
	const classesWrong = $derived(
		Boolean(errors.commitments) || value.commitments.some((c) => classErrors[c.key])
	);

	let announcement = $state('');
	let timer: ReturnType<typeof setTimeout> | undefined;
	$effect(() => () => clearTimeout(timer));

	/** Clear, then set: a live region speaks only when its text changes, even to the same words. */
	function announce(text: string) {
		announcement = '';
		clearTimeout(timer);
		timer = setTimeout(() => (announcement = text), 100);
	}

	/** The open class's name field: a new class starts there. */
	let nameField = $state<HTMLInputElement>();

	function edit(c: CommitmentDraft) {
		subs?.open({ id: CLASS + c.key, title: nameOf(c), back: 'Classes' });
	}

	async function add() {
		const added = blankCommitment(context.disciplines, value.commitments);
		value.commitments.push(added);
		announce('Added a class');
		edit(added);
		// Straight to what a new class needs first, its name: once the screen has put the focus on
		// its title.
		await tick();
		requestAnimationFrame(() => nameField?.focus({ preventScroll: true }));
	}

	function remove(c: CommitmentDraft) {
		value.commitments.splice(
			value.commitments.findIndex((x) => x.key === c.key),
			1
		);
		// Its errors go with it: a class added later under the same key starts without them.
		delete pinned[c.key];
		announce(`Removed ${nameOf(c)}`);
		// Its row is gone: the way back lands on Add a class.
		subs?.close(() => document.querySelector<HTMLElement>('[data-testid="add-commitment"]'));
	}

	// The screen's title follows its class's name as it is typed.
	$effect(() => {
		const top = subs?.top;
		if (!top || !open) return;
		const title = nameOf(open);
		if (top.title !== title) top.title = title;
	});

	// A save gives a new class its stored id, so after one its screen has nothing to show: the
	// remounted editor goes back to Classes, where its row is.
	$effect(() => {
		if (subs?.top?.id.startsWith(CLASS) && !open) subs.close();
	});
</script>

{#if open}
	{#each [open] as c (c.key)}
		{@const own = classErrors[c.key] ?? {}}
		<div class="class">
			<TextField
				label="What is it?"
				bind:value={c.label}
				bind:input={nameField}
				error={own.label}
				placeholder="Muay Thai class"
				maxlength={60}
				data-testid="commitment-label"
			/>
			<div class="rows">
				<PickRow
					label="Kind of training"
					options={disciplines(c)}
					bind:value={
						() => c.discipline,
						(d) => {
							if (d) c.discipline = d;
						}
					}
					error={own.discipline}
					data-testid="commitment-kind"
				/>
				<PickRow
					label="Days"
					multiple
					options={days}
					bind:values={c.days}
					error={own.days}
					data-testid="commitment-days"
				/>
				<PickRow
					label="Time"
					options={times}
					bind:value={c.timeOfDay}
					error={own.timeOfDay}
					data-testid="commitment-time"
				/>
				<SheetRow
					label="How long"
					value={c.durationMinutes === null ? undefined : `${c.durationMinutes} minutes`}
					error={own.durationMinutes}
					data-testid="commitment-length"
				>
					<NumberField
						label="Length"
						unit="min"
						integer
						optional
						bind:value={c.durationMinutes}
						error={own.durationMinutes}
					/>
				</SheetRow>
				<PickRow
					label="How hard"
					options={intensities}
					bind:value={
						() => c.intensity ?? 'unsure', (v) => (c.intensity = v && v !== 'unsure' ? v : null)
					}
					error={own.intensity}
					data-testid="commitment-intensity"
				/>
				<ListRow
					title="Remove this class"
					danger
					onclick={() => remove(c)}
					data-testid="commitment-remove"
				/>
			</div>
		</div>
	{/each}
{:else if subs?.top?.id === CLASSES}
	<div class="classes">
		{#if value.commitments.length}
			<div class="rows">
				{#each value.commitments as c (c.key)}
					<ListRow
						title={nameOf(c)}
						value={classErrors[c.key] ? 'Needs an answer' : classValue(c)}
						valueTone={classErrors[c.key] ? 'warning' : undefined}
						onclick={() => edit(c)}
						aria-invalid={classErrors[c.key] ? 'true' : undefined}
						data-opens={CLASS + c.key}
						data-testid="commitment"
					/>
				{/each}
			</div>
		{:else}
			<p class="empty" data-testid="no-commitments">Nothing fixed in your week yet.</p>
		{/if}
		<!-- A text link as wide as its words (Paper), 8 px under the last row. -->
		<div class="more">
			<Button
				variant="link"
				disabled={value.commitments.length >= MAX_COMMITMENTS}
				onclick={add}
				data-testid="add-commitment">Add a class or commitment</Button
			>
			{#if value.commitments.length >= MAX_COMMITMENTS}
				<p class="note">That’s the most the coach plans around.</p>
			{/if}
		</div>
		{#if errors.commitments}<p class="error" role="alert">{errors.commitments}</p>{/if}
	</div>
{:else if subs?.top?.id === WHEN}
	<div class="when">
		<ChoiceGroup
			legend="Days you can train"
			hideLegend
			variant="card"
			multiple
			options={days}
			bind:values={value.availableDays}
			hint="Leave them all clear if any day works."
			error={errors.availableDays}
			data-testid="available-days"
		/>
		<div class="rows">
			<PickRow
				label="Times that usually work"
				multiple
				options={times}
				bind:values={value.preferredTimes}
				summary={timesValue(value.preferredTimes)}
				error={errors.preferredTimes}
				data-testid="preferred-times"
			/>
		</div>
	</div>
{:else}
	<div class="schedule">
		<NumberField
			label="How many days a week can you train?"
			integer
			placeholder={String(suggestedDays(value.availableDays))}
			bind:value={
				() => value.daysPerWeek ?? (cleared.days ? null : suggestedDays(value.availableDays)),
				(n) => {
					value.daysPerWeek = n ?? null;
					cleared.days = n == null;
				}
			}
			hint={value.daysPerWeek === null
				? 'Suggested to start: keep it or change it. Lifting, runs and classes all count.'
				: 'Lifting, runs and classes all count.'}
			error={errors.daysPerWeek}
			data-testid="days-per-week"
		/>
		<NumberField
			label="How long is a usual session?"
			unit="minutes"
			integer
			placeholder={String(SUGGESTED.sessionMinutes)}
			bind:value={
				() => value.sessionMinutes ?? (cleared.minutes ? null : SUGGESTED.sessionMinutes),
				(n) => {
					value.sessionMinutes = n ?? null;
					cleared.minutes = n == null;
				}
			}
			hint={value.sessionMinutes === null
				? 'Suggested to start: keep it or change it. Warm-up included.'
				: 'Warm-up included.'}
			error={errors.sessionMinutes}
			data-testid="session-minutes"
		/>
		<!-- A field's label over a box that opens Days and times (Paper draws it as a field). -->
		<div class="field-link">
			<span class="label" id="{uid}-when">When do you usually train?</span>
			<!-- Marked invalid as ListRow's rows are, so a refused save focuses it (focusFirstError). -->
			<!-- svelte-ignore a11y_role_supports_aria_props_implicit -->
			<button
				type="button"
				class="box"
				aria-labelledby="{uid}-when {uid}-when-value"
				aria-invalid={whenError ? 'true' : undefined}
				aria-describedby={whenError ? `${uid}-when-error` : undefined}
				onclick={() => subs?.open({ id: WHEN, title: 'Days and times', back: 'Schedule' })}
				data-opens={WHEN}
				data-testid="when-row"
			>
				<span class="answer" id="{uid}-when-value"
					>{daysAndTimesValue(value.availableDays, value.preferredTimes)}</span
				>
				<span class="chevron"><Icon name="chevron-right" size={14} /></span>
			</button>
			{#if whenError}<p class="error" id="{uid}-when-error">{whenError}</p>{/if}
		</div>
		<ListRow
			title="Classes already in your week"
			value={classesWrong ? 'Needs an answer' : String(value.commitments.length)}
			valueTone={classesWrong ? 'warning' : undefined}
			aria-invalid={classesWrong ? 'true' : undefined}
			onclick={() => subs?.open({ ...CLASSES_SCREEN })}
			data-opens={CLASSES}
			data-testid="commitments"
		/>
		<!-- Kept: Paper draws none, and every field stays editable (D16). -->
		<TextArea
			label="Anything else about your schedule?"
			bind:value={() => value.constraints ?? '', (text) => (value.constraints = text || null)}
			error={errors.constraints}
			optional
			rows={2}
			placeholder="Night shifts every other week; travel in March…"
			maxlength={500}
		/>
	</div>
{/if}

<p class="visually-hidden" role="status">{announcement}</p>

<style>
	.schedule {
		display: grid;
		gap: var(--space-6);
	}

	/* Days and times: the tick list, then the times' row 20 px under it. */
	.when,
	.class {
		display: grid;
		gap: var(--space-5);
	}

	.rows,
	.classes {
		display: grid;
	}

	/* A field's label over a 56 px box, as a field draws them, that opens a screen. */
	.field-link {
		display: grid;
		gap: var(--space-2);
		min-width: 0;
	}

	.label {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.box {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-height: 3.5rem;
		padding: 0 var(--space-4-5);
		border: 0;
		border-radius: var(--radius-sm);
		background: var(--color-surface-2);
		font: var(--type-row);
		color: var(--color-text);
		text-align: left;
		cursor: pointer;
	}

	.box:focus-visible {
		/* The ring is the shadow; forced colours drop shadows and draw this outline instead. */
		outline: 2px solid transparent;
		box-shadow: 0 0 0 3px var(--color-accent-ring);
	}

	@media (hover: hover) and (pointer: fine) {
		.box:hover {
			background: var(--color-surface-3);
		}
	}

	.answer {
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.chevron {
		display: grid;
		flex: none;
		color: var(--color-text-tertiary);
	}

	/* A text link 8 px under the last row (Paper). */
	.more {
		display: grid;
		justify-items: start;
		gap: var(--space-2);
		padding-top: var(--space-2);
	}

	.note {
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	.empty {
		font: var(--type-body);
		color: var(--color-text-tertiary);
	}

	/* One red line: under the box, or under the list for an error about it as a whole. */
	.error {
		font: var(--type-caption);
		color: var(--color-danger);
	}

	.classes > .error {
		padding-top: var(--space-2);
	}
</style>
