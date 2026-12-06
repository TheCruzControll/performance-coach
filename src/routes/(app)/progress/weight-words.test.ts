import { describe, expect, it } from 'vitest';
import {
	bodyWeightText,
	dayWords,
	landing,
	landingDays,
	lastWeighInLead,
	longDay,
	METHOD_MILESTONES,
	METHOD_TREND,
	methodOnCourse,
	MILESTONE_WORDS,
	monthWords,
	movesTheGoalsWay,
	namesYear,
	paceWord,
	signedWeightText,
	targetText,
	weightEnds,
	weightFigure,
	WEIGHT_NEW,
	weightStatement,
	weightSummary,
	type GoalFacts,
	type StatementFacts
} from './weight-words.ts';

const NBSP = ' ';
// Wednesday 18 November 2026.
const TODAY = '2026-11-18';

/** The weight of a goal's status and its sentence's facts, kg, a history of weigh-ins, no goal. */
const base: StatementFacts = {
	unit: 'kg',
	today: TODAY,
	period: '12w',
	firstOn: '2026-09-14',
	lastOn: '2026-11-16',
	inPeriod: true,
	trend: 78.4,
	line: {
		first: { day: '2026-09-20', value: 79 },
		last: { day: '2026-11-18', value: 78.4 }
	},
	goal: null
};

const statusOf = (overrides: Record<string, unknown> = {}): GoalFacts['status'] =>
	({
		verdict: 'on_track',
		trend: 78.4,
		line: 78.2,
		gap: 0.2,
		requiredRate: -0.2,
		actualRate: -0.1,
		percentDone: 30,
		distanceLeft: 1.4,
		daysLeft: 130,
		nextMilestone: null,
		stale: false,
		...overrides
	}) as GoalFacts['status'];

/** A loss goal for 77 by 28 March 2027, today at 78.4 kg, unless overridden. */
const goalOf = (
	status: Record<string, unknown> = {},
	overrides: Partial<Omit<GoalFacts, 'status'>> = {}
): GoalFacts => ({
	direction: 'loss',
	targetWeight: 77,
	targetOn: '2027-03-28',
	status: statusOf(status),
	...overrides
});

/** The sentence with its no-break spaces as plain ones, so the cases read as the owner does. */
const spoken = (text: string) => text.replaceAll(NBSP, ' ');
const say = (overrides: Partial<StatementFacts>) =>
	spoken(weightStatement({ ...base, ...overrides }));
const sayGoal = (
	status: Record<string, unknown> = {},
	overrides: Partial<Omit<GoalFacts, 'status'>> = {},
	facts: Partial<StatementFacts> = {}
) => say({ ...facts, goal: goalOf(status, overrides) });

describe('a body weight in words', () => {
	it('is always one decimal, a no-break space and the unit', () => {
		expect(bodyWeightText(80, 'kg')).toBe(`80.0${NBSP}kg`);
		expect(bodyWeightText(78.4, 'kg')).toBe(`78.4${NBSP}kg`);
		expect(bodyWeightText(176.37, 'lb')).toBe(`176.4${NBSP}lb`);
		expect(weightFigure(79)).toBe('79.0');
	});

	it('reads a change that rounds to nothing as 0.0, never −0.0', () => {
		expect(bodyWeightText(-0.04, 'kg')).toBe(`0.0${NBSP}kg`);
		expect(signedWeightText(-0.04, 'kg')).toBe(`0.0${NBSP}kg`);
		expect(signedWeightText(0, 'kg')).toBe(`0.0${NBSP}kg`);
	});

	it('signs a change with a plus or the minus sign', () => {
		expect(signedWeightText(0.6, 'kg')).toBe(`+0.6${NBSP}kg`);
		expect(signedWeightText(-0.6, 'kg')).toBe(`−0.6${NBSP}kg`);
		expect(signedWeightText(-1.2, 'lb')).toBe(`−1.2${NBSP}lb`);
	});

	it('says the goal’s weight with one decimal and the .0 dropped', () => {
		expect(targetText(77)).toBe('77');
		expect(targetText(77.04)).toBe('77');
		expect(targetText(77.5)).toBe('77.5');
		expect(targetText(169.8)).toBe('169.8');
	});
});

