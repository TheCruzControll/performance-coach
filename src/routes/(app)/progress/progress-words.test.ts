/**
 * Progress's words (progress-words.ts), one literal case per branch: each verdict, each clause, the
 * states, the empty and first-week words, singular and plural. Numbers and units are the words'
 * inputs here; the home test (screens/home.test.ts) runs the same words through the real formatter
 * in kg, lb, km and mi.
 */
import { describe, expect, it } from 'vitest';
import type { DisciplineVerdict, Verdict } from '#lib/domain/analytics/overview.ts';
import type { EvidenceCall } from '#lib/domain/analytics/overview.ts';
import type { TrendFigures, TrendResult } from '#lib/domain/analytics/trend.ts';
import { NO_NOTES } from './general-data.ts';
import * as w from './progress-words.ts';

const N = ' ';
const FIGURES: TrendFigures = {
	method: 'theil-sen+mann-kendall/1',
	n: 8,
	spanDays: 49,
	slopePerWeek: 1,
	change: 7,
	changePct: 5,
	noise: 1,
	minChange: 2,
	p: 0.01,
	outliers: []
};

const real = (direction: 'up' | 'down', good: boolean | null): TrendResult => ({
	verdict: 'real_trend',
	direction,
	good,
	...FIGURES
});
const normal = (): TrendResult => ({ verdict: 'normal_variation', ...FIGURES });
/** A trend with `have` of the `total` weeks it needs; needs.points is the shortfall, as trend.ts gives it. */
const insufficient = (have: number, total: number): TrendResult => ({
	verdict: 'insufficient_data',
	required: { points: total, days: 21 },
	needs: { points: total - have, days: 21 },
	...FIGURES,
	n: have
});

/** A discipline's verdict with the counts it would have been built with. */
const discipline = (
	verdict: Verdict,
	calls: Partial<Record<EvidenceCall, number>>
): DisciplineVerdict => {
	const counts = { better: 0, worse: 0, steady: 0, moving: 0, insufficient: 0, ...calls };
	return {
		area: 'strength',
		verdict,
		counts: { ...counts, judged: counts.better + counts.worse + counts.steady },
		sentence: '',
		window: null,
		evidence: []
	};
};

describe('inSentence', () => {
	it('lowers the first letter of a lift name, unless its second letter is a capital', () => {
		expect(w.inSentence('Back squat')).toBe('back squat');
		expect(w.inSentence('Overhead press')).toBe('overhead press');
		expect(w.inSentence('RDL')).toBe('RDL');
		expect(w.inSentence('A year')).toBe('a year');
	});
});

describe('countWords', () => {
	it('writes one to ten in words, capitalised at the start when asked, and digits from 11', () => {
		expect(w.countWords(1)).toBe('one');
		expect(w.countWords(4)).toBe('four');
		expect(w.countWords(2, true)).toBe('Two');
		expect(w.countWords(10, true)).toBe('Ten');
		expect(w.countWords(11)).toBe('11');
	});
});

describe('bare', () => {
	it('drops the unit the value column carries: +6 km is +6, −0.6 kg is −0.6', () => {
		expect(w.bare(`+6${N}km`)).toBe('+6');
		expect(w.bare(`−0.6${N}kg`)).toBe('−0.6');
		expect(w.bare(`3${N}points`)).toBe('3');
	});

	it('drops a count’s word in the singular too: 1 run is 1, not 1 run (v2/14e review)', () => {
		expect(w.bare(`1${N}run`)).toBe('1');
		expect(w.bare(`2${N}runs`)).toBe('2');
		expect(w.bare(`1${N}set`)).toBe('1');
		expect(w.bare(`1${N}session`)).toBe('1');
		expect(w.bare(`+1${N}point`)).toBe('+1');
	});

	it('keeps a duration’s hours: +1 h 10 min is +1 h 10, and +45 min keeps its unit', () => {
		expect(w.bare(`+1${N}h${N}10${N}min`)).toBe(`+1${N}h${N}10`);
		expect(w.bare(`+45${N}min`)).toBe(`+45${N}min`);
	});
});

describe('hoursWords', () => {
	it('writes Paper’s form: 45 min, 1 h, 8 h 20', () => {
		expect(w.hoursWords(2700)).toBe(`45${N}min`);
		expect(w.hoursWords(3600)).toBe(`1${N}h`);
		expect(w.hoursWords(30000)).toBe(`8${N}h 20`);
		expect(w.hoursWords(0)).toBe(`0${N}min`);
	});
});

describe('monthOf and day words', () => {
	it('names the month of a day, with the year when the period spans two years', () => {
		expect(w.monthOf('2026-09-14', false)).toBe('September');
		expect(w.monthOf('2025-09-01', true)).toBe('September 2025');
	});

	it('writes a day as 16 November, or 16 Nov, and with its weekday as Wed 4 Nov', () => {
		expect(w.dayMonth('2026-11-16')).toBe('16 November');
		expect(w.dayMonth('2026-11-12', true)).toBe('12 Nov');
		expect(w.shortDay('2026-11-04')).toBe('Wed 4 Nov');
	});
});

describe('weights and counts', () => {
	it('writes a weight to one decimal in its unit: kg and lb', () => {
		expect(w.weightText(78.36, 'kg')).toBe(`78.4${N}kg`);
		expect(w.weightText(220.5, 'lb')).toBe(`220.5${N}lb`);
	});

	it('writes a class count a week with one decimal at most, .0 dropped', () => {
		expect(w.perWeekText(2)).toBe('2');
		expect(w.perWeekText(1.5)).toBe('1.5');
		expect(w.perWeekText(0.333)).toBe('0.3');
	});
});

describe('trendWord and the change column', () => {
	it('says up or down for a real trend with a better way, rising or falling with none', () => {
		expect(w.trendWord(real('up', true), 'steady')).toBe('up');
		expect(w.trendWord(real('down', false), 'steady')).toBe('down');
		expect(w.trendWord(real('up', null), 'steady')).toBe('rising');
		expect(w.trendWord(real('down', null), 'steady')).toBe('falling');
	});

	it('says level for a lift or a pace and steady otherwise under normal variation', () => {
		expect(w.trendWord(normal(), 'level')).toBe('level');
		expect(w.trendWord(normal(), 'steady')).toBe('steady');
	});

	it('says too soon for not enough data', () => {
		expect(w.trendWord(insufficient(2, 6), 'steady')).toBe('too soon');
	});

	it('shows the signed delta when it shows, in kg, lb, km or mi', () => {
		expect(
			w.changeWords({ delta: { value: 6, text: `6${N}km` }, trend: null, flat: 'steady' })
		).toBe('+6');
		expect(
			w.changeWords({ delta: { value: 6, text: `6${N}mi` }, trend: null, flat: 'steady' })
		).toBe('+6');
		expect(
			w.changeWords({ delta: { value: -0.6, text: `0.6${N}kg` }, trend: null, flat: 'steady' })
		).toBe(`−0.6`);
		expect(
			w.changeWords({ delta: { value: -2.5, text: `2.5${N}lb` }, trend: null, flat: 'steady' })
		).toBe(`−2.5`);
	});

	it('falls back to the verdict when the delta rounds to nothing, or there is no comparison', () => {
		expect(
			w.changeWords({
				delta: { value: 0.01, text: `0${N}kg` },
				trend: real('up', true),
				flat: 'steady'
			})
		).toBe('up');
		expect(w.changeWords({ delta: null, trend: real('down', false), flat: 'steady' })).toBe('down');
		expect(w.changeWords({ delta: null, trend: null, flat: 'steady' })).toBeNull();
	});

	it('spells the change out for an accessible name: up 6 km, down 5 kg, or the word', () => {
		expect(
			w.spokenChange({ delta: { value: 6, text: `6${N}km` }, trend: null, flat: 'steady' })
		).toBe(`up 6${N}km`);
		expect(
			w.spokenChange({ delta: { value: -5, text: `5${N}kg` }, trend: null, flat: 'steady' })
		).toBe(`down 5${N}kg`);
		expect(w.spokenChange({ delta: null, trend: normal(), flat: 'steady' })).toBe('steady');
	});
});

