/**
 * What /progress renders on the server, kept apart so a test, and analytics-explain's timing, run
 * the real load. The home (the overview) is read by the route's layout (+layout.server.ts, v2/14g),
 * so its list stays beside every view at a desk, and composed by screens/home.ts from the overview
 * service (getProgressOverview), the review prompt and, from v2/18, the weight read (the Body
 * weight row; a failed read leaves the row out). Every view is read by the page (+page.server.ts)
 * as a screen of its own (screens/*.ts) over one service's dashboard: Strength's, Running's and
 * Body weight's own, and the general one for Muay Thai, Training load, Consistency and Recovery. A
 * view asks its service for the day of its own first (a strength workout, a run, a Muay Thai
 * class, a recovery note), so "nothing yet" is said only before it.
 *
 * - Units (m6-plan open question): every figure is formatted in the profile's units
 *   (services/analytics/format.ts UNITS_FROM), as workout logging uses them, no longer in the
 *   device's preference.
 * - The week in progress is never in a total or a chart's line; it is each figure's so-far line.
 * - It fails soft: a failed read is recorded as a server error (kind 'load') and the page shows
 *   its load-failed notice with Retry, inside the shell, instead of the 500 page.
 */
import type { Cookies } from '@sveltejs/kit';
import type { IsoDate } from '#lib/domain/calendar.ts';
import { testRoutesEnabled } from '#lib/server/env.ts';
import { ownerToday } from '#lib/server/local-date.ts';
import { getProgressOverview } from '#lib/server/services/analytics/overview.ts';
import { getGeneralDashboard } from '#lib/server/services/analytics/general.ts';
import { getRunningDashboard } from '#lib/server/services/analytics/running.ts';
import { getStrengthDashboard } from '#lib/server/services/analytics/strength.ts';
import { getWeightView } from '#lib/server/services/weight/index.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { resolveDeps, type TrainingDeps } from '#lib/server/services/training/shared.ts';
import type { FirstOf } from '#lib/server/services/analytics/facts.ts';
import type { ChartTableData } from '#lib/ui/charts/table.ts';
import { consistencyScreen } from './screens/consistency.ts';
import { homeData } from './screens/home.ts';
import { loadScreen } from './screens/load.ts';
import { muayThaiScreen } from './screens/muay-thai.ts';
import { recoveryScreen } from './screens/recovery.ts';
import { runningScreen } from './screens/running.ts';
import { strengthScreen } from './screens/strength.ts';
import { weightScreen } from './screens/weight.ts';
import type { ProgressParams, ProgressView } from './params.ts';
import { loadReviewPrompt } from './review-prompt.server.ts';
import { RANGE_WEEKS } from './strength-data.ts';
import type { HomeData, ProgressScreen } from './screen.ts';

/** A chart as a view's shaper builds it: its data, table twin and title. */
export interface OverviewChart<D> {
	id: string;
	title: string;
	context: string[];
	summary: string;
	table: ChartTableData;
	data: D;
}

/**
 * A read, failed or made. A made one says the owner's day it was read for (`today`), so the page
 * can tell a list read yesterday beside a view read today (home-read.ts, v2/14g).
 */
export type ProgressData =
	| ({ failed: true } & ProgressParams)
	| ({ failed: false; view: 'overview'; home: HomeData; today: IsoDate } & Omit<
			ProgressParams,
			'view'
	  >)
	| ({
			failed: false;
			view: Exclude<ProgressView, 'overview'>;
			screen: ProgressScreen;
			today: IsoDate;
	  } & Omit<ProgressParams, 'view'>);

/** The views drawn from the general dashboard, each by its screen. */
type GeneralView = 'muay-thai' | 'load' | 'consistency' | 'recovery';
const GENERAL_SCREENS = {
	'muay-thai': muayThaiScreen,
	load: loadScreen,
	consistency: consistencyScreen,
	recovery: recoveryScreen
} as const satisfies Record<GeneralView, unknown>;
const isGeneral = (view: ProgressView): view is GeneralView => Object.hasOwn(GENERAL_SCREENS, view);

/**
 * The first a general view reads besides the owner's first workout of any kind (which Training
 * load and Consistency count by): Muay Thai's first class, Recovery's first note.
 */
const GENERAL_FIRST: Partial<Record<GeneralView, FirstOf>> = {
	'muay-thai': 'muay_thai',
	recovery: 'recovery'
};

export interface ProgressRequest extends ProgressParams {
	/** What a recorded failure carries: the request's id, method, path, route and app version. */
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
	/**
	 * What a recorded failure names this read (its context's `load`): 'progress' unless given;
	 * the layout's read of the home is 'progressHome', a view's detail page's (v2/15) 'progressDetail'.
	 */
	load?: 'progress' | 'progressHome' | 'progressDetail';
	/** The detail page this read is for (how, lifts …): a failure names it; Strength's All lifts asks by it. */
	detail?: string;
}

