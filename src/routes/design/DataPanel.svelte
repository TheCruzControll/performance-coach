<!-- /design: data and status primitives (loaded when its tab opens). -->
<script lang="ts">
	import Badge from '#lib/ui/components/Badge.svelte';
	import Chip from '#lib/ui/components/Chip.svelte';
	import ListRow from '#lib/ui/components/ListRow.svelte';
	import SegmentedControl from '#lib/ui/components/SegmentedControl.svelte';
	import Section from '#lib/ui/components/Section.svelte';
	import Stat from '#lib/ui/components/Stat.svelte';

	let range = $state('4w');
</script>

<div class="grid">
	<p class="note">
		Legacy in v2: v2 has no cards, chips, segmented controls or stat tiles. They keep their padding
		until each screen row removes them.
	</p>
	<Section title="Stat">
		<div class="stats">
			<Stat label="Est. 1RM" value="182.5" unit="kg" caption="Back squat" />
			<Stat label="Sessions" caption="this week" />
			<Stat label="Volume" value="12.4" unit="t" caption="per week" />
		</div>
		<div class="stats">
			<Stat
				level={2}
				label="LCP"
				value="908"
				unit="ms"
				rating={{ tone: 'positive', label: 'Good' }}
			/>
			<Stat
				level={2}
				label="INP"
				value="240"
				unit="ms"
				rating={{ tone: 'warning', label: 'Needs work' }}
			/>
			<Stat level={2} label="CLS" value="0.31" rating={{ tone: 'danger', label: 'Poor' }} />
		</div>
	</Section>
	<Section title="Badge & chip">
		<div class="inline">
			<Badge>Soon</Badge>
			<Badge tone="accent" icon="target">First step</Badge>
			<Badge tone="positive" icon="check">Logged</Badge>
			<Badge tone="warning">Deload</Badge>
			<Badge tone="danger" icon="alert">Missed</Badge>
		</div>
		<ul class="inline chips">
			<Chip as="li" tone="strength">Strength</Chip>
			<Chip as="li" tone="running">Running</Chip>
			<Chip as="li" tone="combat">Muay Thai</Chip>
			<Chip as="li">Barbell</Chip>
		</ul>
	</Section>
	<Section title="Segmented control">
		<SegmentedControl
			label="Range"
			bind:value={range}
			options={[
				{ value: '4w', label: '4 weeks' },
				{ value: '12w', label: '12 weeks' },
				{ value: '1y', label: '1 year' }
			]}
		/>
	</Section>
	<Section title="List row">
		<h3 class="group">Training</h3>
		<ul class="list">
			<li><ListRow title="Exercise library" onclick={() => {}} /></li>
			<li>
				<ListRow title="Plate calculator" subtitle="Exact loading in kg or lb" onclick={() => {}} />
			</li>
			<li><ListRow title="Units" value="kg, km" onclick={() => {}} /></li>
			<li>
				<ListRow title="Rest timer" subtitle="Arrives with workout logging" disabled>
					{#snippet trailing()}<Badge>Soon</Badge>{/snippet}
				</ListRow>
			</li>
		</ul>
		<h3 class="group">Account</h3>
		<ul class="list">
			<li><ListRow title="Passkeys" aria-current="page" onclick={() => {}} /></li>
			<li><ListRow title="Stay signed in" strong onclick={() => {}} /></li>
			<li><ListRow title="Sign out" danger onclick={() => {}} /></li>
		</ul>
		<h3 class="group">In order</h3>
		<!-- A lead column (onboarding's goals): the empty lead keeps it, so the last line lines up. -->
		<ul class="list in-order">
			<li><ListRow lead="First" title="Squat 120 kg" onclick={() => {}} /></li>
			<li><ListRow lead="Then" title="Half marathon under 1:50" onclick={() => {}} /></li>
			<li>
				<ListRow lead="" title="Add another goal" muted onclick={() => {}}>
					{#snippet trailing()}{/snippet}
				</ListRow>
			</li>
		</ul>
	</Section>
</div>

<style>
	.grid {
		display: grid;
		gap: var(--space-3);
	}

	.inline {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--space-2);
	}

	.stats {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--space-2);
	}

	.chips {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.note {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
	}

	/* A group heading: secondary type in tertiary text, as the v2 lists draw it. */
	.group {
		font: var(--type-secondary);
		color: var(--color-text-tertiary);
		letter-spacing: var(--tracking-normal);
	}

	.list {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* Onboarding's goals: a 60 px lead column. */
	.in-order {
		--row-lead: 3.75rem;
	}
</style>
