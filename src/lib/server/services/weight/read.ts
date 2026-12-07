/**
 * The reads behind the Weight view, Today's card, the coach and the weekly review. Each one loads
 * the owner's weigh-ins up to today, the active goal with its milestones, and (for the view) the
 * goal history, then hands them to the figures in domain/analytics (weight.ts, weight-goal.ts).
 * Read-only: nothing is written, and a missing profile reads as the defaults (kg, UTC).
 *
 * The trend is computed over every weigh-in the owner has and only then cut to the window, so a
 * period's first point is the trend the whole history gives. Every figure is in the owner's unit.
 * Every read is scoped to the owner.
 */
import {
	dailyTrend,
	logBook,
	trendOn,
	weeklyRate,
	weeklyRateBars,
	weightStats,
	type LogRow,
	type RateBar,
	type Reading,
	type TrendDay,
	type WeighIn,
	type WeightStats
} from '../../../domain/analytics/weight';
import {
	ACTUAL_RATE_DAYS,
	directionOf,
	goalLine,
	goalStatus,
	milestoneStatus,
	type Direction,
	type GoalStatus,
	type Milestone,
	type MilestoneReading,
	type WeightGoal
} from '../../../domain/analytics/weight-goal';
import { periodWindow, type Period } from '../../../domain/analytics/periods';
import { addDays, type IsoDate } from '../../../domain/calendar';
import type { NutritionPhase, WeightSource } from '../../../domain/profile/catalog';
import { cleanFloat, convertWeight, type WeightUnit } from '../../../domain/units';
import {
	createProfileRepository,
	createWeightRepository,
	getDb,
	type Executor,
	type WeightEntryRow,
	type WeightGoalEndReason,
	type WeightGoalRow,
	type WeightGoalStatus,
	type WeightMilestoneRow
} from '../../db';
import { measure } from '../../observability/timing';
import { isUuid } from '../ids';

export interface WeightReadDeps {
	db?: Executor;
}

/** The Weight view's stats: 30 days, for the coach's facts. */
export const FACTS_STATS_DAYS = 30;
/** The coach's facts list this many newest log rows. */
export const FACTS_LOG_ROWS = 14;

/** The Weight view lists this many of the owner's newest weigh-ins, in any period (`recent`). */
export const RECENT_WEIGH_INS = 60;

/** A figure in the owner's unit, rounded for display (as the domain rounds its own). */
const shown = (value: number, from: WeightUnit, to: WeightUnit): number =>
	cleanFloat(convertWeight(value, from, to), 2) + 0;

/** A goal in `unit`, its weights converted and not rounded, as the goal functions convert them. */
function goalIn(goal: WeightGoal, unit: WeightUnit): WeightGoal {
	return {
		...goal,
		unit,
		startWeight: convertWeight(goal.startWeight, goal.unit, unit),
		targetWeight: convertWeight(goal.targetWeight, goal.unit, unit)
	};
}

function goalOf(row: WeightGoalRow): WeightGoal {
	return {
		unit: row.unit,
		startOn: row.startOn,
		startWeight: row.startWeight,
		targetOn: row.targetOn,
		targetWeight: row.targetWeight
	};
}

function milestonesOf(rows: WeightMilestoneRow[]): Milestone[] {
	return rows.map((row) => ({ day: row.onDate, weight: row.weight }));
}

/** Everything the reads start from, loaded once per call. */
interface Loaded {
	unit: WeightUnit;
	/** The nutrition phase on the profile; null when none is set (or there is no profile). */
	phase: NutritionPhase | null;
	/** Every weigh-in up to today, oldest first. */
	rows: WeightEntryRow[];
	weighIns: WeighIn[];
	/** The trend series over every weigh-in (dailyTrend). */
	series: TrendDay[];
	goal: WeightGoalRow | null;
	milestones: WeightMilestoneRow[];
}

async function load(db: Executor, ownerId: string, today: IsoDate): Promise<Loaded> {
	const profile = await createProfileRepository(db).getProfile(ownerId);
	const unit: WeightUnit = profile?.weightUnit ?? 'kg';
	const repo = createWeightRepository(db);
	const rows = await repo.listRange(ownerId, null, today);
	const weighIns = rows.map(({ measuredOn, value, unit: from }) => ({
		measuredOn,
		value,
		unit: from
	}));
	const goal = await repo.getActiveGoal(ownerId);
	const milestones = goal ? await repo.listMilestones(ownerId, goal.id) : [];
	return {
		unit,
		phase: profile?.nutritionPhase ?? null,
		rows,
		weighIns,
		series: dailyTrend(weighIns, unit),
		goal,
		milestones
	};
}

