import { describe, expect, it } from 'vitest';
import type { ProposalCardView } from '#lib/domain/coach/cards.ts';
import type { CoachErrorKind } from '#lib/domain/coach/index.ts';
import {
	conversation,
	newestOpen,
	proposalsOf,
	type AskedTurn,
	type Entry
} from './thread-order.ts';
import type { ShownMessage } from './words.ts';

const asked = (id: string, clientId: string, text = id): ShownMessage => ({
	id,
	from: 'owner',
	text,
	clientId
});

const answer = (id: string, ended: 'Stopped' | 'Interrupted' | 'Failed' | null = null) =>
	({
		id,
		from: 'coach',
		blocks: [],
		ended,
		retryable: ended === 'Interrupted' || ended === 'Failed'
	}) satisfies ShownMessage;

/** A turn of this visit, settled unless said, with no answer and no error. */
function turn(clientMessageId: string, over: Partial<AskedTurn> = {}): AskedTurn {
	return {
		request: { clientMessageId },
		retry: false,
		settled: true,
		answered: false,
		error: null,
		answerMessageId: null,
		proposals: [],
		recorded: [],
		...over
	};
}
const answered = (clientMessageId: string, answerMessageId: string) =>
	turn(clientMessageId, { answered: true, answerMessageId });
const ended = (clientMessageId: string, error: CoachErrorKind) => turn(clientMessageId, { error });

/** The conversation as it reads: a stored message by its id, a turn by its question's id. */
const read = <T extends AskedTurn>(entries: Entry<T>[]) =>
	entries.map((entry) =>
		'turn' in entry ? `turn:${entry.turn.request.clientMessageId}` : entry.message.id
	);

describe('the newest question’s ending is the only one that acts', () => {
	it('the newest turn failed: its ending acts, and the stored answer before it does not', () => {
		const messages = [asked('q1', 'c1'), answer('a1', 'Interrupted')];
		const failed = ended('c2', 'provider'); // nothing stored for it
		const { acting, modes } = conversation(messages, [failed]);
		expect(modes.get(failed)).toBe('whole');
		expect(acting).toEqual({ turn: failed });
	});

	it('an older turn failed and a newer one answered: the failed one offers nothing', () => {
		const messages = [asked('q1', 'c1')];
		const failed = ended('c1', 'provider'); // its question stored, no answer
		const later = answered('c2', 'a2');
		const { acting, modes } = conversation(messages, [failed, later]);
		expect(modes.get(failed)).toBe('ended');
		expect(acting).toEqual({ turn: later });
	});

	it('the newest turn stopped: its ending acts, under its stored partial, not the earlier turn', () => {
		const messages = [asked('q1', 'c1'), answer('a1'), asked('q2', 'c2'), answer('a2', 'Stopped')];
		const first = answered('c1', 'a1');
		const stopped = ended('c2', 'cancelled');
		const { acting, modes, endedAt } = conversation(messages, [first, stopped]);
		expect(modes.get(first)).toBe('whole');
		expect(modes.get(stopped)).toBe('ended');
		expect(endedAt.get('a2')).toBe(stopped);
		expect(acting).toEqual({ turn: stopped });
	});

	it('an answer stopped on an earlier visit: the stored answer acts', () => {
		const messages = [asked('q1', 'c1'), answer('a1'), asked('q2', 'c2'), answer('a2', 'Stopped')];
		expect(conversation(messages, []).acting).toEqual({ answer: 'a2' });
	});

	it('the newest turn stopped before its answer was read: the turn itself acts', () => {
		const stopped = ended('c1', 'cancelled'); // the stored messages not read again yet
		expect(conversation([], [stopped]).acting).toEqual({ turn: stopped });
	});

	it('a stored stopped answer followed by a live turn: the live turn acts, not the stored one', () => {
		const messages = [asked('q1', 'c1'), answer('a1', 'Stopped')];
		const running = turn('c2', { settled: false });
		expect(conversation(messages, [running]).acting).toEqual({ turn: running });
		// Once that turn is answered too, it still acts (it has no ending to offer).
		const done = answered('c2', 'a2');
		expect(conversation(messages, [done]).acting).toEqual({ turn: done });
	});

	it('with no turn on this visit, the last stored answer acts', () => {
		const messages = [asked('q1', 'c1'), answer('a1', 'Stopped')];
		expect(conversation(messages, []).acting).toEqual({ answer: 'a1' });
		expect(conversation([asked('q1', 'c1')], []).acting).toBeNull();
	});
});

