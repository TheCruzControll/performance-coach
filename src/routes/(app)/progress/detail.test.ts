/**
 * detail.ts and detail-page.ts (spec v2/15 3, 15.2): which pages exist for which view, their
 * addresses, titles and way back, and the summary /progress sends of a screen.
 */
import { describe, expect, it } from 'vitest';
import { PERIODS } from '#lib/domain/analytics/period-names.ts';
import {
	DETAILS,
	detailHref,
	detailId,
	detailOf,
	periodQuery,
	summaryOf,
	summaryOfHome,
	viewOf
} from './detail.ts';
import { detailBack, detailName, detailTitle } from './detail-page.ts';
import { PROGRESS_VIEWS } from './params.ts';
import type { HomeData, ProgressScreen, Twin } from './screen.ts';

describe('which pages exist', () => {
	const WITH_HOW = PROGRESS_VIEWS.filter((view) => view !== 'weight');

	it.each(WITH_HOW)('%s has How it’s worked out', (view) => {
		expect(DETAILS[view]).toContain('how');
		expect(detailId(view, 'how')).toBe('how');
	});

	it.each(WITH_HOW)('%s has its chart as numbers', (view) => {
		expect(DETAILS[view]).toContain('numbers');
		expect(detailId(view, 'numbers')).toBe('numbers');
	});

	it('gives Body weight no page: its How is drawn on its screen (v2/18), so its address is a 404', () => {
		expect(PROGRESS_VIEWS).toContain('weight');
		expect(DETAILS.weight).toEqual([]);
		expect(detailId('weight', 'how')).toBeNull();
		expect(detailId('weight', 'numbers')).toBeNull();
	});

	it('is a 404 for anything else: an unknown detail, another case, an inherited key, a later sub-row’s', () => {
		for (const view of PROGRESS_VIEWS)
			for (const id of [
				'',
				'How',
				'Numbers',
				'toString',
				'__proto__',
				'constructor',
				'muscle-groups'
			])
				expect(detailId(view, id), `${view}/${id}`).toBeNull();
	});

	it('knows a view by its exact id, with no alias and no default', () => {
		for (const view of PROGRESS_VIEWS) expect(viewOf(view)).toBe(view);
		for (const id of ['general', 'Strength', 'toString', '', 'constructor'])
			expect(viewOf(id), id).toBeNull();
	});
});

describe('addresses, titles and the way back', () => {
	it('writes the period only when it is not 12 weeks', () => {
		expect(periodQuery('12w')).toBe('');
		expect(PERIODS.filter((p) => p !== '12w').map(periodQuery)).toEqual([
			'?period=4w',
			'?period=26w',
			'?period=52w',
			'?period=all'
		]);
		expect(detailHref('strength', 'how', '12w')).toBe('/progress/strength/how');
		expect(detailHref('overview', 'how', '4w')).toBe('/progress/overview/how?period=4w');
		expect(detailHref('muay-thai', 'how', 'all')).toBe('/progress/muay-thai/how?period=all');
		expect(detailHref('strength', 'numbers', '12w')).toBe('/progress/strength/numbers');
		expect(detailHref('overview', 'numbers', '26w')).toBe('/progress/overview/numbers?period=26w');
	});

	it('titles each page by its name, its view and Progress, and the home’s without a view', () => {
		expect(detailName('how')).toBe('How it’s worked out');
		expect(detailTitle('strength', 'how')).toBe('How it’s worked out · Strength · Progress');
		expect(detailTitle('load', 'how')).toBe('How it’s worked out · Training load · Progress');
		expect(detailTitle('overview', 'how')).toBe('How it’s worked out · Progress');
	});

	it('titles the numbers page by its rows, and "As numbers" when the screen has no chart', () => {
		expect(detailName('numbers', 'Week by week')).toBe('Week by week');
		expect(detailName('numbers', 'Month by month')).toBe('Month by month');
		expect(detailName('numbers')).toBe('As numbers');
		expect(detailTitle('strength', 'numbers', 'Week by week')).toBe(
			'Week by week · Strength · Progress'
		);
		expect(detailTitle('overview', 'numbers', 'Month by month')).toBe('Month by month · Progress');
		expect(detailTitle('running', 'numbers')).toBe('As numbers · Running · Progress');
	});

	it('titles a numbers page whose read failed by its view, not as a screen with no chart', () => {
		expect(detailTitle('strength', 'numbers', undefined, true)).toBe('Strength · Progress');
		expect(detailTitle('overview', 'numbers', undefined, true)).toBe('Progress');
		// How keeps its own words, failed or not.
		expect(detailTitle('strength', 'how', undefined, true)).toBe(
			'How it’s worked out · Strength · Progress'
		);
	});

	it('goes back from How to its view over the period, and from the home’s to Progress', () => {
		expect(detailBack('strength', 'how', '12w')).toEqual({
			href: '/progress?view=strength',
			label: 'Strength'
		});
		expect(detailBack('running', 'how', '4w')).toEqual({
			href: '/progress?view=running&period=4w',
			label: 'Running'
		});
		expect(detailBack('overview', 'how', '26w')).toEqual({
			href: '/progress?period=26w',
			label: 'Progress'
		});
		expect(detailBack('overview', 'how', '12w').href).toBe('/progress');
	});

	it('goes back from the numbers to How, over the period, keeping the view’s path', () => {
		expect(detailBack('strength', 'numbers', '12w')).toEqual({
			href: '/progress/strength/how',
			label: 'How it’s worked out'
		});
		expect(detailBack('overview', 'numbers', '4w')).toEqual({
			href: '/progress/overview/how?period=4w',
			label: 'How it’s worked out'
		});
	});
});

