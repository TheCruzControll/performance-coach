/**
 * COROS sport codes (from the MCP's querySportRecords description) as the app groups them. Only
 * `run` is imported into the training log; everything else is kept for the coach to read.
 */
export const COROS_SPORTS = [
	'run',
	'hike',
	'ride',
	'swim',
	'strength',
	'combat',
	'cardio',
	'other'
] as const;
export type CorosSport = (typeof COROS_SPORTS)[number];

/** Outdoor, indoor (treadmill), trail and track runs. Hikes and climbs are not runs. */
export const RUN_CODES: readonly number[] = [100, 101, 102, 103];

const EXACT: ReadonlyMap<number, CorosSport> = new Map([
	...RUN_CODES.map((code): [number, CorosSport] => [code, 'run']),
	[104, 'hike'],
	[105, 'hike'],
	[900, 'hike'],
	[402, 'strength'],
	[9901, 'strength'],
	[906, 'combat'],
	[600, 'combat'],
	[400, 'cardio'],
	[401, 'cardio'],
	[901, 'cardio'],
	[902, 'cardio'],
	[903, 'cardio'],
	[1200, 'cardio']
]);

/** A COROS sport code's group; an unknown code is `other`. */
export function corosSport(code: number): CorosSport {
	const exact = EXACT.get(code);
	if (exact) return exact;
	if (code >= 200 && code < 300) return 'ride';
	if (code >= 300 && code < 400) return 'swim';
	return 'other';
}

/** True for a treadmill run, whose distance comes from the watch's estimate, not GPS. */
export function isIndoorRun(code: number): boolean {
	return code === 101;
}
