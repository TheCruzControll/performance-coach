import { describe, expect, it } from 'vitest';
import { PERIODS } from '#lib/domain/analytics/periods.ts';
import {
	offlineLine,
	parseView,
	PERIOD_WORDS,
	periodName,
	progressParams,
	progressQuery,
	progressTitle,
	PROGRESS_VIEWS,
	VIEW_LABEL
} from './params.ts';

const params = (query: string) => progressParams(new URLSearchParams(query));

describe('progressParams', () => {
	it('opens on the overview over 12 weeks', () => {
		expect(params('')).toEqual({ view: 'overview', period: '12w' });
	});

	it.each(PERIODS)('reads ?period=%s', (period) => {
		expect(params(`period=${period}`)).toEqual({ view: 'overview', period });
	});

	it.each(PROGRESS_VIEWS)('reads ?view=%s', (view) => {
		expect(params(`view=${view}&period=4w`)).toEqual({ view, period: '4w' });
	});

	it.each([
		['a misspelt period', 'period=12', { period: '12w' }],
		['another case', 'period=4W&view=Overview', { period: '12w', view: 'overview' }],
		['an empty value', 'period=&view=', { period: '12w', view: 'overview' }],
		['an unknown view', 'view=strengthh&period=26w', { period: '26w', view: 'overview' }],
		['an inherited key', 'view=toString&period=constructor', { period: '12w', view: 'overview' }],
		['padding', 'period=%204w', { period: '12w' }]
	])('refuses %s and gives the default', (_name, query, expected) => {
		expect(params(query)).toMatchObject(expected);
	});

	it('takes the first of a repeated parameter', () => {
		expect(params('period=4w&period=52w')).toEqual({ view: 'overview', period: '4w' });
	});

	it('names the four views General became, each by its own id (v2/14f), and Body weight (v2/18c)', () => {
		expect(PROGRESS_VIEWS).toEqual([
			'overview',
			'strength',
			'running',
			'muay-thai',
			'load',
			'consistency',
			'recovery',
			'weight'
		]);
		expect(VIEW_LABEL).toEqual({
			overview: 'Overview',
			strength: 'Strength',
			running: 'Running',
			'muay-thai': 'Muay Thai',
			load: 'Training load',
			consistency: 'Consistency',
			recovery: 'Recovery',
			weight: 'Body weight'
		});
	});

	it('opens Consistency for the old General id, as the coach links it, and keeps its period', () => {
		expect(params('view=general')).toEqual({ view: 'consistency', period: '12w' });
		expect(params('view=general&period=26w')).toEqual({ view: 'consistency', period: '26w' });
		expect(parseView('general')).toBe('consistency');
	});

	it.each([
		['another case of the old id', 'view=General'],
		['an inherited key of the alias table', 'view=hasOwnProperty'],
		['an alias that is no id', 'view=muay_thai']
	])('refuses %s and gives the overview', (_name, query) => {
		expect(params(query)).toEqual({ view: 'overview', period: '12w' });
	});

	it('refuses anything but a string', () => {
		expect(parseView(null)).toBe('overview');
		expect(parseView(undefined)).toBe('overview');
	});
});

describe('progressQuery', () => {
	it('leaves the defaults out', () => {
		expect(progressQuery({ view: 'overview', period: '12w' })).toBe('');
	});

	it('names a period other than the default, and reads back the same', () => {
		for (const period of PERIODS) {
			const query = progressQuery({ view: 'overview', period });
			expect(params(query.slice(1))).toEqual({ view: 'overview', period });
		}
		expect(progressQuery({ view: 'overview', period: 'all' })).toBe('?period=all');
	});

	it.each(PROGRESS_VIEWS.filter((view) => view !== 'overview'))(
		'writes ?view=%s by its own id, never General’s, and reads back the same',
		(view) => {
			expect(progressQuery({ view, period: '12w' })).toBe(`?view=${view}`);
			expect(progressQuery({ view, period: '4w' })).toBe(`?view=${view}&period=4w`);
			expect(params(progressQuery({ view, period: '4w' }).slice(1))).toEqual({
				view,
				period: '4w'
			});
		}
	);

	it('writes the old General id as Consistency’s', () => {
		expect(progressQuery(params('view=general&period=4w'))).toBe('?view=consistency&period=4w');
	});
});

describe('periodName', () => {
	const name = (period: (typeof PERIODS)[number]) => {
		const { before, drawn, after } = periodName(period);
		return before + drawn + after;
	};

	it.each([
		['4w', 'Last ', '4 weeks', 'Last 4 weeks'],
		['12w', 'Last ', '12 weeks', 'Last 12 weeks'],
		['26w', 'Last ', '6 months', 'Last 6 months'],
		['all', '', 'Everything', 'Everything']
	] as const)('names %s by its period line', (period, before, drawn, line) => {
		expect(periodName(period)).toEqual({ before, drawn, after: '' });
		expect(name(period)).toBe(line);
		expect(PERIOD_WORDS[period].line).toBe(line);
	});

	it('names A year by its drawn word first, the line after it, since the line does not hold it', () => {
		expect(periodName('52w')).toEqual({
			before: '',
			drawn: 'A year',
			after: ', the last 12 months'
		});
	});

	it.each(PERIODS)('draws the sheet’s word for %s, inside its name', (period) => {
		expect(periodName(period).drawn).toBe(PERIOD_WORDS[period].sheet);
		expect(name(period)).toContain(PERIOD_WORDS[period].sheet);
	});
});

describe('offlineLine', () => {
	it.each([
		['4w', 'Offline. Showing the last 4 weeks as loaded'],
		['12w', 'Offline. Showing the last 12 weeks as loaded'],
		['26w', 'Offline. Showing the last 6 months as loaded'],
		['52w', 'Offline. Showing the last 12 months as loaded'],
		['all', 'Offline. Showing everything as loaded']
	] as const)('says what %s still shows', (period, line) => {
		expect(offlineLine(period)).toBe(line);
	});
});

describe('progressTitle', () => {
	it('names the view before Progress, so a view picked from the list has a title of its own', () => {
		expect(progressTitle('overview')).toBe('Progress');
		expect(progressTitle('strength')).toBe('Strength · Progress');
		expect(progressTitle('load')).toBe('Training load · Progress');
		expect(progressTitle('weight')).toBe('Body weight · Progress');
		const titles = PROGRESS_VIEWS.map(progressTitle);
		expect(new Set(titles).size, 'one title each').toBe(PROGRESS_VIEWS.length);
	});
});
