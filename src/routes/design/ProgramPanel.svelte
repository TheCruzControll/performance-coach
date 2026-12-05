<!--
  /design: the program display components (loaded when its tab opens), on one fixture week of a
  hybrid plan, Wednesday 4 November 2026 being today: Train's week as lines (Paper's week, v2/07),
  every session state, a card whose link is navigating (pending), prescriptions in describe.ts's
  words, the Move sheet's body with the days left this week and with none left, a `beside` choice
  list of every weekday, Adjust's body on a long run, and the plan sheet's season (m7/39) loaded
  and streaming.
-->
<script lang="ts">
	import { addDays, type IsoDate } from '#lib/domain/calendar.ts';
	import { WEEKDAYS } from '#lib/domain/profile/catalog.ts';
	import {
		describePrescription,
		describeSegments,
		type RunSegment,
		type SetPrescription
	} from '#lib/domain/training/index.ts';
	import type { Phase } from '#lib/domain/training/vocabulary.ts';
	import Button from '#lib/ui/components/Button.svelte';
	import ChoiceGroup from '#lib/ui/components/ChoiceGroup.svelte';
	import Section from '#lib/ui/components/Section.svelte';
	import Surface from '#lib/ui/components/Surface.svelte';
	import AdjustSheet from '#lib/ui/program/AdjustSheet.svelte';
	import { adjustTitle } from '#lib/ui/program/adjust-fields.ts';
	import BlockTimeline from '#lib/ui/program/BlockTimeline.svelte';
	import ChangeSheet, {
		type ChangeTarget,
		type MenuStep
	} from '#lib/ui/program/ChangeSheet.svelte';
	import { NO_DAY_LEFT, type EditSheetExports } from '#lib/ui/program/EditSheetHost.svelte';
	import MoveSheet from '#lib/ui/program/MoveSheet.svelte';
	import PrescriptionLines from '#lib/ui/program/PrescriptionLines.svelte';
	import SessionCard from '#lib/ui/program/SessionCard.svelte';
	import { seasonView, type SeasonRoad } from '#lib/ui/program/season.ts';
	import {
		adjustValues,
		exerciseWords,
		moveOption,
		type ChangeWords,
		type SessionExerciseView,
		type SwapOptions
	} from '#lib/ui/program/session-words.ts';
	import { timelineView } from '#lib/ui/program/timeline.ts';
	import WeekLines from '#lib/ui/program/WeekLines.svelte';
	import { weekLines, type LineDay } from '#lib/ui/program/week-lines.ts';
	import WeekStrip from '#lib/ui/program/WeekStrip.svelte';
	import {
		cardView,
		stripDay,
		type CardSession,
		type CardView,
		type StripDay
	} from '#lib/ui/program/words.ts';

	const MONDAY = '2026-11-02';
	const TODAY = '2026-11-04';

	/** A session on day `day` of the week (0 is Monday). */
	const session = (
		day: number,
		title: string,
		type: CardSession['type'],
		estMinutes: number,
		intensity: CardSession['intensity'],
		timeOfDay: CardSession['timeOfDay'],
		status: CardSession['status'] = 'planned',
		movedFrom: IsoDate | null = null
	): CardSession & { date: IsoDate } => ({
		date: addDays(MONDAY, day),
		title,
		type,
		customDiscipline: null,
		estMinutes,
		intensity,
		timeOfDay,
		status,
		movedFrom
	});

	const SESSIONS = {
		lower: session(0, 'Lower body strength', 'strength', 60, 'hard', 'morning', 'completed'),
		intervals: session(1, 'Intervals', 'interval_run', 45, 'hard', 'morning', 'skipped'),
		thai: session(1, 'Muay Thai class', 'muay_thai', 90, 'hard', 'evening', 'completed'),
		upper: session(2, 'Upper body strength', 'strength', 55, 'moderate', 'morning'),
		mobility: session(2, 'Mobility', 'mobility', 20, 'easy', null, 'moved', MONDAY),
		easy: session(3, 'Easy run', 'easy_run', 30, 'easy', 'morning'),
		thursdayThai: session(3, 'Muay Thai class', 'muay_thai', 90, 'hard', 'evening'),
		long: session(5, 'Long run', 'long_run', 75, 'moderate', 'varies')
	};

	const WEEK: StripDay[] = WEEKDAYS.map((weekday, i) => {
		const date = addDays(MONDAY, i);
		return { date, weekday, sessions: Object.values(SESSIONS).filter((s) => s.date === date) };
	});

	/** In words, as a screen's load composes them. */
	const STRIP = WEEK.map((day) => stripDay(day, TODAY));
	const CARDS = Object.fromEntries(
		Object.entries(SESSIONS).map(([key, s]) => [key, cardView(s)])
	) as Record<keyof typeof SESSIONS, CardView>;

	/** Week findings as Train's load words them (services/periodisation/evaluate.ts). */
	const LEGS =
		'Heavy squats, hinges or a high-volume leg day tire the legs for a day or more: hard Muay Thai on tired legs risks injury, and a long run on them is slower and harder to recover from.';
	const NOTES = [
		{
			card: 'thursdayThai',
			tone: 'caution',
			text: 'Heads-up · Heavy lower body the day before hard Muay Thai · After Lower body strength the day before',
			why: `${LEGS} You moved Lower body strength here from Friday.`
		},
		{
			card: 'long',
			tone: 'neutral',
			text: 'Trade-off, explained · Heavy lower body the day before a long run · After Lower body strength the day before',
			why: `${LEGS} Your marathon ranks ahead of your strength goal, so the long run keeps its day.`,
			// Why this day, as Train's load words it (m7/14, train/cards.server.ts whyWords).
			reasons: {
				title: 'Why Saturday?',
				lines: [
					'Priority trade-off (Programming rules, version 1): Your marathon ranks ahead of your strength goal, so the long run keeps its day.',
					'Session placed (Programming rules, version 1): Long run goes on Saturday: your longest free morning.'
				]
			}
		}
	] as const;

	let selected = $state<IsoDate | null>(TODAY);

	/** Wednesday's Upper body moving: the days after today, each with what is planned there. */
	const MOVE_TO = [3, 4, 5, 6].map((day) => {
		const date = addDays(MONDAY, day);
		const titles = Object.values(SESSIONS)
			.filter((s) => s.date === date)
			.map((s) => s.title);
		return moveOption({ date, planned: titles.join(' · ') || 'Rest day' });
	});
	const MOVING = '00000000-0000-4000-8000-000000000041';

	/**
	 * A `beside` list of every weekday, as Move words each day: Wednesday, the widest label once
	 * picked (600), is picked, so its hint shows where the others' are.
	 */
	const EVERY_DAY = WEEKDAYS.map((_, i) => {
		const date = addDays(MONDAY, i);
		const titles = Object.values(SESSIONS)
			.filter((s) => s.date === date)
			.map((s) => s.title);
		const day = moveOption({ date, planned: titles.join(' · ') || 'Rest day' });
		return { value: day.date, label: day.day, hint: day.hint };
	});
	let everyDay = $state<IsoDate | null>(addDays(MONDAY, 2));

	const set = (over: Partial<SetPrescription>): SetPrescription => ({
		role: 'working',
		sets: 3,
		repsMin: 5,
		repsMax: 5,
		seconds: null,
		metres: null,
		targetRpe: null,
		loadKind: 'rpe_based',
		loadValue: null,
		loadUnit: null,
		loadBasis: null,
		reference1rm: null,
		reference1rmUnit: null,
		restSeconds: 120,
		tempo: null,
		notes: null,
		...over
	});
	const words = (sets: SetPrescription[]) =>
		sets.map((p) => describePrescription(p, { unit: 'kg', oneRepMaxKg: null }));

	// Week 1: a baseline top set, then back-off sets from the estimate it gives (none yet).
	const SQUAT_SETS = [
		set({ role: 'top', sets: 1, targetRpe: 7, restSeconds: 180 }),
		set({ role: 'back_off', loadKind: 'from_e1rm', loadValue: 0.75 })
	];
	const SQUAT = words(SQUAT_SETS);
	const BENCH_SETS = [
		set({
			targetRpe: 7,
			loadKind: 'percent_1rm',
			loadValue: 0.7,
			loadBasis: 'measured',
			reference1rm: 100,
			reference1rmUnit: 'kg'
		}),
		set({ repsMin: 8, repsMax: 12, targetRpe: 8, restSeconds: 90, tempo: '3010' })
	];
	const BENCH = words(BENCH_SETS);

	const segment = (over: Partial<RunSegment>): RunSegment => ({
		kind: 'easy',
		repeatGroup: null,
		repeats: null,
		distanceMetres: null,
		durationSeconds: null,
		paceMinSecondsPerKm: null,
		paceMaxSecondsPerKm: null,
		hrZone: null,
		targetRpe: null,
		...over
	});
	/**
	 * Adjust's body (v2/08b2; Paper, 4 · Train "Shorter or easier"): Saturday's long run, one part,
	 * so the sheet opens on Distance, its stepper, with its paces and effort as three rows.
	 */
	const LONG_RUN = adjustValues(
		{
			kind: 'run',
			segments: [
				segment({
					distanceMetres: 8000,
					paceMinSecondsPerKm: 350,
					paceMaxSecondsPerKm: 370,
					targetRpe: 3
				})
			]
		},
		{ distanceUnit: 'km' }
	);
	let adjustBody = $state<EditSheetExports>();

	const INTERVALS = describeSegments(
		[
			segment({ kind: 'warm_up', durationSeconds: 600, hrZone: 2 }),
			segment({
				kind: 'interval',
				repeatGroup: 1,
				repeats: 6,
				distanceMetres: 400,
				paceMinSecondsPerKm: 225,
				paceMaxSecondsPerKm: 240,
				targetRpe: 8
			}),
			segment({ kind: 'recovery', repeatGroup: 1, repeats: 6, durationSeconds: 90, targetRpe: 3 }),
			segment({ kind: 'cool_down', durationSeconds: 600, hrZone: 1 })
		],
		{ distanceUnit: 'km' }
	);

	/** A fight camp, its recovery and a marathon in outline (the road as Train's load reads it). */
	const FIGHT = '00000000-0000-4000-8000-000000000051';
	const RUN = '00000000-0000-4000-8000-000000000052';
	const road = (phase: Phase, label: string, from: number, weeks: number, outline = true) => ({
		phase,
		label,
		name: label,
		startsOn: addDays(MONDAY, 7 * from),
		endsOn: addDays(MONDAY, 7 * (from + weeks) - 1),
		outline,
		goalRefs: [FIGHT, RUN],
		weeks: outline
			? []
			: Array.from({ length: weeks }, (_, i) => ({
					startsOn: addDays(MONDAY, 7 * (from + i)),
					kind: i === 2 ? 'deload' : 'accumulation'
				})),
		modesNote: null,
		goals: [
			{ title: 'Muay Thai fight', mode: from === 0 ? 'primary' : 'secondary' },
			{ title: 'Marathon', mode: from === 0 ? 'secondary' : 'primary' },
			{ title: 'Build muscle', mode: 'maintenance' }
		] as SeasonRoad['blocks'][number]['goals']
	});
	const ROAD = {
		blocks: [
			road('fight_camp', 'Fight camp', 0, 4, false),
			road('recovery', 'Recovery', 4, 1),
			road('marathon_build', 'Marathon build', 5, 8),
			road('marathon_taper', 'Marathon taper', 13, 2)
		],
		events: [
			{ goalTitle: 'Muay Thai fight', date: addDays(MONDAY, 26) },
			{ goalTitle: 'Marathon', date: addDays(MONDAY, 104) }
		],
		markers: [{ week: addDays(MONDAY, 91), kind: 'taper' }]
	};
	const GOALS = ROAD.events.map((e, i) => ({
		id: [FIGHT, RUN][i]!,
		title: e.goalTitle,
		eventDate: e.date,
		status: 'active' as const
	}));
	const PLAN = timelineView(
		{ startsOn: MONDAY, blocks: ROAD.blocks },
		{ today: TODAY, goals: GOALS }
	);
	const SEASON = seasonView(ROAD, TODAY);

	/** Paper's week (4 · Train, "The week"): Monday 16 November 2026, Saturday 21 being today. */
	const PAPER_WEEK: LineDay[] = (
		[
			['Lower body', 'completed', 60],
			['Intervals', 'completed', 45],
			['Full body', 'completed', 60],
			['Muay Thai class', 'completed', 90],
			null,
			['Long run', 'planned', 45],
			['Upper body', 'planned', 50]
		] as const
	).map((s, i) => ({
		date: addDays('2026-11-16', i),
		weekday: WEEKDAYS[i]!,
		sessions: s
			? [
					{
						lineage: s[0].toLowerCase().replace(/ /g, '-'),
						title: s[0],
						status: s[1],
						estMinutes: s[2]
					}
				]
			: []
	}));
	const LINES = weekLines(PAPER_WEEK, '2026-11-21');

	/** Change's menu (v2/08a2): Thursday's strength session as one that can change, with what Adjust steps and what Swap offers. */
	const CHANGE_EXERCISES: SessionExerciseView[] = [
		{ lineage: 'fixture-squat', name: 'Back squat', sets: SQUAT_SETS },
		{ lineage: 'fixture-bench', name: 'Bench press', sets: BENCH_SETS }
	].map(({ lineage, name, sets }) => ({
		label: null,
		name,
		instructions: null,
		notes: null,
		sets: words(sets),
		lineage,
		swapped: null,
		...exerciseWords(
			{ sets, instructions: null, notes: null },
			{ unit: 'kg', oneRepMaxKg: null, baseline: false }
		)
	}));
	const CHANGE: ChangeTarget = {
		lineage: 'fixture-full-body',
		title: 'Full body',
		when: 'Thursday · Morning · two exercises · about 60 min',
		edits: { version: 1, locked: null, moveTo: MOVE_TO },
		adjust: adjustValues(
			{
				kind: 'strength',
				exercises: [
					{ lineage: 'fixture-squat', sets: SQUAT_SETS },
					{ lineage: 'fixture-bench', sets: BENCH_SETS }
				]
			},
			{ distanceUnit: 'km' }
		),
		change: {
			title: 'Change Thursday’s session',
			noun: 'session',
			moveTitle: 'Move the session to',
			skipTitle: 'Skip Thursday’s session',
			noDayLeft:
				'The other days have passed or are full. If you can’t train on Thursday, skip it instead.',
			askHref: '/coach'
		} satisfies ChangeWords,
		exercises: CHANGE_EXERCISES,
		swaps: Promise.resolve<SwapOptions>({
			'fixture-bench': {
				alternatives: [
					{
						id: 'fixture-dumbbell-bench',
						name: 'Dumbbell bench press',
						reason: 'The same press, with each arm on its own.'
					}
				],
				blocked: null
			}
		})
	};

	let menu = $state(false);
	let menuStep = $state<MenuStep>('change');
	let menuAbout = $state<string | null>(null);

	/** Opened as a session's Change opens it: at its first step, its button focused for the return. */
	function openMenu(event: MouseEvent) {
		(event.currentTarget as HTMLElement).focus({ preventScroll: true });
		menuStep = 'change';
		menuAbout = null;
		menu = true;
	}