describe('the Strength row', () => {
	it('writes improving as better of judged, up', () => {
		const v = discipline('improving', { better: 4, steady: 1 });
		expect(w.strengthWords(v, 5)).toEqual({
			value: '4 of 5',
			change: 'up',
			label: 'Strength, 4 of 5 main lifts up'
		});
	});

	it('writes holding as the lifts judged, one lift singular', () => {
		expect(w.strengthWords(discipline('holding', { steady: 1 }), 1)).toEqual({
			value: '1 lift',
			change: 'steady',
			label: 'Strength, 1 main lift steady'
		});
		expect(w.strengthWords(discipline('holding', { steady: 3 }), 3)).toEqual({
			value: '3 lifts',
			change: 'steady',
			label: 'Strength, 3 main lifts steady'
		});
	});

	it('writes mixed as better of judged, with the declining count in the label', () => {
		expect(w.strengthWords(discipline('mixed', { better: 2, worse: 1 }), 3)).toEqual({
			value: '2 of 3',
			change: 'mixed',
			label: 'Strength, 2 of 3 main lifts up, 1 down'
		});
	});

	it('writes declining as worse of judged, down', () => {
		expect(w.strengthWords(discipline('declining', { worse: 2 }), 2)).toEqual({
			value: '2 of 2',
			change: 'down',
			label: 'Strength, 2 of 2 main lifts down'
		});
	});

	it('writes lifting in the period with no lift to judge as no max yet, with no change word (D, R8)', () => {
		expect(w.strengthWords(discipline('not_enough_data', {}), 0, undefined, true)).toEqual({
			value: 'No max yet',
			change: null,
			label: 'Strength, no estimated max yet in these weeks'
		});
	});

	it('writes no lifting in the period as none in these weeks, with no change word (R8)', () => {
		// The row shows once a strength set was ever logged: maxes from before the period still stand.
		const none = {
			value: 'None in these weeks',
			change: null,
			label: 'Strength, none in these weeks'
		};
		expect(w.strengthWords(discipline('not_enough_data', {}), 0, undefined, false)).toEqual(none);
		expect(w.strengthWords(discipline('not_enough_data', {}), 0)).toEqual(none);
	});

	it('writes not enough data as the lifts, too soon, singular and plural', () => {
		expect(w.strengthWords(discipline('not_enough_data', {}), 1)).toEqual({
			value: '1 lift',
			change: 'too soon',
			label: 'Strength, 1 lift, too soon'
		});
		expect(w.strengthWords(discipline('not_enough_data', {}), 3)).toEqual({
			value: '3 lifts',
			change: 'too soon',
			label: 'Strength, 3 lifts, too soon'
		});
	});
});

describe('the verdict words', () => {
	it('titles a verdict and maps the Recovery row’s words', () => {
		expect(w.verdictTitle('holding')).toBe('Holding steady');
		expect(w.verdictTitle('not_enough_data')).toBe('Not enough data yet');
		expect(w.verdictChange('improving')).toBe('up');
		expect(w.verdictChange('holding')).toBe('steady');
		expect(w.verdictChange('mixed')).toBe('mixed');
		expect(w.verdictChange('declining')).toBe('down');
		expect(w.verdictChange('not_enough_data')).toBe('too soon');
		expect(w.recoveryWord('improving')).toBe('Better');
		expect(w.recoveryWord('holding')).toBe('Steady');
		expect(w.recoveryWord('mixed')).toBe('Mixed');
		expect(w.recoveryWord('declining')).toBe('Worse');
		expect(w.recoveryWord('not_enough_data')).toBe('Too soon');
	});

	it('says a measure’s verdict in the app’s words, with its window or its count', () => {
		expect(w.measureWords(real('up', true))).toBe('Real improvement');
		expect(w.measureWords(real('down', false), { sameAsPeriod: false, weeks: 12 })).toBe(
			'Real decline over the last 12 weeks'
		);
		expect(w.measureWords(real('up', null))).toBe('Real rise');
		expect(w.measureWords(real('down', null))).toBe('Real fall');
		expect(w.measureWords(normal())).toBe('Normal variation');
		expect(w.measureWords(insufficient(2, 6))).toBe('Not enough data yet · 2 of 6 weeks');
	});
});

describe('the lead clause', () => {
	it('says a lift is up or down by its change, or holding at its last estimate', () => {
		const figures = { delta: { value: 7.5, text: `7.5${N}kg` }, last: `102.5${N}kg` };
		expect(w.liftLead('Back squat', real('up', true), figures)).toBe(
			`Your back squat is up 7.5${N}kg`
		);
		expect(
			w.liftLead('Back squat', real('down', false), {
				...figures,
				delta: { value: -5, text: `5${N}kg` }
			})
		).toBe(`Your back squat is down 5${N}kg`);
		expect(w.liftLead('Back squat', normal(), figures)).toBe(
			`Your back squat is holding at 102.5${N}kg`
		);
	});

	it('says the weeks a level lift’s verdict reads when they are not the period’s (A)', () => {
		const figures = { delta: null, last: `102.5${N}kg` };
		expect(w.liftLead('Back squat', normal(), figures, { sameAsPeriod: false, weeks: 12 })).toBe(
			`Your back squat is holding at 102.5${N}kg over the last 12 weeks`
		);
	});

	it('says the weeks a steady weekly lead’s verdict reads when they are not the period’s (A)', () => {
		expect(w.weeklyLead('run', normal(), `24${N}km`, { sameAsPeriod: false, weeks: 12 })).toBe(
			`You run a steady 24${N}km a week over the last 12 weeks`
		);
		expect(w.weeklyLead('run', normal(), `24${N}km`)).toBe(`You run a steady 24${N}km a week`);
	});

	it('says the change only when it shows and its sign is the trend’s, else the verdict alone', () => {
		const shown = { delta: { value: 7.5, text: `7.5${N}kg` }, last: `102.5${N}kg` };
		// A rising trend whose change is negative, or rounds to nothing, or is not given.
		expect(
			w.liftLead('Back squat', real('up', true), {
				...shown,
				delta: { value: -1.5, text: `1.5${N}kg` }
			})
		).toBe('Your back squat is up');
		expect(
			w.liftLead('Back squat', real('up', true), {
				...shown,
				delta: { value: 0.2, text: `0${N}kg` }
			})
		).toBe('Your back squat is up');
		expect(w.liftLead('Back squat', real('up', true), { ...shown, delta: null })).toBe(
			'Your back squat is up'
		);
		expect(
			w.liftLead('Back squat', real('down', false), {
				...shown,
				delta: { value: 2, text: `2${N}kg` }
			})
		).toBe('Your back squat is down');
		expect(
			w.liftLead('Back squat', real('up', null), {
				...shown,
				delta: { value: 2, text: `2${N}kg` }
			})
		).toBe(`Your back squat is rising 2${N}kg`);
	});

	it('says the window a lift’s verdict reads when the period is shorter, and no change', () => {
		const twelve = { sameAsPeriod: false, weeks: 12 };
		const none = { delta: null, last: '' };
		expect(w.liftLead('Back squat', real('up', true), none, twelve)).toBe(
			'Your back squat is up over the last 12 weeks'
		);
		expect(w.liftLead('Back squat', real('down', false), none, twelve)).toBe(
			'Your back squat is down over the last 12 weeks'
		);
		expect(w.liftLead('Back squat', real('up', null), none, twelve)).toBe(
			'Your back squat is rising over the last 12 weeks'
		);
		// The period's own window is not said.
		expect(
			w.liftLead('Back squat', real('up', true), none, { sameAsPeriod: true, weeks: 12 })
		).toBe('Your back squat is up');
	});

	it('says the window a weekly lead’s trend reads when the period is shorter', () => {
		const twelve = { sameAsPeriod: false, weeks: 12 };
		expect(w.weeklyLead('run', real('up', true), `25${N}km`, twelve)).toBe(
			`You run 25${N}km a week now, more than before, over the last 12 weeks`
		);
		expect(w.weeklyLead('train', real('down', false), `6${N}h`, twelve)).toBe(
			`You train 6${N}h a week now, less than before, over the last 12 weeks`
		);
	});

	it('says the window the Strength label’s verdict reads when the period is shorter', () => {
		const twelve = { sameAsPeriod: false, weeks: 12 };
		expect(w.strengthWords(discipline('improving', { better: 4, steady: 1 }), 5, twelve)).toEqual({
			value: '4 of 5',
			change: 'up',
			label: 'Strength, 4 of 5 main lifts up over the last 12 weeks'
		});
		// With no lift to judge there is no verdict, so there is no window to say.
		expect(w.strengthWords(discipline('not_enough_data', {}), 0, twelve, true).label).toBe(
			'Strength, no estimated max yet in these weeks'
		);
		expect(w.strengthWords(discipline('not_enough_data', {}), 0, twelve).label).toBe(
			'Strength, none in these weeks'
		);
	});

	it('reads a too-soon Strength label properly over a window the period does not read (A)', () => {
		const twelve = { sameAsPeriod: false, weeks: 12 };
		expect(w.strengthWords(discipline('not_enough_data', { insufficient: 3 }), 3, twelve)).toEqual({
			value: '3 lifts',
			change: 'too soon',
			label: 'Strength, 3 lifts, too soon for a trend over the last 12 weeks'
		});
		expect(
			w.strengthWords(discipline('not_enough_data', { insufficient: 3 }), 3, {
				sameAsPeriod: true,
				weeks: 12
			}).label
		).toBe('Strength, 3 lifts, too soon');
	});

	it('says the shortfall the trend reports as more weeks, not the total it needs', () => {
		// needs.points is the weeks still to come (trend.ts), so 2 of 6 needs four more, not two.
		const short = (have: number, more: number): TrendResult => ({
			verdict: 'insufficient_data',
			required: { points: have + more, days: 21 },
			needs: { points: more, days: 0 },
			...FIGURES,
			n: have
		});
		expect(w.liftLead('Back squat', short(2, 4), { delta: null, last: '' })).toBe(
			'Four more weeks and your back squat has a trend'
		);
		expect(w.liftLead('Back squat', short(3, 3), { delta: null, last: '' })).toBe(
			'Three more weeks and your back squat has a trend'
		);
		expect(w.liftLead('Back squat', short(4, 2), { delta: null, last: '' })).toBe(
			'Two more weeks and your back squat has a trend'
		);
		expect(w.liftLead('Back squat', short(5, 1), { delta: null, last: '' })).toBe(
			'One more week and your back squat has a trend'
		);
	});

	it('says a tile’s count of weeks as the weeks it has, of the weeks it needs in all', () => {
		const short = (have: number, more: number): TrendResult => ({
			verdict: 'insufficient_data',
			required: { points: have + more, days: 21 },
			needs: { points: more, days: 0 },
			...FIGURES,
			n: have
		});
		expect(w.measureWords(short(2, 4))).toBe('Not enough data yet · 2 of 6 weeks');
		expect(w.measureWords(short(4, 2))).toBe('Not enough data yet · 4 of 6 weeks');
	});

	it('says how many more weeks a lift needs for a trend, singular and plural', () => {
		expect(w.liftLead('Back squat', insufficient(4, 6), { delta: null, last: '' })).toBe(
			'Two more weeks and your back squat has a trend'
		);
		expect(w.liftLead('Back squat', insufficient(5, 6), { delta: null, last: '' })).toBe(
			'One more week and your back squat has a trend'
		);
		expect(w.liftLead('Back squat', insufficient(6, 6), { delta: null, last: '' })).toBe(
			'Not enough data yet for your back squat'
		);
	});

	it('says a week’s distance or training time, more or less than before, steady, or so far', () => {
		expect(w.weeklyLead('run', real('up', true), `24${N}km`)).toBe(
			`You run 24${N}km a week now, more than before`
		);
		expect(w.weeklyLead('run', real('down', false), `18${N}km`)).toBe(
			`You run 18${N}km a week now, less than before`
		);
		expect(w.weeklyLead('run', normal(), `24${N}km`)).toBe(`You run a steady 24${N}km a week`);
		expect(w.weeklyLead('run', insufficient(2, 6), `24${N}km`)).toBe(
			`You run 24${N}km a week so far`
		);
		expect(w.weeklyLead('train', real('up', true), `8${N}h 20`)).toBe(
			`You train 8${N}h 20 a week now, more than before`
		);
		expect(w.weeklyLead('train', normal(), `8${N}h 20`)).toBe(
			`You train a steady 8${N}h 20 a week`
		);
	});

	it('says a metric with no better way rises or falls, more or less than before', () => {
		expect(w.weeklyLead('train', real('up', null), '8 h')).toBe(
			'You train 8 h a week now, more than before'
		);
		expect(w.weeklyLead('train', real('down', null), '6 h')).toBe(
			'You train 6 h a week now, less than before'
		);
	});
});

