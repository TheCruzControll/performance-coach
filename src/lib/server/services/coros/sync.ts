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
 * 4. List the activities since the last sync (the first sync goes back FIRST_SYNC_DAYS), fetch
 *    the detail and laps of each new one, and store them. Start coordinates are dropped.
 * 5. Import the stored runs that are not in the training log yet (import.ts).
 * 6. Release the lease with the outcome.
 */
import { addDays, daysBetween, type IsoDate } from '../../../domain/calendar';
import { localDay } from '../../../domain/dates';
import {
	parseActivityDetail,
	parseLaps,
	parseSportRecordPage
} from '../../../domain/coros/activities';
import { parseSnapshot } from '../../../domain/coros/parse';
import { corosSport } from '../../../domain/coros/sports';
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
import { importCorosRuns } from './import';

/** Refresh when the access token has less than this left. */
export const REFRESH_WITHIN_MS = 24 * 60 * 60 * 1000;
/** Days of history asked of the tools that take `days`. */
const DAYS = 7;

const TOOL_ARGS: Readonly<Record<SnapshotSource, Record<string, unknown>>> = {
	fitness: { section: 'overview' },
	trainingLoad: { section: 'trainingLoad', days: DAYS },
	recovery: { section: 'recovery' },
	restingHr: { metrics: 'heartRate', days: DAYS },
	sleepHrv: { days: DAYS },
	sleep: { days: DAYS },
	dailyHealth: { days: DAYS }
};

/** How far back the first sync looks for activities. */
export const FIRST_SYNC_DAYS = 90;
/** Activities are listed again from this many days before the last sync, to catch late uploads. */
const OVERLAP_DAYS = 2;
/** One list call covers this many days, at most LIST_LIMIT activities. */
const WINDOW_DAYS = 30;
const LIST_LIMIT = 50;
/** Bound list calls even when many date ranges need subdivision. */
const LIST_CAP = 60;
/** New activities fetched in one sync; the rest wait for the next, inside the cron's 60 s. */
export const DETAIL_CAP = 40;

export type SyncTrigger = 'cron' | 'button';

