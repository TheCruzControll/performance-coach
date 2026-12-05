import { error } from '@sveltejs/kit';
import { recentAuthActivity, type AuthSession } from '#lib/server/auth/index.ts';
import { relativeTime } from '#lib/ui/time.ts';
import type { PageServerLoad } from './$types';

function requireSession(locals: App.Locals): AuthSession {
	if (!locals.session) error(401, 'Sign in to continue.'); // the guard already enforces this
	return locals.session;
}

/** Security → Recent activity: the latest sign-ins and changes, from the audit log. */
export const load: PageServerLoad = async ({ locals }) => {
	const session = requireSession(locals);
	const activity = await recentAuthActivity(session);
	const now = new Date();
	return {
		now,
		// "3 h ago" is labelled here with the page's `now`; from 7 days the browser shows a date.
		activity: activity.map((e) => ({ ...e, ago: relativeTime(e.at, now) }))
	};
};
