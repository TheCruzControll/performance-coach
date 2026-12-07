/** PRD §8, timers and utilities. */
import type { Context, Requirement } from '../types.ts';

const REST = 'e2e/workout-rest.e2e.ts';
const REST_JOURNEY =
	'a leg press set starts its 2:00; it counts down, survives a reload, pauses, adds 30 s, resets and skips';
const STOPWATCH = 'the stopwatch pauses and resumes, each surviving a reload';
const SETTINGS = 'e2e/workout-settings.e2e.ts';
const PLATES = 'e2e/workout-plates.e2e.ts';
const PLATES_JOURNEY =
	'a 102.5 kg set opens at 102.5 kg on the 20 kg bar; the edited inventory is what loads, after a reload and in Train';
const POUNDS = 'pounds keep their own inventory, on the 45 lb bar';
const PERSISTENCE = 'e2e/persistence-matrix.serial.e2e.ts';
const CRASH =
	'the browser is killed with SIGKILL after 3 sets online and 3 offline: relaunched on its profile, the workout resumes with its exercise, 6 sets and rest timer, and syncs exactly 6 rows';
const CHOICES = 'src/lib/ui/components/training/plate-choices.test.ts';
const CALCULATOR = [
	'src/lib/ui/components/training/PlateCalculator.svelte',
	'src/lib/domain/plates.ts'
];

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '8.1',
		quote: 'Rest timer between sets',
		surface: 'screen',
		meets: ['src/routes/workout/RestScreen.svelte', 'src/lib/domain/workout/timers.ts'],
		proof: [
			{ kind: 'e2e', file: REST, title: REST_JOURNEY },
			{
				kind: 'e2e',
				file: REST,
				title: 'in the superset: no rest after A1 set 1, the round’s 1:30 after A2 set 1'
			}
		]
	},
	{
		id: '8.2',
		quote: 'stopwatch for total workout duration',
		surface: 'screen',
		meets: ['src/lib/ui/workout/Stopwatch.svelte', 'src/routes/workout/WorkoutClock.svelte'],
		proof: [
			{ kind: 'e2e', file: REST, title: STOPWATCH },
			{
				kind: 'unit',
				file: 'src/lib/domain/workout/timers.test.ts',
				title: 'adds up its running time across pauses and resumes'
			}
		]
	},
	{
		id: '8.3',
		quote: 'start/pause/reset/skip',
		surface: 'screen',
		meets: ['src/routes/workout/RestScreen.svelte', 'src/routes/workout/WorkoutClock.svelte'],
		proof: [
			{ kind: 'e2e', file: REST, title: REST_JOURNEY },
			{ kind: 'e2e', file: REST, title: STOPWATCH }
		],
		gap: {
			why: "Pause, Resume and Start the rest again are the clock sheet's rows (v2/11a) and Start next set skips (the leg press journey drives each), but a rest starts only by itself, when a set is completed with auto-start on. With auto-start off nothing in the workout starts one: v2/10b's resting screen has no Start rest, and the Start rest button that sat above the card went with the v1 timer (docs/known-issues.md, Q5). Train's own rest timer starts one outside the workout.",
			closes:
				'The owner answers Q5: accepts that a rest starts by itself or from Train (this row then cites those), or a Start rest returns to the workout (the clock sheet) with an e2e test in e2e/workout-rest.e2e.ts that starts one with auto-start off.',
			who: 'decision'
		}
	},
	{
		id: '8.4',
		quote: 'configurable default rest durations',
		surface: 'screen',
		meets: ['src/routes/workout/SettingsSheet.svelte', 'src/lib/client/workout/settings.ts'],
		proof: [
			{
				kind: 'e2e',
				file: SETTINGS,
				title:
					'isolation rest at 1:00: an isolation exercise with no prescribed rest starts at 1:00, a prescribed rest still wins'
			},
			{
				kind: 'e2e',
				file: SETTINGS,
				title:
					'auto-start off: a completed set starts no timer, and the settings persist across a reload'
			}
		]
	},
	{
		id: '8.5',
		quote: 'accessible without leaving the current exercise',
		surface: 'screen',
		meets: ['src/routes/workout/RestScreen.svelte', 'src/routes/workout/StrengthView.svelte'],
		proof: [
			{ kind: 'e2e', file: REST, title: REST_JOURNEY },
			{
				kind: 'e2e',
				file: REST,
				title:
					'the rest is the exercise’s own: its Next row names the exercise’s next set, and Start next set goes on to it'
			}
		]
	},
	{
		id: '8.6',
		quote: 'state preserved across close/refresh where practical',
		surface: 'screen',
		meets: ['src/lib/domain/workout/timers.ts', 'src/lib/client/workout/store.ts'],
		proof: [
			{ kind: 'e2e', file: PERSISTENCE, title: CRASH },
			{ kind: 'e2e', file: REST, title: REST_JOURNEY },
			{ kind: 'e2e', file: REST, title: STOPWATCH }
		]
	},
	{
		id: '8.7',
		quote: '**Plate calculator**: target weight',
		surface: 'screen',
		meets: CALCULATOR,
		proof: [{ kind: 'e2e', file: PLATES, title: PLATES_JOURNEY }]
	},
	{
		id: '8.8',
		quote: 'configurable bar weight',
		surface: 'screen',
		meets: [
			'src/lib/ui/components/training/PlateInventory.svelte',
			'src/lib/client/plates.ts',
			'src/lib/ui/components/training/plate-choices.ts'
		],
		proof: [
			{ kind: 'e2e', file: PLATES, title: PLATES_JOURNEY },
			{
				kind: 'unit',
				file: CHOICES,
				title: "adds the device's own bar after them, and a machine with no bar as 'No bar'"
			}
		],
		gap: {
			why: "A Playwright test picks a preset bar (15 kg) and it is kept after a reload, but the Bar weight stepper in Bar and plates, the only way to set a bar none of the presets names (or 0 for a machine), is driven by no e2e test; only plate-choices' unit test covers the option it adds.",
			closes:
				'A case in e2e/workout-plates.e2e.ts that sets Bar weight to a non-preset value (say 18 kg), sees the Bar row and the loading follow it, and keeps it after a reload.',
			who: 'agent'
		}
	},
	{
		id: '8.9',
		quote: 'lb and kg',
		surface: 'screen',
		meets: ['src/lib/domain/plates.ts', 'src/lib/client/plates.ts'],
		proof: [{ kind: 'e2e', file: PLATES, title: POUNDS }]
	},
	{
		id: '8.10',
		quote: 'common plate denominations',
		surface: 'screen',
		meets: ['src/lib/domain/plates.ts'],
		proof: [
			{ kind: 'e2e', file: PLATES, title: PLATES_JOURNEY },
			{ kind: 'e2e', file: PLATES, title: POUNDS }
		]
	},
	{
		id: '8.11',
		quote: 'plates per side',
		surface: 'screen',
		meets: CALCULATOR,
		proof: [{ kind: 'e2e', file: PLATES, title: PLATES_JOURNEY }]
	},
	{
		id: '8.12',
		quote: 'visual plate representation',
		surface: 'screen',
		meets: [],
		proof: [],
		gap: {
			why: "The calculator shows the plates as one line of text ('25 · 15 · 1.25', 'kg on each side, heaviest first') and draws no plates: docs/decisions.md (2026-11-23, v2/09a) records that 'the sleeve picture goes'. The PRD still asks for a visual plate representation.",
			closes:
				'The owner records that the text line meets it (and the PRD or this row follows), or a plate drawing returns to PlateCalculator.svelte with an e2e test that asserts it.',
			who: 'decision'
		}
	},
	{
		id: '8.13',
		quote: 'accessible from the workout screen',
		surface: 'screen',
		meets: [
			'src/routes/workout/PlateSheet.svelte',
			'src/routes/workout/ExerciseActionsSheet.svelte'
		],
		proof: [
			{ kind: 'e2e', file: PLATES, title: PLATES_JOURNEY },
			{
				kind: 'e2e',
				file: PLATES,
				title: 'the plank and the pull-up have no Plates row; the leg press has one'
			}
		]
	},
	{
		id: '8.14',
		quote: 'common bar configs',
		surface: 'screen',
		meets: ['src/lib/domain/plates.ts', 'src/lib/ui/components/training/plate-choices.ts'],
		proof: [
			{ kind: 'e2e', file: PLATES, title: PLATES_JOURNEY },
			{ kind: 'e2e', file: PLATES, title: POUNDS },
			{ kind: 'unit', file: CHOICES, title: 'offers the common bars, named as Train always has' }
		]
	},
	{
		id: '8.15',
		quote: 'customizable available plates',
		surface: 'screen',
		meets: ['src/lib/ui/components/training/PlateInventory.svelte', 'src/lib/client/plates.ts'],
		proof: [
			{ kind: 'e2e', file: PLATES, title: PLATES_JOURNEY },
			{ kind: 'e2e', file: PLATES, title: POUNDS }
		]
	}
];
