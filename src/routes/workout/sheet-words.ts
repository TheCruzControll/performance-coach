/**
 * The words of the workout's sheets and screens (v2/11 §3.6): pure and Intl-free, so each function
 * is pinned by sheet-words.test.ts and a chunk imports only what it reads. The pain words stay in
 * the domain's copy.ts, which its test scans.
 */
import type { OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
import { formatWeight } from '#lib/domain/units.ts';
import type { WeightUnit } from '#lib/domain/units.ts';
import { numberWord, upperFirst } from '#lib/ui/workout/set-screen-words.ts';
import type { ExerciseItem } from './sheet-rows.ts';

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

/** S9 and Done count the open sets with one function (selectors.ts). */
export { openPlanned } from '#lib/domain/workout/selectors.ts';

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

/**
 * The line under All exercises' title (D1): the planned sets done and the clock. "1 of 17 sets ·
 * 12:40", and with sets beyond the plan "1 of 17 sets, 2 extra · 12:40". `tally` is `setTally`'s,
 * whose `done` counts the extra sets too.
 */
export function exercisesLine(
	{ done, planned, extra }: { done: number; planned: number; extra: number },
	time: string
): string {
	const sets = `${done - extra} of ${planned} sets${extra > 0 ? `, ${extra} extra` : ''}`;
	return `${sets} · ${time}`;
}

/**
 * What a row of All exercises says at its end (D1), the first that applies: the set at hand on the
 * current exercise ("Set 1 of 4"), Skipped, Stopped, Done (every planned set logged or skipped),
 * Swapped for today or for good with nothing logged, the sets logged ("1 of 3 sets"), the plan's
 * scheme ("3 × 10"), Added. An added exercise has no plan to be done with: it says its sets.
 */
export function exerciseRowWords(item: ExerciseItem, current: boolean): string {
	const { state, done, total, added } = item;
	if (current && item.set) return item.set;
	if (state === 'skipped') return 'Skipped';
	if (state === 'stopped') return 'Stopped';
	if (!added && total > 0 && done >= total) return 'Done';
	if (done === 0) {
		if (state === 'swapped') return 'Swapped for today';
		if (state === 'wont_prescribe') return 'Swapped for good';
	}
	if (done > 0) return `${done} of ${total} sets`;
	return added ? 'Added' : item.scheme;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** The local calendar day, as a count of days (a day is not always 24 hours). */
const dayNumber = (date: Date) =>
	Math.round(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86_400_000);

/**
 * When the workout in progress was started, as A2's sentence says it (§4.3): "today at 7:12",
 * "yesterday at 7:12", two to six days back "on Monday at 7:12", earlier "on 2 Nov at 7:12". Local
 * days. `time` is the clock reading the caller formats (`toLocaleTimeString`), so this stays
 * Intl-free.
 */
export function startedWords(startedAt: Date, now: Date, time: string): string {
	const ago = dayNumber(now) - dayNumber(startedAt);
	if (ago <= 0) return `today at ${time}`;
	if (ago === 1) return `yesterday at ${time}`;
	if (ago <= 6) return `on ${WEEKDAYS[startedAt.getDay()]} at ${time}`;
	return `on ${startedAt.getDate()} ${MONTHS[startedAt.getMonth()]} at ${time}`;
}

/**
 * A2's sentence (§4.3): when the workout in progress was started, then what Discard does with it.
 * Without a start time (the workout has none, or it does not read) the sentence is Discard's alone.
 * `time` is the start's clock reading, as the caller formats it (`toLocaleTimeString`).
 */
export function conflictWords(
	active: { startedAt: string; startParked: 'refused' | 'stuck' | null },
	now: Date,
	time: string
): string {
	const started = new Date(active.startedAt);
	const when =
		active.startedAt && !Number.isNaN(started.getTime())
			? `You started it ${startedWords(started, now, time)}. `
			: '';
	return active.startParked === 'refused'
		? `${when}The server refused it, so discarding deletes it from this device, with what you logged.`
		: `${when}Discarding keeps it in your history as abandoned, with what you logged.`;
}

/**
 * What the signed-out page says under its title (A4, §4.5): the changes waiting on this device and
 * the way back. "Sign in and your workout comes back.", "One change is waiting here. Sign in and it
 * sends, then your workout comes back.", "Three changes are waiting here. Sign in and they send,
 * then your workout comes back."
 */
export function signedOutWords(waiting: number): string {
	if (waiting <= 0) return 'Sign in and your workout comes back.';
	if (waiting === 1)
		return 'One change is waiting here. Sign in and it sends, then your workout comes back.';
	return `${upperFirst(numberWord(waiting))} changes are waiting here. Sign in and they send, then your workout comes back.`;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/**
 * The line under an alternative's name (C6, §8.2): the parts that exist, joined with ' · ', the
 * first with a capital and the others in lower case. "Same movement · last time 80 kg × 5 reps",
 * "Needs a dumbbell", "Same movement · needs a dumbbell"; none, no line (undefined).
 * `reason` is the option's first reason, `needs` its equipment line, `last` the words of its last
 * top set ('last time 80 kg × 5 reps').
 */
export function alternativeLine(parts: {
	reason?: string | null;
	needs?: string | null;
	last?: string | null;
}): string | undefined {
	const said = [parts.reason, parts.needs, parts.last].filter((part): part is string => !!part);
	return said.length === 0
		? undefined
		: said.map((part, i) => (i === 0 ? upperFirst(part) : lowerFirst(part))).join(' · ');
}

/**
 * C5's plates row (§8.1): "Plates for 100 kg" at the set at hand's weight, and "Plates for this
 * bar" while it has none (D14).
 */
export function platesLabel(target: number | null | undefined, unit: WeightUnit): string {
	return target != null && target > 0
		? `Plates for ${formatWeight(target, unit)}`
		: 'Plates for this bar';
}
