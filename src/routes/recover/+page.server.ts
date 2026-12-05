import { fail, redirect } from '@sveltejs/kit';
import {
	authRequest,
	isAuthError,
	readSessionToken,
	RECOVERY_PASSKEY_PATH,
	redeemRecoveryCode,
	setSessionCookie
} from '#lib/server/auth/index.ts';
import { WRONG_CODE } from '../auth-words.ts';
import type { Actions, PageServerLoad } from './$types';

/** The code screen, or (`?no-codes`) the screen for an owner with no codes left (R3). */
export const load: PageServerLoad = ({ locals, url }) => {
	if (locals.session?.kind === 'recovery') redirect(303, RECOVERY_PASSKEY_PATH);
	if (locals.session) redirect(303, '/profile/security');
	return { noCodes: url.searchParams.has('no-codes') };
};

export const actions: Actions = {
	/** Sign in with a recovery code: burns it, then the owner must register a new passkey. */
	default: async (event) => {
		const form = await event.request.formData();
		const code = form.get('code');
		try {
			const issued = await redeemRecoveryCode(
				code,
				readSessionToken(event.cookies, event.url),
				authRequest(event)
			);
			setSessionCookie(event.cookies, event.url, issued);
		} catch (err) {
			if (!isAuthError(err)) throw err;
			// A wrong code gets the check's own words; a rate limit keeps the server's (its window
			// is 15 minutes, so the sign-in's "Wait a minute" would be wrong).
			const error = err.code === 'invalid_code' ? WRONG_CODE : err.message;
			return fail(err.status, { error, code: err.code });
		}
		redirect(303, RECOVERY_PASSKEY_PATH);
	}
};
