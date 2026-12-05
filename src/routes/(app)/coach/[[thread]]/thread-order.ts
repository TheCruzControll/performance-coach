/**
 * How a conversation's stored messages and the turns asked on this visit read together
 * (Thread.svelte; v2/19d, section 5.5):
 * - A turn shows whole while it runs or once its answer is shown, and then hides the stored copies
 *   of its question, answer, cards and weigh-ins. A turn that ended otherwise gives way to what
 *   the server stored, and keeps only how it ended (`ended`) when nothing was stored after its
 *   question, or when what was stored is a partial answer, whose stored ending knows less (a
 *   timeout is stored as 'Failed'). Then the stored answer says no ending of its own, so it is
 *   said once, by the turn, right under that answer (`ends`). The turn keeps its place and its
 *   words when the stored messages arrive and when a later question is asked, so its ending is
 *   not drawn, or announced, a second time. When the server finished the answer after all (a
 *   dropped stream), the stored answer says it all. A question asked again (a Retry) has one
 *   ending, its newest turn's: an older turn for it that ended says nothing of its own.
 * - Turns read in the order they were asked: each sits after the stored messages of its own
 *   question (a Retry after the answers it asks again), and a turn whose question is not stored
 *   before the next turn's that is, or last.
 * - Only the newest question's ending offers its action (Ask again, Try again): the newest turn's
 *   when it shows, else the last stored answer's.
 * - Only the newest open proposal's Accept is amber (v2/19f, spec 7.2): `newestOpen`.
 */
import { cardState, type ProposalCardView } from '#lib/domain/coach/cards.ts';
import type { CoachErrorKind } from '#lib/domain/coach/index.ts';
import { weighInKey } from '#lib/domain/coach/recorded.ts';
import type { ShownMessage } from './words.ts';

/** What the conversation reads of a turn asked on this visit (CoachTurn). */
export interface AskedTurn {
	readonly request: { readonly clientMessageId: string };
	/** A Retry of a stored question: the conversation already shows the owner's words. */
	readonly retry: boolean;
	/** The screen has read what was stored since the turn ended. */
	readonly settled: boolean;
	/** The turn's answer was completed, stored and shown. */
	readonly answered: boolean;
	readonly error: CoachErrorKind | null;
	readonly answerMessageId: string | null;
	readonly proposals: readonly { readonly id: string }[];
	readonly recorded: readonly { readonly id: number; readonly runId: string }[];
}

/**
 * How a turn shows: `whole` while it runs or once its answer is shown; `ended`, only how it ended;
 * null when what was stored says it all, or a newer turn for the same question says how it ended.
 */
export type TurnMode = 'whole' | 'ended' | null;

/**
 * One item of the conversation, in order: a stored message, or a turn that shows. A turn that
 * says the ending of the stored answer just before it names that answer (`ends`).
 */
export type Entry<T> =
	{ message: ShownMessage } | { turn: T; mode: 'whole' | 'ended'; ends?: string };

/** The newest question's ending, the only one that offers its action. */
export type Acting<T> = { turn: T } | { answer: string } | null;

export interface Conversation<T> {
	modes: ReadonlyMap<T, TurnMode>;
	/** Stored messages a whole turn already shows. */
	hidden: ReadonlySet<string>;
	entries: Entry<T>[];
	/** A stored answer whose ending a turn says instead, by the answer's id. */
	endedAt: ReadonlyMap<string, T>;
	acting: Acting<T>;
}

const ownerAt = (messages: readonly ShownMessage[], turn: AskedTurn) =>
	messages.findIndex((m) => m.from === 'owner' && m.clientId === turn.request.clientMessageId);

/** Where a stored question's exchange ends: at the next question stored, or the end. */
function exchangeEnd(messages: readonly ShownMessage[], at: number): number {
	const next = messages.findIndex((m, i) => i > at && m.from === 'owner');
	return next < 0 ? messages.length : next;
}

/** The last answer stored for the question at `at`, if any. */
const lastAnswer = (messages: readonly ShownMessage[], at: number) =>
	messages.slice(at + 1, exchangeEnd(messages, at)).findLast((m) => m.from === 'coach');

