/** PRD §11, weekly reviews and training cycles. */
import type { Context, Requirement } from '../types.ts';
import { SEASON, STORY } from './season.ts';

const REVIEWS = 'e2e/reviews.serial.e2e.ts';
const SECTIONS = 'e2e/reviews-sections.serial.e2e.ts';
const WEEKLY_JOURNEY = 'e2e/journey-weekly-review.serial.e2e.ts';
const NEXT_WEEK = 'e2e/review-next-week.serial.e2e.ts';
const CYCLE = 'e2e/cycle-review.serial.e2e.ts';
const NEXT_CYCLE = 'e2e/next-cycle.serial.e2e.ts';
const CYCLE_JOURNEY = 'e2e/journey-cycle-review.serial.e2e.ts';
const GENERATE = 'src/lib/domain/programming/next-block/generate.test.ts';

const REVIEW_FIGURES =
	'the review’s planned against completed, adherence and trends equal the oracle and the snapshot';
const SECTION_FIGURES = 'the sections’ figures equal the oracles';
const WEEKLY_LOOP =
	'review the week from Today → a half step and one left out → next week in Train, History and the inbox';
const CYCLE_FIGURES =
	'its figures equal the oracles, and the effectiveness table leads to Keep or Rotate';
const CYCLE_DESKTOP = 'the list beside the review, every section in full, nothing scrolls sideways';
const CYCLE_LOOP =
	'end of block → cycle review → next block → Train week 1 → History → inbox, on an iPhone';
const NEXT_CYCLE_START =
	'start: the plan overview lists the planned weeks, Train opens on week 1, History keeps the old version';
const CYCLE_EVALUATION =
	'evaluates adherence, effectiveness, hard sets, goals and deload need as the domain functions do over SQL rows';

const REVIEW_DIR = 'src/routes/(app)/progress/reviews/[[key]]';
const WEEKLY_SCREEN = `${REVIEW_DIR}/WeeklyReview.svelte`;
const SECTIONS_SCREEN = `${REVIEW_DIR}/Parts.svelte`;
const WEEKLY_DOMAIN = 'src/lib/domain/programming/review/weekly.ts';
const CYCLE_SCREEN = `${REVIEW_DIR}/CycleReview.svelte`;
const CYCLE_DOMAIN = 'src/lib/domain/programming/review/cycle.ts';
/** The next block's screens: its Start (NextBlock), the page of what changes and the exercises' taps (Parts). */
const NEXT_CYCLE_SCREENS = [
	`${REVIEW_DIR}/NextBlock.svelte`,
	`${REVIEW_DIR}/WhatChanges.svelte`,
	SECTIONS_SCREEN
] as const;
const NEXT_BLOCK = 'src/lib/domain/programming/next-block/generate.ts';

export const CONTEXT: readonly Context[] = [];

/**
 * What S6's fix left: a block cut in two by a re-plan made before it is not repaired, and its
 * review at its end reads only the weeks after the re-plan (row 11.12). The figures these rows
 * certify are the ones such a review would get wrong.
 */
const SPLIT_BEFORE_FIX = {
	why: 'Proven on a block planned or re-planned since S6’s fix. A block cut in two by a re-plan made before it is not repaired, and its review would leave the weeks before the re-plan out of this section (row 11.12). No one has checked whether production holds such a block.',
	closes:
		'Row 11.12’s gap closes: production is checked and holds no block cut in two, or the owner decides what to do with one.',
	who: 'owner'
} as const;

