<!-- /design: input primitives (loaded when its tab opens, keeping /design's initial JS small). -->
<script lang="ts">
	import { WEEKDAYS, WEEKDAY_INFO, type Weekday } from '#lib/domain/profile/catalog.ts';
	import { formatDuration, parseDuration } from '#lib/domain/units.ts';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import DayPicker from '#lib/ui/components/DayPicker.svelte';
	import NumberField from '#lib/ui/components/NumberField.svelte';
	import NumberStepper from '#lib/ui/components/NumberStepper.svelte';
	import PickRow from '#lib/ui/components/PickRow.svelte';
	import Section from '#lib/ui/components/Section.svelte';
	import SegmentedControl from '#lib/ui/components/SegmentedControl.svelte';
	import SheetRow from '#lib/ui/components/SheetRow.svelte';
	import StepperRow from '#lib/ui/components/StepperRow.svelte';
	import Surface from '#lib/ui/components/Surface.svelte';
	import SwitchRow from '#lib/ui/components/SwitchRow.svelte';
	import TagInput from '#lib/ui/components/TagInput.svelte';
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import TextField from '#lib/ui/components/TextField.svelte';
	import Toggle from '#lib/ui/components/Toggle.svelte';

	let reps = $state(5);
	let rpe = $state(8);
	// A stepper with an error until it fits the three free days.
	let trainingDays = $state(5);
	let range = $state<'4w' | '12w' | '1y'>('12w');

	// Each primitive blank and optional, filled, and with an error that clears once fixed.
	let oneRm = $state<number | null>(null);
	let bodyWeight = $state<number | null>(81.4);
	let rounds = $state<number | null>(5);
	let roundLength = $state<number | null>(3);
	let target = $state<number | null>(400);
	let raceDay = $state('');
	let fightNight = $state('2027-05-09');
	let eventDate = $state('');
	let notes = $state<string | null>(null);
	let limits = $state<string | null>(
		'Left shoulder: no overhead pressing until the physio clears it.'
	);
	let injury = $state<string | null>('');

	// Choices: one, an optional one ("Any" stands for null), several, one card, several cards
	// with an error until one is picked, and days. Values are shown so order and null can be seen.
	let level = $state<'novice' | 'intermediate' | 'advanced' | null>('intermediate');
	let timeOfDay = $state<'morning' | 'evening' | null>(null);
	let disciplines = $state<string[]>(['strength']);
	let gym = $state<'commercial' | 'home' | 'none' | null>('commercial');
	let equipment = $state<string[]>([]);
	let days = $state<Weekday[]>(['tue', 'thu', 'sat']);
	let strengthDays = $state<Weekday[]>(['wed']);

	// A switch with and without a description; a list with suggestions, a limit of three and
	// 60 characters an item; two lists whose error clears once they no longer overlap.
	let unknownMaxes = $state(true);
	let home = $state(false);
	// Switch rows: one on, one off, as Rest and sounds draws them.
	let soundOn = $state(true);
	let vibrationOn = $state(false);
	let avoid = $state(['Overhead press']);
	let likes = $state(['Front squat']);
	let dislikes = $state(['Burpees', 'front squat']);
	const overlap = $derived(
		dislikes.some((d) => likes.some((l) => l.toLowerCase() === d.toLowerCase()))
	);

	// Instrument v2 samples: a text field in each state, the "Changing a number" stepper (and one
	// holding a value off its step, as the planner stores them), and the choice list (a card with
	// hints under the label, one with short hints at the row's end, and the days of the week as
	// several).
	let fieldFilled = $state('Romanian deadlift');
	let fieldHint = $state('');
	let fieldSearch = $state('');
	let setWeight = $state(102.5);
	let setRepetitions = $state(5);
	let longRun = $state(24.5);
	let years = $state<'under-year' | 'few-years' | 'several-years' | 'decade' | null>('few-years');
	let yearsShort = $state<'under-year' | 'few-years' | 'several-years' | 'decade' | null>(null);
	let planDays = $state<Weekday[]>(['mon', 'wed', 'fri']);

	// Rows that open sheets: a pick-one with no answer yet, a pick-several, and a sheet of fields
	// with its answer in words.
	let season = $state<'base' | 'build' | 'peak' | null>(null);
	let restDays = $state<Weekday[]>(['sun']);
	let raceDistance = $state<number | null>(21.1);
	const raceAnswer = $derived(raceDistance == null ? undefined : `${raceDistance} km`);

	// Numbers as rows (onboarding's Running): one answered, one empty, whose stepper starts at a
	// suggestion that is stored only by Use; its seconds shown and typed as m:ss.
	let weekDistance = $state<number | null>(24);
	let easyPace = $state<number | null>(null);
	const pace = (text: string) => parseDuration(text.replace(/[.,\s]/g, ':'));

	// One number a screen asks on its own (onboarding's session length): the xl stepper, its label
	// for assistive tech, the screen's title being the question.
	let sessionLength = $state(60);
</script>

{#snippet readout(testId: string, value: unknown)}
	<p class="readout" data-testid={testId}>value: {JSON.stringify(value)}</p>
{/snippet}

<div class="grid">
	<Surface padding="lg" radius="xl">
		<div class="grid">
			<NumberStepper bind:value={reps} label="Reps" min={0} max={50} />
			<NumberStepper
				bind:value={rpe}
				label="RPE"
				min={6}
				max={10}
				step={0.5}
				hint="Reps in reserve: {10 - rpe}"
			/>
			<NumberStepper
				bind:value={trainingDays}
				label="Training days"
				min={1}
				max={7}
				hint="Tue, Thu and Sat are free."
				error={trainingDays > 3 ? `Only 3 days are free: ${trainingDays} won’t fit` : null}
			/>
		</div>
	</Surface>
	<!-- The compact size's one use: shell.e2e.ts measures its 44 px hit area here. -->
	<SegmentedControl
		label="Range"
		size="sm"
		bind:value={range}
		options={[
			{ value: '4w', label: '4 weeks' },
			{ value: '12w', label: '12 weeks' },
			{ value: '1y', label: '1 year' }
		]}
	/>

	<Section title="Number field">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<NumberField
					label="Back squat 1RM"
					unit="kg"
					bind:value={oneRm}
					optional
					enterkeyhint="next"
					hint="Blank is fine: week one finds it."
				/>
				<div class="pair">
					<NumberField label="Body weight" unit="kg" bind:value={bodyWeight} />
					<NumberField
						label="Target weight"
						unit="kg"
						bind:value={target}
						hint="Where you want to be."
						error={target !== null && (target < 25 || target > 350)
							? 'Between 25 and 350 kg'
							: null}
					/>
				</div>
				<div class="pair">
					<NumberField label="Rounds" integer bind:value={rounds} hint="Whole rounds only." />
					<NumberField label="Round length" unit="min" bind:value={roundLength} />
				</div>
			</div>
		</Surface>
	</Section>

	<Section title="Date field">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<TextField label="Race day" type="date" bind:value={raceDay} optional />
				<TextField label="Fight night" type="date" bind:value={fightNight} />
				<TextField
					label="Event date"
					type="date"
					bind:value={eventDate}
					hint="The plan counts down to it."
					error={eventDate ? null : 'Pick the event date'}
				/>
			</div>
		</Surface>
	</Section>

	<Section title="Text area">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<TextArea
					label="Notes for the coach"
					bind:value={notes}
					optional
					maxlength={300}
					placeholder="Night shifts every other week…"
					hint="Up to 300 characters."
				/>
				<TextArea label="Limitations" bind:value={limits} rows={2} />
				<TextArea
					label="Injury"
					bind:value={injury}
					rows={2}
					hint="What hurts, and since when."
					error={injury?.trim() ? null : 'Say what hurts so the plan can work around it'}
				/>
			</div>
		</Surface>
	</Section>

	<Section title="Choice group">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<ChoiceGroup
					legend="Level"
					bind:value={level}
					options={[
						{ value: 'novice', label: 'Novice' },
						{ value: 'intermediate', label: 'Intermediate' },
						{ value: 'advanced', label: 'Advanced' }
					]}
				/>
				<div class="with-value">
					<ChoiceGroup
						legend="Best time to train"
						hint="Any leaves it to the coach."
						bind:value={() => timeOfDay ?? 'any', (v) => (timeOfDay = v && v !== 'any' ? v : null)}
						options={[
							{ value: 'any', label: 'Any' },
							{ value: 'morning', label: 'Morning' },
							{ value: 'evening', label: 'Evening' }
						]}
					/>
					{@render readout('time-value', timeOfDay)}
				</div>
				<div class="with-value">
					<ChoiceGroup
						legend="Disciplines"
						hint="Pick any that apply."
						multiple
						bind:values={disciplines}
						options={[
							{ value: 'strength', label: 'Strength', tone: 'strength' },
							{ value: 'running', label: 'Running', tone: 'running' },
							{ value: 'muay_thai', label: 'Muay Thai', tone: 'combat' },
							{ value: 'hypertrophy', label: 'Hypertrophy', tone: 'hypertrophy' }
						]}
					/>
					{@render readout('disciplines-value', disciplines)}
				</div>
				<ChoiceGroup
					legend="Where do you train most?"
					variant="card"
					bind:value={gym}
					options={[
						{ value: 'commercial', label: 'Commercial gym', hint: 'Racks, machines, cables' },
						{ value: 'home', label: 'Home or garage gym', hint: 'Your own rack and bar' },
						{ value: 'none', label: 'No gym', hint: 'Bodyweight, bands and the road' }
					]}
				/>
				<ChoiceGroup
					legend="Equipment at home"
					variant="card"
					multiple
					bind:values={equipment}
					error={equipment.length ? null : 'Pick at least one so the plan uses only what you have'}
					options={[
						{ value: 'barbell', label: 'Barbell and rack', hint: 'Squat, bench and deadlift' },
						{ value: 'dumbbells', label: 'Dumbbells', hint: 'A set or an adjustable pair' }
					]}
				/>
			</div>
		</Surface>
	</Section>

	<Section title="Day picker">
		<Surface padding="md" radius="xl">
			<div class="fields">
				<div class="with-value">
					<DayPicker
						legend="Days you can train"
						bind:value={days}
						hint="Tap every day that works."
					/>
					{@render readout('days-value', days)}
				</div>
				<DayPicker
					legend="Strength days"
					bind:value={strengthDays}
					hint="Two or more."
					error={strengthDays.length >= 2 ? null : 'Pick at least two days for strength'}
				/>
			</div>
		</Surface>
	</Section>

	<Section title="Toggle">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<div class="with-value">
					<Toggle
						label="I don’t know my 1RMs"
						description="Week one finds them from how hard the sets feel."
						bind:checked={unknownMaxes}
					/>
					{@render readout('toggle-value', unknownMaxes)}
				</div>
				<Toggle label="I also train at home" bind:checked={home} />
			</div>
		</Surface>
	</Section>

	<Section title="Switch row">
		<Surface padding="lg" radius="xl">
			<div class="rows">
				<SwitchRow
					label="Sound when rest ends"
					bind:checked={soundOn}
					data-testid="switch-row-sound"
				/>
				<SwitchRow
					label="Vibration"
					bind:checked={vibrationOn}
					data-testid="switch-row-vibration"
				/>
			</div>
			{@render readout('switch-row-value', { soundOn, vibrationOn })}
		</Surface>
	</Section>

	<Section title="Tag input">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<div class="with-value">
					<TagInput
						label="Movements to avoid"
						bind:value={avoid}
						max={3}
						maxlength={60}
						placeholder="e.g. Upright row"
						hint="Up to three here, 60 characters each."
						suggestions={['Dips', 'Behind-the-neck press', 'Upright row']}
						data-testid="tags-avoid"
					/>
					{@render readout('tags-value', avoid)}
				</div>
				<TagInput
					label="Exercises you enjoy"
					bind:value={likes}
					placeholder="e.g. Front squat"
					hint="The coach leans on these when there’s a choice."
					data-testid="tags-likes"
				/>
				<TagInput
					label="Exercises you’d rather skip"
					bind:value={dislikes}
					placeholder="e.g. Burpees"
					hint="Swapped for an equivalent."
					error={overlap ? 'Each exercise once: it can’t be liked and skipped' : null}
					data-testid="tags-skip"
				/>
			</div>
		</Surface>
	</Section>

	<Section title="Text field, Instrument v2">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<TextField
					label="Name, empty"
					placeholder="Name, or short name like RDL"
					data-testid="field-empty"
				/>
				<TextField label="Name, filled" bind:value={fieldFilled} />
				<TextField label="Name, with a hint" bind:value={fieldHint} hint="Shown under the field." />
				<TextField label="Name, with an error" error="Give the exercise a name" />
				<TextField label="Name, disabled" value="Set by the plan" disabled />
				<TextField
					label="Search, with an icon"
					type="search"
					placeholder="Search lifts"
					icon="search"
					autocomplete="off"
					enterkeyhint="search"
					bind:value={fieldSearch}
					data-testid="field-search"
				/>
			</div>
		</Surface>
	</Section>

	<Section title="Changing a number">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<NumberStepper bind:value={setWeight} label="Weight" unit="kg" step={2.5} chars={5} />
				<NumberStepper bind:value={setRepetitions} label="Repetitions" min={1} max={50} />
				<div class="with-value">
					<NumberStepper
						bind:value={longRun}
						label="Long run"
						unit="km"
						chars={4}
						hint="Holds 24.5 on whole km steps: shown as 25, kept until you type or step."
					/>
					{@render readout('long-run-value', longRun)}
				</div>
			</div>
		</Surface>
	</Section>

	<Section title="A number on its own">
		<Surface padding="lg" radius="xl">
			<div class="with-value">
				<NumberStepper
					size="xl"
					bind:value={sessionLength}
					label="Session length"
					hideLabel
					unit="minutes"
					min={10}
					max={300}
					step={5}
					bigStep={15}
					data-testid="stepper-xl"
				/>
				{@render readout('session-length-value', sessionLength)}
			</div>
		</Surface>
	</Section>

	<Section title="Choice list, Instrument v2">
		<Surface padding="lg" radius="xl">
			<div class="fields">
				<ChoiceGroup
					legend="How long have you been lifting?"
					variant="card"
					bind:value={years}
					options={[
						{
							value: 'under-year',
							label: 'Under a year',
							hint: 'Still learning the lifts and the rhythm of a week.'
						},
						{
							value: 'few-years',
							label: 'One to three years',
							hint: 'Know the basics, and what a hard set feels like.'
						},
						{
							value: 'several-years',
							label: 'Three to five years',
							hint: 'Plan a block and adjust it when it goes wrong.'
						},
						{
							value: 'decade',
							label: 'Five years or more',
							hint: 'Run your own program and judge it week by week.'
						}
					]}
				/>
				<ChoiceGroup
					legend="Years running, with short hints"
					variant="card"
					hintPlacement="end"
					bind:value={yearsShort}
					options={[
						{ value: 'under-year', label: 'Under a year', hint: 'Just starting out' },
						{ value: 'few-years', label: 'One to three years', hint: 'A season or two' },
						{ value: 'several-years', label: 'Three to five years', hint: 'Several years' },
						{ value: 'decade', label: 'Five years or more', hint: 'A decade' }
					]}
				/>
				<ChoiceGroup
					legend="Days in the plan"
					variant="card"
					multiple
					bind:values={planDays}
					options={WEEKDAYS.map((day) => ({ value: day, label: WEEKDAY_INFO[day].label }))}
				/>
			</div>
		</Surface>
	</Section>

	<Section title="Rows that open sheets">
		<Surface padding="lg" radius="xl">
			<div class="rows">
				<PickRow
					label="Part of the season"
					description="A pick closes the sheet."
					bind:value={season}
					options={[
						{ value: 'base', label: 'Base', hint: 'Volume first' },
						{ value: 'build', label: 'Build', hint: 'Harder weeks' },
						{ value: 'peak', label: 'Peak', hint: 'Sharpen up' }
					]}
				/>
				<PickRow
					label="Rest days"
					multiple
					bind:values={restDays}
					options={WEEKDAYS.map((day) => ({ value: day, label: WEEKDAY_INFO[day].label }))}
				/>
				<SheetRow label="Next race" value={raceAnswer}>
					<NumberField label="Distance" unit="km" bind:value={raceDistance} optional />
				</SheetRow>
			</div>
		</Surface>
	</Section>

	<Section title="Rows that open a number">
		<Surface padding="lg" radius="xl">
			<div class="rows">
				<StepperRow
					label="In a week"
					question="How far in a week?"
					bind:value={weekDistance}
					start={20}
					max={500}
					unit="km"
					data-testid="stepper-row-distance"
				/>
				<StepperRow
					label="Easy pace"
					question="Your easy pace?"
					bind:value={easyPace}
					start={360}
					min={120}
					max={1500}
					step={5}
					unit="a km"
					format={formatDuration}
					parse={pace}
					data-testid="stepper-row-pace"
				/>
			</div>
			{@render readout('stepper-row-value', { weekDistance, easyPace })}
		</Surface>
	</Section>
</div>

<style>
	.grid {
		display: grid;
		gap: var(--space-3);
	}

	.fields {
		display: grid;
		gap: var(--space-5);
	}

	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-3);
		align-items: start;
	}

	.rows {
		display: grid;
	}

	.with-value {
		display: grid;
		gap: var(--space-2);
	}

	.readout {
		font-size: var(--text-xs);
		color: var(--color-text-tertiary);
		overflow-wrap: anywhere;
	}
</style>
