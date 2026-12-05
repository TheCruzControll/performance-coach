/** Milestone M1, foundation and infrastructure: its ten acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

const SHELL = 'e2e/shell.e2e.ts';
const PLATFORM = 'e2e/platform.e2e.ts';
const CI_WORKFLOW = 'scripts/ci-workflow.test.ts';
const PERF = 'docs/performance.md';
const FULL_RUN = 'scripts/traceability/full-run.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M1.1',
		quote:
			'`pnpm install --frozen-lockfile` succeeds from a clean clone; `pnpm check` and `pnpm lint` report 0 errors.',
		surface: 'process',
		meets: ['.github/workflows/ci.yml', 'package.json'],
		proof: [{ kind: 'record', file: 'docs/milestones.md', text: 'Evidence: PR #1 (its CI run' }],
		gap: {
			why: "CI's 'Lint & type-check' job runs the frozen install, `pnpm lint` and `pnpm check`, and it passed in the full run 47477711633 on main's head d7d11fc7 (2026-12-05). But no file records a current run, and no guard asserts that the job runs those three commands: scripts/ci-workflow.test.ts checks the build, test and e2e jobs, not this one. The milestone's own evidence is PR #1's run.",
			closes:
				'A scripts/ci-workflow.test.ts case asserting the quality job runs `pnpm install --frozen-lockfile`, `pnpm lint` and `pnpm check`, so the required check proves the criterion on every head',
			who: 'agent'
		}
	},
	{
		id: 'M1.2',
		quote:
			'`pnpm test:unit` and `pnpm test:integration` pass; integration tests run against a real local Postgres test database with committed Drizzle migrations applied.',
		surface: 'process',
		meets: ['.github/workflows/ci.yml', 'vite.config.ts', 'drizzle'],
		proof: [
			{
				kind: 'unit',
				file: CI_WORKFLOW,
				title: 'run test:unit, test:integration and db:explain once each, unit tests apart'
			},
			{
				kind: 'integration',
				file: 'tests/integration/migrations.test.ts',
				title: 'are all applied to the test database'
			}
		]
	},
	{
		id: 'M1.3',
		quote: '`pnpm build` (Vercel adapter) and `pnpm build:node` (Node adapter) succeed.',
		surface: 'process',
		meets: ['.github/workflows/ci.yml', 'vite.config.ts'],
		proof: [
			{
				kind: 'unit',
				file: CI_WORKFLOW,
				title: 'builds both targets and runs the budgets with a canary ANTHROPIC_API_KEY'
			}
		]
	},
	{
		id: 'M1.4',
		quote:
			'`pnpm test:e2e` passes on an iPhone-sized viewport against the production Node server: shell renders with bottom nav, navigation between all tabs works, `/api/health` reports `db: up` via a real query, no console errors, the manifest is served and the service worker registers.',
		surface: 'system',
		meets: ['playwright.config.ts', 'e2e/global-setup.ts', 'src/routes/(app)/AppShell.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: SHELL,
				title: 'shell renders with the bottom navigation inside the safe viewport'
			},
			{ kind: 'e2e', file: SHELL, title: 'bottom navigation moves between all tabs' },
			{
				kind: 'e2e',
				file: PLATFORM,
				title: '/api/health reports the database up via a real query'
			},
			{
				kind: 'e2e',
				file: SHELL,
				title: 'no console errors on any screen, including interactive ones'
			},
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'serves a valid web app manifest with installable icons'
			},
			{ kind: 'e2e', file: PLATFORM, title: 'registers and activates the service worker' },
			// The whole suite: the last full CI run, every e2e leg against the production Node build.
			{ kind: 'record', file: FULL_RUN, text: 'failed: []' }
		]
	},
	{
		id: 'M1.5',
		quote:
			'Design-system foundations exist and are documented: dark-first tokens with light support, self-hosted fonts, the listed primitives; screens look premium on an iPhone viewport.',
		surface: 'screen',
		meets: [
			'src/lib/ui/styles/tokens.css',
			'src/lib/ui/fonts.ts',
			'src/lib/ui/components',
			'docs/design-system.md',
			'src/routes/design'
		],
		proof: [
			{
				kind: 'e2e',
				file: SHELL,
				title: 'the theme preference applies before first paint and persists'
			},
			{ kind: 'e2e', file: PLATFORM, title: 'preloads one font file, the Mona Sans latin face' },
			{ kind: 'e2e', file: 'e2e/screens.desktop.e2e.ts', title: '/design, every component group' }
		],
		gap: {
			why: "Tokens, both themes, self-hosted fonts and the primitives exist and are tested. 'Screens look premium on an iPhone viewport' is a judgement, and the Instrument v2 redesign it now rests on is still in progress.",
			closes: "The owner's `ui-signoff` review (plan/queue.md) on the iPhone",
			who: 'owner'
		}
	},
	{
		id: 'M1.6',
		quote:
			'Budget script passes; a local Lighthouse mobile run is recorded with real numbers in `docs/performance.md`.',
		surface: 'system',
		meets: ['scripts/check-budgets.ts', 'scripts/lighthouse.ts'],
		proof: [
			{
				kind: 'unit',
				file: CI_WORKFLOW,
				title: 'builds both targets and runs the budgets with a canary ANTHROPIC_API_KEY'
			},
			{ kind: 'measured', file: PERF, text: 'lighthouse: all thresholds met' }
		]
	},
	{
		id: 'M1.7',
		quote:
			'Observability works: `Server-Timing` on responses, `/api/vitals` stores metrics in Postgres, server errors are logged and recorded.',
		surface: 'system',
		meets: [
			'src/lib/server/observability/timing.ts',
			'src/routes/api/vitals',
			'src/lib/server/services/errors.ts'
		],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'pages carry Server-Timing, a request id and security headers'
			},
			{ kind: 'e2e', file: PLATFORM, title: '/api/vitals stores a posted metric in Postgres' },
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'server errors are logged with a request id and recorded'
			},
			// The e2e reads the request id and the recorded row; this one reads what the logger writes.
			{
				kind: 'integration',
				file: 'tests/integration/errors.test.ts',
				title: 'records and logs the failure without the value'
			}
		]
	},
	{
		id: 'M1.8',
		quote:
			'CI workflows exist and are valid; the backup workflow skips gracefully without secrets; deployed builds migrate first (`scripts/vercel-build.sh`).',
		surface: 'process',
		meets: ['.github/workflows/ci.yml', '.github/workflows/backup.yml', 'scripts/vercel-build.sh'],
		proof: [
			{
				kind: 'unit',
				file: CI_WORKFLOW,
				title: 'runs the heavy jobs only on a full run, after the scope job, and no other job'
			},
			{
				kind: 'unit',
				file: 'scripts/vercel-build.test.ts',
				title: 'migrates preview and production databases before building'
			}
		],
		gap: {
			why: "The backup workflow does skip without secrets: run 47267898178 (2026-12-04) passed its 'Check backup secrets' step and skipped the dump and the upload. No test or record in the repository asserts it, so the evidence is GitHub's run log only. The migrate-first order is proven with a stub pnpm; the real production build of main's head runs it, and since #663 retries it (the post-deploy smoke passed on 1726fff2 on 2026-12-04).",
			closes:
				'A guard test that reads .github/workflows/backup.yml and asserts every step after the secrets check is conditioned on it',
			who: 'agent'
		}
	},
	{
		id: 'M1.9',
		quote: 'Documentation set exists and is accurate.',
		surface: 'process',
		meets: ['docs'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/docs-citations.test.ts',
				title:
					'has no gap in the repository beyond the known-gaps list, and every listed gap still holds'
			}
		],
		gap: {
			why: "The docs guards check that cited paths, scripts, links and PRs exist, not that the docs are true. docs/known-issues.md lists stale docs (milestones.md's M8 and M9 rows, the README's repository map, the PRD's email link), and docs/testing.md's CI section still says the workflows 'have not run on GitHub (nothing has been pushed)'.",
			closes:
				"The stale entries under docs/known-issues.md's 'Stale documentation' are fixed and docs/testing.md's 'Not yet verified' paragraph is rewritten",
			who: 'agent'
		}
	},
	{
		id: 'M1.10',
		quote:
			'Code is separated into domain / server db / services / agent / auth / client / ui / routes; all work committed with Conventional Commits; no secrets or build output.',
		surface: 'process',
		meets: ['eslint.config.js', 'scripts/secrets-scan.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/server-only-imports.test.ts',
				title: 'a domain file importing node:fs is still an error'
			},
			{
				kind: 'unit',
				file: 'scripts/server-only-imports.test.ts',
				title:
					'client code importing UI and a universal load importing the database are still errors'
			},
			{
				kind: 'unit',
				file: 'scripts/secrets-scan.test.ts',
				title: 'scans the tree and the full history in the lint job'
			}
		],
		gap: {
			why: "Layers and secrets are guarded, and no build output is tracked. But 2 of main's 1,380 non-merge commits are not Conventional Commits ('Use danger treatment for stopwatch Reset', 'Install Neon agent skills for Claude Code'), and nothing checks commit messages. History on main cannot be rewritten.",
			closes:
				'The owner accepts the two commits as they are, and a commit-message check in CI keeps the rest conventional',
			who: 'decision'
		}
	}
];
