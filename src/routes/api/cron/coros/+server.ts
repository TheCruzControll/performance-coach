import { json } from '@sveltejs/kit';
import type { Config } from '@sveltejs/adapter-vercel';
import { cronRefusal, verifyCronRequest } from '#lib/server/auth/cron.ts';
import { getEnv } from '#lib/server/env.ts';
import { recordServerError } from '#lib/server/services/errors.ts';
import { syncConnectedOwners } from '#lib/server/services/coros/index.ts';
import type { RequestHandler } from './$types';

/** Seven tool calls and a few writes: well inside Hobby's 60 s (scripts/vercel-build.test.ts). */
export const config: Config = { maxDuration: 60 };

const NO_STORE = { 'cache-control': 'no-store' };

/**
 * The daily COROS sync (plan/coros-fitness-sync.md), for every owner with COROS connected. The
 * guard has already required `Authorization: Bearer <CRON_SECRET>` (auth/cron.ts); it is checked
 * again here. A GET with a side effect, justified only by that secret.
 *
 * - 200 `{ results }`: each owner's outcome and status, never a value COROS returned
 * - 500 `{ error, requestId }`: an unexpected failure, recorded in app_errors (kind 'cron')
 */
export const GET: RequestHandler = async ({ request, locals }) => {
	const env = getEnv();
	const check = verifyCronRequest(request, env);
	if (!check.ok) return cronRefusal(check.status);
	try {
		const results = await syncConnectedOwners();
		return json({ results }, { headers: NO_STORE });
	} catch (error) {
		await recordServerError({
			error,
			kind: 'cron',
			status: 500,
			requestId: locals.requestId,
			method: 'GET',
			path: '/api/cron/coros',
			routeId: '/api/cron/coros'
		}).catch(() => {});
		return json(
			{ error: 'coros_sync_failed', requestId: locals.requestId },
			{ status: 500, headers: NO_STORE }
		);
	}
};

/** Without this, SvelteKit would answer HEAD by running GET (the guard answers 405 first). */
export const HEAD: RequestHandler = () => cronRefusal(405);
