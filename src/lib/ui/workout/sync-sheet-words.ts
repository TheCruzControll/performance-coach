/**
 * The sync sheet's words (v2/12b, spec 6.3): which sheet the outbox calls for, and what each says.
 * Pure and Intl-free. A count is digits, and 'A change' for one (the unsent-changes sheet's
 * decision, v2/23d). The words of a change itself are `changeRow` and `problemSentence`
 * (domain/workout/describe.ts); the word beside the clock is sync-words.ts.
 */
import { dependantsOf } from '#lib/client/workout/outbox-rules.ts';
import type { OutboxEntry, OutboxStatus } from '#lib/client/workout/outbox-rules.ts';
import type { ChangeRow, SetValues } from '#lib/domain/workout/describe.ts';
import type { DiscardOffer } from '#lib/domain/workout/discard.ts';

export type SheetKind = 'signed-out' | 'passkey' | 'attention' | 'kept' | 'saved';

/**
 * Which sheet it is, the first that holds: the session (signed out, a recovery session), a change
 * parked for the owner, any change waiting, else everything is saved.
 */
export function sheetKind(status: OutboxStatus | null, entries: readonly OutboxEntry[]): SheetKind {
	if (status?.state === 'signed-out') return 'signed-out';
	if (status?.state === 'passkey') return 'passkey';
	if (entries.some((e) => e.parked)) return 'attention';
	return entries.length > 0 ? 'kept' : 'saved';
}

/** 'A change', '3 changes': a count as the sheet says it. */
const changes = (n: number) => (n === 1 ? 'A change' : `${n} changes`);

export function attentionTitle(parked: number): string {
	return `${changes(parked)} didn’t save`;
}

/** What the change is and why it needs the owner, as one sentence. */
export function attentionLine(row: ChangeRow, problem: string): string {
	return `${row.label}${row.value === null ? '' : ` · ${row.value}`}. ${problem}`;
}

/**
 * What else is on the device while this parked change is shown: the other parked ones, the waiting
 * ones that go by themselves, and those held behind a parked one. Null when there is nothing else.
 */
export function attentionNote(entries: readonly OutboxEntry[], shownSeq: number): string | null {
	const parked = entries.filter((e) => e.parked);
	const heldBehind = new Set(parked.flatMap((p) => dependantsOf(entries, p.seq).map((e) => e.seq)));
	const waiting = entries.filter((e) => !e.parked);
	const held = waiting.filter((e) => heldBehind.has(e.seq)).length;
	const free = waiting.length - held;
	const more = parked.filter((e) => e.seq !== shownSeq).length;
	const parts: string[] = [];
	if (more > 0) {
		parts.push(
			more === 1
				? '1 more needs a look after this one.'
				: `${more} more need a look after this one.`
		);
	}
	if (free > 0) {
		parts.push(
			free === 1
				? '1 more is waiting and sends by itself.'
				: `${free} more are waiting and send by themselves.`
		);
	}
	if (held > 0) {
		const until = more === 0 ? 'for this one' : 'until these are sorted';
		parts.push(held === 1 ? `1 waits ${until}.` : `${held} wait ${until}.`);
	}
	return parts.length > 0 ? parts.join(' ') : null;
}

/**
 * How many changes the question names. An abandon is one change to the owner (a stuck start)
 * whatever number it removes with it: `offer.n` there counts the changes logged in the workout,
 * which its words say. A held end is never asked about.
 */
export function discardCount(offer: DiscardOffer): number {
	return offer.kind === 'discard' ? offer.n : 1;
}

export function confirmTitle(n: number): string {
	return n === 1 ? 'Discard this change?' : `Discard ${n} changes?`;
}

const NO_UNDO = 'There’s no undo.';

/**
 * The sentence under the confirmation: what Discard removes, then that it cannot be undone. A held
 * end offers no Discard, so its words stand alone.
 */
export function confirmLine(offer: DiscardOffer, discardWords: string | undefined): string {
	switch (offer.kind) {
		case 'held':
			return offer.words;
		case 'abandon':
			return `${offer.words} ${NO_UNDO}`;
		case 'discard': {
			const which =
				offer.n === 1
					? ''
					: offer.n === 2
						? 'This one and 1 made after it that depends on it. '
						: `This one and ${offer.n - 1} made after it that depend on it. `;
			return `${which}${discardWords ? `${discardWords} ` : ''}${NO_UNDO}`;
		}
	}
}

