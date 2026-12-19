/**
 * Which planned session a COROS run completes (plan/coros-fitness-sync.md, S5). Pure: the caller
 * supplies the day's planned runs that nothing has completed yet.
 *
 * A run's name is Runna's when the workout came from Runna ("2.5mi Easy Run", "4mi Tempo Run"),
 * so the name says what kind of run it was. It is a hint, never proof: with one open planned run
 * that day, the run completes it whatever it is called.
 */
import type { SessionType } from '../training/vocabulary.ts';

export const RUN_SESSION_TYPES = [
	'easy_run',
	'long_run',
	'tempo_run',
	'interval_run',
	'recovery_run'
] as const satisfies readonly SessionType[];
export type RunSessionType = (typeof RUN_SESSION_TYPES)[number];

export function isRunSessionType(type: SessionType): type is RunSessionType {
	return (RUN_SESSION_TYPES as readonly SessionType[]).includes(type);
}

/** Checked in order: "Easy Long Run" is a long run, "Tempo Intervals" is intervals. */
const NAME_HINTS: ReadonlyArray<[RegExp, RunSessionType]> = [
	[/\b(intervals?|repeats?|reps|track|fartlek|strides|\d+\s*x\s*\d+)/i, 'interval_run'],
	[/\b(tempo|threshold|progression)\b/i, 'tempo_run'],
	[/\blong\b/i, 'long_run'],
	[/\b(recovery|shake\s*out)\b/i, 'recovery_run'],
	[/\beasy\b/i, 'easy_run']
];

/** The kind of run a name suggests; null when it suggests none. */
export function runTypeFromName(name: string | null): RunSessionType | null {
	if (!name) return null;
	return NAME_HINTS.find(([pattern]) => pattern.test(name))?.[1] ?? null;
}

export interface OpenPlannedRun {
	id: string;
	sessionType: SessionType;
	orderInDay: number;
}

/**
 * The planned run this activity completes: the only open one; among several, the one of the kind
 * the name suggests; else the first in the day's order. Null with none open.
 */
export function pickPlannedRun<T extends OpenPlannedRun>(
	open: readonly T[],
	name: string | null
): T | null {
	if (open.length <= 1) return open[0] ?? null;
	const ordered = [...open].sort((a, b) => a.orderInDay - b.orderInDay);
	const hinted = runTypeFromName(name);
	return ordered.find((session) => session.sessionType === hinted) ?? ordered[0]!;
}
