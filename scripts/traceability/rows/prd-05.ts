/** PRD §5, adaptive programming and progression. */
import type { Context, Requirement } from '../types.ts';
import { SEASON, STORY } from './season.ts';

const P = 'src/lib/domain/programming';
const RESULTS = `${P}/results.ts`;
const RESULTS_TEST = `${P}/results.test.ts`;
const NEXT_WEEK = `${P}/review/next-week.ts`;
const WEEKLY = `${P}/review/weekly.ts`;
const PRESCRIBED_TEST = 'src/lib/domain/analytics/prescribed.test.ts';
const HYPERTROPHY = `${P}/periodisation/hypertrophy.ts`;
const HYPERTROPHY_TEST = `${P}/periodisation/hypertrophy.test.ts`;
const ENDURANCE = `${P}/periodisation/endurance.ts`;
const ENDURANCE_TEST = `${P}/periodisation/endurance.test.ts`;
const SEASON_TEST = `${P}/periodisation/season.test.ts`;
const CONCURRENT = `${P}/evaluate/concurrent.ts`;
const CONCURRENT_TEST = `${P}/evaluate/concurrent.test.ts`;
const WEEK_EVAL = `${P}/evaluate/week.ts`;
const WEEK_TEST = `${P}/evaluate/week.test.ts`;
const INTERFERENCE = `${P}/interference.ts`;
const INTERFERENCE_TEST = `${P}/interference.test.ts`;
const REPAIR = `${P}/schedule/repair.ts`;
const REPAIR_TEST = `${P}/schedule/repair.test.ts`;
const FATIGUE = `${P}/load/fatigue.ts`;

/** The weekly loop (PRD §19), run on every pull request: bench felt easy, so +2.5 kg is proposed. */
const WEEKLY_E2E = 'e2e/journey-weekly-review.serial.e2e.ts';
const WEEKLY_JOURNEY =
	'journey: log today’s last session → review the week from Today → a half step and one left out → next week in Train, History and the inbox';
/** The weekly review's sections against SQL oracles, and its conflicts (scheduled CI run). */
const SECTIONS_E2E = 'e2e/reviews-sections.serial.e2e.ts';
const SECTIONS_FIGURES = 'the sections’ figures equal the oracles';
const SECTIONS_CONFLICTS = 'the hard sparring’s conflict shows its why';
/** Train's heads-up on heavy lower body before hard Muay Thai (scheduled CI run). */
const TRAIN_FINDINGS = 'e2e/train-findings.serial.e2e.ts';
const TRAIN_HEADS_UP =
	'the week’s line opens the one heads-up on the moved session and Tuesday’s, matching the evaluation in SQL';
/** M3's program journey: a generated hybrid week with no avoid finding (scheduled CI run). */
const PROGRAM_JOURNEY = 'e2e/program-journey.serial.e2e.ts';
const BLANK_1RM_JOURNEY =
	'blank 1RMs: onboarding, a week-1 baseline program built from Today, a move and a one-off swap, all in History and persisted';
/** The run and Muay Thai journey, run on every pull request. */
const RUN_MT = 'e2e/journey-run-muay-thai.serial.e2e.ts';
const RUN_MT_JOURNEY =
	'a structured run and a Muay Thai class: logged from Today, synced, and in History';
const TOOLS_TEST = 'tests/integration/coach/tools-periodisation.test.ts';
const REACTIVE_DELOAD = 'tests/integration/periodisation/reactive-deload.test.ts';
const S7_DELOAD =
	'proposes a deload of next week, from the review, with no ops and the signals as its reasons (S7)';

export const CONTEXT: readonly Context[] = [];

