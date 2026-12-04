/** PRD §20, the repository and its workflow. */
import type { Context, Requirement } from '../types.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '20.1',
		quote: 'feature branch → implement → tests → real-browser verification → fixes',
		surface: 'process',
		meets: ['.claude/skills/feature-slice/SKILL.md', '.claude/skills/verify-coach/SKILL.md'],
		proof: [
			{
				kind: 'record',
				file: 'CLAUDE.md',
				text: '`feature-slice` takes one slice from spec to a merged pull request'
			},
			{
				kind: 'record',
				file: 'CLAUDE.md',
				text: 'A slice is not done until the verification that covers it passes'
			}
		]
	},
	{
		id: '20.2',
		quote: 'conventional commits',
		surface: 'process',
		meets: ['docs/development.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/development.md',
				text: '**Commits:** Conventional Commits'
			}
		],
		gap: {
			why: 'Nothing checks it: there is no commit-message lint in CI or a hook, though CLAUDE.md lists Conventional Commits among the conventions "checked by lint or by tests". 2 of the 1,380 non-merge commits on main break it ("Use danger treatment for stopwatch Reset", "Install Neon agent skills for Claude Code")',
			closes:
				'A CI check that fails a pull request whose commit subjects are not Conventional Commits',
			who: 'agent'
		}
	},
	{
		id: '20.3',
		quote: 'PR to `main` with changes, decisions, test results, acceptance criteria',
		surface: 'process',
		meets: ['.github/pull_request_template.md'],
		proof: [
			{
				kind: 'record',
				file: '.github/pull_request_template.md',
				text: '## Decisions & tradeoffs'
			},
			{ kind: 'record', file: '.github/pull_request_template.md', text: '## Acceptance criteria' }
		]
	},
	{
		id: '20.4',
		quote: 'merge only when green',
		surface: 'process',
		meets: ['.github/workflows/ci.yml'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'report through one check, under its old name, that passes only when every leg did'
			},
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'report through one check, under its old name, that passes only when both jobs did'
			}
		]
	},
	{
		id: '20.5',
		quote: '`main` always works.',
		surface: 'process',
		meets: ['.github/workflows/post-deploy-smoke.yml', '.github/workflows/production-probe.yml'],
		proof: [
			{
				kind: 'record',
				file: 'docs/deployment.md',
				text: "When a **Production** deployment reports **success**, it waits (up to 5 minutes) until `https://coach.nikocruz.com/api/health` reports that deployment's commit"
			}
		],
		gap: {
			why: 'Pull requests run only the journey specs, so `main` is not proven to work by its own suite: the nightly CI run on the current head (47404061725, e66acfbd) fails 5 tests and has failed every night since at least 2026-11-29. The post-deploy smoke has failed on every production deploy since 2026-11-29: production still serves ef9022e (`/api/health` version 0.1.0+ef9022e), not main’s head, which differs from it only in plan/queue.md',
			closes:
				'A green nightly run on the current head, and a post-deploy smoke run that passes on main’s latest merge',
			who: 'agent'
		}
	},
	{
		id: '20.6',
		quote: 'Repo includes README',
		surface: 'process',
		meets: ['README.md'],
		proof: [{ kind: 'record', file: 'README.md', text: '## Quick start' }]
	},
	{
		id: '20.7',
		quote: 'architecture docs',
		surface: 'process',
		meets: ['docs/architecture.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/architecture.md',
				text: 'Performance Coach is a **single deployable SvelteKit application** backed by **PostgreSQL**.'
			}
		]
	},
	{
		id: '20.8',
		quote: 'schema & migrations',
		surface: 'process',
		meets: ['src/lib/server/db/schema', 'drizzle', 'docs/architecture.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/architecture.md',
				text: '**Drizzle ORM** schema in `src/lib/server/db/schema/`; **committed SQL migrations** in `drizzle/`'
			},
			{
				kind: 'unit',
				file: 'scripts/drizzle-journal.test.ts',
				title: 'is strictly increasing by index and timestamp'
			}
		]
	},
	{
		id: '20.9',
		quote: 'env docs',
		surface: 'process',
		meets: ['docs/environment.md', '.env.example'],
		proof: [
			{
				kind: 'record',
				file: 'docs/environment.md',
				text: 'All server configuration comes from environment variables, validated at startup'
			},
			{
				kind: 'unit',
				file: 'scripts/docs-env.test.ts',
				title: 'reads every key of the real schema, including optional and defaulted ones'
			}
		]
	},
	{
		id: '20.10',
		quote: 'env docs, setup, testing',
		surface: 'process',
		meets: ['docs/development.md'],
		proof: [{ kind: 'record', file: 'docs/development.md', text: '## First run' }]
	},
	{
		id: '20.11',
		quote: 'setup, testing, deployment',
		surface: 'process',
		meets: ['docs/testing.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/testing.md',
				text: 'Priorities follow PRD §19: end-to-end browser tests first'
			}
		]
	},
	{
		id: '20.12',
		quote: 'testing, deployment, agent architecture',
		surface: 'process',
		meets: ['docs/deployment.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/deployment.md',
				text: 'Target: **Vercel** (Node.js 22, Fluid compute) at **coach.nikocruz.com**'
			}
		]
	},
	{
		id: '20.13',
		quote: 'agent architecture',
		surface: 'process',
		meets: ['docs/agent-architecture.md', 'docs/coach-tools.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/agent-architecture.md',
				text: '# AI coach: agent architecture'
			},
			{
				kind: 'unit',
				file: 'scripts/coach-tools-doc.test.ts',
				title: 'the index in docs/agent-architecture.md equals a fresh render'
			}
		]
	},
	{
		id: '20.14',
		quote: 'requirements & milestone tracking',
		surface: 'process',
		meets: ['docs/product-requirements.md', 'docs/milestones.md', 'docs/progress.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/progress.md',
				text: 'What is built, what is in flight, and what is next.'
			},
			{
				kind: 'unit',
				file: 'scripts/milestones.test.ts',
				title: 'reads the real milestones: nine rows and a section with criteria for each'
			}
		]
	},
	{
		id: '20.15',
		quote: 'performance docs',
		surface: 'process',
		meets: ['docs/performance.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/performance.md',
				text: 'Performance is a first-class requirement (PRD §15): measure, set budgets, enforce them, and record **real** numbers only.'
			}
		]
	},
	{
		id: '20.16',
		quote: 'design-system docs',
		surface: 'process',
		meets: ['docs/design-system.md', 'src/routes/design'],
		proof: [
			{
				kind: 'record',
				file: 'docs/design-system.md',
				text: 'Dark-first, iPhone-first, built by hand on CSS custom properties (ADR 0005).'
			}
		]
	},
	{
		id: '20.17',
		quote: 'Clear separation of frontend, backend, database, agent logic.',
		surface: 'system',
		meets: ['eslint.config.js', 'docs/architecture.md'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/workout-boundaries.test.ts',
				title: 'core workout logging cannot reach the agent or an LLM'
			},
			{
				kind: 'unit',
				file: 'scripts/workout-boundaries.test.ts',
				title: 'services/workouts still cannot import UI, browser code or the framework'
			},
			{
				kind: 'unit',
				file: 'scripts/server-only-imports.test.ts',
				title: 'server-only packages: browser-reachable code'
			}
		]
	}
];
