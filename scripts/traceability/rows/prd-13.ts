/** PRD §13, authentication and privacy. */
import type { Context, Requirement, RowGap } from '../types.ts';

const AUTH = 'e2e/auth.e2e.ts';
const ACCESS = 'e2e/access.e2e.ts';
const SIGNIN = 'tests/integration/auth/signin.test.ts';
const SESSIONS = 'tests/integration/auth/sessions.test.ts';

/** The emailed sign-in link: dropped by the owner, its code removed, still in the verbatim PRD. */
const EMAIL_LINK_DROPPED: RowGap = {
	why: "The owner dropped the emailed sign-in link on 2026-11-07 and its code was removed on 2026-11-28 (docs/decisions.md, ADR 0011 superseded); no route, mailer or link store exists. The PRD is the owner's brief kept verbatim, so it still asks for the link.",
	closes:
		'The owner records the PRD paragraph as withdrawn (or asks for the link again, which makes this an agent row)',
	who: 'decision'
};

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '13.1',
		quote: 'Strictly private.',
		surface: 'system',
		meets: ['src/lib/server/auth/guard.ts', 'src/lib/server/security-headers.ts'],
		proof: [
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'every app page redirects to sign-in with a safe same-origin return path'
			},
			{
				kind: 'unit',
				file: 'src/lib/server/security-headers.test.ts',
				title: 'is exactly the eight dynamic and prerendered security headers'
			}
		]
	},
	{
		id: '13.2',
		quote: 'Secure auth; **passkeys (WebAuthn) primary**',
		surface: 'screen',
		meets: [
			'src/lib/server/auth/passkeys.ts',
			'src/lib/server/auth/webauthn.ts',
			'src/routes/AuthScreen.svelte'
		],
		proof: [
			{
				kind: 'e2e',
				file: AUTH,
				title: 'sign-in with a passkey returns to the page that asked for it'
			},
			{
				kind: 'e2e',
				file: AUTH,
				title: 'conditional UI: the passkey offered in autofill signs in without a tap'
			}
		]
	},
	{
		id: '13.3',
		quote: 'secure recovery mechanism',
		surface: 'screen',
		meets: [
			'src/lib/server/auth/recovery.ts',
			'src/lib/server/auth/recovery-codes.ts',
			'src/routes/recover'
		],
		proof: [
			{
				kind: 'e2e',
				file: AUTH,
				title: 'a recovery code burns, forces a new passkey, then works as a full session'
			},
			{
				kind: 'integration',
				file: 'tests/integration/auth/recovery.test.ts',
				title: 'sign in once each, into a restricted 15-minute session'
			}
		]
	},
	{
		id: '13.4',
		quote: 'no public registration',
		surface: 'system',
		meets: ['src/lib/server/auth/setup.ts'],
		proof: [
			{ kind: 'e2e', file: ACCESS, title: 'the allow-list stays reachable' },
			{
				kind: 'integration',
				file: 'tests/integration/auth/setup.test.ts',
				title: 'closes for good once the first passkey exists'
			}
		]
	},
	{
		id: '13.5',
		quote: "restricted to the owner's account",
		surface: 'system',
		meets: ['src/lib/server/auth/passkeys.ts', 'src/lib/server/auth/sessions.ts'],
		proof: [
			{
				kind: 'integration',
				file: SIGNIN,
				title:
					'refuses unknown passkeys, other origins, the production RP and missing user verification'
			}
		]
	},
	{
		id: '13.6',
		quote: 'secure sessions',
		surface: 'system',
		meets: [
			'src/lib/server/auth/sessions.ts',
			'src/lib/server/auth/cookies.ts',
			'src/lib/server/auth/csrf.ts'
		],
		proof: [
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'a forged or stale session cookie is refused and cleared'
			},
			{
				kind: 'integration',
				file: SESSIONS,
				title: 'slide forward at most once a day and never past the absolute cap'
			},
			{
				kind: 'unit',
				file: 'src/lib/server/auth/cookies.test.ts',
				title: 'is __Host-session; HttpOnly; Secure; SameSite=Lax; Path=/ over HTTPS'
			}
		]
	},
	{
		id: '13.7',
		quote: 'every backend endpoint protected',
		surface: 'system',
		meets: ['src/lib/server/auth/guard.ts', 'src/lib/server/auth/routes.ts'],
		proof: [
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'every /api endpoint outside the allow-list answers 401 JSON, for every method'
			},
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'a scheduled job answers only its bearer: 401 signed out, and GET alone'
			},
			{ kind: 'e2e', file: ACCESS, title: 'JSON endpoints need the app’s own Origin' }
		]
	},
	{
		id: '13.8',
		quote: 'secrets stored securely',
		surface: 'system',
		meets: [
			'scripts/secrets-scan.ts',
			'src/lib/server/auth/tokens.ts',
			'src/lib/server/auth/recovery-codes.ts'
		],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/secrets-scan.test.ts',
				title: 'finds each format in a file and in a deleted file'
			},
			{
				kind: 'unit',
				file: 'scripts/secrets-scan.test.ts',
				title: 'scans the tree and the full history in the lint job'
			},
			{
				kind: 'integration',
				file: 'tests/integration/auth/setup.test.ts',
				title: 'creates the owner, the first passkey, 10 hashed recovery codes and a session'
			}
		]
	},
	{
		id: '13.9',
		quote: 'AI credentials never reach the frontend',
		surface: 'system',
		meets: ['scripts/client-secret-scan.ts', 'scripts/check-budgets.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'scripts/ci-workflow.test.ts',
				title: 'builds both targets and runs the budgets with a canary ANTHROPIC_API_KEY'
			},
			{
				kind: 'unit',
				file: 'scripts/client-secret-scan.test.ts',
				title: 'flags a planted SDK chunk, a key and the canary, without repeating the key'
			}
		]
	},
	{
		id: '13.10',
		quote: 'protect personal data',
		surface: 'system',
		meets: ['src/lib/server/observability/redact.ts', 'src/lib/server/db/runtime-grants.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/client-errors.test.ts',
				title: 'stores a report without its bearer token, email address or query strings'
			},
			{
				kind: 'integration',
				file: 'tests/integration/security/runtime-role.test.ts',
				title: 'has every table and sequence right, and nothing more'
			}
		],
		gap: {
			why: "The least-privilege runtime role is built and tested, but production still connects as neondb_owner, and the owner's direct URL stays in Vercel's runtime environment (docs/known-issues.md, docs/deployment.md 'Least-privilege runtime role').",
			closes:
				"The owner switches production's DATABASE_URL to coach_app_prod and records `select current_user` from production in docs/deployment.md",
			who: 'owner'
		}
	},
	{
		id: '13.11',
		quote: 'backups and recovery',
		surface: 'system',
		meets: [
			'src/lib/server/services/backups/run.ts',
			'src/routes/api/cron/backup',
			'scripts/backup-restore.ts'
		],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/cron.e2e.ts',
				title: 'the bearer runs one verified backup whose file matches Postgres'
			},
			{
				kind: 'integration',
				file: 'tests/integration/backup/roundtrip.test.ts',
				title: 'reproduces every row, count and sequence, and the next identity value'
			},
			{
				kind: 'integration',
				file: 'tests/integration/backup/restore-cli.test.ts',
				title: 'restores a backup:run file into a blank database and prints the timing table'
			}
		],
		gap: {
			why: 'Backup and restore work against a test database, but production takes no backup: the daily cron is off until BLOB_READ_WRITE_TOKEN, CRON_SECRET and BACKUP_ENCRYPTION_KEY are set, which the owner has not confirmed, and the nightly Backup workflow passed on 2026-12-04 (run 47267898178) but skipped its dump, encrypt and upload steps because its secrets are not set, so no automated backup is taken. The restore drill table in docs/deployment.md is empty: no backup has been restored into a Neon branch.',
			closes:
				"The owner sets the three secrets, a production backup run is logged as succeeded, and the restore drill's table in docs/deployment.md is filled with its UTC times (M9 criterion 2)",
			who: 'owner'
		}
	},
	{
		id: '13.12',
		quote: 'Use established auth libraries — no hand-rolled crypto/protocols.',
		surface: 'system',
		meets: ['src/lib/server/auth/webauthn.ts', 'src/lib/server/auth/tokens.ts'],
		proof: [
			{
				kind: 'integration',
				file: SIGNIN,
				title: 'verifies a real assertion, updates the counter and issues a new session'
			},
			{
				kind: 'integration',
				file: SIGNIN,
				title: 'refuses a signature counter that goes backwards (cloned authenticator)'
			},
			{
				kind: 'record',
				file: 'docs/adr/0006-in-app-passkey-auth.md',
				text: 'doing all WebAuthn work'
			}
		],
		gap: {
			why: "The tests show sign-in verifies a real assertion and refuses a cloned authenticator, and ADR 0006 records that SimpleWebAuthn does all WebAuthn work. A record proves the decision, not the practice: no check fails if hand-rolled WebAuthn or signature code is added to src/lib/server/auth. Today the app's own code uses only node:crypto's random values, SHA-256 and timingSafeEqual (tokens.ts, recovery-codes.ts, cron.ts).",
			closes:
				'A guard test in scripts/ that reads src/lib/server/auth and fails on a node:crypto import beyond randomBytes, createHash and timingSafeEqual, or on WebAuthn verification outside @simplewebauthn/server',
			who: 'agent'
		}
	},
	{
		id: '13.13',
		quote: 'Hidden URLs are not security.',
		surface: 'system',
		meets: ['src/lib/server/auth/routes.ts', 'src/lib/server/auth/guard.ts'],
		proof: [
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'unknown URLs: pages redirect to sign-in, /api answers 401'
			},
			{ kind: 'e2e', file: ACCESS, title: 'finds every route on disk' }
		]
	},
	{
		id: '13.14',
		quote: '**Email sign-in link** (owner request, 2026-11-06): a second way in, next to passkeys.',
		surface: 'screen',
		meets: [],
		proof: [],
		gap: EMAIL_LINK_DROPPED
	},
	{
		id: '13.15',
		quote:
			'"Email me a sign-in link" sends a one-time link only ever to the owner\'s address, which is configuration (`OWNER_EMAIL`), never taken from the request',
		surface: 'system',
		meets: [],
		proof: [],
		gap: EMAIL_LINK_DROPPED
	},
	{
		id: '13.16',
		quote: 'Links are single-use, expire after 15 minutes, are stored only as hashes',
		surface: 'system',
		meets: [],
		proof: [],
		gap: EMAIL_LINK_DROPPED
	},
	{
		id: '13.17',
		quote: 'need one tap to sign in, so mail scanners that open links cannot use them',
		surface: 'screen',
		meets: [],
		proof: [],
		gap: EMAIL_LINK_DROPPED
	},
	{
		id: '13.18',
		quote:
			'A link gives a full session, but the actions that already need step-up re-authentication (adding or removing passkeys, new recovery codes, signing out other devices) still require a passkey.',
		surface: 'system',
		meets: [],
		proof: [],
		gap: {
			...EMAIL_LINK_DROPPED,
			why: `${EMAIL_LINK_DROPPED.why} Step-up itself exists for passkey sessions (src/lib/server/auth/reauth.ts, e2e/reauth.e2e.ts); only the link session it was to govern is gone.`
		}
	},
	{
		id: '13.19',
		quote:
			"Mail goes through Resend (free tier); without its key or the owner's address the option is switched off.",
		surface: 'system',
		meets: [],
		proof: [],
		gap: EMAIL_LINK_DROPPED
	}
];
