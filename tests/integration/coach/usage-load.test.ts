/**
 * The usage pages' loads (src/routes/(app)/coach/usage/usage.server.ts) on real Postgres:
 * - /coach/usage: what the daily cap counts today (the owner's zone) against the $5.00 limit, and
 *   the all-time cost, answers and usual wait, which equal usageSummary's; a fresh owner is empty
 * - /coach/usage/answers: each run as words (when it started in the owner's zone, model and stop
 *   reason, latency or how it ended, cost: $0.00 for a lookup, Not priced for an unpriced model),
 *   newest first, 20 a page; `?before` reads the runs only and a cursor that is no run of the
 *   owner's (malformed, unknown, another owner's) is the first page; a lookup, which
 *   made no model call, is captioned 'No model call' alone; the first page carries the all-time rows and the numbers behind Every number
 * - another owner's runs are never read
 * - a read that fails is the page's failed state, recorded
 */
import { describe, expect, it } from 'vitest';
import { capCostMicros, costMicros, formatCost } from '../../../src/lib/domain/coach/pricing';
import type { Executor } from '../../../src/lib/server/db';
import { findErrorsByRequestId } from '../../../src/lib/server/services/errors';
import { saveBasics } from '../../../src/lib/server/services/profile/index';
import {
	finishRun,
	recordModelCall,
	recordToolCalls,
	RUN_PAGE,
	startRun,
	usageSummary,
	type ModelCallInput
} from '../../../src/lib/server/services/coach/runs';
import type { CoachDeps } from '../../../src/lib/server/services/coach/shared';
import { startOwnerTurn } from '../../../src/lib/server/services/coach/threads';
import {
	loadAnswers,
	loadUsage,
	type AnswersData,
	type UsageData
} from '../../../src/routes/(app)/coach/usage/usage.server';
import {
	latencyWords,
	pricingCaption,
	UNPRICED_CAPTION
} from '../../../src/routes/(app)/coach/[[thread]]/usage';
import { unreachableDb, withRollback } from '../helpers';
import { makeOwner, makeSecondOwner } from '../profile/fixtures';

const OPUS = 'claude-opus-5-5';
const UNPRICED = 'claude-future-x';
const ROUTE = '/(app)/coach/usage';
/** 20:00 on Tuesday 10 November 2026 in Sydney: the runs below ran at 18:00 to 18:02 that day. */
const SAME_DAY = new Date('2026-11-10T09:00:00Z');
/** 09:30 the next morning: the same runs are yesterday's. */
const NEXT_DAY = new Date('2026-11-10T22:30:00Z');

const origin = (requestId = crypto.randomUUID()) => ({
	requestId,
	method: 'GET',
	path: '/coach/usage',
	routeId: ROUTE,
	appVersion: '0.1.0+test'
});

const usage = (inputTokens: number, outputTokens: number, cacheRead = 0, cacheWrite = 0) => ({
	inputTokens,
	outputTokens,
	cacheReadTokens: cacheRead,
	cacheWriteTokens: cacheWrite
});

const call = (index: number, values: Partial<ModelCallInput>): ModelCallInput => ({
	index,
	requestId: `req_${index}`,
	model: OPUS,
	stopReason: 'end_turn',
	usage: usage(0, 0),
	ttftMs: 300,
	latencyMs: 900,
	error: null,
	...values
});

/** A clock the test moves. */
function clock(start: string) {
	let t = new Date(start).getTime();
	return { now: () => new Date(t), advance: (ms: number) => void (t += ms) };
}

async function sydneyOwner(db: Executor) {
	const id = await makeOwner(db);
	await saveBasics(
		id,
		{ name: 'Niko', weightUnit: 'kg', distanceUnit: 'km', timeZone: 'Australia/Sydney' },
		{ db }
	);
	return id;
}

/** A run on a new conversation, as a turn starts one. */
async function run(
	ownerId: string,
	deps: CoachDeps,
	start: { provider?: string; model?: string } = {}
) {
	const turn = await startOwnerTurn(
		ownerId,
		{
			clientMessageId: crypto.randomUUID(),
			text: 'How is my week going?',
			segment: { promptVersion: 'pv-1', programVersionId: null }
		},
		deps
	);
	return startRun(
		ownerId,
		{
			threadId: turn.thread.id,
			triggerMessageId: turn.message.id,
			kind: 'turn',
			provider: start.provider ?? 'mock',
			model: start.model ?? OPUS,
			effort: 'high',
			promptVersion: 'pv-1'
		},
		deps
	);
}

