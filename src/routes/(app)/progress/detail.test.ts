/**
 * detail.ts (spec v2/15 3, 15.2): which pages exist for which view, their addresses, titles and
 * way back, and the summary /progress sends of a screen.
 */
import { describe, expect, it } from 'vitest';
import { PERIODS } from '#lib/domain/analytics/period-names.ts';
import {
	DETAILS,
	detailBack,
	detailHref,
	detailName,
	detailId,
	detailOf,
	detailTitle,
	periodQuery,
	summaryOf,
	summaryOfHome,
	viewOf
} from './detail.ts';
import { PROGRESS_VIEWS } from './params.ts';
import type { HomeData, ProgressScreen } from './screen.ts';

describe('which pages exist', () => {
	const WITH_HOW = PROGRESS_VIEWS.filter((view) => view !== 'weight');

	it.each(WITH_HOW)('%s has How it’s worked out', (view) => {
		expect(DETAILS[view]).toContain('how');
		expect(detailId(view, 'how')).toBe('how');
	});

	it('gives Body weight no page: its How is drawn on its screen (v2/18), so its address is a 404', () => {
		expect(PROGRESS_VIEWS).toContain('weight');
		expect(DETAILS.weight).toEqual([]);
		expect(detailId('weight', 'how')).toBeNull();
	});

	it('is a 404 for anything else: an unknown detail, another case, an inherited key, a later sub-row’s', () => {
		for (const view of PROGRESS_VIEWS)
			for (const id of [
				'',
				'How',
				'numbers',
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
	});

	it('titles each page by its name, its view and Progress, and the home’s without a view', () => {
		expect(detailName('how')).toBe('How it’s worked out');
		expect(detailTitle('strength', 'how')).toBe('How it’s worked out · Strength · Progress');
		expect(detailTitle('load', 'how')).toBe('How it’s worked out · Training load · Progress');
		expect(detailTitle('overview', 'how')).toBe('How it’s worked out · Progress');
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
});

const how = {
	method: [{ term: 'Up, level or down', text: 'Compared with before.' }],
	figures: [],
	lines: [{ text: 'Last 12 weeks' }],
	twins: []
} satisfies ProgressScreen['how'];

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
	how,
	state: null
} satisfies ProgressScreen;

describe('what /progress sends, and what a page draws', () => {
	it('drops How from a screen and keeps everything else, leaving the screen as it was', () => {
		const summary = summaryOf(screen);
		expect(summary).not.toHaveProperty('how');
		expect(Object.keys(summary).sort()).toEqual(
			Object.keys(screen)
				.filter((key) => key !== 'how')
				.sort()
		);
		// The screen itself is not changed: the detail route draws its How.
		expect(screen.how).toBe(how);
	});

	it('keeps How on a view with no page of its own (Body weight), whose screen draws it', () => {
		const weight = { ...screen, view: 'weight' } satisfies ProgressScreen;
		expect(summaryOf(weight).how).toBe(how);
	});

	it('sends the home as its list and the summary of its screen', () => {
		const home = { list: { period: '12w', rows: [] }, screen } as unknown as HomeData;
		const sent = summaryOfHome(home);
		expect(sent.list).toBe(home.list);
		expect(sent.screen).not.toHaveProperty('how');
	});

	it('hands How’s page its part of the screen', () => {
		expect(detailOf(screen, 'how')).toEqual({ detail: 'how', how });
	});
});
