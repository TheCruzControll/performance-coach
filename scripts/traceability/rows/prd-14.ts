/** PRD §14, technical architecture. */
import type { Context, Requirement } from '../types.ts';

const ADR_APP = 'docs/adr/0001-single-sveltekit-app.md';
const ADR_DB = 'docs/adr/0003-postgres-neon-drizzle.md';
const PLATFORM = 'e2e/platform.e2e.ts';
const SHELL = 'e2e/shell.e2e.ts';
const OFFLINE_JOURNEY = 'e2e/journey-offline.serial.e2e.ts';
const COACH_JOURNEY = 'e2e/coach-journey.serial.e2e.ts';
const TURN = 'tests/integration/coach/turn.test.ts';
const PROPOSALS = 'tests/integration/coach/proposals.test.ts';
const MIGRATIONS = 'tests/integration/migrations.test.ts';
const VERCEL_BUILD = 'scripts/vercel-build.test.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '14.1',
		quote: 'Best-in-class, standard, maintainable',
		surface: 'process',
		meets: [ADR_APP, 'docs/adr/0004-layered-modules.md'],
		proof: [
			{
				kind: 'record',
				file: ADR_APP,
				text: 'Alternatives considered'
			},
			{
				kind: 'unit',
				file: 'scripts/server-only-imports.test.ts',
				title: 'a domain file importing node:fs is still an error'
			},
			{
				kind: 'unit',
				file: 'scripts/server-only-imports.test.ts',
				title:
					'a UI component importing #lib/server/… is still an error, beside the server-only one'
			}
		],
		gap: {
			why: "'Best-in-class' and 'maintainable' are judgements. The evidence is ADR 0001's table of alternatives and the lint rules that keep the layers apart (a domain file cannot import node:fs, a UI component cannot import server code); nothing measures maintainability, and nobody has signed off that the stack is best in class.",
			closes:
				"The owner signs off the stack and layering as meeting 'best-in-class, standard, maintainable', recorded in docs/decisions.md",
			who: 'owner'
		}
	},
	{
		id: '14.2',
		quote: 'single-user-appropriate; no needless microservices',
		surface: 'process',
		meets: [ADR_APP],
		proof: [
			{
				kind: 'record',
				file: ADR_APP,
				text: 'Frontend, API (`src/routes/api`) and agent orchestration live in the same codebase'
			}
		]
	},
	{
		id: '14.3',
		quote: 'Frontend: modern TypeScript framework',
		surface: 'process',
		meets: [ADR_APP, 'package.json'],
		proof: [{ kind: 'record', file: ADR_APP, text: 'Build one deployable **SvelteKit 3** app' }]
	},
	{
		id: '14.4',
		quote: 'mobile-first',
		surface: 'screen',
		meets: ['src/routes/(app)/AppShell.svelte', 'src/lib/ui/components/AppNav.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: SHELL,
				title: 'shell renders with the bottom navigation inside the safe viewport'
			}
		]
	},
	{
		id: '14.5',
		quote: ', PWA, iPhone',
		surface: 'screen',
		meets: ['src/service-worker/index.ts', 'static/manifest.webmanifest'],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'serves a valid web app manifest with installable icons'
			},
			{ kind: 'e2e', file: PLATFORM, title: 'registers and activates the service worker' },
			{
				kind: 'e2e',
				file: 'e2e/offline.e2e.ts',
				title: 'offline: every tab keeps the shell; data screens show the offline state'
			}
		]
	},
	{
		id: '14.6',
		quote: 'iPhone Safari',
		surface: 'screen',
		meets: ['src/app.html', 'src/service-worker/index.ts'],
		proof: [
			{
				kind: 'e2e',
				file: OFFLINE_JOURNEY,
				title:
					'four sets logged offline, one edited and one deleted: they survive a reload, sync once with the final values, and every replay is a duplicate'
			},
			{
				kind: 'e2e',
				file: 'e2e/launch-webkit.e2e.ts',
				title:
					'WebKit: a service-worker launch of /workout marks the logger and the store, then shows Complete set usable'
			}
		],
		gap: {
			why: "CI runs WebKit only for the journeys, in the scheduled run; every other WebKit spec (launch-webkit, signout's WebKit test, the iPhone-WebKit project) runs locally only. On a device, the real-device checklist passed items 1 to 7 on 2026-11-06 in Chrome for iOS, and items 8 to 22 (workout, coach, progress, M7) have never been run; glass is judged on a device only (docs/testing.md).",
			closes:
				"The owner runs the real-device checklist's items 8 to 22 on the iPhone and records device, iOS version, date and screenshots in docs/testing.md",
			who: 'owner'
		}
	},
	{
		id: '14.7',
		quote: 'Backend: reliable API',
		surface: 'system',
		meets: ['src/routes/api', 'src/lib/server/services/workouts/sync.ts'],
		proof: [
			{
				kind: 'e2e',
				file: OFFLINE_JOURNEY,
				title: 'the sync answers 500, then 200: retried, and the sets land once'
			},
			{
				kind: 'e2e',
				file: OFFLINE_JOURNEY,
				title:
					'an answer lost after the server committed: answered duplicate on the resend, one row'
			},
			{
				kind: 'integration',
				file: TURN,
				title: 'answers a retried send from the stored answer, with no new run or model call'
			}
		]
	},
	{
		id: '14.8',
		quote: 'reliable API, authn/z',
		surface: 'system',
		meets: ['src/lib/server/auth/guard.ts', 'src/hooks.server.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/access.e2e.ts',
				title: 'every /api endpoint outside the allow-list answers 401 JSON, for every method'
			},
			{
				kind: 'e2e',
				file: 'e2e/access.e2e.ts',
				title: 'a scheduled job answers only its bearer: 401 signed out, and GET alone'
			},
			{
				kind: 'integration',
				file: 'tests/integration/workouts/sync.test.ts',
				title: 'one for another owner’s workout is rejected'
			}
		]
	},
	{
		id: '14.9',
		quote: 'structured agent orchestration',
		surface: 'coach',
		meets: ['src/lib/server/agent/turn.ts'],
		proof: [
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 1: how has my bench progressed: the facts and their sources are the sets Postgres holds'
			},
			{
				kind: 'integration',
				file: TURN,
				title:
					'stores a tool step whole (thinking, tool_use, results) and runs its tools one at a time on a transaction'
			}
		]
	},
	{
		id: '14.10',
		quote: 'background processing when necessary',
		surface: 'system',
		meets: ['src/routes/api/cron/backup', 'vercel.json', 'src/lib/server/agent/turn.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/cron.e2e.ts',
				title: 'the bearer runs one verified backup whose file matches Postgres'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/first-words.test.ts',
				title:
					'summarises after the answer that fills the segment, so the next turn starts with no summary call'
			}
		],
		gap: {
			why: 'The coach’s summary made after an answer, in work the turn endpoint hands to waitUntil (TurnOptions.after in src/lib/server/agent/turn.ts), is proven on real Postgres: tests/integration/coach/first-words.test.ts makes it in that work, and the next turn rolls over with no summary call (its open faults are on row 14.17). The backup cron is not: production has it switched off, answering 503 until BLOB_READ_WRITE_TOKEN, CRON_SECRET and BACKUP_ENCRYPTION_KEY are set, and the nightly Backup workflow (run 47267898178, 2026-12-04) passes but skips its dump, encrypt and upload steps for the same reason.',
			closes:
				"The backup cron's gap closed (row 14.27): the secrets set in production and a backup it took recorded",
			who: 'owner'
		}
	},
	{
		id: '14.11',
		quote: 'Database: relational',
		surface: 'system',
		meets: ['src/lib/server/db/schema', ADR_DB],
		proof: [
			{
				kind: 'integration',
				file: MIGRATIONS,
				title: 'enforce check constraints at the database level'
			}
		]
	},
	{
		id: '14.12',
		quote: 'relational, indexed',
		surface: 'system',
		meets: ['drizzle', 'scripts/explain/history.explain.ts', 'scripts/explain/plan-check.ts'],
		proof: [
			// The `explain` Vitest project (`pnpm db:explain`, CI's integration job): each case runs
			// EXPLAIN ANALYZE on a two-year dataset and fails a sequential scan of a large relation or a
			// declared index the plan does not use.
			{ kind: 'integration', file: 'scripts/explain/analytics.cases.ts', title: 'setFacts' },
			{ kind: 'integration', file: 'scripts/explain/history.explain.ts', title: 'coach transcript' }
		]
	},
	{
		id: '14.13',
		quote: 'historical records',
		surface: 'system',
		meets: ['src/lib/server/services/programs', 'docs/adr/0010-program-versioning.md'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/program-versioning.test.ts',
				title: 'never overwrites: everything version 1 reaches is unchanged after three revisions'
			}
		]
	},
	{
		id: '14.14',
		quote: 'records, migrations',
		surface: 'system',
		meets: ['drizzle', 'scripts/db-migrate.ts'],
		proof: [
			{ kind: 'integration', file: MIGRATIONS, title: 'are all applied to the test database' }
		]
	},
	{
		id: '14.15',
		quote: 'backup/recovery',
		surface: 'system',
		meets: ['src/lib/server/services/backups/run.ts', 'scripts/backup-restore.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/backup/roundtrip.test.ts',
				title: 'reproduces every row, count and sequence, and the next identity value'
			}
		],
		gap: {
			why: 'The same gap as 13.11: production takes no backup until the owner sets BLOB_READ_WRITE_TOKEN, CRON_SECRET and BACKUP_ENCRYPTION_KEY (the nightly Backup workflow, run 47267898178 on 2026-12-04, passed but skipped its dump, encrypt and upload steps), and the restore drill has never been run.',
			closes:
				"A logged production backup and the restore drill's table filled in docs/deployment.md",
			who: 'owner'
		}
	},
	{
		id: '14.16',
		quote: 'AI: LLM with structured tool calling',
		surface: 'coach',
		meets: [
			'src/lib/server/agent/provider/anthropic.ts',
			'src/lib/server/agent/turn.ts',
			'docs/coach-tools.md'
		],
		proof: [
			{
				kind: 'integration',
				file: TURN,
				title:
					'stores a tool step whole (thinking, tool_use, results) and runs its tools one at a time on a transaction'
			},
			{
				kind: 'live',
				file: 'tests/live/coach.live.test.ts',
				title:
					'1. grounding and caching: quotes the bench from Postgres, then reads the cache on turn 2'
			}
		],
		gap: {
			why: 'Every tool-calling test runs on the MockProvider. The live suite that calls the real model (tests/live/coach.live.test.ts) is opt-in, never in CI, and docs/testing.md says it has not yet been run against the real model.',
			closes:
				'`LIVE_LLM=1 pnpm test:live` run against the real model with its result and cost recorded in docs/testing.md',
			who: 'owner'
		}
	},
	{
		id: '14.17',
		quote: 'orchestration, persistent context',
		surface: 'coach',
		meets: ['src/lib/server/agent/turn.ts', 'src/lib/server/agent/memory'],
		proof: [
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 3: a rejection’s reason reaches the next turn’s get_coach_proposals and the memory panel'
			},
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 8: a reload keeps the conversation and its proposal, in Coach and in the inbox'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/summaries.test.ts',
				title: 'summarises a segment at its message limit and opens the next with the summary alone'
			},
			// #692: the summary made ahead completes with its note in one transaction, so a send that
			// meets it mid-save waits for it, uses its note and makes no second summary.
			{
				kind: 'integration',
				file: 'tests/integration/coach/first-words.test.ts',
				title:
					'a send never finds the summary ahead finished before its note is stored, so makes no second summary'
			}
		],
		gap: {
			why: 'The context carries over a long conversation through a summary per segment, and the race between a send and the summary made ahead is proven (first-words.test.ts). Two faults of that rollover are open (docs/known-issues.md): a send can be refused as busy behind a summary made ahead, when a run started since on another conversation, or a review’s write-up, ends its wait, or after a crash mid-summary leaves its run `running` (the next send waits 75 s, and is busy until that run is 210 s old); and a summary whose note fails to save fails the send, though a summary is meant never to fail a turn (summaries.test.ts asserts that failure as it stands: the send ends in an error, and the next one summarises again).',
			closes:
				'The wait in `settle` (src/lib/server/agent/rollover.ts) reads this conversation’s summary run and honours the stale limit, with first-words.test.ts cases for a run on another conversation and a stale running summary; and a note that fails to save leaves the turn answering without the summary, asserted in summaries.test.ts.',
			who: 'agent'
		}
	},
	{
		id: '14.18',
		quote: 'structured outputs',
		surface: 'coach',
		meets: ['src/lib/server/services/coach/proposals.ts'],
		proof: [
			{
				kind: 'integration',
				file: PROPOSALS,
				title: 'refuses an invalid payload with every field at fault, and stores nothing'
			},
			{
				kind: 'live',
				file: 'tests/live/coach.live.test.ts',
				title: '2. proposal and rejection: a valid draft at effort high, and the reason read back'
			}
		],
		gap: {
			why: "The schema checks are proven on the MockProvider's scripted payloads; whether the real model's proposals pass them is asserted only by the live suite, which has never been run against the real model.",
			closes: 'A recorded run of `LIVE_LLM=1 pnpm test:live` in which conversation 2 passes',
			who: 'owner'
		}
	},
	{
		id: '14.19',
		quote: '**separation between recommendations and committed changes**',
		surface: 'coach',
		meets: [
			'src/lib/server/services/coach/proposals.ts',
			'docs/adr/0014-coach-memory-proposals.md'
		],
		proof: [
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 2: change today’s workout, Accept, and Train shows the new version with the why'
			},
			{
				kind: 'integration',
				file: PROPOSALS,
				title: 'takes only the id, and runs the stored proposal’s applier in its own transaction'
			}
		]
	},
	{
		id: '14.20',
		quote: 'Local storage: IndexedDB',
		surface: 'screen',
		meets: ['src/lib/client/workout/store.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-log.e2e.ts',
				title:
					'logging never waits for the network: with every /api request aborted, rows complete in the same frame'
			}
		]
	},
	{
		id: '14.21',
		quote: 'offline logging, sync',
		surface: 'screen',
		meets: ['src/lib/client/workout/sync.ts', 'src/lib/server/services/workouts/sync.ts'],
		proof: [
			// #686: a workout started, logged set by set and finished with the network off, then
			// synced once: Postgres holds exactly its sets, and a replay of the batch is all duplicates.
			{
				kind: 'e2e',
				file: OFFLINE_JOURNEY,
				title:
					'a whole workout with the network off, from its start to Done: every set of two exercises, then synced once, and Postgres holds exactly those sets'
			},
			{
				kind: 'e2e',
				file: OFFLINE_JOURNEY,
				title:
					'four sets logged offline, one edited and one deleted: they survive a reload, sync once with the final values, and every replay is a duplicate'
			},
			{ kind: 'model', file: 'verification/workout-sync/WorkoutSync.tla' }
		]
	},
	{
		id: '14.22',
		quote: 'Infra: secure hosting',
		surface: 'system',
		meets: [
			'vercel.json',
			'src/lib/server/security-headers.ts',
			'.github/workflows/post-deploy-smoke.yml'
		],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'pages carry Server-Timing, a request id and security headers'
			},
			{ kind: 'e2e', file: PLATFORM, title: 'a Content-Security-Policy is sent and enforced' }
		],
		gap: {
			why: "Production's app traffic still runs as the database owner role neondb_owner, not the least-privilege coach_app_prod, and the owner's direct URL stays in Vercel's runtime environment (docs/known-issues.md). The headers and CSP these tests pin are checked on the Node build in CI.",
			closes:
				"The owner switches production's DATABASE_URL to coach_app_prod (docs/deployment.md, 'Least-privilege runtime role')",
			who: 'owner'
		}
	},
	{
		id: '14.23',
		quote: 'environment separation',
		surface: 'system',
		meets: [
			'scripts/vercel-build.sh',
			'src/lib/server/auth/relying-party.ts',
			'docs/deployment.md'
		],
		proof: [
			{
				kind: 'unit',
				file: VERCEL_BUILD,
				title: 'migrates preview and production databases before building'
			},
			{
				kind: 'unit',
				file: 'src/lib/server/auth/relying-party.test.ts',
				title: 'refuses every other host, scheme or port, pointing at the real sign-in URL'
			}
		],
		gap: {
			why: "The tests show the code tells the environments apart: a preview uses its own host as relying party while production accepts only coach.nikocruz.com, and a build migrates a deployed environment only with a direct database URL. They do not show that Preview and Production hold different databases and secrets. That is Vercel configuration (docs/deployment.md, 'Env vars': each points at its own Neon branch, `production` and `preview`), which no test or checked record covers.",
			closes:
				"The owner records in docs/deployment.md, from Vercel's Environment Variables page, that DATABASE_URL and DATABASE_URL_UNPOOLED differ between Production and Preview (names and targets only, no values)",
			who: 'owner'
		}
	},
	{
		id: '14.24',
		// The environment half of the PRD's words is 14.23; this row is CI/CD.
		quote: 'separation, CI/CD',
		surface: 'process',
		meets: [
			'.github/workflows/ci.yml',
			'vercel.json',
			'scripts/vercel-build.sh',
			'.github/workflows/post-deploy-smoke.yml'
		],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'run test:unit, test:integration and db:explain once each, unit tests apart'
			},
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'runs the heavy jobs only on a full run, after the scope job, and no other job'
			},
			{
				kind: 'unit',
				file: VERCEL_BUILD,
				title: 'deploys main from Git, and no other branch'
			},
			{
				kind: 'record',
				file: 'docs/deployment.md',
				text: 'A deployment only starts serving after its build succeeds'
			},
			{ kind: 'record', file: 'scripts/traceability/full-run.ts', text: 'failed: []' }
		]
	},
	{
		id: '14.25',
		quote: 'monitoring/error reporting',
		surface: 'system',
		meets: [
			'src/lib/server/observability/logger.ts',
			'src/routes/api/client-errors',
			'.github/workflows/production-probe.yml'
		],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'server errors are logged with a request id and recorded'
			},
			{
				kind: 'e2e',
				file: PLATFORM,
				title: 'browser errors are reported to the server and recorded'
			}
		]
	},
	{
		id: '14.26',
		// Migrations on deploy; the monitoring words are 14.25's, and backups 14.27's.
		quote: 'migrations, automated',
		surface: 'system',
		meets: ['scripts/vercel-build.sh', 'scripts/db-migrate.ts'],
		proof: [
			{
				kind: 'unit',
				file: VERCEL_BUILD,
				title: 'migrates preview and production databases before building'
			},
			{
				kind: 'unit',
				file: VERCEL_BUILD,
				title: 'retries a failed migration and builds once one attempt succeeds'
			},
			{
				kind: 'unit',
				file: VERCEL_BUILD,
				title: 'refuses to build a deployed environment without a direct database URL'
			}
		],
		gap: {
			why: 'The tests run scripts/vercel-build.sh with a stub pnpm, so they prove the order (migrate, then build), the retry and the refusal without a direct URL, not a migration reaching a deployed database. The 2026-11-29 production build failed on a dropped connection in `pnpm db:migrate`, which had no retry; #663 added one, and the post-deploy smoke passed on its merge, 1726fff2 (run 47449767718, 2026-12-04), but no record in the repository shows a deployed build’s `pnpm db:migrate` applying a migration.',
			closes:
				'A deployed build’s log line `db:migrate: N new migration(s) applied`, for a release that carries a migration, recorded in docs/deployment.md with its deployment',
			who: 'agent'
		}
	},
	{
		id: '14.27',
		quote: 'automated backups',
		surface: 'system',
		meets: ['vercel.json', 'src/routes/api/cron/backup', '.github/workflows/backup.yml'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/cron.e2e.ts',
				title: 'the bearer runs one verified backup whose file matches Postgres'
			},
			{
				kind: 'unit',
				file: VERCEL_BUILD,
				title: 'runs the backup and COROS crons at most daily, on cron routes that fit Hobby'
			}
		],
		gap: {
			why: "Both automated backups are off in production: the daily cron answers 503 until BLOB_READ_WRITE_TOKEN, CRON_SECRET and a valid BACKUP_ENCRYPTION_KEY are set, and the nightly Backup workflow (run 47267898178, 2026-12-04) passes but skips its dump, encrypt and upload steps for missing secrets, so no automated backup is taken. Only Neon's 6-hour point-in-time window protects the data.",
			closes:
				"The owner sets the three secrets and Profile's Backups row (or `backup_runs`) shows a succeeded production run",
			who: 'owner'
		}
	},
	{
		id: '14.28',
		quote: 'Document decisions and tradeoffs.',
		surface: 'process',
		meets: ['docs/decisions.md', 'docs/adr/README.md'],
		proof: [
			{
				kind: 'record',
				file: 'docs/decisions.md',
				text: 'A short log of what was decided and why.'
			},
			{
				kind: 'unit',
				file: 'scripts/adr-index.test.ts',
				title: 'passes when every ADR has one row with a status, a placeholder number included'
			}
		]
	}
];
