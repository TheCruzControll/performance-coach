/**
 * The coach's weight read (the weight plan's PR 7): get_body_weight gives the owner's trend, rate,
 * 30-day stats, the newest weigh-ins and the active goal with its milestones. Code computes all of
 * it (services/weight getWeightFacts, over domain/analytics), in the owner's unit (kg or lb).
 *
 * A recorded weigh-in is a fact with its source. A computed figure (the trend, a rate, a change,
 * the goal's gap, rate and progress) is a metric with its method and the weigh-ins it rests on, so
 * an answer's [metric method=…] repeats the method and cites them, as the analytics tools do.
 *
 * A change is never signed. Its size is `value` (or `amount`, in a log row) and its `direction` is
 * up, down or flat, so the answer says "down 0.4 kg a week" and the grounding check, which reads
 * the number as written, finds the 0.4 the tool returned.
 *
 * Too little data is a result: with no weigh-in at all the status is insufficient_data, never a
 * zero. A goal whose start has no weigh-in around it reads verdict no_data.
 *
 * Nothing stored here is free text (a weigh-in has no note and a goal has no name), so no value
 * travels as untrusted_text. Every read is scoped to the session's owner.
 *
 * log_body_weight (the weight plan's PR 8) is the coach's one weight write. It records a weigh-in
 * only when the owner's own message in this turn states that weight, on the day they named, and
 * saves it at once with source 'coach' and the turn's run, so Undo can take it back. The check is
 * parseWeightStatement (domain/coach/weight-statement), never the model's word for it.
 */
import * as z from 'zod/mini';
import {
	isJudged,
	MILESTONES_MAX,
	roundUp,
	type MilestoneReading
} from '../../../domain/analytics/weight-goal.ts';
import { addDays, type IsoDate } from '../../../domain/calendar.ts';
import type { SourceRef } from '../../../domain/coach/sources.ts';
import { parseWeightStatement } from '../../../domain/coach/weight-statement.ts';
import type { WeightUnit } from '../../../domain/units.ts';
import { inTransaction, type ResolvedCoachDeps } from '../../services/coach/shared.ts';
import { getAthleteProfile } from '../../services/profile/index.ts';
import {
	FACTS_LOG_ROWS,
	FACTS_STATS_DAYS,
	getWeightFacts,
	logWeight,
	type WeightFacts,
	type WeightGoalView
} from '../../services/weight/index.ts';
import type { ToolContext } from './context.ts';
import { defineTool, type CoachTool } from './define.ts';
import { metric, metricSchema, sourceRefSchema, toolError, untrusted } from './output.ts';

type Ctx = ToolContext<ResolvedCoachDeps>;
const deps = (ctx: Ctx) => ({ db: ctx.deps.db, now: ctx.deps.now });

const day = z.iso.date();
const direction = z.enum(['up', 'down', 'flat']);
const nullableMetric = z.nullable(metricSchema);
/** A computed change: its size, its unit and method, the weigh-ins it rests on, and its direction. */
const movementSchema = z.object({
	value: z.number(),
	unit: z.nullable(z.string()),
	method: z.string(),
	sources: z.array(sourceRefSchema),
	direction
});
const nullableMovement = z.nullable(movementSchema);
/** A change between two weigh-ins in a log row: its size and direction, no method of its own. */
const stepSchema = z.object({ amount: z.number(), direction });
const verdict = z.enum(['on_track', 'ahead', 'behind', 'stale', 'no_data']);
const milestoneState = z.enum(['hit', 'missed', 'ahead', 'on_track', 'behind', 'no_data']);

