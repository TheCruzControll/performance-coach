/** PRD §22, the constraints on how the work is carried out. */
import type { Context, Requirement } from '../types.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '22.1',
		quote: 'Make sensible engineering decisions and document them.',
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
				title:
					'has no gap in the repository beyond the known-gaps list, and every listed gap still holds'
			}
		]
	},
	{
		id: '22.2',
		quote:
			"Ask before actions requiring the owner's credentials, paid services, external account permissions, or irreversible changes.",
		surface: 'process',
		meets: [
			'plan/queue.md',
			'CLAUDE.md',
			'.claude/skills/feature-slice/SKILL.md',
			'.claude/skills/run-queue/SKILL.md'
		],
		proof: [
			{
				kind: 'record',
				file: '.claude/skills/feature-slice/SKILL.md',
				text: '**Stop for the owner** when the slice needs a secret, a real device, a product decision, or a migration that drops or rewrites existing data.'
			},
			{
				kind: 'record',
				file: '.claude/skills/run-queue/SKILL.md',
				text: 'Stop the loop, and tell the owner why, when any of these is true:'
			},
			{
				kind: 'record',
				file: 'plan/queue.md',
				text: 'The loop cannot do these. Each stays here until the owner does it and marks it `merged` or removes the row.'
			}
		],
		gap: {
			why: 'The two skills hold the stop rules, and plan/queue.md’s Waiting on the owner section shows rows held for the owner; but both are instructions to an agent and nothing checks that the agent stopped. The rules name secrets, real devices, product decisions and data-dropping migrations; neither skill names paid services or external account permissions. CLAUDE.md’s merge line is about a merge, which the owner allowed once under the gate (every merge to main deploys production)',
			closes:
				'The two skills name paid services and external account permissions among the stop cases, and the owner accepts the queue’s owner rows, which show each stop, as the record of the practice',
			who: 'agent'
		}
	},
	{
		id: '22.3',
		quote: 'Never invent credentials',
		surface: 'process',
		meets: ['src/lib/server/env.ts', 'scripts/secrets-scan.ts'],
		proof: [
			{
				kind: 'record',
				file: 'plan/queue.md',
				text: 'Needs `BACKUP_ENCRYPTION_KEY`, `BLOB_READ_WRITE_TOKEN` and `CRON_SECRET` in Vercel.'
			},
			{
				kind: 'unit',
				file: 'src/lib/server/env.test.ts',
				title: 'lists every invalid variable at once'
			}
		],
		gap: {
			why: 'The queue row records that the owner must supply the backup key, the Blob token and the cron secret, which shows the credentials were not made up. The env test checks that malformed values are reported; it says nothing about invented ones. scripts/secrets-scan.ts finds committed secrets, not a fabricated one. No check tells an invented credential from the owner’s',
			closes:
				'A check that no secret variable has a default or fixture value in env.ts, .env.example or the workflows beyond the canary and example.test fixtures, or the owner accepts the queue rows as the record',
			who: 'decision'
		}
	},
	{
		id: '22.4',
		quote: 'claim an integration/deployment exists without verifying it',
		surface: 'process',
		meets: ['.github/workflows/post-deploy-smoke.yml', '.github/workflows/production-probe.yml'],
		proof: [
			{
				kind: 'record',
				file: 'docs/known-issues.md',
				text: 'Open problems, stale docs and claims nobody has verified.'
			},
			{
				kind: 'record',
				file: 'docs/deployment.md',
				text: 'checks the domain from outside, signed out, with no secrets'
			}
		],
		gap: {
			why: 'The post-deploy smoke and the production probe verify a deployment from outside, but a verification that fails is not acted on: Vercel’s production build of main’s head failed on 2026-11-29 and the smoke check has been red since, and production still serves ef9022e. docs/known-issues.md, which exists for claims nobody has verified, records neither; docs/deployment.md still describes every merge as deploying production',
			closes:
				'The production build fixed and the smoke check green on main’s head, or the failure recorded in docs/known-issues.md until it is',
			who: 'agent'
		}
	},
	{
		id: '22.5',
		quote: 'If blocked, build everything possible and state clearly what remains blocked.',
		surface: 'process',
		meets: ['plan/queue.md', 'docs/known-issues.md'],
		proof: [
			{ kind: 'record', file: 'plan/queue.md', text: '## Waiting on the owner' },
			{
				kind: 'record',
				file: 'docs/milestones.md',
				text: 'The live suite (`pnpm test:live`) has never run against the real model'
			}
		]
	}
];
