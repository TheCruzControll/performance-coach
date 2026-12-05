/**
 * e2e/time-travel.ts: the JSON half of travel(), which moves a journey's stored world back in
 * time, the one statement that moves a row's JSON columns, the columns it refuses to leave
 * behind, and the databases it refuses before connecting. tests/integration/e2e-time-travel.test.ts
 * runs the shift on real Postgres.
 */
import pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
	jsonRowUpdate,
	shiftJson,
	shiftString,
	travel,
	unmovedColumns,
	type Column
} from '../e2e/time-travel.ts';

const column = (table_name: string, column_name: string, data_type: string, udt_name = '') =>
	({ table_name, column_name, data_type, udt_name }) satisfies Column;

describe('unmovedColumns', () => {
	it('names an owner column of a time type the shift does not move', () => {
		expect(
			unmovedColumns([
				column('workouts', 'logged_at', 'timestamp without time zone', 'timestamp'),
				column('workouts', 'rest', 'interval', 'interval'),
				column('programs', 'span', 'daterange', 'daterange'),
				column('programs', 'spans', 'datemultirange', 'datemultirange'),
				column('schedules', 'days_off', 'ARRAY', '_date'),
				column('schedules', 'seen_at', 'ARRAY', '_timestamptz')
			])
		).toEqual([
			'workouts.logged_at (timestamp without time zone)',
			'workouts.rest (interval)',
			'programs.span (daterange)',
			'programs.spans (datemultirange)',
			'schedules.days_off (_date)',
			'schedules.seen_at (_timestamptz)'
		]);
	});

	it('passes the types it moves or reads, other arrays, and tables on the real clock', () => {
		expect(
			unmovedColumns([
				column('workouts', 'performed_on', 'date', 'date'),
				column('workouts', 'started_at', 'timestamp with time zone', 'timestamptz'),
				column('weekly_reviews', 'snapshot', 'jsonb', 'jsonb'),
				column('training_goals', 'disciplines', 'ARRAY', '_text'),
				column('program_blocks', 'goal_refs', 'ARRAY', '_uuid'),
				column('auth_sessions', 'expires', 'timestamp without time zone', 'timestamp'),
				column('app_errors', 'window', 'interval', 'interval')
			])
		).toEqual([]);
	});
});

describe('shiftString', () => {
	it('moves a date, and a timestamp in UTC or at an offset, by whole days, keeping its form', () => {
		expect(shiftString('2026-12-07', 7)).toBe('2026-11-30');
		expect(shiftString('2026-03-02', 7)).toBe('2026-02-23');
		expect(shiftString('2026-12-04T23:47:16.123Z', 14)).toBe('2026-11-20T23:47:16.123Z');
		expect(shiftString('2026-12-04T23:47:16.123+00:00', 7)).toBe('2026-11-27T23:47:16.123+00:00');
		expect(shiftString('2026-01-02T08:00-0500', 7)).toBe('2025-12-26T08:00-0500');
	});

	it('leaves anything else alone: a time with no zone, a date inside words, a number', () => {
		expect(shiftString('2026-12-04T10:00:00', 7)).toBeNull();
		expect(shiftString('Week of 2026-12-07', 7)).toBeNull();
		expect(shiftString('w-2026-12-07', 7)).toBeNull();
		expect(shiftString('82.4', 7)).toBeNull();
	});
});

describe('shiftJson', () => {
	it('moves every date in a nested value, keys included, and counts them', () => {
		const snapshot = {
			week: '2026-12-07',
			days: { '2026-12-07': 1, '2026-12-08': 2 },
			sets: [{ at: '2026-12-07T18:30:00.000Z', reps: 5, note: 'easy' }],
			version: 3,
			done: null
		};
		expect(shiftJson(snapshot, 7)).toEqual({
			value: {
				week: '2026-11-30',
				days: { '2026-11-30': 1, '2026-12-01': 2 },
				sets: [{ at: '2026-11-30T18:30:00.000Z', reps: 5, note: 'easy' }],
				version: 3,
				done: null
			},
			count: 4
		});
	});

	it('counts nothing in a value with no dates, and returns it as it was', () => {
		const plain = { label: 'Back squat', loads: [100, 102.5], ok: true };
		expect(shiftJson(plain, 7)).toEqual({ value: plain, count: 0 });
	});
});

describe('jsonRowUpdate', () => {
	const columns = [
		{ column_name: 'snapshot', data_type: 'jsonb' },
		{ column_name: 'payload', data_type: 'json' },
		{ column_name: 'evidence', data_type: 'jsonb' }
	];

	it('moves every JSON column of a row that holds a date in one statement, by the row’s ctid', () => {
		const row = {
			ctid: '(0,7)',
			snapshot: { week: '2026-12-07' },
			payload: { from: '2026-12-14', days: ['2026-12-15'] },
			evidence: { note: 'no date' }
		};
		expect(jsonRowUpdate('"public"."reviews"', columns, row, 7)).toEqual({
			text: 'update "public"."reviews" set "snapshot" = $1::jsonb, "payload" = $2::json where ctid = $3::tid',
			values: [
				JSON.stringify({ week: '2026-11-30' }),
				JSON.stringify({ from: '2026-12-07', days: ['2026-12-08'] }),
				'(0,7)'
			],
			count: 3
		});
	});

	it('has nothing to do for a row whose JSON holds no date, or none at all', () => {
		const row = { ctid: '(0,1)', snapshot: { label: 'Back squat' }, payload: null };
		expect(jsonRowUpdate('"public"."reviews"', columns, row, 7)).toBeNull();
	});
});

describe('travel', () => {
	afterEach(() => {
		vi.unstubAllEnvs();
		vi.restoreAllMocks();
	});

	it.each([
		[
			'a remote database named like the e2e one',
			['postgres://', 'u', ':p@', 'ep-cool-name-123.us-west-2.aws.neon.tech/coach_e2e'].join(''),
			/on host "ep-cool-name-123\.us-west-2\.aws\.neon\.tech", not this machine/
		],
		[
			'a local URL whose host parameter is remote',
			'postgres://localhost/coach_e2e?host=ep-x.neon.tech',
			/on host "ep-x\.neon\.tech"/
		],
		['a local database that is not disposable', 'postgres://localhost/coach_dev', /not disposable/]
	])('refuses %s before opening any connection', async (_, url, reason) => {
		vi.stubEnv('E2E_DATABASE_URL', url);
		vi.stubEnv('PGHOST', '');
		const connect = vi
			.spyOn(pg.Client.prototype, 'connect')
			.mockRejectedValue(new Error('a connection was attempted'));
		await expect(travel(7)).rejects.toThrow(reason);
		expect(connect).not.toHaveBeenCalled();
	});
});