/** The first day a period shows (Progress's own window, so the Monday is the same); null for All. */
export function windowFrom(period: Period, today: IsoDate): IsoDate | null {
	if (period === 'all') return null;
	return periodWindow(today, period, null).weeks?.from ?? today;
}

/** The goal as the screens show it: its figures in the owner's unit, and its status and milestones. */
export interface WeightGoalView {
	id: string;
	direction: Direction;
	startOn: IsoDate;
	startWeight: number;
	targetOn: IsoDate;
	targetWeight: number;
	/** Today against the trend and the line (weight-goal.ts), in the owner's unit. */
	status: GoalStatus;
	/** Each milestone with its state, in the owner's unit, oldest first. */
	milestones: MilestoneReading[];
}

function goalViewOf(loaded: Loaded, row: WeightGoalRow, today: IsoDate): WeightGoalView {
	const goal = goalOf(row);
	const unit = loaded.unit;
	const milestones = milestonesOf(loaded.milestones);
	return {
		id: row.id,
		direction: directionOf(goal),
		startOn: goal.startOn,
		startWeight: shown(goal.startWeight, goal.unit, unit),
		targetOn: goal.targetOn,
		targetWeight: shown(goal.targetWeight, goal.unit, unit),
		status: goalStatus(goal, loaded.series, today, unit, milestones),
		milestones: milestoneStatus(goal, milestones, loaded.series, today, unit)
	};
}

/** The goal line's points in the window: its start (or the window's first day) and its target day. */
function goalLineOf(goal: WeightGoal, unit: WeightUnit, from: IsoDate | null) {
	const line = goalIn(goal, unit);
	const first = from === null || from < goal.startOn ? goal.startOn : from;
	if (first > goal.targetOn) return [];
	return [first, goal.targetOn].map((day) => ({ day, weight: goalLine(line, day) }));
}

/** A goal in the history, its weights in the owner's unit. */
export interface WeightGoalSummary {
	id: string;
	status: WeightGoalStatus;
	endedReason: WeightGoalEndReason | null;
	endedAt: Date | null;
	startOn: IsoDate;
	startWeight: number;
	targetOn: IsoDate;
	targetWeight: number;
	createdAt: Date;
}

function summaryOf(row: WeightGoalRow, unit: WeightUnit): WeightGoalSummary {
	return {
		id: row.id,
		status: row.status,
		endedReason: row.endedReason,
		endedAt: row.endedAt,
		startOn: row.startOn,
		startWeight: shown(row.startWeight, row.unit, unit),
		targetOn: row.targetOn,
		targetWeight: shown(row.targetWeight, row.unit, unit),
		createdAt: row.createdAt
	};
}

/** A weigh-in as the screens and their sheets take it: its id, its day and its weight in the owner's unit. */
export interface RecentWeighIn {
	id: number;
	day: IsoDate;
	weight: number;
}

export interface WeightView {
	period: Period;
	unit: WeightUnit;
	today: IsoDate;
	/** The window's first day; null for All. The window runs to today. */
	from: IsoDate | null;
	/** The day of the owner's first weigh-in ever (not only in the window); null with none. */
	firstOn: IsoDate | null;
	/** The trend today, held after the last weigh-in (it may be stale); null with no weigh-in. */
	trend: number | null;
	/** The nutrition phase on the profile, which a goal may suggest switching; null when none is set. */
	phase: NutritionPhase | null;
	/**
	 * The owner's newest weigh-ins up to today, newest first, at most RECENT_WEIGH_INS, in any
	 * period (the window cuts the figures, not this list), their weights in the owner's unit.
	 */
	recent: RecentWeighIn[];
	stats: WeightStats;
	/** The log book rows in the window, newest first. */
	logBook: LogRow[];
	/** One bar per week with data in the window, oldest first. */
	rateBars: RateBar[];
	chart: {
		/** The weigh-ins in the window (the dots). */
		weighIns: Reading[];
		/** The trend in the window (the line). */
		trend: { day: IsoDate; trend: number }[];
		/** The goal line's ends in the window, the target day included; empty without a goal. */
		goalLine: { day: IsoDate; weight: number }[];
	};
	goal: WeightGoalView | null;
	/** Every goal the owner has had, the active one first, then newest first. */
	goalHistory: WeightGoalSummary[];
}

