/**
 * What the History list does with its rows in the browser (past-list.ts, spec v2/16 4.1 to 4.4):
 * the groups a page of rows falls into (a group going on across a page, a repeated key kept apart),
 * a row as the plain row PastRows draws, the day on this device's calendar, and the rows of the
 * workouts waiting on this device with their day word and length.
 */
import { describe, expect, it } from 'vitest';
import type { WaitingSummary } from '#lib/client/workout/waiting.ts';
import type { PastListRow } from './history.server.ts';
import { deviceDay, groupRows, listRow, waitingRows } from './past-list.ts';

const row = (id: string, key: string, fields: Partial<PastListRow> = {}): PastListRow => ({
	id,
	group: { key, label: key },
	lead: 'Wed',
	title: 'Full body',
	value: '58 min',
	figure: '3 sets',
	...fields
});

describe('groupRows', () => {
	it('starts a group where the key changes, and keeps the order', () => {
		const groups = groupRows([
			row('a', 'this-week'),
			row('b', 'this-week'),
			row('c', 'last-week'),
			row('d', '2026-10')
		]);
		expect(groups.map((g) => [g.key, g.rows.map((r) => r.id)])).toEqual([
			['this-week', ['a', 'b']],
			['last-week', ['c']],
			['2026-10', ['d']]
		]);
	});

	it('takes the label of its first row, once, across a page that continues it', () => {
		const firstPage = [row('a', '2026-10', { group: { key: '2026-10', label: 'October' } })];
		const olderPage = [row('b', '2026-10', { group: { key: '2026-10', label: 'October' } })];
		const groups = groupRows([...firstPage, ...olderPage]);
		expect(groups).toHaveLength(1);
		expect(groups[0]).toMatchObject({ key: '2026-10', label: 'October' });
		expect(groups[0]!.rows.map((r) => r.id)).toEqual(['a', 'b']);
	});

	it('keeps groups apart that are apart, so a key can repeat: key an each by index', () => {
		const groups = groupRows([row('a', 'this-week'), row('b', 'last-week'), row('c', 'this-week')]);
		expect(groups.map((g) => g.key)).toEqual(['this-week', 'last-week', 'this-week']);
	});

	it('has no group for no rows', () => {
		expect(groupRows([])).toEqual([]);
	});
});

describe('listRow', () => {
	const state = { href: '/progress/workouts/a', current: false, busy: false };

	it('is a link with its day, title and length, and the figure read out only', () => {
		expect(listRow(row('a', 'this-week'), state)).toEqual({
			key: 'a',
			lead: 'Wed',
			name: 'Full body',
			cols: ['58 min'],
			figure: '3 sets',
			href: '/progress/workouts/a',
			current: false,
			busy: false,
			testid: 'workout-row',
			data: { 'sveltekit-reset': 'false' }
		});
	});

	it('has no value column without a length, and no figure without one', () => {
		const bare = listRow(row('a', 'this-week', { value: null, figure: null }), state);
		expect(bare.cols).toEqual([]);
		expect(bare.figure).toBeUndefined();
	});

	it('carries the workout open beside the list and the one loading', () => {
		expect(listRow(row('a', 'x'), { ...state, current: true })).toMatchObject({ current: true });
		expect(listRow(row('a', 'x'), { ...state, busy: true })).toMatchObject({ busy: true });
	});
});

describe('deviceDay', () => {
	it('is the calendar day on the device, with its two digits', () => {
		expect(deviceDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
		expect(deviceDay(new Date(2026, 10, 11, 0, 1))).toBe('2026-11-11');
	});
});

describe('waitingRows', () => {
	// Wednesday 11 November 2026, midday on this device: the week began on Monday the 9th.
	const NOW = new Date(2026, 10, 11, 12, 0);
	const waiting = (
		workoutId: string,
		startedAt: Date,
		durationSeconds: number | null
	): WaitingSummary => ({
		workoutId,
		kind: 'strength',
		title: `Session ${workoutId}`,
		startedAt: startedAt.toISOString(),
		pending: 2,
		durationSeconds
	});

	it('says the day word of the group the day falls in, on this device’s calendar', () => {
		const rows = waitingRows(
			[
				waiting('today', new Date(2026, 10, 11, 7, 30), 3000),
				waiting('monday', new Date(2026, 10, 9, 18, 0), 3000),
				waiting('last-week', new Date(2026, 10, 3, 18, 0), 3000),
				waiting('october', new Date(2026, 9, 28, 18, 0), 3000)
			],
			NOW
		);
		expect(rows.map((r) => r.lead)).toEqual(['Today', 'Mon', 'Tue', 'Wed 28']);
	});

	it('says the length when it is known and leaves the column empty when it is not', () => {
		const rows = waitingRows(
			[waiting('a', NOW, 3720), waiting('b', NOW, null), waiting('c', NOW, 3000)],
			NOW
		);
		expect(rows.map((r) => r.cols)).toEqual([['1 h 02'], [], ['50 min']]);
	});

	it('is not a link and keeps its test id', () => {
		const [only] = waitingRows([waiting('a', NOW, 600)], NOW);
		expect(only).toMatchObject({
			key: 'a',
			name: 'Session a',
			testid: 'workout-waiting'
		});
		expect(only!.href).toBeUndefined();
		expect(only!.figure).toBeUndefined();
	});
});