describe('the sentence’s weights', () => {
	it('join their number and unit with a no-break space, so they never part', () => {
		expect(weightStatement({ ...base })).toBe(`You are down 0.6${NBSP}kg since September`);
	});
});

describe('the months and days a sentence names', () => {
	it('adds the year for a day in another year more than 180 days from today', () => {
		// 130 days ahead and in another year: no year.
		expect(namesYear('2027-03-28', TODAY)).toBe(false);
		expect(monthWords('2027-03-28', TODAY)).toBe('March');
		// More than 180 days ahead, another year.
		expect(namesYear('2028-03-28', TODAY)).toBe(true);
		expect(monthWords('2028-03-28', TODAY)).toBe('March 2028');
		expect(dayWords('2028-03-28', TODAY)).toBe('28 March 2028');
		// More than 180 days back, another year.
		expect(monthWords('2024-09-04', TODAY)).toBe('September 2024');
		expect(dayWords('2025-05-01', TODAY)).toBe('1 May 2025');
	});

	it('leaves the year out in this year, however far, and when the other year is near', () => {
		expect(monthWords('2026-01-04', TODAY)).toBe('January');
		expect(dayWords('2026-01-04', TODAY)).toBe('4 January');
		// 180 days is not more than 180: 2026-11-18 + 180 = 2027-05-17.
		expect(namesYear('2027-05-17', TODAY)).toBe(false);
		expect(namesYear('2027-05-18', TODAY)).toBe(true);
		expect(dayWords('2026-11-26', TODAY)).toBe('26 November');
	});

	it('names a day with its weekday', () => {
		expect(longDay('2026-11-16', TODAY)).toBe('Monday 16 November');
		expect(longDay('2026-09-14', TODAY)).toBe('Monday 14 September');
		expect(longDay('2027-03-28', TODAY)).toBe('Sunday 28 March');
		expect(longDay('2028-03-28', TODAY)).toBe('Tuesday 28 March 2028');
	});
});

describe('the pace word', () => {
	// Against a trend of 100 the thresholds are 0.25 and 0.75 a week, in percent.
	it('is slowly under 0.25 % of the trend a week, steadily under 0.75 %, else quickly', () => {
		expect(paceWord(-0.249, 100)).toBe('slowly');
		expect(paceWord(-0.25, 100)).toBe('steadily');
		expect(paceWord(-0.749, 100)).toBe('steadily');
		expect(paceWord(-0.75, 100)).toBe('quickly');
		expect(paceWord(-1.5, 100)).toBe('quickly');
	});

	it('reads the size of the rate whichever way it goes', () => {
		expect(paceWord(0.249, 100)).toBe('slowly');
		expect(paceWord(0.25, 100)).toBe('steadily');
		expect(paceWord(0.75, 100)).toBe('quickly');
	});

	it('scales with the trend, so the same rate is slower for a heavier owner', () => {
		expect(paceWord(-0.2, 80)).toBe('steadily');
		expect(paceWord(-0.2, 200)).toBe('slowly');
	});
});

describe('moving the goal’s way', () => {
	it('is a rate of the goal’s sign that rounds to at least 0.1', () => {
		expect(movesTheGoalsWay(-0.1, 'loss')).toBe(true);
		expect(movesTheGoalsWay(-0.05, 'loss')).toBe(true);
		expect(movesTheGoalsWay(-0.04, 'loss')).toBe(false);
		expect(movesTheGoalsWay(0.3, 'gain')).toBe(true);
		expect(movesTheGoalsWay(0.04, 'gain')).toBe(false);
	});

	it('is not the wrong way, not without a rate, and never for a maintain goal', () => {
		expect(movesTheGoalsWay(0.3, 'loss')).toBe(false);
		expect(movesTheGoalsWay(-0.3, 'gain')).toBe(false);
		expect(movesTheGoalsWay(0, 'loss')).toBe(false);
		expect(movesTheGoalsWay(null, 'loss')).toBe(false);
		expect(movesTheGoalsWay(-0.3, 'maintain')).toBe(false);
	});
});