function modeOf(messages: readonly ShownMessage[], turn: AskedTurn): TurnMode {
	const at = turn.settled && !turn.answered ? ownerAt(messages, turn) : -1;
	if (at < 0) return 'whole';
	if (messages[at + 1]?.from !== 'coach') return 'ended';
	const stored = lastAnswer(messages, at);
	return turn.error && stored?.from === 'coach' && stored.ended ? 'ended' : null;
}

/** The conversation's stored messages and this visit's turns (oldest first), as they read. */
export function conversation<T extends AskedTurn>(
	messages: readonly ShownMessage[],
	turns: readonly T[]
): Conversation<T> {
	const newest = turns.at(-1);
	// A Retry asks a stored question again under its id, beside the turn that asked it before: only
	// the newest turn for a question says how it ended, and an older one says nothing of its own.
	const latest = new Map(turns.map((turn) => [turn.request.clientMessageId, turn]));
	const modes = new Map(
		turns.map((turn) => {
			const mode = modeOf(messages, turn);
			return [
				turn,
				mode === 'ended' && latest.get(turn.request.clientMessageId) !== turn ? null : mode
			];
		})
	);

	const hidden = new Set(
		turns.flatMap((turn) => {
			if (modes.get(turn) !== 'whole') return [];
			const owner = turn.retry ? undefined : messages[ownerAt(messages, turn)]?.id;
			return [
				owner,
				turn.answered ? turn.answerMessageId : null,
				...turn.proposals.map((p) => p.id),
				...turn.recorded.map((r) => weighInKey(r.id, r.runId))
			].filter((id): id is string => id != null);
		})
	);

	// Each turn goes before the stored message at `before[i]`: after its own question's exchange,
	// or, its question not stored yet, before the next turn's question that is.
	const owners = turns.map((turn) => ownerAt(messages, turn));
	const before: number[] = [];
	let next = messages.length;
	for (let i = turns.length - 1; i >= 0; i--) {
		const at = owners[i]!;
		before[i] = at < 0 ? next : exchangeEnd(messages, at);
		if (at >= 0) next = at;
	}

	// An ended turn after a stored answer says that answer's ending: its exchange's last answer.
	const endedAt = new Map<string, T>();
	const ends = new Map<T, string>();
	turns.forEach((turn, i) => {
		const at = owners[i]!;
		if (modes.get(turn) !== 'ended' || at < 0) return;
		const answer = lastAnswer(messages, at);
		if (!answer) return;
		endedAt.set(answer.id, turn);
		// Right under it, when nothing was stored between them.
		if (messages[before[i]! - 1] === answer) ends.set(turn, answer.id);
	});

	const entries: Entry<T>[] = [];
	for (let at = 0; at <= messages.length; at++) {
		turns.forEach((turn, i) => {
			const mode = modes.get(turn);
			const under = ends.get(turn);
			if (before[i] === at && mode)
				entries.push(under === undefined ? { turn, mode } : { turn, mode, ends: under });
		});
		const message = messages[at];
		if (message && !hidden.has(message.id)) entries.push({ message });
	}

	// The newest question is this visit's newest turn when it shows; else it is stored.
	const shown = messages.findLast((m) => m.from === 'owner' || m.from === 'coach');
	const acting: Acting<T> =
		newest && modes.get(newest)
			? { turn: newest }
			: shown?.from === 'coach'
				? { answer: shown.id }
				: null;

	return { modes, hidden, entries, endedAt, acting };
}

/** The proposals an entry shows, by id, in order: a stored card, or a whole turn's. */
export function proposalsOf<T extends AskedTurn>(entry: Entry<T>): string[] {
	if ('turn' in entry) return entry.mode === 'whole' ? entry.turn.proposals.map((p) => p.id) : [];
	return entry.message.from === 'proposal' ? [entry.message.id] : [];
}

/**
 * The newest open proposal of the cards in view, oldest first, whose Accept is the screen's one
 * amber button (D15); null when none is open. Each older open one's Accept is quiet, and takes the
 * amber one when every newer one is decided. A card not read yet (undefined) shows no Accept, and
 * a review's next cycle chooses its start in the review: neither counts.
 */
export function newestOpen(cards: readonly (ProposalCardView | undefined)[]): string | null {
	return cards.findLast((card) => card && cardState(card).kind === 'proposed')?.id ?? null;
}
