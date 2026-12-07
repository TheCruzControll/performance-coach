/**
 * The Coach screen's load (src/routes/(app)/coach/[[thread]]/coach.server.ts) and History's
 * (src/routes/(app)/coach/history/history.server.ts) on real Postgres:
 * - /coach: the prefill an entry point sent, and a review's 'Discuss with your coach' entry (from
 *   weekly_review, ref review:<key>) kept only for the owner's own review, and stored on the
 *   conversation its first turn starts. It reads no list.
 * - /coach/history: the proposals waiting for the owner, the open conversations newest first and
 *   the newest decided proposals, each with its day or where it ended in the owner's zone, and
 *   today's spend; ?before pages the conversations on and ?past the decided proposals, each
 *   reading its own list only; a malformed cursor is the first page; ?from leads `‹ Coach` back
 *   to a conversation; archived ones are not listed.
 * - /coach/<id>: the conversation's shown messages in order, through the threads service, and
 *   whether it is archived (read-only until unarchived). A weigh-in the coach logged in a run shows
 *   its Undo card after that run's answer, while the weigh-in still holds the run's write.
 * - A malformed or unknown id, or someone else's conversation, is the 404 page.
 * - A read that fails is the screen's load-failed state, recorded.
 */
import { eq, sql } from 'drizzle-orm';
import { isHttpError } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import { coachThreads, type Executor } from '../../../src/lib/server/db';
import { findErrorsByRequestId } from '../../../src/lib/server/services/errors';
import { resolveKeys } from '../../../src/lib/server/services/exercises/index';
import { saveBasics } from '../../../src/lib/server/services/profile/index';
import {
	acceptProposal,
	createProposal,
	rejectProposal
} from '../../../src/lib/server/services/coach/proposals';
import { createWeeklyReview } from '../../../src/lib/server/services/reviews';
import { logWeight, undoCoachWeight } from '../../../src/lib/server/services/weight/index';
import { atLocal } from '../../../src/lib/server/test-support/analytics-fixtures/dashboards';
import { seedAnalyticsFixture } from '../../../src/lib/server/test-support/analytics-fixtures/index';
import {
	appendTurnStep,
	archiveThread,
	listThreads,
	renameThread,
	startOwnerTurn,
	THREAD_PAGE,
	unarchiveThread
} from '../../../src/lib/server/services/coach/threads';
import {
	loadCoachScreen,
	type CoachScreenData
} from '../../../src/routes/(app)/coach/[[thread]]/coach.server';
import {
	HISTORY_PAST,
	loadHistory,
	type HistoryData
} from '../../../src/routes/(app)/coach/history/history.server';
import { unreachableDb, withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const ROUTE = '/(app)/coach/[[thread]]';
const SEGMENT = { promptVersion: 'pv-0000000000000001', programVersionId: null };
const RUN = '0b6f6a52-1c55-4d2e-9a52-6d1f1e0c2a11';
const CONTEXT = [{ type: 'text', text: '{"date":"2026-11-10"}' }];
/** 09:30 on Wednesday 11 November 2026 in Sydney. */
const NOW = new Date('2026-11-10T22:30:00Z');

const origin = (requestId = crypto.randomUUID()) => ({
	requestId,
	method: 'GET',
	path: '/coach',
	routeId: ROUTE,
	appVersion: '0.1.0+test'
});

const load = (db: Executor, owner: string, thread?: string, query = '') =>
	loadCoachScreen(
		owner,
		{ thread, search: new URLSearchParams(query), origin: origin() },
		{ db, now: () => NOW }
	);

async function ready(promise: Promise<CoachScreenData>) {
	const data = await promise;
	if (data.failed) throw new Error('expected the Coach screen, got its load failure');
	return data;
}

const history = (db: Executor, owner: string, query = '') =>
	loadHistory(
		owner,
		{ search: new URLSearchParams(query), origin: origin() },
		{ db, now: () => NOW }
	);

async function readyHistory(promise: Promise<HistoryData>) {
	const data = await promise;
	if (data.failed) throw new Error('expected History, got its load failure');
	return data;
}

async function status(promise: Promise<unknown>): Promise<number> {
	const error = await promise.then(
		() => null,
		(err: unknown) => err
	);
	if (!isHttpError(error)) throw new Error(`expected an HTTP error, got ${String(error)}`);
	return error.status;
}

/** An owner in Sydney. */
async function owner(db: Executor) {
	const id = await makeOwner(db);
	await saveBasics(
		id,
		{ name: 'Niko', weightUnit: 'kg', distanceUnit: 'km', timeZone: 'Australia/Sydney' },
		{ db }
	);
	return id;
}

/** A conversation whose one message was sent at `at`. */
async function ask(db: Executor, ownerId: string, text: string, at: string) {
	const { thread } = await startOwnerTurn(
		ownerId,
		{ clientMessageId: crypto.randomUUID(), text, segment: SEGMENT },
		{ db, now: () => new Date(at) }
	);
	return thread.id;
}

const block = (text: string) => ({
	block: 0,
	kind: 'note',
	method: null,
	ast: [{ type: 'text', text }],
	sources: [],
	grounded: true
});

/** Preference proposals need no program: each differs by its reason, so none is a duplicate. */
async function propose(db: Executor, ownerId: string, title: string, at: string) {
	const bench = (await resolveKeys(['bench_press'], { db })).get('bench_press')!.id;
	const { proposal } = await createProposal(
		ownerId,
		{
			proposal: {
				kind: 'preference_update',
				title,
				rationale: 'It suits your shoulders.',
				payload: { exerciseId: bench, sentiment: 'like', reason: title }
			}
		},
		{ db, now: () => new Date(at) }
	);
	return proposal.id;
}

describe('History', () => {
	it('lists the waiting proposals, the open conversations and the decided ones, each with its day or where it ended', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const older = await ask(db, me, 'What should I focus on next week?', '2026-11-08T23:00:00Z');
			const yesterday = await ask(db, me, 'Should I deload?', '2026-11-10T07:40:00Z');
			const today = await ask(db, me, 'How is my bench?', '2026-11-10T20:05:00Z');
			await archiveThread(me, await ask(db, me, 'Archived', '2026-11-10T21:00:00Z'), { db });
			const weekend = await ask(db, me, 'Weekend question', '2026-11-07T20:00:00Z');
			const waiting = await propose(db, me, 'Like bench', '2026-11-10T08:00:00Z');
			const declined = await propose(db, me, 'Like squat', '2026-11-09T08:00:00Z');
			const taken = await propose(db, me, 'Like row', '2026-11-08T08:00:00Z');
			const at = { db, now: () => new Date('2026-11-10T21:30:00Z') };
			await rejectProposal(me, declined, {}, at);
			await acceptProposal(me, taken, at);

			const data = await readyHistory(history(db, me));
			expect(data).toMatchObject({ failed: false, page: 'all', next: null, pastNext: null });
			// The day in Sydney: 21:30Z on the 10th is 08:30 on the 11th.
			expect(data.waiting).toEqual([{ id: waiting, title: 'Like bench', value: 'Yesterday' }]);
			expect(data.threads).toEqual([
				{ id: today, title: 'How is my bench?', value: 'Today' },
				{ id: yesterday, title: 'Should I deload?', value: 'Yesterday' },
				{ id: older, title: 'What should I focus on next week?', value: 'Monday' },
				{ id: weekend, title: 'Weekend question', value: 'Sunday' }
			]);
			expect(data.past).toEqual([
				{ id: declined, title: 'Like squat', value: 'Not now' },
				{ id: taken, title: 'Like row', value: 'Accepted' }
			]);
			expect(data.spentToday).toBe('$0.00');
			expect(data.back).toBe('/coach');
		});
	});

	it('leaves a list empty when it has nothing, for an owner with no conversation or proposal', async () => {
		await withRollback(async (db) => {
			const data = await readyHistory(history(db, await owner(db)));
			expect(data).toMatchObject({
				page: 'all',
				waiting: [],
				threads: [],
				past: [],
				next: null,
				pastNext: null,
				spentToday: '$0.00'
			});
		});
	});

	it('shows the newest five decided proposals, and ?past pages on from there, reading that list only', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const ids: string[] = [];
			for (let n = 0; n < HISTORY_PAST + 2; n++) {
				const id = await propose(
					db,
					me,
					`Like ${n}`,
					new Date(NOW.getTime() - 3_600_000 * (n + 1)).toISOString()
				);
				await rejectProposal(
					me,
					id,
					{},
					{ db, now: () => new Date(NOW.getTime() - 60_000 * (n + 1)) }
				);
				ids.push(id);
			}
			await ask(db, me, 'Still here', '2026-11-10T20:05:00Z');
			await propose(db, me, 'Still waiting', '2026-11-10T08:00:00Z');

			const first = await readyHistory(history(db, me));
			expect(first.past.map((row) => row.id)).toEqual(ids.slice(0, HISTORY_PAST));
			expect(first.pastNext).toBe(ids[HISTORY_PAST - 1]);

			const second = await readyHistory(history(db, me, `past=${first.pastNext}`));
			expect(second).toMatchObject({ page: 'past', waiting: [], threads: [], next: null });
			expect(second.past.map((row) => row.id)).toEqual(ids.slice(HISTORY_PAST));
			expect(second.pastNext).toBeNull();

			// A malformed cursor is the first page.
			const malformed = await readyHistory(history(db, me, 'past=nope'));
			expect(malformed).toMatchObject({ page: 'all' });
			expect(malformed.past.map((row) => row.id)).toEqual(first.past.map((row) => row.id));
		});
	});

	it('pages the conversations on from ?before, reading that list only, and starts again from a malformed cursor', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const ids: string[] = [];
			for (let n = 0; n <= THREAD_PAGE.default; n++) {
				const at = new Date(NOW.getTime() - (n + 1) * 60_000).toISOString();
				ids.push(await ask(db, me, `Question ${n}`, at));
			}
			await propose(db, me, 'Still waiting', '2026-11-10T08:00:00Z');

			const first = await readyHistory(history(db, me));
			expect(first.threads.map((t) => t.id)).toEqual(ids.slice(0, THREAD_PAGE.default));
			expect(first.next).toBe(ids[THREAD_PAGE.default - 1]);
			expect(first.waiting).toHaveLength(1);

			const second = await readyHistory(history(db, me, `before=${first.next}`));
			expect(second).toMatchObject({ page: 'threads', waiting: [], past: [], pastNext: null });
			expect(second.threads.map((t) => t.id)).toEqual([ids[THREAD_PAGE.default]]);
			expect(second.next).toBeNull();

			const malformed = await readyHistory(history(db, me, 'before=nope'));
			expect(malformed.threads.map((t) => t.id)).toEqual(first.threads.map((t) => t.id));
			expect(malformed.page).toBe('all');
		});
	});

	it('leads back to the conversation it was opened from, and to the greeting from anything else', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const thread = await ask(db, me, 'Hi', '2026-11-10T20:05:00Z');
			expect((await readyHistory(history(db, me, `from=${thread}`))).back).toBe(`/coach/${thread}`);
			// A conversation that is not the owner's is its own page's 404, not History's.
			const other = crypto.randomUUID();
			expect((await readyHistory(history(db, me, `from=${other}`))).back).toBe(`/coach/${other}`);
			for (const from of ['nope', '', '../coach', `${thread}/x`]) {
				expect((await readyHistory(history(db, me, `from=${from}`))).back).toBe('/coach');
			}
		});
	});
});