describe('the consistency clause', () => {
	const total = (completed: number, skipped: number, missed: number, pct: number | null) => ({
		completed,
		skipped,
		missed,
		pct
	});

	it('says nothing when nothing was due', () => {
		expect(w.consistencyClause(total(0, 0, 0, null))).toBe('');
	});

	it('says no session was missed when none was, a skip being on purpose', () => {
		expect(w.consistencyClause(total(46, 2, 0, 100))).toBe(', and you haven’t missed a session');
	});

	it('says on plan at a good rate, a few missed at a watch rate, and counts them when low', () => {
		expect(w.consistencyClause(total(46, 0, 2, 95.8))).toBe(', and you’re on plan');
		expect(w.consistencyClause(total(35, 0, 10, 77.8))).toBe(', and a few sessions were missed');
		expect(w.consistencyClause(total(4, 0, 6, 40))).toBe(', but 6 sessions were missed');
		expect(w.consistencyClause(total(1, 0, 1, 50))).toBe(', but 1 session was missed');
	});
});

describe('the home statement', () => {
	it('joins the lead clause and the consistency clause', () => {
		expect(
			w.joinStatement(`Your back squat is up 7.5${N}kg`, ', and you haven’t missed a session')
		).toBe(`Your back squat is up 7.5${N}kg, and you haven’t missed a session`);
	});

	it('without a lead, capitalises the consistency clause; without either it is empty', () => {
		expect(w.joinStatement(null, ', and you’re on plan')).toBe('You’re on plan');
		expect(w.joinStatement(null, ', and you haven’t missed a session')).toBe(
			'You haven’t missed a session'
		);
		expect(w.joinStatement(null, ', and a few sessions were missed')).toBe(
			'A few sessions were missed'
		);
		expect(w.joinStatement(null, ', but 6 sessions were missed')).toBe('6 sessions were missed');
		expect(w.joinStatement(null, '')).toBe('');
	});
});

describe('the chart ends', () => {
	it('says a lift’s first estimate by month and its last now', () => {
		expect(w.liftEnds({ text: `95${N}kg`, at: '2026-09-07' }, `102.5${N}kg`, false)).toEqual({
			from: `95${N}kg in September`,
			to: `102.5${N}kg now`
		});
	});

	it('says a week’s figure a week in its month and last week, and a month’s in the month and last month', () => {
		expect(w.weeklyEnds('week', { text: `18${N}km`, at: '2026-09-07' }, `24${N}km`, false)).toEqual(
			{
				from: `18${N}km a week in September`,
				to: `24${N}km last week`
			}
		);
		expect(w.weeklyEnds('month', { text: `18${N}km`, at: '2025-09-01' }, `24${N}km`, true)).toEqual(
			{
				from: `18${N}km in September 2025`,
				to: `24${N}km last month`
			}
		);
	});

	it('names a recent point by its week or its month', () => {
		expect(w.recentName('week', '2026-11-16')).toBe('Week of 16 November');
		expect(w.recentName('month', '2026-11-01')).toBe('Month of November');
	});
});

describe('the subline on desktop', () => {
	const area = (area: 'strength' | 'running' | 'general' | 'recovery', verdict: Verdict) => ({
		area,
		verdict
	});

	it('names the one area that has slipped', () => {
		expect(
			w.homeSubline([
				area('strength', 'declining'),
				area('running', 'holding'),
				area('general', 'improving'),
				area('recovery', 'mixed')
			])
		).toBe('Strength has slipped');
	});

	it('names two, and three or more, in a list', () => {
		expect(
			w.homeSubline([
				area('strength', 'declining'),
				area('running', 'declining'),
				area('general', 'holding'),
				area('recovery', 'holding')
			])
		).toBe('Strength and running have slipped');
		expect(
			w.homeSubline([
				area('strength', 'declining'),
				area('running', 'declining'),
				area('general', 'declining'),
				area('recovery', 'holding')
			])
		).toBe('Strength, running and training have slipped');
	});

	it('says too soon to tell when every area lacks data, and nothing has slipped otherwise', () => {
		expect(
			w.homeSubline([
				area('strength', 'not_enough_data'),
				area('running', 'not_enough_data'),
				area('general', 'not_enough_data'),
				area('recovery', 'not_enough_data')
			])
		).toBe('Too soon to tell');
		expect(
			w.homeSubline([
				area('strength', 'mixed'),
				area('running', 'holding'),
				area('general', 'improving'),
				area('recovery', 'not_enough_data')
			])
		).toBe('Nothing has slipped');
	});
});