/**
 * Three runs a minute apart from 18:00 Sydney: two tools then an answer (two priced calls), a
 * lookup with no model call, and a refusal served by a model with no price.
 */
async function seedRuns(db: Executor, ownerId: string) {
	const at = clock('2026-11-10T07:00:00Z');
	const deps: CoachDeps = { db, now: at.now };
	const first = usage(2_000, 150, 0, 1_500);
	const second = usage(400, 300, 3_500, 0);

	const tools = await run(ownerId, deps);
	await recordModelCall(ownerId, tools.id, call(0, { usage: first, stopReason: 'tool_use' }), deps);
	const tool = (name: string) => ({
		callIndex: 0,
		toolUseId: `toolu_${crypto.randomUUID()}`,
		name,
		status: 'succeeded' as const,
		input: {},
		output: { items: [] },
		errorCode: null,
		truncated: false,
		startedAt: at.now(),
		durationMs: 40
	});
	await recordToolCalls(
		ownerId,
		tools.id,
		[tool('get_training_load'), tool('get_performance_trends')],
		deps
	);
	await recordModelCall(ownerId, tools.id, call(1, { usage: second }), deps);
	at.advance(2_400);
	await finishRun(ownerId, tools.id, { status: 'completed', ttftMs: 300 }, deps);

	at.advance(60_000);
	const direct = await run(ownerId, deps, { provider: 'direct', model: 'none' });
	at.advance(35);
	await finishRun(ownerId, direct.id, { status: 'completed' }, deps);

	at.advance(60_000);
	const declined = await run(ownerId, deps);
	const refused = usage(1_000, 20);
	await recordModelCall(
		ownerId,
		declined.id,
		call(0, {
			model: UNPRICED,
			usage: refused,
			stopReason: 'refusal',
			stopDetails: { category: 'cyber' }
		}),
		deps
	);
	at.advance(1_200);
	await finishRun(ownerId, declined.id, { status: 'refused' }, deps);

	return {
		ids: { tools: tools.id, direct: direct.id, declined: declined.id },
		toolsCost: costMicros(first, OPUS)! + costMicros(second, OPUS)!,
		declinedCap: capCostMicros(refused, UNPRICED)
	};
}

async function readyUsage(promise: Promise<UsageData>) {
	const data = await promise;
	if (data.failed) throw new Error('expected Usage, got its load failure');
	return data;
}

async function readyAnswers(promise: Promise<AnswersData>) {
	const data = await promise;
	if (data.failed) throw new Error('expected Every answer, got its load failure');
	return data;
}

const usageOf = (db: Executor, owner: string, now = SAME_DAY) =>
	loadUsage(owner, { origin: origin() }, { db, now: () => now });

const answersOf = (db: Executor, owner: string, query = '', now = NEXT_DAY) =>
	loadAnswers(
		owner,
		{ search: new URLSearchParams(query), origin: origin() },
		{ db, now: () => now }
	);

