/** M9, final QA and production release: its three acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M9.1',
		quote:
			'Full e2e suite green on Chromium + WebKit, iPhone and desktop viewports, against a production-like deployment.',
		surface: 'process',
		meets: ['playwright.config.ts', 'scripts/ci-legs.ts', 'e2e/projects.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title:
					'cover every Chromium group of e2e/projects.ts but alone, and WebKit only through the journeys'
			}
		],
		gap: {
			why: 'No run has been green. The nightly on the current head (CI run 47404061725, e66acfbd) fails 5 Chromium tests (profile-goals, profile-specifics, today-plan, today-desktop, workout-prepaint.desktop). WebKit runs only the journey specs in CI, never the iPhone or serial suites; there is no desktop WebKit project; and no full-suite run against a deployment (`E2E_TEST_AUTH=1` with `E2E_BASE_URL`) is recorded, only the signed-out smoke specs against production. Vercel’s production build of main’s head failed on 2026-11-29 and the post-deploy smoke check has been red since, so there is no production-like deployment of the current head to run against',
			closes:
				'One recorded run of every project on both engines against the production build (or a preview with test routes), all green, its run URL and head SHA in docs/milestones.md',
			who: 'agent'
		}
	},
	{
		id: 'M9.2',
		quote: 'Restore drill from an encrypted backup into a Neon branch documented with timestamps.',
		surface: 'process',
		meets: ['scripts/backup-restore.ts', 'scripts/backup/restore.ts', 'docs/deployment.md'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/backup/restore-cli.test.ts',
				title: 'restores a backup:run file into a blank database and prints the timing table'
			},
			{
				kind: 'integration',
				file: 'tests/integration/backup/roundtrip.test.ts',
				title: 'reproduces every row, count and sequence, and the next identity value'
			},
			{ kind: 'record', file: 'docs/deployment.md', text: '## Restore drill (into a Neon branch)' }
		],
		gap: {
			why: 'The drill has not been run: the timings table under "Restore drill" in docs/deployment.md is blank (plan/queue.md, m9/59-restore-drill-record). It needs the backup key from the password manager, and production backups are not yet confirmed to run (backup-secrets). The restore CLI and its round trip are proven only on a local test database',
			closes:
				'The owner runs the drill on a Neon branch and fills the table with each step’s UTC times, RPO and RTO',
			who: 'owner'
		}
	},
	{
		id: 'M9.3',
		quote: 'Owner sign-off on the deployed app.',
		surface: 'process',
		meets: [],
		proof: [],
		gap: {
			why: 'No sign-off is recorded (plan/queue.md, m9/62-signoff-record); the owner’s UI review against the Paper design (ui-signoff) is also open',
			closes:
				'The owner’s sign-off, with the head SHA it covers, recorded under M9 in docs/milestones.md',
			who: 'owner'
		}
	}
];