const how = {
	method: [{ term: 'Up, level or down', text: 'Compared with before.' }],
	figures: [],
	lines: [{ text: 'Last 12 weeks' }],
	twins: []
} satisfies ProgressScreen['how'];

const numbers = {
	title: 'Week by week',
	lead: 'Your estimated back squat max each week',
	rows: []
} satisfies NonNullable<ProgressScreen['numbers']>;

const screen = {
	view: 'strength',
	stage: 'history',
	label: 'Strength',
	statement: 'Your back squat is up',
	window: null,
	chart: null,
	rows: [],
	wide: false,
	recent: [],
	more: null,
	numbers,
	how,
	state: null
} satisfies ProgressScreen;

describe('what /progress sends, and what a page draws', () => {
	it('drops How and the numbers from a screen and keeps everything else, leaving the screen as it was', () => {
		const summary = summaryOf(screen);
		expect(summary).not.toHaveProperty('how');
		expect(summary).not.toHaveProperty('numbers');
		expect(Object.keys(summary).sort()).toEqual(
			Object.keys(screen)
				.filter((key) => key !== 'how' && key !== 'numbers')
				.sort()
		);
		// The screen itself is not changed: the detail route draws its How.
		expect(screen.how).toBe(how);
	});

	it('keeps How on a view with no page of its own (Body weight), whose screen draws it', () => {
		const weight = { ...screen, view: 'weight' } satisfies ProgressScreen;
		expect(summaryOf(weight).how).toBe(how);
		// Its numbers are none: it has no page for them either.
		expect(summaryOf(weight)).not.toHaveProperty('numbers');
	});

	it('sends the home as its list and the summary of its screen', () => {
		const home = { list: { period: '12w', rows: [] }, screen } as unknown as HomeData;
		const sent = summaryOfHome(home);
		expect(sent.list).toBe(home.list);
		expect(sent.screen).not.toHaveProperty('how');
		expect(sent.screen).not.toHaveProperty('numbers');
	});

	it('hands How’s page its part of the screen, without the chart tables', () => {
		const withTwin = {
			...screen,
			how: { ...how, twins: [{ testid: 'chart-lift' } as unknown as Twin] }
		} satisfies ProgressScreen;
		const part = detailOf(withTwin, 'how');
		expect(part).toEqual({
			detail: 'how',
			how: { method: how.method, figures: [], lines: how.lines }
		});
		expect(JSON.stringify(part)).not.toContain('chart-lift');
	});

	it('hands the numbers’ page its rows and the chart tables, and nothing else of the screen', () => {
		const twins = [{ testid: 'chart-lift' }] as unknown as Twin[];
		const withTwins = { ...screen, how: { ...how, twins } } satisfies ProgressScreen;
		const part = detailOf(withTwins, 'numbers');
		expect(part).toEqual({ detail: 'numbers', numbers, twins });
		expect(JSON.stringify(part)).not.toContain('Compared with before');
		expect(detailOf({ ...screen, numbers: null }, 'numbers')).toEqual({
			detail: 'numbers',
			numbers: null,
			twins: []
		});
	});
});