</script>

<div class="grid">
	<Section title="Week lines">
		<WeekLines lines={LINES} label="Week 3" href={(lineage) => `#${lineage}`} />
	</Section>

	<Section title="Week strip">
		<WeekStrip days={STRIP} today={TODAY} bind:selected label="Week 1" data-testid="week-strip" />
		<p class="readout" data-testid="week-value">selected: {selected}</p>
	</Section>

	<Section title="Session card">
		<SessionCard session={CARDS.upper} href="#upper" baseline data-testid="card-baseline" />
		<SessionCard session={CARDS.easy} href="#easy" pending data-testid="card-pending" />
		<SessionCard session={CARDS.lower} href="#lower" data-testid="card-done" />
		<SessionCard session={CARDS.intervals} href="#intervals" data-testid="card-skipped" />
		<SessionCard session={CARDS.mobility} href="#mobility" data-testid="card-moved" />
		<!-- Read-only, as an older version shows it: no link. -->
		<SessionCard session={CARDS.thursdayThai} data-testid="card-read-only" />
		<!-- A week finding under its card, as Train renders it (m7/04, train/+page.svelte, where
		     its markup and CSS live so Today and History load none of it): caution, then neutral. -->
		{#each NOTES as note (note.card)}
			<SessionCard
				session={CARDS[note.card]}
				href={note.tone === 'caution' ? '#thai' : undefined}
				data-testid={note.tone === 'caution' ? 'card-note' : 'card-note-tradeoff'}
			/>
			<details class="note" data-tone={note.tone}>
				<summary>{note.text}</summary>
				<p>{note.why}</p>
			</details>
			{#if 'reasons' in note}
				<details class="why" data-testid="card-why">
					<summary>{note.reasons.title}</summary>
					<ul>
						{#each note.reasons.lines as line (line)}<li>{line}</li>{/each}
					</ul>
				</details>
			{/if}
		{/each}
	</Section>

	<!-- The Move sheet's body under its title, as EditSheetHost shows it (v2/08b1): the days as a
	     choice list with what is on each beside the day, and with none left, Skip instead. -->
	<Section title="Move sheet">
		<Surface padding="md" data-testid="move-days-fixture">
			<h3 class="sheet-title">{CHANGE.change?.moveTitle}</h3>
			<MoveSheet
				lineage={MOVING}
				version={1}
				targets={MOVE_TO}
				noDayLeft={CHANGE.change?.noDayLeft ?? ''}
			/>
		</Surface>
		<Surface padding="md" data-testid="move-empty-fixture">
			<h3 class="sheet-title">{NO_DAY_LEFT}</h3>
			<MoveSheet
				lineage={MOVING}
				version={1}
				targets={[]}
				noDayLeft={CHANGE.change?.noDayLeft ?? ''}
			/>
		</Surface>
		<Surface padding="md" data-testid="beside-fixture">
			<ChoiceGroup
				legend="Every weekday"
				hideLegend
				variant="card"
				hintPlacement="beside"
				options={EVERY_DAY}
				bind:value={everyDay}
			/>
		</Surface>
	</Section>

	<!-- Adjust's body under its title, as EditSheetHost shows it (v2/08b2): one stepper, the other
	     fields a row away; tapping a row makes it the stepper, and the title its question. Its
	     button is the host's, so nothing here posts. -->
	<Section title="Adjust sheet">
		<Surface padding="md" data-testid="adjust-fixture">
			<h3 class="sheet-title">{adjustBody?.title?.() ?? adjustTitle(LONG_RUN, 'Long run')}</h3>
			<AdjustSheet
				bind:this={adjustBody}
				sessionLineage={MOVING}
				version={1}
				values={LONG_RUN}
				name="Long run"
			/>
		</Surface>
	</Section>

	<Section title="Season timeline">
		<Surface padding="md" data-testid="season-fixture">
			<BlockTimeline blocks={PLAN} weekHref={(n) => `#week-${n}`} season={SEASON} lanes={3} />
		</Surface>
		<!-- Streaming: M3's timeline, aria-busy, the lanes' room held. -->
		<Surface padding="md" data-testid="season-pending-fixture">
			<BlockTimeline blocks={PLAN} season={null} lanes={3} />
		</Surface>
	</Section>

	<Section title="Change menu">
		<Surface padding="md">
			<Button variant="secondary" onclick={openMenu} data-testid="change-fixture">Change</Button>
		</Surface>
	</Section>

	<Section title="Prescription lines">
		<Surface padding="md">
			<h3 class="exercise">Back squat</h3>
			<PrescriptionLines label="Back squat" sets={SQUAT} />
		</Surface>
		<Surface padding="md">
			<h3 class="exercise">Bench press</h3>
			<PrescriptionLines label="Bench press" sets={BENCH} />
		</Surface>
		<Surface padding="md">
			<h3 class="exercise">Intervals</h3>
			<PrescriptionLines label="Intervals" steps={INTERVALS} />
		</Surface>
	</Section>
</div>

<!-- Change's menu opens over the panel, as it does over a session. Always mounted (closed, it draws
     nothing), so closing it hands the focus back to its button. A specimen: /design has no edit
     actions to post to, so its edit rows open nothing. -->
<ChangeSheet
	bind:open={menu}
	bind:step={menuStep}
	bind:about={menuAbout}
	session={CHANGE}
	specimen
/>

<style>
	/* Train's note and why (train/+page.svelte), copied for the reference: keep them in step. */
	.note,
	.why {
		margin-top: calc(var(--space-2) * -1);
		font-size: var(--text-sm);
		color: var(--color-text-secondary);
	}

	.note summary,
	.why summary {
		display: flex;
		align-items: baseline;
		gap: var(--space-2);
		min-height: var(--touch-target);
		padding: var(--space-3) var(--space-4);
		list-style: none;
	}

	.note summary::-webkit-details-marker,
	.why summary::-webkit-details-marker {
		display: none;
	}

	.note summary::before {
		content: '';
		flex: none;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 50%;
		box-shadow: inset 0 0 0 1.5px;
	}

	.note[data-tone='caution'] summary::before {
		background: var(--color-warning);
	}

	@media (hover: hover) and (pointer: fine) {
		:is(.note, .why) summary:hover {
			color: var(--color-text);
			cursor: pointer;
		}
	}

	.note p,
	.why ul {
		padding: 0 var(--space-4);
	}

	.why ul {
		display: grid;
		gap: var(--space-2);
		padding-bottom: var(--space-3);
		list-style: none;
	}

	.grid {
		display: grid;
		gap: var(--space-6);
	}

	.readout {
		font-size: var(--text-xs);
		color: var(--color-text-tertiary);
	}

	.exercise {
		font-size: var(--text-base);
		font-weight: var(--weight-semibold);
	}

	/* A sheet's title over its body (BottomSheet's 26/32), 16 px above the body. */
	.sheet-title {
		padding-bottom: var(--space-4);
		font: var(--type-sheet-title);
		letter-spacing: var(--tracking-tight);
	}
</style>