describe('the Coach screen', () => {
	it('keeps a review’s Discuss entry for the owner’s own review, stored by its first turn', async () => {
		await withRollback(async (db) => {
			const reviewed = '2026-11-09';
			const at = atLocal('2026-11-17', '12:00', 'America/Los_Angeles');
			const me = await makeOwner(db);
			await seedAnalyticsFixture(
				me,
				'week-complete',
				{ timeZone: 'America/Los_Angeles', now: at },
				{ db }
			);
			await createWeeklyReview(
				me,
				{ weekStartsOn: reviewed, today: '2026-11-17' },
				{ db, now: () => at }
			);
			const text = 'Can we go through my weekly review?';
			const query = (ref: string) =>
				new URLSearchParams({ ask: text, from: 'weekly_review', ref }).toString();
			const bare = { text, from: null, label: null, ref: null };

			const prefill = (await ready(load(db, me, undefined, query(`review:w-${reviewed}`)))).prefill;
			expect(prefill).toEqual({
				text,
				from: 'weekly_review',
				label: 'From your weekly review',
				ref: { type: 'review', id: `w-${reviewed}` }
			});
			const { thread } = await startOwnerTurn(
				me,
				{
					clientMessageId: crypto.randomUUID(),
					text: prefill!.text,
					entry: { from: prefill!.from!, ref: prefill!.ref },
					segment: SEGMENT
				},
				{ db, now: () => NOW }
			);
			const [stored] = await db.select().from(coachThreads).where(eq(coachThreads.id, thread.id));
			expect(stored!.entry).toEqual({
				from: 'weekly_review',
				ref: { type: 'review', id: `w-${reviewed}` }
			});
			// A normal conversation, listed in Recent.
			expect((await listThreads(me, {}, { db })).threads.map((t) => t.id)).toEqual([thread.id]);

			// Someone else's review (one database holds one owner: anyone else's id owns none), a
			// week with no review, an unknown cycle review: the question alone.
			const someone = await load(db, crypto.randomUUID(), undefined, query(`review:w-${reviewed}`));
			expect(someone.prefill).toEqual(bare);
			expect((await ready(load(db, me, undefined, query('review:w-2026-11-02')))).prefill).toEqual(
				bare
			);
			const cycle = query(`review:c-${crypto.randomUUID()}`);
			expect((await ready(load(db, me, undefined, cycle))).prefill).toEqual(bare);
			// A review's entry with no ref, or with a ref that is not a review: the question alone.
			const noRef = new URLSearchParams({ ask: text, from: 'cycle_review' }).toString();
			expect((await ready(load(db, me, undefined, noRef))).prefill).toEqual(bare);
			const workout = query(`workout:${crypto.randomUUID()}`);
			expect((await ready(load(db, me, undefined, workout))).prefill).toEqual(bare);
		});
	});

	it('carries the prefill an entry point sent, on /coach only', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const query = 'ask=How%20did%20it%20go%3F&from=workout';
			expect((await ready(load(db, me, undefined, query))).prefill).toEqual({
				text: 'How did it go?',
				from: 'workout',
				label: 'From your workout',
				ref: null
			});
			const thread = await ask(db, me, 'Hi', '2026-11-10T20:05:00Z');
			expect((await ready(load(db, me, thread, query))).prefill).toBeNull();
		});
	});

	it('opens a conversation with its shown messages, in order', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const thread = await ask(db, me, 'How is my bench?', '2026-11-10T20:05:00Z');
			await appendTurnStep(
				me,
				thread,
				{
					runId: RUN,
					context: CONTEXT,
					assistant: {
						content: [{ type: 'text', text: 'Up 5 kg.' }],
						display: { blocks: [block('Up 5 kg.')] }
					}
				},
				{ db }
			);

			const data = await ready(load(db, me, thread));
			// The owner's message carries the id it was sent with, for Retry.
			const [sent] = (
				await db.execute(
					sql`select client_message_id::text as "sentWith" from coach_messages
					where thread_id = ${thread} and kind = 'owner_message'`
				)
			).rows as { sentWith: string }[];
			expect(data.thread).toEqual({
				id: thread,
				title: 'How is my bench?',
				archived: false,
				archivedOn: null,
				named: false,
				messages: [
					{
						id: expect.any(String),
						from: 'owner',
						text: 'How is my bench?',
						clientId: sent!.sentWith
					},
					{
						id: expect.any(String),
						from: 'coach',
						blocks: [block('Up 5 kg.')],
						ended: null,
						retryable: false
					}
				]
			});
		});
	});

	it('shows the Undo card of a weigh-in its run logged after that answer, until Undo takes it back', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const thread = await ask(db, me, 'I weighed 82.4 this morning', '2026-11-10T20:05:00Z');
			await appendTurnStep(
				me,
				thread,
				{
					runId: RUN,
					context: CONTEXT,
					assistant: {
						content: [{ type: 'text', text: 'Logged it.' }],
						display: { blocks: [block('Logged it.')] }
					}
				},
				{ db }
			);
			// The coach's write, as its tool makes it: source coach, under the run.
			const { entry } = await logWeight(
				me,
				{ value: 82.4, unit: 'kg', measuredOn: '2026-11-11' },
				{ db, now: () => NOW, source: 'coach', runId: RUN }
			);

			const shown = (await ready(load(db, me, thread))).thread!.messages;
			expect(shown.map((message) => message.from)).toEqual(['owner', 'coach', 'recorded']);
			// Sydney's today is 11 November, so the card says so.
			expect(shown[2]).toEqual({
				id: `weigh-in:${entry.id}:${RUN}`,
				from: 'recorded',
				entryId: entry.id,
				runId: RUN,
				label: 'Logged 82.4 kg for today'
			});

			await undoCoachWeight(me, entry.id, RUN, { db, now: () => NOW });
			const after = (await ready(load(db, me, thread))).thread!.messages;
			expect(after.map((message) => message.from)).toEqual(['owner', 'coach']);
		});
	});

	it('opens an archived conversation marked archived, with its messages, until it is unarchived', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const thread = await ask(db, me, 'Old question', '2026-11-10T20:05:00Z');
			await archiveThread(me, thread, { db });
			const archived = (await ready(load(db, me, thread))).thread!;
			expect([archived.archived, archived.messages.map((m) => m.from)]).toEqual([true, ['owner']]);
			await unarchiveThread(me, thread, { db });
			const open = (await ready(load(db, me, thread))).thread!;
			expect([open.archived, open.archivedOn]).toEqual([false, null]);
		});
	});

	it('says when an archived conversation was archived, in the owner’s zone (v2/20e)', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const thread = await ask(db, me, 'Old question', '2026-11-10T20:05:00Z');
			const archivedOn = async (at: string) => {
				await archiveThread(me, thread, { db, now: () => new Date(at) });
				const view = (await ready(load(db, me, thread))).thread!;
				await unarchiveThread(me, thread, { db });
				return view.archivedOn;
			};
			// NOW is 09:30 on Wednesday 11 November in Sydney.
			expect(await archivedOn('2026-11-10T21:00:00Z')).toBe('Archived today.');
			expect(await archivedOn('2026-11-10T07:00:00Z')).toBe('Archived yesterday.');
			expect(await archivedOn('2026-10-12T10:00:00Z')).toBe('Archived on 12 Oct.');
			expect(await archivedOn('2025-10-21T10:00:00Z')).toBe('Archived on 21 Oct 2025.');
		});
	});

	it('says a conversation is named only once the owner has renamed it (v2/20d)', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const thread = await ask(db, me, 'How is my bench?', '2026-11-10T20:05:00Z');
			const given = (await ready(load(db, me, thread))).thread!;
			expect([given.title, given.named]).toEqual(['How is my bench?', false]);
			await renameThread(me, thread, 'Bench block', { db });
			const named = (await ready(load(db, me, thread))).thread!;
			expect([named.title, named.named]).toEqual(['Bench block', true]);
		});
	});

	it('answers 404 for a malformed or unknown id, and for someone else’s conversation', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const mine = await ask(db, me, 'Mine', '2026-11-10T20:05:00Z');
			expect(await status(load(db, me, 'not-a-uuid'))).toBe(404);
			expect(await status(load(db, me, crypto.randomUUID()))).toBe(404);
			// One database holds one owner: anyone else's id finds none of the owner's threads.
			expect(await status(load(db, crypto.randomUUID(), mine))).toBe(404);
			expect((await ready(load(db, me, mine))).thread?.id).toBe(mine);
		});
	});

	it('fails soft when the database cannot be reached, and records the failure', async () => {
		const broken = unreachableDb();
		try {
			await withRollback(async (tx) => {
				// History: the list is the page's failure, with Retry.
				const request = origin();
				const list = await loadHistory(
					crypto.randomUUID(),
					{ search: new URLSearchParams(), origin: request },
					{ db: broken.db, errorsDb: tx }
				);
				expect(list).toEqual({ failed: true, back: '/coach' });
				const recorded = await findErrorsByRequestId(request.requestId, { db: tx });
				expect(recorded).toHaveLength(1);
				expect(recorded[0]).toMatchObject({
					kind: 'load',
					status: 500,
					routeId: ROUTE,
					context: expect.objectContaining({ load: 'coach' })
				});

				// A conversation: its load is the failure, with its question kept in the composer.
				const opened = origin();
				const data = await loadCoachScreen(
					crypto.randomUUID(),
					{ thread: crypto.randomUUID(), search: new URLSearchParams('ask=Hi'), origin: opened },
					{ db: broken.db, errorsDb: tx }
				);
				expect(data).toEqual({ failed: true, prefill: null });
				expect(await findErrorsByRequestId(opened.requestId, { db: tx })).toHaveLength(1);

				// /coach reads nothing but a review's entry, which is dropped when it cannot be
				// checked: the greeting still shows, with the question in the composer.
				const review = origin();
				const greeting = await loadCoachScreen(
					crypto.randomUUID(),
					{
						thread: undefined,
						search: new URLSearchParams('ask=Hi&from=weekly_review&ref=review%3Aw-2026-11-09'),
						origin: review
					},
					{ db: broken.db, errorsDb: tx }
				);
				expect(greeting).toEqual({
					failed: false,
					thread: null,
					prefill: { text: 'Hi', from: null, label: null, ref: null }
				});
				expect(await findErrorsByRequestId(review.requestId, { db: tx })).toHaveLength(1);
			});
		} finally {
			await broken.close();
		}
	});
});
