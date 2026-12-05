/** M8, performance and design refinement: its two acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M8.1',
		quote:
			'Council reports with scores, evidence and resolved issues (criteria held by the orchestrator).',
		surface: 'process',
		meets: [],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/reports.test.ts',
				title: 'holds only pending, not-run or 0–10 scores in the round columns'
			}
		],
		gap: {
			why: 'On 2026-11-22 the owner removed the M8 councils from the plan (plan/queue.md). No council round has run: docs/reports/performance-report.md and design-report.md are skeletons whose every score reads `pending`',
			closes:
				'The owner restores the councils and both reports are filled from a round on the released head, or the removal is recorded in docs/decisions.md and M8 is rewritten',
			who: 'decision'
		}
	},
	{
		id: 'M8.2',
		quote: 'Core Web Vitals "good" at p75 from RUM; budgets still green.',
		surface: 'system',
		meets: [
			'src/routes/api/vitals/+server.ts',
			'src/lib/server/services/vitals.ts',
			'scripts/check-budgets.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/vitals.test.ts',
				title: 'stores a posted metric with request metadata'
			},
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'builds both targets and runs the budgets with a canary ANTHROPIC_API_KEY'
			}
		],
		gap: {
			why: 'The budgets are green on the current head (CI run 47514807490 on e3f7b74d, "Build (Vercel + Node) & budgets"), but no RUM p75 is recorded anywhere: docs/performance.md says field data begins when the owner uses the deployed app, and M8 was removed from the plan with the councils',
			closes:
				'LCP, INP and CLS p75 per route_id from production RUM, with sample counts, recorded in docs/performance.md, or the removal of M8 recorded in docs/decisions.md',
			who: 'decision'
		}
	}
];