/**
 * TEST ONLY: with test routes enabled (never in production), this cookie makes Progress's reads
 * throw, so e2e can show the load-failed states and recover with Try again: 'progress' every read,
 * the layout's and the page's; 'progress-home' the layout's alone (the home and the list beside a
 * view); 'progress-view' the page's alone (a view).
 */
const FAIL_COOKIE = 'pc-test-fail';

const failing = (): never => {
	throw new Error('Forced failure (test routes)');
};

/**
 * The reads a load makes, the layout's (`home`) or the page's (`view`): each one failing when the
 * test cookie asks for it, else the real ones.
 */
export function readsFor(cookies: Pick<Cookies, 'get'>, read: 'home' | 'view'): ProgressDeps {
	if (!testRoutesEnabled()) return {};
	const asked = cookies.get(FAIL_COOKIE);
	if (asked !== 'progress' && asked !== `progress-${read}`) return {};
	return {
		overview: failing,
		strength: failing,
		running: failing,
		general: failing,
		weight: failing
	};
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
	/**
	 * Muay Thai's, Training load's, Consistency's and Recovery's read; getGeneralDashboard unless
	 * given.
	 */
	general?: typeof getGeneralDashboard;
	/** The weight read: Body weight's view and the home's Body weight row; getWeightView unless given. */
	weight?: typeof getWeightView;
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
	{ view, period, origin, load = 'progress', detail }: ProgressRequest,
	now: Date,
	{
		db,
		errorsDb,
		overview = getProgressOverview,
		strength = getStrengthDashboard,
		running = getRunningDashboard,
		general = getGeneralDashboard,
		weight = getWeightView,
		record = recordServerError,
		today: dayOf = ownerToday,
		prompt = loadReviewPrompt
	}: ProgressDeps = {}
): Promise<ProgressData> {
	try {
		const today = await dayOf(ownerId, now, { db });
		const executor = resolveDeps({ db }).db;
		if (view === 'strength') {
			const query = {
				...{ period, today, lastGroupWeeks: RANGE_WEEKS, firstOf: 'strength' as const },
				// Only All lifts' page lists every lift (v2/15e): no other read pays for them.
				...(detail === 'lifts' && { allLifts: true })
			};
			const d = await strength(executor, ownerId, query);
			return { failed: false, view, period, screen: strengthScreen(d), today };
		}
		if (view === 'running') {
			const d = await running(executor, ownerId, { period, today, firstOf: 'run' });
			return { failed: false, view, period, screen: runningScreen(d), today };
		}
		if (view === 'weight') {
			const w = await weight(ownerId, period, today, { db: executor });
			return { failed: false, view, period, screen: weightScreen(w), today };
		}
		if (isGeneral(view)) {
			const first = GENERAL_FIRST[view];
			const d = await general(executor, ownerId, {
				period,
				today,
				...(first && { firstOf: first })
			});
			return { failed: false, view, period, screen: GENERAL_SCREENS[view](d), today };
		}
		const o = await overview(executor, ownerId, { period, today });
		// After the overview, on the same handle; a failed read is recorded and the home shows its
		// Reviews row without an answer. The home's How page (v2/15a) draws no Reviews row and no Body
		// weight row, so those reads are left out there: no query, and no error recorded for a part
		// the page does not show.
		const review =
			load === 'progressDetail'
				? null
				: await prompt(ownerId, today, {
						...{ db: executor, write: true, origin },
						...(errorsDb && { errorsDb })
					}).catch(async (error: unknown) => {
						const context = { load: 'progressReviewPrompt' };
						await record(
							{ error, kind: 'load', status: 500, ...origin, context },
							{ db: errorsDb }
						);
						return null;
					});
		// The Body weight row's read, after the prompt and on the same handle; a failed one is
		// recorded and the home loads without the row (the page's own Body weight view fails as
		// every view's does).
		const weighed =
			load === 'progressDetail'
				? null
				: await weight(ownerId, period, today, { db: executor }).catch(async (error: unknown) => {
						const context = { load: 'progressWeight' };
						await record(
							{ error, kind: 'load', status: 500, ...origin, context },
							{ db: errorsDb }
						);
						return null;
					});
		return {
			failed: false,
			view,
			period,
			home: homeData({ overview: o, weight: weighed?.stats ?? null, review }),
			today
		};
	} catch (error) {
		await record(
			{
				error,
				kind: 'load',
				status: 500,
				...origin,
				context: { load, view, ...(detail !== undefined && { detail }), period }
			},
			{ db: errorsDb }
		);
		return { failed: true, view, period };
	}
}