describe('turns read in the order they were asked', () => {
	it('an answered turn stays above a later question stored with its stopped answer', () => {
		const messages = [
			asked('q0', 'c0'),
			answer('a0'),
			asked('q1', 'c1'),
			answer('a1'),
			asked('q2', 'c2'),
			answer('a2', 'Stopped')
		];
		const first = answered('c1', 'a1');
		const stopped = ended('c2', 'cancelled');
		const { entries, hidden } = conversation(messages, [first, stopped]);
		expect([...hidden].sort()).toEqual(['a1', 'q1']);
		expect(read(entries)).toEqual(['q0', 'a0', 'turn:c1', 'q2', 'a2', 'turn:c2']);
	});

	it('a turn whose question is not stored sits before the next turn’s that is', () => {
		const messages = [asked('q0', 'c0'), answer('a0'), asked('q2', 'c2'), answer('a2', 'Stopped')];
		const limited = ended('c1', 'rate_limited'); // refused: nothing stored
		const stopped = ended('c2', 'cancelled');
		expect(read(conversation(messages, [limited, stopped]).entries)).toEqual([
			'q0',
			'a0',
			'turn:c1',
			'q2',
			'a2',
			'turn:c2'
		]);
	});

	it('a turn asked last, with nothing stored yet, reads last', () => {
		const messages = [asked('q0', 'c0'), answer('a0')];
		const running = turn('c1', { settled: false });
		expect(read(conversation(messages, [running]).entries)).toEqual(['q0', 'a0', 'turn:c1']);
	});

	it('a Retry reads after the stored answers of the question it asks again', () => {
		const messages = [asked('q1', 'c1'), answer('a1', 'Interrupted'), asked('q2', 'c2')];
		const again = turn('c1', { retry: true, settled: false });
		const { entries, hidden } = conversation(messages, [again]);
		expect(hidden.size).toBe(0);
		expect(read(entries)).toEqual(['q1', 'a1', 'turn:c1', 'q2']);
	});

	it('lists each stored message and each turn at most once', () => {
		const messages = [
			asked('q1', 'c1'),
			answer('a1'),
			asked('q2', 'c2'),
			answer('a2', 'Failed'),
			asked('q3', 'c3')
		];
		const turns = [answered('c1', 'a1'), ended('c4', 'busy'), ended('c3', 'provider')];
		const ids = read(conversation(messages, turns).entries);
		expect(new Set(ids).size).toBe(ids.length);
	});
});

