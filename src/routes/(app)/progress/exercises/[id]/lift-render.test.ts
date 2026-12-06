/**
 * One lift's page as the server renders it (+page.svelte, LiftMain, RecordsPage, SessionsPage, spec
 * v2/15 9, 10, 12): each of the five states of the main screen (ready, new, thin, empty and
 * no_estimate) with what it draws and leaves out, each sub-screen, the failed read, and every
 * screen's document title next to its h1. The object is built by hand, so a render that throws (a
 * repeated key, a prop a component does not get) fails in the unit run rather than in CI's browser.
 */
import { render } from 'svelte/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LineChartData } from '#lib/ui/charts/line-model.ts';
import type { FigureRow } from '../../screen.ts';
import type { LiftRecords, LiftScreen, LiftSessions } from './lift-screen.ts';
import HowPage from '../../HowPage.svelte';
import NumbersPage from '../../NumbersPage.svelte';
import LiftMain from './LiftMain.svelte';
import RecordsPage from './RecordsPage.svelte';
import SessionsPage from './SessionsPage.svelte';

const route = vi.hoisted(() => ({
	href: 'https://coach.example.test/progress/exercises/squat-id'
}));
vi.mock('$app/state', () => ({
	page: {
		get url() {
			return new URL(route.href);
		},
		params: { id: 'squat-id' }
	},
	navigating: { to: null }
}));
vi.mock('$app/navigation', () => ({
	beforeNavigate: () => {},
	invalidateAll: async () => {},
	replaceState: () => {}
}));

const { default: LiftPage } = await import('./+page.svelte');

const row = (over: Partial<FigureRow> & Pick<FigureRow, 'key' | 'name'>): FigureRow => ({
	value: null,
	change: null,
	label: over.name,
	href: null,
	dataValue: null,
	...over
});

const chartData: LineChartData = {
	title: 'Back squat · estimated 1RM',
	unit: 'kg',
	plain: true,
	slots: [
		{ tick: '5 Oct', label: 'Week of 5 Oct' },
		{ tick: '12 Oct', label: 'Week of 12 Oct' }
	],
	series: [
		{
			key: 'e1rm',
			label: 'Estimated 1RM',
			token: '--chart-strength',
			points: [
				{ value: 95, text: '95', kind: 'estimated' },
				{ value: 102.5, text: '102.5', kind: 'estimated' }
			]
		}
	]
};

const RECORDS: LiftRecords = {
	kind: 'some',
	lead: 'Your heaviest back squat by reps',
	repMaxes: [
		row({
			key: 'rep-max-1',
			testid: 'rep-max',
			name: '1 rep',
			value: '112.5 kg',
			change: '2 Nov',
			label: '1 rep, 112.5 kg, 2 Nov',
			dataValue: 112.5,
			data: { reps: '1' },
			strong: true
		}),
		row({
			key: 'rep-max-5',
			testid: 'rep-max',
			name: '5 reps',
			value: '102.5 kg',
			change: 'Monday',
			label: '5 reps, 102.5 kg, Monday',
			dataValue: 102.5,
			data: { reps: '5' }
		})
	],
	broken: [
		row({
			key: 'pr-1',
			testid: 'pr-e1rm',
			name: 'Mon 16 Nov',
			value: 'Estimated max 110 kg, was 107.5',
			valueTone: 'note',
			label: 'Mon 16 Nov, Estimated max 110 kg, was 107.5, estimated',
			dataValue: 110
		}),
		row({
			key: 'pr-2',
			testid: 'pr-volume',
			name: 'Mon 16 Nov',
			value: 'Session volume 2,450 kg, was 2,300',
			valueTone: 'note',
			label: 'Mon 16 Nov, Session volume 2,450 kg, was 2,300',
			dataValue: 2450
		})
	]
};

const SESSIONS: LiftSessions = {
	kind: 'some',
	lead: 'Your last two back squat sessions',
	rows: [
		{
			id: '9b1f0c52-4d6e-4a57-8f0e-7c2a3d5e6f10',
			title: 'Mon 16 Nov',
			on: '2026-11-16',
			summary: '4 sets · best 102.5 kg × 5'
		},
		// Two sessions on one day: the rows are not keyed by their day.
		{
			id: '1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f',
			title: 'Mon 16 Nov',
			on: '2026-11-16',
			summary: '3 sets · best 100 kg × 5'
		}
	]
};

