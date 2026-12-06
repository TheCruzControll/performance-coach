<!--
  @component
  A class's own screen (Paper, 9 · "A class"; 2 · First run, "Class sheet"), the sub-screen
  (subscreens.svelte.ts) Profile → Schedule → Classes and onboarding's Classes question both open:
  what it is, then its kind, days, time, length and how hard as rows, and "Remove this class". Its
  title follows the class's name as it is typed ("New class" until it has one); the host opens the
  screen and says where its back link goes ("Classes" in Profile, "Your week" in onboarding). It
  edits the section's draft as it stands (bound), so the section's own save stores it; the host
  pins a save's errors to the class (commitmentErrors) and says what is removed (`announce`).

  Radios cannot be cleared, so a class's optional single choices each have a way back: its time
  starts unpicked and "It varies" is the answer for no fixed time; how hard offers "Not sure",
  which stores none.
-->
<script lang="ts">
	import {
		DISCIPLINE_INFO,
		INTENSITIES,
		TIMES_OF_DAY,
		TIME_OF_DAY_LABEL,
		WEEKDAYS,
		WEEKDAY_INFO,
		type Discipline
	} from '#lib/domain/profile/catalog.ts';
	import type { FieldErrors } from '#lib/domain/profile/schemas.ts';
	import ListRow from '../components/ListRow.svelte';
	import NumberField from '../components/NumberField.svelte';
	import PickRow from '../components/PickRow.svelte';
	import SheetRow from '../components/SheetRow.svelte';
	import TextField from '../components/TextField.svelte';
	import {
		CLASS_SCREEN,
		className,
		commitmentDisciplines,
		type CommitmentDraft,
		type ScheduleDraft
	} from './schedule';
	import { useSubScreens } from './subscreens.svelte.ts';

	interface Props {
		/** The section's draft: the class is one of its commitments, and Remove takes it out. */
		value: ScheduleDraft;
		/** The key of the class this screen edits. */
		key: string;
		/** The class's own errors, by field, as the host pinned them to it. */
		errors?: FieldErrors;
		/** The disciplines in play, which the kinds offered start from. */
		disciplines: readonly Discipline[];
		/** Says what was removed, in the host's live region. */
		announce: (text: string) => void;
		/** After Remove: the host forgets the class's errors, so a class added later starts clean. */
		onremove?: (key: string) => void;
		/** The name field: the host puts a new class's focus there. */
		nameField?: HTMLInputElement;
	}

	let {
		value = $bindable(),
		key,
		errors = {},
		disciplines,
		announce,
		onremove,
		nameField = $bindable()
	}: Props = $props();

	const days = WEEKDAYS.map((d) => ({ value: d, label: WEEKDAY_INFO[d].label }));
	const times = TIMES_OF_DAY.map((t) => ({ value: t, label: TIME_OF_DAY_LABEL[t] }));
	const intensities = [
		...INTENSITIES.map((i) => ({ value: i, label: i[0]!.toUpperCase() + i.slice(1) })),
		{ value: 'unsure' as const, label: 'Not sure' }
	];
	const kinds = (c: CommitmentDraft) =>
		commitmentDisciplines(disciplines, c.discipline).map((d) => ({
			value: d,
			label: d === 'custom' ? DISCIPLINE_INFO[d].label : DISCIPLINE_INFO[d].short,
			tone: DISCIPLINE_INFO[d].tone
		}));

	/** The host's sub-screens: none where the screen is rendered alone (a test). */
	const subs = useSubScreens();
	const c = $derived(value.commitments.find((x) => x.key === key));

	function remove() {
		if (!c) return;
		const name = className(c);
		value.commitments.splice(
			value.commitments.findIndex((x) => x.key === key),
			1
		);
		// Its errors go with it: a class added later under the same key starts without them.
		onremove?.(key);
		announce(`Removed ${name}`);
		// Its row is gone: the way back lands on Add a class.
		subs?.close(() => document.querySelector<HTMLElement>('[data-testid="add-commitment"]'));
	}

	// The screen's title follows its class's name as it is typed.
	$effect(() => {
		const top = subs?.top;
		if (!top || !c || top.id !== CLASS_SCREEN + key) return;
		const title = className(c);
		if (top.title !== title) top.title = title;
	});
</script>

{#if c}
	<div class="class">
		<TextField
			label="What is it?"
			bind:value={c.label}
			bind:input={nameField}
			error={errors.label}
			placeholder="Muay Thai class"
			maxlength={60}
			data-testid="commitment-label"
		/>
		<div class="rows">
			<PickRow
				label="Kind of training"
				options={kinds(c)}
				bind:value={
					() => c.discipline,
					(d) => {
						if (d) c.discipline = d;
					}
				}
				error={errors.discipline}
				data-testid="commitment-kind"
			/>
			<PickRow
				label="Days"
				multiple
				options={days}
				bind:values={c.days}
				error={errors.days}
				data-testid="commitment-days"
			/>
			<PickRow
				label="Time"
				options={times}
				bind:value={c.timeOfDay}
				error={errors.timeOfDay}
				data-testid="commitment-time"
			/>
			<SheetRow
				label="How long"
				value={c.durationMinutes === null ? undefined : `${c.durationMinutes} minutes`}
				error={errors.durationMinutes}
				data-testid="commitment-length"
			>
				<NumberField
					label="Length"
					unit="min"
					integer
					optional
					bind:value={c.durationMinutes}
					error={errors.durationMinutes}
				/>
			</SheetRow>
			<PickRow
				label="How hard"
				options={intensities}
				bind:value={
					() => c.intensity ?? 'unsure', (v) => (c.intensity = v && v !== 'unsure' ? v : null)
				}
				error={errors.intensity}
				data-testid="commitment-intensity"
			/>
			<ListRow title="Remove this class" danger onclick={remove} data-testid="commitment-remove" />
		</div>
	</div>
{/if}

<style>
	/* The name, then its rows 20 px under it. */
	.class {
		display: grid;
		gap: var(--space-5);
	}

	.rows {
		display: grid;
	}
</style>