describe('where the pace lands', () => {
	it('is today plus the weeks the distance takes, whole days rounded up', () => {
		// 1.4 kg at 0.4 a week is 24.5 days: 25.
		expect(landing(TODAY, 1.4, -0.4)).toEqual({ far: false, day: '2026-12-13' });
		// 1.6 / 0.2 × 7 is 56.00000000000001 in floating point: 56, not 57.
		expect(landing(TODAY, 1.6, -0.2)).toEqual({ far: false, day: '2027-01-13' });
	});

	it('counts the same whole days that the landing day is made of', () => {
		expect(landingDays(1.4, -0.4)).toBe(25);
		expect(landingDays(1.6, -0.2)).toBe(56);
		expect(landingDays(1.4, 0.4)).toBe(25);
	});

	it('is more than two years away past 730 days, and not on the 730th', () => {
		expect(landing(TODAY, 10.42, -0.1)).toEqual({ far: false, day: '2028-11-17' });
		expect(landing(TODAY, 10.43, -0.1)).toEqual({ far: true });
		expect(landing(TODAY, 10, -0.05)).toEqual({ far: true });
	});
});

describe('the sentence, case by case (3.3)', () => {
	describe('no goal to judge, and the states', () => {
		it('1: no weigh-in ever', () => {
			expect(say({ firstOn: null, lastOn: null, inPeriod: false, trend: null, line: null })).toBe(
				'No weight logged yet'
			);
			expect(WEIGHT_NEW.statement).toBe('No weight logged yet');
		});

		it('2: none in the period, some before, in the period’s words', () => {
			const none = { inPeriod: false, line: null };
			expect(say({ ...none, period: '4w' })).toBe('No weigh-ins in the last 4 weeks');
			expect(say({ ...none, period: '12w' })).toBe('No weigh-ins in the last 12 weeks');
			expect(say({ ...none, period: '26w' })).toBe('No weigh-ins in the last 6 months');
			expect(say({ ...none, period: '52w' })).toBe('No weigh-ins in the last 12 months');
		});

		it('3: the first week counts down to seven days from the first weigh-in', () => {
			const week = (days: number) => ({
				firstOn: `2026-11-${String(18 - days).padStart(2, '0')}`,
				line: null
			});
			expect(say(week(0))).toBe('Seven more days and I can show you a trend');
			expect(say(week(1))).toBe('Six more days and I can show you a trend');
			expect(say(week(2))).toBe('Five more days and I can show you a trend');
			expect(say(week(3))).toBe('Four more days and I can show you a trend');
			expect(say(week(4))).toBe('Three more days and I can show you a trend');
			expect(say(week(5))).toBe('Two more days and I can show you a trend');
			expect(say(week(6))).toBe('One more day and I can show you a trend');
			// The seventh day is a week, and the sentence is the weight's own.
			expect(say(week(7))).not.toMatch(/more day/);
		});

		it('3 comes before the goal: a week-old owner is told to wait, not judged', () => {
			expect(sayGoal({}, {}, { firstOn: '2026-11-16', line: null })).toBe(
				'Five more days and I can show you a trend'
			);
		});

		it('4: a weigh-in more than seven days old says since when, and no verdict', () => {
			// Seven days is not stale, eight is.
			expect(say({ lastOn: '2026-11-11' })).not.toMatch(/haven’t/);
			expect(say({ lastOn: '2026-11-10' })).toBe('You haven’t weighed in since 10 November');
			expect(sayGoal({}, {}, { lastOn: '2026-11-10' })).toBe(
				'You haven’t weighed in since 10 November'
			);
			expect(say({ lastOn: '2025-05-01', firstOn: '2025-01-01' })).toBe(
				'You haven’t weighed in since 1 May 2025'
			);
		});
	});

	describe('a goal reached', () => {
		const reached = (daysLeft: number, targetOn: string) =>
			sayGoal({ distanceLeft: 0, daysLeft, trend: 76.9, line: 78 }, { targetOn });

		it('5: weeks early, from a week', () => {
			expect(reached(21, '2026-12-09')).toBe('You reached 77, three weeks early');
			expect(reached(14, '2026-12-02')).toBe('You reached 77, two weeks early');
			expect(reached(7, '2026-11-25')).toBe('You reached 77, one week early');
			// Floors to whole weeks: 13 days is one.
			expect(reached(13, '2026-12-01')).toBe('You reached 77, one week early');
		});

		it('6: days early, under a week', () => {
			expect(reached(6, '2026-11-24')).toBe('You reached 77, six days early');
			expect(reached(3, '2026-11-21')).toBe('You reached 77, three days early');
			expect(reached(1, '2026-11-19')).toBe('You reached 77, one day early');
		});

		it('7: right on the day', () => {
			expect(reached(0, TODAY)).toBe('You reached 77, right on the day');
		});

		it('8: after the goal day, just that it was reached', () => {
			expect(reached(0, '2026-11-10')).toBe('You reached 77');
		});

		it('says it for a gain goal too', () => {
			expect(
				sayGoal(
					{ distanceLeft: 0, daysLeft: 21, trend: 82.1 },
					{ direction: 'gain', targetWeight: 82, targetOn: '2026-12-09' }
				)
			).toBe('You reached 82, three weeks early');
		});

		it('is never said for a maintain goal, which has no far side', () => {
			expect(
				sayGoal(
					{ distanceLeft: 0, daysLeft: 21, trend: 77, line: 77, gap: 0 },
					{ direction: 'maintain', targetOn: '2026-12-09' }
				)
			).toBe('You are holding at 77, as planned');
		});
	});

	describe('a goal day that has passed', () => {
		it('9: says how far short, in the owner’s unit', () => {
			expect(
				sayGoal(
					{ distanceLeft: 0.8, daysLeft: 0, verdict: 'behind', trend: 77.8 },
					{ targetOn: '2026-11-01' }
				)
			).toBe('Your goal day has passed, 0.8 kg short of 77');
			expect(
				sayGoal(
					{ distanceLeft: 1.8, daysLeft: 0, verdict: 'behind', trend: 168.8 },
					{ targetOn: '2026-11-01', targetWeight: 167 },
					{ unit: 'lb' }
				)
			).toBe('Your goal day has passed, 1.8 lb short of 167');
		});

		it('9: never says 0.0 short: a distance that rounds to 0.0 is reached, as the weekly review reads it', () => {
			const past = { daysLeft: 0, verdict: 'ahead', trend: 77.03, line: 77 };
			const loss = (distanceLeft: number) =>
				sayGoal({ ...past, distanceLeft }, { targetOn: '2026-11-01' });
			expect(loss(0.03)).toBe('You reached 77');
			expect(loss(0.04)).toBe('You reached 77');
			// 0.06 reads 0.1: that is still short.
			expect(loss(0.06)).toBe('Your goal day has passed, 0.1 kg short of 77');
			expect(
				sayGoal(
					{ ...past, distanceLeft: 0.03, trend: 82.97 },
					{ direction: 'gain', targetWeight: 83, targetOn: '2026-11-01' }
				)
			).toBe('You reached 83');
			// In pounds the same rule: 0.03 lb is 0.0 lb.
			expect(
				sayGoal({ ...past, distanceLeft: 0.03 }, { targetOn: '2026-11-01' }, { unit: 'lb' })
			).toBe('You reached 77');
		});

		it('says reached before the goal day too when the distance reads 0.0 (never 0.0 short)', () => {
			expect(
				sayGoal(
					{ distanceLeft: 0.03, daysLeft: 21, trend: 77.03, line: 78 },
					{ targetOn: '2026-12-09' }
				)
			).toBe('You reached 77, three weeks early');
		});

		it('is for a loss or a gain: a maintain goal past its day has its own words (10 and 11)', () => {
			const hold = { direction: 'maintain' as const, targetOn: '2026-11-01' };
			// Within the tolerance: holding, as planned, not short of anything.
			expect(
				sayGoal(
					{ distanceLeft: 0.2, daysLeft: 0, verdict: 'on_track', trend: 77.2, line: 77, gap: 0.2 },
					hold
				)
			).toBe('You are holding at 77, as planned');
			expect(
				sayGoal(
					{ distanceLeft: 0, daysLeft: 0, verdict: 'on_track', trend: 77, line: 77, gap: 0 },
					hold
				)
			).toBe('You are holding at 77, as planned');
			// Off it, above or below, with the side said.
			expect(
				sayGoal(
					{ distanceLeft: 0.9, daysLeft: 0, verdict: 'behind', trend: 77.9, line: 77, gap: 0.9 },
					hold
				)
			).toBe('You are 0.9 kg above 77');
			expect(
				sayGoal(
					{ distanceLeft: 0.9, daysLeft: 0, verdict: 'behind', trend: 76.1, line: 77, gap: 0.9 },
					hold
				)
			).toBe('You are 0.9 kg below 77');
		});
	});

	describe('a maintain goal', () => {
		const hold = { direction: 'maintain' as const };
		it('10: on track is holding, as planned', () => {
			expect(sayGoal({ trend: 77.1, line: 77, gap: 0.1, distanceLeft: 0.1 }, hold)).toBe(
				'You are holding at 77, as planned'
			);
		});

		it('11: off it says how far above or below', () => {
			expect(
				sayGoal({ verdict: 'behind', trend: 77.8, line: 77, gap: 0.8, distanceLeft: 0.8 }, hold)
			).toBe('You are 0.8 kg above 77');
			expect(
				sayGoal({ verdict: 'behind', trend: 76.2, line: 77, gap: 0.8, distanceLeft: 0.8 }, hold)
			).toBe('You are 0.8 kg below 77');
		});

		it('11: says the gap rounded up, so a gap past the tolerance never reads as within it', () => {
			// The verdict compares at two decimals: 0.51 to 0.54 kg is off the line, and "0.5 kg" is the
			// tolerance itself, which the sentence would otherwise read as on it.
			const off = (gap: number, trend = 77 + gap) =>
				sayGoal({ verdict: 'behind', trend, line: 77, gap, distanceLeft: gap }, hold);
			expect(off(0.51)).toBe('You are 0.6 kg above 77');
			expect(off(0.52)).toBe('You are 0.6 kg above 77');
			expect(off(0.54)).toBe('You are 0.6 kg above 77');
			expect(off(0.52, 76.48)).toBe('You are 0.6 kg below 77');
			// A gap that is exactly a tenth stays it, float noise and all.
			expect(off(0.6)).toBe('You are 0.6 kg above 77');
			expect(off(0.7, 77.7)).toBe('You are 0.7 kg above 77');
			expect(off(0.8)).toBe('You are 0.8 kg above 77');
			// A pound owner's tolerance is a pound.
			expect(
				sayGoal(
					{ verdict: 'behind', trend: 78.01, line: 77, gap: 1.01, distanceLeft: 1.01 },
					hold,
					{ unit: 'lb' }
				)
			).toBe('You are 1.1 lb above 77');
		});
	});

	describe('reached is the domain’s rule', () => {
		it('says a goal 0.04 short reached, as the coach and the weekly review do', () => {
			expect(sayGoal({ distanceLeft: 0.04, daysLeft: 21, trend: 77.04, line: 78 })).toBe(
				'You reached 77, three weeks early'
			);
			// 0.05 rounds to 0.1: not reached, and it is not "0.0 kg short" either.
			expect(
				sayGoal(
					{ distanceLeft: 0.05, daysLeft: 0, verdict: 'behind', trend: 77.05, line: 77 },
					{ targetOn: '2026-11-01' }
				)
			).toBe('Your goal day has passed, 0.1 kg short of 77');
		});
	});

	describe('a goal on course', () => {
		it('12: moving the goal’s way says how fast', () => {
			expect(sayGoal({ actualRate: -0.1 })).toBe(
				'You are losing slowly and on course for 77 by March'
			);
			expect(sayGoal({ actualRate: -0.5 })).toBe(
				'You are losing steadily and on course for 77 by March'
			);
			expect(sayGoal({ actualRate: -0.8 })).toBe(
				'You are losing quickly and on course for 77 by March'
			);
			expect(
				sayGoal(
					{ actualRate: 0.1, trend: 80 },
					{ direction: 'gain', targetWeight: 82, targetOn: '2027-03-28' }
				)
			).toBe('You are gaining slowly and on course for 82 by March');
		});

		it('13: not moving, or moving the other way, says only that it is on course', () => {
			expect(sayGoal({ actualRate: null })).toBe('You are on course for 77 by March');
			expect(sayGoal({ actualRate: -0.04 })).toBe('You are on course for 77 by March');
			expect(sayGoal({ actualRate: 0.2 })).toBe('You are on course for 77 by March');
		});

		it('names the year of a goal day more than 180 days away in another year', () => {
			expect(sayGoal({ actualRate: null }, { targetOn: '2028-03-28' })).toBe(
				'You are on course for 77 by March 2028'
			);
			expect(sayGoal({ actualRate: null }, { targetOn: '2027-01-05' })).toBe(
				'You are on course for 77 by January'
			);
		});
	});

	describe('a goal ahead of the plan', () => {
		const ahead = { verdict: 'ahead', trend: 77.4, line: 78.4, gap: 1, distanceLeft: 0.4 };

		it('14: moving, and landing before the goal day, says when', () => {
			// 0.4 kg at 0.2 a week is 14 days: 2 December.
			expect(sayGoal({ ...ahead, actualRate: -0.2 })).toBe(
				'You are losing faster than planned. 77 now lands in December'
			);
			expect(
				sayGoal(
					{ ...ahead, trend: 79.6, distanceLeft: 0.4, actualRate: 0.2 },
					{ direction: 'gain', targetWeight: 80 }
				)
			).toBe('You are gaining faster than planned. 80 now lands in December');
		});

		it('15: otherwise it is ahead of the plan, by the goal’s month', () => {
			expect(sayGoal({ ...ahead, actualRate: null })).toBe(
				'You are ahead of the plan for 77 by March'
			);
			// Landing on or after the goal day falls here too.
			expect(sayGoal({ ...ahead, actualRate: -0.2 }, { targetOn: '2026-12-02' })).toBe(
				'You are ahead of the plan for 77 by December'
			);
			expect(sayGoal({ ...ahead, actualRate: -0.2 }, { targetOn: '2026-12-01' })).toBe(
				'You are ahead of the plan for 77 by December'
			);
		});
	});

	describe('a goal behind the plan', () => {
		const behind = { verdict: 'behind', trend: 78.8, line: 77.8, gap: 1, distanceLeft: 1.8 };

		it('16: moving, and landing within two years, says when', () => {
			// 2.3 kg at 0.1 a week is 161 days: 28 April, after the goal day (28 March).
			expect(sayGoal({ ...behind, distanceLeft: 2.3, actualRate: -0.1 })).toBe(
				'You are losing slower than planned. 77 now lands in April'
			);
		});

		it('16: is not said when the pace lands on or before the goal day, which is not slower', () => {
			// 130 days to 28 March. 1.8 kg at 0.1 a week lands in 126 days: before the day.
			expect(sayGoal({ ...behind, actualRate: -0.1 })).toBe(
				'You are behind the plan for 77 by March'
			);
			// 13 kg at 0.7 a week is exactly 130 days: on the day. 13.1 kg is 131: a day late.
			expect(sayGoal({ ...behind, distanceLeft: 13, actualRate: -0.7 })).toBe(
				'You are behind the plan for 77 by March'
			);
			expect(sayGoal({ ...behind, distanceLeft: 13.1, actualRate: -0.7 })).toBe(
				'You are losing slower than planned. 77 now lands in March'
			);
		});

		it('17: is not said past two years when the goal day is further still', () => {
			// 12 kg at 0.1 a week is 840 days, and the goal day is 1,000 days away: it lands in time.
			expect(
				sayGoal({ ...behind, distanceLeft: 12, actualRate: -0.1 }, { targetOn: '2029-08-14' })
			).toBe('You are behind the plan for 77 by August 2029');
		});

		it('17: moving, and more than two years away, says so', () => {
			expect(sayGoal({ ...behind, distanceLeft: 12, actualRate: -0.1 })).toBe(
				'You are losing slower than planned. At this pace 77 is more than two years away'
			);
		});

		it('18: not moving, or moving the wrong way, is behind the plan', () => {
			expect(sayGoal({ ...behind, actualRate: null })).toBe(
				'You are behind the plan for 77 by March'
			);
			expect(sayGoal({ ...behind, actualRate: -0.04 })).toBe(
				'You are behind the plan for 77 by March'
			);
			expect(sayGoal({ ...behind, actualRate: 0.3 })).toBe(
				'You are behind the plan for 77 by March'
			);
		});

		it('names the year a landing is in when it is far enough out', () => {
			// 16 kg at 0.1 a week is 1,120 days: past two years. 7.3 kg is 511 days: 2028.
			expect(sayGoal({ ...behind, distanceLeft: 7.3, actualRate: -0.1 })).toBe(
				'You are losing slower than planned. 77 now lands in April 2028'
			);
		});
	});

	describe('no goal, or one with no verdict', () => {
		it('19: a change that rounds to 0.0 says it held, since the chart’s first month', () => {
			const held = (last: number) => ({
				line: {
					first: { day: '2026-09-20', value: 80 },
					last: { day: '2026-11-18', value: last }
				}
			});
			expect(say(held(80))).toBe('Your weight has held at 80.0 kg since September');
			expect(say(held(80.04))).toBe('Your weight has held at 80.0 kg since September');
			expect(say(held(79.96))).toBe('Your weight has held at 80.0 kg since September');
		});

		it('20: down, by the chart’s change', () => {
			expect(say({})).toBe('You are down 0.6 kg since September');
		});

		it('21: up', () => {
			expect(
				say({
					line: {
						first: { day: '2026-09-20', value: 78 },
						last: { day: '2026-11-18', value: 78.6 }
					}
				})
			).toBe('You are up 0.6 kg since September');
		});

		it('22: fewer than two chart points is the weight itself', () => {
			expect(say({ line: null, trend: 80 })).toBe('Your weight is 80.0 kg');
		});

		it('names the year of a first month more than 180 days back in another year', () => {
			expect(
				say({
					line: {
						first: { day: '2025-09-07', value: 80 },
						last: { day: '2026-11-18', value: 79 }
					}
				})
			).toBe('You are down 1.0 kg since September 2025');
		});

		it('says every figure in the owner’s unit', () => {
			expect(
				say({
					unit: 'lb',
					trend: 176.4,
					line: {
						first: { day: '2026-09-20', value: 178 },
						last: { day: '2026-11-18', value: 176.4 }
					}
				})
			).toBe('You are down 1.6 lb since September');
			expect(say({ unit: 'lb', line: null, trend: 176.4 })).toBe('Your weight is 176.4 lb');
		});
	});

	it('is in the first case that applies: a goal judged and a stale weight say the stale one', () => {
		expect(sayGoal({ distanceLeft: 0, daysLeft: 21 }, {}, { lastOn: '2026-11-01' })).toBe(
			'You haven’t weighed in since 1 November'
		);
	});
});