const rows = [
	row({ key: 'best-set', testid: 'best-set', name: 'Best set', value: '102.5 kg × 5' }),
	row({
		key: 'e1rm',
		testid: 'exercise-e1rm',
		name: 'Estimated max',
		value: '115 kg',
		dataValue: 115
	}),
	row({ key: 'last-lifted', testid: 'last-lifted', name: 'Last lifted', value: 'Wed 18 Nov' })
];

/** What every state shares: the sub-screens (How, the numbers, the records and the sessions). */
const behind = {
	id: 'squat-id',
	name: 'Back squat',
	how: {
		method: [{ term: 'Estimated max', text: 'Worked out from your best set each week.' }],
		figures: [row({ key: 'e1rm', testid: 'figure-e1rm', name: 'Estimated max', value: '115 kg' })],
		lines: [{ text: 'Squat · Quads · Glutes', testid: 'exercise-tags' }],
		twins: []
	},
	numbers: {
		title: 'Week by week' as const,
		lead: 'Your best back squat set each week',
		rows: [
			row({
				key: 'week-2026-11-16',
				testid: 'top-set',
				name: 'This week',
				value: '102.5 kg × 5',
				strong: true
			}),
			row({
				key: 'week-2026-11-09',
				testid: 'top-set',
				name: '9 November',
				value: 'No back squat this week',
				valueTone: 'quiet'
			})
		],
		twin: {
			testid: 'chart-e1rm',
			title: 'Back squat · estimated 1RM',
			label: 'Back squat · estimated 1RM, as numbers',
			table: {
				caption: 'Back squat · estimated 1RM',
				columns: [{ label: 'Week' }, { label: 'Estimated 1RM (kg)' }],
				rows: [{ label: '5 Oct', values: ['95'] }]
			} as never
		}
	},
	records: RECORDS,
	sessions: SESSIONS
};

const ready: LiftScreen = {
	...behind,
	state: 'ready',
	statement: 'Your back squat is up 7.5 kg and still climbing',
	lead: null,
	longer: null,
	chart: {
		body: 'line',
		title: 'Back squat, estimated max',
		summary: 'Worked out from your best set each week.',
		from: '95 kg in September',
		to: '102.5 kg now',
		data: chartData
	},
	rows
};
const waiting: LiftScreen = {
	...behind,
	state: 'new',
	statement: 'Four more weeks and your split squat has a trend',
	lead: 'I wait for six weeks of a lift before I say which way it is going. So far you have two.',
	longer: null,
	chart: null,
	rows: [rows[0]!, rows[2]!]
};
const thin: LiftScreen = {
	...behind,
	state: 'thin',
	statement: 'Your back squat is up over the last 12 weeks',
	lead: null,
	longer: null,
	chart: null,
	rows
};
const empty: LiftScreen = {
	...behind,
	state: 'empty',
	statement: 'No back squat in the last 12 weeks',
	lead: 'Your earlier sessions are still here.',
	longer: { label: 'Look back over 6 months', period: '26w' },
	chart: null,
	rows: [rows[0]!, rows[2]!]
};
const noEstimate: LiftScreen = {
	...behind,
	name: 'Pull-up',
	state: 'no_estimate',
	statement: 'No estimate for the pull-up: it’s done without a load',
	lead: null,
	longer: null,
	chart: null,
	rows: [rows[0]!, rows[2]!]
};

const main = (lift: LiftScreen, over: { records?: boolean; sessions?: boolean } = {}) =>
	render(LiftMain, {
		props: {
			lift,
			recordsHref: over.records === false ? null : '/progress/exercises/squat-id?show=records',
			sessionsHref: over.sessions ? '/progress/exercises/squat-id?show=sessions' : null,
			longerHref: lift.state === 'empty' ? '/progress/exercises/squat-id?period=26w' : null,
			howHref: '/progress/exercises/squat-id?show=how'
		}
	}).body;

