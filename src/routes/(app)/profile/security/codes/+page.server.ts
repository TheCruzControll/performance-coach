import { error } from '@sveltejs/kit';
import { recoveryCodeStatus, type AuthSession } from '#lib/server/auth/index.ts';
import type { PageServerLoad } from './$types';

function requireSession(locals: App.Locals): AuthSession {
	if (!locals.session) error(401, 'Sign in to continue.'); // the guard already enforces this
	return locals.session;
}

/**
 * Security → Recovery codes: how many codes the server holds, and the screen that makes new ones
 * (their action is Security's, ../+page.server.ts). The codes themselves are never loaded here:
 * they exist only in the response that makes them, and on this screen while they show.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const session = requireSession(locals);
	return { codes: await recoveryCodeStatus(session) };
};
