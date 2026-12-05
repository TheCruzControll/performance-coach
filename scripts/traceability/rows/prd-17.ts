/** PRD §17, the independent agent councils and their two reports. */
import type { Context, Requirement, RowGap } from '../types.ts';

const REMOVED =
	'On 2026-11-22 the owner removed the M8 councils from the plan (plan/queue.md, "M9: hardening and release"); no council round has run, and the PRD still asks for them';

/** Every council row has the same gap: the councils were dropped, so nothing runs them. */
const councilGap = (what: string): RowGap => ({
	why: `${REMOVED}. ${what}`,
	closes:
		'The owner either restores the councils (a council round recorded in docs/reports/ with each reviewer’s own output) or records the removal in docs/decisions.md as a change to §17',
	who: 'decision'
});

const SKELETON = {
	kind: 'unit',
	file: 'scripts/reports.test.ts',
	title: 'has every required section, in order'
} as const;

export const CONTEXT: readonly Context[] = [
	{
		section: '17',
		quote:
			'*Stopping criteria are held privately by the orchestrator and intentionally not documented here.*',
		why: 'A note that the councils’ stopping bar is deliberately not written down; it asks the product for nothing'
	}
];

export const ROWS: readonly Requirement[] = [
	{
		id: '17.1',
		quote:
			'Two councils of specialized reviewers evaluate the **actual running implementation** throughout development (not only at the end)',
		surface: 'process',
		meets: [],
		proof: [],
		gap: councilGap('No council has evaluated the running app at any point in development.')
	},
	{
		id: '17.2',
		quote: 'iteration continues until their independent evaluations show exceptional quality',
		surface: 'process',
		meets: [],
		proof: [],
		gap: councilGap('No evaluation exists, so no iteration has been driven by one.')
	},
	{
		id: '17.3',
		quote:
			'**Performance council**: Frontend Performance Engineer; Backend Performance Engineer; Mobile Performance Specialist; Performance & Reliability Engineer; Independent Technical Reviewer (challenges the others)',
		surface: 'process',
		meets: [],
		proof: [],
		gap: councilGap(
			'The five performance reviewers exist only as rows of the skeleton docs/reports/performance-report.md, every cell `pending`.'
		)
	},
	{
		id: '17.4',
		quote:
			'**Design council**: Senior Product Designer; Visual Design Specialist; Mobile UX Specialist; Interaction Designer; Independent Design Critic (challenges the others)',
		surface: 'process',
		meets: [],
		proof: [],
		gap: councilGap(
			'The five design reviewers exist only as rows of the skeleton docs/reports/design-report.md, every cell `pending`.'
		)
	},
	{
		id: '17.5',
		quote:
			'Each reviewer independently provides a 0–10 score, evidence, identified issues, prioritized recommendations, and suggested changes',
		surface: 'process',
		meets: [],
		proof: [SKELETON],
		gap: councilGap(
			'scripts/reports.test.ts only checks the skeletons’ shape (sections, one row per reviewer, a score cell that is `pending` or 0–10); no reviewer has given a score.'
		)
	},
	{
		id: '17.6',
		quote:
			'with measurable evidence wherever possible, based on real screens and measurements, not paper architecture',
		surface: 'process',
		meets: [],
		proof: [],
		gap: councilGap(
			'The screens (CI screenshot artifacts, the screen gallery) and lab measurements (docs/performance.md) exist, but no reviewer has cited them.'
		)
	},
	{
		id: '17.7',
		quote: 'Reviewers evaluate blind and independently; no copying scores',
		surface: 'process',
		meets: [],
		proof: [],
		gap: councilGap('docs/reports/README.md states the rule; no evaluation exists to hold to it.')
	},
	{
		id: '17.8',
		quote: 'disagreements are investigated, not averaged away',
		surface: 'process',
		meets: [],
		proof: [],
		gap: councilGap('No scores, so no disagreement has been investigated.')
	},
	{
		id: '17.9',
		quote:
			'Iteration loop: capture → evaluate → collect → prioritize by impact → implement → test → capture → re-evaluate',
		surface: 'process',
		meets: [],
		proof: [],
		gap: councilGap('No round of the loop has run.')
	},
	{
		id: '17.10',
		quote:
			'Final deliverables: a **Performance Report** (scores, measurements, optimizations, remaining bottlenecks, browser/device results)',
		surface: 'process',
		meets: [],
		proof: [SKELETON],
		gap: councilGap(
			'docs/reports/performance-report.md is a skeleton: its head SHA, scores, verdict and sources all read `pending`.'
		)
	},
	{
		id: '17.11',
		quote:
			'a **Design Report** (scores, screens/workflows evaluated, improvements, remaining usability issues, mobile assessment)',
		surface: 'process',
		meets: [],
		proof: [SKELETON],
		gap: councilGap(
			'docs/reports/design-report.md is a skeleton: every score, screen and finding reads `pending`.'
		)
	},
	{
		id: '17.12',
		quote: 'with evidence and reasoning',
		surface: 'process',
		meets: [],
		proof: [],
		gap: {
			why: 'On 2026-11-22 the owner removed the M8 councils from the plan (plan/queue.md, "M9: hardening and release"); no council round has run, so neither report gives evidence or reasoning: docs/reports/performance-report.md and docs/reports/design-report.md are skeletons whose cells read `pending`.',
			closes:
				'The owner either restores the councils (a council round recorded in docs/reports/ with each reviewer’s own output) or records the removal in docs/decisions.md as a change to §17',
			who: 'decision'
		}
	}
];