const count = (body: string, pattern: RegExp) => body.match(pattern)?.length ?? 0;

describe('the main screen, in each of its five states', () => {
	it('ready: the sentence, the chart with its ends, the rows, All records and How, under one hidden h1', () => {
		const body = main(ready);
		expect(body).toContain('data-state="ready"');
		expect(count(body, /<h1\b/g)).toBe(1);
		expect(body).toMatch(/<h1 class="visually-hidden" tabindex="-1">Back squat<\/h1>/);
		expect(body).toMatch(
			/<h2[^>]*data-testid="progress-statement"[^>]*>Your back squat is up 7\.5 kg and still climbing<\/h2>/
		);
		expect(body).toContain('data-testid="progress-chart"');
		expect(body).toContain('95 kg in September');
		expect(body).toContain('102.5 kg now');
		expect(body).toContain('data-testid="lift-rows"');
		expect(body).toContain('data-testid="exercise-e1rm"');
		expect(body).toContain('data-testid="all-records"');
		expect(body).toMatch(/href="\/progress\/exercises\/squat-id\?show=records"/);
		expect(body).toMatch(/data-testid="how-worked-out"/);
		// No wait line, no way back: those are other states'.
		expect(body).not.toContain('data-testid="lift-lead"');
		expect(body).not.toContain('data-testid="look-back-longer"');
	});

	it('new: the wait under the sentence, no chart, the rows it has, All records and How', () => {
		const body = main(waiting);
		expect(body).toContain('data-state="new"');
		expect(body).toContain('Four more weeks and your split squat has a trend');
		expect(body).toMatch(
			/<p class="lead[^"]*"[^>]*data-testid="lift-lead"[^>]*>I wait for six weeks of a lift before I say which way it is going\. So far you have two\.<\/p>/
		);
		expect(body).not.toContain('data-testid="progress-chart"');
		expect(body).toContain('data-testid="best-set"');
		expect(body).toContain('data-testid="last-lifted"');
		expect(body).not.toContain('data-testid="exercise-e1rm"');
		expect(body).toContain('data-testid="all-records"');
		expect(body).toContain('data-testid="how-worked-out"');
	});

	it('thin: the verdict’s sentence alone, with no chart, no wait line and no way back', () => {
		const body = main(thin);
		expect(body).toContain('data-state="thin"');
		expect(body).toContain('Your back squat is up over the last 12 weeks');
		expect(body).not.toContain('data-testid="progress-chart"');
		expect(body).not.toContain('data-testid="lift-lead"');
		expect(body).not.toContain('data-testid="look-back-longer"');
		expect(body).toContain('data-testid="exercise-e1rm"');
	});

	it('empty: what is still there under the sentence, and a row to look back over a longer period', () => {
		const body = main(empty);
		expect(body).toContain('data-state="empty"');
		expect(body).toContain('No back squat in the last 12 weeks');
		expect(body).toContain('Your earlier sessions are still here.');
		expect(body).toMatch(
			/<a[^>]*href="\/progress\/exercises\/squat-id\?period=26w"[^>]*data-testid="look-back-longer"|<a[^>]*data-testid="look-back-longer"[^>]*href="\/progress\/exercises\/squat-id\?period=26w"/
		);
		expect(body).toContain('Look back over 6 months');
		expect(body).not.toContain('data-testid="progress-chart"');
	});

	it('no_estimate: why there is none, with its rows and records, and nothing to wait for or draw', () => {
		const body = main(noEstimate);
		expect(body).toContain('data-state="no_estimate"');
		expect(body).toContain('No estimate for the pull-up: it’s done without a load');
		expect(body).not.toContain('data-testid="progress-chart"');
		expect(body).not.toContain('data-testid="lift-lead"');
		expect(body).not.toContain('data-testid="exercise-e1rm"');
		expect(body).toContain('data-testid="best-set"');
		expect(body).toContain('data-testid="all-records"');
	});

	it('leaves All records out for a lift with no record to open', () => {
		expect(main(ready, { records: false })).not.toContain('data-testid="all-records"');
	});

	it('puts the way to the sessions on a lift with no record, in the place of All records', () => {
		const body = main(ready, { records: false, sessions: true });
		expect(body).not.toContain('data-testid="all-records"');
		expect(body).toContain('Sessions with this lift');
		expect(body).toContain('href="/progress/exercises/squat-id?show=sessions"');
		expect(count(body, /data-testid="lift-sessions"/g)).toBe(1);
		// It is the list's row: it comes where All records does, before How it's worked out.
		expect(body.indexOf('data-testid="lift-sessions"')).toBeLessThan(
			body.indexOf('data-testid="how-worked-out"')
		);
	});

	it('does not offer the sessions beside All records: a lift with a record reaches them through it', () => {
		expect(main(ready)).not.toContain('data-testid="lift-sessions"');
	});

	it('draws a desk’s name over the sentence, hidden from a screen reader, and keeps the rows’ order', () => {
		const body = main(ready);
		expect(body).toMatch(/<span class="label[^"]*" aria-hidden="true">Back squat<\/span>/);
		const order = [
			'<h1',
			'class="label',
			'data-testid="progress-statement"',
			'data-testid="progress-chart"',
			'data-testid="lift-rows"',
			'data-testid="all-records"',
			'data-testid="how-worked-out"'
		].map((needle) => body.indexOf(needle));
		expect(order.every((at, i) => at >= 0 && (i === 0 || at > order[i - 1]!))).toBe(true);
	});
});

