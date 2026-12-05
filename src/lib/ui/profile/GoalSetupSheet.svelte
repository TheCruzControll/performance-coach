<!--
  @component
  Onboarding's goal form (Paper, 2 · First run, "New goal sheet": "Nine fields become a name and
  four lines"; the v2/05 spec §4.2), which GoalsEditor loads on first intent in onboarding. Its
  title asks for the goal ("What’s the event?", "What do you want to improve?"), the name is the
  one field, and the rest are lines with a word in the lead column and the answer after it
  (goals.ts `setupGoalWords`), each opening a sheet over the form with its fields, as the plate
  calculator's lines do: what is typed is kept when that sheet closes. An event asks When,
  Training, Type, Target and Rules; a general goal Training, Improve, Measured by and By when. The
  kind is the way in's and does not change here (Profile's GoalSheet can change it).

  The data handling is Profile's: the same draft (`newGoal`, `goalDraft`), checked with the shared
  schema, then saved through the route's `?/saveGoal` action, which answers with the ranking. A
  line the schema refuses is marked invalid with one red line under it, an unanswered one saying
  "Needs an answer"; the name's own field shows its error; the first of them takes the focus. A
  failure that is not a field's is one red line above Save.
-->
<script lang="ts">
	import { tick } from 'svelte';
	import { focusFirstError, save } from '#lib/client/profile-form.ts';
	import {
		DISCIPLINES,
		DISCIPLINE_INFO,
		EVENT_TYPE_SUGGESTIONS
	} from '#lib/domain/profile/catalog.ts';
	import type { FieldErrors } from '#lib/domain/profile/schemas.ts';
	import type { Goal } from '#lib/domain/profile/types.ts';
	import BottomSheet from '../components/BottomSheet.svelte';
	import Button from '../components/Button.svelte';
	import ChoiceGroup from '../components/ChoiceGroup.svelte';
	import ListRow from '../components/ListRow.svelte';
	import TextArea from '../components/TextArea.svelte';
	import TextField from '../components/TextField.svelte';
	import {
		setupGoalWords,
		type GoalDraft,
		type SetupGoalLine,
		type SetupGoalLineId
	} from './goals';
	import type { ReplanResult } from './replan-notice.ts';

	interface Props {
		open: boolean;
		/** What it edits: a new goal of the way in's kind, or a stored goal's draft. */
		draft: GoalDraft;
		/** Saved: the goals as the services rank them, and the trigger's re-plan. */
		onsaved: (goals: Goal[], replan?: ReplanResult) => void;
	}

	let { open = $bindable(), draft, onsaved }: Props = $props();
	const id = $props.id();

	// The draft is read once: another goal is another sheet (GoalsEditor mounts one per draft),
	// so an edit is kept only once it is saved.
	const start = () => ({ ...draft, disciplines: [...draft.disciplines] });
	let goal = $state(start());
	let errors = $state<FieldErrors>({});
	let failed = $state<string | null>(null);
	let busy = $state(false);
	let form = $state<HTMLElement>();

	const title = $derived(
		goal.kind === 'event' ? 'What’s the event?' : 'What do you want to improve?'
	);
	const lines = $derived(setupGoalWords(goal));

	/** The line whose sheet is open, or was last: its title stays while the sheet closes. */
	let shown = $state<SetupGoalLineId>('training');
	let lineOpen = $state(false);
	const current = $derived(lines.find((line) => line.id === shown) ?? lines[0]!);

	const disciplines = DISCIPLINES.map((d) => ({
		value: d,
		label: DISCIPLINE_INFO[d].short,
		tone: DISCIPLINE_INFO[d].tone
	}));
	const suggestions = $derived(
		[...new Set(goal.disciplines.flatMap((d) => EVENT_TYPE_SUGGESTIONS[d]))].slice(0, 6)
	);

	/** An error on one of the line's fields: the first, in the line's order. */
	const errorOf = (line: SetupGoalLine) =>
		line.fields
			.flatMap((field) =>
				Object.entries(errors)
					.filter(([path]) => path === field || path.startsWith(`${field}.`))
					.map(([, message]) => message)
			)
			.at(0) ?? null;

	/**
	 * What no line and no field shows: a rule about the goal as a whole, or a field this form does
	 * not hold (posted back as stored). Said in the red line above Save, so nothing is refused
	 * silently.
	 */
	const unplaced = $derived(
		Object.entries(errors)
			.filter(
				([path]) =>
					path !== '' &&
					path !== 'title' &&
					!lines.some((line) =>
						line.fields.some((field) => path === field || path.startsWith(`${field}.`))
					)
			)
			.map(([, message]) => message)
	);
	const message = $derived(failed ?? (unplaced.length ? unplaced.join(' ') : null));

	function openLine(line: SetupGoalLine) {
		shown = line.id;
		lineOpen = true;
	}

	/** A suggested event fills Type, and its sheet closes: a tap answers it. */
	function suggest(suggestion: string) {
		goal.eventType = suggestion;
		lineOpen = false;
	}

	async function submit(event: MouseEvent) {
		const button = event.currentTarget as HTMLElement;
		busy = true;
		failed = null;
		// Posted as a JSON copy: `$state.snapshot` would add its helper to every route's runtime.
		const payload = JSON.parse(JSON.stringify(goal)) as GoalDraft;
		const outcome = await save<{ goals: Goal[]; replan?: ReplanResult }>(
			'?/saveGoal',
			payload,
			'goal'
		);
		busy = false;
		errors = outcome.errors;
		if (outcome.ok) {
			if (outcome.data) onsaved(outcome.data.goals, outcome.data.replan);
			return;
		}
		failed = outcome.failed ?? errors[''] ?? null;
		await tick();
		// The name's field or a line that needs an answer, else the save, which the red line is over.
		if (form?.querySelector('[aria-invalid="true"]')) return focusFirstError(form);
		if (document.activeElement === document.body) button.focus();
	}