describe('Usage (/coach/usage)', () => {
	it('reads a fresh owner as $0.00 of the $5.00 limit, with no runs yet', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			expect(await usageOf(db, owner)).toEqual({
				failed: false,
				today: '$0.00',
				limit: '$5.00',
				empty: true,
				allTime: '$0.00',
				answers: '0',
				wait: '—',
				unpriced: null
			});
		});
	});

	it('shows what the daily cap counts today, and the all-time rows usageSummary holds', async () => {
		await withRollback(async (db) => {
			const owner = await sydneyOwner(db);
			const seeded = await seedRuns(db, owner);
			const summary = await usageSummary(owner, { db });
			const data = await readyUsage(usageOf(db, owner));
			// The cap counts the unpriced refusal at the highest known rate.
			expect(data.today).toBe(formatCost(seeded.toolsCost + seeded.declinedCap));
			expect(data.limit).toBe('$5.00');
			expect(data.empty).toBe(false);
			expect(data.allTime).toBe(formatCost(summary.costMicros));
			expect(data.allTime).toBe(formatCost(seeded.toolsCost));
			expect(data.answers).toBe('3');
			expect(data.wait).toBe(latencyWords(summary.latencyMs.p50));
			expect(data.unpriced).toBe(
				`${UNPRICED_CAPTION} It counted ${formatCost(seeded.toolsCost + seeded.declinedCap)} in all.`
			);
		});
	});

	it('starts today again at the owner’s midnight, not UTC’s', async () => {
		await withRollback(async (db) => {
			const owner = await sydneyOwner(db);
			await seedRuns(db, owner);
			// 09:30 on the 11th in Sydney: the 10th's calls are yesterday's, though allTime keeps them.
			const data = await readyUsage(usageOf(db, owner, NEXT_DAY));
			expect(data.today).toBe('$0.00');
			expect(data.answers).toBe('3');
		});
	});

	it('leaves out the unpriced caption when every run is priced', async () => {
		await withRollback(async (db) => {
			const owner = await sydneyOwner(db);
			const deps: CoachDeps = { db, now: () => new Date('2026-11-10T07:00:00Z') };
			const priced = await run(owner, deps);
			await recordModelCall(owner, priced.id, call(0, { usage: usage(1_000, 100) }), deps);
			await finishRun(owner, priced.id, { status: 'completed', ttftMs: 300 }, deps);
			const data = await readyUsage(usageOf(db, owner));
			expect(data.unpriced).toBeNull();
			expect(data.allTime).toBe(formatCost(costMicros(usage(1_000, 100), OPUS)!));
		});
	});

	it('reads only the owner’s runs', async () => {
		await withRollback(async (db) => {
			const me = await sydneyOwner(db);
			const someone = await makeSecondOwner(db);
			await seedRuns(db, someone);
			const data = await readyUsage(usageOf(db, me));
			expect(data).toMatchObject({ today: '$0.00', empty: true, answers: '0' });
		});
	});
});

