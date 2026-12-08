/**
 * One COROS sync (plan/coros-fitness-sync.md, S4), from the cron or Sync now:
 *
 * 1. Take the connection's lease, so two syncs never run at once (a second gets
 *    `already_running`; a crashed sync's lease runs out after SYNC_LEASE_MS).
 * 2. Refresh the access token when it expires within a day, and store the rotated pair before
 *    anything else: COROS's refresh token works once, so losing the new one would sign the owner
 *    out. A refused refresh or token is `reauth_needed`, and the sync stops.
 * 3. Ask each snapshot tool, parse what answered, and store the day's snapshot. A tool that fails
 *    leaves its fields null and makes the sync `partial`.
 * 4. Release the lease with the outcome.
 *
 * Activities and their import into the training log come in S5.
 */
import { localDay } from '../../../domain/dates';
import { parseSnapshot } from '../../../domain/coros/parse';
import {
	SNAPSHOT_TOOLS,
	type SnapshotSource,
	type SnapshotTexts
} from '../../../domain/coros/types';
import { CorosAuthError, openToken, type CorosRuntime } from '../../coros';
import {
	createCorosRepository,
	createProfileRepository,
	type CorosConnectionRow,
	type CorosSyncStatus
} from '../../db';
import { resolveCorosDeps, sealTokens, type CorosDeps } from './connection';

/** Refresh when the access token has less than this left. */
export const REFRESH_WITHIN_MS = 24 * 60 * 60 * 1000;
/** Days of history asked of the tools that take `days`. */
const DAYS = 7;

const TOOL_ARGS: Readonly<Record<SnapshotSource, Record<string, unknown>>> = {
	fitness: {},
	trainingLoad: { days: DAYS },
	recovery: {},
	restingHr: { days: DAYS },
	sleepHrv: { days: DAYS },
	sleep: { days: DAYS },
	dailyHealth: { days: DAYS }
};

export type SyncTrigger = 'cron' | 'button';

export type SyncResult =
	| { outcome: 'off' | 'not_connected' | 'already_running' }
	| { outcome: 'synced'; status: CorosSyncStatus; takenOn: string | null; warnings: string[] };

/** The sync stops here: the tokens are no good. */
class Reauth extends Error {
	readonly code: string;
	constructor(code: string) {
		super(code);
		this.code = code;
	}
}

export async function syncCoros(
	ownerId: string,
	_trigger: SyncTrigger,
	deps: CorosDeps = {}
): Promise<SyncResult> {
	const { db, now, runtime } = resolveCorosDeps(deps);
	if (!runtime) return { outcome: 'off' };
	const repo = createCorosRepository(db);
	const connection = await repo.connection(ownerId);
	if (!connection) return { outcome: 'not_connected' };
	if (!(await repo.claimSync(ownerId, now()))) return { outcome: 'already_running' };

	try {
		const accessToken = await freshAccessToken(ownerId, connection, runtime, deps);
		const { texts, failed } = await askTools(runtime, accessToken);
		const { fields, warnings } = parseSnapshot(texts);
		const at = now();
		const profile = await createProfileRepository(db).getProfile(ownerId);
		const takenOn = localDay(at, profile?.timeZone ?? 'UTC');
		await repo.upsertSnapshot(
			ownerId,
			{ ...fields, takenOn, takenAt: at, raw: texts, parseWarnings: warnings },
			at
		);
		const status: CorosSyncStatus = failed.length > 0 ? 'partial' : 'ok';
		const error = failed.length > 0 ? `tool_failed:${failed[0]}` : null;
		await repo.finishSync(ownerId, { status, error }, now());
		return { outcome: 'synced', status, takenOn, warnings };
	} catch (error) {
		if (error instanceof Reauth) {
			await repo.finishSync(ownerId, { status: 'reauth_needed', error: error.code }, now());
			return { outcome: 'synced', status: 'reauth_needed', takenOn: null, warnings: [] };
		}
		await repo.finishSync(ownerId, { status: 'failed', error: 'unexpected' }, now());
		throw error;
	}
}

/** The access token, refreshed first when it is close to expiring; the new pair stored at once. */
async function freshAccessToken(
	ownerId: string,
	connection: CorosConnectionRow,
	runtime: CorosRuntime,
	deps: CorosDeps
): Promise<string> {
	const { db, now } = resolveCorosDeps(deps);
	const opened = (slot: 'access' | 'refresh', sealed: string) => {
		try {
			return openToken(runtime.key, slot, sealed);
		} catch {
			// Sealed under another key (COROS_TOKEN_KEY rotated): only a new sign-in helps.
			throw new Reauth('token_key_changed');
		}
	};
	if (connection.accessExpiresAt.getTime() - now().getTime() > REFRESH_WITHIN_MS) {
		return opened('access', connection.accessTokenSealed);
	}
	try {
		const tokens = await runtime.gateway.refresh({
			clientId: connection.clientId,
			refreshToken: opened('refresh', connection.refreshTokenSealed),
			now: now()
		});
		await createCorosRepository(db).saveTokens(ownerId, sealTokens(runtime.key, tokens), now());
		return tokens.accessToken;
	} catch (error) {
		if (error instanceof CorosAuthError) throw new Reauth(error.code);
		throw error;
	}
}

/** Every snapshot tool, asked together. A refused token anywhere stops the sync. */
async function askTools(
	runtime: CorosRuntime,
	accessToken: string
): Promise<{ texts: SnapshotTexts; failed: string[] }> {
	const sources = Object.keys(SNAPSHOT_TOOLS) as SnapshotSource[];
	const answers = await Promise.allSettled(
		sources.map((source) =>
			runtime.gateway.callTool(accessToken, SNAPSHOT_TOOLS[source], TOOL_ARGS[source])
		)
	);
	const texts: SnapshotTexts = {};
	const failed: string[] = [];
	answers.forEach((answer, i) => {
		const source = sources[i]!;
		if (answer.status === 'fulfilled') texts[source] = answer.value;
		else if (answer.reason instanceof CorosAuthError) throw new Reauth(answer.reason.code);
		else failed.push(SNAPSHOT_TOOLS[source]);
	});
	return { texts, failed };
}

/** The cron: one sync for each owner with COROS connected (one, in this app), in turn. */
export async function syncConnectedOwners(
	deps: CorosDeps = {}
): Promise<Array<{ ownerId: string } & SyncResult>> {
	const { db } = resolveCorosDeps(deps);
	const owners = await createCorosRepository(db).connectedOwners();
	const results: Array<{ ownerId: string } & SyncResult> = [];
	for (const ownerId of owners)
		results.push({ ownerId, ...(await syncCoros(ownerId, 'cron', deps)) });
	return results;
}
