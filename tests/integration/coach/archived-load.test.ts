/**
 * The Archived page's load (src/routes/(app)/coach/history/archived/archived.server.ts) on real
 * Postgres (v2/20e):
 * - the owner's archived conversations, newest archived first, each with the day it was archived
 *   in the owner's zone (Today, Yesterday, a weekday, 12 Oct, 21 Oct 2025); open ones are not
 *   listed, and another owner's never are
 * - a page holds ARCHIVED_PAGE (20); `?before=<id>` is the page after that conversation and
 *   reads only the list; a malformed cursor is the first page; a fresh owner's page is empty
 * - a read that fails is the page's failed state, recorded
 */
import { describe, expect, it } from 'vitest';
import type { Executor } from '../../../src/lib/server/db';
import { findErrorsByRequestId } from '../../../src/lib/server/services/errors';
import { saveBasics } from '../../../src/lib/server/services/profile/index';
import { archiveThread, startOwnerTurn } from '../../../src/lib/server/services/coach/threads';
import {
	loadArchived,
	type ArchivedData
} from '../../../src/routes/(app)/coach/history/archived/archived.server';
import { ARCHIVED_PAGE } from '../../../src/routes/(app)/coach/[[thread]]/manage';
import { unreachableDb, withRollback } from '../helpers';
import { makeOwner, makeSecondOwner } from '../profile/fixtures';

const ROUTE = '/(app)/coach/history/archived';
const SEGMENT = { promptVersion: 'pv-0000000000000001', programVersionId: null };
/** 09:30 on Wednesday 11 November 2026 in Sydney. */
const NOW = new Date('2026-11-10T22:30:00Z');

const origin = (requestId = crypto.randomUUID()) => ({
	requestId,
	method: 'GET',
	path: '/coach/history/archived',
	routeId: ROUTE,
	appVersion: '0.1.0+test'
});

const archived = (db: Executor, owner: string, query = '') =>
	loadArchived(
		owner,
		{ search: new URLSearchParams(query), origin: origin() },
		{ db, now: () => NOW }
	);

async function ready(promise: Promise<ArchivedData>) {
	const data = await promise;
	if (data.failed) throw new Error('expected the Archived page, got its load failure');
	return data;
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

/** A conversation asked at `askedAt`, archived at `archivedAt` (left open without one). */
async function conversation(
	db: Executor,
	ownerId: string,
	text: string,
	askedAt: string,
	archivedAt?: string
) {
	const { thread } = await startOwnerTurn(
		ownerId,
		{ clientMessageId: crypto.randomUUID(), text, segment: SEGMENT },
		{ db, now: () => new Date(askedAt) }
	);
	if (archivedAt) await archiveThread(ownerId, thread.id, { db, now: () => new Date(archivedAt) });
	return thread.id;
}

describe('the Archived page', () => {
	it('lists archived conversations newest archived first, each with the day it was archived', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const today = await conversation(
				db,
				me,
				'Today’s',
				'2026-11-01T10:00:00Z',
				'2026-11-10T21:00:00Z'
			);
			const yesterday = await conversation(
				db,
				me,
				'Yesterday’s',
				'2026-11-01T10:00:00Z',
				'2026-11-10T07:00:00Z'
			);
			const weekday = await conversation(
				db,
				me,
				'A weekday’s',
				'2026-11-01T10:00:00Z',
				'2026-11-08T23:00:00Z'
			);
			const thisYear = await conversation(
				db,
				me,
				'This year’s',
				'2026-09-01T10:00:00Z',
				'2026-10-12T10:00:00Z'
			);
			const lastYear = await conversation(
				db,
				me,
				'Last year’s',
				'2025-09-01T10:00:00Z',
				'2025-10-21T10:00:00Z'
			);
			// An open conversation is History's, not Archived's, however recent.
			await conversation(db, me, 'Still open', '2026-11-10T20:00:00Z');

			const data = await ready(archived(db, me));
			expect(data).toEqual({
				failed: false,
				threads: [
					{ id: today, title: 'Today’s', value: 'Today' },
					{ id: yesterday, title: 'Yesterday’s', value: 'Yesterday' },
					// 23:00 UTC on the 8th is already Monday the 9th in Sydney.
					{ id: weekday, title: 'A weekday’s', value: 'Monday' },
					{ id: thisYear, title: 'This year’s', value: '12 Oct' },
					{ id: lastYear, title: 'Last year’s', value: '21 Oct 2025' }
				],
				next: null
			});
		});
	});

	it('is empty for a fresh owner, and never lists another owner’s conversations', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			expect(await archived(db, me)).toEqual({ failed: false, threads: [], next: null });
			const someone = await makeSecondOwner(db);
			await conversation(db, someone, 'Theirs', '2026-11-01T10:00:00Z', '2026-11-09T10:00:00Z');
			expect(await archived(db, me)).toEqual({ failed: false, threads: [], next: null });
		});
	});

	it('pages 20 at a time, and reads the next page from the cursor a page gives', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			const ids: string[] = [];
			// Question 1 is archived first, so it is the oldest archived.
			for (let n = 1; n <= ARCHIVED_PAGE + 2; n++) {
				const at = new Date(Date.UTC(2026, 9, 1, n)).toISOString();
				ids.push(await conversation(db, me, `Question ${n}`, '2026-09-01T10:00:00Z', at));
			}
			const first = await ready(archived(db, me));
			expect(first.threads).toHaveLength(ARCHIVED_PAGE);
			expect(first.threads[0]!.title).toBe(`Question ${ARCHIVED_PAGE + 2}`);
			expect(first.next).toBe(first.threads.at(-1)!.id);

			const second = await ready(archived(db, me, `before=${first.next}`));
			expect(second.threads.map((each) => each.title)).toEqual(['Question 2', 'Question 1']);
			expect(second.next).toBeNull();
			// Every conversation is on exactly one of the two pages.
			expect([...first.threads, ...second.threads].map((each) => each.id).sort()).toEqual(
				[...ids].sort()
			);
		});
	});

	it('reads a malformed cursor as the first page', async () => {
		await withRollback(async (db) => {
			const me = await owner(db);
			await conversation(db, me, 'One', '2026-11-01T10:00:00Z', '2026-11-09T10:00:00Z');
			const top = await ready(archived(db, me));
			expect(await archived(db, me, 'before=not-a-uuid')).toEqual(top);
			expect(top.threads).toHaveLength(1);
		});
	});
});

describe('the Archived page’s load when the database cannot be read', () => {
	it('answers with its failed state, and records the failure', async () => {
		const broken = unreachableDb();
		try {
			await withRollback(async (tx) => {
				const request = origin();
				expect(
					await loadArchived(
						crypto.randomUUID(),
						{ search: new URLSearchParams(), origin: request },
						{ db: broken.db, errorsDb: tx }
					)
				).toEqual({ failed: true });
				const [recorded] = await findErrorsByRequestId(request.requestId, { db: tx });
				expect(recorded).toMatchObject({
					kind: 'load',
					status: 500,
					routeId: ROUTE,
					context: expect.objectContaining({ load: 'coach-archived' })
				});
			});
		} finally {
			await broken.close();
		}
	});
});