describe('Records', () => {
	const page = (records: LiftRecords) =>
		render(RecordsPage, {
			props: { records, sessionsHref: '/progress/exercises/squat-id?show=sessions' }
		}).body;

	it('titles the page, leads with what it lists, then the rep maxes, the records broken and Sessions', () => {
		const body = page(RECORDS);
		expect(count(body, /<h1\b/g)).toBe(1);
		expect(body).toMatch(/<h1[^>]*data-testid="records-title"[^>]*>Records<\/h1>/);
		expect(body).toContain('Your heaviest back squat by reps');
		expect(body).toContain('data-testid="rep-maxes"');
		expect(count(body, /data-testid="rep-max"/g)).toBe(2);
		expect(body).toContain('Records broken');
		expect(body).toContain('data-testid="pr-e1rm"');
		expect(body).toContain('data-testid="pr-volume"');
		expect(body).toContain('data-testid="lift-sessions"');
		expect(body).toContain('href="/progress/exercises/squat-id?show=sessions"');
		expect(body).not.toContain('data-testid="records-none"');
	});

	it('leaves out an empty list and its label, and says one line where there is no record', () => {
		const first = page({ ...RECORDS, broken: [] });
		expect(first).not.toContain('Records broken');
		expect(first).toContain('data-testid="rep-maxes"');
		const bodyweight = page({ ...RECORDS, repMaxes: [] });
		expect(bodyweight).not.toContain('data-testid="rep-maxes"');
		expect(bodyweight).toContain('Records broken');
		const none = page({
			kind: 'none',
			lead: 'Your heaviest back squat by reps',
			line: 'No record set yet. Each one shows here with its date.'
		});
		expect(none).toContain('No record set yet. Each one shows here with its date.');
		expect(none).not.toContain('data-testid="rep-maxes"');
		expect(none).not.toContain('Records broken');
		// The sessions are still one tap away.
		expect(none).toContain('data-testid="lift-sessions"');
	});
});

describe('Sessions', () => {
	const page = (sessions: LiftSessions) => render(SessionsPage, { props: { sessions } }).body;

	it('lists each session with its day and what was done, each linking its workout by its client id', () => {
		const body = page(SESSIONS);
		expect(count(body, /<h1\b/g)).toBe(1);
		expect(body).toMatch(/<h1[^>]*data-testid="sessions-title"[^>]*>Sessions<\/h1>/);
		expect(body).toContain('Your last two back squat sessions');
		expect(count(body, /data-testid="recent-session"/g)).toBe(2);
		expect(body).toContain('href="/progress/workouts/9b1f0c52-4d6e-4a57-8f0e-7c2a3d5e6f10"');
		expect(body).toContain('href="/progress/workouts/1c2d3e4f-5a6b-4c7d-8e9f-0a1b2c3d4e5f"');
		expect(body).toContain('4 sets · best 102.5 kg × 5');
	});

	it('says one line when there is none', () => {
		const body = page({ kind: 'none', line: 'No session with this lift yet.' });
		expect(body).toContain('No session with this lift yet.');
		expect(body).not.toContain('data-testid="recent-session"');
		expect(count(body, /<h1\b/g)).toBe(1);
	});
});

