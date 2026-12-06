<!--
  @component
  Onboarding's week (Paper, 2 · First run, "Days", "Session length", "Time of day", "Classes",
  "Class sheet"; the v2/05 spec §4.9): four questions, shown one at a time by the frame
  (`question`). Days is the week as a tick list, Monday first: the days a week are the days ticked
  (spec Q2), which the step sets before it saves (bodies.ts) and its button says. Session length is
  one number on the xl stepper, at the suggestion until changed, and Continue stores the number
  shown. Time of day is the times as the same tick list. Classes is a line per class with its days
  and time, each opening Profile's class screen (ClassScreen) as a sub-screen, then "Add a class or
  fixed session", which adds one and opens it, then "Tell me something else about your week", a
  sheet holding Profile's note. The draft, schema and payload are Profile's (bodies.ts), so the
  step stores what Profile → Schedule stores, and Profile edits what it entered.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import {
		TIMES_OF_DAY,
		TIME_OF_DAY_LABEL,
		WEEKDAYS,
		WEEKDAY_INFO
	} from '#lib/domain/profile/catalog.ts';
	import type { FieldErrors } from '#lib/domain/profile/schemas.ts';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import SheetRow from '#lib/ui/components/SheetRow.svelte';
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import ClassScreen from '#lib/ui/profile/ClassScreen.svelte';
	import type { EditorProps } from '#lib/ui/profile/editors.ts';
	import {
		CLASS_SCREEN,
		MAX_COMMITMENTS,
		SUGGESTED,
		blankCommitment,
		className,
		classValue,
		commitmentErrors,
		type CommitmentDraft,
		type ScheduleDraft
	} from '#lib/ui/profile/schedule.ts';
	import { useSubScreens } from '#lib/ui/profile/subscreens.svelte.ts';
	import { noteWords } from '../../kit';

	let {
		value = $bindable(),
		errors = {},
		context,
		question
	}: EditorProps<ScheduleDraft> = $props();

	const days = WEEKDAYS.map((d) => ({ value: d, label: WEEKDAY_INFO[d].label }));
	/** Paper's words for no fixed time in this list; the catalogue's "It varies" stays Profile's. */
	const times = TIMES_OF_DAY.map((t) => ({
		value: t,
		label: t === 'varies' ? 'It changes week to week' : TIME_OF_DAY_LABEL[t]
	}));

	/** The host's sub-screens: none where a body is rendered alone (a test). */
	const subs = useSubScreens();
	/** The question shown; alone (a test), the first. */
	const part = $derived(question ?? 'days');

	/** The class whose own screen is open, if one is. */
	const open = $derived.by(() => {
		const top = subs?.top?.id;
		return top?.startsWith(CLASS_SCREEN)
			? value.commitments.find((c) => CLASS_SCREEN + c.key === top)
			: undefined;
	});

	/**
	 * A save's errors, pinned to the classes that were there when they came back (and only then:
	 * not again when classes come and go), so a class removed afterwards takes its errors with it
	 * instead of handing them to the class that moves up (as Profile's Classes do).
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
	const full = $derived(value.commitments.length >= MAX_COMMITMENTS);

	/** A list's error: about the list, or the first about one of its items ("availableDays.3"). */
	const listError = (field: 'availableDays' | 'preferredTimes') =>
		errors[field] ?? Object.entries(errors).find(([key]) => key.startsWith(`${field}.`))?.[1];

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
		subs?.open({ id: CLASS_SCREEN + c.key, title: className(c), back: 'Your week' });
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

	// A class's screen whose class has gone (removed) has nothing to show: back to Classes.
	$effect(() => {
		if (subs?.top?.id.startsWith(CLASS_SCREEN) && !open) subs.close();
	});
</script>

<!-- A line that is a way in, not an answer: no chevron. -->
{#snippet plain()}{/snippet}

{#if open}
	{#each [open] as c (c.key)}
		<ClassScreen
			bind:value
			key={c.key}
			errors={classErrors[c.key] ?? {}}
			disciplines={context.disciplines}
			{announce}
			onremove={(key) => delete pinned[key]}
			bind:nameField
		/>
	{/each}
{:else if part === 'length'}
	<NumberStepper
		size="xl"
		label="How long is a session?"
		hideLabel
		unit="minutes"
		min={10}
		max={300}
		step={5}
		bigStep={15}
		bind:value={
			() => value.sessionMinutes ?? SUGGESTED.sessionMinutes, (n) => (value.sessionMinutes = n)
		}
		error={errors.sessionMinutes}
		data-testid="session-minutes"
	/>
{:else if part === 'times'}
	<ChoiceGroup
		legend="When in the day?"
		hideLegend
		variant="card"
		multiple
		options={times}
		bind:values={value.preferredTimes}
		error={listError('preferredTimes')}
		data-testid="preferred-times"
	/>
{:else if part === 'classes'}
	<div class="classes">
		<div class="rows">
			{#each value.commitments as c (c.key)}
				<ListRow
					title={className(c)}
					value={classErrors[c.key] ? 'Needs an answer' : classValue(c)}
					valueTone={classErrors[c.key] ? 'warning' : undefined}
					onclick={() => edit(c)}
					aria-invalid={classErrors[c.key] ? 'true' : undefined}
					data-opens={CLASS_SCREEN + c.key}
					data-testid="commitment"
				/>
			{/each}
			<ListRow
				title="Add a class or fixed session"
				muted
				trailing={plain}
				disabled={full}
				onclick={add}
				data-testid="add-commitment"
			/>
			{#if full}
				<p class="note">That’s the most the coach plans around.</p>
			{/if}
			<SheetRow
				label="Tell me something else about your week"
				value={noteWords(value.constraints)}
				placeholder=""
				muted={!value.constraints}
				error={errors.constraints}
				data-testid="schedule-constraints"
			>
				<TextArea
					label="Anything else about your schedule?"
					bind:value={() => value.constraints ?? '', (text) => (value.constraints = text || null)}
					error={errors.constraints}
					optional
					rows={2}
					placeholder="Night shifts every other week; travel in March…"
					maxlength={500}
				/>
			</SheetRow>
		</div>
		{#if errors.commitments}<p class="error" role="alert">{errors.commitments}</p>{/if}
	</div>
{:else}
	<ChoiceGroup
		legend="Which days?"
		hideLegend
		variant="card"
		multiple
		options={days}
		bind:values={value.availableDays}
		error={listError('availableDays') ?? errors.daysPerWeek}
		data-testid="available-days"
	/>
{/if}

<p class="visually-hidden" role="status">{announcement}</p>

<style>
	.classes,
	.rows {
		display: grid;
	}

	/* Under the add line, as Profile's note under its link. */
	.note {
		padding: var(--space-2) 0;
		font: var(--type-secondary);
		color: var(--color-text-secondary);
	}

	/* One red line under the list, for an error about it as a whole. */
	.error {
		padding-top: var(--space-2);
		font: var(--type-caption);
		color: var(--color-danger);
	}
</style>