export const ROWS: readonly Requirement[] = [
	{
		id: '11.1',
		quote: '**Weekly review**: planned vs completed',
		surface: 'screen',
		meets: [WEEKLY_SCREEN, WEEKLY_DOMAIN, 'src/lib/server/services/reviews/weekly.ts'],
		proof: [
			{ kind: 'e2e', file: REVIEWS, title: REVIEW_FIGURES },
			{ kind: 'e2e', file: WEEKLY_JOURNEY, title: WEEKLY_LOOP }
		]
	},
	{
		id: '11.2',
		quote: 'completed, adherence',
		surface: 'screen',
		meets: [WEEKLY_SCREEN, WEEKLY_DOMAIN],
		proof: [{ kind: 'e2e', file: REVIEWS, title: REVIEW_FIGURES }]
	},
	{
		id: '11.3',
		quote: 'performance trends',
		surface: 'screen',
		meets: [WEEKLY_SCREEN, WEEKLY_DOMAIN, 'src/lib/domain/analytics/trend.ts'],
		proof: [{ kind: 'e2e', file: REVIEWS, title: REVIEW_FIGURES }]
	},
	{
		id: '11.4',
		quote: 'actual vs target RPE',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, WEEKLY_DOMAIN],
		proof: [{ kind: 'e2e', file: SECTIONS, title: SECTION_FIGURES }]
	},
	{
		id: '11.5',
		quote: 'RPE, volume/intensity',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, WEEKLY_DOMAIN],
		proof: [
			{ kind: 'e2e', file: SECTIONS, title: SECTION_FIGURES },
			{
				kind: 'integration',
				file: 'tests/integration/reviews/weekly.test.ts',
				title:
					'computes adherence, RPE deviation, verdicts and hard sets as the domain functions do over SQL rows'
			}
		],
		gap: {
			why: 'Half the pair: the Volume and intensity section’s tonnage and hard sets per group equal the oracles, but its intensity line (volume:intensity, the mean % of each lift’s estimated 1RM) is asserted by no test, on screen or below it.',
			closes:
				'A reviews-sections.serial.e2e.ts assertion that the volume:intensity item’s value equals an oracle of the week’s mean working load as a % of each lift’s best e1RM.',
			who: 'agent'
		}
	},
	{
		id: '11.6',
		quote: 'running mileage/pace',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, WEEKLY_DOMAIN],
		proof: [{ kind: 'e2e', file: SECTIONS, title: SECTION_FIGURES }],
		gap: {
			why: 'Half the pair: the Running section’s distance this week and the week before equal the oracle, but its pace by run type (running:pace:*) is asserted by no Playwright test.',
			closes:
				'A reviews-sections.serial.e2e.ts assertion that each running:pace:<type> item’s This week and The week before equal the running oracle’s pace by type.',
			who: 'agent'
		}
	},
	{
		id: '11.7',
		quote: 'Muay Thai load',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, WEEKLY_DOMAIN],
		proof: [{ kind: 'e2e', file: SECTIONS, title: SECTION_FIGURES }]
	},
	{
		id: '11.8',
		quote: 'recovery/fatigue',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, WEEKLY_DOMAIN, 'src/lib/domain/programming/results.ts'],
		proof: [
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/review/weekly.test.ts',
				title: 'reads poor recovery and a sharp rise in load as fatigue to watch'
			}
		],
		gap: {
			why: 'The weekly review’s Recovery and fatigue section (the fatigue level, its reasons and the ACWR) is drawn, but no Playwright test opens it or checks what it says; only the domain composer is unit-tested. Its recovery half cannot come from the owner: no screen records a recovery note (S2 in docs/known-issues.md), so soreness and sleep never reach it.',
			closes:
				'A reviews-sections.serial.e2e.ts assertion that the recovery section’s fatigue item shows the stored level and each stored reason, on a seeded week with fatigue to watch; and S2 fixed, with a recovery note the owner records reaching the section.',
			who: 'agent'
		}
	},
	{
		id: '11.9',
		quote: 'conflicting demands',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, WEEKLY_DOMAIN, 'src/lib/domain/programming/interference.ts'],
		proof: [{ kind: 'e2e', file: SECTIONS, title: 'the hard sparring’s conflict shows its why' }]
	},
	{
		id: '11.10',
		quote: 'recommended adjustments for next week',
		surface: 'screen',
		meets: [`${REVIEW_DIR}/NextWeek.svelte`, 'src/lib/domain/programming/review/next-week.ts'],
		proof: [
			{ kind: 'e2e', file: WEEKLY_JOURNEY, title: WEEKLY_LOOP },
			{
				kind: 'e2e',
				file: NEXT_WEEK,
				title: 'accept all: Train holds bench at the new load, History the version and its why'
			},
			// Act 3: week 1's runs, planned by time, are run at 60 % of plan; its review's card offers
			// a change to one of week 2's runs, a time and not a distance, in whole minutes and shorter
			// than planned (S3, closed by #680). The proposal's ops, the stored durations after Accept
			// and week 3 untouched are tests/integration/reviews/time-planned-runs.test.ts's.
			{ kind: 'e2e', file: SEASON, title: STORY }
		]
	},
	{
		id: '11.11',
		quote: 'Distinguish normal day-to-day variation from real trends',
		surface: 'screen',
		meets: [WEEKLY_SCREEN, 'src/lib/domain/analytics/trend.ts'],
		proof: [
			{ kind: 'e2e', file: REVIEWS, title: REVIEW_FIGURES },
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/trend.test.ts',
				title: 'calls a flat series with ±3 % noise normal variation'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/analytics/trend.test.ts',
				title: 'finds +1 % a week with 1 % noise a real trend, up and good'
			}
		]
	},
	{
		id: '11.12',
		quote: '**Cycle review** at block end',
		surface: 'screen',
		meets: [CYCLE_SCREEN, CYCLE_DOMAIN, 'src/lib/server/services/reviews/cycle.ts'],
		proof: [
			{
				kind: 'e2e',
				file: 'e2e/review-entry.serial.e2e.ts',
				title:
					'the block is the day: Review the block creates and opens its review, then Today leaves it to Progress'
			},
			{ kind: 'e2e', file: CYCLE, title: 'a running block: Create says when it is ready, and why' },
			{ kind: 'e2e', file: CYCLE_JOURNEY, title: CYCLE_LOOP },
			// Act 6 (S6, fixed by #694): the fight camp, re-planned for new priorities in act 4, ends
			// as one block. Today offers its review as 'Six weeks of Fight camp', and the review starts
			// on week 1's Monday, ends with fight week and counts every session the camp completed.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{
				kind: 'integration',
				file: 'tests/integration/periodisation/replan-keeps-block.test.ts',
				title: 'keeps the camp one block: the plan, Today and the block’s review read weeks 1 to 6'
			}
		],
		gap: {
			why: 'A block re-planned for new priorities since S6’s fix (#694) stays one block, and its review at its end reads it from its first Monday (the season’s act 6 and replan-keeps-block.test.ts). A block re-planned before that fix is not repaired: a version whose generator starts perfo-replan/1+ may hold it as two rows of the same phase, and the review at its end covers only the weeks after the re-plan, so its adherence, goal progress and every other section leave the weeks before out (docs/known-issues.md, ‘A block re-planned for new priorities before S6’s fix stays cut in two’). No one has checked whether production holds such a version: no agent reads production.',
			closes:
				'A check of production that finds no version holding a block cut in two, recorded as it closes that docs/known-issues.md entry; or the owner’s call to repair such a version, or to accept it until the program holding it ends.',
			who: 'owner'
		}
	},
	{
		id: '11.13',
		quote: 'progress to primary goals',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, CYCLE_DOMAIN],
		proof: [
			{ kind: 'e2e', file: CYCLE_JOURNEY, title: CYCLE_LOOP },
			{
				kind: 'integration',
				file: 'tests/integration/reviews/cycle.test.ts',
				title: CYCLE_EVALUATION
			}
		],
		gap: {
			why: 'Playwright checks only that the Goal progress section exists and its verdict line is not empty (the season’s act 6 too); no test reads what it says about any goal against the stored evaluation or an oracle.',
			closes:
				'A cycle-review.serial.e2e.ts assertion that each goals:* item shows the stored finding’s words and figures for a block-end fixture with a measurable goal (a lift or a race time).',
			who: 'agent'
		}
	},
	{
		id: '11.14',
		quote: 'strength &',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, CYCLE_DOMAIN],
		proof: [
			{ kind: 'e2e', file: CYCLE, title: CYCLE_FIGURES },
			{
				kind: 'e2e',
				file: CYCLE,
				title: 'the server renders goal progress, the figures and each chart’s table twin'
			}
		],
		gap: SPLIT_BEFORE_FIX
	},
	{
		id: '11.15',
		quote: '& endurance progression',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, `${REVIEW_DIR}/cycle-data.ts`],
		proof: [
			{ kind: 'e2e', file: CYCLE, title: CYCLE_DESKTOP },
			{
				kind: 'integration',
				file: 'tests/integration/reviews/cycle-screen.test.ts',
				title:
					'opens the live review by id, with each lift’s e1RM per session and the weekly distance'
			}
		],
		gap: {
			why: 'Endurance progression is checked on screen only as a visible section; its mileage verdict and weekly distance chart are compared with nothing in Playwright (the integration test reads the screen’s view, not the page).',
			closes:
				'A cycle-review.serial.e2e.ts assertion that the endurance section’s distance chart table twin holds the block’s weekly distance from the running oracle.',
			who: 'agent'
		}
	},
	{
		id: '11.16',
		quote: 'accumulated fatigue',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, `${REVIEW_DIR}/cycle-data.ts`, CYCLE_DOMAIN],
		proof: [
			{ kind: 'e2e', file: CYCLE, title: CYCLE_DESKTOP },
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/review/cycle.test.ts',
				title: 'needs a deload when fatigue is high and lifts regressed'
			}
		],
		gap: {
			why: 'Playwright shows the Accumulated fatigue section and its verdict line, and the ACWR caveat only when the fixture happens to have an ACWR; no Playwright test checks the fatigue level or reasons it states (the unit test below asserts the level).',
			closes:
				'A cycle-review.serial.e2e.ts assertion that the fatigue item shows the stored level and reasons, on a block-end fixture with accumulated fatigue.',
			who: 'agent'
		}
	},
	{
		id: '11.17',
		quote: 'fatigue, volume/intensity',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, CYCLE_DOMAIN],
		proof: [{ kind: 'e2e', file: CYCLE, title: CYCLE_FIGURES }],
		gap: {
			why: 'Half the pair: planned against achieved hard sets per group equal the oracle and the snapshot, but the cycle review’s intensity is asserted by no Playwright test (tests/integration/reviews/cycle.test.ts asserts its verdict).',
			closes:
				'A cycle-review.serial.e2e.ts assertion of the volume section’s intensity figure against an oracle over the block’s dates.',
			who: 'agent'
		}
	},
	{
		id: '11.18',
		quote: 'exercise effectiveness',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, CYCLE_DOMAIN],
		proof: [
			// The effectiveness table says each exercise's stored verdict (the screen is compared with the
			// snapshot, not an oracle, and its Keep or Rotate cell is matched by shape only); the
			// integration test checks each verdict's e1RM halves against M3's series over SQL rows.
			{ kind: 'e2e', file: CYCLE, title: CYCLE_FIGURES },
			{
				kind: 'integration',
				file: 'tests/integration/reviews/cycle.test.ts',
				title: CYCLE_EVALUATION
			}
		],
		gap: SPLIT_BEFORE_FIX
	},
	{
		id: '11.19',
		quote: 'effectiveness, adherence',
		surface: 'screen',
		meets: [SECTIONS_SCREEN, CYCLE_DOMAIN],
		proof: [
			{ kind: 'e2e', file: CYCLE, title: CYCLE_FIGURES },
			// Act 6 (checkCycleReview): on the camp re-planned in act 4, the review's planned,
			// completed, skipped and missed equal the adherence oracle over its dates, which start on
			// week 1's Monday, and completed is every session the story logged in the camp (S6, #694).
			{ kind: 'e2e', file: SEASON, title: STORY }
		],
		gap: SPLIT_BEFORE_FIX
	},
	{
		id: '11.20',
		quote: 'deload need',
		surface: 'screen',
		meets: [CYCLE_SCREEN, ...NEXT_CYCLE_SCREENS, CYCLE_DOMAIN],
		proof: [
			{
				kind: 'integration',
				file: 'tests/integration/reviews/cycle.test.ts',
				title: CYCLE_EVALUATION
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/review/cycle.test.ts',
				title: 'needs a deload when fatigue is high and lifts regressed'
			},
			// An advanced lifter's next block ends on an easier week, whatever the date (the season's
			// cadence, rules/deload.ts CADENCE: a deload after three loading weeks), so the preview has
			// one to place: What changes says where it is, its sheet moves or skips it, and Start says the
			// pick and plans it so. (The need the review judges, from fatigue and regressed lifts, is
			// proven below the screen, in the two proofs above.)
			{
				kind: 'e2e',
				file: NEXT_CYCLE,
				title:
					'skipped: the sheet’s Skip it is in the URL, says Skipped, and the block is planned without it'
			},
			{
				kind: 'e2e',
				file: NEXT_CYCLE,
				title: 'moved: Move it to week 1 is planned as the block’s first week'
			}
		]
	},
	{
		id: '11.21',
		quote: 'generate the next cycle',
		surface: 'screen',
		meets: [...NEXT_CYCLE_SCREENS, NEXT_BLOCK, 'src/lib/server/services/reviews/next-cycle.ts'],
		proof: [
			{ kind: 'e2e', file: NEXT_CYCLE, title: NEXT_CYCLE_START },
			{ kind: 'e2e', file: CYCLE_JOURNEY, title: CYCLE_LOOP }
		]
	},
	{
		id: '11.22',
		quote: '(exercises,',
		surface: 'screen',
		meets: [...NEXT_CYCLE_SCREENS, NEXT_BLOCK],
		proof: [
			{ kind: 'e2e', file: NEXT_CYCLE, title: 'a rotated exercise kept is planned' },
			{
				kind: 'unit',
				file: GENERATE,
				title:
					'a plateaued intermediate: the stalled accessory rotates to its top alternative, and volume rises'
			}
		]
	},
	{
		id: '11.23',
		quote: 'weights,',
		surface: 'screen',
		meets: [...NEXT_CYCLE_SCREENS, NEXT_BLOCK, 'src/lib/domain/programming/next-block/input.ts'],
		proof: [
			// Act 6 (checkNextBlock): each main lift of the preview's Starting loads reads "your
			// estimated 1RM of <x> kg", and <x> is its latest camp session's best e1RM to 0.1 kg; week
			// 7 stores it as from an estimate, at the share the preview states, moved by results or
			// not (S8, closed by #676). next-cycle's own check is that the loads read Estimated.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{ kind: 'e2e', file: NEXT_CYCLE, title: NEXT_CYCLE_START },
			{
				kind: 'unit',
				file: GENERATE,
				title:
					'a 140 kg squat e1RM: week 1’s loads are M3’s estimated-basis loads from 140, rounded'
			}
		]
	},
	{
		id: '11.24',
		quote: 'sets/reps',
		surface: 'screen',
		meets: [...NEXT_CYCLE_SCREENS, NEXT_BLOCK],
		proof: [
			// Act 6: each main lift's stored top set starts at the reps its preview states.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{ kind: 'e2e', file: NEXT_CYCLE, title: NEXT_CYCLE_START },
			{
				kind: 'unit',
				file: GENERATE,
				title:
					'a plateaued intermediate: the stalled accessory rotates to its top alternative, and volume rises'
			}
		],
		gap: {
			why: 'Half the pair: the season (e2e/season-story.ts act 6) checks that each main lift’s top set in the next block’s week 1 starts at the reps the preview states (‘sets of 5’), but no test reads how many sets any exercise plans, or an accessory’s reps, in the preview or on Train.',
			closes:
				'A next-cycle.serial.e2e.ts assertion that a week 1 session’s exercises show the sets × reps stored in version 2 for that session.',
			who: 'agent'
		}
	},
	{
		id: '11.25',
		quote: ', intensity',
		surface: 'screen',
		meets: [...NEXT_CYCLE_SCREENS, NEXT_BLOCK],
		proof: [
			// Act 6 (checkNextBlock): each main lift's preview reads "It starts at <p> % for sets of
			// <n>", and week 7 stores its top set at that share of the 1RM, to 6 places, whether the
			// results stage moved it or not (S8, closed by #676); a moved lift stays a share. The cycle
			// journey's own check is that week 1's loads read as a share of the estimated 1RM.
			{ kind: 'e2e', file: SEASON, title: STORY },
			{ kind: 'e2e', file: CYCLE_JOURNEY, title: CYCLE_LOOP },
			{
				kind: 'unit',
				file: GENERATE,
				title:
					'results move a lift’s start under 5 %: its starting load states the share week 1 stores'
			}
		]
	},
	{
		id: '11.26',
		quote: 'running workouts',
		surface: 'screen',
		meets: [NEXT_BLOCK, 'src/lib/domain/programming/next-block/input.ts'],
		proof: [
			{
				kind: 'unit',
				file: GENERATE,
				title: 'a marathon outline: the build starts from the actual mileage, at most 10 % over it'
			},
			{
				kind: 'unit',
				file: 'src/lib/domain/programming/next-block/input.test.ts',
				title: 'takes weekly metres from an actual 32 km, not the profile’s 20'
			}
		],
		gap: {
			why: 'The next block’s runs, started from the block’s actual mileage, are proven only in unit tests; no Playwright test asserts a run in the preview or in the new block on Train (the season’s act 6 compares the preview’s sessions with week 7 as stored, whatever they hold).',
			closes:
				'A next-cycle.serial.e2e.ts assertion that the preview’s week 1 (or Train’s week 1) holds the planned runs, their distance from the actual mileage.',
			who: 'agent'
		}
	},
	{
		id: '11.27',
		quote: 'weekly schedule',
		surface: 'screen',
		meets: [...NEXT_CYCLE_SCREENS, NEXT_BLOCK],
		proof: [
			{ kind: 'e2e', file: CYCLE_JOURNEY, title: CYCLE_LOOP },
			{ kind: 'e2e', file: NEXT_CYCLE, title: NEXT_CYCLE_START }
		]
	},
	{
		id: '11.28',
		quote: 'progression strategy',
		surface: 'screen',
		meets: [...NEXT_CYCLE_SCREENS, NEXT_BLOCK],
		proof: [
			{
				kind: 'unit',
				file: GENERATE,
				title:
					'results move a lift’s start: three easy sessions put the squat up in every week, explained and significant'
			}
		],
		gap: {
			why: 'The progression the next block applies week over week is proven only in unit tests; no Playwright test shows the preview’s Targets and deload or Train’s later weeks rising as planned.',
			closes:
				'A next-cycle.serial.e2e.ts assertion that the preview names the block’s progression and that a main lift’s load in week 2 on Train is week 1’s plus the planned step.',
			who: 'agent'
		}
	},
	{
		id: '11.29',
		quote: 'explain significant changes',
		surface: 'screen',
		meets: [...NEXT_CYCLE_SCREENS, `${REVIEW_DIR}/next-cycle-data.ts`, NEXT_BLOCK],
		proof: [
			{ kind: 'e2e', file: CYCLE_JOURNEY, title: CYCLE_LOOP },
			{ kind: 'e2e', file: NEXT_CYCLE, title: NEXT_CYCLE_START },
			{
				kind: 'unit',
				file: GENERATE,
				title: 'gives every significant change a decision that explains it'
			}
		]
	},
	{
		id: '11.30',
		quote: 'Keep historical versions of programs and cycles',
		surface: 'screen',
		meets: [CYCLE_SCREEN, 'src/routes/(app)/train/history'],
		proof: [
			{ kind: 'e2e', file: CYCLE, title: 'an earlier cycle’s link opens that review, read-only' },
			{ kind: 'e2e', file: NEXT_CYCLE, title: NEXT_CYCLE_START },
			{ kind: 'e2e', file: CYCLE_JOURNEY, title: CYCLE_LOOP }
		]
	}
];
