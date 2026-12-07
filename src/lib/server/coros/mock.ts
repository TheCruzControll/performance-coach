/**
 * The mock COROS gateway: no network, the same answer every time. Sign-in skips COROS (the
 * authorize URL is the callback itself, with a code), tokens are fixed strings, and each tool
 * answers in the text shape scripts/coros-capture.ts captured, with made-up numbers: a fitness
 * overview with a VO2max, last night's sleep and HRV, and two runs and a strength session.
 *
 * Mock data is for development, tests and e2e only; corosConfig never picks it in production
 * unless COROS_MODE=mock is set there on purpose.
 */
import type { CorosGateway } from './gateway.ts';

export const MOCK_CODE = 'mock-code';

/** The mock's day: fixed, so its answers never depend on the clock. */
const DAY = '2026-12-07';

const ANSWERS: Readonly<Record<string, string>> = {
	queryFitnessAssessmentOverview: [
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
	queryTrainingLoadAssessment: [
		'Training Load Assessment — Last 7 days',
		'========================',
		'',
		`${DAY}:`,
		'  Short-term Load: 322',
		'  Long-term Load: 288',
		'  Load Ratio: 1.12',
		'  Comment: Optimal'
	].join('\n'),
	queryRecoveryStatus:
		'Recovery Status\n========================\n\nRecovery: 64%\nLevel: Moderate',
	queryRestingHeartRate: `Resting Heart Rate — Last 7 days\n========================\n\n${DAY}: 55 bpm`,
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
	queryDailyHealthData: `Daily Health Data — Last 7 days | Resting HR: 55 bpm | HRV Baseline: 47 ms\n\n--- ${DAY.replaceAll('-', '')} ---\nSteps: 8120`
};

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
		callTool: async (_token, name) =>
			ANSWERS[name] ?? `No ${name.replace(/^query/, '').toLowerCase()} data found.`
	};
}
