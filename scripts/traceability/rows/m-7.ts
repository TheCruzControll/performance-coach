/** M7, advanced coaching: its numbered acceptance criteria. */
import type { Context, Requirement } from '../types.ts';
import { SEASON, SEASON_DESKTOP, SEASON_JOURNEY_GAP, STORY } from './season.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M7.1',
		quote: 'Scenario tests (mock provider + domain rules) for the PRD §5 conflict examples.',
		surface: 'coach',
		meets: [
			'src/lib/server/agent/tools/periodisation.ts',
			'src/lib/server/agent/provider/mock.ts',
			'src/lib/domain/programming/evaluate/week.ts',
			'src/lib/domain/programming/schedule/repair.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'the week-repair script proposes the engine’s repair exactly as computed, with three model calls and no draft'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'S3: answers ‘Does next week clash?’ with legs the day before the long run as a grounded fact citing both sessions, and offers the engine’s fix'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'S3: the week-repair script proposes the engine’s repair of legs before the long run exactly as computed, and accepted it clears next week'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'S4: answers ‘Does next week clash?’ with intervals the day after a very demanding day as a grounded fact citing both sessions, and offers the engine’s fix'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'S4: the week-repair script proposes the engine’s repair of intervals after the sparring exactly as computed, and accepted it clears next week'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/evaluate/week.test.ts',
				title:
					'squat_before_sparring gives one avoid finding, naming Monday and Tuesday, with its why'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/evaluate/week.test.ts',
				title: 'legs_before_long_run and intervals_after_demanding give theirs'
			}
		]
	},
	{
		id: 'M7.2',
		quote: 'Multiple concurrent disciplines journey in Playwright.',
		surface: 'screen',
		meets: [
			'src/routes/(app)/train/+page.svelte',
			'src/routes/(app)/profile/[section]',
			'src/lib/ui/profile/ReplanNotice.svelte'
		],
		proof: [
			// The season, on an iPhone and in a desktop window, from a reset owner. Act 1: onboarding
			// with a fight, a marathon and a strength goal around a class on Tuesday and Thursday; the
			// plan breaks no avoid rule in any week, every week holds the three disciplines (fight
			// week's strength as the fight camp's rule leaves it), and Train's week line and note show
			// the findings the judge reads. Act 4: strength moved up on Profile → Goals, the re-plan
			// notice, a proposal that changes weeks 2 to 6 only, Accept, a new version leaning to
			// strength, the old one viewable and the log untouched. e2e/journeys.ts maps both files to
			// the journey (concurrent-disciplines).
			{ kind: 'e2e', file: SEASON, title: STORY },
			{ kind: 'e2e', file: SEASON_DESKTOP, title: STORY },
			{
				kind: 'e2e',
				file: 'e2e/train-findings.serial.e2e.ts',
				title:
					'the week’s line opens the one heads-up on the moved session and Tuesday’s, matching the evaluation in SQL'
			}
		],
		gap: SEASON_JOURNEY_GAP
	}
];
