/** Milestone M4, the workout application: its four acceptance criteria. */
import type { Context, Requirement } from '../types.ts';

const STRENGTH_JOURNEY = 'e2e/journey-strength.serial.e2e.ts';
const J1 =
	'journey 1: Today → log with weight, reps and RPE → rest → plates → a machine swap → a refresh restores exactly → finish → History, exercise history and Done';
const OFFLINE = 'e2e/journey-offline.serial.e2e.ts';
const PERF = 'e2e/perf-workout.e2e.ts';
const PERFORMANCE = 'docs/performance.md';
const STALE_PERF = {
	closes:
		"A second green run of the perf project (e2e/perf-workout.e2e.ts) on the current head, its numbers recorded in docs/performance.md's M4 (workout) section, as #370 asks.",
	who: 'agent'
} as const;

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: 'M4.1',
		quote:
			'Playwright: start workout, log sets/reps/RPE, rest timer, plate calculator, substitute an unavailable exercise, **refresh mid-workout and restore**, complete workout, view history (iPhone viewport; the same screens laid out for desktop too).',
		surface: 'screen',
		meets: ['src/routes/workout', 'src/routes/(app)/progress/workouts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 },
			{
				kind: 'e2e',
				file: 'e2e/workout-shell.desktop.e2e.ts',
				title: 'the side and main columns sit side by side, centred, with no sideways scroll'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-log.desktop.e2e.ts',
				title: 'the logger sits in the main column under the set rows, not fixed'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-rest.desktop.e2e.ts',
				title: 'takes the main column under the header, as wide as the column, over nothing'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-plates.desktop.e2e.ts',
				title:
					'a centred dialog, by keyboard from the row to the plates, with hover and focus states'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-prepaint.desktop.e2e.ts',
				title: 'a reload paints the card in the main column before any script'
			},
			// #693: a whole workout logged and finished at 1440 × 900, moved through from the side list.
			{
				kind: 'e2e',
				file: OFFLINE,
				title:
					'a whole workout with the network off in a 1440 × 900 window, moved through from the side list: every set synced once, and Postgres holds exactly those sets'
			}
		],
		gap: {
			why: "The journey runs on an iPhone only (a serial spec). For 'the same screens laid out for desktop too', desktop specs lay out the workout screen, the logger, the rest timer, the plate calculator and a reload, and the offline journey's desktop case logs and finishes a whole workout at 1440 × 900; but none substitutes an exercise mid-workout or opens the finished workout in History (that case stops at the summary's View in History; screens.desktop.e2e.ts opens /progress, not /progress/workouts).",
			closes:
				'A desktop spec (or the journey in a desktop window) that substitutes an unavailable exercise and opens the finished workout in History at 1440 × 900',
			who: 'agent'
		}
	},
	{
		id: 'M4.2',
		quote:
			'Persistence tests: offline logging, reconnect sync, failed-sync recovery, no duplicate sets.',
		surface: 'system',
		meets: ['src/lib/client/workout/sync.ts', 'src/lib/server/services/workouts/sync.ts'],
		proof: [
			{
				kind: 'e2e',
				file: OFFLINE,
				title:
					'a whole workout with the network off, from its start to Done: every set of two exercises, then synced once, and Postgres holds exactly those sets'
			},
			{
				kind: 'e2e',
				file: OFFLINE,
				title:
					'four sets logged offline, one edited and one deleted: they survive a reload, sync once with the final values, and every replay is a duplicate'
			},
			{
				kind: 'e2e',
				file: OFFLINE,
				title: 'the sync answers 500, then 200: retried, and the sets land once'
			},
			{ kind: 'model', file: 'verification/workout-sync/WorkoutSync.tla' }
		]
	},
	{
		id: 'M4.3',
		quote:
			'Logging a set is optimistic (< 100 ms to visual confirmation, measured) and never depends on the agent.',
		surface: 'screen',
		meets: ['src/lib/client/workout/store.ts', 'src/lib/ui/workout/SetLogger.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-log.e2e.ts',
				title:
					'logging never waits for the network: with every /api request aborted, rows complete in the same frame'
			},
			{ kind: 'e2e', file: PERF, title: 'with swipes, sheets and rest controls' },
			{
				kind: 'measured',
				file: PERFORMANCE,
				text: 'a set shows as done in a median of **36.5 ms, p95 42.4 ms**'
			}
		],
		gap: {
			why: 'Never depending on the agent is proven on every CI run (the journeys abort every coach request). The < 100 ms figure is not: the perf project does not run in CI, and its one green run (42939723798, 2026-11-10) predates later workout changes; #370 asks for two runs and the second is not recorded.',
			...STALE_PERF
		}
	},
	{
		id: 'M4.4',
		quote: 'INP p75 ≤ 200 ms on the workout screen in local measurements.',
		surface: 'system',
		meets: ['src/routes/workout', 'src/lib/client/workout/store.ts'],
		proof: [
			{
				kind: 'measured',
				file: PERFORMANCE,
				text: '**INP p75** on `/workout`: **88 ms** from Event Timing'
			},
			{ kind: 'e2e', file: PERF, title: 'with swipes, sheets and rest controls' }
		],
		gap: {
			why: 'The 88 ms INP p75 comes from one green perf run (42939723798, 2026-11-10) on an older head; the perf project does not run in CI, and #370 asks for a second run that is not recorded.',
			...STALE_PERF
		}
	}
];
