/**
 * Weigh-ins' page data (screens/weigh-ins.ts, spec v2/18 6 and 9.2): the weigh-ins grouped by
 * calendar month, newest first, named by weekday and date; the month's label with the year the
 * words' rule gives it; Show older when one exists, its link three months further; the address
 * and the months a query asks for. 2026-11-18 is a Wednesday.
 */
import { describe, expect, it } from 'vitest';
import type { WeighInsList } from '#lib/server/services/weight/read.ts';
import {
	failedWeighIns,
	parseMonths,
	WEIGH_INS_MONTHS,
	weighInsAddress,
	weighInsData
} from './weigh-ins.ts';

const NBSP = '\u00a0';
const TODAY = '2026-11-18';
const list = (
	rows: [number, string, number][],
	over: Partial<WeighInsList> = {}
): WeighInsList => ({
	unit: 'kg',
	today: TODAY,
	from: '2026-09-01',
	rows: rows.map(([id, day, weight]) => ({ id, day, weight })),
	older: false,
	...over
});

describe('the months asked for', () => {
	it('is a whole number from 1 to 120, else three', () => {
		expect(parseMonths(null)).toBe(3);
		expect(parseMonths('6')).toBe(6);
		expect(parseMonths('120')).toBe(120);
		expect(WEIGH_INS_MONTHS).toBe(3);
		for (const bad of ['0', '121', '-3', '2.5', 'abc', '', '1e2', ' 6', '0006x']) {
			expect(parseMonths(bad), bad).toBe(3);
		}
	});

	it('writes the address with the months and the period, each left out at its default', () => {
		expect(weighInsAddress(3, '12w')).toBe('/progress/weight');
		expect(weighInsAddress(6, '12w')).toBe('/progress/weight?months=6');
		expect(weighInsAddress(3, '4w')).toBe('/progress/weight?period=4w');
		expect(weighInsAddress(9, 'all')).toBe('/progress/weight?months=9&period=all');
	});
});

describe('the weigh-ins by month', () => {
	const data = weighInsData(
		list([
			[9, '2026-11-16', 78.4],
			[8, '2026-11-02', 78.9],
			[7, '2026-10-31', 79],
			[6, '2026-09-01', 79.8]
		]),
		3,
		'12w',
		TODAY
	);

	it('groups by calendar month, newest first, labelled by the month', () => {
		expect(data.groups.map((g) => [g.month, g.label, g.rows.length])).toEqual([
			['2026-11', 'November', 2],
			['2026-10', 'October', 1],
			['2026-09', 'September', 1]
		]);
	});

	it('names a row by weekday and date, and says its weight to one decimal', () => {
		expect(data.groups[0]!.rows[0]).toEqual({
			kind: 'entry',
			id: 9,
			day: '2026-11-16',
			weight: 78.4,
			name: 'Monday 16',
			value: `78.4${NBSP}kg`
		});
		expect(data.groups[1]!.rows[0]).toMatchObject({ name: 'Saturday 31', value: `79.0${NBSP}kg` });
	});

	it('keys no two rows alike across the page', () => {
		const ids = data.groups.flatMap((g) => g.rows.map((r) => (r.kind === 'entry' ? r.id : null)));
		expect(new Set(ids).size).toBe(ids.length);
	});

	it('goes back to Body weight, over the period it was left from', () => {
		expect(data.back).toBe('/progress?view=weight');
		expect(weighInsData(list([]), 3, '4w', TODAY).back).toBe('/progress?view=weight&period=4w');
		expect(data).toMatchObject({ failed: false, older: null });
	});

	it('hands the sheets the weigh-ins shown, in the owner’s unit and day', () => {
		expect(data.weight).toMatchObject({
			unit: 'kg',
			today: TODAY,
			range: [25, 350],
			tolerance: 0.5
		});
		expect(data.weight!.recent.map((e) => e.id)).toEqual([9, 8, 7, 6]);
		const lb = weighInsData(list([[1, '2026-11-16', 172]], { unit: 'lb' }), 3, '12w', TODAY);
		expect(lb.weight).toMatchObject({ unit: 'lb', range: [55, 770], tolerance: 1 });
		expect(lb.groups[0]!.rows[0]).toMatchObject({ value: `172.0${NBSP}lb` });
	});
});

describe('a month in another year', () => {
	it('names its year for a month more than 180 days away, and not for one near', () => {
		const data = weighInsData(
			list(
				[
					[3, '2026-01-10', 80],
					[2, '2025-12-20', 81],
					[1, '2025-05-20', 83]
				],
				{ today: '2026-02-01' }
			),
			12,
			'12w',
			'2026-02-01'
		);
		// 1 January 2026 and 1 December 2025 are within 180 days of 1 February (the year is left out);
		// 1 May 2025 is not.
		expect(data.groups.map((g) => g.label)).toEqual(['January', 'December', 'May 2025']);
	});
});

describe('Show older', () => {
	const rows: [number, string, number][] = [[1, '2026-11-16', 78]];

	it('is a quiet link three months further, over the same period', () => {
		expect(weighInsData(list(rows, { older: true }), 3, '12w', TODAY).older).toEqual({
			kind: 'link',
			key: 'older',
			name: 'Show older',
			href: '/progress/weight?months=6',
			quiet: true
		});
		expect(weighInsData(list(rows, { older: true }), 6, '4w', TODAY).older?.href).toBe(
			'/progress/weight?months=9&period=4w'
		);
	});

	it('is none when nothing is older', () => {
		expect(weighInsData(list(rows), 3, '12w', TODAY).older).toBeNull();
	});

	it('stops at the most months a page lists', () => {
		expect(weighInsData(list(rows, { older: true }), 120, '12w', TODAY).older).toBeNull();
		expect(weighInsData(list(rows, { older: true }), 119, '12w', TODAY).older?.href).toBe(
			'/progress/weight?months=120'
		);
	});

	it('stands alone when the months shown hold no weigh-in but an older one exists', () => {
		const data = weighInsData(list([], { older: true }), 3, '12w', TODAY);
		expect(data.groups).toEqual([]);
		expect(data.older).not.toBeNull();
	});
});

describe('a read that failed', () => {
	it('keeps the way back and lists nothing', () => {
		expect(failedWeighIns('26w')).toEqual({
			failed: true,
			back: '/progress?view=weight&period=26w',
			groups: [],
			older: null,
			weight: null
		});
	});
});
