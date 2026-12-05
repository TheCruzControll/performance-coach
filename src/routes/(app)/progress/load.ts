/**
 * What /progress renders on the server (+page.server.ts), kept apart so a test, and
 * analytics-explain's timing, run the real load. The home (the overview) is composed by
 * screens/home.ts from the overview service (getProgressOverview), the review prompt and, from
 * v2/18, the weight read. The three views still on their old markup (Strength, Running, General)
 * are shaped by strength-data.ts, running-data.ts and general-data.ts until v2/14e and v2/14f.
 *
 * - Units (m6-plan open question): every figure is formatted in the profile's units
 *   (services/analytics/format.ts UNITS_FROM), as workout logging uses them, no longer in the
 *   device's preference.
 * - The week in progress is never in a total or a chart's line; it is each figure's so-far line.
 * - It fails soft: a failed read is recorded as a server error (kind 'load') and the page shows
 *   its load-failed notice with Retry, inside the shell, instead of the 500 page.
 */
import { ownerToday } from '#lib/server/local-date.ts';
import { getProgressOverview } from '#lib/server/services/analytics/overview.ts';
import { getGeneralDashboard } from '#lib/server/services/analytics/general.ts';
import { getRunningDashboard } from '#lib/server/services/analytics/running.ts';
import { getStrengthDashboard } from '#lib/server/services/analytics/strength.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { resolveDeps, type TrainingDeps } from '#lib/server/services/training/shared.ts';
import type { ChartTableData } from '#lib/ui/charts/table.ts';
import { generalData, type GeneralData } from './general-data.ts';
import { homeData } from './screens/home.ts';
import type { ProgressParams } from './params.ts';
import { loadReviewPrompt } from './review-prompt.server.ts';
import { runningData, type RunningData } from './running-data.ts';
import { RANGE_WEEKS, strengthData, type StrengthData } from './strength-data.ts';
import type { HomeData } from './screen.ts';

/** A chart of a view that is still on its old markup: its data, table twin and title. */
export interface OverviewChart<D> {
	id: string;
	title: string;
	context: string[];
	summary: string;
	table: ChartTableData;
	data: D;
}

export type ProgressData =
	| ({ failed: true } & ProgressParams)
	| ({ failed: false; view: 'overview'; home: HomeData } & Omit<ProgressParams, 'view'>)
	| ({ failed: false; view: 'strength'; strength: StrengthData } & Omit<ProgressParams, 'view'>)
	| ({ failed: false; view: 'running'; running: RunningData } & Omit<ProgressParams, 'view'>)
	| ({ failed: false; view: 'general'; general: GeneralData } & Omit<ProgressParams, 'view'>);

export interface ProgressRequest extends ProgressParams {
	/** What a recorded failure carries: the request's id, method, path, route and app version. */
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface ProgressDeps extends Pick<TrainingDeps, 'db'> {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: TrainingDeps['db'];
	/** The overview read; getProgressOverview unless given. */
	overview?: typeof getProgressOverview;
	/** The Strength view's read; getStrengthDashboard unless given. */
	strength?: typeof getStrengthDashboard;
	/** The Running view's read; getRunningDashboard unless given. */
	running?: typeof getRunningDashboard;
	/** The General view's read; getGeneralDashboard unless given. */
	general?: typeof getGeneralDashboard;
	/** Where a failure goes; recordServerError unless given. */
	record?: typeof recordServerError;
	/** The owner's day at `now`; ownerToday unless given. */
	today?: typeof ownerToday;
	/** The home's review prompt (the Reviews row's answer); loadReviewPrompt unless given. */
	prompt?: typeof loadReviewPrompt;
}

/** /progress on the owner's day at `now` (its read fails soft too): the asked view and period. */
export async function loadProgress(
	ownerId: string,
	{ view, period, origin }: ProgressRequest,
	now: Date,
	{
		db,
		errorsDb,
		overview = getProgressOverview,
		strength = getStrengthDashboard,
		running = getRunningDashboard,
		general = getGeneralDashboard,
		record = recordServerError,
		today: dayOf = ownerToday,
		prompt = loadReviewPrompt
	}: ProgressDeps = {}
): Promise<ProgressData> {
	try {
		const today = await dayOf(ownerId, now, { db });
		const executor = resolveDeps({ db }).db;
		if (view === 'strength') {
			const d = await strength(executor, ownerId, { period, today, lastGroupWeeks: RANGE_WEEKS });
			return { failed: false, view, period, strength: strengthData(d) };
		}
		if (view === 'running') {
			const d = await running(executor, ownerId, { period, today });
			return { failed: false, view, period, running: runningData(d) };
		}
		if (view === 'general') {
			const d = await general(executor, ownerId, { period, today });
			return { failed: false, view, period, general: generalData(d) };
		}
		const o = await overview(executor, ownerId, { period, today });
		// After the overview, on the same handle; a failed read is recorded and the home shows its
		// Reviews row without an answer.
		const review = await prompt(ownerId, today, { db: executor }).catch(async (error: unknown) => {
			const context = { load: 'progressReviewPrompt' };
			await record({ error, kind: 'load', status: 500, ...origin, context }, { db: errorsDb });
			return null;
		});
		// The Body weight row is not read here: the weight read (getWeightView) is not added to the
		// home's queries (known issues, v2/14: the Body weight row), so the row is left out.
		return {
			failed: false,
			view,
			period,
			home: homeData({ overview: o, weight: null, review })
		};
	} catch (error) {
		await record(
			{ error, kind: 'load', status: 500, ...origin, context: { load: 'progress', view, period } },
			{ db: errorsDb }
		);
		return { failed: true, view, period };
	}
}
