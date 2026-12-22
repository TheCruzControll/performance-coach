/** PRD §1, product overview. */
import type { Context, Requirement } from '../types.ts';

const ACCESS = 'e2e/access.e2e.ts';
const PROGRAM_JOURNEY = 'e2e/program-journey.serial.e2e.ts';
const BLANK_1RM_JOURNEY =
	'blank 1RMs: onboarding, a week-1 baseline program built from Today, a move and a one-off swap, all in History and persisted';
const STRENGTH_JOURNEY =
	'journey 1: Today → log with weight, reps and RPE → rest → plates → a machine swap → a refresh restores exactly → finish → History, exercise history and Done';
const WEEKLY_JOURNEY =
	'journey: log today’s last session → review the week from Today → a half step and one left out → next week in Train, History and the inbox';
const COACH_JOURNEY = 'e2e/coach-journey.serial.e2e.ts';

export const CONTEXT: readonly Context[] = [
	{
		section: '1',
		quote: 'Two interconnected components:',
		why: 'Introduces the two numbered components, which have their own rows.'
	}
];

export const ROWS: readonly Requirement[] = [
	{
		id: '1.1',
		quote: 'A **private, single-user** AI performance coaching platform',
		surface: 'system',
		meets: ['src/lib/server/auth/setup.ts', 'src/routes/setup/+page.server.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/auth.setup.ts',
				title: 'owner completes first-run setup with a real passkey'
			},
			{ kind: 'e2e', file: ACCESS, title: 'the allow-list stays reachable' }
		]
	},
	{
		id: '1.2',
		quote: 'with a polished, mobile-first web app',
		surface: 'screen',
		meets: ['src/lib/ui/styles/tokens.css', 'src/routes/(app)/AppShell.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/shell.e2e.ts',
				title: 'shell renders with the bottom navigation inside the safe viewport'
			}
		],
		gap: {
			why: 'Mobile-first layout is proven by the iPhone specs, but "polished" is a judgement: no record shows the owner reviewed the screens and called them polished.',
			closes:
				'The owner reviews the screen gallery (.github/workflows/screen-gallery.yml) and records a dated sign-off in docs/reports/design-report.md.',
			who: 'owner'
		}
	},
	{
		id: '1.3',
		quote: "served from the owner's domain **nikocruz.com** (subdomain `coach.nikocruz.com`)",
		surface: 'system',
		meets: ['vercel.json', '.github/workflows/post-deploy-smoke.yml'],
		proof: [
			{
				kind: 'measured',
				file: 'docs/acceptance-criteria.md',
				text: '`curl -sI https://coach.nikocruz.com` answered `HTTP/2 200`'
			}
		]
	},
	{
		id: '1.4',
		quote: 'Only the owner may access it.',
		surface: 'system',
		meets: ['src/lib/server/auth/guard.ts', 'src/lib/server/auth/routes.ts', 'src/hooks.server.ts'],
		proof: [
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'every app page redirects to sign-in with a safe same-origin return path'
			},
			{
				kind: 'e2e',
				file: ACCESS,
				title: 'every /api endpoint outside the allow-list answers 401 JSON, for every method'
			},
			{
				kind: 'e2e',
				file: 'e2e/smoke/health.smoke.e2e.ts',
				title: 'signed out: an app page sends the visitor to sign-in, which renders'
			}
		]
	},
	{
		id: '1.5',
		quote: '**AI Performance Coach** — an agent that creates programs',
		surface: 'coach',
		meets: [
			'tool:create_training_program',
			'src/lib/server/services/programming/build.ts',
			'src/lib/domain/programming/generate.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-programming-proposals.test.ts',
				title: 'proposes M3’s preview for an onboarded owner, building nothing until accepted'
			}
		]
	},
	{
		id: '1.6',
		quote: 'analyzes performance',
		surface: 'coach',
		meets: ['src/lib/server/agent/tools/analytics.ts', 'src/lib/server/agent/tools/history.ts'],
		proof: [
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 1: how has my bench progressed: the facts and their sources are the sets Postgres holds'
			}
		]
	},
	{
		id: '1.7',
		quote: 'tracks progress',
		surface: 'coach',
		meets: ['src/lib/domain/analytics/metrics.ts', 'src/routes/(app)/progress'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/progress-strength.serial.e2e.ts',
				title: 'lifts, tonnage, muscle groups, RPE and PRs equal the oracles'
			},
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 1: how has my bench progressed: the facts and their sources are the sets Postgres holds'
			}
		]
	},
	{
		id: '1.8',
		quote: "continuously adapts programming from the owner's training history",
		surface: 'coach',
		meets: ['src/lib/domain/programming/results.ts', 'src/lib/server/agent/reviews'],
		proof: [{ kind: 'e2e', file: 'e2e/journey-weekly-review.serial.e2e.ts', title: WEEKLY_JOURNEY }]
	},
	{
		id: '1.9',
		quote: "the owner's training history and goals",
		surface: 'coach',
		meets: [
			'src/lib/server/services/periodisation/priority.ts',
			'src/lib/domain/programming/priority'
		],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/priority-replan.test.ts',
				title: 'a reorder proposes a goal_priority re-plan, starting today'
			},
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/priority-replan.test.ts',
				title: 'moving the marathon proposes'
			}
		]
	},
	{
		id: '1.10',
		quote: '**Training Application** — a mobile-first web app (iPhone first)',
		surface: 'screen',
		meets: ['src/routes/(app)/AppShell.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/shell.e2e.ts',
				title: 'shell renders with the bottom navigation inside the safe viewport'
			},
			{ kind: 'e2e', file: 'e2e/shell.e2e.ts', title: 'no screen scrolls sideways' }
		]
	},
	{
		id: '1.11',
		quote: 'to view workouts',
		surface: 'screen',
		meets: ['src/routes/(app)/today', 'src/routes/(app)/train'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/today-plan.serial.e2e.ts',
				title:
					'Today is the day: one Start, the one line, and the week as dots a tap away from any day'
			},
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY }
		]
	},
	{
		id: '1.12',
		quote: 'log sessions',
		surface: 'screen',
		meets: ['src/routes/workout/set-actions.ts', 'src/lib/server/services/workouts/sync.ts'],
		proof: [
			{ kind: 'e2e', file: 'e2e/journey-strength.serial.e2e.ts', title: STRENGTH_JOURNEY },
			{
				kind: 'e2e',
				file: 'e2e/journey-run-muay-thai.serial.e2e.ts',
				title: 'a structured run and a Muay Thai class: logged from Today, synced, and in History'
			}
		]
	},
	{
		id: '1.13',
		quote: 'track performance',
		surface: 'screen',
		meets: ['src/routes/(app)/progress'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/progress-strength.serial.e2e.ts',
				title: 'lifts, tonnage, muscle groups, RPE and PRs equal the oracles'
			}
		]
	},
	{
		id: '1.14',
		quote: 'talk to the coach',
		surface: 'screen',
		meets: ['src/routes/(app)/coach', 'src/lib/server/agent/turn.ts'],
		proof: [
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 8: a reload keeps the conversation and its proposal, in Coach and in the inbox'
			}
		]
	},
	{
		id: '1.15',
		quote:
			'It is also a first-class desktop browser app (owner request, 2026-11-06): every screen is laid out for a desktop window, not a stretched phone screen.',
		surface: 'screen',
		meets: ['src/routes/(app)/AppShell.svelte', 'src/lib/ui/styles/layout.css'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/main-screens.desktop.e2e.ts',
				title: 'every screen › scrolls nothing sideways from 1024 to 1920 px'
			},
			{
				kind: 'e2e',
				file: 'e2e/shell.desktop.e2e.ts',
				title: 'at 1440 px a readable screen is 560 px of text starting 200 px right of the rail'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-shell.desktop.e2e.ts',
				title:
					'the main column has the set alone, under a top line that spans the page, with no sideways scroll'
			},
			{
				kind: 'e2e',
				file: 'e2e/onboarding-desktop.serial.e2e.ts',
				title:
					'welcome to review with the keyboard alone, each step a card with its actions in view'
			}
		]
	},
	{
		id: '1.16',
		quote:
			'It must feel like a premium dedicated fitness product — **not** a generic chatbot with a tracker bolted on.',
		surface: 'screen',
		meets: ['src/lib/ui/styles/tokens.css', 'src/routes/design'],
		proof: [],
		gap: {
			why: 'A feel, not a behaviour: no test can show it, and no record shows the owner judged the product premium rather than a chatbot with a tracker.',
			closes:
				'The owner reviews the screen gallery and a session of real use, and records a dated verdict in docs/reports/design-report.md.',
			who: 'owner'
		}
	},
	{
		id: '1.17',
		quote: 'Three equal priorities, none sacrificed for another',
		surface: 'process',
		meets: [
			'src/lib/server/agent/coach.ts',
			'scripts/check-budgets.ts',
			'src/lib/ui/styles/tokens.css'
		],
		proof: [],
		rests: ['1.18', '1.19', '1.20'],
		gap: {
			why: 'Each of the three priorities is unproven: coaching rests on a live run of the real model (1.18), performance on Lighthouse and the perf project on the release head (1.19), design on the owner’s sign-off (1.20). Until all three hold, nothing shows that none was given up for another.',
			closes: 'Rows 1.18, 1.19 and 1.20 proven',
			who: 'owner'
		}
	},
	{
		id: '1.18',
		quote: 'Intelligent, adaptive coaching.',
		surface: 'coach',
		meets: ['src/lib/server/agent/coach.ts', 'src/lib/domain/programming/generate.ts'],
		proof: [
			{
				kind: 'e2e',
				file: COACH_JOURNEY,
				title:
					'journey 1: how has my bench progressed: the facts and their sources are the sets Postgres holds'
			},
			{
				kind: 'live',
				file: 'tests/live/coach.live.test.ts',
				title:
					'1. grounding and caching: quotes the bench from Postgres, then reads the cache on turn 2'
			}
		],
		gap: {
			why: 'Every coach test but the live suite runs the deterministic MockProvider, and docs/testing.md says the live suite has "Not yet run against the real model": nothing shows the real model coaching well.',
			closes:
				'`LIVE_LLM=1 pnpm test:live` passes on the release head with the owner’s API key, its result recorded in docs/testing.md.',
			who: 'owner'
		}
	},
	{
		id: '1.19',
		quote: 'Exceptional application performance.',
		surface: 'system',
		meets: ['scripts/check-budgets.ts', 'src/service-worker'],
		proof: [{ kind: 'measured', file: 'docs/performance.md', text: 'budgets: all within budget' }],
		gap: {
			why: 'CI enforces only the bundle budgets on the head. Lighthouse and the perf project no longer run in CI ("CI does not test performance"); the last Lighthouse numbers are from main e93d417 on 2026-11-10.',
			closes:
				'Lighthouse (mobile and desktop) and the `perf` Playwright project run on the release head, their numbers recorded in docs/performance.md.',
			who: 'agent'
		}
	},
	{
		id: '1.20',
		quote: 'Exceptional product design and UX.',
		surface: 'screen',
		meets: ['src/lib/ui/styles/tokens.css', 'src/routes/design'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/main-screens.desktop.e2e.ts',
				title: 'has no WCAG A/AA violations in the'
			}
		],
		gap: {
			why: 'Accessibility is tested, but "exceptional design" is a judgement no test makes; no design sign-off by the owner is recorded.',
			closes: 'The owner’s dated design sign-off in docs/reports/design-report.md.',
			who: 'owner'
		}
	}
];
