/**
 * The mock COROS gateway: no network, the same answer every time. Sign-in skips COROS (the
 * authorize URL is the callback itself, with a code), tokens are fixed strings, and each tool
 * answers in the text shape scripts/coros-capture.ts captured, with made-up numbers: a fitness
 * overview with a VO2max, last night's sleep and HRV, and two runs.
 *
 * Mock data is for development, tests and e2e only; corosConfig never picks it in production
 * unless COROS_MODE=mock is set there on purpose.
 */
import type { CorosGateway } from './gateway.ts';

export const MOCK_CODE = 'mock-code';

/** The mock's day: fixed, so its answers never depend on the clock. */
const DAY = '2026-12-07';

/** Two runs, named as Runna names them, in the shape COROS's activity list answers in. */
const SPORT_RECORDS = [
	'Sport Records — 2026-11-08 to 2026-12-07 (2 records)',
	'========================',
	'',
	`1. Outdoor Run — ${DAY}`,
	'   Location: 2.5mi Easy Run',
	'   Start Coordinates: 0.000000, 0.000000',
	'   Time Window: startTimestamp=1796650000 | endTimestamp=1796651569',
	'   Duration: 25:10 | Distance: 4.10 km',
	'   Average Pace: 6:08 /km | Avg HR: 160 bpm | Calories: 350 kcal',
	'   LabelId: 400000000000000001 | SportType: 100',
	'',
	'2. Outdoor Run — 2026-12-05',
	'   Location: 4mi Tempo Run',
	'   Start Coordinates: 0.000000, 0.000000',
	'   Time Window: startTimestamp=1796490000 | endTimestamp=1796492100',
	'   Duration: 34:00 | Distance: 6.44 km',
	'   Average Pace: 5:17 /km | Avg HR: 171 bpm | Calories: 520 kcal',
	'   LabelId: 400000000000000002 | SportType: 100'
].join('\n');

const ACTIVITY_DETAIL = [
	'🏃 Outdoor Run Activity Details',
	'========================================',
	'',
	'Workout Time: 25:10',
	'Distance: 4.10 km',
	'Average Heart Rate: 160 bpm',
	'Calories: 350 kcal',
	'Training Load: 80',
	'Training Focus: Tempo',
	'Perceived Effort: Moderate'
].join('\n');

const ACTIVITY_LAPS = JSON.stringify({
	lapGroups: [
		{
			type: 10,
			laps: [
				{ lapIndex: 1, distance: 160934, time: 602.1, avgPace: 374.1, avgHr: 150, maxHr: 168 },
				{ lapIndex: 2, distance: 160934, time: 590.4, avgPace: 366.9, avgHr: 163, maxHr: 172 }
			]
		}
	]
});

const ANSWERS: Readonly<Record<string, string>> = {
	overview: [
		'Fitness Assessment Overview',
		'========================',
		'',
		'VO2max: 51',
		'Running Level: 72.4',
		'Threshold Pace: 4:52 /km',
		'',
		'Race Predictions:',
		'  5K: 21:40',
		'  10K: 45:10',
		'  Half Marathon: 1:39:30',
		'  Marathon: 3:29:05'
	].join('\n'),
	trainingLoad: [
		'Training Load Assessment — Last 7 days',
		'========================',
		'',
		`${DAY}:`,
		'  Short-term Load: 322',
		'  Long-term Load: 288',
		'  Load Ratio: 1.12',
		'  Comment: Optimal'
	].join('\n'),
	recovery: 'Recovery Status\n========================\n\nRecovery: 64%\nLevel: Moderate',
	heartRate: `Resting Heart Rate — Last 7 days\n========================\n\n--- ${DAY} ---\nTest RHR: 55 bpm`,
	querySleepHrv: [
		`Sleep HRV — 2026-12-01 to ${DAY}`,
		'========================',
		'',
		'HRV Assessment — Last 7 days',
		'========================',
		'',
		`${DAY}:`,
		'  HRV Avg: 68 ms'
	].join('\n'),
	querySleepOverview: [
		'Sleep Overview',
		'========================',
		'',
		DAY,
		'Sleep Score: 79',
		'Main Sleep (asleep): 7h 5min'
	].join('\n'),
	queryActivitySummary: ACTIVITY_DETAIL,
	queryActivityLapData: ACTIVITY_LAPS,
	queryDailyHealthData: `Daily Health Data — Last 7 days | Resting HR: 55 bpm | HRV Baseline: 47 ms\n\n--- ${DAY.replaceAll('-', '')} ---\nSteps: 8120`
};

/** Honor the list's inclusive date range and limit so tests exercise real backfill behavior. */
function sportRecords(args: Record<string, unknown>): string {
	const date = (value: unknown) => String(value).replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
	const from = date(args.startDate);
	const to = date(args.endDate);
	const selected = SPORT_RECORDS.split('\n\n')
		.slice(1)
		.filter((record) => {
			const day = /— (\d{4}-\d{2}-\d{2})/.exec(record)?.[1];
			return day !== undefined && day >= from && day <= to;
		})
		.slice(0, Number(args.limit ?? 50));
	if (selected.length === 0) return `No sport records found from ${from} to ${to}.`;
	return [
		`Sport Records — ${from} to ${to} (${selected.length} records)`,
		'========================',
		...selected.map((record, i) => record.replace(/^\d+\./, `${i + 1}.`))
	].join('\n\n');
}

export function createMockGateway(): CorosGateway {
	// Each refresh rotates the refresh token, as COROS's does.
	let refreshes = 0;
	return {
		kind: 'mock',
		register: async () => 'mock-client',
		authorizeUrl: ({ redirectUri, state }) => {
			const url = new URL(redirectUri);
			url.search = new URLSearchParams({ code: MOCK_CODE, state }).toString();
			return url.toString();
		},
		exchangeCode: async ({ now }) => ({
			accessToken: 'mock-access',
			refreshToken: 'mock-refresh-1',
			expiresAt: new Date(now.getTime() + 30 * 86_400_000)
		}),
		refresh: async ({ now }) => ({
			accessToken: 'mock-access',
			refreshToken: `mock-refresh-${++refreshes + 1}`,
			expiresAt: new Date(now.getTime() + 30 * 86_400_000)
		}),
		callTool: async (_token, name, args) => {
			if (name === 'queryEvoLab') return ANSWERS[String(args.section)] ?? '';
			if (name === 'queryDailyHealthData' && args.metrics === 'heartRate')
				return ANSWERS.heartRate!;
			return name === 'querySportRecords'
				? sportRecords(args)
				: (ANSWERS[name] ?? `No ${name.replace(/^query/, '').toLowerCase()} data found.`);
		}
	};
}