describe('the states and the period’s words', () => {
	it('says the new owner’s and the first week’s states in Paper’s words', () => {
		expect(w.HOME_STATE.new).toEqual({
			statement: 'Nothing to read yet',
			lead: 'Finish your first week and I’ll tell you here what is moving and what is not.'
		});
		expect(w.HOME_STATE.firstWeek).toEqual({
			statement: 'Your first week is under way',
			lead: 'Trends count full weeks, so they start after Sunday. Here is the week so far.'
		});
		expect(w.HOME_STATE.failed).toEqual({
			statement: 'Your progress didn’t load',
			lead: 'Your training is safe. Try again in a moment.'
		});
	});

	it('says nothing logged in the period, or nothing logged yet at All', () => {
		expect(w.emptyPeriodStatement('4w')).toBe('Nothing logged in the last 4 weeks');
		expect(w.emptyPeriodStatement('all')).toBe('Nothing logged yet');
	});

	it('says the offline line with the period as loaded, or everything', () => {
		expect(w.offlineLine('12w')).toBe('Offline. Showing the last 12 weeks as loaded');
		expect(w.offlineLine('52w')).toBe('Offline. Showing the last 12 months as loaded');
		expect(w.offlineLine('all')).toBe('Offline. Showing everything as loaded');
	});

	it('walks to the next longer period, and stops at All', () => {
		expect(w.longerPeriod('4w')).toBe('12w');
		expect(w.longerPeriod('12w')).toBe('26w');
		expect(w.longerPeriod('26w')).toBe('52w');
		expect(w.longerPeriod('52w')).toBe('all');
		expect(w.longerPeriod('all')).toBeNull();
	});

	it('names the next period in the look-back link, with a year in words', () => {
		expect(w.lookBackLabel('12w')).toBe('Look back over 12 weeks');
		expect(w.lookBackLabel('26w')).toBe('Look back over 6 months');
		expect(w.lookBackLabel('52w')).toBe('Look back over a year');
		expect(w.lookBackLabel('all')).toBe('Look back over everything');
	});
});

describe('slotWords', () => {
	it('names a week’s slot by its first day, and a month’s by its month and year', () => {
		expect(w.slotWords('2026-10-05', 'week', false)).toEqual({
			tick: '5 Oct',
			label: 'Week of 5 Oct'
		});
		expect(w.slotWords('2026-10-05', 'week', true)).toEqual({
			tick: '5 Oct',
			label: 'Week of 5 Oct',
			inProgress: true
		});
		expect(w.slotWords('2026-10-01', 'month', false)).toEqual({ tick: 'Oct', label: 'Oct 2026' });
	});
});

// ---- Strength (6.1) ------------------------------------------------------------------------------

/** A key lift as the Strength sentence reads it: its call, its trend, its chart's change and last. */
const lift = (
	name: string,
	call: EvidenceCall,
	trend: TrendResult,
	delta: number | null = null,
	last = `102.5${N}kg`
): w.LiftCall => ({
	name,
	call,
	trend,
	figures: {
		delta: delta === null ? null : { value: delta, text: `${Math.abs(delta)}${N}kg` },
		last
	}
});
const up = (name: string, delta: number | null = null) =>
	lift(name, 'better', real('up', true), delta);
const down = (name: string, delta: number | null = null) =>
	lift(name, 'worse', real('down', false), delta);
const level = (name: string) => lift(name, 'steady', normal());
const soon = (name: string, have: number, total: number) =>
	lift(name, 'insufficient', insufficient(have, total));

describe('the Strength sentence (6.1)', () => {
	it('says one lift judged better by its change: Your back squat is up 7.5 kg', () => {
		expect(w.strengthStatement('improving', [up('Back squat', 7.5)])).toBe(
			`Your back squat is up 7.5${N}kg`
		);
	});

	it('says all the main lifts are up, and both for two', () => {
		const five = ['Back squat', 'Bench press', 'Deadlift', 'Overhead press', 'Row'].map((n) =>
			up(n)
		);
		expect(w.strengthStatement('improving', five)).toBe('All five of your main lifts are up');
		expect(w.strengthStatement('improving', five.slice(0, 2))).toBe('Both your main lifts are up');
	});

	it('says how many are up and names the first that has stalled, in the key lifts’ order', () => {
		const lifts = [
			up('Back squat'),
			up('Bench press'),
			level('Overhead press'),
			up('Deadlift'),
			up('Row'),
			level('Split squat')
		];
		expect(w.strengthStatement('improving', lifts)).toBe(
			'Four of your six main lifts are up. The overhead press has stalled'
		);
	});

	it('says holding with some up as how many, and the rest holding; one other is the other', () => {
		const lifts = [
			up('Back squat'),
			up('Bench press'),
			level('Deadlift'),
			level('Row'),
			level('Press')
		];
		expect(w.strengthStatement('holding', lifts)).toBe(
			'Two of your five main lifts are up, and the rest are holding'
		);
		expect(w.strengthStatement('holding', [up('Back squat'), level('Bench press')])).toBe(
			'One of your two main lifts is up, and the other is holding'
		);
	});

	it('says holding with none up as holding steady, and one lift by its level', () => {
		expect(w.strengthStatement('holding', [level('Back squat'), level('Bench press')])).toBe(
			'Your main lifts are holding steady'
		);
		expect(w.strengthStatement('holding', [level('Back squat')])).toBe(
			`Your back squat is holding at 102.5${N}kg`
		);
	});

	it('says mixed with some up as how many, but the first down', () => {
		const lifts = [
			up('Back squat'),
			up('Bench press'),
			up('Row'),
			down('Deadlift'),
			level('Press')
		];
		expect(w.strengthStatement('mixed', lifts)).toBe(
			'Three of your five main lifts are up, but the deadlift is down'
		);
		expect(w.strengthStatement('mixed', [up('Back squat'), down('Deadlift'), down('Row')])).toBe(
			'One of your three main lifts is up, but two are down'
		);
	});

	it('says mixed with none up as the lift that is down, and the rest holding', () => {
		expect(
			w.strengthStatement('mixed', [level('Back squat'), down('Deadlift'), level('Row')])
		).toBe('The deadlift is down, and the rest are holding');
		expect(w.strengthStatement('mixed', [level('Back squat'), down('RDL')])).toBe(
			'The RDL is down, and the other is holding'
		);
	});

	it('says declining as one lift’s fall, or all of them down', () => {
		expect(w.strengthStatement('declining', [down('Back squat', -5)])).toBe(
			`Your back squat is down 5${N}kg`
		);
		const four = ['Back squat', 'Bench press', 'Deadlift', 'Row'].map((n) => down(n));
		expect(w.strengthStatement('declining', four)).toBe('All four of your main lifts are down');
	});

	it('says not enough data by the lift nearest its trend, the first on a tie', () => {
		const lifts = [soon('Back squat', 2, 6), soon('Split squat', 4, 6), soon('Row', 4, 6)];
		expect(w.strengthStatement('not_enough_data', lifts)).toBe(
			'Two more weeks and your split squat has a trend'
		);
		expect(w.strengthStatement('not_enough_data', [])).toBe('Your lifts have no estimated max yet');
	});

	it('says the weeks the verdict reads when they are not the period’s, and no change', () => {
		const window = { sameAsPeriod: false, weeks: 12 };
		expect(w.strengthStatement('improving', [up('Back squat', 7.5)], window)).toBe(
			'Your back squat is up over the last 12 weeks'
		);
	});
});

