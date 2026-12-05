/** PRD §3, onboarding and the training profile (everything editable later). */
import type { Context, Requirement } from '../types.ts';

const PROGRAM_JOURNEY = 'e2e/program-journey.serial.e2e.ts';
const BLANK_1RM_JOURNEY =
	'blank 1RMs: onboarding, a week-1 baseline program built from Today, a move and a one-off swap, all in History and persisted';
const MEASURED_1RM_JOURNEY =
	'measured 1RMs: every main lift is a percentage of the measured 1RM with a load in kg, never RPE alone';
const ONBOARDING_JOURNEY =
	'a fight and a marathon, every 1RM blank: set up step by step, stored, and Today after';
const STRENGTH = 'e2e/profile-strength.serial.e2e.ts';
const MEASURED_AND_ESTIMATED =
	'a tested squat is stored as measured and a bench from a set as estimated, apart after a reload';
const DONT_KNOW = 'I don’t know my numbers” makes the section one statement and stores no lifts';
const SPECIFICS = 'e2e/profile-specifics.serial.e2e.ts';
const SPECIFICS_SAVED =
	'times typed on the decimal keypad save in seconds, and read back written out';
const EXERCISES = 'e2e/profile-exercises.serial.e2e.ts';
const EXERCISES_SAVED =
	'likes from the library and in your own words, and a dislike, save and are there after a reload';
const BODY = 'e2e/profile-body.serial.e2e.ts';
const SCHEDULE = 'e2e/profile-schedule.serial.e2e.ts';
const SCHEDULE_SAVED =
	'4 days on Tue, Thu, Sat and Sun, evenings, 75 minutes: stored, and still there after a reload';
const COMMITMENT =
	'a Muay Thai class on Tue and Thu evenings, 90 minutes, hard: stored, reloaded, removed';