describe('each ending is said once', () => {
	it('the newest turn’s timeout is said right under its stored partial, which says no ‘Failed’', () => {
		const messages = [asked('q1', 'c1'), answer('p1', 'Failed')];
		const timedOut = ended('c1', 'timeout');
		const { modes, endedAt, entries } = conversation(messages, [timedOut]);
		expect(modes.get(timedOut)).toBe('ended');
		expect(endedAt.get('p1')).toBe(timedOut);
		expect(read(entries)).toEqual(['q1', 'p1', 'turn:c1']);
		expect(entries.at(-1)).toEqual({ turn: timedOut, mode: 'ended', ends: 'p1' });
	});

	it('after a Retry fails too, only the newest partial’s ending is the turn’s', () => {
		const messages = [asked('q1', 'c1'), answer('p1', 'Failed'), answer('p2', 'Failed')];
		const again = turn('c1', { retry: true, error: 'timeout' });
		const { endedAt } = conversation(messages, [again]);
		expect([...endedAt.keys()]).toEqual(['p2']);
	});

	it('an interrupted turn and its Retry, interrupted too: one ending, the Retry’s, under the newest partial', () => {
		const messages = [asked('q1', 'c1'), answer('p1', 'Interrupted'), answer('p2', 'Interrupted')];
		const dropped = ended('c1', 'interrupted');
		const again = turn('c1', { retry: true, error: 'interrupted' });
		const { modes, endedAt, entries, acting } = conversation(messages, [dropped, again]);
		expect(modes.get(dropped)).toBeNull();
		expect(modes.get(again)).toBe('ended');
		expect([...endedAt]).toEqual([['p2', again]]);
		expect(read(entries)).toEqual(['q1', 'p1', 'p2', 'turn:c1']);
		expect(entries.at(-1)).toEqual({ turn: again, mode: 'ended', ends: 'p2' });
		expect(acting).toEqual({ turn: again });
	});

	it('an interrupted turn whose Retry stored nothing and failed: one ending, the Retry’s, under the partial', () => {
		const messages = [asked('q1', 'c1'), answer('p1', 'Interrupted')];
		const dropped = ended('c1', 'interrupted');
		const again = turn('c1', { retry: true, error: 'provider' });
		const { modes, endedAt, entries, acting } = conversation(messages, [dropped, again]);
		expect(modes.get(dropped)).toBeNull();
		expect(modes.get(again)).toBe('ended');
		expect([...endedAt]).toEqual([['p1', again]]);
		expect(read(entries)).toEqual(['q1', 'p1', 'turn:c1']);
		expect(entries.at(-1)).toEqual({ turn: again, mode: 'ended', ends: 'p1' });
		expect(acting).toEqual({ turn: again });
	});

	it('an interrupted turn says its ending under its stored partial, so it is not drawn anew', () => {
		const messages = [asked('q1', 'c1'), answer('p1', 'Interrupted')];
		const dropped = ended('c1', 'interrupted');
		const { modes, endedAt } = conversation(messages, [dropped]);
		expect(modes.get(dropped)).toBe('ended');
		expect(endedAt.get('p1')).toBe(dropped);
	});

	it('a dropped stream whose answer the server finished: the stored answer says it all', () => {
		const messages = [asked('q1', 'c1'), answer('a1')];
		const dropped = ended('c1', 'interrupted');
		const { modes, endedAt, entries, acting } = conversation(messages, [dropped]);
		expect(modes.get(dropped)).toBeNull();
		expect(endedAt.size).toBe(0);
		expect(read(entries)).toEqual(['q1', 'a1']);
		expect(acting).toEqual({ answer: 'a1' });
	});

	it('an ending with nothing stored after its question is the turn’s own', () => {
		const busy = ended('c1', 'busy');
		const { entries, endedAt } = conversation([asked('q1', 'c1')], [busy]);
		expect(endedAt.size).toBe(0);
		expect(entries.at(-1)).toEqual({ turn: busy, mode: 'ended' });
	});

	it('a turn keeps its place when its stored messages arrive, so its ending is not drawn anew', () => {
		const timedOut = ended('c1', 'timeout');
		// Before the stored messages are read again it shows whole, last; after, still last.
		const before = conversation([asked('q0', 'c0'), answer('a0')], [timedOut]);
		const after = conversation(
			[asked('q0', 'c0'), answer('a0'), asked('q1', 'c1'), answer('p1', 'Failed')],
			[timedOut]
		);
		expect(read(before.entries).at(-1)).toBe('turn:c1');
		expect(read(after.entries).at(-1)).toBe('turn:c1');
	});

	it('a timeout keeps saying its ending once a later question is asked, offering nothing then', () => {
		const messages = [asked('q1', 'c1'), answer('p1', 'Failed')];
		const timedOut = ended('c1', 'timeout');
		const later = turn('c2', { settled: false });
		const { modes, endedAt, entries, acting } = conversation(messages, [timedOut, later]);
		expect(modes.get(timedOut)).toBe('ended');
		expect(endedAt.get('p1')).toBe(timedOut);
		expect(read(entries)).toEqual(['q1', 'p1', 'turn:c1', 'turn:c2']);
		expect(acting).toEqual({ turn: later });
	});
});

