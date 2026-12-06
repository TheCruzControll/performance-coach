/**
 * The words of the workout's sheets and screens (v2/11 §3.6): pure and Intl-free, so each function
 * is pinned by sheet-words.test.ts and a chunk imports only what it reads. The pain words stay in
 * the domain's copy.ts, which its test scans.
 */
import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
import type { WorkoutView } from '#lib/domain/workout/index.ts';
import { setTally } from '#lib/domain/workout/selectors.ts';
import { numberWord, upperFirst } from '#lib/ui/workout/set-screen-words.ts';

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

/**
 * The planned working sets neither done nor skipped (v2/11b, §5.2): what "Finish here" would
 * leave as not done. setTally's rule (warm-ups and ramps aside; an extra set is not one of the
 * plan's), never below 0.
 */
export function openPlanned(view: WorkoutView): number {
	const { planned, done, skipped, extra } = setTally(view);
	return Math.max(0, planned - (done - extra) - skipped);
}

/**
 * S9's sentence (§5.4): the sets still open and what finishing here does with them. "Sixteen
 * sets are still open. I’ll keep the one you logged and leave the rest as not done.", "One set is
 * still open. I’ll keep the five you logged and leave it as not done.", and with nothing logged,
 * "Three sets are still open. Nothing is logged yet, so it finishes with nothing done."
 */
export function finishEarlyWords({ open, logged }: { open: number; logged: number }): string {
	const still = `${upperFirst(numberWord(open))} ${open === 1 ? 'set is' : 'sets are'} still open.`;
	return logged === 0
		? `${still} Nothing is logged yet, so it finishes with nothing done.`
		: `${still} I’ll keep the ${numberWord(logged)} you logged and leave ${open === 1 ? 'it' : 'the rest'} as not done.`;
}