/** A recorded weigh-in, in the owner's unit, with the source that opens it. */
const weighInSchema = z.object({ day, weight: z.number(), source: sourceRefSchema });
const logRowSchema = z.object({
	day,
	weight: z.number(),
	trend: z.number(),
	change: z.nullable(stepSchema),
	weeklyRate: z.nullable(stepSchema),
	source: sourceRefSchema
});
const goalSchema = z.object({
	direction: z.enum(['loss', 'gain', 'maintain']),
	startOn: day,
	startWeight: z.number(),
	targetOn: day,
	targetWeight: z.number(),
	/**
	 * ahead: the trend is further toward the target than the goal line; stale: the trend is held, so
	 * no verdict and no gap; no_data: too few weigh-ins.
	 */
	verdict,
	gap: nullableMetric,
	/**
	 * The change per week the target needs; null with fewer than 7 days left (see daysLeft), once
	 * a loss or gain target is reached (distanceLeft 0 to one decimal), and while the trend is stale.
	 */
	requiredRate: nullableMovement,
	actualRate: nullableMovement,
	percentDone: nullableMetric,
	distanceLeft: nullableMetric,
	daysLeft: z.nullable(z.int()),
	nextMilestone: z.nullable(z.object({ day, weight: z.number() })),
	stale: z.nullable(z.boolean()),
	milestones: z
		.array(z.object({ day, weight: z.number(), status: milestoneState }))
		.check(z.maxLength(MILESTONES_MAX)),
	source: sourceRefSchema
});
const weightOutput = z.union([
	z.object({
		status: z.literal('ok'),
		unit: z.enum(['kg', 'lb']),
		today: day,
		/** The newest weigh-in on or before today. */
		latest: weighInSchema,
		/** The trend today; `stale` once the newest weigh-in is more than a week old. */
		trend: metricSchema,
		stale: z.boolean(),
		/** The trend's change per week over the last 28 days; null with too little data. */
		weeklyRate: nullableMovement,
		stats: z.object({
			days: z.int(),
			highest: z.nullable(weighInSchema),
			lowest: z.nullable(weighInSchema),
			change: nullableMovement
		}),
		logBook: z.array(logRowSchema).check(z.maxLength(FACTS_LOG_ROWS)),
		goal: z.nullable(goalSchema),
		/** capOutput may shorten the log book (a top-level list) past the 8 KB cap. */
		truncated: z.optional(z.literal(true))
	}),
	z.object({ status: z.literal('insufficient_data'), reason: z.literal('no_weigh_ins') })
]);

/**
 * A weigh-in's source: its id is its day. No label or date, so a weigh-in ref stays short (the
 * worst case, 14 log rows and 24 milestones, is well under the output cap).
 */
const weighIn = (on: IsoDate): SourceRef => ({ type: 'weight', id: on });
/** The active goal's source: its id is the goal's, and it reads as a weight goal. */
const goalSource = (id: string): SourceRef => ({
	type: 'weight_goal',
	id,
	label: 'Weight goal'
});

/** Which way a change went; a change of nothing is flat. */
const directionOf = (change: number): 'up' | 'down' | 'flat' =>
	change > 0 ? 'up' : change < 0 ? 'down' : 'flat';
/** A change as its size and direction, for a log row. */
const step = (change: number) => ({ amount: Math.abs(change), direction: directionOf(change) });

/** The methods the answer repeats, each in the owner's unit (no brackets: the answer grammar). */
const method = {
	trend: (unit: WeightUnit) =>
		`Smoothed trend: each day moves a tenth of the way from the trend to that day’s weigh-in, in ${unit}`,
	rate: (unit: WeightUnit) =>
		`Slope of the trend over the last 28 days, times 7, the change per week in ${unit}`,
	change: (unit: WeightUnit) =>
		`Trend at the end of the last 30 days minus the trend at their start, in ${unit}`,
	gap: (unit: WeightUnit, maintain: boolean) =>
		`Distance between today’s trend and the goal line today, in ${unit}${maintain ? ', rounded up to a tenth' : ''}`,
	required: (unit: WeightUnit) =>
		`Change per week from today’s trend that reaches the target by its day, in ${unit}`,
	actual: (unit: WeightUnit) => `Trend’s change per week over the last 28 days, in ${unit}`,
	percent: 'Progress from the start weight toward the target, judged on today’s trend',
	left: (unit: WeightUnit) => `Distance from today’s trend to the target weight, in ${unit}`
};

/** A figure in `unit` that the method computed, from the sources it rests on. */
const figure = (value: number, unit: string, text: string, sources: SourceRef[]) =>
	metric({ value, unit, method: text, sources });
/** A change: its size as a figure, with the direction it went. */
const movement = (change: number, unit: WeightUnit, text: string, sources: SourceRef[]) => ({
	...figure(Math.abs(change), unit, text, sources),
	direction: directionOf(change)
});

function milestoneOutput({ day, weight, status }: MilestoneReading) {
	return { day, weight, status };
}

