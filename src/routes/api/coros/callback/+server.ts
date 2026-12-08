import { redirect } from '@sveltejs/kit';
import { ownerId } from '#lib/server/forms/read.ts';
import { CorosConnectError, finishCorosConnect } from '#lib/server/services/coros/index.ts';
import type { RequestHandler } from './$types';

/**
 * Where COROS sends the owner back after signing in (OAuth redirect URI). A top-level GET with
 * the owner's session: the guard has already required it. The pending sign-in it finishes is
 * taken once and must carry the same state, so a forged or replayed link finds nothing. Always
 * answers with a redirect to Profile → COROS, which words the outcome.
 */
export const GET: RequestHandler = async ({ locals, url }) => {
	const owner = ownerId(locals);
	let outcome = 'connected';
	try {
		await finishCorosConnect(owner, {
			code: url.searchParams.get('code'),
			state: url.searchParams.get('state'),
			error: url.searchParams.get('error')
		});
	} catch (error) {
		if (!(error instanceof CorosConnectError)) throw error;
		outcome = error.reason;
	}
	redirect(303, `/profile/coros?result=${outcome}`);
};
