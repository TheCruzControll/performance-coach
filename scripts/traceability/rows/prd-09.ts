/** PRD §9, workout persistence and training history. */
import type { Context, Requirement } from '../types.ts';

const STRENGTH_JOURNEY = 'e2e/journey-strength.serial.e2e.ts';
const J1 =
	'journey 1: Today → log with weight, reps and RPE → rest → plates → a machine swap → a refresh restores exactly → finish → History, exercise history and Done';
const PERSISTENCE = 'e2e/persistence-matrix.serial.e2e.ts';
const CRASH =
	'the browser is killed with SIGKILL after 3 sets online and 3 offline: relaunched on its profile, the workout resumes with its exercise, 6 sets and rest timer, and syncs exactly 6 rows';
const NETWORK_FLAPS =
	'the network drops at 10 counted steps of a 20-set flush, before and after the server commits: 20 rows in order, none duplicated';
const OFFLINE = 'e2e/journey-offline.serial.e2e.ts';
const OFFLINE_JOURNEY =
	'four sets logged offline, one edited and one deleted: they survive a reload, sync once with the final values, and every replay is a duplicate';
/** #686: started, logged and finished offline (Chromium, the worker's precache), then synced once. */
const WHOLE_OFFLINE =
	'a whole workout with the network off, from its start to Done: every set of two exercises, then synced once, and Postgres holds exactly those sets';
const TWO_TABS = 'two tabs logging alternately: one row per set, and both tabs show every set';
const SHELL = 'e2e/workout-shell.e2e.ts';
const RESTORED =
	'restores the strength workout with every /api request aborted; a reload is identical';
const STORE = 'src/lib/client/workout/store.ts';
const SYNC = 'src/lib/client/workout/sync.ts';
const SCHEMA = 'src/lib/server/db/schema';
const MODEL = 'verification/workout-sync/WorkoutSync.tla';