</script>

<!-- A line that answers in place: no chevron. -->
{#snippet plain()}{/snippet}

<BottomSheet bind:open {title} data-testid="goal-sheet">
	<div class="form" bind:this={form}>
		<!-- The sheet's title asks for the goal: the label is for assistive tech. -->
		<TextField
			label={title}
			hideLabel
			bind:value={goal.title}
			error={errors.title}
			placeholder={goal.kind === 'event' ? 'First Muay Thai fight' : 'A stronger deadlift'}
			maxlength={80}
		/>
		<ul class="lines">
			{#each lines as line (line.id)}
				{@const error = errorOf(line)}
				{@const missing = Boolean(error) && line.answer === null}
				<li>
					<ListRow
						lead={line.label}
						title={missing ? '' : (line.answer ?? line.placeholder)}
						muted={line.answer === null}
						value={missing ? 'Needs an answer' : undefined}
						valueTone={missing ? 'warning' : undefined}
						onclick={() => openLine(line)}
						aria-haspopup="dialog"
						aria-invalid={error ? 'true' : undefined}
						aria-describedby={error ? `${id}-${line.id}-error` : undefined}
						data-testid="goal-{line.id}"
					/>
					{#if error}<p class="line-error" id="{id}-{line.id}-error">{error}</p>{/if}
				</li>
			{/each}
		</ul>
		{#if message}
			<p class="error" role="alert" data-testid="goal-sheet-error">{message}</p>
		{/if}
		<Button size="lg" block loading={busy} onclick={submit} data-testid="goal-save">
			Save goal
		</Button>
	</div>

	<!-- One sheet for the lines, over the form: its fields are bound to the goal as they are typed. -->
	<BottomSheet bind:open={lineOpen} title={current.label}>
		<div class="fields">
			{#if shown === 'when'}
				<TextField
					label="Event date"
					type="date"
					bind:value={goal.eventDate}
					error={errors.eventDate}
				/>
			{:else if shown === 'training'}
				<ChoiceGroup
					legend="Training"
					hideLegend
					variant="card"
					multiple
					bind:values={goal.disciplines}
					error={errors.disciplines}
					options={disciplines}
				/>
				{#if goal.disciplines.includes('custom')}
					<TextField
						label="Name your discipline"
						bind:value={goal.customDiscipline}
						error={errors.customDiscipline}
						placeholder="Bouldering"
						maxlength={40}
					/>
				{/if}
			{:else if shown === 'type'}
				<TextField
					label="What kind of event?"
					bind:value={goal.eventType}
					error={errors.eventType}
					placeholder="A fight, a marathon, a meet…"
					maxlength={60}
				/>
				{#if suggestions.length}
					<div class="suggestions" role="group" aria-label="Suggested events">
						{#each suggestions as suggestion (suggestion)}
							<ListRow
								title={suggestion}
								strong={goal.eventType === suggestion}
								trailing={plain}
								onclick={() => suggest(suggestion)}
							/>
						{/each}
					</div>
				{/if}
			{:else if shown === 'target'}
				<TextField
					label="Target"
					bind:value={goal.targetPerformance}
					error={errors.targetPerformance}
					optional
					placeholder="Sub 3:30, a 200 kg total, win by decision…"
					maxlength={200}
				/>
			{:else if shown === 'rules'}
				<TextField
					label="Weight class"
					bind:value={goal.weightClass}
					error={errors.weightClass}
					optional
					placeholder="−71 kg"
					maxlength={40}
				/>
				<TextArea
					label="Requirements or constraints"
					bind:value={goal.requirements}
					error={errors.requirements}
					optional
					rows={2}
					placeholder="Make weight the day before; rules; travel…"
					maxlength={500}
				/>
			{:else if shown === 'improve'}
				<TextField
					label="What to improve"
					bind:value={goal.focus}
					error={errors.focus}
					placeholder="Deadlift strength, 10K pace, upper-body size…"
					maxlength={200}
				/>
			{:else if shown === 'measure'}
				<TextField
					label="How it’s measured"
					bind:value={goal.measure}
					error={errors.measure}
					placeholder="e1RM trend, a 10K time trial, the tape…"
					maxlength={200}
				/>
			{:else if shown === 'by'}
				<TextField
					label="Target date"
					type="date"
					bind:value={goal.targetDate}
					error={errors.targetDate}
					optional
				/>
			{/if}
		</div>
	</BottomSheet>
</BottomSheet>

<style>
	/* The name 20 px under the title (the sheet's body starts 16 px under it), the lines 12 px under
	   the name, Save 20 px under the lines. */
	.form {
		display: grid;
		padding-top: var(--space-1);
	}

	/* A 96 px lead column (Paper); the list's hairlines are ListRow's, one under each but the last. */
	.lines {
		--row-lead: 6rem;
		margin: var(--space-3) 0 0;
		padding: 0;
		list-style: none;
	}

	.line-error {
		margin-top: var(--space-1);
		font: var(--type-caption);
		color: var(--color-danger);
	}

	.error {
		margin-top: var(--space-5);
		font: var(--type-secondary);
		color: var(--color-danger);
	}

	.form > :global(.btn) {
		margin-top: var(--space-5);
	}

	.error + :global(.btn) {
		margin-top: var(--space-3);
	}

	.fields {
		display: grid;
		gap: var(--space-5);
	}

	.suggestions {
		display: grid;
	}
</style>
