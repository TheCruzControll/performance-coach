/**
 * A proposal's page load (src/routes/(app)/coach/proposals/[[id]]/inbox.server.ts) on real
 * Postgres, through the proposals service:
 * - /coach/proposals/<id> is that proposal's detail, with the owner's reason for a rejection and
 *   its dates in words in the owner's zone
 * - the list is History's (v2/20f), so /coach/proposals goes there and the load reads no list
 * - the list beside a proposal leads back to the conversation that opened it (`?from=chat`)
 * - a malformed or unknown id, or someone else's proposal, is the 404 page
 * - a read that fails is the screen's load-failed state, recorded
 *
 * Preference proposals need no program: each differs by its reason, so none is a duplicate.
 */
import { isHttpError, isRedirect } from '@sveltejs/kit';
import { describe, expect, it } from 'vitest';
import type { Executor } from '../../../src/lib/server/db';
import { findErrorsByRequestId } from '../../../src/lib/server/services/errors';
import { resolveKeys } from '../../../src/lib/server/services/exercises/index';
import { saveBasics } from '../../../src/lib/server/services/profile/index';
import { createProposal, rejectProposal } from '../../../src/lib/server/services/coach/proposals';
import type { CoachDeps } from '../../../src/lib/server/services/coach/shared';
import {
	historySearch,
	leaveForHistory,
	loadInbox,
	type InboxData
} from '../../../src/routes/(app)/coach/proposals/[[id]]/inbox.server';
import { unreachableDb, withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const ROUTE = '/(app)/coach/proposals/[[id]]';
/** 19:00 on Monday 9 November 2026 in Sydney, a second later at each read. */
const START = new Date('2026-11-09T08:00:00Z');

const origin = (requestId = crypto.randomUUID()) => ({
	requestId,
	method: 'GET',
	path: '/coach/proposals',
	routeId: ROUTE,
	appVersion: '0.1.0+test'
});

/** An owner in Sydney, and a clock that moves a second each read so proposals are in order. */
async function owner(db: Executor) {
	const ownerId = await makeOwner(db);
	await saveBasics(
		ownerId,
		{ name: 'Niko', weightUnit: 'kg', distanceUnit: 'km', timeZone: 'Australia/Sydney' },
		{ db }
	);
	let t = START.getTime();
	const deps: CoachDeps = { db, now: () => new Date((t += 1000)) };
	const bench = (await resolveKeys(['bench_press'], { db })).get('bench_press')!.id;
	/** `count` proposals titled `${prefix} 1…count`, oldest first; their ids. */
	const propose = async (prefix: string, count: number) => {
		const ids: string[] = [];
		for (let i = 1; i <= count; i++) {
			const { proposal } = await createProposal(
				ownerId,
				{
					proposal: {
						kind: 'preference_update',
						title: `${prefix} ${i}`,
						rationale: 'It suits your shoulders.',
						payload: { exerciseId: bench, sentiment: 'like', reason: `${prefix} ${i}` }
					}
				},
				deps
			);
			ids.push(proposal.id);
		}
		return ids;
	};
	return { ownerId, deps, propose };
}

const load = (db: Executor, ownerId: string, id: string) =>
	loadInbox(ownerId, { id, origin: origin() }, { db });

async function ready(promise: Promise<InboxData>) {
	const data = await promise;
	if (data.state !== 'ready') throw new Error('expected the inbox, got its load failure');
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

describe('the list of proposals, which is History’s', () => {
	it('sends /coach/proposals, with or without ?show=, to History, and keeps a proposal’s own page', () => {
		let thrown: unknown;
		try {
			leaveForHistory(undefined);
		} catch (err) {
			thrown = err;
		}
		expect(isRedirect(thrown)).toBe(true);
		expect(thrown).toMatchObject({ status: 307, location: '/coach/history' });
		expect(() => leaveForHistory(crypto.randomUUID())).not.toThrow();
	});
});

describe('the list beside a proposal', () => {
	const detail = (threadId: string | null) =>
		({
			state: 'ready',
			detail: { card: {}, kind: 'workout_update', dates: [], note: null, threadId }
		}) as unknown as InboxData;

	it('leads back to the conversation that opened the proposal, and otherwise to the greeting', () => {
		const thread = crypto.randomUUID();
		expect(historySearch('chat', detail(thread)).get('from')).toBe(thread);
		// Not opened from a conversation, a review's proposal with none, or a read that failed.
		expect(historySearch(null, detail(thread)).get('from')).toBeNull();
		expect(historySearch('chat', detail(null)).get('from')).toBeNull();
		expect(historySearch('chat', { state: 'failed' }).get('from')).toBeNull();
	});
});

describe('A proposal’s page load', () => {
	it('opens a proposal’s detail, with the owner’s reason for a rejection', async () => {
		await withRollback(async (db) => {
			const { ownerId, deps, propose } = await owner(db);
			const [rejected, open] = await propose('Like bench', 2);
			await rejectProposal(ownerId, rejected!, { reason: 'My shoulder disagrees' }, deps);

			const data = await ready(load(db, ownerId, rejected!));
			expect(data).not.toHaveProperty('rows');
			expect(data.detail).toMatchObject({
				kind: 'Exercise preference',
				dates: ['Proposed Mon 9 Nov', 'Decided Mon 9 Nov'],
				note: 'My shoulder disagrees',
				threadId: null,
				card: { id: rejected, status: 'rejected', title: 'Like bench 1' }
			});
			expect((await ready(load(db, ownerId, open!))).detail).toMatchObject({
				dates: ['Proposed Mon 9 Nov'],
				note: null,
				card: { id: open, status: 'proposed' }
			});
		});
	});

	it('answers 404 for a malformed or unknown id, and for someone else’s proposal', async () => {
		await withRollback(async (db) => {
			const { ownerId, propose } = await owner(db);
			const [mine] = await propose('Mine', 1);
			expect(await status(load(db, ownerId, 'not-a-uuid'))).toBe(404);
			expect(await status(load(db, ownerId, crypto.randomUUID()))).toBe(404);
			expect(await status(load(db, crypto.randomUUID(), mine!))).toBe(404);
		});
	});

	it('fails soft when the database cannot be reached, and records the failure', async () => {
		const broken = unreachableDb();
		try {
			await withRollback(async (tx) => {
				for (let n = 0; n < 2; n++) {
					const request = origin();
					const data = await loadInbox(
						crypto.randomUUID(),
						{ id: crypto.randomUUID(), origin: request },
						{ db: broken.db, errorsDb: tx }
					);
					expect(data).toEqual({ state: 'failed' });
					const recorded = await findErrorsByRequestId(request.requestId, { db: tx });
					expect(recorded).toHaveLength(1);
					expect(recorded[0]).toMatchObject({
						kind: 'load',
						status: 500,
						routeId: ROUTE,
						context: expect.objectContaining({ load: 'proposals' })
					});
				}
			});
		} finally {
			await broken.close();
		}
	});
});