/** The Weight view for a Progress period, as of `today` (the owner's calendar day). */
export async function getWeightView(
	ownerId: string,
	period: Period,
	today: IsoDate,
	deps: WeightReadDeps = {}
): Promise<WeightView> {
	const db = deps.db ?? getDb();
	const loaded = await measure('db', () => load(db, ownerId, today));
	const history = await measure('db', () => createWeightRepository(db).listGoals(ownerId));
	const from = windowFrom(period, today);
	const inWindow = (day: IsoDate) => from === null || day >= from;
	const { unit, series, goal } = loaded;
	return {
		period,
		unit,
		today,
		from,
		firstOn: loaded.rows[0]?.measuredOn ?? null,
		trend: trendOn(series, today)?.trend ?? null,
		phase: loaded.phase,
		recent: loaded.rows
			.slice(-RECENT_WEIGH_INS)
			.reverse()
			.map((row) => ({
				id: row.id,
				day: row.measuredOn,
				weight: shown(row.value, row.unit, unit)
			})),
		stats: weightStats(loaded.weighIns, unit, { from, to: today }),
		logBook: logBook(loaded.weighIns, unit).filter((row) => inWindow(row.day)),
		rateBars: weeklyRateBars(series, today).filter((bar) => from === null || bar.week >= from),
		chart: {
			weighIns: series
				.filter((point) => point.weight !== null && inWindow(point.day))
				.map((point) => ({ day: point.day, weight: point.weight! })),
			trend: series
				.filter((point) => inWindow(point.day))
				.map((point) => ({ day: point.day, trend: point.trend })),
			goalLine: goal ? goalLineOf(goalOf(goal), unit, from) : []
		},
		goal: goal ? goalViewOf(loaded, goal, today) : null,
		goalHistory: history
			.map((row) => summaryOf(row, unit))
			.sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'))
	};
}

/** Weigh-ins lists at most this many months (a whole number, one or more). */
export const WEIGH_INS_MAX_MONTHS = 120;

/** The first day of the month `back` months before `today`'s month. */
export function monthsBack(today: IsoDate, back: number): IsoDate {
	const index = Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1 - back;
	return `${String(Math.floor(index / 12)).padStart(4, '0')}-${String((index % 12) + 1).padStart(2, '0')}-01`;
}

/** Every weigh-in of the last `months` months, as Weigh-ins lists them. */
export interface WeighInsList {
	unit: WeightUnit;
	today: IsoDate;
	/** The first day listed: the first of the month `months − 1` before today's month. */
	from: IsoDate;
	/** The weigh-ins from `from` to today, newest first, their weights in the owner's unit. */
	rows: RecentWeighIn[];
	/** The owner has a weigh-in before `from`. */
	older: boolean;
}

/**
 * Weigh-ins (`/progress/weight`): the owner's weigh-ins from the first day of the month `months − 1`
 * before today's month to today, newest first, and whether any is older. `months` is a whole number
 * from 1 to WEIGH_INS_MAX_MONTHS, clamped. Read-only and scoped to the owner.
 */
export async function listWeighIns(
	ownerId: string,
	today: IsoDate,
	{ months }: { months: number },
	deps: WeightReadDeps = {}
): Promise<WeighInsList> {
	const db = deps.db ?? getDb();
	const count = Math.min(WEIGH_INS_MAX_MONTHS, Math.max(1, Math.trunc(months) || 1));
	const from = monthsBack(today, count - 1);
	return measure('db', async () => {
		const unit: WeightUnit =
			(await createProfileRepository(db).getProfile(ownerId))?.weightUnit ?? 'kg';
		const repo = createWeightRepository(db);
		const rows = await repo.listRange(ownerId, from, today);
		return {
			unit,
			today,
			from,
			rows: rows.reverse().map((row) => ({
				id: row.id,
				day: row.measuredOn,
				weight: shown(row.value, row.unit, unit)
			})),
			older: await repo.existsBefore(ownerId, from)
		};
	});
}

