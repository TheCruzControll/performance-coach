/** PRD §21, the milestones: each one's state, the whole application, one PR per milestone. */
import type { Context, Requirement } from '../types.ts';

const MILESTONES = 'docs/milestones.md';

/**
 * The criterion rows of milestone `n`, `M<n>.1` to `M<n>.<count>`. A milestone's status cell is a
 * self-report, so its row rests on these: the checker refuses a missing gap while any has one.
 */
const criteria = (n: number, count: number) =>
	Array.from({ length: count }, (_, i) => `M${n}.${i + 1}`);

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '21.1',
		quote: '1. Foundation & infrastructure',
		surface: 'process',
		meets: [MILESTONES],
		proof: [{ kind: 'record', file: MILESTONES, text: '**Done** (PR #1, merged 2026-11-05)' }],
		rests: criteria(1, 10),
		gap: {
			why: 'The Done cell is a self-report resting on PR #1’s run. Six of M1’s ten criteria rows carry a gap: M1.1 (no current record of the lint and type-check run), M1.4 (`pnpm test:e2e` does not pass on main’s head: the nightly has failed every night since 2026-11-29), M1.5 (the “premium” judgement), M1.8 (the backup skip is in a run log only), M1.9 (the docs are checked for existence, not truth) and M1.10 (two commits are not conventional)',
			closes:
				'Rows M1.1, M1.4, M1.5, M1.8, M1.9 and M1.10 closed: a green nightly on main’s head, the owner’s design call, a guard for the backup skip and for the docs, and the owner accepting the two commits',
			who: 'agent'
		}
	},
	{
		id: '21.2',
		quote: '2. Auth & profile',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{ kind: 'record', file: MILESTONES, text: '**Done**: auth, production (#50), onboarding' }
		],
		rests: criteria(2, 8),
		gap: {
			why: 'The Done cell is a self-report: two of M2’s eight criteria rows carry gaps. M2.7 (the emailed sign-in link the criterion asks for was dropped by the owner on 2026-11-07 and removed on 2026-11-28) and M2.8 (the desktop specs run on Chromium only, and the desktop real-device item last passed on 2026-11-06). M2.5 proves the empty, loading and error states on two Profile screens only',
			closes:
				'Rows M2.5, M2.7 and M2.8 closed: the owner confirms the email-link and desktop-WebKit drops and docs/milestones.md follows, the real-device item is rerun, and the states of every M2 screen are specced',
			who: 'decision'
		}
	},
	{
		id: '21.3',
		quote: '3. Training data model & program management',
		surface: 'process',
		meets: [MILESTONES],
		proof: [
			{ kind: 'record', file: MILESTONES, text: '**Done**: 49 slice PRs, #41 to #233' },
			{
				kind: 'integration',
				file: 'tests/integration/training/program-versioning.test.ts',
				title: 'never overwrites: everything version 1 reaches is unchanged after three revisions'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/program-store.test.ts',
				title: 'runs the brief chain: profile → program → version 1 → blocks and weeks → read back'
			},
			{ kind: 'measured', file: 'docs/performance.md', text: 'All 38 plans pass the gate' }
		],
		rests: criteria(3, 4)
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
		rests: criteria(4, 4),
		gap: {
			why: 'M4 is in progress: the owner has not reviewed the strength journey’s screenshots or run the workout item of the real-device checklist (plan/queue.md, m4-signoff). Rows M4.3 and M4.4 carry gaps too: the < 100 ms and INP figures come from one perf run on an older head, and the perf project does not run in CI',
			closes:
				'The owner’s screenshot review and device check recorded under M4 in docs/milestones.md, and a second perf run on the current head recorded in docs/performance.md (rows M4.3, M4.4)',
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
		rests: criteria(5, 5),
		gap: {
			why: 'M5 is in progress: the coach screenshot review (#405) is unrecorded and the live suite has never run against the real model, so every M5 criterion is proven with the mock provider only',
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
		rests: criteria(6, 3),
		gap: {
			why: 'M6 is in progress: its performance slice was closed unmerged, its criteria were verified only at merge, not on the current head, and row M6.3 carries a gap (main-thread and Lighthouse budgets for Progress were never measured on main; the /progress overview at "all" is 192.0 ms against a 150 ms target)',
			closes:
				'M6’s criteria run on the current head, row M6.3 closed, and the milestone marked done in docs/milestones.md',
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
		rests: criteria(7, 2),
		gap: {
			why: 'M7 is in progress: both its criteria rows carry gaps. M7.1 has no MockProvider turn for the S3 and S4 conflicts, and M7.2 is the multiple-concurrent-disciplines journey that was never built (PRD §19, row 19.33). The M7 items of the real-device checklist have not been run',
			closes: 'Rows M7.1 and M7.2 closed and M7 marked done in docs/milestones.md',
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
		rests: criteria(8, 2),
		gap: {
			why: 'On 2026-11-22 the owner removed the M8 councils from the plan (plan/queue.md); M8 still reads Planned and nothing of it has been done (rows M8.1 and M8.2)',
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
		rests: criteria(9, 3),
		gap: {
			why: 'M9 reads Planned and none of its three criteria has evidence (rows M9.1 to M9.3). The full suite is not green on the current head: the nightly (CI run 47404061725) has failed every night since 2026-11-29. Vercel’s production build of main’s head failed on 2026-11-29 and the post-deploy smoke check has been red since, so no release of the current head exists to sign off. The restore drill has not been run and the owner has not signed off',
			closes:
				'A green nightly and a passing production build and smoke check on main’s head, the restore drill’s times, and the owner’s sign-off, all recorded in docs/milestones.md',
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
			why: 'Completeness is what this matrix measures: it holds rows that are unproven or missing, M4 to M9 are not done, the M8 councils were dropped, the nightly e2e run on main’s head fails five tests, and Vercel’s production build of main’s head has failed since 2026-11-29',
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
