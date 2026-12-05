/** PRD §18, persistence verification: each of its eight cases. */
import type { Context, Requirement } from '../types.ts';

const STRENGTH_JOURNEY = 'e2e/journey-strength.serial.e2e.ts';
const J1 =
	'journey 1: Today → log with weight, reps and RPE → rest → plates → a machine swap → a refresh restores exactly → finish → History, exercise history and Done';
const MATRIX = 'e2e/persistence-matrix.serial.e2e.ts';
const CRASH =
	'the browser is killed with SIGKILL after 3 sets online and 3 offline: relaunched on its profile, the workout resumes with its exercise, 6 sets and rest timer, and syncs exactly 6 rows';
const CLOSED_MID_SYNC =
	'a page closed while its sync request is held: reopened, the sets replay, one row per set';
const NETWORK_FLAPS =
	'the network drops at 10 counted steps of a 20-set flush, before and after the server commits: 20 rows in order, none duplicated';
const OFFLINE_RELOAD =
	'a reload of /workout offline restores the workout from IndexedDB, and reconnecting syncs it once';
const OFFLINE = 'e2e/journey-offline.serial.e2e.ts';
const OFFLINE_JOURNEY =
	'four sets logged offline, one edited and one deleted: they survive a reload, sync once with the final values, and every replay is a duplicate';
/** #686: started, logged and finished offline (Chromium, the worker's precache), then synced once. */
const WHOLE_OFFLINE =
	'a whole workout with the network off, from its start to Done: every set of two exercises, then synced once, and Postgres holds exactly those sets';
const STORE = 'src/lib/client/workout/store.ts';
const SYNC = 'src/lib/client/workout/sync.ts';
const SERVER_SYNC = 'src/lib/server/services/workouts/sync.ts';
const MODEL = 'verification/workout-sync/WorkoutSync.tla';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '18.1',
		quote: 'Test: refresh mid-workout',
		surface: 'system',
		meets: [STORE, 'src/lib/client/workout/restore.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 },
			{
				kind: 'e2e',
				file: 'e2e/workout-shell.e2e.ts',
				title:
					'restores the strength workout with every /api request aborted; a reload is identical'
			}
		]
	},
	{
		id: '18.2',
		quote: 'close/reopen',
		surface: 'system',
		meets: [STORE, 'src/lib/client/workout/restore.ts'],
		proof: [
			{ kind: 'e2e', file: MATRIX, title: CRASH },
			{ kind: 'e2e', file: MATRIX, title: CLOSED_MID_SYNC }
		]
	},
	{
		id: '18.3',
		quote: 'temporary network loss',
		surface: 'system',
		meets: [SYNC, 'src/lib/client/workout/outbox-rules.ts'],
		proof: [
			{ kind: 'e2e', file: OFFLINE, title: WHOLE_OFFLINE },
			{ kind: 'e2e', file: OFFLINE, title: OFFLINE_JOURNEY },
			{ kind: 'e2e', file: MATRIX, title: NETWORK_FLAPS }
		]
	},
	{
		id: '18.4',
		quote: 'restoring an active workout',
		surface: 'system',
		meets: ['src/lib/client/workout/restore.ts', 'src/lib/client/workout/active.svelte.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 },
			{
				kind: 'e2e',
				file: 'e2e/workout-resume.serial.e2e.ts',
				title:
					'the offline screen for /today shows the resume line, which restores the workout exactly'
			}
		]
	},
	{
		id: '18.5',
		quote: 'syncing completed sets',
		surface: 'system',
		meets: [SYNC, SERVER_SYNC],
		proof: [
			{ kind: 'e2e', file: OFFLINE, title: WHOLE_OFFLINE },
			{ kind: 'e2e', file: OFFLINE, title: OFFLINE_JOURNEY },
			{
				kind: 'e2e',
				file: 'e2e/workout-sync-wiring.serial.e2e.ts',
				title:
					'changes made while the page is open flush without a reload, each with the right columns'
			}
		]
	},
	{
		id: '18.6',
		quote: 'no duplicates',
		surface: 'system',
		meets: [SYNC, SERVER_SYNC, 'src/lib/server/db/schema/sync.ts'],
		proof: [
			{ kind: 'e2e', file: OFFLINE, title: OFFLINE_JOURNEY },
			{
				kind: 'e2e',
				file: OFFLINE,
				title: 'two tabs logging alternately: one row per set, and both tabs show every set'
			},
			{ kind: 'model', file: MODEL }
		]
	},
	{
		id: '18.7',
		quote: 'recovery from failed sync',
		surface: 'system',
		meets: [SYNC, 'src/routes/workout/SyncIssuesSheet.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: OFFLINE,
				title: 'the sync answers 500, then 200: retried, and the sets land once'
			},
			{
				kind: 'e2e',
				file: OFFLINE,
				title:
					'an answer lost after the server committed: answered duplicate on the resend, one row'
			},
			{
				kind: 'e2e',
				file: OFFLINE,
				title:
					'a permanently invalid change is shown with its reason, then discarded: nothing in Postgres'
			}
		]
	},
	{
		id: '18.8',
		quote: 'safe offline↔online transitions',
		surface: 'system',
		meets: [SYNC, 'src/lib/client/workout/online.ts'],
		proof: [
			{ kind: 'e2e', file: MATRIX, title: NETWORK_FLAPS },
			{ kind: 'e2e', file: MATRIX, title: OFFLINE_RELOAD }
		]
	}
];
