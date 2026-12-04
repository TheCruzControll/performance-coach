/** PRD §21, the milestones: each one's state, the whole application, one PR per milestone. */
import type { Context, Requirement } from '../types.ts';

const MILESTONES = 'docs/milestones.md';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '21.1',
		quote: '1. Foundation & infrastructure',
		surface: 'process',
		meets: [MILESTONES],
		proof: [{ kind: 'record', file: MILESTONES, text: '**Done** (PR #1, merged 2026-11-05)' }]
	},
	{
		id: '21.2',
		quote: '2. Auth & profile',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{ kind: 'record', file: MILESTONES, text: '**Done**: auth, production (#50), onboarding' }
		]
	},
	{
		id: '21.3',
		quote: '3. Training data model & program management',
		surface: 'process',
		meets: [MILESTONES],
		proof: [{ kind: 'record', file: MILESTONES, text: '**Done**: 49 slice PRs, #41 to #233' }]
	},
	{
		id: '21.4',
		quote: '4. Workout application',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{
				kind: 'record',
				file: MILESTONES,
				text: '**In progress**: the workout app merged, #87 to #410'
			}
		],
		gap: {
			why: 'M4 is in progress: the owner has not reviewed the strength journey’s screenshots or run the workout item of the real-device checklist (plan/queue.md, m4-signoff)',
			closes:
				'The owner’s screenshot review and device check recorded under M4 in docs/milestones.md',
			who: 'owner'
		}
	},
	{
		id: '21.5',
		quote: '5. AI performance coach',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{ kind: 'record', file: MILESTONES, text: '**In progress**: every slice built, #101 to #463' }
		],
		gap: {
			why: 'M5 is in progress: the coach screenshot review (#405) is unrecorded and the live suite has never run against the real model',
			closes: 'Both recorded under M5 in docs/milestones.md',
			who: 'owner'
		}
	},
	{
		id: '21.6',
		quote: '6. Analytics & reviews',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{
				kind: 'record',
				file: MILESTONES,
				text: '**In progress**: 61 slice PRs merged, #119 to #482'
			}
		],
		gap: {
			why: 'M6 is in progress: its performance slice was closed unmerged, and its criteria were verified only at merge, not on the current head',
			closes:
				'M6’s criteria run on the current head and the milestone marked done in docs/milestones.md',
			who: 'agent'
		}
	},
	{
		id: '21.7',
		quote: '7. Advanced coaching',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{
				kind: 'record',
				file: MILESTONES,
				text: '**In progress**: 67 slice PRs merged, #259 to #634'
			}
		],
		gap: {
			why: 'M7 is in progress: the multiple-concurrent-disciplines journey was never built (PRD §19, row 19.33), and the M7 items of the real-device checklist have not been run',
			closes: 'The journey merged and M7 marked done in docs/milestones.md',
			who: 'agent'
		}
	},
	{
		id: '21.8',
		quote: '8. Performance & design refinement (councils)',
		surface: 'process',
		meets: [],
		proof: [
			{
				kind: 'record',
				file: MILESTONES,
				text: '| M8  | Performance & design refinement | Planned'
			}
		],
		gap: {
			why: 'On 2026-11-22 the owner removed the M8 councils from the plan (plan/queue.md); M8 still reads Planned and nothing of it has been done',
			closes:
				'The owner restores M8 or records its removal as a change to the PRD’s milestones in docs/decisions.md',
			who: 'decision'
		}
	},
	{
		id: '21.9',
		quote: '9. Final QA & production release',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{
				kind: 'record',
				file: MILESTONES,
				text: '| M9  | Final QA & production release   | Planned'
			}
		],
		gap: {
			why: 'M9 reads Planned. Its hardening slices are merged, but none of its three criteria has evidence: the full suite is not green on the current head, the restore drill has not been run, and the owner has not signed off (rows M9.1 to M9.3)',
			closes: 'M9’s three criteria recorded in docs/milestones.md',
			who: 'owner'
		}
	},
	{
		id: '21.10',
		quote: 'Build the **complete** application, not an MVP.',
		surface: 'process',
		meets: ['docs/progress.md'],
		proof: [],
		gap: {
			why: 'Completeness is what this matrix measures: it holds rows that are unproven or missing, M4 to M9 are not done, and the M8 councils were dropped',
			closes: 'The matrix passes in strict mode (`STRICT=1`, no gap) and the owner signs off on it',
			who: 'owner'
		}
	},
	{
		id: '21.11',
		quote: 'Each milestone has its own PR and documented verification.',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{
				kind: 'record',
				file: MILESTONES,
				text: 'Each milestone ships as its own PR to `main` with evidence (PRD §20).'
			}
		],
		gap: {
			why: 'Only M1 shipped as one PR (#1). M2 to M7 shipped as dozens of slice PRs each, merged in trains (M3: 49, M6: 61, M7: 67), so no milestone after M1 has a PR of its own; documented verification per criterion exists for M1 to M7 but not M8 or M9. docs/milestones.md still says each milestone ships as its own PR',
			closes:
				'The owner records slice PRs as the accepted form of §21’s "own PR" in docs/decisions.md, and milestones.md is reworded to match',
			who: 'decision'
		}
	}
];