describe('S3’s lead', () => {
	it('names the last weigh-in and its day', () => {
		expect(lastWeighInLead(80, '2026-10-26', 'kg', TODAY)).toBe(
			`Your last weigh-in was 80.0${NBSP}kg, on 26 October.`
		);
		expect(lastWeighInLead(176.4, '2025-05-01', 'lb', TODAY)).toBe(
			`Your last weigh-in was 176.4${NBSP}lb, on 1 May 2025.`
		);
	});
});

describe('the chart’s ends (3.4)', () => {
	const ends = {
		unit: 'kg' as const,
		today: TODAY,
		first: { day: '2026-09-20', value: 79 },
		last: { day: '2026-11-18', value: 78.4 },
		lastOn: '2026-11-16',
		stale: false,
		plan: null
	};

	it('says the first point and its month, and the last point now', () => {
		expect(weightEnds(ends)).toEqual({
			from: `79.0${NBSP}kg in September`,
			to: `78.4${NBSP}kg now`
		});
	});

	it('names the plan’s weight behind or ahead of the goal', () => {
		expect(weightEnds({ ...ends, plan: 77.8 })).toEqual({
			from: `The plan says 77.8${NBSP}kg by now`,
			to: `78.4${NBSP}kg now`
		});
	});

	it('says the day of a stale weigh-in, and never the plan', () => {
		expect(weightEnds({ ...ends, stale: true, lastOn: '2026-11-10', plan: 77.8 })).toEqual({
			from: `79.0${NBSP}kg in September`,
			to: `78.4${NBSP}kg on 10 November`
		});
	});

	it('names a year when the first month is far back in another year', () => {
		expect(weightEnds({ ...ends, first: { day: '2025-09-07', value: 80 } }).from).toBe(
			`80.0${NBSP}kg in September 2025`
		);
	});

	it('is in the owner’s unit', () => {
		expect(
			weightEnds({ ...ends, unit: 'lb', first: { day: '2026-09-20', value: 174.2 } }).from
		).toBe(`174.2${NBSP}lb in September`);
	});
});