export const ROWS: readonly Requirement[] = [
	{
		id: '5.1',
		quote: 'Adapt to actual results, not a fixed script.',
		surface: 'system',
		meets: [RESULTS, NEXT_WEEK],
		proof: [
			{ kind: 'e2e', file: WEEKLY_E2E, title: WEEKLY_JOURNEY },
			{
				kind: 'integration',
				file: 'tests/integration/reviews/weekly.test.ts',
				title: 'proposes bench +2.5 kg on a load-based line that felt easier'
			}
		]
	},

	// Strength: what is read.
	{
		id: '5.2',
		quote: '**Strength**: prescribed weight, completed reps, actual vs target RPE, missed reps',
		surface: 'system',
		meets: ['src/lib/domain/analytics/prescribed.ts', WEEKLY],
		proof: [
			{ kind: 'e2e', file: SECTIONS_E2E, title: SECTIONS_FIGURES },
			{
				kind: 'integration',
				file: 'tests/integration/reviews/weekly.test.ts',
				title:
					'computes adherence, RPE deviation, verdicts and hard sets as the domain functions do over SQL rows'
			},
			{
				kind: 'unit',
				file: PRESCRIBED_TEST,
				title:
					'sums one planned exercise in one workout: sets, missed reps, RPE, the top set and its load'
			}
		]
	},
	{
		id: '5.3',
		quote: 'multi-session performance',
		surface: 'system',
		meets: ['src/lib/domain/analytics/prescribed.ts', RESULTS],
		proof: [
			{
				kind: 'unit',
				file: PRESCRIBED_TEST,
				title:
					'reads the last three exposures by day, of the lift itself, and lists those with missed reps'
			},
			{
				kind: 'unit',
				file: PRESCRIBED_TEST,
				title: 'with three, 2 of the 3 decide, at a mean of exactly 1.0 and over'
			}
		]
	},
	{
		id: '5.4',
		quote: 'performance, weekly volume',
		surface: 'system',
		meets: ['src/lib/domain/training/metrics.ts', WEEKLY],
		proof: [
			{ kind: 'e2e', file: SECTIONS_E2E, title: SECTIONS_FIGURES },
			{
				kind: 'integration',
				file: 'tests/integration/training/history.test.ts',
				title: "equals the domain's hard sets, weeks split on Monday in the owner's time zone"
			},
			{
				kind: 'unit',
				file: `${P}/review/weekly.test.ts`,
				title: "judges a deload week's hard sets against the range × 0.6"
			}
		]
	},
	{
		id: '5.5',
		quote: 'accumulated fatigue',
		surface: 'system',
		meets: [FATIGUE, RESULTS],
		proof: [
			{ kind: 'integration', file: REACTIVE_DELOAD, title: S7_DELOAD },
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'fatigue high → deload recommended; one signal → watch; none → none'
			},
			{
				kind: 'unit',
				file: `${P}/load/fatigue.test.ts`,
				title:
					'hardCampWeek: Monday’s hard sparring leaves Tuesday’s lower body and combat elevated or above (S10)'
			}
		]
	},

	// Strength: the rules.
	{
		id: '5.6',
		quote: 'Below target RPE consistently → consider adding load',
		surface: 'system',
		meets: [RESULTS, NEXT_WEEK, 'src/routes/(app)/progress/reviews/[[key]]/NextWeekCard.svelte'],
		proof: [
			{ kind: 'e2e', file: WEEKLY_E2E, title: WEEKLY_JOURNEY },
			{
				kind: 'integration',
				file: 'tests/integration/reviews/weekly.test.ts',
				title: 'proposes bench +2.5 kg on a load-based line that felt easier'
			},
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: '3 sessions about 1 under target: +2.5 kg on a 100 kg bench, +5 lb on an lb line'
			}
		]
	},
	{
		id: '5.7',
		quote: 'above → reduce load/volume',
		surface: 'system',
		meets: [RESULTS, NEXT_WEEK],
		proof: [
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'above twice, every rep done → a set fewer at the same load'
			},
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'above twice with a set left undone → −2.5 %; above in all three → −5 %'
			}
		],
		gap: {
			why: 'Proven in the domain only. No integration or browser test asserts a cut for a lift logged above its target RPE: the review tests on real Postgres and the weekly-review journey cover the below-target increase alone, and the season (e2e/season-story.ts act 6) logs week 4 harder than prescribed and generates week 5 from its review, but asserts only that each kept change is made as it says, not that it lowers a set or a load. The deload of the season’s act 5 comes from fatigue (row 5.9), not from this rule.',
			closes:
				'An assertion in e2e/season-story.ts act 6 that each change week 4’s review offers for a lift logged above its target RPE takes off a set or lowers the load, or a weekly-review fixture with that lift in tests/integration/reviews/weekly.test.ts and the next-week card of e2e/review-next-week.serial.e2e.ts.',
			who: 'agent'
		}
	},
	{
		id: '5.8',
		quote: 'missed reps → account for it',
		surface: 'system',
		meets: [RESULTS, NEXT_WEEK, `${P}/periodisation/deload.ts`],
		proof: [
			// Act 5: week 2 is logged with 2 reps missed on every Back squat and Deadlift set. Its
			// review's card is the deload, with "2 lifts missed reps" among the signals it lists, and
			// Accept lightens week 3's loads in Postgres. The per-lift hold and −5 % are the unit
			// tests'.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'missed reps once → hold; in two of three → −5 %'
			},
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'a decline blocks increases only: missed reps in all three still bring the load down'
			}
		]
	},
	{
		id: '5.9',
		quote: 'declining performance → consider fatigue',
		surface: 'system',
		meets: [
			RESULTS,
			`${P}/periodisation/deload.ts`,
			'src/lib/server/services/periodisation/deload.ts'
		],
		proof: [
			// Act 5: week 2 is logged at RPE 9 to 10 on week 1's loads, with reps missed on two lifts.
			// Its review's card is "Next week becomes a deload week", listing "The same loads feel …
			// RPE harder" and "2 lifts missed reps"; Accept makes week 3 a deload in Postgres (each
			// line's sets cut by the deload's factor, RPE capped, each load lightened) and on Train.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{ kind: 'integration', file: REACTIVE_DELOAD, title: S7_DELOAD },
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title:
					'a real e1RM decline with rising RPE: no increase, accessories −1 set, a fatigue flag'
			},
			{
				kind: 'unit',
				file: `${P}/periodisation/deload.test.ts`,
				title: 'deloads on watch with 2 main lifts really declining, and not on 1'
			}
		]
	},
	{
		id: '5.10',
		quote: 'Use multiple sessions before significant changes.',
		surface: 'system',
		meets: [RESULTS, `${P}/rules/results.ts`],
		proof: [
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'a single exposure → no change, however easy it was'
			},
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title:
					'significant changes wait for 3 exposures: missed reps in both of two → −2.5 %, not −5 %'
			},
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'at most +5 % or −10 % a week, whatever the table says'
			}
		]
	},
	{
		id: '5.11',
		quote: 'Estimated 1RM via appropriate formulas + RPE.',
		surface: 'system',
		meets: ['src/lib/domain/e1rm.ts', 'src/lib/domain/rpe.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/progress-strength.serial.e2e.ts',
				title: 'lifts, tonnage, muscle groups, RPE and PRs equal the oracles'
			},
			{ kind: 'unit', file: 'src/lib/domain/e1rm.test.ts', title: 'implements Epley and Brzycki' },
			{
				kind: 'unit',
				file: 'src/lib/domain/e1rm.test.ts',
				title: 'uses the RPE table when RPE is known and marks the result as estimated'
			}
		]
	},

	// Running.
	{
		id: '5.12',
		quote: '**Running**: distance, duration, pace',
		surface: 'system',
		meets: ['src/routes/workout/run/run-log.ts', RESULTS, `${P}/paces.ts`],
		proof: [
			{ kind: 'e2e', file: RUN_MT, title: RUN_MT_JOURNEY },
			{
				kind: 'e2e',
				file: 'e2e/progress-running.serial.e2e.ts',
				title: 'mileage, the longest run and pace by type equal the oracles in km'
			},
			{
				kind: 'unit',
				file: `${P}/generate-running.test.ts`,
				title: 'takes every pace, warm-up included, from a race’s VDOT ahead of a told easy pace'
			}
		]
	},
	{
		id: '5.13',
		quote: 'HR when available',
		surface: 'system',
		meets: ['src/routes/workout/run/run-log.ts', `${P}/paces.ts`],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/workout-run.serial.e2e.ts',
				title:
					'the interval run segment by segment: pace as typed, a reload restores it, Postgres has the totals and 14 segments'
			},
			{
				kind: 'unit',
				file: `${P}/hr-zones.test.ts`,
				title:
					'uses heart-rate reserve (Karvonen) from max and resting: zone 2 of 190 and 50 is 134–148 bpm'
			},
			{
				kind: 'unit',
				file: `${P}/hr-zones.test.ts`,
				title:
					'gives zones alone, with no decision, without a heart rate or with rates that cannot all be right'
			}
		]
	},
	{
		id: '5.14',
		quote: 'easy/tempo/intervals/long runs',
		surface: 'system',
		meets: [`${P}/running.ts`],
		proof: [
			{
				kind: 'unit',
				file: `${P}/running.test.ts`,
				title:
					'gives an intermediate runner with a half marathon one tempo run a week, none in the deload'
			},
			{
				kind: 'unit',
				file: `${P}/running.test.ts`,
				title: 'takes interval paces from a 10K time, and falls back to RPE and heart-rate zone'
			},
			{
				kind: 'unit',
				file: `${P}/running.test.ts`,
				title:
					'plans a time-based week 1 with no running specifics: easy runs of 30 min and a 45-minute long run'
			}
		]
	},
	{
		id: '5.15',
		quote: 'weekly mileage',
		surface: 'system',
		meets: [RESULTS, NEXT_WEEK, `${P}/running.ts`, 'src/lib/server/db/queries/history.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/progress-running.serial.e2e.ts',
				title: 'mileage, the longest run and pace by type equal the oracles in km'
			},
			{
				kind: 'integration',
				file: 'tests/integration/training/history.test.ts',
				title: 'adds km and mi runs per Monday-to-Sunday week on local dates, in the unit asked for'
			},
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'caps the week at +10 % over the last completed week'
			},
			// S3, closed by #680: a week of runs planned by time, run at 60 % of their minutes, has its
			// review shorten next week's runs to 10 % over the minutes run, in whole minutes, and
			// Accept stores exactly those durations.
			{
				kind: 'integration',
				file: 'tests/integration/reviews/time-planned-runs.test.ts',
				title: "makes its review shorten next week's runs in minutes, and accepting it stores them"
			}
		]
	},
	{
		id: '5.16',
		quote: 'race goals',
		surface: 'system',
		meets: [`${P}/periodisation/season.ts`, ENDURANCE, `${P}/paces.ts`],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/profile-goals.serial.e2e.ts',
				title:
					'event goals are added and edited from Profile, ranked, and still there after a reload and in Postgres'
			},
			{
				kind: 'unit',
				file: SEASON_TEST,
				title:
					'plans the hybrid marathon as M3 did: base, then build, peak 3 and taper 3 to race day'
			},
			{
				kind: 'unit',
				file: `${P}/generate-running.test.ts`,
				title: 'paces from the best recent race, not the latest'
			}
		]
	},
	{
		id: '5.17',
		quote: '; recovery',
		surface: 'system',
		meets: [ENDURANCE, `${P}/periodisation/season.ts`, RESULTS],
		proof: [
			{
				kind: 'unit',
				file: ENDURANCE_TEST,
				title:
					'makes every 4th week of base and build a cutback at 80 % of the biggest week, and never a peak or taper week'
			},
			{
				kind: 'unit',
				file: SEASON_TEST,
				title:
					'plans PRD §2 end to end: a fight camp with its deload, the marathon road, ending in recovery and the block after'
			},
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'steps the long run up only after a completed long run at or under its target RPE'
			}
		]
	},
	{
		id: '5.18',
		quote: 'Marathon prep: structured blocks',
		surface: 'system',
		meets: [ENDURANCE, `${P}/periodisation/season.ts`, 'src/lib/ui/program/BlockTimeline.svelte'],
		proof: [
			{
				kind: 'unit',
				file: SEASON_TEST,
				title:
					'plans the hybrid marathon as M3 did: base, then build, peak 3 and taper 3 to race day'
			},
			{
				kind: 'unit',
				file: `${P}/running.test.ts`,
				title:
					'leads a marathon 20 weeks out through outline phases to race day, each with its hooks'
			}
		],
		gap: {
			why: 'The marathon blocks are proven in the domain. On a screen, the season (e2e/season-story.ts act 1) builds a plan with a marathon from onboarding and finds on the plan one phase per stored block, one of them ‘Marathon taper’, but no assertion names the base, build or peak blocks or their weeks; train-plan.serial.e2e.ts checks the hybrid fixture’s baseline and accumulation only.',
			closes:
				'An assertion in e2e/season-story.ts act 1, or an e2e on a seeded marathon program, that the plan names base, build, peak and taper with their weeks and the race day, as Postgres stores them.',
			who: 'agent'
		}
	},
	{
		id: '5.19',
		quote: 'progressive mileage',
		surface: 'system',
		meets: [ENDURANCE, `${P}/running.ts`],
		proof: [
			{
				kind: 'unit',
				file: ENDURANCE_TEST,
				title:
					'never grows a week more than 10 % over the biggest before it, unless regaining a recent level'
			},
			{
				kind: 'unit',
				file: `${P}/generate-running.test.ts`,
				title: 'rises at most 1.5 km a week within its caps, in a marathon build and a half’s base'
			}
		]
	},
	{
		id: '5.20',
		quote: ', taper,',
		surface: 'system',
		meets: [`${P}/periodisation/taper.ts`, ENDURANCE],
		proof: [
			{
				kind: 'unit',
				file: ENDURANCE_TEST,
				title:
					'tapers a marathon 80/60/40 and a half 70/50 of the peak, the last taper week being race week'
			},
			{
				kind: 'unit',
				file: `${P}/periodisation/replan.test.ts`,
				title: 'S5: tapers on the marathon’s dates and keeps strength at maintenance'
			},
			{
				kind: 'unit',
				file: `${P}/periodisation/taper.test.ts`,
				title: 'keeps one short strength session a week, 4 days out, in an endurance taper only'
			}
		]
	},
	{
		id: '5.21',
		quote: 'race-specific workouts',
		surface: 'system',
		meets: [ENDURANCE, `${P}/running.ts`],
		proof: [
			{
				kind: 'unit',
				file: ENDURANCE_TEST,
				title:
					'puts race-specific work in every build and peak week, marathon pace as a steady segment at M pace'
			},
			{
				kind: 'unit',
				file: `${P}/generate-running.test.ts`,
				title: 'gives every marathon build week a threshold run beside the marathon-pace long run'
			}
		]
	},

	// Muay Thai and athletic.
	{
		id: '5.22',
		quote: '**Muay Thai & athletic**: sessions, duration, intensity/RPE',
		surface: 'system',
		meets: [`${P}/load/systems.ts`, 'src/lib/domain/training/vocabulary.ts'],
		proof: [
			{ kind: 'e2e', file: RUN_MT, title: RUN_MT_JOURNEY },
			{ kind: 'e2e', file: SECTIONS_E2E, title: SECTIONS_FIGURES },
			{
				kind: 'e2e',
				file: 'e2e/workout-other.serial.e2e.ts',
				title: 'an ad-hoc conditioning session with a metric of the owner’s own: Bike calories 120'
			}
		],
		gap: {
			why: 'Muay Thai is proven: the journey logs a class with its minutes and RPE, and the review reads sessions, minutes and rounds. No test logs an athletic session with its minutes and RPE and reads them back: the one athletic e2e saves a conditioning session with a custom metric and no RPE, and the review sections read Muay Thai alone.',
			closes:
				'An e2e in workout-other.serial.e2e.ts that logs an athletic session with minutes and RPE and finds both in Postgres and in Progress → General.',
			who: 'agent'
		}
	},
	{
		id: '5.23',
		quote: 'sparring, pad work, technical',
		surface: 'system',
		meets: [`${P}/other.ts`, `${P}/periodisation/fight-camp.ts`],
		proof: [
			{ kind: 'e2e', file: RUN_MT, title: RUN_MT_JOURNEY },
			{
				kind: 'unit',
				file: `${P}/other.test.ts`,
				title:
					'takes turns with pad work when the Muay Thai profile is told, sparring only in building weeks'
			},
			{
				kind: 'unit',
				file: `${P}/periodisation/fight-camp.test.ts`,
				title: 'builds hard sparring from 1 to 2 a week, never more, with rounds from 4 to 8'
			}
		],
		gap: {
			why: 'Sparring is logged in a browser test (a class with sparred true, rounds 6). Pad work and technical sessions are planned in the domain and stored in two edit tests, but no test logs one or reads it back on a screen.',
			closes:
				'An e2e in workout-other.serial.e2e.ts that logs a pad-work session and a technical session and finds each, by its kind, in Postgres and in History.',
			who: 'agent'
		}
	},
	{
		id: '5.24',
		quote: 'conditioning, S&C',
		surface: 'system',
		meets: [`${P}/periodisation/fight-camp.ts`, `${P}/generate.ts`],
		proof: [
			{
				kind: 'unit',
				file: `${P}/periodisation/fight-camp.test.ts`,
				title: 'plans conditioning only in weeks 2 to n − 1, rising from 6 to 10 rounds'
			},
			{
				kind: 'unit',
				file: `${P}/generate-combat.test.ts`,
				title:
					'gives the camp room from strength held at maintenance down to its dose and weekly sets, never from a run'
			},
			{
				kind: 'e2e',
				file: 'e2e/workout-other.serial.e2e.ts',
				title: 'an ad-hoc conditioning session with a metric of the owner’s own: Bike calories 120'
			}
		],
		gap: {
			why: 'Conditioning is logged in a browser test, but the conditioning a camp plans (rounds rising from 6 to 10) and its room beside strength are proven in the domain only: no test stores a fight-camp plan and finds its conditioning sessions in it.',
			closes:
				'An integration test that stores a fight-camp plan and asserts its conditioning sessions (rounds, RPE) in weeks 2 to n − 1, beside the held strength dose.',
			who: 'agent'
		}
	},
	{
		id: '5.25',
		quote: 'Accounted for when planning other training.',
		surface: 'system',
		meets: [
			CONCURRENT,
			INTERFERENCE,
			REPAIR,
			`${P}/placement.ts`,
			`${P}/periodisation/fight-camp.ts`
		],
		proof: [
			{ kind: 'e2e', file: PROGRAM_JOURNEY, title: BLANK_1RM_JOURNEY },
			{ kind: 'e2e', file: TRAIN_FINDINGS, title: TRAIN_HEADS_UP },
			{
				kind: 'unit',
				file: CONCURRENT_TEST,
				title:
					'hardCampWeek: residual fatigue before Tuesday’s heavy squats, naming Monday’s sparring'
			},
			// #687 (S10): a fight six weeks out stores its fight week's strength limit, plans no lift
			// after the fight's day less 5, and the re-plan accepted on week 2 keeps to it.
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/fight-week-strength.test.ts',
				title:
					'a built program’s fight week holds no strength after its Monday, and says why for the rest'
			}
		],
		gap: {
			why: 'Muay Thai classes are proven: the journey plans a week around two classes with no avoid finding, and Train warns of heavy squats before hard sparring; a fight three or more weeks out keeps strength out of its last 4 days, on real Postgres and in the season (#687). The fight itself is not accounted for everywhere (docs/known-issues.md): a generated run can be planned on fight day, since placement keeps only generated Muay Thai off it; a fight less than 3 weeks out gets no camp, so strength can be planned in its last 4 days, which the evaluator flags but the generator does not prevent; and repair outside the generator (the weekly review’s evaluation, Train’s findings, the coach’s periodisation tool) passes the week’s kind without its targets, so a suggested move can put a fight-week lift after the fight. Athletic sessions are accounted for in the domain only (interference.test.ts, demand.test.ts): no test plans a week around an athletic commitment on real Postgres or in a browser.',
			closes:
				'Placement offering no generated session on the fight’s day, a fight under 3 weeks out given the strength limit, and repair passed the week’s targets, each with a test in src/lib/domain/programming/generate-fight-week.test.ts or src/lib/domain/programming/schedule/repair.test.ts; and a profile with an athletic commitment, built through the build service (integration) with the week judged by evaluateWeek, asserting the strength sessions keep clear of it.',
			who: 'agent'
		}
	},

	// Hypertrophy.
	{
		id: '5.26',
		quote: '**Hypertrophy**: sets per muscle group, weekly volume',
		surface: 'system',
		meets: [HYPERTROPHY, `${P}/volume.ts`],
		proof: [
			{ kind: 'e2e', file: SECTIONS_E2E, title: SECTIONS_FIGURES },
			{
				kind: 'unit',
				file: HYPERTROPHY_TEST,
				title: 'starts at the band’s low end and adds sets each week: [10, 12], then [12, 14]'
			},
			{
				kind: 'unit',
				file: `${P}/volume.test.ts`,
				title:
					'gives a hypertrophy goal 10–20 hard sets for every major group in every full-volume week'
			}
		]
	},
	{
		id: '5.27',
		quote: 'exercise selection',
		surface: 'system',
		meets: [`${P}/selection.ts`, `${P}/splits.ts`],
		proof: [
			{
				kind: 'unit',
				file: `${P}/selection.test.ts`,
				title: 'records each main lift and why it fills its slot'
			},
			{
				kind: 'unit',
				file: `${P}/splits.test.ts`,
				title: 'trains hypertrophy for size, its main slots open to the best fit'
			},
			{
				kind: 'unit',
				file: `${P}/generate-phasing.test.ts`,
				title:
					'keeps every exercise of a week in the weeks after it, and the deload on the first week’s'
			}
		]
	},
	{
		id: '5.28',
		quote: 'rep ranges',
		surface: 'system',
		meets: [HYPERTROPHY, `${P}/rules/hypertrophy.ts`],
		proof: [{ kind: 'unit', file: HYPERTROPHY_TEST, title: 'gives rep ranges by exercise kind' }]
	},
	{
		id: '5.29',
		quote: 'ranges, RPE',
		surface: 'system',
		meets: [HYPERTROPHY, `${P}/rules/hypertrophy.ts`],
		proof: [
			{
				kind: 'unit',
				file: HYPERTROPHY_TEST,
				title: 'ramps the top set from RPE 7 to 9, an isolation’s last set to 9.5'
			},
			{
				kind: 'unit',
				file: `${P}/generate-phasing.test.ts`,
				title:
					'prescribes and loads the main lifts at the week’s top RPE, under the isolations’ cap'
			}
		]
	},
	{
		id: '5.30',
		quote: 'frequency',
		surface: 'system',
		meets: [`${P}/splits.ts`, `${P}/rules/strength.ts`],
		proof: [
			{
				kind: 'unit',
				file: `${P}/splits.test.ts`,
				title: 'trains hypertrophy for size, its main slots open to the best fit'
			}
		],
		gap: {
			why: 'Frequency is set only by the split chosen for the number of days (rule strength.layout_by_days: "every muscle about twice a week"). No test counts how often each major group is trained in a week, and nothing tracks or adjusts frequency from results.',
			closes:
				'A unit test over chooseSplit for a hypertrophy goal on 2 to 6 days: every major group is trained at least twice a week, or the rule says why not.',
			who: 'agent'
		}
	},
	{
		id: '5.31',
		quote: 'progression',
		surface: 'system',
		meets: [HYPERTROPHY, RESULTS],
		proof: [
			{
				kind: 'unit',
				file: `${P}/generate-phasing.test.ts`,
				title:
					'rises week on week and never falls until the deload, which drops below the first week'
			},
			{
				kind: 'unit',
				file: HYPERTROPHY_TEST,
				title: 'never lowers volume until the deload, each step at most 2 sets and 20 %'
			}
		]
	},
	{
		id: '5.32',
		quote: 'manage hypertrophy blocks',
		surface: 'system',
		meets: [HYPERTROPHY, `${P}/periodisation/season.ts`],
		proof: [
			{
				kind: 'unit',
				file: HYPERTROPHY_TEST,
				title: 'plans 4-, 5- and 6-week blocks, each with its deload, and refuses any other length'
			},
			{
				kind: 'unit',
				file: SEASON_TEST,
				title:
					'builds a hypertrophy block with its deload at the cadence and the sets ramp in one decision'
			},
			{
				kind: 'unit',
				file: `${P}/periodisation/replan.test.ts`,
				title: 'plans a hypertrophy block after the marathon, its event blocks untouched'
			}
		]
	},
	{
		id: '5.33',
		quote: 'adjust volume from results and recovery',
		surface: 'system',
		meets: [RESULTS, NEXT_WEEK, `${P}/periodisation/deload.ts`],
		proof: [
			// Act 5: a hard week's review proposes the deload, and Accept cuts each line of week 3 to
			// the deload's share of its sets, in Postgres.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{ kind: 'integration', file: REACTIVE_DELOAD, title: S7_DELOAD },
			{
				kind: 'unit',
				file: RESULTS_TEST,
				title: 'above twice, every rep done → a set fewer at the same load'
			},
			{
				kind: 'unit',
				file: `${P}/review/next-week.test.ts`,
				title: 'deloads only the main lifts when fatigue is high on a normal week'
			}
		],
		gap: {
			why: 'From results, half is shown: the season (act 5) takes a week that went badly to the deload card, Accept and a week 3 with its sets cut, on a strength program, not a hypertrophy one; a set taken off a lift logged above its target (reduce_volume) still never runs past the domain (row 5.7). From recovery, nothing can be: no screen records a recovery note (S2 in docs/known-issues.md, marked in act 5), so soreness and sleep, two of the signals that bring a deload on, never come from the owner.',
			closes:
				'A hypertrophy week whose lifts felt harder than planned, its set-fewer changes asserted in tests/integration/reviews/weekly.test.ts and the next-week card of e2e/review-next-week.serial.e2e.ts; and S2 fixed: a screen that records a recovery note, a review whose fatigue reads it, and act 5’s knownDefect(‘S2’) marker made a plain assertion.',
			who: 'agent'
		}
	},

	// Concurrent training.
	{
		id: '5.34',
		quote: '**Concurrent training (critical)**: whole-schedule view of accumulated workload',
		surface: 'system',
		meets: [FATIGUE, 'src/lib/server/services/periodisation/context.ts'],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/context.test.ts',
				title:
					'each day’s total equals a SQL oracle and M6’s dailyLoads; discarded and other owners’ workouts never count'
			},
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/context.test.ts',
				title:
					'reads the whole range: a session planned before today and never logged is named missed'
			},
			{
				kind: 'unit',
				file: `${P}/load/fatigue.test.ts`,
				title: 'counts a completed planned session once, as logged'
			}
		]
	},
	{
		id: '5.35',
		quote: "Don't blindly schedule heavy squats right before hard Muay Thai",
		surface: 'system',
		meets: [INTERFERENCE, WEEK_EVAL, REPAIR],
		proof: [
			{ kind: 'e2e', file: TRAIN_FINDINGS, title: TRAIN_HEADS_UP },
			{
				kind: 'integration',
				file: TOOLS_TEST,
				title:
					'the week-repair script proposes the engine’s repair exactly as computed, with three model calls and no draft'
			},
			{
				kind: 'unit',
				file: WEEK_TEST,
				title:
					'squat_before_sparring gives one avoid finding, naming Monday and Tuesday, with its why'
			}
		]
	},
	{
		id: '5.36',
		quote: 'high-volume legs before a long run',
		surface: 'system',
		meets: [INTERFERENCE, WEEK_EVAL, REPAIR],
		proof: [
			{
				kind: 'unit',
				file: WEEK_TEST,
				title: 'legs_before_long_run and intervals_after_demanding give theirs'
			},
			{
				kind: 'unit',
				file: REPAIR_TEST,
				title:
					'legs_before_long_run moves the generated legs day off Friday, with schedule_repaired naming the rule'
			},
			{ kind: 'unit', file: INTERFERENCE_TEST, title: "is 'avoid' the day before a long run" },
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'S3: answers ‘Does next week clash?’ with legs the day before the long run as a grounded fact citing both sessions, and offers the engine’s fix'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'S3: the week-repair script proposes the engine’s repair of legs before the long run exactly as computed, and accepted it clears next week'
			}
		],
		gap: {
			why: 'Proven in the domain and through the coach’s scripted turns. Every test on real Postgres and on Train uses the squats-before-Muay Thai example: no week with heavy legs the day before a long run is evaluated in SQL by Train’s evaluation service or shown as a heads-up on Train. The weekly review e2e shows legs still tired for a long run only as residual fatigue in a logged week.',
			closes:
				'A seeded week with legs the day before the long run through tests/integration/periodisation/evaluate.test.ts and Train’s heads-up in e2e/train-findings.serial.e2e.ts.',
			who: 'agent'
		}
	},
	{
		id: '5.37',
		quote: 'intense intervals right after a very demanding day',
		surface: 'system',
		meets: [INTERFERENCE, WEEK_EVAL, REPAIR],
		proof: [
			{ kind: 'unit', file: INTERFERENCE_TEST, title: "is 'avoid' after a long run" },
			{
				kind: 'unit',
				file: INTERFERENCE_TEST,
				title: 'counts a day of two hard sessions as very demanding, and names them both'
			},
			{
				kind: 'unit',
				file: WEEK_TEST,
				title: 'legs_before_long_run and intervals_after_demanding give theirs'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'S4: answers ‘Does next week clash?’ with intervals the day after a very demanding day as a grounded fact citing both sessions, and offers the engine’s fix'
			},
			{
				kind: 'integration',
				file: 'tests/integration/coach/tools-periodisation.test.ts',
				title:
					'S4: the week-repair script proposes the engine’s repair of intervals after the sparring exactly as computed, and accepted it clears next week'
			}
		],
		gap: {
			why: 'Proven in the domain and through the coach’s scripted turns. The rule (placement.intervals_after_very_demanding) is cited by no browser test, and no week with intervals the day after a very demanding day is evaluated in SQL by Train’s evaluation service or shown on Train.',
			closes:
				'A seeded week with intervals after a long run through tests/integration/periodisation/evaluate.test.ts and Train’s heads-up in e2e/train-findings.serial.e2e.ts.',
			who: 'agent'
		}
	},
	{
		id: '5.38',
		quote: 'Consider interference',
		surface: 'system',
		meets: [CONCURRENT, INTERFERENCE],
		proof: [
			{ kind: 'e2e', file: SECTIONS_E2E, title: SECTIONS_CONFLICTS },
			{
				kind: 'integration',
				file: 'tests/integration/reviews/weekly-conflicts.test.ts',
				title:
					'lists hard sparring logged Monday, then heavy squats Tuesday, as residual fatigue with its why'
			},
			{
				kind: 'unit',
				file: CONCURRENT_TEST,
				title: 'three hard days in a row is avoid, but three commitments are not'
			}
		]
	},
	{
		id: '5.39',
		quote: 'interference, recovery',
		surface: 'system',
		meets: [FATIGUE, CONCURRENT],
		proof: [
			{ kind: 'e2e', file: SECTIONS_E2E, title: SECTIONS_CONFLICTS },
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/context.test.ts',
				title:
					'hard sparring logged on Monday makes Tuesday’s heavy squats a residual-fatigue finding, with the fix'
			},
			{
				kind: 'unit',
				file: CONCURRENT_TEST,
				title:
					'an RPE 8 session in a deload or recovery week gives recovery_week_limits; a cutback week’s strength is not limited'
			}
		]
	},
	{
		id: '5.40',
		quote: ', goal priority',
		surface: 'system',
		meets: [
			`${P}/priority/weights.ts`,
			CONCURRENT,
			REPAIR,
			'src/lib/server/services/periodisation/priority.ts'
		],
		proof: [
			// Act 4: strength moves above the marathon on Profile → Goals. The re-plan notice is on
			// Profile and on Train's week note; the proposal changes weeks 2 to 6 only, and its stored
			// impact and, after Accept, the new version give no week fewer hard sets or more running
			// minutes, and at least one week more strength or less running. Week 1 and the log are
			// untouched, and the version before stays viewable.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/priority-replan.test.ts',
				title: 'a reorder proposes a goal_priority re-plan, starting today'
			},
			{ kind: 'unit', file: CONCURRENT_TEST, title: 'costs scale with the harmed goal’s weight' },
			{
				kind: 'unit',
				file: REPAIR_TEST,
				title:
					'with only Monday and Friday free around Tuesday and Thursday classes and a Saturday long run, the higher-priority goal keeps its day'
			}
		]
	},
	{
		id: '5.41',
		quote: 'explain meaningful tradeoffs',
		twin: '5.42',
		surface: 'coach',
		meets: [
			'src/lib/server/agent/tools/periodisation.ts',
			'src/lib/server/services/periodisation/explain.ts'
		],
		proof: [
			{
				kind: 'integration',
				file: TOOLS_TEST,
				title:
					'answer ‘Why is my week shaped like this?’ quoting the decisions, every block grounded'
			},
			{
				kind: 'integration',
				file: TOOLS_TEST,
				title:
					'gives the goal’s priority as a metric, the decisions with their ids, the owner’s first, the kept clash and the road'
			}
		]
	},
	{
		id: '5.42',
		quote: 'explain meaningful tradeoffs',
		twin: '5.41',
		surface: 'screen',
		meets: [
			'src/routes/(app)/train/WeekNoteSheet.svelte',
			'src/lib/ui/program/SessionCard.svelte',
			'src/lib/server/services/periodisation/explain.ts'
		],
		proof: [
			{ kind: 'e2e', file: TRAIN_FINDINGS, title: TRAIN_HEADS_UP },
			{
				kind: 'e2e',
				file: 'e2e/design-program.e2e.ts',
				title:
					'a week finding is one line under its card, words first, its why behind a native disclosure'
			},
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/explain.test.ts',
				title: 'becomes the resolution of the finding it explains, and is listed in the why'
			}
		],
		gap: {
			why: 'Train explains a clash with its why and its fix in a browser, but a kept priority trade-off (‘Trade-off, explained’) and the ‘Why <day>?’ list are checked in a browser only on /design’s fixture, never on a real program; on real data they are proven by integration tests alone.',
			closes:
				'An e2e on a seeded program whose week keeps a clash for the higher-priority goal: Train shows the trade-off note and the day’s why with its stored decisions.',
			who: 'agent'
		}
	}
];
