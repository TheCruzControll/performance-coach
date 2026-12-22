/**
 * Connecting COROS on real Postgres with the mock gateway (plan/coros-fitness-sync.md, S3): a
 * sign-in is taken once, must bring its own state back, expires, and stores the tokens sealed.
 */
import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { BackupKey } from '../../../src/lib/server/backup/key';
import { openToken, type CorosRuntime } from '../../../src/lib/server/coros';
import { CorosAuthError } from '../../../src/lib/server/coros/gateway';
import { createMockGateway } from '../../../src/lib/server/coros/mock';
import { createCorosRepository, PENDING_TTL_MS, type Executor } from '../../../src/lib/server/db';
import {
	CorosConnectError,
	disconnectCoros,
	finishCorosConnect,
	getCorosStatus,
	startCorosConnect
} from '../../../src/lib/server/services/coros';
import { withRollback } from '../helpers';
import { makeOwner } from '../profile/fixtures';

const key = new BackupKey(createHash('sha256').update('coros-connection-test').digest());
const ORIGIN = 'https://coach.example.test';
const NOW = new Date('2026-12-07T09:00:00Z');

function runtime(overrides: Partial<CorosRuntime['gateway']> = {}): CorosRuntime {
	return {
		mode: 'mock',
		mcpUrl: 'https://mcpus.coros.com/mcp',
		key,
		gateway: { ...createMockGateway(), ...overrides }
	};
}

/** Connect, then read the authorize URL's code and state as COROS would send them back. */
async function begin(db: Executor, owner: string, rt: CorosRuntime) {
	const { location, allowedOrigin } = await startCorosConnect(owner, ORIGIN, {
		db,
		runtime: rt,
		now: () => NOW
	});
	expect(allowedOrigin).toBe(ORIGIN);
	const target = new URL(location);
	expect(target.origin + target.pathname).toBe(`${ORIGIN}/api/coros/callback`);
	return {
		code: target.searchParams.get('code'),
		state: target.searchParams.get('state'),
		error: null
	};
}

const reason = (promise: Promise<unknown>) =>
	promise.then(
		() => 'finished',
		(error: unknown) => (error instanceof CorosConnectError ? error.reason : String(error))
	);

describe('connecting COROS', () => {
	it('stores sealed tokens and reads as connected', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const rt = runtime();
			const deps = { db, runtime: rt, now: () => NOW };
			expect(await getCorosStatus(owner, deps)).toEqual({ state: 'disconnected', mock: true });
			await finishCorosConnect(owner, await begin(db, owner, rt), deps);

			const row = await createCorosRepository(db).connection(owner);
			expect(row?.refreshTokenSealed).not.toContain('mock-refresh');
			expect(openToken(key, 'refresh', row!.refreshTokenSealed)).toBe('mock-refresh-1');
			expect(await getCorosStatus(owner, deps)).toMatchObject({
				state: 'connected',
				lastSyncAt: null
			});
		});
	});

	it('takes a sign-in once: a replayed callback finds nothing', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const rt = runtime();
			const deps = { db, runtime: rt, now: () => NOW };
			const query = await begin(db, owner, rt);
			await finishCorosConnect(owner, query, deps);
			expect(await reason(finishCorosConnect(owner, query, deps))).toBe('expired');
		});
	});

	it('refuses another state, an old sign-in and a denial', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			const rt = runtime();
			const deps = { db, runtime: rt, now: () => NOW };

			const forged = { ...(await begin(db, owner, rt)), state: 'someone-elses' };
			expect(await reason(finishCorosConnect(owner, forged, deps))).toBe('state_mismatch');

			const late = await begin(db, owner, rt);
			const after = { ...deps, now: () => new Date(NOW.getTime() + PENDING_TTL_MS + 1) };
			expect(await reason(finishCorosConnect(owner, late, after))).toBe('expired');

			const denied = { ...(await begin(db, owner, rt)), code: null, error: 'access_denied' };
			expect(await reason(finishCorosConnect(owner, denied, deps))).toBe('denied');

			const refused = runtime({
				exchangeCode: async () => {
					throw new CorosAuthError('invalid_grant');
				}
			});
			const query = await begin(db, owner, refused);
			expect(await reason(finishCorosConnect(owner, query, { ...deps, runtime: refused }))).toBe(
				'denied'
			);
			expect(await createCorosRepository(db).connection(owner)).toBeNull();
		});
	});

	it('says off when COROS is off, and disconnects', async () => {
		await withRollback(async (db) => {
			const owner = await makeOwner(db);
			expect(await reason(startCorosConnect(owner, ORIGIN, { db, runtime: null }))).toBe('off');
			const rt = runtime();
			const deps = { db, runtime: rt, now: () => NOW };
			await finishCorosConnect(owner, await begin(db, owner, rt), deps);
			expect(await disconnectCoros(owner, deps)).toBe(true);
			expect(await getCorosStatus(owner, deps)).toEqual({ state: 'disconnected', mock: true });
		});
	});
});
