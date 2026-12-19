import { describe, expect, it } from 'vitest';
import {
	distanceIn,
	parseActivityDetail,
	parseLaps,
	parseSportRecordPage,
	parseSportRecords
} from './activities';
import { isRunSessionType, pickPlannedRun, runTypeFromName } from './match';

/** Captured COROS answers (scripts/coros-capture.ts), numbers and coordinates changed. */
const FIXTURES = import.meta.glob<string>('/tests/fixtures/coros/*.{txt,json}', {
	query: '?raw',
	import: 'default',
	eager: true
});

function fixture(name: string): string {
	const text = FIXTURES[`/tests/fixtures/coros/${name}`];
	if (text === undefined) throw new Error(`No fixture ${name}`);
	return text;
}

describe('parseSportRecords', () => {
	const records = parseSportRecords(fixture('sport-records.txt'));

	it('reads every record, in COROS’s order', () => {
		expect(records.map((r) => r.labelId)).toEqual(['400000000000000001', '400000000000000002']);
	});

	it('reads a run’s totals, its times and the name Runna gave it', () => {
		expect(records[0]).toEqual({
			labelId: '400000000000000001',
			sportType: 100,
			sportName: 'Outdoor Run',
			name: '2.5mi Easy Run',
			startedAt: new Date(1796753003 * 1000),
			endedAt: new Date(1796754572 * 1000),
			durationSeconds: 25 * 60 + 10,
			distanceMetres: 4100,
			avgPaceSecondsPerKm: 368,
			avgHr: 160,
			calories: 350
		});
	});

	it('gives nothing for an empty list, and drops a record with no id or start', () => {
		expect(parseSportRecords(fixture('sport-records.none.txt'))).toEqual([]);
		expect(parseSportRecords('1. Outdoor Run — 2026-12-08\n   Duration: 25:10')).toEqual([]);
		expect(parseSportRecords('')).toEqual([]);
	});
});

describe('parseSportRecordPage', () => {
	const from = '2026-11-08';
	const to = '2026-12-08';
	const answer = fixture('sport-records.txt');
	const parse = (text: string) => parseSportRecordPage(text, from, to, 50);

	it('accepts a complete page and an explicit empty response', () => {
		expect(parse(answer)).toEqual({ records: parseSportRecords(answer), saturated: false });
		expect(
			parseSportRecordPage(fixture('sport-records.none.txt'), '2026-11-07', '2026-12-07', 50)
		).toEqual({ records: [], saturated: false });
	});

	it('rejects an unknown or incomplete shape, duplicate ids, or a different date range', () => {
		expect(parse('unexpected tool response')).toBeNull();
		expect(parse('')).toBeNull();
		expect(parse(answer.replace('2 records', '3 records'))).toBeNull();
		expect(
			parse(answer.replace('LabelId: 400000000000000002', 'Missing id: 400000000000000002'))
		).toBeNull();
		expect(parse(answer.replace('400000000000000002', '400000000000000001'))).toBeNull();
		expect(
			parse(answer.replace('Outdoor Run — 2026-12-06', 'Outdoor Run — 2026-11-01'))
		).toBeNull();
		expect(parseSportRecordPage(answer, '2026-11-09', to, 50)).toBeNull();
	});

	it('marks a full or truncated range for subdivision, not ingestion', () => {
		expect(parse(answer.replace('2 records', '50 records'))).toEqual({
			saturated: true,
			records: []
		});
		expect(parse(answer.replace('2 records', '72 records'))).toEqual({
			saturated: true,
			records: []
		});
	});
});

describe('parseActivityDetail', () => {
	it('reads the totals, the load and COROS’s own labels', () => {
		expect(parseActivityDetail(fixture('activity-detail.txt'))).toEqual({
			durationSeconds: 1510,
			totalSeconds: 1569,
			distanceMetres: 4100,
			avgHr: 160,
			calories: 350,
			trainingLoad: 80,
			focus: 'Tempo',
			effort: 'Moderate'
		});
	});

	it('gives nulls for an answer it cannot read', () => {
		expect(Object.values(parseActivityDetail('nothing here')).every((v) => v === null)).toBe(true);
	});
});

describe('parseLaps', () => {
	it('takes the watch’s splits, in metres and whole seconds', () => {
		expect(parseLaps(fixture('activity-laps.json'))).toEqual([
			{
				index: 1,
				distanceMetres: 1609,
				seconds: 602,
				paceSecondsPerKm: 374,
				avgHr: 150,
				maxHr: 168
			},
			{
				index: 2,
				distanceMetres: 1609,
				seconds: 590,
				paceSecondsPerKm: 367,
				avgHr: 163,
				maxHr: 172
			},
			{ index: 3, distanceMetres: 881, seconds: 318, paceSecondsPerKm: 360, avgHr: 170, maxHr: 176 }
		]);
	});

	it('distinguishes explicitly absent laps from malformed responses', () => {
		expect(parseLaps('No lap data found.')).toEqual([]);
		expect(parseLaps('{"lapGroups":"x"}')).toBeNull();
		expect(parseLaps('{"lapGroups":[]}')).toEqual([]);
		expect(parseLaps('{"lapGroups":[{"laps":[null]}]}')).toBeNull();
		expect(parseLaps('{"lapGroups":[{}]}')).toBeNull();
	});
});

describe('distanceIn', () => {
	it('reads km, miles and metres', () => {
		expect(distanceIn('4.03 km')).toBe(4030);
		expect(distanceIn('2.5 mi')).toBe(4023);
		expect(distanceIn('800 m')).toBe(800);
		expect(distanceIn('far')).toBeNull();
	});
});

describe('matching a run to the plan', () => {
	it('reads the kind of run from Runna’s names', () => {
		expect(runTypeFromName('2.5mi Easy Run')).toBe('easy_run');
		expect(runTypeFromName('4mi Tempo Run')).toBe('tempo_run');
		expect(runTypeFromName('Intervals 6 x 800m')).toBe('interval_run');
		expect(runTypeFromName('10mi Long Run')).toBe('long_run');
		expect(runTypeFromName('Easy Long Run')).toBe('long_run');
		expect(runTypeFromName('Recovery Run')).toBe('recovery_run');
		expect(runTypeFromName('Palo Alto')).toBeNull();
		expect(runTypeFromName(null)).toBeNull();
	});

	it('knows the run session types', () => {
		expect(isRunSessionType('tempo_run')).toBe(true);
		expect(isRunSessionType('strength')).toBe(false);
	});

	it('picks the only open run whatever the name, the hinted one among several, else the first', () => {
		const easy = { id: 'e', sessionType: 'easy_run' as const, orderInDay: 2 };
		const tempo = { id: 't', sessionType: 'tempo_run' as const, orderInDay: 1 };
		expect(pickPlannedRun([], 'Easy Run')).toBeNull();
		expect(pickPlannedRun([tempo], 'Easy Run')).toBe(tempo);
		expect(pickPlannedRun([easy, tempo], '2.5mi Easy Run')).toBe(easy);
		expect(pickPlannedRun([easy, tempo], 'Palo Alto')).toBe(tempo);
	});
});
