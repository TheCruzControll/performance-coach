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
		meets: ['plan/queue.md', 'CLAUDE.md'],
		proof: [
			{
				kind: 'record',
				file: 'plan/queue.md',
				text: 'The loop cannot do these. Each stays here until the owner does it and marks it `merged` or removes the row.'
			},
			{
				kind: 'record',
				file: 'CLAUDE.md',
				text: "Merge only through `feature-slice`'s gate. Never push to `main` directly and never force-push."
			}
		]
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
		]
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
		]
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