describe('Strength’s Look closer pages’ sentences (v2/15 7.2)', () => {
	type Status = 'below' | 'within' | 'above' | 'no_target';
	const NAME: Record<string, string> = {
		chest: 'Chest',
		back: 'Back',
		core: 'Core',
		quads: 'Quads',
		calves: 'Calves',
		biceps: 'Biceps',
		hips: 'Glutes & hips',
		neck: 'Neck'
	};
	/** Groups by id with the status each has, in the order given. */
	const groups = (...of: [string, Status][]) =>
		of.map(([group, status]) => ({ group, name: NAME[group]!, status }));

	describe('muscle groups', () => {
		it('says one group low, singular or plural by its name: it needs, they need', () => {
			expect(
				w.groupsStatement(groups(['chest', 'below'], ['back', 'above'], ['core', 'within']))
			).toBe(
				'Your chest gets less work than it needs. Your back gets more than it needs. The rest is on target'
			);
			expect(w.groupsStatement(groups(['quads', 'below'], ['chest', 'within']))).toBe(
				'Your quads get less work than they need. The rest is on target'
			);
			expect(w.groupsStatement(groups(['hips', 'below'], ['chest', 'within']))).toBe(
				'Your glutes & hips get less work than they need. The rest is on target'
			);
		});

		it('says Paper’s own sentence: one low, the rest on target', () => {
			expect(
				w.groupsStatement(groups(['chest', 'below'], ['back', 'within'], ['quads', 'within']))
			).toBe('Your chest gets less work than it needs. The rest is on target');
		});

		it('names two low groups, always plural', () => {
			expect(w.groupsStatement(groups(['chest', 'below'], ['back', 'below']))).toBe(
				'Your chest and back get less work than they need'
			);
		});

		it('counts three or more low groups in words', () => {
			expect(
				w.groupsStatement(groups(['chest', 'below'], ['back', 'below'], ['core', 'below']))
			).toBe('Three groups get less work than they need');
			expect(
				w.groupsStatement(
					groups(
						['chest', 'below'],
						['back', 'below'],
						['core', 'below'],
						['neck', 'below'],
						['quads', 'below']
					)
				)
			).toBe('Five groups get less work than they need');
		});

		it('says high groups when none is low: one, two, three or more', () => {
			expect(w.groupsStatement(groups(['quads', 'above']))).toBe(
				'Your quads get more work than they need'
			);
			expect(w.groupsStatement(groups(['chest', 'above']))).toBe(
				'Your chest gets more work than it needs'
			);
			expect(w.groupsStatement(groups(['quads', 'above'], ['calves', 'above']))).toBe(
				'Your quads and calves get more work than they need'
			);
			expect(
				w.groupsStatement(
					groups(['quads', 'above'], ['calves', 'above'], ['biceps', 'above'], ['back', 'above'])
				)
			).toBe('Four groups get more work than they need');
		});

		it('says low and high together, with “more than” for the second, then the rest on target', () => {
			expect(w.groupsStatement(groups(['chest', 'below'], ['quads', 'above']))).toBe(
				'Your chest gets less work than it needs. Your quads get more than they need'
			);
			expect(
				w.groupsStatement(
					groups(
						['chest', 'below'],
						['back', 'below'],
						['core', 'below'],
						['quads', 'above'],
						['neck', 'within']
					)
				)
			).toBe(
				'Three groups get less work than they need. Your quads get more than they need. The rest is on target'
			);
		});

		it('says every group is on target, and no range to judge when none has one', () => {
			expect(w.groupsStatement(groups(['chest', 'within'], ['back', 'within']))).toBe(
				'Every group is on target'
			);
			// A group with no range is not judged: it neither lacks nor has too much.
			expect(w.groupsStatement(groups(['chest', 'within'], ['biceps', 'no_target']))).toBe(
				'Every group is on target'
			);
			expect(w.groupsStatement(groups(['biceps', 'no_target']))).toBe(
				'No range to judge these weeks against yet'
			);
			expect(w.groupsStatement([])).toBe('No range to judge these weeks against yet');
		});

		it('leaves the rest unmentioned when every judged group is off target', () => {
			expect(
				w.groupsStatement(groups(['chest', 'below'], ['quads', 'above'], ['biceps', 'no_target']))
			).toBe('Your chest gets less work than it needs. Your quads get more than they need');
		});
	});

	describe('weekly volume', () => {
		/** The hard-sets figure of a mean of `sets` a week: its words and its number. */
		const fig = (sets: number | null, soFar?: number): w.HardSetsFigure => ({
			value: sets === null ? null : `${sets}${N}sets`,
			canonical: sets,
			soFar: soFar === undefined ? null : { value: `${soFar}${N}sets`, canonical: soFar }
		});

		it('says an improving figure as more than before, and a declining one as fewer', () => {
			expect(w.volumeStatement(real('up', true), fig(58))).toBe(
				'You do 58 hard sets a week now, more than before'
			);
			expect(w.volumeStatement(real('down', false), fig(52))).toBe(
				'You do 52 hard sets a week now, fewer than before'
			);
		});

		it('says a holding figure as steady, and one with too little data as so far', () => {
			expect(w.volumeStatement(normal(), fig(58))).toBe('You do a steady 58 hard sets a week');
			expect(w.volumeStatement(insufficient(2, 6), fig(58))).toBe(
				'You do 58 hard sets a week so far'
			);
			expect(w.volumeStatement(normal(), fig(1))).toBe('You do a steady 1 hard set a week');
		});

		it('says no hard sets with no figure and none this week, and with none counted', () => {
			expect(w.volumeStatement(normal(), fig(null))).toBe('No hard sets in these weeks');
			expect(w.volumeStatement(normal(), fig(null, 0))).toBe('No hard sets in these weeks');
			expect(w.volumeStatement(real('up', true), fig(0))).toBe('No hard sets in these weeks');
		});

		it('says the week so far in a first week, when no week is complete but sets are done, as its rows do', () => {
			expect(w.volumeStatement(insufficient(0, 6), fig(null, 12))).toBe(
				'You’ve done 12 hard sets so far this week'
			);
			expect(w.volumeStatement(insufficient(0, 6), fig(null, 1))).toBe(
				'You’ve done 1 hard set so far this week'
			);
			// A mean of zero with sets this week is the same week.
			expect(w.volumeStatement(normal(), fig(0, 4))).toBe(
				'You’ve done 4 hard sets so far this week'
			);
		});

		it('decides on the number, not on how it prints: a mean too small to print is not none', () => {
			// 0.04 a week prints as '0 sets' at one decimal; some sets were logged.
			const tiny: w.HardSetsFigure = { value: `0${N}sets`, canonical: 0.04, soFar: null };
			expect(w.volumeStatement(insufficient(2, 6), tiny)).toBe(
				'You do fewer than 0.1 hard sets a week'
			);
			// The least that prints is a figure like any other.
			expect(w.volumeStatement(normal(), { value: `0.1${N}sets`, canonical: 0.05 })).toBe(
				'You do a steady 0.1 hard sets a week'
			);
		});

		it('says the weeks the trend reads when they are not the period’s, as a weekly lead does', () => {
			const twelve = { sameAsPeriod: false, weeks: 12 };
			expect(w.volumeStatement(real('up', true), fig(58), twelve)).toBe(
				'You do 58 hard sets a week now, more than before, over the last 12 weeks'
			);
			expect(w.volumeStatement(normal(), fig(58), twelve)).toBe(
				'You do a steady 58 hard sets a week over the last 12 weeks'
			);
			expect(w.volumeStatement(normal(), fig(58), { sameAsPeriod: true, weeks: 12 })).toBe(
				'You do a steady 58 hard sets a week'
			);
		});
	});

	describe('effort', () => {
		it('says how far the sets sit from the plan, by the goodness level, and when it is judged', () => {
			expect(w.effortStatement('good')).toBe('Your sets feel as hard as planned');
			expect(w.effortStatement('watch')).toBe('Your sets feel a little off what was planned');
			expect(w.effortStatement('low')).toBe('Your sets feel well off what was planned');
			expect(w.effortStatement(null)).toBe('Effort is judged once a planned set has an RPE');
		});
	});

	describe('new records', () => {
		it('counts them in words, one in the singular, over the period’s words', () => {
			expect(w.recordsStatement(9, '12w', 12)).toBe('Nine new records in the last 12 weeks');
			expect(w.recordsStatement(1, '4w', 4)).toBe('One new record in the last 4 weeks');
			expect(w.recordsStatement(2, '26w', 26)).toBe('Two new records in the last 6 months');
			expect(w.recordsStatement(3, '52w', 52)).toBe('Three new records in the last 12 months');
			expect(w.recordsStatement(14, '12w', 12)).toBe('14 new records in the last 12 weeks');
		});

		it('says everything you have logged at All, and this week before a week is complete', () => {
			expect(w.recordsStatement(9, 'all', 80)).toBe('Nine new records in everything you’ve logged');
			expect(w.recordsStatement(2, '12w', null)).toBe('Two new records this week');
		});

		it('says no new record with none', () => {
			expect(w.recordsStatement(0, '12w', 12)).toBe('No new record in the last 12 weeks');
			expect(w.recordsStatement(0, 'all', null)).toBe('No new record in everything you’ve logged');
		});
	});
});