describe('How it’s worked out and Week by week, drawn from the lift', () => {
	it('says the lift’s method and figures, with the way to the numbers', () => {
		const body = render(HowPage, {
			props: { how: ready.how, numbersHref: '/progress/exercises/squat-id?show=numbers' }
		}).body;
		expect(body).toContain('data-testid="how-page"');
		expect(body).toContain('data-testid="figure-e1rm"');
		expect(body).toContain('data-testid="see-numbers"');
		expect(count(body, /<h1\b/g)).toBe(1);
	});

	it('lists each week, the estimate’s table twin under them', () => {
		const body = render(NumbersPage, {
			props: { numbers: ready.numbers, twins: ready.numbers.twin ? [ready.numbers.twin] : [] }
		}).body;
		expect(body).toContain('data-testid="numbers-page"');
		expect(body).toContain('data-testid="chart-e1rm"');
		expect(count(body, /data-testid="top-set"/g)).toBe(2);
		expect(count(body, /<h1\b/g)).toBe(1);
	});
});

/** The whole page at `search`, as the server renders it: its title, and its body. */
function pageAt(search: string, data: object) {
	route.href = `https://coach.example.test/progress/exercises/squat-id${search}`;
	const { body, head } = render(LiftPage, { props: { data } as never });
	return { body, head, title: /<title>([^<]*)<\/title>/.exec(head)?.[1] };
}

const lifted = { failed: false, period: '12w' } as const;