describe('the chart’s summary', () => {
	const facts = {
		unit: 'kg' as const,
		today: TODAY,
		first: { day: '2026-09-20', value: 79 },
		last: { day: '2026-11-18', value: 78.4 },
		lastOn: '2026-11-16',
		stale: false
	};

	it('says the first and last values, never the plan the ends may name', () => {
		expect(weightSummary(facts)).toBe(`From 79.0${NBSP}kg in September to 78.4${NBSP}kg now`);
		// Whatever the visible start label says, the summary reads as one sentence.
		expect(weightSummary(facts)).not.toContain('The plan says');
	});

	it('says the day of a stale weigh-in, in the owner’s unit', () => {
		expect(
			weightSummary({
				...facts,
				unit: 'lb',
				stale: true,
				lastOn: '2026-11-10',
				first: { day: '2026-09-20', value: 174.2 },
				last: { day: '2026-11-10', value: 172.9 }
			})
		).toBe(`From 174.2${NBSP}lb in September to 172.9${NBSP}lb on 10 November`);
	});
});

describe('How it’s worked out (3.7)', () => {
	it('says the trend, the on-course rule in the owner’s tolerance, and the milestones', () => {
		expect(METHOD_TREND.text).toBe(
			'A smoothed average of your weigh-ins. Each day moves it a tenth of the way to that day’s weight, so one heavy morning barely moves it. A day you skip is filled in from the days around it.'
		);
		expect(METHOD_TREND).toMatchObject({ term: 'The trend', testid: 'method-trend' });
		expect(methodOnCourse('kg')).toEqual({
			term: 'On course',
			text: `Your goal is a straight line from your weight on the day you set it to your goal on its day. On course is within 0.5${NBSP}kg of that line; ahead or behind is further than that.`,
			testid: 'method-on-course'
		});
		expect(methodOnCourse('lb').text).toContain(`within 1${NBSP}lb of that line`);
		expect(METHOD_MILESTONES).toEqual({
			term: 'Milestones',
			text: 'Worked out from your goal, so you never type them in. Each one is judged on the trend on its day.',
			testid: 'method-milestones'
		});
	});

	it('names each milestone state', () => {
		expect(MILESTONE_WORDS).toEqual({
			hit: 'Hit',
			missed: 'Missed',
			ahead: 'Ahead',
			on_track: 'On course',
			behind: 'Behind',
			no_data: 'Not judged yet'
		});
	});
});