const REAL_DEVICE = {
	closes:
		"docs/testing.md's real-device item 8 run on an iPhone, extended to close Safari (and switch apps until iOS discards the page) mid-workout and reopen it, with the result recorded.",
	who: 'owner'
} as const;

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '9.1',
		quote: 'Never lose workout progress on refresh',
		surface: 'screen',
		meets: [STORE, 'src/lib/client/workout/restore.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 },
			{ kind: 'e2e', file: SHELL, title: RESTORED }
		]
	},
	{
		id: '9.2',
		quote: 'Safari close',
		surface: 'screen',
		meets: [STORE, 'src/lib/client/workout/restore.ts'],
		proof: [{ kind: 'e2e', file: PERSISTENCE, title: CRASH }],
		gap: {
			why: "The crash-and-reopen case kills the browser with SIGKILL and relaunches it on its profile, but only in Chromium: on WebKit, Safari's engine, no process carries the profile directory, so the case records a gap and skips. Safari itself is never closed in any test, and the real-device checklist has not been run.",
			...REAL_DEVICE
		}
	},
	{
		id: '9.3',
		quote: 'or app switch',
		surface: 'screen',
		meets: [STORE, 'src/lib/client/workout/shutdown.ts'],
		proof: [
			{ kind: 'e2e', file: PERSISTENCE, title: CRASH },
			{
				kind: 'e2e',
				file: 'e2e/workout-sync-wiring.serial.e2e.ts',
				title: 'delivers a pending set by keepalive, at most 48 KB, beside the queued RUM beacon'
			}
		],
		gap: {
			why: "No test switches apps: a page hidden and then discarded by iOS is covered only by the Chromium crash case (every change is in IndexedDB before it shows) and the pagehide keepalive test. The real-device checklist's workout item, which locks the phone mid-rest, has not been run.",
			...REAL_DEVICE
		}
	},
	{
		id: '9.4',
		quote: 'Local persistence (IndexedDB): autosave',
		surface: 'system',
		meets: [STORE, 'src/lib/client/workout/db.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-log.e2e.ts',
				title: 'two sets logged offline are still there after an offline reload, in the outbox'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-other.serial.e2e.ts',
				title: 'a reload restores what was changed and not saved, and nothing was sent'
			},
			{
				kind: 'unit',
				file: 'src/lib/client/workout/store.test.ts',
				title:
					'shows the action in the same frame, then writes its outbox entry and its state together'
			}
		]
	},
	{
		id: '9.5',
		quote: 'restore active workout',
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
		id: '9.6',
		quote: 'completed sets',
		surface: 'system',
		meets: [STORE, 'src/lib/domain/workout/project.ts'],
		proof: [
			{ kind: 'e2e', file: STRENGTH_JOURNEY, title: J1 },
			{ kind: 'e2e', file: OFFLINE, title: OFFLINE_JOURNEY },
			{ kind: 'e2e', file: OFFLINE, title: WHOLE_OFFLINE }
		]
	},
	{
		id: '9.7',
		quote: 'current exercise',
		surface: 'system',
		meets: [STORE, 'src/lib/client/workout/device-workout.svelte.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-flow.e2e.ts',
				title: 'All exercises goes to an exercise, and it survives a reload'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-strength.e2e.ts',
				title:
					'a reload restores the same exercise, and nothing is read from /api/workouts but the reconcile'
			}
		]
	},
	{
		id: '9.8',
		quote: 'timer state',
		surface: 'system',
		meets: ['src/lib/domain/workout/timers.ts', STORE],
		proof: [
			{ kind: 'e2e', file: PERSISTENCE, title: CRASH },
			{
				kind: 'e2e',
				file: 'e2e/workout-rest.e2e.ts',
				title:
					'a leg press set starts its 2:00; it counts down, survives a reload, pauses, adds 30 s, resets and skips'
			}
		]
	},
	{
		id: '9.9',
		quote: 'tolerate network interruptions',
		surface: 'system',
		meets: [SYNC, 'src/lib/client/workout/outbox-rules.ts'],
		proof: [
			{ kind: 'e2e', file: PERSISTENCE, title: NETWORK_FLAPS },
			{
				kind: 'e2e',
				file: 'e2e/workout-sync.serial.e2e.ts',
				title:
					'dead gym Wi-Fi: a sign-in page and a dropped connection read Can’t connect and count nothing, then Saved, one row'
			}
		]
	},
	{
		id: '9.10',
		quote: 'sync when connectivity returns',
		surface: 'system',
		meets: [SYNC, 'src/lib/client/workout/online.ts'],
		proof: [
			{ kind: 'e2e', file: OFFLINE, title: WHOLE_OFFLINE },
			{ kind: 'e2e', file: OFFLINE, title: OFFLINE_JOURNEY },
			{
				kind: 'e2e',
				file: 'e2e/workout-sync-wiring.serial.e2e.ts',
				title: 'offline, nothing is sent; back online, it flushes at once'
			}
		]
	},
	{
		id: '9.11',
		quote: '**no duplicates**',
		surface: 'system',
		meets: [SYNC, 'src/lib/server/services/workouts/sync.ts', `${SCHEMA}/sync.ts`],
		proof: [
			{ kind: 'e2e', file: OFFLINE, title: OFFLINE_JOURNEY },
			{ kind: 'e2e', file: OFFLINE, title: TWO_TABS },
			{ kind: 'model', file: MODEL }
		]
	},
	{
		id: '9.12',
		quote: 'Backend DB is the long-term source of truth',
		surface: 'system',
		meets: ['src/lib/client/workout/reconcile.ts', 'src/lib/server/services/workouts/canonical.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-resume.serial.e2e.ts',
				title:
					'Today offers Continue here; this device shows its sets and logs one, which the first then shows'
			},
			{
				kind: 'integration',
				file: 'tests/integration/workouts/canonical.test.ts',
				title: 'a device that holds the rows and folds in only the changed ones ends on the server'
			}
		]
	},
	{
		id: '9.13',
		quote: 'structured records for: user profile',
		surface: 'system',
		meets: [`${SCHEMA}/profile.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/profile/profile.test.ts',
				title: 'starts from the owner’s name with kg/km, then saves name and units'
			}
		]
	},
	{
		id: '9.14',
		quote: 'profile, goals',
		surface: 'system',
		meets: [`${SCHEMA}/profile.ts`, `${SCHEMA}/weight.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/profile/goals.test.ts',
				title: 'stores an event goal and a general goal with their own fields, ranked in order'
			}
		]
	},
	{
		id: '9.15',
		quote: 'preferences',
		surface: 'system',
		meets: [`${SCHEMA}/profile.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/preferences.test.ts',
				title:
					'links a catalogue name or alias, keeps unknown text unlinked, and records the source'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/coaching-schema.test.ts',
				title: 'link to the library and say where they were recorded, from a closed list'
			}
		]
	},
	{
		id: '9.16',
		quote: 'programs',
		surface: 'system',
		meets: [`${SCHEMA}/programs.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/program-schema.test.ts',
				title: 'allows one active program per owner, any number archived'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/program-versioning.test.ts',
				title: 'lists versions newest first, with their author, summary and decisions'
			}
		]
	},
	{
		id: '9.17',
		quote: 'training cycles',
		surface: 'system',
		meets: [`${SCHEMA}/programs.ts`, `${SCHEMA}/coaching.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/program-schema.test.ts',
				title: 'refuses every UPDATE of a stored version, block, week, session or decision'
			},
			{
				kind: 'integration',
				file: 'tests/integration/reviews/cycle.test.ts',
				title: 'stores it with its snapshot, once, and refuses a block before it is reviewable'
			}
		]
	},
	{
		id: '9.18',
		quote: 'planned workouts',
		surface: 'system',
		meets: [`${SCHEMA}/programs.ts`, `${SCHEMA}/prescriptions.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/prescriptions-schema.test.ts',
				title:
					'round-trip a planned week of strength, an interval run and a Muay Thai class, in order'
			}
		]
	},
	{
		id: '9.19',
		quote: 'completed workouts',
		surface: 'system',
		meets: [`${SCHEMA}/training-log.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/workouts/history.test.ts',
				title: 'lists completed workouts newest first, paged without gaps or duplicates'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-finish.serial.e2e.ts',
				title: 'a replayed finish completes once'
			}
		]
	},
	{
		id: '9.20',
		quote: 'set records',
		surface: 'system',
		meets: [`${SCHEMA}/training-log.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/log-sets.test.ts',
				title: 'keeps an lb entry as entered, beside an exact weight in kg'
			},
			{ kind: 'e2e', file: OFFLINE, title: OFFLINE_JOURNEY }
		]
	},
	{
		id: '9.21',
		quote: 'running sessions',
		surface: 'system',
		meets: [`${SCHEMA}/training-log.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/workouts/runs-other.test.ts',
				title: 'a warm-up, 6 × (400 m + 90 s) and a cool-down round-trip in order, with pace'
			}
		]
	},
	{
		id: '9.22',
		quote: 'other sessions',
		surface: 'system',
		meets: [`${SCHEMA}/training-log.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/workouts/runs-other.test.ts',
				title:
					'a Muay Thai class round-trips; a second other.log updates the one record with one audit row'
			}
		]
	},
	{
		id: '9.23',
		quote: 'exercise history',
		surface: 'system',
		meets: [`${SCHEMA}/training-log.ts`, 'src/lib/server/services/training/history.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/history.test.ts',
				title: 'lists an exercise newest first, every set once across pages, deleted sets left out'
			}
		]
	},
	{
		id: '9.24',
		quote: 'AI recommendations',
		surface: 'system',
		meets: [`${SCHEMA}/coaching.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/coach/proposals-schema.test.ts',
				title: 'keep their conversation, run, tool call, payload version and hash, diff and impact'
			}
		]
	},
	{
		id: '9.25',
		quote: 'weekly reviews',
		surface: 'system',
		meets: [`${SCHEMA}/coaching.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/reviews/reviews-schema.test.ts',
				title: 'is stored with its analytics version, digest and program version'
			}
		]
	},
	{
		id: '9.26',
		quote: 'programming decisions',
		surface: 'system',
		meets: [`${SCHEMA}/programs.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/program-versioning.test.ts',
				title: 'writes one decision with its version and lineages, and a version by its author'
			}
		]
	},
	{
		id: '9.27',
		quote: 'Timestamps + historical records',
		surface: 'system',
		meets: [`${SCHEMA}/training-log.ts`, `${SCHEMA}/columns.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/log-schema.test.ts',
				title: 'own updated_at: an edit is stamped when it runs, whatever the statement sets'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/log-schema.test.ts',
				title:
					'audit every UPDATE that changes a row, once, with its before, after, actor and owner'
			}
		]
	},
	{
		id: '9.28',
		quote: 'new programming never overwrites old training data',
		surface: 'system',
		meets: ['src/lib/server/db/repositories', `${SCHEMA}/programs.ts`],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/training/program-versioning.test.ts',
				title: 'never overwrites: everything version 1 reaches is unchanged after three revisions'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/program-versioning.test.ts',
				title: 'copies every table that hangs off a week, and nothing logged'
			}
		]
	}
];
