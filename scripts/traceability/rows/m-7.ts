/** M7, advanced coaching: its numbered acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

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
		],
		gap: {
			why: 'The domain rules cover all three §5 examples (S2, S3, S4), but the mock provider runs only S2, heavy squats before hard Muay Thai, on the periodisation-week fixture. No MockProvider turn evaluates, repairs or explains high-volume legs before a long run (S3) or intervals after a very demanding day (S4).',
			closes:
				'Scripted turns in tests/integration/coach/tools-periodisation.test.ts on an S3 week and an S4 week, each proposing the engine’s repair and explaining the finding.',
			who: 'agent'
		}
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
			{
				kind: 'e2e',
				file: 'e2e/program-journey.serial.e2e.ts',
				title:
					'blank 1RMs: onboarding, a week-1 baseline program built from Today, a move and a one-off swap, all in History and persisted'
			},
			{
				kind: 'e2e',
				file: 'e2e/train-findings.serial.e2e.ts',
				title:
					'the week’s line opens the one heads-up on the moved session and Tuesday’s, matching the evaluation in SQL'
			}
		],
		gap: {
			why: 'No Playwright journey runs several disciplines from onboarding to a rule-respecting program, its warnings, a priority change, a re-plan proposal, Accept and a new version. e2e/journeys.ts lists ‘§19: multiple concurrent disciplines’ as pending (journey-concurrent-disciplines); the M7 plan’s m7/57 was never built or queued. The parts that exist (program-journey, train-findings) are not journeys, so only the scheduled CI run runs them, never a pull request.',
			closes:
				'e2e/journey-concurrent-disciplines.serial.e2e.ts (m7/57), on an iPhone and in a desktop window, mapped in e2e/journeys.ts so the pull-request journeys run it.',
			who: 'agent'
		}
	}
];
