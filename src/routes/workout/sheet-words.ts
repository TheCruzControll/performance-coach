/**
 * The words of the workout's sheets and screens (v2/11 §3.6): pure and Intl-free, so each function
 * is pinned by sheet-words.test.ts and a chunk imports only what it reads. The pain words stay in
 * the domain's copy.ts, which its test scans.
 */
import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';

/** What the clock's sheet says of the sync, in few words (§6.2). */
function savedWords(status: OutboxStatus): string {
	switch (status.state) {
		case 'synced':
			return 'everything saved';
		case 'attention':
			return 'a change needs a look';
		case 'signed-out':
			return 'sign in to sync';
		case 'passkey':
			return 'finish adding your passkey';
		default:
			return 'saved on this device';
	}
}

/**
 * The line under the clock sheet's title (A9): the time on the clock, paused or not, and where
 * the workout is saved. "12:40 on the clock · everything saved", "0:42 on the clock, paused ·
 * saved on this device". With no status yet (the sync has not loaded), the time alone.
 */
export function clockLine(
	time: string,
	paused: boolean,
	status: OutboxStatus | null | undefined
): string {
	const clock = `${time} on the clock${paused ? ', paused' : ''}`;
	return status ? `${clock} · ${savedWords(status)}` : clock;
}

/** The rest rows of the clock's sheet (A9): a run's rest is its recovery (v2/13). */
export function restRowWords(kind: 'strength' | 'run' | 'other') {
	const rest = kind === 'run' ? 'recovery' : 'rest';
	return {
		pause: `Pause the ${rest}`,
		resume: `Resume the ${rest}`,
		again: `Start the ${rest} again`
	};
}

/**
 * The class's rows in the × menu while its live screen shows (v2/13, Q12): Swap to a lighter
 * session when a lighter format exists, then Ask the coach, a link.
 */
export function sessionMenuRows(session: { onswap: (() => void) | null; askHref: string }) {
	return [
		...(session.onswap ? [{ id: 'menu-swap', label: 'Swap to a lighter session' }] : []),
		{ id: 'menu-ask-coach', label: 'Ask the coach', href: session.askHref }
	] as { id: string; label: string; href?: string }[];
}
