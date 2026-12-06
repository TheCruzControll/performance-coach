<!--
  @component
  Onboarding's equipment step (Paper, 2 · First run, "Where", "Kit"; the v2/05 spec §4.6): two
  questions, shown one at a time by the frame (`question`). Where is a pick-one list of the five gym
  types, each with its hint at the row's end. Kit is the whole tick list, opened with the gym type's
  usual kit ticked while nothing is ticked yet (kit.ts, spec Q10), then "What you have at home",
  which opens the same tick list as a sub-screen, and "Anything else?", a sheet holding Profile's
  notes field. The draft and schema are Profile's (bodies.ts), so the step stores what Profile →
  Equipment stores, and Profile edits what it entered.
-->
<script lang="ts">
	import { untrack } from 'svelte';
	import {
		EQUIPMENT,
		EQUIPMENT_LABEL,
		GYM_TYPES,
		GYM_TYPE_INFO,
		type GymType
	} from '#lib/domain/profile/catalog.ts';
	import type { EquipmentInput } from '#lib/domain/profile/schemas.ts';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import SheetRow from '#lib/ui/components/SheetRow.svelte';
	import TextArea from '#lib/ui/components/TextArea.svelte';
	import type { EditorProps } from '#lib/ui/profile/editors.ts';
	import { kitValue } from '#lib/ui/profile/equipment.ts';
	import { useSubScreens } from '#lib/ui/profile/subscreens.svelte.ts';
	import { kitOnOpen, noteWords } from '../../kit';

	let { value = $bindable(), errors = {}, question }: EditorProps<EquipmentInput> = $props();

	const id = $props.id();
	const places = GYM_TYPES.map((g) => ({
		value: g,
		label: GYM_TYPE_INFO[g].label,
		hint: GYM_TYPE_INFO[g].hint
	}));
	const kit = EQUIPMENT.map((e) => ({ value: e, label: EQUIPMENT_LABEL[e] }));
	const HOME = 'home-kit';

	/** The host's sub-screens: none where a body is rendered alone (a test). */
	const subs = useSubScreens();
	const homeOpen = $derived(subs?.top?.id === HOME);

	/** A list's error: about the list, or the first about one of its items ("equipment.3"). */
	const listError = (field: 'equipment' | 'homeEquipment') =>
		errors[field] ?? Object.entries(errors).find(([key]) => key.startsWith(`${field}.`))?.[1];
	const homeError = $derived(listError('homeEquipment'));

	/** The gym type whose usual kit this step ticked, once it has. */
	let ticked: GymType | null = null;

	// Kit opens with the gym type's usual kit ticked while nothing is ticked yet, so its lede is
	// true; before it draws, so the list never shows empty first.
	$effect.pre(() => {
		if (question !== 'kit') return;
		untrack(() => {
			const usual = kitOnOpen(value.equipment, value.gymType, ticked);
			if (!usual) return;
			value.equipment = usual;
			ticked = value.gymType;
		});
	});

	function openHome() {
		subs?.open({
			id: HOME,
			title: 'What you have at home',
			back: 'What’s there',
			lede: 'For days you can’t get to the gym.'
		});
	}
</script>

{#if homeOpen}
	<ChoiceGroup
		legend="At home"
		hideLegend
		variant="card"
		multiple
		options={kit}
		bind:values={value.homeEquipment}
		error={homeError}
		data-testid="home-kit"
	/>
{:else if question === 'kit'}
	<div class="kit">
		<ChoiceGroup
			legend="What’s there?"
			hideLegend
			variant="card"
			multiple
			options={kit}
			bind:values={value.equipment}
			error={listError('equipment')}
			data-testid="kit"
		/>
		<div class="rows">
			<ListRow
				title="What you have at home"
				value={kitValue(value.homeEquipment)}
				onclick={openHome}
				aria-invalid={homeError ? 'true' : undefined}
				aria-describedby={homeError ? `${id}-home-error` : undefined}
				data-opens={HOME}
				data-testid="home-kit-row"
			/>
			{#if homeError}
				<p class="error" id="{id}-home-error">{homeError}</p>
			{/if}
			<SheetRow
				label="Anything else?"
				value={noteWords(value.notes)}
				error={errors.notes}
				data-testid="equipment-notes"
			>
				<TextArea
					label="Anything else?"
					bind:value={() => value.notes ?? '', (notes) => (value.notes = notes || null)}
					error={errors.notes}
					optional
					rows={2}
					placeholder="The rack only goes to 140 kg"
					maxlength={300}
				/>
			</SheetRow>
		</div>
	</div>
{:else}
	<ChoiceGroup
		legend="Where do you train?"
		hideLegend
		variant="card"
		hintPlacement="end"
		options={places}
		bind:value={value.gymType}
		error={errors.gymType}
		data-testid="gym-type"
	/>
{/if}

<style>
	/* The tick list, then its two rows 24 px under it (derived: Paper draws a short list). */
	.kit {
		display: grid;
		gap: var(--space-6);
	}

	.rows {
		display: grid;
	}

	.error {
		margin-top: var(--space-1);
		font: var(--type-caption);
		color: var(--color-danger);
	}
</style>