export type SyncResult =
	| { outcome: 'off' | 'not_connected' | 'already_running' }
	| {
			outcome: 'synced';
			status: CorosSyncStatus;
			takenOn: string | null;
			warnings: string[];
			/** Activities newly stored, and runs newly put in the training log. */
			activities: number;
			imported: number;
	  };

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
		const fetched = await fetchActivities(ownerId, connection, runtime, accessToken, takenOn, deps);
		const { imported } = await importCorosRuns(ownerId, deps);
		const error = failed.length > 0 ? `tool_failed:${failed[0]}` : fetched.error;
		const status: CorosSyncStatus = error === null ? 'ok' : 'partial';
		await repo.finishSync(ownerId, { status, error, activitiesSyncedTo: fetched.syncedTo }, now());
		return { outcome: 'synced', status, takenOn, warnings, activities: fetched.stored, imported };
	} catch (error) {
		if (error instanceof Reauth) {
			await repo.finishSync(ownerId, { status: 'reauth_needed', error: error.code }, now());
			return {
				outcome: 'synced',
				status: 'reauth_needed',
				takenOn: null,
				warnings: [],
				activities: 0,
				imported: 0
			};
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

const compact = (day: IsoDate) => day.replaceAll('-', '');
/** COROS lists where a run started; the app has no use for it, so it is never stored. */
const withoutCoordinates = (text: string) =>
	text
		.split('\n')
		.filter((line) => !/coordinates/i.test(line))
		.join('\n');

/**
 * Store only fully fetched activities. Walk complete date ranges oldest first, splitting
 * saturated ones. Keep the watermark behind the first unfinished range so the next sync
 * retries it, even if it is outside the overlap days. Known IDs make the replay cheap.
 */
async function fetchActivities(
	ownerId: string,
	connection: CorosConnectionRow,
	runtime: CorosRuntime,
	accessToken: string,
	today: IsoDate,
	deps: CorosDeps
): Promise<{ stored: number; error: string | null; syncedTo: IsoDate }> {
	const { db, now } = resolveCorosDeps(deps);
	const repo = createCorosRepository(db);
	const call = async (name: string, args: Record<string, unknown>) => {
		try {
			return await runtime.gateway.callTool(accessToken, name, args);
		} catch (error) {
			if (error instanceof CorosAuthError) throw new Reauth(error.code);
			return null;
		}
	};
	const first = connection.activitiesSyncedTo
		? addDays(connection.activitiesSyncedTo, -OVERLAP_DAYS)
		: addDays(today, -FIRST_SYNC_DAYS);
	// Preserve the initial backfill's lower bound even if it takes several days. Never advance
	// past an unproven window; on overlap retries, do not rewind an existing watermark.
	let syncedTo = connection.activitiesSyncedTo ?? addDays(first, -1);
	let stored = 0;
	let lists = 0;

	async function fetchWindow(from: IsoDate, to: IsoDate): Promise<string | null> {
		if (lists >= LIST_CAP) return 'activity_backfill_pending';
		lists += 1;
		const list = await call('querySportRecords', {
			startDate: compact(from),
			endDate: compact(to),
			limit: LIST_LIMIT
		});
		if (list === null) return 'tool_failed:querySportRecords';
		const page = parseSportRecordPage(list, from, to, LIST_LIMIT);
		if (!page) return 'activity_list_incomplete';
		if (page.saturated) {
			// A full page might be truncated: split on inclusive calendar days, avoiding gaps
			// or overlap. A single saturated day has no known pagination API; fail visibly.
			if (from === to) return 'activity_day_saturated';
			const mid = addDays(from, Math.floor(daysBetween(from, to) / 2));
			const older = await fetchWindow(from, mid);
			if (older) return older;
			return fetchWindow(addDays(mid, 1), to);
		}
		const known = await repo.knownLabels(
			ownerId,
			page.records.map((r) => r.labelId)
		);
		const fresh = page.records
			.filter((r) => !known.has(r.labelId))
			.sort((a, b) => a.startedAt.getTime() - b.startedAt.getTime());
		for (const record of fresh) {
			if (stored >= DETAIL_CAP) return 'activity_backfill_pending';
			const args = { labelId: record.labelId, sportType: record.sportType };
			const [detailText, lapsText] = await Promise.all([
				call('queryActivitySummary', args),
				call('queryActivityLapData', args)
			]);
			// Never mark an activity known after a failed request. Stop before later activities
			// so a retry cannot reorder the runs' matching to the plan.
			if (detailText === null) return 'tool_failed:queryActivitySummary';
			if (lapsText === null) return 'tool_failed:queryActivityLapData';
			const detail = parseActivityDetail(detailText);
			if (
				Object.values(detail).every((value) => value === null) &&
				!/^No activity details?(?: data)? found\.$/i.test(detailText.trim())
			)
				return 'activity_detail_incomplete';
			const laps = parseLaps(lapsText);
			if (laps === null) return 'activity_laps_incomplete';
			const maxHr = Math.max(0, ...laps.map((lap) => lap.maxHr ?? 0));
			const labels = [
				detail.focus && `Training focus: ${detail.focus}`,
				detail.effort && `Perceived effort: ${detail.effort}`
			].filter(Boolean);
			// Preserve COROS's elapsed finish separately from moving duration, without storing
			// the location-bearing list text. Older rows remain readable without this raw key.
			const endedAt =
				record.endedAt ??
				(detail.totalSeconds === null
					? null
					: new Date(record.startedAt.getTime() + detail.totalSeconds * 1000));
			await repo.upsertActivity(
				ownerId,
				{
					labelId: record.labelId,
					sportType: record.sportType,
					sport: corosSport(record.sportType),
					name: record.name,
					startedAt: record.startedAt,
					distanceMetres: record.distanceMetres ?? detail.distanceMetres,
					durationSeconds: record.durationSeconds ?? detail.durationSeconds,
					avgPaceSecondsPerKm: record.avgPaceSecondsPerKm,
					avgHr: record.avgHr ?? detail.avgHr,
					maxHr: maxHr > 0 ? maxHr : null,
					calories: record.calories ?? detail.calories,
					trainingLoad: detail.trainingLoad,
					laps,
					notes: labels.length > 0 ? labels.join('. ') : null,
					raw: {
						detail: withoutCoordinates(detailText),
						...(endedAt && endedAt >= record.startedAt && { endedAt: endedAt.toISOString() })
					},
					importedAt: now()
				},
				now()
			);
			stored += 1;
		}
		if (to > syncedTo) syncedTo = to;
		return null;
	}
	for (let from = first; from <= today; from = addDays(from, WINDOW_DAYS)) {
		const lastDay = addDays(from, WINDOW_DAYS - 1);
		const to = lastDay < today ? lastDay : today;
		const error = await fetchWindow(from, to);
		if (error) return { stored, error, syncedTo };
	}
	return { stored, error: null, syncedTo };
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