describe('the Strength view’s Look closer answers (6.1)', () => {
	it('says the muscle groups out of range: one low, many low, one high, on target, no ranges', () => {
		const g = (name: string, status: 'below' | 'within' | 'above' | 'no_target') => ({
			name,
			status
		});
		expect(w.groupsAnswer([g('Chest', 'below'), g('Back', 'within'), g('Glutes', 'above')])).toBe(
			'Chest is low'
		);
		expect(w.groupsAnswer([g('Chest', 'below'), g('Back', 'below'), g('Quads', 'below')])).toBe(
			'3 groups are low'
		);
		expect(w.groupsAnswer([g('Glutes', 'above'), g('Back', 'within')])).toBe('Glutes is high');
		expect(w.groupsAnswer([g('Glutes', 'above'), g('Back', 'above')])).toBe('2 groups are high');
		expect(w.groupsAnswer([g('Back', 'within'), g('Biceps', 'no_target')])).toBe('On target');
		expect(w.groupsAnswer([g('Biceps', 'no_target')])).toBe('No ranges yet');
	});

	it('says the hard sets as hard sets, one in the singular, and nothing without a figure', () => {
		expect(w.hardSetsAnswer(`58${N}sets`)).toBe('58 hard sets');
		expect(w.hardSetsAnswer(`1${N}set`)).toBe('1 hard set');
		expect(w.hardSetsAnswer(`0${N}sets`)).toBe('0 hard sets');
		expect(w.hardSetsAnswer(null)).toBeNull();
	});

	it('counts the records in the period’s weeks, in all at All, and none', () => {
		expect(w.recordsAnswer(9, '12w', 12)).toBe('9 in 12 weeks');
		expect(w.recordsAnswer(9, 'all', 80)).toBe('9 in all');
		expect(w.recordsAnswer(0, '4w', 4)).toBe('None in 4 weeks');
		expect(w.recordsAnswer(0, 'all', null)).toBe('None yet');
	});
});

// ---- Running (6.2) -------------------------------------------------------------------------------

describe('the Running sentence (6.2)', () => {
	const km = `24${N}km`;

	it('says the distance more, steady, less or so far', () => {
		expect(w.runningStatement({ trend: real('up', true), shown: km }, null)).toBe(
			`You run 24${N}km a week now, more than before`
		);
		expect(w.runningStatement({ trend: normal(), shown: km }, null)).toBe(
			`You run a steady 24${N}km a week`
		);
		expect(w.runningStatement({ trend: real('down', false), shown: `18${N}km` }, null)).toBe(
			`You run 18${N}km a week now, less than before`
		);
		expect(w.runningStatement({ trend: insufficient(2, 6), shown: km }, null)).toBe(
			`You run 24${N}km a week so far`
		);
	});

	it('adds the first pace with a real trend, quicker or slower', () => {
		expect(
			w.runningStatement(
				{ trend: real('up', true), shown: km },
				{ name: 'Easy pace', better: true }
			)
		).toBe(`You run 24${N}km a week now, more than before, and your easy pace is quicker`);
		expect(
			w.runningStatement({ trend: normal(), shown: km }, { name: 'Tempo pace', better: false })
		).toBe(`You run a steady 24${N}km a week, but your tempo pace is slower`);
	});
});

describe('the Running view’s paces and answers (6.2)', () => {
	it('writes a pace’s unit out: per km, per mile', () => {
		expect(w.paceWords(`5:58${N}/km`)).toBe(`5:58${N}per km`);
		expect(w.paceWords(`9:36${N}/mi`)).toBe(`9:36${N}per mile`);
	});

	it('says a pace’s change as m:ss, quicker or slower in words, from a second', () => {
		expect(w.paceChange(-12, real('down', true))).toEqual({
			change: '−0:12',
			spoken: '12 seconds quicker'
		});
		expect(w.paceChange(8.4, normal())).toEqual({ change: '+0:08', spoken: '8 seconds slower' });
		expect(w.paceChange(-65, null)).toEqual({
			change: '−1:05',
			spoken: '1 minute 5 seconds quicker'
		});
		expect(w.paceChange(1, normal())).toEqual({ change: '+0:01', spoken: '1 second slower' });
	});

	it('falls back to the verdict under a second or with no comparison: level, too soon', () => {
		expect(w.paceChange(0.4, normal())).toEqual({ change: 'level', spoken: 'level' });
		expect(w.paceChange(null, insufficient(1, 6))).toEqual({
			change: 'too soon',
			spoken: 'too soon'
		});
		expect(w.paceChange(null, null)).toEqual({ change: null, spoken: null });
	});

	it('says the newest effort, or none in these weeks', () => {
		expect(w.effortAnswer({ label: '5K', time: '23:48' })).toBe('5K in 23:48');
		expect(w.effortAnswer(null)).toBe('None in these weeks');
	});

	it('says the easy runs’ heart rate, else the first type’s named, else not tracked', () => {
		const bpm = `146${N}bpm`;
		expect(
			w.heartRateAnswer(true, [
				{ type: 'Long run', easy: false, bpm: '150 bpm' },
				{ type: 'Easy run', easy: true, bpm }
			])
		).toBe(bpm);
		expect(w.heartRateAnswer(true, [{ type: 'Long run', easy: false, bpm }])).toBe(
			`${bpm}, long run`
		);
		expect(w.heartRateAnswer(true, [{ type: 'Long run', easy: false, bpm: null }])).toBeNull();
		expect(w.heartRateAnswer(false, [])).toBe('Not tracked');
	});
});

describe('a view’s own states (7, 10.4)', () => {
	it('says nothing yet, the first week and an empty period of itself', () => {
		expect(w.VIEW_STATE.strength.new.statement).toBe('No lifting yet');
		expect(w.VIEW_STATE.running.new.statement).toBe('No runs yet');
		expect(w.VIEW_STATE.strength.firstWeek).toBe('Your first week of lifting is under way');
		expect(w.VIEW_STATE.running.firstWeek).toBe('Your first week of running is under way');
		expect(w.viewEmptyPeriod(w.VIEW_STATE.running.none, '12w')).toBe(
			'No runs in the last 12 weeks'
		);
		expect(w.viewEmptyPeriod(w.VIEW_STATE.strength.none, '52w')).toBe(
			'No lifting in the last 12 months'
		);
	});

	it.each([
		[
			'muay-thai',
			'No Muay Thai yet',
			'Log a class and it shows here.',
			'Your first week of Muay Thai is under way',
			'No Muay Thai in the last 4 weeks'
		],
		[
			'load',
			'Nothing logged yet',
			'Finish a session and it shows here.',
			'Your first week of training is under way',
			'Nothing logged in the last 4 weeks'
		],
		[
			'consistency',
			'Nothing logged yet',
			'Finish a session and it shows here.',
			'Your first week of training is under way',
			'Nothing logged in the last 4 weeks'
		],
		[
			'recovery',
			'No recovery notes yet',
			NO_NOTES.description,
			'Your first week of recovery notes is under way',
			'No recovery notes in the last 4 weeks'
		]
	] as const)(
		'says %s’s states: nothing yet, its first week, an empty period',
		(view, none, lead, first, empty) => {
			const own = w.VIEW_STATE[view];
			expect(own.new).toEqual({ statement: none, lead });
			expect(own.firstWeek).toBe(first);
			expect(w.viewEmptyPeriod(own.none, '4w')).toBe(empty);
		}
	);
});

// ---- Muay Thai (6.3) -----------------------------------------------------------------------------

describe('the Muay Thai sentence (6.3)', () => {
	it('says the classes a week in words to ten, one decimal past, or the count when a week rounds to none', () => {
		expect(w.classesWords(24, 12)).toBe('Two classes a week');
		expect(w.classesWords(12, 12)).toBe('One class a week');
		expect(w.classesWords(18, 12)).toBe('1.5 classes a week');
		expect(w.classesWords(144, 12)).toBe('12 classes a week');
		expect(w.classesWords(1, 26)).toBe('One class in these weeks');
		expect(w.classesWords(2, 52)).toBe('Two classes in these weeks');
	});

	it('says the load as effort: a real rise harder, a fall lighter, steady, and nothing too soon', () => {
		const two = 'Two classes a week';
		expect(w.muayThaiStatement(two, real('up', null))).toBe(
			'Two classes a week, and they are getting harder'
		);
		expect(w.muayThaiStatement(two, real('down', null))).toBe(
			'Two classes a week, and they are getting lighter'
		);
		expect(w.muayThaiStatement(two, normal())).toBe('Two classes a week, at a steady effort');
		expect(w.muayThaiStatement(two, insufficient(1, 6))).toBe(two);
		expect(w.muayThaiStatement(two, null)).toBe(two);
	});
});

