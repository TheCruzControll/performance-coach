/** PRD §2, training disciplines and goals. */
import type { Context, Requirement } from '../types.ts';

const PROGRAM_JOURNEY = 'e2e/program-journey.serial.e2e.ts';
const BLANK_1RM_JOURNEY =
	'blank 1RMs: onboarding, a week-1 baseline program built from Today, a move and a one-off swap, all in History and persisted';
const MEASURED_1RM_JOURNEY =
	'measured 1RMs: every main lift is a percentage of the measured 1RM with a load in kg, never RPE alone';
const ONBOARDING = 'e2e/onboarding.serial.e2e.ts';
const ONBOARDING_JOURNEY =
	'a fight and a marathon, every 1RM blank: set up step by step, stored, and Today after';
const GOALS = 'e2e/profile-goals.serial.e2e.ts';
const EVENT_GOALS =
	'event goals are added and edited from Profile, ranked, and still there after a reload and in Postgres';
const GENERAL_GOAL =
	'a general goal saves only once it says what to improve and how it’s measured, and the sheet says what is missing';
const TARGETS = 'tests/integration/analytics/targets.test.ts';
const PRIORITY_SPLIT = 'read the split the generator chose from the goals as prepare ranked them';
const HYPERTROPHY_BLOCK =
	"read a hypertrophy block's own rising range, unscaled, and its deload's scaled";
