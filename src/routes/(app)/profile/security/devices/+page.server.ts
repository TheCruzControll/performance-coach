import { error } from '@sveltejs/kit';
import { listPasskeys, listSessions, type AuthSession } from '#lib/server/auth/index.ts';
import { relativeTime } from '#lib/ui/time.ts';
import type { PageServerLoad } from './$types';

function requireSession(locals: App.Locals): AuthSession {
	if (!locals.session) error(401, 'Sign in to continue.'); // the guard already enforces this
	return locals.session;
}

/**
 * Security → Devices: every live session, this one first. Signing one or all the others out
 * posts to Security's own actions (../+page.server.ts), so each action stays in one place. The
 * passkeys' names say which one a device signed in with.
 */
export const load: PageServerLoad = async ({ locals }) => {
	const session = requireSession(locals);
	const [sessions, passkeys] = await Promise.all([listSessions(session), listPasskeys(session)]);
	const now = new Date();
	return {
		now,
		// "3 h ago" is labelled here with the page's `now`; from 7 days the browser shows a date.
		sessions: sessions.map((s) => ({ ...s, lastSeenAgo: relativeTime(s.lastSeenAt, now) })),
		passkeys: passkeys.map(({ id, nickname }) => ({ id, nickname }))
	};
};
