/**
 * COROS use-cases (plan/coros-fitness-sync.md): connecting, syncing, and the reads behind the
 * coach's tools.
 */
export {
	CALLBACK_PATH,
	CorosConnectError,
	disconnectCoros,
	finishCorosConnect,
	getCorosStatus,
	startCorosConnect,
	type CorosDeps,
	type CorosStatus
} from './connection';
export { corosWorkoutClientId, importCorosRuns, type ImportResult } from './import';
export {
	DETAIL_CAP,
	FIRST_SYNC_DAYS,
	REFRESH_WITHIN_MS,
	syncConnectedOwners,
	syncCoros,
	type SyncResult,
	type SyncTrigger
} from './sync';
