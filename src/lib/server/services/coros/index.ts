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
