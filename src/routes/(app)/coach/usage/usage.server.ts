/**
 * What the usage pages render (v2/20, sections 4.8 and 4.9), every word composed here so a row
 * costs the page no JavaScript:
 * - /coach/usage (loadUsage): what the daily cap counts today against the limit, and the all-time
 *   cost, answers and usual wait from usageSummary.
 * - /coach/usage/answers (loadAnswers): the runs a page at a time (listRuns, 20), each with when
 *   it started in the owner's zone, its model and stop reason, how long it took or how it ended,
 *   and what it cost; the first page also carries the all-time rows and the numbers behind Every
 *   number. `?before=<run id>` reads the runs only, the cursor a page gives: 'Show older' reads
 *   it without navigating (preloadData). A cursor that is no run of the owner's (malformed,
 *   unknown, another owner's) is the first page.
 * Every cost is an estimate at domain/coach/pricing.ts's rates; a model with no price is 'Not
 * priced'. Each load fails soft: a read that fails is recorded as a server error (kind 'load') and
 * the page shows its failed statement with Try again, inside the shell, instead of the 500 page.
 * Kept out of +page.server.ts so integration tests can run them with an unreachable database.
 */
import { isHttpError } from '@sveltejs/kit';
import { DAILY_LIMITS, formatCost } from '#lib/domain/coach/index.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import { getAthleteProfile } from '#lib/server/services/profile/index.ts';
import { hasRun, listRuns, spentToday, usageSummary } from '#lib/server/services/coach/runs.ts';
import type { CoachDeps } from '#lib/server/services/coach/shared.ts';
import {
	costWords,
	latencyWords,
	pricingCaption,
	ratioWords,
	statusCounts,
	statusGroups,
	statusWords,
	stopWords,
	tokenWords,
	UNPRICED_CAPTION
} from '../[[thread]]/usage';
import { runWhen } from '../[[thread]]/words';

