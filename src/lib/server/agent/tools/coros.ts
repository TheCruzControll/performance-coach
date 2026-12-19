/**
 * The coach's COROS reads (plan/coros-fitness-sync.md, S6). get_coros_activities, at the end of
 * this file, lists what the owner did, every sport, with one activity's laps on request.
 *
 * get_coros_fitness gives the newest
 * snapshot the daily sync stored (services/coros/facts.ts): VO2max, running level, threshold
 * pace and heart rate, race predictions, recovery, training load, last night's sleep, HRV and
 * resting heart rate, and an 8-week trend of VO2max, resting HR and HRV.
 *
 * Every value is COROS's own estimate, so it is a fact with a `coros` source (dated by the
 * snapshot's day), never a metric: no code here computes it. COROS's training-load comment and
 * recovery level are COROS's words, passed as untrusted text. A null is a figure COROS has not
 * estimated (a new watch has no VO2max yet): say so, never a zero.
 */
import * as z from 'zod/mini';
import type { IsoDate } from '../../../domain/calendar.ts';
import { localDay } from '../../../domain/dates.ts';
import { COROS_SPORTS } from '../../../domain/coros/sports.ts';
import type { CorosLap } from '../../../domain/coros/types.ts';
import type { SourceRef } from '../../../domain/coach/sources.ts';
import { COROS_RACES } from '../../../domain/coros/types.ts';
import type { ResolvedCoachDeps } from '../../services/coach/shared.ts';
import {
	ACTIVITY_DAYS_MAX,
	getCorosFacts,
	listCorosActivities
} from '../../services/coros/facts.ts';
import type { ToolContext } from './context.ts';
import { defineTool, type CoachTool } from './define.ts';
import {
	fact,
	factSchema,
	PAGE_MAX,
	sourceRefSchema,
	untrusted,
	untrustedSchema
} from './output.ts';

type Ctx = ToolContext<ResolvedCoachDeps>;

const day = z.iso.date();
const num = z.nullable(factSchema(z.number()));
const words = z.nullable(untrustedSchema);

const output = z.union([
	z.object({ status: z.literal('not_connected') }),
	z.object({ status: z.literal('insufficient_data') }),
	z.object({
		status: z.literal('ok'),
		/** The day the newest snapshot was taken; `stale` when it is over two days old. */
		takenOn: day,
		stale: z.boolean(),
		source: sourceRefSchema,
		fitness: z.object({
			vo2max: num,
			runningLevel: num,
			/** Seconds per km; `thresholdPace` says it as m:ss /km. */
			thresholdPaceSecondsPerKm: num,
			thresholdPace: z.nullable(z.string()),
			thresholdHr: num,
			racePredictions: z.array(
				z.object({ race: z.enum(COROS_RACES), seconds: z.number(), time: z.string() })
			)
		}),
		recovery: z.object({ percent: num, level: words, hoursToFull: num }),
		trainingLoad: z.nullable(
			z.object({ on: z.nullable(day), shortTerm: num, longTerm: num, ratio: num, comment: words })
		),
		lastNight: z.object({
			on: z.nullable(day),
			sleepScore: num,
			sleepMinutes: num,
			hrvMs: num,
			hrvBaselineMs: num,
			restingHr: num
		}),
		/** Oldest first; one row per synced day. */
		trend: z.array(
			z.object({
				on: day,
				vo2max: z.nullable(z.number()),
				restingHr: z.nullable(z.number()),
				hrvMs: z.nullable(z.number())
			})
		)
	})
]);

/** COROS's own words, passed as untrusted text. */
const w = (text: string | null) => (text ? untrusted(text, 80) : null);