export function confirmRows(n: number): { discard: string; keep: string } {
	return n === 1
		? { discard: 'Discard it', keep: 'Keep it' }
		: { discard: 'Discard them', keep: 'Keep them' };
}

/** What a calm sheet says is happening to the changes it lists. */
export function keptLine(status: OutboxStatus | null, n: number): string {
	const one = n === 1;
	const some = changes(n);
	switch (status?.state) {
		case 'offline':
			return one
				? 'A change is waiting. It sends by itself when you’re back online.'
				: `${some} are waiting. They send by themselves when you’re back online.`;
		case 'unreachable':
			return one
				? 'A change is waiting. The server isn’t answering yet, so it sends by itself once it does.'
				: `${some} are waiting. The server isn’t answering yet, so they send by themselves once it does.`;
		case 'retrying':
			return one
				? 'A change is waiting. The server didn’t answer, so it goes again in a moment.'
				: `${some} are waiting. The server didn’t answer, so they go again in a moment.`;
		default:
			return one
				? 'A change is on its way to the server.'
				: `${some} are on their way to the server.`;
	}
}

export function signedOutLine(waiting: number): string {
	const signedOut = 'You’re signed out on this device.';
	if (waiting === 0) return `${signedOut} Nothing is waiting to sync.`;
	return waiting === 1
		? `${signedOut} A change is kept here and sends when you sign in.`
		: `${signedOut} ${waiting} changes are kept here and send when you sign in.`;
}

/**
 * The set's values before this change: the payload of the latest earlier entry that logged or
 * edited the same set, else null (an edit with nothing earlier to compare says what it changed to).
 */
export function beforeOf(entries: readonly OutboxEntry[], seq: number): SetValues | null {
	const entry = entries.find((e) => e.seq === seq);
	if (!entry) return null;
	const earlier = entries
		.filter(
			(e) =>
				e.seq < seq &&
				e.envelope.entityId === entry.envelope.entityId &&
				(e.envelope.type === 'set.log' || e.envelope.type === 'set.edit')
		)
		.sort((a, b) => b.seq - a.seq)[0];
	if (!earlier) return null;
	const { type, payload } = earlier.envelope;
	return type === 'set.log' || type === 'set.edit' ? payload : null;
}

/** The sheet's fixed words. */
export const SHEET_WORDS = {
	fix: 'Fix it',
	tryAgain: 'Try again',
	discard: 'Discard it',
	kept: 'Kept on this device',
	saved: 'Saved',
	savedLine: 'Everything on this device is saved.',
	signIn: { title: 'Sign in to sync', action: 'Sign in' },
	passkey: {
		title: 'Add a passkey to sync',
		line: 'You signed in with a recovery code. Until you add a passkey, everything stays on this device.',
		action: 'Add a passkey'
	},
	stillInvalid: (why: string) => `Still not valid. ${why}`,
	/** A Save that could not go ahead (the sheet was gone, or another answer was still running). */
	notSaved: 'That fix wasn’t saved. The change still needs a look.',
	/** The fix reached the store, but the totals it brings (a segment's) did not. */
	totalsNotSaved: 'The fix was saved, but its new totals weren’t.'
} as const;

/**
 * What a Save says when it did not go through whole, or null when it did (or when a second press
 * of it waits for the first and says nothing). `wrote`: the fix reached the store, so the owner's
 * Save was kept whatever followed; `totalsLost`: the totals it brings were then not written.
 */
export function saveToast(outcome: {
	answer: 'done' | 'busy' | 'gone' | 'failed';
	lost: boolean;
	wrote: boolean;
	totalsLost: boolean;
}): string | null {
	const { answer, lost, wrote, totalsLost } = outcome;
	if (answer === 'busy') return null;
	if (wrote) return totalsLost ? SHEET_WORDS.totalsNotSaved : null;
	return lost || answer === 'gone' || answer === 'failed' ? SHEET_WORDS.notSaved : null;
}