const CATALOG = 'src/lib/domain/profile/catalog.ts';
const GOAL_SHEET = 'src/lib/ui/profile/GoalSheet.svelte';
const SPLITS = 'src/lib/domain/programming/splits.ts';
const INTERFERENCE = 'src/lib/domain/programming/interference.ts';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '2.1',
		quote: 'data model must not be weightlifting-only and must be extensible',
		surface: 'system',
		meets: [CATALOG, 'src/lib/server/db/schema/profile.ts'],
		proof: [
			{
				kind: 'e2e',
				file: GOALS,
				title: 'a discipline of your own is named, and the goal keeps it by that name'
			},
			{
				kind: 'integration',
				file: 'tests/integration/profile/goals.test.ts',
				title: 'supports several concurrent goals across disciplines'
			}
		]
	},
	{
		id: '2.2',
		quote: 'powerlifting',
		surface: 'system',
		meets: [SPLITS, 'src/lib/domain/programming/loads.ts'],
		proof: [{ kind: 'e2e', file: PROGRAM_JOURNEY, title: MEASURED_1RM_JOURNEY }]
	},
	{
		id: '2.3',
		quote: 'Olympic weightlifting',
		surface: 'system',
		meets: [SPLITS],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/splits.test.ts',
				title: 'gives each discipline with a split of its own that split, whatever the count'
			}
		],
		gap: {
			why: 'Only a unit test picks the weightlifting split; no test builds and stores a plan for a weightlifting goal through the build service, nor shows it in Train.',
			closes:
				'An integration test (or an e2e Build from Today) for a weightlifting goal that stores week 1 and asserts the competition lifts lead its strength days.',
			who: 'agent'
		}
	},
	{
		id: '2.4',
		quote: 'general strength',
		surface: 'system',
		meets: [SPLITS, 'src/lib/domain/programming/progression.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{
				kind: 'e2e',
				file: 'e2e/journey-strength.serial.e2e.ts',
				title:
					'a week 1 the generator built: its first strength session asks for a load by RPE, invents none, and a logged set reaches Postgres'
			}
		]
	},
	{
		id: '2.5',
		quote: 'hypertrophy/bodybuilding',
		surface: 'system',
		meets: ['src/lib/domain/programming/volume.ts', 'src/lib/domain/programming/periodisation'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/volume.test.ts',
				title:
					'gives a hypertrophy goal 10–20 hard sets for every major group in every full-volume week'
			},
			{ kind: 'integration', file: TARGETS, title: HYPERTROPHY_BLOCK }
		],
		gap: {
			why: 'The hypertrophy plan is proven in the domain, and an integration test reads the muscle-group targets of a block taken from a scenario fixture. No test builds and stores a plan for a hypertrophy goal through the build service, nor shows it in Train.',
			closes:
				'An integration test (or an e2e Build from Today) for a hypertrophy goal that stores week 1 and asserts its volume per muscle group and its rising ramp.',
			who: 'agent'
		}
	},
	{
		id: '2.6',
		quote: 'running, half-marathon/marathon prep',
		surface: 'system',
		meets: ['src/lib/domain/programming/running.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/running.test.ts',
				title:
					'plans a time-based week 1 with no running specifics: easy runs of 30 min and a 45-minute long run'
			}
		]
	},
	{
		id: '2.7',
		quote: 'half-marathon/marathon prep',
		surface: 'system',
		meets: ['src/lib/domain/programming/running.ts', 'src/lib/domain/programming/blocks.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/preview.test.ts',
				title: 'a taper for a race inside the outline splices a taper block ending on its day'
			},
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/road-view.test.ts',
				title: 'a pre-M7 half reads Half marathon, never Marathon'
			}
		]
	},
	{
		id: '2.8',
		quote: 'marathon prep, Muay Thai',
		surface: 'system',
		meets: ['src/lib/domain/programming/other.ts', 'src/lib/domain/programming/commitments.ts'],
		proof: [{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY }]
	},
	{
		id: '2.9',
		quote: 'general athletic performance',
		surface: 'system',
		meets: [SPLITS, 'src/lib/domain/programming/added.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/splits.test.ts',
				title: 'gives each discipline with a split of its own that split, whatever the count'
			}
		],
		gap: {
			why: 'The athletic split (power slots) is only unit-tested; no test builds and stores a plan for a general athletic goal through the build service.',
			closes:
				'An integration test that builds and stores a plan for an athletic goal and asserts its days open with the power slot.',
			who: 'agent'
		}
	},
	{
		id: '2.10',
		quote: 'custom goals',
		surface: 'system',
		meets: [CATALOG, 'src/lib/domain/programming/other.ts'],
		proof: [
			{
				kind: 'e2e',
				file: GOALS,
				title: 'a discipline of your own is named, and the goal keeps it by that name'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/other.test.ts',
				title:
					'gives a custom-discipline goal sessions titled with its name, at RPE 6 for the session length'
			}
		],
		gap: {
			why: 'A custom discipline can be named and stored (e2e), but planning for it is only unit-tested: no test builds a plan for a custom goal through the build service.',
			closes:
				'An integration test that builds and stores a plan for a custom-discipline goal and asserts its sessions carry the custom name.',
			who: 'agent'
		}
	},
	{
		id: '2.11',
		quote: 'Multiple **concurrent goals**',
		surface: 'screen',
		meets: ['src/lib/ui/profile/GoalsEditor.svelte', 'src/lib/server/services/profile/goals.ts'],
		proof: [
			{ kind: 'e2e', file: ONBOARDING, title: ONBOARDING_JOURNEY },
			{ kind: 'e2e', file: GOALS, title: EVENT_GOALS }
		]
	},
	{
		id: '2.12',
		quote: 'e.g. Muay Thai fight + maintain strength + marathon + build muscle',
		surface: 'system',
		meets: ['src/lib/server/services/profile/goals.ts', 'src/lib/domain/programming/priority'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/profile/goals.test.ts',
				title: 'supports several concurrent goals across disciplines'
			},
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/road-view.test.ts',
				title:
					'an M7-built multiGoal program: the fight leads, the marathon trains alongside, the rest held'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/priority/doses.test.ts',
				title:
					'in the fight window doses build muscle and keep strength, not the marathon or the fight'
			}
		]
	},
	{
		id: '2.13',
		quote: 'The coach reasons about **total training load across disciplines** and interference',
		surface: 'coach',
		meets: [INTERFERENCE, 'src/lib/server/agent/tools/periodisation.ts'],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'judges the owner’s move as one avoid finding, scored with its method, citing the sessions'
			},
			{
				kind: 'e2e',
				file: 'e2e/train-findings.serial.e2e.ts',
				title:
					'the week’s line opens the one heads-up on the moved session and Tuesday’s, matching the evaluation in SQL'
			}
		]
	},
	{
		id: '2.14',
		quote: 'high running volume vs. lower-body lifting recovery',
		surface: 'coach',
		meets: [INTERFERENCE],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/interference.test.ts',
				title: "is 'avoid' the day before a long run"
			}
		],
		gap: {
			why: 'Proven in the domain, and by a generated week that holds running and lower-body lifting with no avoid finding. No test puts high running volume (a long run) beside lower-body lifting on real Postgres, shows it as a heads-up on Train, or has the coach explain it: every test beyond the domain uses the squats-before-Muay Thai example.',
			closes:
				'A seeded week with legs the day before the long run through tests/integration/periodisation/evaluate.test.ts, Train’s heads-up in e2e/train-findings.serial.e2e.ts, and a scripted coach turn (row 5.36).',
			who: 'agent'
		}
	},
	{
		id: '2.15',
		quote: 'hard Muay Thai sessions add fatigue',
		surface: 'coach',
		meets: [INTERFERENCE, 'src/lib/domain/programming/demand.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/context.test.ts',
				title:
					'hard sparring logged on Monday makes Tuesday’s heavy squats a residual-fatigue finding, with the fix'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'judges the owner’s move as one avoid finding, scored with its method, citing the sessions'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/interference.test.ts',
				title: "is 'avoid' for squats on Monday before Tuesday sparring, not before a light class"
			}
		]
	},
	{
		id: '2.16',
		quote: 'strength volume changes during marathon prep',
		surface: 'system',
		meets: ['src/lib/domain/programming/volume.ts', 'src/lib/domain/programming/periodisation'],
		proof: [
			{ kind: 'integration', file: TARGETS, title: PRIORITY_SPLIT },
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/volume.test.ts',
				title: 'gives strength 4–10 when it is held at maintenance behind a marathon'
			}
		]
	},
	{
		id: '2.17',
		quote: 'hypertrophy phase ≠ competition prep',
		surface: 'coach',
		meets: ['src/lib/domain/programming/periodisation'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/generate-phasing.test.ts',
				title: 'plans each phase its own scheme: 6–8, then 3–5, then 1–3, then singles and doubles'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/generate-phasing.test.ts',
				title: 'plans every building week’s hard sets per group in its own setsPerGroup'
			},
			{ kind: 'integration', file: TARGETS, title: HYPERTROPHY_BLOCK }
		],
		gap: {
			why: 'The meet-prep phases are only unit-tested, and the hypertrophy integration test reads one block alone: no test stores a competition-prep plan and a hypertrophy plan and asserts they differ in reps, intensity and volume.',
			closes:
				'An integration test that stores the meetPrep and hypertrophyBlock scenarios through the build service and compares their main-lift reps, top RPE and weekly hard sets.',
			who: 'agent'
		}
	},
	{
		id: '2.18',
		quote: 'Understands differences between training for strength, endurance',
		surface: 'system',
		meets: [CATALOG, 'src/lib/domain/programming/generate.ts'],
		proof: [{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY }]
	},
	{
		id: '2.19',
		quote: 'skill, conditioning, hypertrophy',
		surface: 'system',
		meets: [CATALOG, 'src/lib/domain/programming/added.ts', 'src/lib/domain/programming/other.ts'],
		proof: [
			{ kind: 'integration', file: TARGETS, title: HYPERTROPHY_BLOCK },
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/added.test.ts',
				title: 'builds hypertrophy as hypertrophy, and conditioning as athletic conditioning'
			}
		],
		gap: {
			why: 'Hypertrophy is proven through a stored plan, and skill only as Muay Thai classes; conditioning (fight conditioning, athletic conditioning) and weightlifting as a skill are planned in code that only unit tests reach.',
			closes:
				'An integration test that stores a fight-camp plan and an athletic plan and asserts their conditioning sessions (rounds, RPE) differ from strength and endurance work.',
			who: 'agent'
		}
	},
	{
		id: '2.20',
		quote:
			'**Goal onboarding** asks whether the owner is training for (a) a specific competition/event',
		surface: 'screen',
		meets: [
			'src/lib/ui/profile/GoalsEditor.svelte',
			GOAL_SHEET,
			'src/routes/onboarding/[[step]]/+page.server.ts'
		],
		proof: [{ kind: 'e2e', file: ONBOARDING, title: ONBOARDING_JOURNEY }]
	},
	{
		id: '2.21',
		quote: '(b) a general performance goal',
		surface: 'screen',
		meets: ['src/lib/ui/profile/GoalsEditor.svelte', GOAL_SHEET],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/onboarding-desktop.serial.e2e.ts',
				title:
					'welcome to review with the keyboard alone, each step a card with its actions in view'
			},
			{ kind: 'e2e', file: GOALS, title: GENERAL_GOAL }
		]
	},
	{
		id: '2.22',
		quote: '(c) multiple goals simultaneously',
		surface: 'screen',
		meets: ['src/lib/ui/profile/GoalsEditor.svelte'],
		proof: [
			{
				kind: 'e2e',
				file: GOALS,
				title:
					'in onboarding, several goals at once are added one by one and ranked 1 and 2 in the order they were added'
			}
		]
	},
	{
		id: '2.23',
		quote: 'Event goals collect: event type, date',
		surface: 'screen',
		meets: [GOAL_SHEET, 'src/lib/domain/profile/schemas.ts'],
		proof: [
			{ kind: 'e2e', file: GOALS, title: EVENT_GOALS },
			{
				kind: 'e2e',
				file: GOALS,
				title:
					'an event without a date says so as an alert, moves focus to the date and saves nothing'
			}
		]
	},
	{
		id: '2.24',
		quote: 'weight class (if applicable)',
		surface: 'screen',
		meets: [GOAL_SHEET],
		proof: [
			{ kind: 'e2e', file: GOALS, title: EVENT_GOALS },
			{
				kind: 'e2e',
				file: GOALS,
				title: 'the weight class and the target show what is wrong with them'
			}
		]
	},
	{
		id: '2.25',
		quote: 'target performance',
		surface: 'screen',
		meets: [GOAL_SHEET],
		proof: [{ kind: 'e2e', file: GOALS, title: EVENT_GOALS }]
	},
	{
		id: '2.26',
		quote: 'requirements/constraints',
		surface: 'screen',
		meets: [GOAL_SHEET],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/profile/goals.test.ts',
				title: 'stores an event goal and a general goal with their own fields, ranked in order'
			},
			{
				kind: 'e2e',
				file: GOALS,
				title: 'switching an event goal to general clears its event fields in Postgres'
			}
		],
		gap: {
			why: 'The sheet has a "Requirements or constraints" field, but no e2e types into it and reads it back: the one e2e that stores requirements posts them to the form action and only checks they are cleared.',
			closes:
				'profile-goals.serial.e2e.ts fills "Requirements or constraints" in the event sheet, saves, and finds it in Postgres and in the sheet after a reload.',
			who: 'agent'
		}
	},
	{
		id: '2.27',
		quote: 'General goals collect: what to improve and how progress is measured.',
		surface: 'screen',
		meets: [GOAL_SHEET],
		proof: [{ kind: 'e2e', file: GOALS, title: GENERAL_GOAL }]
	},
	{
		id: '2.28',
		quote: 'Goals and priorities change over time',
		surface: 'screen',
		meets: ['src/lib/ui/profile/GoalsEditor.svelte', 'src/lib/server/services/profile/goals.ts'],
		proof: [
			{
				kind: 'e2e',
				file: GOALS,
				title:
					'a goal moves up the ranking by its arrow: the move is announced, and the order is stored and still there after a reload'
			},
			{
				kind: 'e2e',
				file: GOALS,
				title:
					'a goal achieved leaves the ranking for Past goals, one row away, and the rest move up; made active again there, it goes last'
			}
		],
		gap: {
			why: "Its test 'a goal achieved leaves the ranking for Past goals' (e2e/profile-goals.serial.e2e.ts) failed in the last full CI run (47404061725 on e66acfbd, 2026-12-04; docs/known-issues.md), so it proves nothing until a full run passes it.",
			closes:
				'A full CI run on main passes that test, recorded in scripts/traceability/full-run.ts with `node scripts/traceability/record-run.ts <runId>`',
			who: 'agent'
		}
	},
	{
		id: '2.29',
		quote: 'the coach knows which goal wins when demands conflict',
		surface: 'coach',
		meets: ['src/lib/domain/programming/demand.ts', 'src/lib/domain/programming/priority'],
		proof: [
			{ kind: 'integration', file: TARGETS, title: PRIORITY_SPLIT },
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'gives the goal’s priority as a metric, the decisions with their ids, the owner’s first, the kept clash and the road'
			},
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/priority-replan.test.ts',
				title: 'a reorder proposes a goal_priority re-plan, starting today'
			}
		]
	}
];
