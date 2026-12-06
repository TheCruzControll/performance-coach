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
