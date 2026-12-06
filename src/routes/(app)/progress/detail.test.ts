/**
 * detail.ts and detail-page.ts (spec v2/15 3, 15.2): which pages exist for which view, their
 * addresses, titles and way back, and the summary /progress sends of a screen.
 */
import { describe, expect, it } from 'vitest';
import { PERIODS } from '#lib/domain/analytics/period-names.ts';
import {
	DETAILS,
	closerDetail,
	detailHref,
	detailId,
	detailOf,
	periodQuery,
	summaryOf,
	summaryOfHome,
	viewOf
} from './detail.ts';
import { cameFromBack, closerEmpty, detailBack, detailName, detailTitle } from './detail-page.ts';
import { PROGRESS_VIEWS, type ProgressView } from './params.ts';
import type { Closer, HomeData, LiftsPage, ProgressScreen, Twin } from './screen.ts';
import { row } from './screens/parts.ts';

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

	/** Each view's Look closer pages (v2/15c): the detail is the closer's key, All lifts' is `lifts`. */
	const CLOSERS = {
		strength: ['muscle-groups', 'volume', 'effort', 'records', 'lifts'],
		running: ['efforts', 'heart-rate', 'paces'],
		recovery: ['notes']
	} as const;

	it.each(Object.entries(CLOSERS))(
		'%s has a page for each of its Look closer rows',
		(view, ids) => {
			for (const id of ids) expect(detailId(view as ProgressView, id), `${view}/${id}`).toBe(id);
		}
	);

	it('gives a Look closer page to its own view only: another view’s is a 404', () => {
		const all = Object.values(CLOSERS).flat();
		for (const view of PROGRESS_VIEWS)
			for (const id of all)
				if (!(CLOSERS as Record<string, readonly string[]>)[view]?.includes(id))
					expect(detailId(view, id), `${view}/${id}`).toBeNull();
	});

	it('opens a Look closer row’s page by its key, and All lifts’ by `lifts`', () => {
		expect(closerDetail('volume')).toBe('volume');
		expect(closerDetail('heart-rate')).toBe('heart-rate');
		expect(closerDetail('all-lifts')).toBe('lifts');
	});

	it('is a 404 for anything else: an unknown detail, another case, an inherited key', () => {
		for (const view of PROGRESS_VIEWS)
			for (const id of ['', 'How', 'Numbers', 'Volume', 'toString', '__proto__', 'constructor'])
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

	it('names a Look closer page by its row’s title, and All lifts’ by Lifts, in every state', () => {
		const names = {
			'muscle-groups': 'Muscle groups',
			volume: 'Weekly volume',
			effort: 'Effort',
			records: 'New records',
			lifts: 'Lifts',
			efforts: 'Best efforts and races',
			'heart-rate': 'Heart rate',
			paces: 'Pace by run type',
			notes: 'Your notes'
		} as const;
		for (const [detail, name] of Object.entries(names)) {
			expect(detailName(detail as keyof typeof names)).toBe(name);
			// Failed or not, the title says the same as the h1 does (the page's name).
			expect(detailTitle('strength', detail as keyof typeof names)).toBe(
				`${name} · Strength · Progress`
			);
			expect(detailTitle('strength', detail as keyof typeof names, undefined, true)).toBe(
				`${name} · Strength · Progress`
			);
		}
		expect(detailTitle('running', 'efforts')).toBe('Best efforts and races · Running · Progress');
		expect(detailTitle('recovery', 'notes')).toBe('Your notes · Recovery · Progress');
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

	it('goes back from a Look closer page to its view, over the period', () => {
		expect(detailBack('strength', 'volume', '12w')).toEqual({
			href: '/progress?view=strength',
			label: 'Strength'
		});
		expect(detailBack('running', 'paces', 'all')).toEqual({
			href: '/progress?view=running&period=all',
			label: 'Running'
		});
	});

	it('says an absent Look closer page in the view’s state words, else that there is nothing for the period', () => {
		const state = {
			statement: 'Your first week of lifting is under way',
			lead: 'Here it is.',
			rows: []
		};
		expect(closerEmpty('12w', state)).toBe(state);
		expect(closerEmpty('12w', null)).toEqual({
			statement: 'Nothing to show here for the last 12 weeks',
			lead: 'It shows here once there is something to read.',
			rows: []
		});
		expect(closerEmpty('4w', null).statement).toBe('Nothing to show here for the last 4 weeks');
		expect(closerEmpty('52w', null).statement).toBe('Nothing to show here for the last 12 months');
		expect(closerEmpty('all', null).statement).toBe('Nothing to show here for everything');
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

const closer = (over: Partial<Closer> & Pick<Closer, 'key' | 'title'>): Closer => ({
	answer: null,
	statement: over.title,
	heading: null,
	rows: [],
	lines: [],
	links: [],
	twins: [],
	...over
});

const closers = [
	closer({
		key: 'volume',
		title: 'Weekly volume',
		answer: '58 hard sets',
		testid: 'strength-volume',
		statement: 'You do 58 hard sets a week now, more than before',
		lines: [{ text: 'A line of its own' }]
	}),
	closer({ key: 'all-lifts', title: 'All lifts', statement: 'Lifts' })
];

describe('the way back as the browser’s Back', () => {
	const from = (path: string) => new URL(path, 'https://coach.example.test');

	it('is Back when the entry before is the address the link goes to', () => {
		const back = detailBack('strength', 'volume', '12w').href;
		expect(cameFromBack(from('/progress?view=strength'), back)).toBe(true);
		const four = detailBack('strength', 'volume', '4w').href;
		expect(cameFromBack(from('/progress?view=strength&period=4w'), four)).toBe(true);
		// The order of the query and an explicit default period do not make another address.
		expect(cameFromBack(from('/progress?period=4w&view=strength'), four)).toBe(true);
		expect(cameFromBack(from('/progress?view=strength&period=12w'), back)).toBe(true);
	});

	it('is Back from the home to its How, and from the numbers to How', () => {
		expect(cameFromBack(from('/progress'), detailBack('overview', 'how', '12w').href)).toBe(true);
		const how = detailBack('running', 'numbers', '26w').href;
		expect(cameFromBack(from('/progress/running/how?period=26w'), how)).toBe(true);
	});

	it('is a link for any other entry: another view, period, page or a query with more in it', () => {
		const back = detailBack('strength', 'volume', '12w').href;
		expect(cameFromBack(from('/progress?view=running'), back)).toBe(false);
		expect(cameFromBack(from('/progress?view=strength&period=4w'), back)).toBe(false);
		expect(cameFromBack(from('/progress/strength/volume'), back)).toBe(false);
		expect(cameFromBack(from('/progress?view=strength&tool=period'), back)).toBe(false);
		expect(cameFromBack(from('/today'), back)).toBe(false);
		// Its own page, another period: a period switch is not a way back.
		expect(cameFromBack(from('/progress/strength/volume?period=4w'), back)).toBe(false);
	});
});

describe('what /progress sends, and what a page draws', () => {
	it('drops How and the numbers from a screen and keeps everything else, leaving the screen as it was', () => {
		const summary = summaryOf(screen, '12w');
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
		expect(summaryOf(weight, '12w').how).toBe(how);
		// Its numbers are none: it has no page for them either.
		expect(summaryOf(weight, '12w')).not.toHaveProperty('numbers');
	});

	it('sends a Look closer as its row, a link to its page over the period, and no body', () => {
		const withClosers = { ...screen, more: { closers } } satisfies ProgressScreen;
		expect(summaryOf(withClosers, '12w').more).toEqual({
			closers: [
				{
					key: 'volume',
					title: 'Weekly volume',
					answer: '58 hard sets',
					href: '/progress/strength/volume'
				},
				{ key: 'all-lifts', title: 'All lifts', answer: null, href: '/progress/strength/lifts' }
			]
		});
		expect(summaryOf(withClosers, '4w').more!.closers.map((c) => c.href)).toEqual([
			'/progress/strength/volume?period=4w',
			'/progress/strength/lifts?period=4w'
		]);
		const sent = JSON.stringify(summaryOf(withClosers, '12w'));
		for (const body of ['strength-volume', 'A line of its own', 'You do 58'])
			expect(sent, body).not.toContain(body);
		expect(summaryOf({ ...screen, more: null }, '12w').more).toBeNull();
	});

	it('sends the home as its list and the summary of its screen, over the list’s period', () => {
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

	it('hands a Look closer’s page that closer alone, All lifts’ by `lifts`, and the view’s state words', () => {
		const withClosers = { ...screen, more: { closers } } satisfies ProgressScreen;
		const part = detailOf(withClosers, 'volume');
		expect(part).toEqual({ detail: 'volume', closer: closers[0], state: null });
		expect(JSON.stringify(part)).not.toContain('Compared with before');
	});

	it('hands All lifts’ page the lifts it was read with, or none when the read did not ask', () => {
		const lifts = { kind: 'lifts', rows: [], lookBack: null } satisfies LiftsPage;
		expect(detailOf({ ...screen, lifts }, 'lifts')).toEqual({ detail: 'lifts', lifts });
		expect(detailOf(screen, 'lifts')).toEqual({ detail: 'lifts', lifts: null });
		// Nothing of the screen but the lifts goes with it.
		expect(JSON.stringify(detailOf({ ...screen, lifts }, 'lifts'))).not.toContain('Compared');
	});

	it('does not send the lifts to /progress: only their page asks for them', () => {
		const lifts = { kind: 'lifts', rows: [], lookBack: null } satisfies LiftsPage;
		const withLifts = { ...screen, lifts } satisfies ProgressScreen;
		expect(summaryOf(withLifts, '12w')).not.toHaveProperty('lifts');
		expect(withLifts.lifts).toBe(lifts);
	});

	it('hands a page the view has no closer for in this period no closer, with the view’s state', () => {
		const state = {
			kind: 'first_week',
			statement: 'Your first week of lifting is under way',
			lead: 'Here is the week so far.',
			rows: [row({ key: 'sessions-so-far', name: 'Sessions so far', value: '2', dataValue: 2 })],
			longer: null,
			testid: 'strength-intro'
		} satisfies NonNullable<ProgressScreen['state']>;
		const inState = { ...screen, more: { closers: [closers[0]!] }, state } satisfies ProgressScreen;
		expect(detailOf(inState, 'records')).toEqual({
			detail: 'records',
			closer: null,
			// The rows the lead points at go with it: the page draws them under it.
			state: { statement: state.statement, lead: state.lead, rows: state.rows }
		});
		expect(detailOf({ ...screen, more: null }, 'muscle-groups')).toEqual({
			detail: 'muscle-groups',
			closer: null,
			state: null
		});
	});
});
