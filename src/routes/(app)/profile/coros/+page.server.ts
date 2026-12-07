import { fail, redirect } from '@sveltejs/kit';
import { ownerId } from '#lib/server/forms/read.ts';
import {
	CorosConnectError,
	disconnectCoros,
	getCorosStatus,
	startCorosConnect
} from '#lib/server/services/coros/index.ts';
import type { Actions, PageServerLoad } from './$types';

/** The callback's outcomes (api/coros/callback), as `?result=`. Anything else is ignored. */
const RESULTS = [
	'connected',
	'expired',
	'state_mismatch',
	'denied',
	'coros_failed',
	'off'
] as const;
type Result = (typeof RESULTS)[number];

/**
 * Profile → COROS: whether COROS is connected, when it last synced, and Connect, Sync now and
 * Disconnect (plan/coros-fitness-sync.md). The data it syncs is the coach's; nothing else of it
 * is shown here.
 */
export const load: PageServerLoad = async ({ locals, url }) => {
	const status = await getCorosStatus(ownerId(locals));
	const result = url.searchParams.get('result');
	return {
		now: new Date(),
		status,
		result: RESULTS.includes(result as Result) ? (result as Result) : null
	};
};

export const actions: Actions = {
	connect: async ({ locals, url }) => {
		let target: string;
		try {
			target = await startCorosConnect(ownerId(locals), url.origin);
		} catch (error) {
			if (!(error instanceof CorosConnectError)) throw error;
			return fail(503, { action: 'connect', reason: error.reason });
		}
		redirect(303, target);
	},
	disconnect: async ({ locals }) => {
		await disconnectCoros(ownerId(locals));
		return { action: 'disconnect', ok: true };
	}
};