describe('Every answer (/coach/usage/answers)', () => {
	it('says nothing for a fresh owner: no runs and no totals', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			expect(await answersOf(db, owner)).toEqual({
				failed: false,
				page: 'first',
				runs: [],
				next: null,
				totals: null
			});
		});
	});

	it('writes each run newest first as its day and time, model, how it went and what it cost', async () => {
		await withRollback(async (db) => {
			const owner = await sydneyOwner(db);
			const seeded = await seedRuns(db, owner);
			const today = await readyAnswers(answersOf(db, owner, '', SAME_DAY));
			expect(today.page).toBe('first');
			expect(today.next).toBeNull();
			expect(today.runs).toEqual([
				{
					id: seeded.ids.declined,
					when: 'Today, 18:02',
					model: `${UNPRICED} · Declined · cyber`,
					how: 'Declined',
					cost: 'Not priced'
				},
				{
					id: seeded.ids.direct,
					when: 'Today, 18:01',
					model: 'No model call',
					how: '35 ms',
					cost: '$0.00'
				},
				{
					id: seeded.ids.tools,
					when: 'Today, 18:00',
					model: `${OPUS} · Finished`,
					how: '2.4 s',
					cost: formatCost(seeded.toolsCost)
				}
			]);
			// The next morning the same runs are yesterday's, in the owner's zone.
			const next = await readyAnswers(answersOf(db, owner));
			expect(next.runs.map((each) => each.when)).toEqual([
				'Yesterday, 18:02',
				'Yesterday, 18:01',
				'Yesterday, 18:00'
			]);
		});
	});

	it('adds up the first page: tokens, the cache, lookups and endings, and the numbers behind Every number', async () => {
		await withRollback(async (db) => {
			const owner = await sydneyOwner(db);
			await seedRuns(db, owner);
			const summary = await usageSummary(owner, { db });
			const { totals } = await readyAnswers(answersOf(db, owner));
			// 3,400 in and 470 out; 3,500 read of 8,400 prompt tokens; two lookups made by the tools.
			expect(totals).toEqual({
				tokens: '3,400, 470',
				cache: '42% of prompts',
				lookups: '2',
				statuses: '2, 0, 1',
				more: {
					cacheWritten: '1,500',
					modelCalls: '3',
					slowest: latencyWords(summary.latencyMs.p95),
					endings: [
						{ label: 'Completed', runs: 2 },
						{ label: 'Declined', runs: 1 }
					],
					tools: [
						{ name: 'get_performance_trends', calls: 1 },
						{ name: 'get_training_load', calls: 1 }
					],
					unpriced: '1 answer',
					rates: pricingCaption()
				}
			});
		});
	});

	it('pages 20 at a time: ?before reads the runs after it alone, and a malformed cursor is the first page', async () => {
		await withRollback(async (db) => {
			const owner = await sydneyOwner(db);
			const at = clock('2026-11-10T07:00:00Z');
			const deps: CoachDeps = { db, now: at.now };
			const ids: string[] = [];
			for (let i = 0; i < RUN_PAGE.default + 1; i++) {
				const lookup = await run(owner, deps, { provider: 'direct', model: 'none' });
				at.advance(1_000);
				await finishRun(owner, lookup.id, { status: 'completed' }, deps);
				at.advance(59_000);
				ids.unshift(lookup.id); // newest first
			}
			const first = await readyAnswers(answersOf(db, owner));
			expect(first.page).toBe('first');
			expect(first.runs.map((each) => each.id)).toEqual(ids.slice(0, RUN_PAGE.default));
			expect(first.next).toBe(ids[RUN_PAGE.default - 1]);
			expect(first.totals).not.toBeNull();

			const older = await readyAnswers(answersOf(db, owner, `before=${first.next}`));
			expect(older.page).toBe('older');
			expect(older.runs.map((each) => each.id)).toEqual([ids[RUN_PAGE.default]]);
			expect(older.next).toBeNull();
			expect(older.totals).toBeNull();

			const malformed = await readyAnswers(answersOf(db, owner, 'before=not-a-run'));
			expect(malformed.page).toBe('first');
			expect(malformed.runs).toHaveLength(RUN_PAGE.default);
		});
	});

	it('reads only the owner’s runs', async () => {
		await withRollback(async (db) => {
			const me = await sydneyOwner(db);
			const someone = await makeSecondOwner(db);
			const theirs = await seedRuns(db, someone);
			const data = await readyAnswers(answersOf(db, me));
			expect(data.runs).toEqual([]);
			expect(data.totals).toBeNull();
			// Another owner's run id as a cursor reads nothing of theirs.
			const cursor = await readyAnswers(answersOf(db, me, `before=${theirs.ids.direct}`));
			expect(cursor.runs).toEqual([]);
		});
	});

	it('reads a cursor that is no run of the owner’s as the first page, with its totals', async () => {
		await withRollback(async (db) => {
			const me = await sydneyOwner(db);
			const someone = await makeSecondOwner(db);
			const mine = await seedRuns(db, me);
			const theirs = await seedRuns(db, someone);
			const top = await readyAnswers(answersOf(db, me));
			expect(top.page).toBe('first');
			expect(top.totals).not.toBeNull();
			// An unknown run and another owner's both read as the top of the list, not as 'No coach
			// runs yet': a bookmark to a run that is not there still opens the page.
			for (const cursor of [crypto.randomUUID(), theirs.ids.direct]) {
				const data = await readyAnswers(answersOf(db, me, `before=${cursor}`));
				expect(data, cursor).toEqual(top);
				expect(data.runs.map((each) => each.id)).toEqual([
					mine.ids.declined,
					mine.ids.direct,
					mine.ids.tools
				]);
			}
			// The owner's own oldest run as a cursor has nothing older: an older page with no rows,
			// not the top again.
			const last = await readyAnswers(answersOf(db, me, `before=${mine.ids.tools}`));
			expect(last).toMatchObject({ page: 'older', runs: [], next: null, totals: null });
		});
	});
});

describe('the usage loads when the database cannot be read', () => {
	it('answer with their failed state, and record each failure', async () => {
		const broken = unreachableDb();
		try {
			await withRollback(async (tx) => {
				const usageRequest = origin();
				expect(
					await loadUsage(
						crypto.randomUUID(),
						{ origin: usageRequest },
						{ db: broken.db, errorsDb: tx }
					)
				).toEqual({ failed: true });
				const [usageError] = await findErrorsByRequestId(usageRequest.requestId, { db: tx });
				expect(usageError).toMatchObject({
					kind: 'load',
					status: 500,
					routeId: ROUTE,
					context: expect.objectContaining({ load: 'coach-usage' })
				});

				const answersRequest = origin();
				expect(
					await loadAnswers(
						crypto.randomUUID(),
						{ search: new URLSearchParams(), origin: answersRequest },
						{ db: broken.db, errorsDb: tx }
					)
				).toEqual({ failed: true });
				const [answersError] = await findErrorsByRequestId(answersRequest.requestId, { db: tx });
				expect(answersError).toMatchObject({
					kind: 'load',
					status: 500,
					context: expect.objectContaining({ load: 'coach-answers' })
				});
			});
		} finally {
			await broken.close();
		}
	});
});
