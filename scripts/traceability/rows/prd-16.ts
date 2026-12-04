/**
 * PRD §16, design quality and UX. The e2e specs pin what a test can measure (tokens, sizes, states,
 * layout). Whether the result is premium, excellent or cohesive only a person can judge: the
 * `ui-signoff` row of plan/queue.md, the owner's review against the Paper file on the iPhone and on
 * desktop in both themes, after the Instrument v2 redesign that is still in progress.
 */
import type { Context, Requirement, RowGap } from '../types.ts';

const SHELL = 'e2e/shell.e2e.ts';
const PLATFORM = 'e2e/platform.e2e.ts';
const WORKOUT_LOG = 'e2e/workout-log.e2e.ts';
const DESIGN_DOC = 'docs/design-system.md';

/** A judgement only the owner can make, at `ui-signoff`. */
function signoff(what: string): RowGap {
	return {
		why: `${what} is a judgement no test can make. The Instrument v2 redesign is still in progress (plan/queue.md v2/ rows; docs/known-issues.md lists screens still on v1 parts), and the owner has not reviewed it.`,
		closes:
			"The owner's `ui-signoff` review (plan/queue.md) of every screen against the Paper file, on the iPhone and on desktop, in dark and light, recorded in docs/reports/design-report.md",
		who: 'owner'
	};
}

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '16.1',
		quote: 'Premium, cohesive visual identity',
		surface: 'screen',
		meets: ['src/lib/ui/styles/tokens.css', DESIGN_DOC],
		proof: [
			{ kind: 'e2e', file: 'e2e/screens.desktop.e2e.ts', title: '/design, every component group' }
		],
		gap: signoff('A premium, cohesive identity')
	},
	{
		id: '16.2',
		quote: 'not generic AI dashboards, SaaS templates, or stock component library looks',
		surface: 'screen',
		meets: ['src/lib/ui/components', 'docs/adr/0005-hand-built-design-system.md'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/design-actions.e2e.ts',
				title: 'no button has a box-shadow: no glow on any action'
			}
		],
		gap: signoff('Whether the app looks generic')
	},
	{
		id: '16.3',
		quote: 'Excellent typography',
		surface: 'screen',
		meets: ['src/lib/ui/fonts.ts', 'src/lib/ui/styles/tokens.css'],
		proof: [
			{
				kind: 'e2e',
				file: PLATFORM,
				title:
					'sets the text in Mona Sans and the page title in Hubot Sans, with no mono type or uppercase'
			}
		],
		gap: signoff('Excellent typography')
	},
	{
		id: '16.4',
		quote: 'spacing/hierarchy',
		surface: 'screen',
		meets: ['src/lib/ui/styles/tokens.css', 'src/routes/(app)/AppShell.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/main-screens.desktop.e2e.ts',
				title: 'keeps the readable column, its four sections and Sign out reading in order'
			},
			{ kind: 'unit', file: 'scripts/layout-rules.test.ts', title: 'holds on the tree' }
		],
		gap: signoff('Spacing and hierarchy')
	},
	{
		id: '16.5',
		quote: 'consistent tokens',
		surface: 'screen',
		meets: ['src/lib/ui/styles/tokens.css'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/design-actions.e2e.ts',
				title: 'the one primary is a 60 px amber block with 16 px corners and a 600 17 px label'
			},
			{
				kind: 'e2e',
				file: SHELL,
				title: 'an open sheet is surface-1 in both themes, and the radii are the v2 scale'
			}
		],
		gap: {
			why: 'The v2 tokens are in place, but screens still pin pre-v2 values until their v2 rows: the workout logger and set edit sheet keep 56 px controls (v2 is 60) and a 20 px gutter (v2 is 28), and cards, stat tiles, chips and segmented controls remain (docs/known-issues.md). No guard fails a raw colour or size outside tokens.css.',
			closes:
				'v2/10 and the other v2 screen rows remove the pins (and the known issues), and a guard in scripts/layout-rules.ts refuses raw colours in component styles',
			who: 'agent'
		}
	},
	{
		id: '16.6',
		quote: 'beautiful data viz',
		surface: 'screen',
		meets: ['src/lib/ui/charts', 'docs/adr/0016-hand-built-charts.md'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/design-charts.e2e.ts',
				title: 'a finger scrubs it: a tap shows the nearest week, the tooltip stays inside the plot'
			},
			{
				kind: 'e2e',
				file: 'e2e/design-charts.e2e.ts',
				title:
					'at 320 px the lines are told apart without colour: numbered end labels the legend repeats'
			}
		],
		gap: signoff('Beautiful data visualisation')
	},
	{
		id: '16.7',
		quote: 'purposeful animation',
		surface: 'screen',
		meets: [DESIGN_DOC, 'src/routes/workout'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-navigation.e2e.ts',
				title: 'with reduced motion the card still follows the mouse, then lands at once'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-rest.e2e.ts',
				title: 'with reduced motion the bar has no animation and steps with the time'
			}
		],
		gap: signoff('Whether each animation earns its place')
	},
	{
		id: '16.8',
		quote: 'high-quality interactions',
		surface: 'screen',
		meets: ['src/lib/ui/components'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/primitives.desktop.e2e.ts',
				title:
					'a mouse over a Button, ListRow, Tab, choice, day, Toggle or stepper changes its paint'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-navigation.e2e.ts',
				title: 'a finger swipe changes the exercise, and a vertical one scrolls the page instead'
			}
		],
		gap: signoff('The quality of the interactions, felt on a device,')
	},
	{
		id: '16.9',
		quote: 'designed empty/loading/error states',
		surface: 'screen',
		meets: [
			'src/lib/ui/components/EmptyState.svelte',
			'src/routes/ErrorView.svelte',
			'src/lib/ui/components/Skeleton.svelte'
		],
		proof: [
			{ kind: 'e2e', file: 'e2e/coach-journey.serial.e2e.ts', title: 'the empty states' },
			{
				kind: 'e2e',
				file: 'e2e/progress.serial.e2e.ts',
				title: 'a failed load shows Retry inside the screen, and Retry recovers'
			}
		],
		gap: {
			why: "Two state specs fail in the last scheduled CI run (47404061725, 2026-12-04, on main's head): Today's finished-first-block 'Nothing yet' in e2e/today-plan.serial.e2e.ts and e2e/today-desktop.serial.e2e.ts. Three EmptyStates still offer two actions (docs/known-issues.md).",
			closes:
				'The two Today specs pass in a scheduled run on main, and the three EmptyStates are fixed by their v2 rows',
			who: 'agent'
		}
	},
	{
		id: '16.10',
		quote: 'consistent components',
		surface: 'screen',
		meets: ['src/lib/ui/components'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/a11y-suite.ts',
				title: 'every /design component group has no violations'
			}
		],
		gap: {
			why: 'docs/known-issues.md lists components the screens still use inconsistently: eleven files style their own underlined links instead of `.text-link`, ListRow, EmptyState and Notice still take icon and tone props they no longer draw, a ListRow with no action renders a focusable no-op button, and the workout rest is still the v1 pill.',
			closes:
				'The v2 screen rows adopt `.text-link`, drop the dead props and the v1 pill, and close those known issues',
			who: 'agent'
		}
	},
	{
		id: '16.11',
		quote: 'thoughtful mobile and desktop layouts',
		surface: 'screen',
		meets: ['src/routes/(app)/AppShell.svelte', 'e2e/desktop.ts'],
		proof: [
			{
				kind: 'e2e',
				file: SHELL,
				title: 'shell renders with the bottom navigation inside the safe viewport'
			},
			{
				kind: 'e2e',
				file: 'e2e/main-screens.desktop.e2e.ts',
				title: 'is wide: the view nav and the period picker share one row over the view'
			}
		],
		gap: signoff(
			"Thoughtful layouts (Train on desktop still shows the week alone, without Paper's session column)"
		)
	},
	{
		id: '16.12',
		quote: 'Modern minimal premium aesthetic',
		surface: 'screen',
		meets: [DESIGN_DOC],
		proof: [
			{ kind: 'e2e', file: 'e2e/screens.desktop.e2e.ts', title: '/design, every component group' }
		],
		gap: signoff('A modern, minimal, premium aesthetic')
	},
	{
		id: '16.13',
		quote: '**dark mode primary**',
		surface: 'screen',
		meets: ['src/lib/ui/styles/tokens.css', 'src/app.html'],
		proof: [
			{
				kind: 'e2e',
				file: SHELL,
				title: 'the theme preference applies before first paint and persists'
			}
		]
	},
	{
		id: '16.14',
		quote: 'Balance high-end training app feel with analytical depth.',
		surface: 'screen',
		meets: ['src/routes/(app)/progress', 'src/routes/workout'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/main-screens.desktop.e2e.ts',
				title: 'is wide: the view nav and the period picker share one row over the view'
			}
		],
		gap: signoff('The balance between feel and analytical depth')
	},
	{
		id: '16.15',
		quote: 'Usability over effects.',
		surface: 'screen',
		meets: ['src/lib/ui/components'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/a11y-suite.ts',
				title: 'the keyboard focus ring reaches 3:1 against the page behind it'
			},
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title:
					'steppers and chips are at least 44 px; nothing scrolls sideways at 393 px or 150 % text'
			}
		],
		gap: signoff('Usability over effects')
	},
	{
		id: '16.16',
		quote: 'how fast the next exercise is understood',
		surface: 'screen',
		meets: ['src/routes/workout'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-navigation.e2e.ts',
				title:
					'the leg press done: Romanian deadlift is announced, the between-exercises state offers it, and Start readies its first set'
			}
		],
		gap: {
			why: "The spec checks that the next exercise is announced and offered, not how fast a person takes it in. The real-device checklist's workout item (8) has never been run, and the set screen's v2 redesign (v2/10) is still to come.",
			closes: "The real-device checklist's item 8 on the iPhone, then `ui-signoff` after v2/10",
			who: 'owner'
		}
	},
	{
		id: '16.17',
		quote: 'one-handed set logging',
		surface: 'screen',
		meets: ['src/lib/ui/workout/SetLogger.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title: 'with a 34 px home indicator, the logger clears it'
			},
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title: 'the logger keeps 56 px controls on a phone: Complete set and each Increase'
			}
		],
		gap: {
			why: "The spec pins the sticky logger's place and its control sizes; logging a whole session one-handed is the real-device checklist's item 8, which has never been run (docs/testing.md).",
			closes:
				"The owner runs the real-device checklist's item 8 on the iPhone and records it in docs/testing.md",
			who: 'owner'
		}
	},
	{
		id: '16.18',
		quote: 'rest timer visibility',
		surface: 'screen',
		meets: ['src/lib/ui/workout/RestTimer.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-rest.e2e.ts',
				title: 'the pill stays in view on another exercise, above the logger and the home indicator'
			}
		]
	},
	{
		id: '16.19',
		quote: 'previous performance display',
		surface: 'screen',
		meets: ['src/lib/client/workout/previous.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-strength.e2e.ts',
				title:
					'the back squat asks to work up to a set of 5 @ RPE 7, with no weight, and shows last time'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-substitute.serial.e2e.ts',
				title: 'shows the substitute’s own last session inline, attached so a reload keeps it'
			}
		],
		gap: {
			why: "Only strength exercises show their previous sets (ExerciseCard, previous.ts). The run workout (src/routes/workout/run) and the class session (src/routes/workout/session, Muay Thai) have no previous display, and both specs build strength workouts, so a run's or a class's last time is neither shown nor tested. The PRD's workout-specific list does not say which disciplines it covers.",
			closes:
				'The owner decides whether run and Muay Thai workouts show their previous performance; if so, a run-workout spec asserts it',
			who: 'decision'
		}
	},
	{
		id: '16.20',
		quote: 'fast substitution',
		surface: 'screen',
		meets: ['src/lib/server/services/programs/alternatives.ts', 'src/routes/workout'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-substitute.serial.e2e.ts',
				title:
					'swaps for this session only: the substitute logs as itself, never with the planned load'
			},
			{
				kind: 'e2e',
				file: 'e2e/coach-journey.serial.e2e.ts',
				title:
					'journey 5: the leg press is taken: a substitution in the workout, no preference, the same version'
			}
		],
		gap: {
			why: "'Fast' is not measured. Both specs show that a substitution works: the substitute logs as itself for this session only, and the coach's swap lands in the workout without a preference. Neither times the swap or counts the taps from 'machine unavailable' to the substitute on screen, and the perf project's e2e/perf-workout.e2e.ts times opening the options sheet, not choosing an alternative (the perf project runs locally only).",
			closes:
				"A perf case in e2e/perf-workout.e2e.ts (or a tap-count assertion in workout-substitute.serial.e2e.ts) that takes a set from the options sheet to the substitute's logger within a stated budget, run on the current head with the result recorded in docs/performance.md",
			who: 'agent'
		}
	},
	{
		id: '16.21',
		quote: 'interrupted-workout behavior',
		surface: 'screen',
		meets: ['src/lib/client/workout/restore.ts', 'src/lib/client/workout/prepaint.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-resume.serial.e2e.ts',
				title:
					'Minimise: Today shows the resume line, and so do Train, Progress, Coach and Profile, never the workout pages'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-shell.e2e.ts',
				title:
					'restores the strength workout with every /api request aborted; a reload is identical'
			}
		],
		gap: {
			why: "The desktop reload of a workout in progress fails in the last scheduled CI run (47404061725, 2026-12-04, main's head): 'a reload paints the card in the main column before any script, and the app replaces it in place' in e2e/workout-prepaint.desktop.e2e.ts. Locking the phone mid-rest is the unrun real-device item 8.",
			closes: 'e2e/workout-prepaint.desktop.e2e.ts passes in a scheduled run on main',
			who: 'agent'
		}
	},
	{
		id: '16.22',
		quote: 'information density differs between active workout and analytics',
		surface: 'screen',
		meets: ['src/routes/workout', 'src/routes/(app)/progress'],
		proof: [
			{
				kind: 'e2e',
				file: WORKOUT_LOG,
				title:
					'steppers and chips are at least 44 px; nothing scrolls sideways at 393 px or 150 % text'
			},
			{
				kind: 'e2e',
				file: 'e2e/main-screens.desktop.e2e.ts',
				title: 'is wide: the view nav and the period picker share one row over the view'
			}
		],
		gap: signoff('The density of each screen')
	},
	{
		id: '16.23',
		quote: 'Design all important states.',
		surface: 'screen',
		meets: ['src/lib/ui/components/EmptyState.svelte', 'src/lib/ui/components/Notice.svelte'],
		proof: [
			{ kind: 'e2e', file: 'e2e/coach-journey.serial.e2e.ts', title: 'the empty states' },
			{
				kind: 'e2e',
				file: 'e2e/workout-shell.e2e.ts',
				title: 'a browser that cannot keep a workout says so, and what to do'
			}
		],
		gap: signoff('Which states are important, and whether each is designed,')
	},
	{
		id: '16.24',
		quote: 'Cohesive across onboarding, workout, analytics, coaching.',
		surface: 'screen',
		meets: [DESIGN_DOC],
		proof: [
			{ kind: 'e2e', file: SHELL, title: 'bottom navigation moves between all tabs' },
			{
				kind: 'e2e',
				file: 'e2e/screens.desktop.e2e.ts',
				title: 'a missing page in the shell lines its state up with the column'
			}
		],
		gap: signoff(
			"Cohesion across the app (the workout's set screen and rest pill are still v1 until v2/10; Progress's This week is still the legacy Section and Stat until v2/14)"
		)
	}
];
