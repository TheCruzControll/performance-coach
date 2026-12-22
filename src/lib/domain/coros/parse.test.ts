import { describe, expect, it } from 'vitest';
import { clockIn, durationIn, entries, paceIn, parseSnapshot } from './parse';
import { corosSport, isIndoorRun } from './sports';
import type { SnapshotTexts } from './types';

/** Captured COROS answers (scripts/coros-capture.ts), numbers changed. */
const FIXTURES = import.meta.glob<string>('/tests/fixtures/coros/*.txt', {
	query: '?raw',
	import: 'default',
	eager: true
});

function fixture(name: string): string {
	const text = FIXTURES[`/tests/fixtures/coros/${name}`];
	if (text === undefined) throw new Error(`No fixture ${name}`);
	return text;
}

/** A new watch, captured, with only sleep, HRV, resting HR and threshold pace. */
const NEW_WATCH: SnapshotTexts = {
	fitness: fixture('fitness-overview.threshold-only.txt'),
	trainingLoad: fixture('training-load.none.txt'),
	recovery: fixture('recovery.unknown.txt'),
	restingHr: fixture('resting-hr.txt'),
	sleepHrv: fixture('sleep-hrv.txt'),
	sleep: fixture('sleep-overview.txt'),
	dailyHealth: fixture('daily-health.txt')
};

describe('parseSnapshot on captured output (a new watch)', () => {
	const { fields, warnings } = parseSnapshot(NEW_WATCH);

	it('reads what COROS has', () => {
		expect(fields).toMatchObject({
			thresholdPaceSecondsPerKm: 292,
			restingHr: 55,
			hrvMs: 68,
			hrvBaselineMs: 47,
			sleepScore: 79,
			sleepSeconds: 7 * 3600 + 5 * 60,
			sleepOn: '2026-12-07'
		});
	});

	it('leaves what COROS has not estimated null, never 0', () => {
		expect(fields).toMatchObject({
			vo2max: null,
			runningLevel: null,
			racePredictions: {},
			recoveryPct: null,
			recoveryLevel: null,
			trainingLoad: null
		});
	});

	it('recognises every line', () => {
		expect(warnings).toEqual([]);
	});
});

describe('parseSnapshot on fuller answers', () => {
	const { fields, warnings } = parseSnapshot({
		fitness: fixture('fitness-overview.full.txt'),
		recovery: fixture('recovery.txt'),
		trainingLoad: fixture('training-load.values.txt')
	});

	it('reads VO2max, level, threshold and race predictions', () => {
		expect(fields).toMatchObject({
			vo2max: 51,
			runningLevel: 72,
			thresholdPaceSecondsPerKm: 292,
			thresholdHr: 171,
			racePredictions: {
				'5k': 21 * 60 + 40,
				'10k': 45 * 60 + 10,
				half_marathon: 3600 + 39 * 60 + 30,
				marathon: 3 * 3600 + 29 * 60 + 5
			}
		});
	});

	it('reads recovery and the newest day of training load', () => {
		expect(fields).toMatchObject({
			recoveryPct: 88,
			recoveryLevel: 'Fresh',
			hoursToFullRecovery: 14,
			trainingLoad: {
				on: '2026-12-08',
				shortTerm: 322,
				longTerm: 288,
				ratio: 1.12,
				comment: 'Optimized'
			}
		});
		expect(warnings).toEqual([]);
	});
});

describe('parseSnapshot on a new watch’s training load', () => {
	it('keeps COROS’s zeros and drops its "Unknown" comment', () => {
		const { fields, warnings } = parseSnapshot({
			trainingLoad: fixture('training-load.new-watch.txt')
		});
		expect(fields.trainingLoad).toEqual({
			on: '2026-12-08',
			shortTerm: 0,
			longTerm: 0,
			ratio: null,
			comment: null
		});
		expect(warnings).toEqual([]);
	});
});

describe('parseSnapshot when things go wrong', () => {
	it('gives nulls with no tool answers', () => {
		const { fields, warnings } = parseSnapshot({});
		expect(Object.values(fields).filter((v) => v !== null)).toEqual([{}]);
		expect(warnings).toEqual([]);
	});

	it('warns on a line it does not know, and keeps the rest', () => {
		const mangled =
			'Fitness Assessment Overview\n===\n\nVO2 Max: 49\nAerobic Power Index: 812\nThreshold Pace: banana';
		const { fields, warnings } = parseSnapshot({ fitness: mangled });
		expect(fields.vo2max).toBe(49);
		expect(fields.thresholdPaceSecondsPerKm).toBeNull();
		expect(warnings).toEqual(['fitness: aerobic power index: 812']);
	});

	it('never throws on noise', () => {
		for (const noise of ['', ':', '\n\n|||', 'Recovery: %', '2026-13-45:\n  HRV Avg: x ms']) {
			expect(() =>
				parseSnapshot({ fitness: noise, recovery: noise, sleepHrv: noise, sleep: noise })
			).not.toThrow();
		}
	});
});

describe('reading values', () => {
	it('reads the latest daily Test RHR, falling back to the current baseline', () => {
		const dailyHealth =
			'Daily Health Data — Last 7 days | Resting HR (current): 53 bpm | HRV Baseline: 42 ms';
		const restingHr = '--- 20261206 ---\nTest RHR: 52 bpm\n--- 20261207 ---\nTest RHR: No data';
		expect(parseSnapshot({ dailyHealth, restingHr }).fields.restingHr).toBe(52);
		expect(parseSnapshot({ dailyHealth }).fields.restingHr).toBe(53);
	});

	it('splits a header on |', () => {
		expect(entries('Daily — Last 7 | Resting HR: 52 bpm | HRV Baseline: 42 ms')).toEqual([
			{ on: null, key: 'resting hr', value: '52 bpm' },
			{ on: null, key: 'hrv baseline', value: '42 ms' }
		]);
	});

	it('dates entries by the heading above them', () => {
		expect(entries('--- 20261207 ---\nSteps: 10')).toEqual([
			{ on: '2026-12-07', key: 'steps', value: '10' }
		]);
	});

	it('reads paces, clocks and durations', () => {
		expect(paceIn('4:45 /km')).toBe(285);
		expect(paceIn('8:00 /mi')).toBe(298);
		expect(clockIn('1:39:30')).toBe(5970);
		expect(clockIn('21:40')).toBe(1300);
		expect(durationIn('6h 50min')).toBe(24600);
		expect(durationIn('40 min')).toBe(2400);
		expect(durationIn('no data')).toBeNull();
	});
});

describe('sport codes', () => {
	it('groups runs, and only runs', () => {
		expect([100, 101, 102, 103].map(corosSport)).toEqual(['run', 'run', 'run', 'run']);
		expect(corosSport(104)).toBe('hike');
		expect(corosSport(402)).toBe('strength');
		expect(corosSport(906)).toBe('combat');
		expect(corosSport(201)).toBe('ride');
		expect(corosSport(301)).toBe('swim');
		expect(corosSport(424242)).toBe('other');
		expect(isIndoorRun(101)).toBe(true);
	});
});
