/**
 * What the page's `fixSet` action answered, in the words FixSheet acts on. Only a `success` is a
 * saved set: a `redirect` is the deny-by-default guard refusing the POST (no session, or a
 * recovery session) before the action ran, so nothing was written and it must not be told as a
 * success (profile-form's `toOutcome` counts a redirect as saved, for onboarding's next step).
 */
import type { ActionResult } from '$app/forms';
import { toOutcome } from '#lib/client/profile-form.ts';

export const NO_SAVE = 'Couldn’t save that change. Check your connection, then try again.';
/** The server answered with an error (a 500, or a route it could not read): not the connection. */
export const NOT_SAVED = 'That didn’t save. Try again.';

export type FixOutcome =
	/** Written. `changed` is false when the values held, so nothing was written and nothing changed. */
	| { kind: 'saved'; changed: boolean }
	/** The guard sent the session away: hand the result to `applyAction`; nothing was saved. */
	| { kind: 'redirect' }
	/** Refused or unreachable: the one red line, the server's first field error or the network's. */
	| { kind: 'refused'; message: string };

export function fixOutcome(result: ActionResult): FixOutcome {
	if (result.type === 'redirect') return { kind: 'redirect' };
	if (result.type === 'error') return { kind: 'refused', message: NOT_SAVED };
	const outcome = toOutcome<{ changed?: boolean }>(result);
	if (result.type === 'success') return { kind: 'saved', changed: outcome.data?.changed !== false };
	return {
		kind: 'refused',
		message: Object.values(outcome.errors)[0] ?? outcome.failed ?? NO_SAVE
	};
}