describe('the page, its frame and its titles', () => {
	beforeEach(() => {
		route.href = 'https://coach.example.test/progress/exercises/squat-id';
	});

	it('is titled by the lift on the main screen, with the way back to Strength and the period line', () => {
		const { body, title } = pageAt('', { ...lifted, lift: ready });
		expect(title).toBe('Back squat · Progress · Performance Coach');
		expect(body).toContain('data-testid="exercise-detail"');
		expect(body).toContain('data-state="ready"');
		expect(body).toMatch(/data-testid="progress-back"[^>]*>[^]*Strength/);
		expect(body).toContain('data-testid="progress-period"');
		expect(body).toContain('data-testid="period-content"');
	});

	it('opens each sub-screen at ?show=, titled by it, as a busy line until its code arrives', () => {
		// The server never renders a sub-screen (its code is split from the page, as the period
		// sheet's is): a direct arrival is titled, framed and busy, and the screen itself is drawn in
		// the browser (the Records, Sessions, How and Week by week describes here and in their own
		// tests render each one; progress-exercise.serial.e2e.ts opens them).
		const at = (show: string) => pageAt(`?show=${show}`, { ...lifted, lift: ready });
		for (const show of ['records', 'sessions', 'how', 'numbers']) {
			const { body } = at(show);
			expect(body, show).toContain(`data-show="${show}"`);
			expect(body, show).toContain('data-testid="screen-loading"');
			expect(body, show).toMatch(/data-testid="screen-loading"[^>]*>[^]*Loading…/);
			expect(body, show).not.toContain('data-testid="lift-main"');
			expect(body, show).not.toContain('screen-failed');
		}

		const records = at('records');
		expect(records.title).toBe('Records · Back squat · Progress · Performance Coach');
		// All-time: no period line, and the way back is the lift.
		expect(records.body).not.toContain('data-testid="progress-period"');
		expect(records.body).toMatch(/data-testid="progress-back"[^>]*>[^]*Back squat/);

		const sessions = at('sessions');
		expect(sessions.title).toBe('Sessions · Back squat · Progress · Performance Coach');
		expect(sessions.body).not.toContain('data-testid="progress-period"');
		expect(sessions.body).toMatch(/data-testid="progress-back"[^>]*>[^]*Records/);

		const how = at('how');
		expect(how.title).toBe('How it’s worked out · Back squat · Progress · Performance Coach');
		expect(how.body).toContain('data-testid="progress-period"');

		const numbers = at('numbers');
		expect(numbers.title).toBe('Week by week · Back squat · Progress · Performance Coach');
		expect(numbers.body).toContain('data-testid="progress-period"');
		expect(numbers.body).toMatch(/data-testid="progress-back"[^>]*>[^]*How it’s worked out/);
	});

	it('reaches a lift’s sessions from its main screen only when it has no record to open', () => {
		const withRecord = pageAt('', { ...lifted, lift: ready });
		expect(withRecord.body).toContain('data-testid="all-records"');
		expect(withRecord.body).not.toContain('data-testid="lift-sessions"');

		const noRecord: LiftScreen = {
			...ready,
			records: { kind: 'none', lead: 'Your heaviest back squat by reps', line: 'No record yet.' }
		};
		const without = pageAt('', { ...lifted, lift: noRecord });
		expect(without.body).not.toContain('data-testid="all-records"');
		expect(without.body).toContain('data-testid="lift-sessions"');
		expect(without.body).toContain('href="/progress/exercises/squat-id?show=sessions"');

		// With no session either there is nothing to open.
		const nothing: LiftScreen = {
			...noRecord,
			sessions: { kind: 'none', line: 'No session yet.' }
		};
		const bare = pageAt('', { ...lifted, lift: nothing });
		expect(bare.body).not.toContain('data-testid="lift-sessions"');
		expect(bare.body).not.toContain('data-testid="all-records"');
	});

	it('takes an unknown ?show= for the main screen', () => {
		const { body, title } = pageAt('?show=everything', { ...lifted, lift: ready });
		expect(title).toBe('Back squat · Progress · Performance Coach');
		expect(body).toContain('data-testid="lift-main"');
	});

	it('goes back to All lifts from a lift opened from it, and keeps that through the sub-screens', () => {
		const main = pageAt('?from=lifts', { ...lifted, lift: ready });
		expect(main.body).toMatch(/href="\/progress\/strength\/lifts"[^>]*data-testid="progress-back"/);
		expect(main.body).toContain('href="/progress/exercises/squat-id?from=lifts&amp;show=how"');
		// The period links without JavaScript keep it, and the screen they are on.
		const how = pageAt('?from=lifts&show=how', { ...lifted, lift: ready });
		expect(how.body).toContain('href="?from=lifts&amp;show=how&amp;period=4w"');
	});

	it('says a failed read in one block, titled and headed as an Exercise whatever it was asked for', () => {
		for (const search of ['', '?show=records', '?show=how']) {
			const { body, title } = pageAt(search, { failed: true, period: '12w' });
			expect(title, search).toBe('Exercise · Progress · Performance Coach');
			expect(body).toContain('data-state="failed"');
			expect(body).toContain('data-testid="exercise-failed"');
			expect(body).toMatch(/<h1 class="visually-hidden">Exercise<\/h1>/);
			expect(count(body, /<h1\b/g)).toBe(1);
			// It replaced a Notice, which was an alert: the words are announced when it appears.
			expect(body).toMatch(/role="alert"[^>]*>[^]*This lift didn’t load[^]*Your training is safe/);
			expect(body).toContain('This lift didn’t load');
			expect(body).toContain('Your training is safe. Try again in a moment.');
			expect(body).toContain('data-testid="progress-retry"');
			// The top line keeps its way back and the period.
			expect(body).toContain('data-testid="progress-back"');
			expect(body).toContain('data-testid="progress-period"');
		}
	});

	it('draws every state’s page without throwing, one h1 each', () => {
		for (const lift of [ready, waiting, thin, empty, noEstimate]) {
			const { body, title } = pageAt('', { ...lifted, lift });
			expect(body, lift.state).toContain(`data-state="${lift.state}"`);
			expect(title).toBe(`${lift.name} · Progress · Performance Coach`);
			expect(count(body, /<h1\b/g), lift.state).toBe(1);
		}
	});
});
