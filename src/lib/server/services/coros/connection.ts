/**
 * Connecting COROS (plan/coros-fitness-sync.md, S3): Connect sends the owner to COROS with a
 * fresh OAuth client, state and PKCE verifier kept server-side; the callback takes that pending
 * sign-in once, checks its state, swaps the code for tokens and stores them sealed. Disconnect
 * forgets the tokens and keeps the data already synced.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { BackupKey } from '../../backup/key.ts';
import {
	CorosAuthError,
	corosConfig,
	corosRuntime,
	sealToken,
	type CorosRuntime
} from '../../coros';
import { createCorosRepository, getDb, type CorosSyncStatus, type Executor } from '../../db';
import { getEnv } from '../../env.ts';

export const CALLBACK_PATH = '/api/coros/callback';

export interface CorosDeps {
	db?: Executor;
	now?: () => Date;
	/** The gateway and key; defaults to this deployment's (corosRuntime). Null: COROS is off. */
	runtime?: CorosRuntime | null;
}

export function resolveCorosDeps(deps: CorosDeps = {}) {
	return {
		db: deps.db ?? getDb(),
		now: deps.now ?? (() => new Date()),
		runtime: deps.runtime === undefined ? corosRuntime(getEnv()) : deps.runtime
	};
}

/** Why a connect step failed, as the page words it. */
export class CorosConnectError extends Error {
	readonly reason: 'off' | 'expired' | 'state_mismatch' | 'denied' | 'coros_failed';
	constructor(reason: CorosConnectError['reason']) {
		super(`COROS connect failed: ${reason}`);
		this.name = 'CorosConnectError';
		this.reason = reason;
	}
}

export type CorosStatus =
	| { state: 'off' }
	/** Live COROS is wanted but not configured; the problem names a variable, never a value. */
	| { state: 'unavailable'; problem: string }
	| { state: 'disconnected'; mock: boolean }
	| {
			state: 'connected';
			mock: boolean;
			connectedAt: Date;
			lastSyncAt: Date | null;
			lastSyncStatus: CorosSyncStatus | null;
			syncing: boolean;
	  };

export async function getCorosStatus(ownerId: string, deps: CorosDeps = {}): Promise<CorosStatus> {
	const { db, runtime } = resolveCorosDeps(deps);
	if (!runtime) {
		const config = corosConfig(getEnv());
		return config.mode === 'unavailable'
			? { state: 'unavailable', problem: config.problem }
			: { state: 'off' };
	}
	const row = await createCorosRepository(db).connection(ownerId);
	const mock = runtime.mode === 'mock';
	if (!row) return { state: 'disconnected', mock };
	return {
		state: 'connected',
		mock,
		connectedAt: row.connectedAt,
		lastSyncAt: row.lastSyncAt,
		lastSyncStatus: row.lastSyncStatus,
		syncing: row.syncStartedAt !== null
	};
}

const b64url = (bytes: Buffer) => bytes.toString('base64url');

/** Begin a sign-in: returns where to send the owner. `origin` is this app's, for the callback. */
export async function startCorosConnect(
	ownerId: string,
	origin: string,
	deps: CorosDeps = {}
): Promise<{ location: string; allowedOrigin: string }> {
	const { db, now, runtime } = resolveCorosDeps(deps);
	if (!runtime) throw new CorosConnectError('off');
	const redirectUri = new URL(CALLBACK_PATH, origin).toString();
	let clientId: string;
	try {
		clientId = await runtime.gateway.register(redirectUri);
	} catch {
		throw new CorosConnectError('coros_failed');
	}
	const state = b64url(randomBytes(16));
	const codeVerifier = b64url(randomBytes(32));
	const codeChallenge = b64url(createHash('sha256').update(codeVerifier).digest());
	await createCorosRepository(db).savePending(
		ownerId,
		{ state, codeVerifier, clientId, redirectUri, mcpUrl: runtime.mcpUrl },
		now()
	);
	// The redirect allowlist comes from server configuration, independently of the target URL.
	return {
		location: runtime.gateway.authorizeUrl({ clientId, redirectUri, state, codeChallenge }),
		allowedOrigin: runtime.mode === 'live' ? new URL(runtime.mcpUrl).origin : origin
	};
}

/** Finish a sign-in from the callback's query. Each pending sign-in is taken once. */
export async function finishCorosConnect(
	ownerId: string,
	query: { code: string | null; state: string | null; error: string | null },
	deps: CorosDeps = {}
): Promise<void> {
	const { db, now, runtime } = resolveCorosDeps(deps);
	if (!runtime) throw new CorosConnectError('off');
	const repo = createCorosRepository(db);
	const pending = await repo.takePending(ownerId, now());
	if (!pending) throw new CorosConnectError('expired');
	if (!query.state || query.state !== pending.state) throw new CorosConnectError('state_mismatch');
	if (query.error || !query.code) throw new CorosConnectError('denied');
	let tokens;
	try {
		tokens = await runtime.gateway.exchangeCode({
			clientId: pending.clientId,
			redirectUri: pending.redirectUri,
			code: query.code,
			codeVerifier: pending.codeVerifier,
			now: now()
		});
	} catch (error) {
		throw new CorosConnectError(error instanceof CorosAuthError ? 'denied' : 'coros_failed');
	}
	await repo.connect(
		ownerId,
		{
			mcpUrl: pending.mcpUrl,
			clientId: pending.clientId,
			...sealTokens(runtime.key, tokens)
		},
		now()
	);
}

/** Seal a token pair for storage. */
export function sealTokens(
	key: BackupKey,
	tokens: { accessToken: string; refreshToken: string; expiresAt: Date }
) {
	return {
		accessTokenSealed: sealToken(key, 'access', tokens.accessToken),
		accessExpiresAt: tokens.expiresAt,
		refreshTokenSealed: sealToken(key, 'refresh', tokens.refreshToken)
	};
}

/** Forget the tokens. Snapshots, activities and imported workouts stay. */
export async function disconnectCoros(ownerId: string, deps: CorosDeps = {}): Promise<boolean> {
	const { db } = resolveCorosDeps(deps);
	return createCorosRepository(db).disconnect(ownerId);
}