// ---- Training load (6.4) -------------------------------------------------------------------------

describe('the Training load sentence (6.4)', () => {
	const time = (trend: TrendResult, biggest: 'period' | 'ever' | null = null) => ({
		biggest,
		trend,
		shown: `8${N}h 20`
	});

	it('says the time trained more, steady, less or so far', () => {
		expect(w.loadStatement(time(real('up', true)), null)).toBe(
			`You’re training more, 8${N}h 20 a week`
		);
		expect(w.loadStatement(time(normal()), null)).toBe(`You train a steady 8${N}h 20 a week`);
		expect(w.loadStatement(time(real('down', false)), null)).toBe(
			`You’re training less, 8${N}h 20 a week`
		);
		expect(w.loadStatement(time(insufficient(2, 6)), null)).toBe(
			`You trained 8${N}h 20 a week so far`
		);
	});

	it('says the biggest week in these weeks, or yet over everything, before its verdict', () => {
		expect(w.loadStatement(time(normal(), 'period'), null)).toBe(
			'Your biggest week in these weeks'
		);
		expect(w.loadStatement(time(normal(), 'ever'), null)).toBe('Your biggest week yet');
	});

	it('adds where this week sits by the ratio’s zone: typical, low, raised', () => {
		const more = time(real('up', true));
		expect(w.loadStatement(more, 'typical')).toBe(
			`You’re training more, 8${N}h 20 a week, and still inside what you can handle`
		);
		expect(w.loadStatement(more, 'low')).toBe(
			`You’re training more, 8${N}h 20 a week, and well inside what you can handle`
		);
		expect(w.loadStatement(time(normal(), 'period'), 'raised')).toBe(
			'Your biggest week in these weeks, a little above what you’re used to'
		);
	});

	it('says a sharp rise alone, in place of both clauses (Paper, Row 4 "Load rising fast")', () => {
		expect(w.loadStatement(time(real('up', true), 'period'), 'sharp')).toBe(
			'This week jumped a lot. Next week should hold level'
		);
		expect(w.SHARP_RISE).toBe('This week jumped a lot. Next week should hold level');
	});
});

// ---- Consistency (6.5) ---------------------------------------------------------------------------

describe('the Consistency sentence (6.5)', () => {
	const sessions = { count: 72, weeks: 12, planned: false };

	it('says the sessions done of those due, and every week trained when it was', () => {
		expect(w.consistencyStatement({ completed: 46, due: 48 }, true, sessions)).toBe(
			'You did 46 of 48 sessions and trained every week'
		);
		expect(w.consistencyStatement({ completed: 46, due: 48 }, false, sessions)).toBe(
			'You did 46 of 48 sessions'
		);
		expect(w.consistencyStatement({ completed: 1, due: 1 }, false, sessions)).toBe(
			'You did 1 of 1 session'
		);
	});

	it('says the sessions a week with nothing due, and their count when a week rounds to none', () => {
		expect(w.consistencyStatement({ completed: 0, due: 0 }, true, sessions)).toBe(
			'You train 6 sessions a week, with no plan to count against'
		);
		expect(w.consistencyStatement({ completed: 0, due: 0 }, true, { ...sessions, count: 12 })).toBe(
			'You train 1 session a week, with no plan to count against'
		);
		expect(
			w.consistencyStatement({ completed: 0, due: 0 }, false, { ...sessions, count: 1, weeks: 26 })
		).toBe('You trained 1 session in these weeks, with no plan to count against');
	});

	it('says a plan that starts this week is counted after Sunday, never that there is none', () => {
		const planned = { ...sessions, planned: true };
		expect(w.consistencyStatement({ completed: 0, due: 0 }, true, planned)).toBe(
			'You train 6 sessions a week, and your plan is counted after Sunday'
		);
		// With something due the plan is counted, whatever this week holds.
		expect(w.consistencyStatement({ completed: 5, due: 6 }, false, planned)).toBe(
			'You did 5 of 6 sessions'
		);
	});

	it('says the chart’s ends by each week’s own counts, last week or its month, by week or month', () => {
		const first = { completed: 6, due: 6, at: '2026-09-21' };
		expect(
			w.adherenceEnds(
				'week',
				first,
				{ completed: 5, due: 6, at: '2026-10-26', latest: true },
				false
			)
		).toEqual({ from: '6 of 6 in September', to: '5 of 6 last week' });
		expect(
			w.adherenceEnds(
				'week',
				first,
				{ completed: 5, due: 6, at: '2026-10-12', latest: false },
				false
			)
		).toEqual({ from: '6 of 6 in September', to: '5 of 6 in October' });
		expect(
			w.adherenceEnds(
				'month',
				{ completed: 20, due: 24, at: '2025-09-01' },
				{ completed: 18, due: 20, at: '2026-10-01', latest: true },
				true
			)
		).toEqual({ from: '20 of 24 in September 2025', to: '18 of 20 last month' });
	});
});

// ---- Recovery (6.6) ------------------------------------------------------------------------------

describe('the Recovery sentence (6.6)', () => {
	const m = (name: string, call: EvidenceCall, better: 'up' | 'down' = 'up'): w.MeasureCall => ({
		name,
		call,
		better
	});
	const holding = [m('Energy', 'steady'), m('Sleep', 'steady')];

	it.each([
		['improving', 'Your recovery is getting better'],
		['holding', 'You are recovering well'],
		['mixed', 'Your recovery is mixed'],
		['declining', 'Your recovery is slipping'],
		['not_enough_data', 'A few more check-ins and your recovery has a trend']
	] as const)('says %s as one sentence when nothing moved', (verdict, sentence) => {
		expect(w.recoveryStatement(verdict, holding)).toBe(sentence);
	});

	it('adds up to two measures that moved, better first, then worse, then steady', () => {
		expect(
			w.recoveryStatement('holding', [
				m('Energy', 'better'),
				m('Sleep', 'steady'),
				m('Stress', 'steady', 'down')
			])
		).toBe('You are recovering well. Energy is up and sleep is holding');
		expect(
			w.recoveryStatement('mixed', [
				m('Energy', 'steady'),
				m('Sleep', 'worse'),
				m('Soreness', 'better', 'down')
			])
		).toBe('Your recovery is mixed. Soreness is down and sleep is down');
	});

	it('says a measure as its number moves: soreness and stress better are down, worse are up', () => {
		expect(
			w.recoveryStatement('declining', [m('Stress', 'worse', 'down'), m('Energy', 'worse')])
		).toBe('Your recovery is slipping. Stress is up and energy is down');
		expect(w.recoveryStatement('improving', [m('Soreness', 'better', 'down')])).toBe(
			'Your recovery is getting better. Soreness is down'
		);
	});

	it('says a row’s change as its number moved: up, down, steady, too soon', () => {
		expect(w.rawChange(real('up', true))).toBe('up');
		expect(w.rawChange(real('down', true))).toBe('down');
		expect(w.rawChange(real('up', false))).toBe('up');
		expect(w.rawChange(normal())).toBe('steady');
		expect(w.rawChange(insufficient(1, 6))).toBe('too soon');
	});

	it('counts the check-ins, what it lists the written notes of: 12 check-ins, 1 check-in', () => {
		expect(w.checkInsAnswer(12)).toBe('12 check-ins');
		expect(w.checkInsAnswer(1)).toBe('1 check-in');
	});
});