function goalOutput(goal: WeightGoalView, unit: WeightUnit, newest: SourceRef) {
	const { status } = goal;
	const sources = [goalSource(goal.id), newest];
	const base = {
		direction: goal.direction,
		startOn: goal.startOn,
		startWeight: goal.startWeight,
		targetOn: goal.targetOn,
		targetWeight: goal.targetWeight,
		milestones: goal.milestones.map(milestoneOutput),
		source: goalSource(goal.id)
	};
	if (status.verdict === 'no_data') {
		return {
			...base,
			verdict: 'no_data' as const,
			gap: null,
			requiredRate: null,
			actualRate: null,
			percentDone: null,
			distanceLeft: null,
			daysLeft: null,
			nextMilestone: null,
			stale: null
		};
	}
	const left = {
		actualRate:
			status.actualRate === null
				? null
				: movement(status.actualRate, unit, method.actual(unit), sources),
		distanceLeft: figure(status.distanceLeft, unit, method.left(unit), sources),
		daysLeft: status.daysLeft,
		nextMilestone: status.nextMilestone
			? { day: status.nextMilestone.day, weight: status.nextMilestone.weight }
			: null
	};
	// A held trend judges nothing: no verdict, gap, pace needed or percent done, only what is left.
	if (!isJudged(status)) {
		return {
			...base,
			...left,
			verdict: 'stale' as const,
			gap: null,
			requiredRate: null,
			percentDone: null,
			stale: true
		};
	}
	const maintain = goal.direction === 'maintain';
	return {
		...base,
		verdict: status.verdict,
		// A maintain goal's gap is said rounded up, as on the screen (the tolerance is never the gap).
		gap: figure(
			maintain ? roundUp(status.gap) : status.gap,
			unit,
			method.gap(unit, maintain),
			sources
		),
		requiredRate:
			status.requiredRate === null
				? null
				: movement(status.requiredRate, unit, method.required(unit), sources),
		...left,
		percentDone: figure(status.percentDone, '%', method.percent, sources),
		stale: false
	};
}

/** The tool's output for a read of the owner's weight facts. */
export function weightOutputOf(facts: WeightFacts) {
	const { unit, today, latest, trend, stale, weeklyRate, stats, logBook, goal } = facts;
	if (latest === null || trend === null)
		return { status: 'insufficient_data' as const, reason: 'no_weigh_ins' as const };
	const newest = weighIn(latest.day);
	const weighInOf = (point: { day: IsoDate; weight: number }) => ({
		day: point.day,
		weight: point.weight,
		source: weighIn(point.day)
	});
	return {
		status: 'ok' as const,
		unit,
		today,
		latest: weighInOf(latest),
		trend: figure(trend, unit, method.trend(unit), [newest]),
		stale,
		weeklyRate:
			weeklyRate === null ? null : movement(weeklyRate, unit, method.rate(unit), [newest]),
		stats: {
			days: FACTS_STATS_DAYS,
			highest: stats.highest ? weighInOf(stats.highest) : null,
			lowest: stats.lowest ? weighInOf(stats.lowest) : null,
			change:
				stats.change === null ? null : movement(stats.change, unit, method.change(unit), [newest])
		},
		logBook: logBook.map((row) => ({
			day: row.day,
			weight: row.weight,
			trend: row.trend,
			change: row.change === null ? null : step(row.change),
			weeklyRate: row.weeklyRate === null ? null : step(row.weeklyRate),
			source: weighIn(row.day)
		})),
		goal: goal ? goalOutput(goal, unit, newest) : null
	};
}

const getBodyWeightTool = defineTool({
	name: 'get_body_weight',
	description:
		"The owner's body weight, computed by code in their unit (kg or lb): the smoothed trend (each day moves a tenth of the way toward that day's weigh-in, so one odd day barely moves it), the newest weigh-in, whether the trend is stale (no weigh-in for over a week), the trend's change per week over 28 days, the highest, lowest and the change over the last 30 days, the newest 14 weigh-ins with their trend and change, and the active goal: its direction, start, target and target day, the verdict today (on_track; ahead when the trend is further toward the target than the goal line; behind when it is not; each within a tolerance; no_data with too few weigh-ins; stale while the trend is stale: say since when the owner last weighed in, and give no verdict, gap, percent done or pace needed, the owner is neither ahead nor behind on a held number), the gap to the goal line (a maintain goal's gap is rounded up to a tenth, so it never reads as the tolerance), the change per week needed and achieved, percent done, distance and days left (with fewer than 7 days to the target day, and after it, the change per week needed is null, and never say a rate a week to the target then: up to the target day say the days and the distance left; once today is later than the target day say that day has passed; the change per week needed is null too once the trend has reached a loss or gain target, at it or past it, as far as one decimal says, when distance left is 0 to one decimal, such as 0.03: say the target is reached, never a rate back toward it; and it is null while the trend is stale: say there is no recent weigh-in to judge the pace on), the next milestone and every milestone with its status (hit, missed, ahead, on_track, behind, no_data; no_data is also a milestone still ahead while the trend is stale, and one whose day fell more than a week after the last weigh-in: say it is not judged yet, never hit or missed). A change is given as its size, never signed, and its direction (up, down or flat): say it in words, such as 'down 0.4 kg a week', never with a minus sign. A computed figure has its value, unit, method (put it in the [metric method=…] tag) and sources; a recorded weigh-in is a fact with its source. Say a rate or a verdict only as the output states it, and never state a figure that is null. status insufficient_data means no weigh-in has been logged: say so, never a zero.",
	input: z.object({}),
	output: weightOutput,
	run: async (_input, ctx: Ctx) =>
		weightOutputOf(await getWeightFacts(ctx.ownerId, ctx.today as IsoDate, { db: ctx.deps.db }))
});

