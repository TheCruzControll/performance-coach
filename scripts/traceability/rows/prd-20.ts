/** PRD §20, the repository and its workflow. */
import type { Context, Requirement } from '../types.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '20.1',
		quote:
			'Milestone-based: feature branch → implement → tests → real-browser verification → fixes',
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
		],
		gap: {
			why: 'CLAUDE.md and the feature-slice skill describe the sequence; nothing enforces it. Branch protection (read from GitHub on 2026-12-04) requires four status checks but no pull request and does not apply to administrators, and 9 of the 561 first-parent commits on main are direct pushes (plan, agent and docs files, the last on 2026-11-22). Real-browser verification is a skill step, not a check. Work is planned by milestone (docs/milestones.md) and built as slices from plan/queue.md; row 21.11 covers why no milestone after M1 shipped as a PR of its own.',
			closes:
				'The owner requires pull requests on main in branch protection (recorded in docs/deployment.md), or accepts direct pushes of plan and docs files as the exception',
			who: 'decision'
		}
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
		],
		gap: {
			why: 'The template has the four sections; the pull requests do not follow it: of the 30 most recent merged (#633 to #662), 4 have an Evidence section, 3 a Decisions section and none an Acceptance criteria section. No workflow reads a pull request body',
			closes:
				'The owner picks the PR shape that is required, and a CI check fails a pull request whose body lacks its sections',
			who: 'decision'
		}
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
			},
			{
				kind: 'record',
				file: '.claude/skills/feature-slice/SKILL.md',
				text: "Merge only when every line below is true on the PR's latest head."
			}
		],
		gap: {
			why: 'The aggregate checks and the skill’s gate describe green; what makes the merge wait is branch protection, which is a GitHub setting no file records. Read on 2026-12-04 it requires four checks, not the five docs/known-issues.md says, and does not apply to administrators. And a pull request runs only the journey specs, so a merge that waited for green was green on the journeys: main’s head passed that gate and its nightly fails five tests',
			closes:
				'The required checks and administrator enforcement recorded in docs/deployment.md and compared with ci.yml by a script, and a green nightly on the head that merged',
			who: 'agent'
		}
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
				text: "it waits (up to 5 minutes) until `https://coach.nikocruz.com/api/health` reports that deployment's commit"
			}
		],
		gap: {
			why: 'Pull requests run only the journey specs, so `main` is not proven to work by its own suite: the nightly CI run on the current head (47404061725, e66acfbd) fails 5 tests and has failed every night since at least 2026-11-29. Vercel’s production build of main’s head failed on 2026-11-29 and the post-deploy smoke has failed on every production deploy since: production still serves ef9022e (`/api/health` version 0.1.0+ef9022e), not main’s head, which differs from it only in plan/queue.md. Neither failure is in docs/known-issues.md or docs/progress.md',
			closes:
				'A green nightly run on the current head, a Vercel production build of main’s head that succeeds, and a post-deploy smoke run that passes on main’s latest merge',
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
				file: 'scripts/server-only-imports.test.ts',
				title:
					'a UI component importing #lib/server/… is still an error, beside the server-only one'
			},
			{
				kind: 'unit',
				file: 'scripts/server-only-imports.test.ts',
				title:
					'client code importing UI and a universal load importing the database are still errors'
			},
			{
				kind: 'unit',
				file: 'scripts/workout-boundaries.test.ts',
				title:
					'core workout logging cannot reach the agent or an LLM › importing the agent is an error in'
			}
		]
	}
];
