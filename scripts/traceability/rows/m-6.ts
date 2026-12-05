/** Milestone M6, analytics and reviews: its acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

const WEEKLY_JOURNEY = 'e2e/journey-weekly-review.serial.e2e.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M6.1',
		quote:
			'Analytics computed by tested domain functions (e1RM trends, volume per muscle, mileage, load).',
		surface: 'system',
		meets: [
			'src/lib/domain/analytics/strength.ts',
			'src/lib/domain/analytics/running.ts',
			'src/lib/domain/analytics/workload.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/analytics/dashboard-strength.test.ts',
				title:
					'gives best e1RMs, tonnage, group hard sets and PRs as SQL and the domain functions do'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/strength.test.ts',
				title: 'gives each session M3’s bestE1rm, with its method and confidence'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/running.test.ts',
				title: 'zero-fills the weeks with no run and counts runs, time and the longest run'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/workload.test.ts',
				title: 'splits each week by group in the chart stack order, and the groups add to the total'
			}
		]
	},
	{
		id: 'M6.2',
		quote:
			'Playwright: weekly review and "generate next week" journeys (iPhone and desktop viewports).',
		surface: 'screen',
		meets: [
			'src/routes/(app)/progress/reviews/[[key]]/WeeklyReview.svelte',
			'src/routes/(app)/progress/reviews/[[key]]/NextWeekCard.svelte'
		],
		proof: [
			{
				kind: 'e2e',
				file: WEEKLY_JOURNEY,
				title:
					'review the week from Today → a half step and one left out → next week in Train, History and the inbox'
			},
			{
				kind: 'e2e',
				file: WEEKLY_JOURNEY,
				title:
					'the passed changes are struck through, the rest are applied, and Train lists only those'
			},
			{
				kind: 'e2e',
				file: 'e2e/review-next-week.serial.e2e.ts',
				title: 'accept all: Train holds bench at the new load, History the version and its why'
			}
		]
	},
	{
		id: 'M6.3',
		quote: 'Charts accessible (text alternatives) and within budgets.',
		surface: 'screen',
		meets: [
			'src/lib/ui/charts/ChartFrame.svelte',
			'src/lib/ui/charts/ChartTable.svelte',
			'scripts/check-budgets.ts'
		],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/progress-strength.serial.e2e.ts',
				title: 'the server renders the figures and the table twins hold the oracle values'
			},
			{
				kind: 'e2e',
				file: 'e2e/progress-general.serial.e2e.ts',
				title: 'axe is clean in both themes; the phone screen is captured, and 320 px fits'
			},
			{
				kind: 'measured',
				file: 'docs/performance.md',
				text: 'Every route passes, and the script ends with "budgets: all within budget".'
			}
		],
		gap: {
			why: 'Text alternatives (a table twin per chart, axe clean in both themes) and the route JS and CSS budgets are proven. The rest of the budget is not: main-thread blocking and Lighthouse for Progress, exercise detail and the reviews were never measured on main (the perf slice m6/59 closed unmerged, and the owner keeps performance out of CI); chart chunk sizes are not recorded; and the /progress overview at "all" has a 192.0 ms median against the 150 ms target, last measured on 33daa812.',
			closes:
				'A recorded perf-project and Lighthouse run on the current head for /progress (each view), /progress/exercises/[id] and the review screens within docs/performance.md’s budgets, and the overview at "all" under 150 ms (or the owner moving that target).',
			who: 'agent'
		}
	}
];
