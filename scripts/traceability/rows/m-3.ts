/** M3, training data model and program management: its numbered acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

const TRAINING = 'tests/integration/training';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M3.1',
		quote:
			'Migrations committed; indexes for history queries; new programming never overwrites history (versioned rows + timestamps) — proven by integration tests.',
		surface: 'system',
		meets: [
			'drizzle/0008_program_versions.sql',
			'drizzle/0009_program_history_guards.sql',
			'drizzle/0016_history_plan_indexes.sql',
			'src/lib/server/services/programs/revise.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: `${TRAINING}/program-versioning.test.ts`,
				title: 'never overwrites: everything version 1 reaches is unchanged after three revisions'
			},
			{
				kind: 'integration',
				file: `${TRAINING}/program-schema.test.ts`,
				title: 'refuses every UPDATE of a stored version, block, week, session or decision'
			},
			{
				kind: 'integration',
				file: `${TRAINING}/log-schema.test.ts`,
				title: 'has every history index, in the shape the history queries use'
			}
		]
	},
	{
		id: 'M3.2',
		quote:
			'Integration: create profile → program → planned week → retrieve; exercise history queries.',
		surface: 'system',
		meets: [
			'src/lib/server/services/programs/store.ts',
			'src/lib/server/services/programs/read.ts',
			'src/lib/server/db/queries/history.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: `${TRAINING}/program-store.test.ts`,
				title: 'runs the brief chain: profile → program → version 1 → blocks and weeks → read back'
			},
			{
				kind: 'integration',
				file: `${TRAINING}/programming.test.ts`,
				title:
					'runs the brief chain for a hybrid profile: M2 services → preview → build → planned week'
			},
			{
				kind: 'integration',
				file: `${TRAINING}/history.test.ts`,
				title: 'lists an exercise newest first, every set once across pages, deleted sets left out'
			}
		]
	},
	{
		id: 'M3.3',
		quote: 'Concurrent disciplines represented in one week (strength + running + Muay Thai).',
		surface: 'system',
		meets: ['src/lib/server/db/schema/programs.ts', 'src/lib/domain/programming/generate.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/program-journey.serial.e2e.ts',
				title:
					'blank 1RMs: onboarding, a week-1 baseline program built from Today, a move and a one-off swap, all in History and persisted'
			},
			{
				kind: 'integration',
				file: `${TRAINING}/program-store.test.ts`,
				title:
					'keeps strength, an interval run and a Muay Thai class in one week, each in its own rows'
			},
			{
				kind: 'integration',
				file: `${TRAINING}/history.test.ts`,
				title: 'lists the planned and the logged sessions: strength, a run and Muay Thai'
			}
		]
	},
	{
		id: 'M3.4',
		quote: 'Query plans checked for the main history queries (`EXPLAIN` evidence in PR).',
		surface: 'system',
		meets: ['scripts/explain/history.explain.ts', 'scripts/explain/plan-check.ts'],
		proof: [
			{ kind: 'measured', file: 'docs/performance.md', text: 'All 38 plans pass the gate' },
			{
				kind: 'unit',
				file: 'scripts/explain/plan-check.test.ts',
				title: 'fails a Seq Scan on a large relation nested under joins'
			},
			{
				kind: 'unit',
				file: 'scripts/explain/plan-check.test.ts',
				title: 'fails when the declared index of a large relation is not used'
			}
		]
	}
];
