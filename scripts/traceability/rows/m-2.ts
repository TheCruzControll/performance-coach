/** Milestone M2, authentication and profile: its numbered acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

const ACCESS = 'e2e/access.e2e.ts';
const AUTH = 'e2e/auth.e2e.ts';
const VERCEL = 'scripts/vercel-build.test.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M2.1',
		quote:
			'Playwright: sign in through the supported auth test flow; unauthenticated requests to app routes redirect and to `/api/*` return 401.',
		surface: 'system',
		meets: [
			'src/lib/server/auth/webauthn.ts',
			'src/lib/server/auth/guard.ts',
			'src/lib/server/auth/routes.ts'
		],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/auth.setup.ts',
				title: 'owner completes first-run setup with a real passkey'
			},
			{
				kind: 'e2e',
				file: AUTH,
				title: 'sign-in with a passkey returns to the page that asked for it'
			},
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'every app page redirects to sign-in with a safe same-origin return path'
			},
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'every /api endpoint outside the allow-list answers 401 JSON, for every method'
			}
		]
	},
	{
		id: 'M2.2',
		quote:
			'Playwright: complete onboarding leaving every 1RM blank; profile persists across reload.',
		surface: 'screen',
		meets: [
			'src/routes/onboarding/[[step]]/+page.server.ts',
			'src/lib/server/services/profile/profile.ts'
		],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/onboarding.serial.e2e.ts',
				title:
					'a fight and a marathon, every 1RM blank: set up step by step, stored, and Today after'
			}
		]
	},
	{
		id: 'M2.3',
		quote:
			'Integration: profile, goals (with priorities) and preferences round-trip through services.',
		surface: 'system',
		meets: [
			'src/lib/server/services/profile/profile.ts',
			'src/lib/server/services/profile/goals.ts',
			'src/lib/server/services/profile/sections.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/profile/profile.test.ts',
				title: 'returns every section the services saved'
			},
			{
				kind: 'integration',
				file: 'tests/integration/profile/goals.test.ts',
				title: 'reorders priorities, persists the ranking and records who moved what'
			},
			{
				kind: 'integration',
				file: 'tests/integration/profile/sections.test.ts',
				title: 'round-trips likes and dislikes; the same exercise cannot be both'
			}
		]
	},
	{
		id: 'M2.4',
		quote: 'Security review of auth code (no hand-rolled crypto; secrets server-side only).',
		surface: 'process',
		meets: ['docs/security.md', 'scripts/client-secret-scan.ts'],
		proof: [
			{
				kind: 'record',
				file: 'docs/security.md',
				text: 'Production cutover review (OWASP ASVS 4.0.3, level 2: V2 and V3)'
			},
			{
				kind: 'record',
				file: 'docs/security.md',
				text: "app's own code uses `node:crypto` only for randomness, SHA-256 and `timingSafeEqual`."
			}
		]
	},
	{
		id: 'M2.5',
		quote: 'Screens designed for empty, loading, error states on an iPhone viewport.',
		surface: 'screen',
		meets: ['src/routes/(app)/profile/[section]', 'src/routes/ErrorView.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/profile-injuries.serial.e2e.ts',
				title: 'with nothing saved, Injuries says there is nothing to work around'
			},
			{
				kind: 'e2e',
				file: 'e2e/profile-equipment.serial.e2e.ts',
				title: 'the editor arrives under the title without moving anything'
			},
			{
				kind: 'e2e',
				file: 'e2e/profile-equipment.serial.e2e.ts',
				title: 'an editor that does not load shows a designed error, and Retry loads it'
			},
			{
				kind: 'e2e',
				file: 'e2e/today.serial.e2e.ts',
				title:
					'a setup read that fails is one statement with Try again inside the shell, which recovers'
			}
		],
		gap: {
			why: 'The criterion asks for empty, loading and error states on the M2 screens; the cited specs are a sample of three: the empty state of Injuries, the loading and error states of the shared Profile editor (Equipment), and the error state of Today’s setup read. No list of the M2 screens (sign-in, setup, each onboarding step, Today, each Profile section) says which of the three states each one has, or why one does not apply, so what the sample leaves out is not known.',
			closes:
				'A table of the M2 screens against empty, loading and error, each cell a spec that renders the state on the iPhone viewport or a reason it does not apply',
			who: 'agent'
		}
	},
	{
		id: 'M2.6',
		quote:
			'Sign-out clears everything the device holds for the account (Cache Storage entries other than the versioned app shell, and any IndexedDB data once it exists); `/api/vitals` and `/api/client-errors` require a session; then, and only then, the same PR removes the production guards in `vercel.json` (docs/deployment.md) and adds a post-deploy smoke check.',
		surface: 'system',
		meets: [
			'src/routes/api/auth/signout',
			'src/lib/server/auth/sessions.ts',
			'.github/workflows/post-deploy-smoke.yml',
			'vercel.json'
		],
		proof: [
			{
				kind: 'e2e',
				file: AUTH,
				title: 'sign-out clears the session cookie, account caches and IndexedDB, keeps preferences'
			},
			{
				kind: 'e2e',
				file: 'e2e/signout.e2e.ts',
				title: 'WebKit: sign-out clears the cookie, account caches and IndexedDB, keeps preferences'
			},
			{
				kind: 'e2e',
				file: ACCESS,
				title: '/api/vitals and /api/client-errors refuse telemetry without a session'
			},
			{ kind: 'unit', file: VERCEL, title: 'deploys main from Git, and no other branch' },
			{
				kind: 'unit',
				file: VERCEL,
				title: 'has no ignored build step that could skip a production build'
			},
			{
				kind: 'unit',
				file: VERCEL,
				title: 'runs on a deployment status only for a deployment Vercel created'
			},
			// PR #50 (merge b708ab3a) removed the guards, added the smoke workflow and the WebKit
			// sign-out spec together, after the routes' session rule (04ce90f8).
			{
				kind: 'record',
				file: 'docs/milestones.md',
				text: 'Done: production cutover (criterion 6), PR #50, merged 2026-11-06 as `b708ab3`. It removes the `vercel.json` guards'
			}
		]
	},
	{
		id: 'M2.7',
		quote:
			'Email sign-in link: Playwright requests a link from the sign-in screen, reads it from the test mail adapter, taps to sign in and lands on Today; integration tests on real Postgres refuse a used, expired, concurrently used or merely prefetched link; the request never carries an address and only `OWNER_EMAIL` is ever mailed; requests are rate-limited; adding a passkey after a link sign-in still asks for a passkey; without `RESEND_API_KEY` or `OWNER_EMAIL` the option is hidden and the endpoint answers 404.',
		surface: 'screen',
		meets: [],
		proof: [],
		gap: {
			why: 'The owner dropped the emailed sign-in link on 2026-11-07, and its configuration, mailer, link storage and service were removed on 2026-11-28; the criterion (and PRD §13’s mention) still asks for it, and an empty email_sign_in_links table remains.',
			closes:
				'The owner confirms the drop and docs/milestones.md strikes criterion 7 (and the PRD stops asking for it), or the feature is rebuilt.',
			who: 'decision'
		}
	},
	{
		id: 'M2.8',
		quote:
			"Desktop: at 1440 × 900 the shell (a navigation rail) and every M2 screen are laid out for the width, with Playwright desktop specs and screenshots in CI on Chromium and WebKit; the iPhone viewport and its specs are unchanged; no route's initial JS grows past its budget.",
		surface: 'screen',
		meets: ['src/routes/(app)/AppShell.svelte', 'src/lib/ui/styles/layout.css'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/shell.desktop.e2e.ts',
				title: 'is a full-height rail on the canvas at the left'
			},
			{
				kind: 'e2e',
				file: 'e2e/profile-desktop.serial.e2e.ts',
				title: 'Profile shows its list beside About this app, behind a hairline'
			},
			{
				kind: 'e2e',
				file: 'e2e/onboarding-desktop.serial.e2e.ts',
				title:
					'welcome to review with the keyboard alone, each step a card with its actions in view'
			},
			{ kind: 'measured', file: 'docs/performance.md', text: 'budgets: all within budget' },
			{
				kind: 'unit',
				file: 'scripts/playwright-config.test.ts',
				title: 'local: the config’s projects, as CI loads them'
			}
		],
		gap: {
			why: "The desktop specs run on Chromium only: the owner dropped the desktop WebKit project on 2026-11-07 (#190) because their desktop browser is Chrome, but the criterion still asks for WebKit. The desktop real-device item (docs/testing.md, item 7) last passed on 2026-11-06, before most desktop screens merged. 'The iPhone viewport and its specs are unchanged' is half pinned: scripts/playwright-config.test.ts fixes which specs each iPhone project runs (desktop specs kept out), not the viewport the projects use.",
			closes:
				'docs/milestones.md drops WebKit from criterion 8 as the owner decided, and the owner reruns real-device item 7 on the current deployment and records it.',
			who: 'decision'
		}
	}
];