describe('a chart as numbers (v2/15 6)', () => {
	it('titles the page by its rows: Week by week, Month by month', () => {
		expect(w.numbersTitle('week')).toBe('Week by week');
		expect(w.numbersTitle('month')).toBe('Month by month');
	});

	it('words the chart under its title, by its subject, by week and by month', () => {
		expect(w.numbersLead('lift', 'week', 'Back squat')).toBe(
			'Your estimated back squat max each week'
		);
		expect(w.numbersLead('lift', 'month', 'Back squat')).toBe(
			'Your estimated back squat max each month'
		);
		// A name that starts with a capital word keeps it (inSentence).
		expect(w.numbersLead('lift', 'week', 'RDL')).toBe('Your estimated RDL max each week');
		expect(w.numbersLead('distance', 'week')).toBe('How far you ran each week');
		expect(w.numbersLead('distance', 'month')).toBe('How far you ran each month');
		expect(w.numbersLead('time', 'week')).toBe('How long you trained each week');
		expect(w.numbersLead('muay-thai', 'week')).toBe('Your Muay Thai minutes each week');
		expect(w.numbersLead('adherence', 'week')).toBe('Sessions done of those planned, each week');
		expect(w.numbersLead('adherence', 'month')).toBe('Sessions done of those planned, each month');
		expect(w.numbersLead('recovery', 'week', 'Energy')).toBe('Your average energy each week');
		expect(w.numbersLead('recovery', 'month', 'Sleep')).toBe('Your average sleep each month');
	});

	it('names a row: this week, a week by its Monday, a month, each with the year when asked', () => {
		expect(w.numbersName('2026-11-16', 'week', true, false)).toBe('This week');
		// By month the slot in progress is still one week (byMonth keeps it apart, on its Monday).
		expect(w.numbersName('2026-11-16', 'month', true, false)).toBe('This week');
		expect(w.numbersName('2026-11-09', 'week', false, false)).toBe('9 November');
		expect(w.numbersName('2025-12-29', 'week', false, true)).toBe('29 December 2025');
		expect(w.numbersName('2026-01-05', 'week', false, true)).toBe('5 January 2026');
		expect(w.numbersName('2026-11-01', 'month', false, false)).toBe('November');
		expect(w.numbersName('2025-11-01', 'month', false, true)).toBe('November 2025');
		// The slot in progress has no year: it is now.
		expect(w.numbersName('2026-11-16', 'week', true, true)).toBe('This week');
	});

	it('says what a slot with nothing in it did not have, by subject', () => {
		expect(w.gapWords('lift', 'week', 'Back squat')).toBe('No back squat this week');
		expect(w.gapWords('lift', 'month', 'Back squat')).toBe('No back squat this month');
		expect(w.gapWords('distance', 'week')).toBe('No run this week');
		expect(w.gapWords('time', 'week')).toBe('No training this week');
		expect(w.gapWords('muay-thai', 'week')).toBe('No class this week');
		expect(w.gapWords('adherence', 'week')).toBe('Nothing planned this week');
		expect(w.gapWords('recovery', 'month')).toBe('No check-in this month');
	});
});

describe('Running’s and Recovery’s Look closer pages’ sentences (v2/15 7.3)', () => {
	describe('best efforts and races', () => {
		const today = '2026-11-18';
		const best = (label: string, day: string) => ({ kind: 'best' as const, label, day });

		it('says when the newest best effort came: this month, last month, or in its month', () => {
			expect(w.effortsStatement(best('5K', '2026-11-07'), today, false, '12w', 12)).toBe(
				'Your fastest 5K came this month'
			);
			expect(w.effortsStatement(best('5K', '2026-10-30'), today, false, '12w', 12)).toBe(
				'Your fastest 5K came last month'
			);
			expect(w.effortsStatement(best('10K', '2026-09-05'), today, false, '12w', 12)).toBe(
				'Your fastest 10K came in September'
			);
			expect(w.effortsStatement(best('Half marathon', '2026-11-02'), today, false, '12w', 12)).toBe(
				'Your fastest half marathon came this month'
			);
		});

		it('counts last month across a new year, and names the year when the period spans two', () => {
			expect(w.effortsStatement(best('5K', '2025-12-28'), '2026-01-06', false, '12w', 12)).toBe(
				'Your fastest 5K came last month'
			);
			expect(w.effortsStatement(best('5K', '2025-09-14'), '2026-01-06', true, '26w', 26)).toBe(
				'Your fastest 5K came in September 2025'
			);
		});

		it('says a race as raced, with the same tails', () => {
			const race = { kind: 'race' as const, label: '10K', day: '2026-11-15' };
			expect(w.effortsStatement(race, today, false, '12w', 12)).toBe('You raced a 10K this month');
			expect(w.effortsStatement({ ...race, day: '2026-10-04' }, today, false, '12w', 12)).toBe(
				'You raced a 10K last month'
			);
			expect(
				w.effortsStatement(
					{ ...race, label: 'Half marathon', day: '2026-08-23' },
					today,
					false,
					'12w',
					12
				)
			).toBe('You raced a half marathon in August');
		});

		it('says there is no best effort over the period’s words, with none', () => {
			expect(w.effortsStatement(null, today, false, '12w', 12)).toBe(
				'No best effort in the last 12 weeks'
			);
			expect(w.effortsStatement(null, today, false, '4w', 4)).toBe(
				'No best effort in the last 4 weeks'
			);
			expect(w.effortsStatement(null, today, false, 'all', 90)).toBe(
				'No best effort in everything you’ve logged'
			);
		});

		it('gives a day this week as its weekday, any other as its date', () => {
			// 2026-11-16 is a Monday; the week in progress has come to Wednesday the 18th.
			expect(w.effortDay('2026-11-16', '2026-11-16', today)).toBe('Monday');
			expect(w.effortDay('2026-11-18', '2026-11-16', today)).toBe('Wednesday');
			expect(w.effortDay('2026-11-07', '2026-11-16', today)).toBe('7 Nov');
			expect(w.effortDay('2026-11-15', '2026-11-16', today)).toBe('15 Nov');
			// A day still to come is its date, this week or not.
			expect(w.effortDay('2026-11-20', '2026-11-16', today)).toBe('20 Nov');
			expect(w.effortDay('2027-03-14', '2026-11-16', today)).toBe('14 Mar');
		});

		it('says a race with no day without a time or a month', () => {
			const race = { kind: 'race' as const, label: '10K', day: null };
			expect(w.effortsStatement(race, today, false, 'all', 90)).toBe('You raced a 10K');
		});
	});

	describe('heart rate', () => {
		const bpm = (n: number) => `${n}${N}bpm`;

		it('says the easy runs’ average, else the first type with one, named in the plural', () => {
			expect(
				w.heartRateStatement(true, [
					{ type: 'Long run', easy: false, bpm: bpm(151) },
					{ type: 'Easy run', easy: true, bpm: bpm(146) }
				])
			).toBe(`Your easy runs average 146${N}bpm`);
			expect(
				w.heartRateStatement(true, [
					{ type: 'Easy run', easy: true, bpm: null },
					{ type: 'Long run', easy: false, bpm: bpm(151) }
				])
			).toBe(`Your long runs average 151${N}bpm`);
			expect(w.heartRateStatement(true, [{ type: 'Intervals', easy: false, bpm: bpm(168) }])).toBe(
				`Your intervals average 168${N}bpm`
			);
		});

		it('says it is not tracked with no heart rate on any run, and that it needs more runs with too few', () => {
			expect(w.heartRateStatement(false, [])).toBe('Heart rate isn’t tracked on your runs yet');
			expect(w.heartRateStatement(true, [{ type: 'Easy run', easy: true, bpm: null }])).toBe(
				'Heart rate needs a few more runs to average'
			);
		});
	});

	describe('pace by run type', () => {
		it('says the first pace that moved, quicker or slower, and that paces hold with none', () => {
			expect(w.pacesStatement({ name: 'Easy pace', better: true })).toBe(
				'Your easy pace is quicker'
			);
			expect(w.pacesStatement({ name: 'Tempo pace', better: false })).toBe(
				'Your tempo pace is slower'
			);
			expect(w.pacesStatement(null)).toBe('Your paces are holding');
		});
	});

	describe('your notes', () => {
		it('counts the check-ins over the period, one in the singular, and says everything at All', () => {
			expect(w.notesStatement(12, '12w', 12)).toBe('12 check-ins in the last 12 weeks');
			expect(w.notesStatement(3, '4w', 4)).toBe('Three check-ins in the last 4 weeks');
			expect(w.notesStatement(1, '12w', 12)).toBe('One check-in in the last 12 weeks');
			expect(w.notesStatement(40, 'all', 60)).toBe('40 check-ins in everything you’ve logged');
			expect(w.notesStatement(2, '12w', null)).toBe('Two check-ins this week');
		});
	});
});