/** 292 → "4:52"; 5970 → "1:39:30". */
function clock(seconds: number): string {
	const h = Math.floor(seconds / 3600);
	const m = Math.floor((seconds % 3600) / 60);
	const s = String(seconds % 60).padStart(2, '0');
	return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

const getCorosFitnessTool = defineTool({
	name: 'get_coros_fitness',
	description:
		"The owner's fitness as their COROS watch estimates it, from the newest daily sync: VO2max, running level, threshold pace (seconds per km, and as m:ss /km) and threshold heart rate, race predictions (5k, 10k, half marathon, marathon, as h:mm:ss), recovery (percent, COROS's level and hours to full recovery), COROS's training load (short-term, long-term, their ratio and COROS's comment), last night's sleep score and minutes asleep, sleep HRV against its baseline, and resting heart rate, plus an 8-week trend of VO2max, resting HR and HRV. Every value is COROS's estimate, a fact with a coros source: cite it, and say it is COROS's figure, never your own calculation. A null is a figure COROS has not estimated yet (a new watch needs some runs before it estimates VO2max or race times): say so, never a zero, and never estimate one yourself. When stale is true the newest sync is over two days old: say the day it is from. status not_connected means COROS is not connected (Profile → COROS connects it); insufficient_data means connected but not synced yet.",
	input: z.object({}),
	output,
	run: async (_input, ctx: Ctx) => {
		const facts = await getCorosFacts(ctx.ownerId, ctx.today as IsoDate, { db: ctx.deps.db });
		if (facts.status !== 'ok') return { status: facts.status };
		const s = facts.latest;
		const source: SourceRef = {
			type: 'coros',
			id: s.takenOn,
			label: `COROS ${s.takenOn}`,
			date: s.takenOn
		};
		const f = (value: number | null) => (value === null ? null : fact(Number(value), source));
		const load = s.trainingLoad;
		return {
			status: 'ok' as const,
			takenOn: s.takenOn,
			stale: facts.stale,
			source,
			fitness: {
				vo2max: f(s.vo2max),
				runningLevel: f(s.runningLevel),
				thresholdPaceSecondsPerKm: f(s.thresholdPaceSecondsPerKm),
				thresholdPace:
					s.thresholdPaceSecondsPerKm === null ? null : `${clock(s.thresholdPaceSecondsPerKm)} /km`,
				thresholdHr: f(s.thresholdHr),
				racePredictions: COROS_RACES.flatMap((race) => {
					const seconds = s.racePredictions[race];
					return seconds ? [{ race, seconds, time: clock(seconds) }] : [];
				})
			},
			recovery: {
				percent: f(s.recoveryPct),
				level: w(s.recoveryLevel),
				hoursToFull: f(s.hoursToFullRecovery)
			},
			trainingLoad: load && {
				on: load.on,
				shortTerm: f(load.shortTerm),
				longTerm: f(load.longTerm),
				ratio: f(load.ratio),
				comment: w(load.comment)
			},
			lastNight: {
				on: s.sleepOn,
				sleepScore: f(s.sleepScore),
				sleepMinutes: f(s.sleepSeconds === null ? null : Math.round(s.sleepSeconds / 60)),
				hrvMs: f(s.hrvMs),
				hrvBaselineMs: f(s.hrvBaselineMs),
				restingHr: f(s.restingHr)
			},
			trend: facts.trend.map((t) => ({
				on: t.takenOn,
				vo2max: t.vo2max,
				restingHr: t.restingHr,
				hrvMs: t.hrvMs
			}))
		};
	}
});

// ---- get_coros_activities --------------------------------------------------------------

const DEFAULT_DAYS = 14;
const whole = z.nullable(z.number());

const lapSchema = z.object({
	index: z.number(),
	distanceMetres: whole,
	seconds: whole,
	pace: z.nullable(z.string()),
	avgHr: whole,
	maxHr: whole
});

const activitySchema = z.object({
	/** The training-log workout when the run was imported; else the COROS sync of that day. */
	source: sourceRefSchema,
	labelId: z.string(),
	sport: z.enum(COROS_SPORTS),
	/** COROS's name for it; a workout sent from Runna carries Runna's name. */
	name: words,
	startedOn: day,
	startedAt: z.iso.datetime(),
	distanceKm: whole,
	distanceMiles: whole,
	durationSeconds: whole,
	duration: z.nullable(z.string()),
	/** Average pace as m:ss per km and per mile. */
	pacePerKm: z.nullable(z.string()),
	pacePerMile: z.nullable(z.string()),
	avgHr: whole,
	maxHr: whole,
	trainingLoad: whole,
	/** COROS's own labels for the session (its training focus, the effort it recorded). */
	corosLabels: words,
	inTrainingLog: z.boolean(),
	laps: z.optional(z.array(lapSchema))
});

const activitiesOutput = z.object({
	days: z.number(),
	activities: z.array(activitySchema).check(z.maxLength(PAGE_MAX)),
	/** True when the period holds more than the newest PAGE_MAX: ask for fewer days. */
	more: z.boolean()
});

const round = (value: number, places: number) => Number(value.toFixed(places));
const paceOf = (secondsPerKm: number | null, per: number) =>
	secondsPerKm === null ? null : clock(Math.round(secondsPerKm * per));
const lapOf = (lap: CorosLap) => ({
	index: lap.index,
	distanceMetres: lap.distanceMetres,
	seconds: lap.seconds,
	pace: lap.paceSecondsPerKm === null ? null : `${clock(lap.paceSecondsPerKm)} /km`,
	avgHr: lap.avgHr,
	maxHr: lap.maxHr
});

const getCorosActivitiesTool = defineTool({
	name: 'get_coros_activities',
	description:
		"What the owner did, as their COROS watch recorded it: every activity of the last `days` (14 when left out, 90 at most), newest first, at most 20. Each has its sport (run, hike, ride, swim, strength, combat, cardio or other), COROS's name for it (a workout sent from Runna carries Runna's name, such as '4mi Tempo Run'), the day and time it started, distance in km and miles, duration, average pace per km and per mile, average and maximum heart rate, COROS's training load, COROS's own labels, and whether it is in the training log (runs are imported; other sports are not, the owner logs those in the app). Pass labelId, from an earlier result, to get that one activity with its laps. Cite an activity by its source. A null is a figure COROS did not record: never estimate it. Runs here and in get_running_history are the same runs: prefer get_running_history for the owner's running totals and trends, and this tool for a run's laps, COROS's load and labels, and other sports. An empty list means no activity was synced for the period, not that the owner did not train.",
	input: z.object({
		days: z.optional(z.int().check(z.minimum(1), z.maximum(ACTIVITY_DAYS_MAX))),
		labelId: z.optional(z.string().check(z.maxLength(40)))
	}),
	output: activitiesOutput,
	run: async ({ days, labelId }, ctx: Ctx) => {
		const span = labelId ? ACTIVITY_DAYS_MAX : (days ?? DEFAULT_DAYS);
		const rows = await listCorosActivities(ctx.ownerId, span, ctx.deps);
		const wanted = labelId ? rows.filter((row) => row.activity.labelId === labelId) : rows;
		return {
			days: span,
			more: wanted.length > PAGE_MAX,
			activities: wanted.slice(0, PAGE_MAX).map(({ activity: a, workoutClientId }) => {
				const startedOn = localDay(a.startedAt, ctx.timeZone);
				const label = a.name ? a.name.slice(0, 60) : `COROS ${a.sport}`;
				const source: SourceRef = workoutClientId
					? { type: 'workout', id: workoutClientId, label, date: startedOn }
					: { type: 'coros', id: startedOn, label: `COROS ${startedOn}`, date: startedOn };
				const metres = a.distanceMetres === null ? null : Number(a.distanceMetres);
				return {
					source,
					labelId: a.labelId,
					sport: a.sport,
					name: w(a.name),
					startedOn,
					startedAt: a.startedAt.toISOString(),
					distanceKm: metres === null ? null : round(metres / 1000, 2),
					distanceMiles: metres === null ? null : round(metres / 1609.344, 2),
					durationSeconds: a.durationSeconds,
					duration: a.durationSeconds === null ? null : clock(a.durationSeconds),
					pacePerKm: paceOf(a.avgPaceSecondsPerKm, 1),
					pacePerMile: paceOf(a.avgPaceSecondsPerKm, 1.609344),
					avgHr: a.avgHr,
					maxHr: a.maxHr,
					trainingLoad: a.trainingLoad,
					corosLabels: w(a.notes),
					inTrainingLog: workoutClientId !== null,
					...(labelId && { laps: ((a.laps as CorosLap[] | null) ?? []).map(lapOf) })
				};
			})
		};
	}
});

export const COROS_TOOLS: readonly CoachTool[] = [
	getCorosFitnessTool as CoachTool,
	getCorosActivitiesTool as CoachTool
];