describe('only the newest open proposal’s Accept is amber (v2/19f, spec 7.2)', () => {
	const card = (id: string, over: Partial<ProposalCardView> = {}): ProposalCardView => ({
		id,
		kind: 'program_adjustment',
		status: 'proposed',
		title: id,
		rationale: '',
		rows: [],
		impactLines: [],
		warnings: [],
		appliedVersion: null,
		supersededReason: null,
		...over
	});

	it('is the newest open one; when it is decided, the next newest open one', () => {
		expect(newestOpen([card('p1'), card('p2')])).toBe('p2');
		expect(newestOpen([card('p1'), card('p2', { status: 'applied', appliedVersion: 2 })])).toBe(
			'p1'
		);
		expect(
			newestOpen([card('p1', { status: 'rejected' }), card('p2', { status: 'rejected' })])
		).toBe(null);
	});

	it('leaves out a card not read yet, and a review’s next cycle, whose start is chosen there', () => {
		const choose = card('p2', { chooseStart: true, reviewHref: '/progress/reviews/c-1' });
		expect(newestOpen([card('p1'), choose, undefined])).toBe('p1');
		expect(newestOpen([])).toBe(null);
	});

	it('reads the cards in the conversation’s order: stored ones and this visit’s turns', () => {
		const messages: ShownMessage[] = [
			asked('q1', 'c1'),
			answer('a1'),
			{ id: 'p1', from: 'proposal', card: card('p1') },
			asked('q2', 'c2')
		];
		const asking = turn('c2', { settled: false, proposals: [{ id: 'p2' }] });
		const { entries } = conversation(messages, [asking]);
		expect(entries.flatMap(proposalsOf)).toEqual(['p1', 'p2']);
		// A turn that shows only how it ended shows no card of its own: the stored one does.
		const cut = turn('c1', { error: 'timeout', proposals: [{ id: 'p1' }] });
		const partial = [asked('q1', 'c1'), answer('a1', 'Failed'), messages[2]!];
		expect(conversation(partial, [cut]).entries.flatMap(proposalsOf)).toEqual(['p1']);
	});
});

describe('a proposal that arrived in an answer cut short', () => {
	const proposal: ShownMessage = {
		id: 'p1',
		from: 'proposal',
		card: {
			id: 'p1',
			kind: 'program_adjustment',
			status: 'proposed',
			title: 'Reverse lunges',
			rationale: '',
			rows: [],
			impactLines: [],
			warnings: [],
			appliedVersion: null,
			supersededReason: null
		}
	};

	it('is shown after the stored partial, whatever the partial’s ending says', () => {
		for (const end of ['Failed', 'Interrupted', 'Stopped'] as const) {
			const messages = [asked('q1', 'c1'), answer('a1', end), proposal];
			expect(read(conversation(messages, []).entries), end).toEqual(['q1', 'a1', 'p1']);
		}
	});

	it('is shown when this visit’s turn timed out: the turn’s ending follows the card', () => {
		const messages = [asked('q1', 'c1'), answer('a1', 'Failed'), proposal];
		const cut = ended('c1', 'timeout');
		const { entries, hidden, endedAt } = conversation(messages, [cut]);
		expect(hidden.has('p1')).toBe(false);
		expect(read(entries)).toEqual(['q1', 'a1', 'p1', 'turn:c1']);
		// The stored partial says no ending of its own: the turn says it, once.
		expect(endedAt.get('a1')).toBe(cut);
	});
});