export interface WeightToday {
	unit: WeightUnit;
	today: IsoDate;
	/** The weigh-in for today, in the owner's unit; null when there is none yet. */
	entry: { id: number; weight: number; source: WeightSource } | null;
	/** The latest weigh-in, on or before today. */
	latest: Reading | null;
	/** The trend today (null with no weigh-in). */
	trend: number | null;
	/** The trend is more than STALE_DAYS old. */
	stale: boolean;
	/** The goal's verdict today; null without an active goal. */
	verdict: GoalStatus['verdict'] | null;
}

/** Today's card: today's weigh-in, the latest weigh-in, the trend and the goal's verdict. */
export async function getWeightToday(
	ownerId: string,
	today: IsoDate,
	deps: WeightReadDeps = {}
): Promise<WeightToday> {
	const db = deps.db ?? getDb();
	const loaded = await measure('db', () => load(db, ownerId, today));
	const { unit, rows, series } = loaded;
	const reading = trendOn(series, today);
	const last = rows[rows.length - 1];
	const verdict =
		loaded.goal === null
			? null
			: goalStatus(goalOf(loaded.goal), series, today, unit, milestonesOf(loaded.milestones))
					.verdict;
	const todays = rows.find((row) => row.measuredOn === today);
	return {
		unit,
		today,
		entry: todays
			? { id: todays.id, weight: shown(todays.value, todays.unit, unit), source: todays.source }
			: null,
		latest: last ? { day: last.measuredOn, weight: shown(last.value, last.unit, unit) } : null,
		trend: reading?.trend ?? null,
		stale: reading?.stale ?? false,
		verdict
	};
}

/** A weigh-in the coach logged in a run, as it stands now: the run that wrote it names its card. */
export interface ThreadWeighIn {
	id: number;
	runId: string;
	measuredOn: IsoDate;
	value: number;
	unit: WeightUnit;
}

/**
 * The weigh-ins the coach logged in the given runs that still hold that run's write. One an edit,
 * a delete, an Undo or a later write has moved on is not listed, so its Undo card goes with it.
 * Read-only and scoped to the owner; a run id that is not one names nothing.
 */
export async function listThreadWeightLogs(
	ownerId: string,
	runIds: readonly string[],
	deps: WeightReadDeps = {}
): Promise<ThreadWeighIn[]> {
	const wanted = [...new Set(runIds.filter(isUuid))];
	if (wanted.length === 0) return [];
	const db = deps.db ?? getDb();
	const rows = await measure('db', () => createWeightRepository(db).listByRunIds(ownerId, wanted));
	return rows.map((row) => ({
		id: row.id,
		runId: row.runId!,
		measuredOn: row.measuredOn,
		value: row.value,
		unit: row.unit
	}));
}

export interface WeightFacts {
	unit: WeightUnit;
	today: IsoDate;
	latest: Reading | null;
	trend: number | null;
	stale: boolean;
	/** The trend's weekly rate over the last ACTUAL_RATE_DAYS days. */
	weeklyRate: number | null;
	/** The stats over the last FACTS_STATS_DAYS days. */
	stats: WeightStats;
	/** The newest FACTS_LOG_ROWS log rows. */
	logBook: LogRow[];
	goal: WeightGoalView | null;
}

/** What the coach and the weekly review read: the trend, rate, stats, log rows and goal. */
export async function getWeightFacts(
	ownerId: string,
	today: IsoDate,
	deps: WeightReadDeps = {}
): Promise<WeightFacts> {
	const db = deps.db ?? getDb();
	const loaded = await measure('db', () => load(db, ownerId, today));
	const { unit, rows, series } = loaded;
	const reading = trendOn(series, today);
	const last = rows[rows.length - 1];
	const from = addDays(today, 1 - FACTS_STATS_DAYS);
	return {
		unit,
		today,
		latest: last ? { day: last.measuredOn, weight: shown(last.value, last.unit, unit) } : null,
		trend: reading?.trend ?? null,
		stale: reading?.stale ?? false,
		weeklyRate: weeklyRate(series, addDays(today, 1 - ACTUAL_RATE_DAYS), today),
		stats: weightStats(loaded.weighIns, unit, { from, to: today }),
		logBook: logBook(loaded.weighIns, unit).slice(0, FACTS_LOG_ROWS),
		goal: loaded.goal ? goalViewOf(loaded, loaded.goal, today) : null
	};
}