// ---- log_body_weight --------------------------------------------------------------------

const loggedUnit = z.enum(['kg', 'lb']);
const loggedOutput = z.object({
	outcome: z.literal('recorded'),
	/** The weigh-in as it now stands: its day, its value and unit, and the source that opens it. */
	entry: z.object({ ref: sourceRefSchema, measuredOn: day, value: z.number(), unit: loggedUnit }),
	/** The entry Undo puts back: what the day held before this run; null when it was empty. */
	replaced: z.nullable(z.object({ value: z.number(), unit: loggedUnit, source: z.string() })),
	/** The entry this run wrote: Undo takes it back, or restores `replaced`, when given this runId. */
	undo: z.object({ entryId: z.int(), runId: z.string() })
});

const sameValue = (a: number, b: number) => Math.round(a * 100) === Math.round(b * 100);
/** The day before `today`, the one a weigh-in "yesterday" names. */
const dayBefore = (today: IsoDate) => addDays(today, -1);

const logBodyWeightTool = defineTool({
	name: 'log_body_weight',
	description:
		"Record a body weight the owner states in their own message this turn (\"I weighed 82.4 this morning\"). It is saved at once with source coach, not stored as a proposal, so say in the answer that you logged it, with its value, unit and day, and mention that the owner can Undo it. weight is the number as the owner wrote it, unit is kg or lb as they wrote it, and measuredOn is the day it was weighed (YYYY-MM-DD: the turn's date, or the day before when the owner said yesterday). Refused: NOT_STATED when that weight is not stated in the owner's message this turn; CONTRADICTS_OWNER when the owner gave another unit (their profile's unit when they gave none); BAD_DATE for a day after today or one other than the day the owner named. A day that already has a weigh-in is replaced, and the result's replaced shows the earlier one.",
	input: z.object({ weight: z.number(), unit: loggedUnit, measuredOn: day }),
	output: loggedOutput,
	run: async ({ weight, unit, measuredOn }, ctx: Ctx) => {
		const stated = parseWeightStatement(ctx.ownerText).filter((s) => sameValue(s.value, weight));
		if (stated.length === 0)
			throw toolError(
				'NOT_STATED',
				'The owner did not state that weight in this message: nothing was stored'
			);
		const profile = await getAthleteProfile(ctx.ownerId, deps(ctx));
		const match = stated.find((s) => (s.unit ?? profile.weightUnit) === unit);
		if (!match)
			throw toolError(
				'CONTRADICTS_OWNER',
				'The owner gave that weight in another unit: nothing was stored',
				{ ownerWords: untrusted(stated[0]!.quote) }
			);
		// The day the owner named: yesterday when they said so, otherwise today (a weight with no day
		// named is today's). Any other day, a future one included, is refused.
		const named = match.day === 'yesterday' ? dayBefore(ctx.today) : ctx.today;
		if (measuredOn !== named)
			throw toolError(
				'BAD_DATE',
				'That day is not the day the owner named (today, or yesterday when they said so): nothing was stored',
				{ ownerWords: untrusted(match.quote) }
			);
		const { entry, remembered } = await inTransaction(ctx.deps, (tx) =>
			logWeight(
				ctx.ownerId,
				{ value: weight, unit, measuredOn },
				{ ...tx, source: 'coach', runId: ctx.runId }
			)
		);
		return {
			outcome: 'recorded' as const,
			entry: {
				ref: weighIn(entry.measuredOn),
				measuredOn: entry.measuredOn,
				value: entry.value,
				unit: entry.unit
			},
			// The entry Undo puts back: on a second write in this run, the one the run first replaced.
			replaced: remembered
				? { value: remembered.value, unit: remembered.unit, source: remembered.source }
				: null,
			undo: { entryId: entry.id, runId: ctx.runId }
		};
	}
});

/** Sorted by name, as every request lists tools. */
export const WEIGHT_TOOLS: readonly CoachTool[] = [getBodyWeightTool, logBodyWeightTool];