const KIT = 'tests/integration/workouts/kit.test.ts';
const BACK_OFFS = 'gives the back-offs a weight only once an estimate exists';
const LOADS = 'src/lib/domain/programming/loads.ts';
const PROGRESSION = 'src/lib/domain/programming/progression.ts';
const SECTIONS = 'src/lib/server/services/profile/sections.ts';
const PROFILE_SERVICE = 'src/lib/server/services/profile/profile.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '3.1',
		quote: '**Experience & baseline**: experience per discipline',
		surface: 'screen',
		meets: ['src/lib/ui/profile/ExperienceEditor.svelte', SECTIONS],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/profile-experience.serial.e2e.ts',
				title: 'levels, years and sessions save, and are there after a reload and in Postgres'
			},
			{ kind: 'e2e', file: 'e2e/onboarding.serial.e2e.ts', title: ONBOARDING_JOURNEY }
		]
	},
	{
		id: '3.2',
		quote: 'current strength levels (if known)',
		surface: 'screen',
		meets: ['src/lib/ui/profile/BaselinesEditor.svelte', SECTIONS],
		proof: [{ kind: 'e2e', file: STRENGTH, title: MEASURED_AND_ESTIMATED }]
	},
	{
		id: '3.3',
		quote: 'running ability and recent race times',
		surface: 'screen',
		meets: ['src/lib/ui/profile/SpecificsEditor.svelte', SECTIONS],
		proof: [{ kind: 'e2e', file: SPECIFICS, title: SPECIFICS_SAVED }],
		gap: {
			why: "Its test 'times typed on the decimal keypad save in seconds, and read back written out' (e2e/profile-specifics.serial.e2e.ts) failed in the last full CI run (47404061725 on e66acfbd, 2026-12-04; docs/known-issues.md), so it proves nothing until a full run passes it.",
			closes:
				'A full CI run on main passes that test, recorded in scripts/traceability/full-run.ts with `node scripts/traceability/record-run.ts <runId>`',
			who: 'agent'
		}
	},
	{
		id: '3.4',
		quote: 'Muay Thai frequency/experience',
		surface: 'screen',
		meets: [
			'src/lib/ui/profile/SpecificsEditor.svelte',
			'src/lib/ui/profile/ExperienceEditor.svelte'
		],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/profile-experience.serial.e2e.ts',
				title: 'levels, years and sessions save, and are there after a reload and in Postgres'
			}
		]
	},
	{
		id: '3.5',
		quote: 'exercise preferences',
		surface: 'screen',
		meets: ['src/lib/ui/profile/ExercisesEditor.svelte', SECTIONS],
		proof: [{ kind: 'e2e', file: EXERCISES, title: EXERCISES_SAVED }]
	},
	{
		id: '3.6',
		quote: 'disliked exercises',
		surface: 'screen',
		meets: ['src/lib/ui/profile/ExercisesEditor.svelte', 'src/lib/domain/programming/selection.ts'],
		proof: [
			{ kind: 'e2e', file: EXERCISES, title: EXERCISES_SAVED },
			{
				kind: 'e2e',
				file: 'e2e/build-program.serial.e2e.ts',
				title:
					'dumbbells only, a shoulder injury and a disliked landmine press leave the vertical press slot empty, under Left out'
			}
		]
	},
	{
		id: '3.7',
		quote: 'equipment/facilities',
		surface: 'screen',
		meets: ['src/lib/ui/profile/EquipmentEditor.svelte', SECTIONS],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/profile-equipment.serial.e2e.ts',
				title: 'equipment saves, and is still there after a reload and in Postgres'
			}
		]
	},
	{
		id: '3.8',
		quote: 'injuries, limitations, movements to avoid',
		surface: 'screen',
		meets: ['src/lib/ui/profile/InjuriesEditor.svelte', 'src/lib/domain/programming/avoidance.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/profile-injuries.serial.e2e.ts',
				title: 'an injury needs its area, keeps what to leave out as typed, and saves'
			},
			{
				kind: 'e2e',
				file: 'e2e/build-program.serial.e2e.ts',
				title:
					'dumbbells only, a shoulder injury and a disliked landmine press leave the vertical press slot empty, under Left out'
			}
		]
	},
	{
		id: '3.9',
		quote: '**1RM values are optional.** All 1RM fields may be left blank',
		surface: 'screen',
		meets: ['src/lib/ui/profile/BaselinesEditor.svelte', 'src/lib/domain/profile/schemas.ts'],
		proof: [
			{ kind: 'e2e', file: 'e2e/onboarding.serial.e2e.ts', title: ONBOARDING_JOURNEY },
			{ kind: 'e2e', file: STRENGTH, title: DONT_KNOW }
		]
	},
	{
		id: '3.10',
		quote: 'never require testing a 1RM',
		surface: 'system',
		meets: [LOADS, 'src/lib/domain/profile/onboarding.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{
				kind: 'integration',
				file: 'tests/integration/profile/profile.test.ts',
				title: 'completes only with a goal and a schedule — every 1RM may stay blank'
			}
		]
	},
	{
		id: '3.11',
		quote: 'Known 1RMs → initial programming inputs.',
		surface: 'system',
		meets: [LOADS, 'src/lib/domain/programming/input.ts'],
		proof: [{ kind: 'e2e', file: PROGRAM_JOURNEY, title: MEASURED_1RM_JOURNEY }]
	},
	{
		id: '3.12',
		quote: 'Unknown → RPE-based programming establishes a baseline in week 1',
		surface: 'system',
		meets: [LOADS, 'src/lib/domain/programming/blocks.ts'],
		proof: [{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY }]
	},
	{
		id: '3.13',
		quote: 'manageable working sets',
		surface: 'system',
		meets: ['src/lib/domain/programming/blocks.ts', LOADS],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/blocks.test.ts',
				title: 'caps week 1 at RPE 7, builds week on week and deloads with less volume'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/loads.test.ts',
				title:
					'works every main lift up to a set of 5 @ RPE 7 by feel, with the instruction and no load'
			}
		]
	},
	{
		id: '3.14',
		quote: 'owner records weight, reps, RPE',
		surface: 'screen',
		meets: ['src/routes/workout/Logger.svelte', 'src/lib/server/services/workouts/sync.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/journey-strength.serial.e2e.ts',
				title:
					'a week 1 the generator built: its first strength session asks for a load by RPE, invents none, and a logged set reaches Postgres'
			}
		]
	},
	{
		id: '3.15',
		quote: 'results estimate strength',
		surface: 'system',
		meets: ['src/lib/server/services/workouts/kit.ts', 'src/lib/domain/analytics/metrics.ts'],
		proof: [
			{
				kind: 'integration',
				file: KIT,
				title: 'labels the best e1RM estimated, beside the prior bests and most reps'
			},
			{ kind: 'integration', file: KIT, title: BACK_OFFS }
		]
	},
	{
		id: '3.16',
		quote: 'set initial working weights and progression',
		surface: 'system',
		meets: [PROGRESSION, 'src/lib/server/services/workouts/kit.ts'],
		proof: [
			{ kind: 'integration', file: KIT, title: BACK_OFFS },
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/progression.test.ts',
				title:
					'loads a blank 1RM from the latest estimate through loadForTarget, rising with the RPE'
			}
		]
	},
	{
		id: '3.17',
		quote: 'Distinguish **measured** 1RM vs **estimated** 1RM.',
		surface: 'screen',
		meets: ['src/lib/ui/profile/BaselinesEditor.svelte', SECTIONS],
		proof: [
			{ kind: 'e2e', file: STRENGTH, title: MEASURED_AND_ESTIMATED },
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: MEASURED_1RM_JOURNEY }
		]
	},
	{
		id: '3.18',
		quote: 'Never treat an estimate as a confirmed max.',
		surface: 'system',
		meets: [SECTIONS, 'src/lib/server/db/schema/profile.ts', LOADS],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/profile/sections.test.ts',
				title: 'a client cannot mark an estimate as measured, and Postgres refuses it too'
			},
			{
				kind: 'integration',
				file: KIT,
				title: "rounds a percent_1rm set to M1's increment, labelled measured or estimated"
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/loads.test.ts',
				title: 'says how a blank 1RM is found, and never calls an estimate measured'
			}
		]
	},
	{
		id: '3.19',
		quote: 'Week 1 with insufficient data = baseline establishment period',
		surface: 'system',
		meets: ['src/lib/domain/programming/blocks.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/blocks.test.ts',
				title: 'with no event: a baseline week, 3 accumulation weeks and a deload, with no outline'
			}
		]
	},
	{
		id: '3.20',
		quote: 'avoid aggressive loading',
		surface: 'system',
		meets: ['src/lib/domain/programming/blocks.ts', LOADS],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/blocks.test.ts',
				title: 'caps week 1 at RPE 7, builds week on week and deloads with less volume'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/scenarios.test.ts',
				title:
					'powerlifter with measured 1RMs: squat, bench and deadlift at 72.5 % or less in week 1, of the measured 1RM'
			}
		]
	},
	{
		id: '3.21',
		quote: '**Physical goals**: body weight',
		surface: 'screen',
		meets: ['src/lib/ui/profile/BodyEditor.svelte', PROFILE_SERVICE],
		proof: [
			{
				kind: 'e2e',
				file: BODY,
				title: 'today’s weight is recorded once a day from Profile, and re-saving replaces it'
			}
		]
	},
	{
		id: '3.22',
		quote: 'body composition / nutrition phase (bulk, cut, maintenance, recomp)',
		surface: 'screen',
		meets: ['src/lib/ui/profile/BodyEditor.svelte', 'src/lib/domain/profile/catalog.ts'],
		proof: [
			{
				kind: 'e2e',
				file: BODY,
				title: 'the nutrition phase is a row that opens a sheet of five, and a pick closes it'
			},
			{
				kind: 'e2e',
				file: BODY,
				title: 'a cut to 78 kg by a date, with a birth year, is stored on the profile'
			}
		]
	},
	{
		id: '3.23',
		quote: 'weight targets',
		surface: 'screen',
		meets: ['src/lib/ui/profile/BodyEditor.svelte', PROFILE_SERVICE],
		proof: [
			{
				kind: 'e2e',
				file: BODY,
				title: 'a cut to 78 kg by a date, with a birth year, is stored on the profile'
			}
		]
	},
	{
		id: '3.24',
		quote: 'Informs training without overriding performance or recovery.',
		surface: 'system',
		meets: ['src/lib/domain/programming/volume.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/volume.test.ts',
				title:
					'a strength cut takes about a fifth off too, back-off sets among them, never a top set'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/volume.test.ts',
				title: 'a cut takes about a fifth of the sets off, at the same intensity, with decisions'
			}
		]
	},
	{
		id: '3.25',
		quote: '**Schedule & availability**: days/week',
		surface: 'screen',
		meets: ['src/lib/ui/profile/ScheduleEditor.svelte', SECTIONS],
		proof: [
			{ kind: 'e2e', file: SCHEDULE, title: SCHEDULE_SAVED },
			{
				kind: 'e2e',
				file: SCHEDULE,
				title:
					'5 days a week with only Mon, Wed and Fri free: the stepper’s error is announced and nothing saves'
			}
		]
	},
	{
		id: '3.26',
		quote: 'available days',
		surface: 'screen',
		meets: ['src/lib/ui/profile/ScheduleEditor.svelte'],
		proof: [{ kind: 'e2e', file: SCHEDULE, title: SCHEDULE_SAVED }]
	},
	{
		id: '3.27',
		quote: 'preferred times',
		surface: 'screen',
		meets: ['src/lib/ui/profile/ScheduleEditor.svelte'],
		proof: [{ kind: 'e2e', file: SCHEDULE, title: SCHEDULE_SAVED }]
	},
	{
		id: '3.28',
		quote: 'session length',
		surface: 'screen',
		meets: ['src/lib/ui/profile/ScheduleEditor.svelte'],
		proof: [{ kind: 'e2e', file: SCHEDULE, title: SCHEDULE_SAVED }]
	},
	{
		id: '3.29',
		quote: 'session length; constraints',
		surface: 'screen',
		meets: ['src/lib/ui/profile/ScheduleEditor.svelte'],
		proof: [{ kind: 'e2e', file: SCHEDULE, title: SCHEDULE_SAVED }]
	},
	{
		id: '3.30',
		quote: 'current commitments per discipline',
		surface: 'screen',
		meets: [
			'src/lib/ui/profile/ScheduleEditor.svelte',
			'src/lib/domain/programming/commitments.ts'
		],
		proof: [{ kind: 'e2e', file: SCHEDULE, title: COMMITMENT }]
	},
	{
		id: '3.31',
		quote: 'Realistic schedule around availability',
		surface: 'system',
		meets: ['src/lib/domain/programming/demand.ts', 'src/lib/domain/programming/placement.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/demand.test.ts',
				title: 'caps training days at the available days, a commitment day counting as one'
			}
		]
	},
	{
		id: '3.32',
		quote: 'editable any time',
		surface: 'screen',
		meets: ['src/routes/(app)/profile/[section]', 'src/lib/ui/profile/ScheduleEditor.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: SCHEDULE,
				title:
					'saved twice without a reload, a new commitment stays the same row and the suggestion is kept'
			},
			{
				kind: 'e2e',
				file: 'e2e/profile-desktop.serial.e2e.ts',
				title:
					'a section opens beside the list, saves from its column, and is still there after a reload and in Postgres'
			}
		]
	}
];