export interface UsageRequestOrigin {
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface UsageDeps extends CoachDeps {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: CoachDeps['db'];
}

/** The one page: today's spend against the limit, then all time. */
export type UsageData =
	| {
			failed: false;
			/** What the daily cap counts so far today: '$1.84'. */
			today: string;
			/** The daily limit: '$5.00'. */
			limit: string;
			/** No run yet: the page says so in place of the rows. */
			empty: boolean;
			/** The priced runs' cost, all time. */
			allTime: string;
			/** Runs, as a count: '1,284'. */
			answers: string;
			/** The median latency: '2.4 s'. */
			wait: string;
			/** What 'Not priced' means and what the cap counted in all; null when every run is priced. */
			unpriced: string | null;
	  }
	| { failed: true };

/** One run as Every answer lists it. */
export interface AnswerRowView {
	id: string;
	/** 'Today, 09:14'. */
	when: string;
	/** 'claude-opus-5-5 · Finished'; a lookup, which made no model call, 'No model call'. */
	model: string;
	/** A completed run's latency ('3.1 s'), else how it ended ('Stopped'). */
	how: string;
	/** '$0.06', '<$0.01', '$0.00' for a lookup, 'Not priced'. */
	cost: string;
}

/** The rows of the first page's All time section and the numbers behind Every number. */
export interface AnswersTotals {
	/** '12,400, 3,100': tokens in, tokens out. */
	tokens: string;
	/** '75% of prompts'; '—' before any prompt. */
	cache: string;
	lookups: string;
	/** 'Finished, stopped, failed': '12, 1, 2'. */
	statuses: string;
	more: {
		cacheWritten: string;
		modelCalls: string;
		/** The latency one answer in twenty exceeds. */
		slowest: string;
		/** Each status with runs, most first. */
		endings: { label: string; runs: number }[];
		tools: { name: string; calls: number }[];
		/** The runs no price covers, as 'n answers'; null when none. */
		unpriced: string | null;
		/** The per-token rates every estimate uses. */
		rates: string;
	};
}

export type AnswersData =
	| {
			failed: false;
			/** What this load read: the first page reads the totals too; 'Show older' the runs only. */
			page: 'first' | 'older';
			runs: AnswerRowView[];
			/** The `before` that gives the next page; null on the last. */
			next: string | null;
			/** The first page's totals; null on a later page, and before any run. */
			totals: AnswersTotals | null;
	  }
	| { failed: true };

async function failSoft<T>(
	err: unknown,
	load: string,
	origin: UsageRequestOrigin['origin'],
	errorsDb: UsageDeps['errorsDb']
): Promise<T | { failed: true }> {
	if (isHttpError(err)) throw err;
	await recordServerError(
		{ error: err, kind: 'load', status: 500, ...origin, context: { load } },
		{ db: errorsDb }
	);
	return { failed: true };
}

export async function loadUsage(
	ownerId: string,
	{ origin }: UsageRequestOrigin,
	{ db, now = () => new Date(), errorsDb }: UsageDeps = {}
): Promise<UsageData> {
	try {
		const spent = await spentToday(ownerId, { db, now });
		const summary = await usageSummary(ownerId, { db });
		return {
			failed: false,
			today: formatCost(spent),
			limit: formatCost(DAILY_LIMITS.costMicros),
			empty: summary.runs === 0,
			allTime: formatCost(summary.costMicros),
			answers: tokenWords(summary.runs),
			wait: latencyWords(summary.latencyMs.p50),
			unpriced:
				summary.unpricedRuns > 0
					? `${UNPRICED_CAPTION} It counted ${formatCost(summary.capCostMicros)} in all.`
					: null
		};
	} catch (err) {
		return failSoft(err, 'coach-usage', origin, errorsDb);
	}
}

export async function loadAnswers(
	ownerId: string,
	{ search, origin }: UsageRequestOrigin & { search: URLSearchParams },
	{ db, now = () => new Date(), errorsDb }: UsageDeps = {}
): Promise<AnswersData> {
	try {
		const cursor = search.get('before');
		let before = cursor !== null && isUuid(cursor) ? cursor : undefined;
		const { timeZone } = await getAthleteProfile(ownerId, { db });
		let page = await listRuns(ownerId, { before }, { db });
		if (
			before !== undefined &&
			page.runs.length === 0 &&
			!(await hasRun(ownerId, before, { db }))
		) {
			// A bookmark to a run that is not the owner's: the page from the top, not a false
			// 'No coach runs yet'.
			before = undefined;
			page = await listRuns(ownerId, {}, { db });
		}
		const at = now();
		const runs = page.runs.map((run): AnswerRowView => ({
			id: run.id,
			when: runWhen(run.startedAt, at, timeZone),
			// A lookup records the model 'none': only its words are the caption.
			model:
				run.provider === 'direct'
					? stopWords(run)
					: `${run.servedModel ?? run.model} · ${stopWords(run)}`,
			how: run.status === 'completed' ? latencyWords(run.latencyMs) : statusWords(run.status),
			cost: costWords(run.costMicros)
		}));
		if (before !== undefined) {
			return { failed: false, page: 'older', runs, next: page.nextBefore, totals: null };
		}
		const summary = await usageSummary(ownerId, { db });
		const groups = statusGroups(summary.statuses);
		const totals: AnswersTotals | null =
			summary.runs === 0
				? null
				: {
						tokens: `${tokenWords(summary.tokens.inputTokens)}, ${tokenWords(summary.tokens.outputTokens)}`,
						cache:
							summary.cacheHitRatio === null
								? '—'
								: `${ratioWords(summary.cacheHitRatio)} of prompts`,
						lookups: tokenWords(summary.toolCalls),
						statuses: `${groups.completed}, ${groups.cancelled}, ${groups.rest}`,
						more: {
							cacheWritten: tokenWords(summary.tokens.cacheWriteTokens),
							modelCalls: tokenWords(summary.modelCalls),
							slowest: latencyWords(summary.latencyMs.p95),
							endings: statusCounts(summary.statuses).map(({ label, runs }) => ({ label, runs })),
							tools: summary.tools,
							unpriced:
								summary.unpricedRuns > 0
									? `${summary.unpricedRuns} ${summary.unpricedRuns === 1 ? 'answer' : 'answers'}`
									: null,
							rates: pricingCaption()
						}
					};
		return { failed: false, page: 'first', runs, next: page.nextBefore, totals };
	} catch (err) {
		return failSoft(err, 'coach-answers', origin, errorsDb);
	}
}
