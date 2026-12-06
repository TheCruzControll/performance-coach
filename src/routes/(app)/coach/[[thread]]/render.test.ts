/**
 * The top line and a proposal conversation as the server renders them (svelte/server), which is
 * what paints first; e2e/coach-screen.serial.e2e.ts and e2e/coach-proposals.serial.e2e.ts cover the
 * browser.
 * - The top line: the screen's name is its one heading, the practice coach's words sit beside it
 *   and not inside it, and History is at the right.
 * - A proposal conversation says things once: titled by its proposal, no recommendation block
 *   repeating the card's 'Nothing changes until you accept', the note a footnote under the card.
 */
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import type { ProposalCardView } from '#lib/domain/coach/cards.ts';
import type { CompletedBlock } from '#lib/domain/coach/index.ts';
import {
	composerHeld,
	composerHold,
	composerPlaceholder,
	type LastTurn
} from '#lib/ui/coach/coach-notices.ts';
import { outcomeTitle } from './proposal-thread.ts';
import ArchivedFoot from './ArchivedFoot.svelte';
import Thread from './Thread.svelte';
import TopLine from './TopLine.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://app/coach/t1'), state: {} },
	navigating: { to: null }
}));
vi.mock('$app/navigation', () => ({
	pushState: vi.fn(),
	replaceState: vi.fn(),
	invalidateAll: vi.fn()
}));

/** The text of an HTML fragment: no tags, no Svelte comments, whitespace collapsed. */
const text = (fragment: string) =>
	fragment
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();

/** The inner HTML of the first element whose opening tag matches `open`, nested ones included. */
function element(html: string, open: RegExp): string {
	const start = html.search(open);
	if (start < 0) throw new Error(`no element matching ${open}`);
	const tag = /^<(\w+)/.exec(html.slice(start))![1]!;
	const tags = new RegExp(`<(/?)${tag}\\b[^>]*>`, 'g');
	tags.lastIndex = start;
	let depth = 0;
	for (let m = tags.exec(html); m; m = tags.exec(html)) {
		depth += m[1] ? -1 : 1;
		if (depth === 0) return html.slice(start, m.index + m[0].length);
	}
	throw new Error(`unclosed ${tag}`);
}

describe('TopLine', () => {
	it('names the screen in its one heading, with History at the right', () => {
		const html = render(TopLine, { props: { name: 'Coach' } }).body;
		expect(text(element(html, /<h1/))).toBe('Coach');
		expect(html).toContain('href="/coach/history"');
		expect(html).toContain('data-testid="coach-history"');
		expect(html).not.toContain('mock-badge');
	});

	it('puts the practice coach’s two words beside the heading, not inside it', () => {
		const html = render(TopLine, { props: { name: 'Coach', practice: true } }).body;
		expect(text(element(html, /<h1/))).toBe('Coach');
		expect(text(element(html, /<span class="practice/))).toMatch(/^· Practice coach/);
		expect(html).toContain('data-testid="mock-badge"');
	});
});

describe('TopLine’s name as a control (v2/20d)', () => {
	const id = '0b6f6a52-1c55-4d2e-9a52-6d1f1e0c2a11';
	const control = (props: Record<string, unknown>) =>
		render(TopLine, { props: { name: 'Bench block', ...props } }).body;

	it('is a button inside the one heading, which still reads the name, with its hint outside', () => {
		const html = control({ threadId: id, manage: true });
		const heading = element(html, /<h1/);
		expect(text(heading)).toBe('Bench block');
		const button = element(heading, /<button/);
		expect(button).toContain('aria-haspopup="dialog"');
		expect(button).toContain('aria-describedby="manage-hint"');
		expect(button).toContain('data-testid="thread-name"');
		// The chevron is a mark, not a word.
		expect(button).toContain('aria-hidden="true"');
		const hint = element(html, /<span id="manage-hint"/);
		expect(text(hint)).toBe('Rename or archive this conversation');
		expect(heading).not.toContain('id="manage-hint"');
	});

	it('is plain text where the conversation cannot be managed', () => {
		for (const props of [{}, { threadId: id }, { manage: true }]) {
			const html = control(props);
			expect(html).not.toContain('<button');
			expect(html).not.toContain('manage-hint');
			expect(text(element(html, /<h1/))).toBe('Bench block');
		}
	});

	it('has History lead back to the conversation it is on, and to the list from the greeting', () => {
		expect(control({ threadId: id, manage: true })).toContain(`href="/coach/history?from=${id}"`);
		expect(control({ threadId: id })).toContain(`href="/coach/history?from=${id}"`);
		expect(control({})).toContain('href="/coach/history"');
	});
});

describe('TopLine on an archived conversation (v2/20e)', () => {
	const archived = () =>
		render(TopLine, {
			props: {
				name: 'Bench block',
				threadId: '0b6f6a52-1c55-4d2e-9a52-6d1f1e0c2a11',
				archived: true
			}
		}).body;

	it('is the way back to Archived, with no History link and no control on the name', () => {
		const html = archived();
		const back = element(html, /<a class="back-link/);
		expect(text(back)).toBe('Archived');
		expect(back).toContain('href="/coach/history/archived"');
		expect(back).toContain('data-testid="back-to-archived"');
		expect(html).not.toContain('coach-history');
		expect(html).not.toContain('<button');
		expect(html).not.toContain('manage-hint');
	});

	it('keeps the name as the page’s one heading, visually hidden', () => {
		const html = archived();
		const heading = element(html, /<h1/);
		expect(text(heading)).toBe('Bench block');
		expect(heading).toContain('id="thread-title"');
		expect(heading).toContain('visually-hidden');
		expect(html.match(/<h1/g)).toHaveLength(1);
	});
});

describe('ArchivedFoot (v2/20e)', () => {
	const foot = (archivedOn: string | null) =>
		render(ArchivedFoot, { props: { id: 't1', archivedOn } }).body;

	it('says when it was archived and offers one quiet button, with no failure yet', () => {
		const html = foot('Archived on 12 Oct.');
		expect(text(element(html, /<p class="when/))).toBe(
			'Archived on 12 Oct. Bring it back to carry on.'
		);
		const button = element(html, /<button/);
		expect(text(button)).toBe('Bring it back');
		expect(button).toContain('data-testid="unarchive"');
		expect(button).toContain('data-variant="secondary"');
		expect(html).toContain('data-testid="archived-foot"');
		expect(html).not.toContain('unarchive-failed');
	});

	it('is the bare invitation when the day is not known', () => {
		expect(text(element(foot(null), /<p class="when/))).toBe('Bring it back to carry on.');
	});
});

describe('Thread on an archived conversation (v2/20e)', () => {
	const thread = (archived: boolean) => ({
		id: 't9',
		title: 'Bench block',
		archived,
		archivedOn: archived ? 'Archived on 12 Oct.' : null,
		named: false,
		messages: [{ id: 'o1', from: 'owner' as const, text: 'How is my bench?', clientId: 'c1' }]
	});
	const body = (archived: boolean) => render(Thread, { props: { thread: thread(archived) } }).body;

	it('draws the foot after the conversation, and no banner', () => {
		const html = body(true);
		expect(html).toContain('data-testid="archived-foot"');
		expect(html.indexOf('data-testid="archived-foot"')).toBeGreaterThan(html.indexOf('</article>'));
		expect(text(element(html, /<p class="when/))).toBe(
			'Archived on 12 Oct. Bring it back to carry on.'
		);
		expect(html).not.toContain('archived-banner');
	});

	it('draws no foot on an open conversation', () => {
		expect(body(false)).not.toContain('archived-foot');
	});
});

describe('Thread with a proposal', () => {
	const words = (block: number, kind: CompletedBlock['kind'], said: string): CompletedBlock => ({
		block,
		kind,
		method: null,
		ast: [{ type: 'paragraph', children: [{ type: 'text', text: said }] }],
		sources: [],
		grounded: true
	});
	const card: ProposalCardView = {
		id: 'p1',
		kind: 'program_adjustment',
		status: 'proposed',
		title: 'Replace Bulgarian split squat',
		rationale: 'You said you dislike it.',
		rows: [],
		impactLines: [],
		warnings: [],
		appliedVersion: null,
		supersededReason: null
	};
	const question = 'I hate Bulgarian split squats, so replace them';
	const html = render(Thread, {
		props: {
			thread: {
				id: 't1',
				title: question,
				archived: false,
				archivedOn: null,
				named: false,
				messages: [
					{ id: 'o1', from: 'owner', text: question, clientId: 'c1' },
					{
						id: 'a1',
						from: 'coach',
						blocks: [
							words(0, 'note', 'Noted that you dislike Bulgarian split squats.'),
							words(1, 'recommendation', 'I’ve drafted that change; nothing changes until you do.')
						],
						ended: null,
						retryable: false
					},
					{ id: 'p1', from: 'proposal', card }
				]
			}
		}
	}).body;

	it('is titled by its outcome, the proposal, not the question', () => {
		// The name is the top line's: Thread writes its outcome to its bound title, and the
		// article is labelled by the top line's heading, which holds no heading of its own here.
		expect(outcomeTitle(question, [card])).toBe('Replace Bulgarian split squat');
		// A name the owner gave it is theirs, over the proposal's (v2/20d): Thread passes `named`.
		expect(outcomeTitle('Split squat swap', [card], true)).toBe('Split squat swap');
		expect(html).toContain('aria-labelledby="thread-title"');
		expect(html).not.toContain('<h2');
	});

	it('leaves out the recommendation and its second ‘nothing changes’', () => {
		expect(html).not.toContain('data-testid="answer-block"');
		expect(html).not.toContain('data-testid="coach-message"');
		expect(text(html)).not.toMatch(/Recommendation|drafted that change|nothing changes/i);
	});

	it('shows the note once, as a footnote with the proposal', () => {
		const proposal = element(html, /<li class="coach[^"]*" data-testid="proposal"/);
		const footnote = element(proposal, /<div class="footnote/);
		expect(text(footnote)).toMatch(
			/^Coach’s note: ?Noted that you dislike Bulgarian split squats\.$/
		);
		// One quiet line under the card (v2/19f, spec 7.6): the info mark is gone.
		expect(footnote).not.toContain('<svg');
		expect(text(html).match(/Noted that you dislike/g)).toHaveLength(1);
	});

	it('holds the card’s place with one quiet line while its code loads, not skeleton rows', () => {
		const loading = element(
			html,
			/<p class="opening[^"]*" role="status" data-testid="proposal-loading"/
		);
		expect(text(loading)).toBe('Opening the proposal “Replace Bulgarian split squat”');
		expect(html).not.toContain('aria-busy="true" data-testid="proposal-loading"');
	});

	it('shows a proposal that arrived in an answer stored as failed, after the answer’s ending', () => {
		const partial = render(Thread, {
			props: {
				thread: {
					id: 't1',
					title: question,
					archived: false,
					archivedOn: null,
					named: false,
					messages: [
						{ id: 'o1', from: 'owner', text: question, clientId: 'c1' },
						{
							id: 'a1',
							from: 'coach',
							blocks: [words(0, 'fact', 'Your Bulgarian split squats are on Wednesday.')],
							ended: 'Failed',
							retryable: true
						},
						{ id: 'p1', from: 'proposal', card }
					]
				}
			}
		}).body;
		const answer = element(partial, /<li class="coach[^"]*" data-testid="coach-message"/);
		// The store keeps only 'Failed', so it reads as the coach's side; the card is still there.
		expect(text(answer)).toMatch(/The coach service had a problem\./);
		expect(partial.indexOf('data-testid="coach-message"')).toBeLessThan(
			partial.indexOf('data-testid="proposal"')
		);
		expect(partial).toContain('data-testid="proposal-loading"');
	});
});

describe('a practice build’s answers (v2/19b, section 3.7)', () => {
	const answered = (practice: boolean) =>
		render(Thread, {
			props: {
				thread: {
					id: 't2',
					title: 'Bench',
					archived: false,
					archivedOn: null,
					named: false,
					messages: [
						{ id: 'o2', from: 'owner', text: 'Bench?', clientId: 'c2' },
						{
							id: 'a2',
							from: 'coach',
							blocks: [
								{
									block: 0,
									kind: 'fact',
									method: null,
									ast: [{ type: 'paragraph', children: [{ type: 'text', text: 'Up 2 kg.' }] }],
									sources: [],
									grounded: true
								}
							],
							ended: null,
							retryable: false
						}
					]
				},
				practice
			}
		}).body;

	it('says under each answer that it is scripted, and only on a practice build', () => {
		const line = 'A scripted answer for testing, not from the real coach';
		expect(text(element(answered(true), /<p class="practice[^"]*"/))).toBe(line);
		expect(answered(false)).not.toContain('data-testid="mock-answer"');
	});
});

describe('a stopped answer (v2/19c, section 5.4)', () => {
	const stopped = (props: { onaskagain?: (text: string) => void; ended?: string } = {}) =>
		render(Thread, {
			props: {
				thread: {
					id: 't3',
					title: 'Squat',
					archived: false,
					archivedOn: null,
					named: false,
					messages: [
						{ id: 'o3', from: 'owner', text: 'How is my squat?', clientId: 'c3' },
						{
							id: 'a3',
							from: 'coach',
							blocks: [
								{
									block: 0,
									kind: 'note',
									method: null,
									ast: [{ type: 'paragraph', children: [{ type: 'text', text: 'Your squat' }] }],
									sources: [],
									grounded: true
								}
							],
							ended: props.ended ?? 'Stopped',
							retryable: false
						}
					]
				},
				onaskagain: props.onaskagain
			}
		}).body;

	it('keeps what was written and says it was stopped in one quiet line, with Ask again', () => {
		const html = stopped({ onaskagain: () => {} });
		expect(text(html)).toContain('Your squat');
		const line = element(html, /<p class="ended quiet[^"]*" data-testid="answer-ended"/);
		expect(text(line)).toBe('You stopped this answer Ask again');
		expect(line).toMatch(/<button type="button" class="text-link again[^"]*"/);
		// The old warning badge is gone, and nothing offers to send it again under its id.
		expect(html).not.toContain('class="badge');
		expect(text(html)).not.toMatch(/Try again|Stopped/);
	});

	it('offers no Ask again where the composer cannot take it', () => {
		const line = element(stopped(), /<p class="ended quiet[^"]*"/);
		expect(text(line)).toBe('You stopped this answer');
		expect(line).not.toContain('<button');
	});

	it('says an interrupted answer on one red line, with what happened (v2/19d)', () => {
		const html = stopped({ onaskagain: () => {}, ended: 'Interrupted' });
		expect(html).not.toContain('You stopped this answer');
		const ending = element(html, /<div class="ending failed[^"]*"/);
		// Stored, it is history: read in place, not announced again each time it is drawn.
		expect(ending).not.toContain('role=');
		expect(ending).toContain('data-testid="answer-ended"');
		expect(text(ending)).toBe(
			'The answer was interrupted. The connection dropped before I finished. Your question is kept.'
		);
		// The badge is gone, and with no stream client loaded there is nothing to retry with.
		expect(html).not.toContain('class="badge');
		expect(html).not.toMatch(/<button[^>]*class="row/);
	});

	it('says a failed answer in the coach-side failure’s words', () => {
		const html = stopped({ ended: 'Failed' });
		expect(text(element(html, /<div class="ending failed[^"]*"/))).toMatch(
			/^The coach service had a problem\. Something went wrong on the coach’s side\./
		);
	});
});

describe('how an answer ended, with this visit’s turns (v2/19d)', () => {
	type Turn = Record<string, unknown> & {
		request: { clientMessageId: string; text: string; threadId: string };
	};

	const fact = (said: string): CompletedBlock => ({
		block: 0,
		kind: 'fact',
		method: null,
		ast: [{ type: 'paragraph', children: [{ type: 'text', text: said }] }],
		sources: [],
		grounded: true
	});

	/** A turn of this visit as Thread reads it: settled, its question `text`, with no answer. */
	const turn = (
		clientMessageId: string,
		text: string,
		over: Record<string, unknown> = {}
	): Turn => ({
		request: { clientMessageId, text, threadId: 't4' },
		retry: false,
		threadId: 't4',
		settled: true,
		running: false,
		answered: false,
		error: null,
		retryAt: null,
		answerMessageId: null,
		chips: [],
		drafts: [],
		blocks: [],
		proposals: [],
		recorded: [],
		...over
	});

	const conversationWith = (messages: unknown[], turns: Turn[]) =>
		render(Thread, {
			props: {
				thread: { id: 't4', title: 'Week', archived: false, messages } as never,
				live: { visible: turns, running: false, retry: vi.fn(), again: vi.fn() } as never,
				onaskagain: () => {}
			}
		}).body;

	const stoppedAnswer = (id: string, said: string) => ({
		id,
		from: 'coach',
		blocks: [fact(said)],
		ended: 'Stopped',
		retryable: false
	});

	it('offers Ask again on a stored stopped answer only while it is the newest question’s', () => {
		const stored = [
			{ id: 'o1', from: 'owner', text: 'How is my squat?', clientId: 'c1' },
			stoppedAnswer('a1', 'Your squat')
		];
		expect(text(conversationWith(stored, []))).toMatch(/You stopped this answer Ask again$/);
		// A question asked after it and answered here: the stopped answer above offers nothing.
		const later = turn('c2', 'And my bench?', {
			answered: true,
			answerMessageId: 'a2',
			blocks: [fact('Bench is up.')]
		});
		const html = conversationWith(stored, [later]);
		expect(text(element(html, /<p class="ended quiet[^"]*"/))).toBe('You stopped this answer');
		expect(text(html)).not.toContain('Ask again');
		expect(text(html)).toContain('Bench is up.');
	});

	it('reads in the order asked: an answer from this visit stays above a later stopped one', () => {
		const stored = [
			{ id: 'o1', from: 'owner', text: 'First question', clientId: 'c1' },
			{ id: 'a1', from: 'coach', blocks: [fact('First answer')], ended: null, retryable: false },
			{ id: 'o2', from: 'owner', text: 'Second question', clientId: 'c2' },
			stoppedAnswer('a2', 'Second answer')
		];
		const first = turn('c1', 'First question', {
			answered: true,
			answerMessageId: 'a1',
			blocks: [fact('First answer')]
		});
		const stopped = turn('c2', 'Second question', { error: 'cancelled' });
		const html = conversationWith(stored, [first, stopped]);
		const words = text(html);
		const at = (said: string) => words.indexOf(said);
		expect(at('First question')).toBeGreaterThan(-1);
		expect(at('First question')).toBeLessThan(at('First answer'));
		expect(at('First answer')).toBeLessThan(at('Second question'));
		expect(at('Second question')).toBeLessThan(at('Second answer'));
		expect(at('Second answer')).toBeLessThan(at('You stopped this answer'));
		// The first exchange is drawn once, by its turn; the newest, stopped, offers Ask again.
		expect(html.match(/data-testid="owner-message"/g)).toHaveLength(2);
		expect(html.match(/data-testid="live-answer"/g)).toHaveLength(1);
		expect(html.match(/data-testid="coach-message"/g)).toHaveLength(1);
		expect(words).toMatch(/You stopped this answer Ask again$/);
	});

	it('says the newest turn’s timeout once, right under its stored partial, which says no ‘Failed’', () => {
		const stored = [
			{ id: 'o1', from: 'owner', text: 'Plan my week', clientId: 'c1' },
			{ id: 'p1', from: 'coach', blocks: [fact('Monday is')], ended: 'Failed', retryable: true }
		];
		const html = conversationWith(stored, [turn('c1', 'Plan my week', { error: 'timeout' })]);
		const partial = element(html, /<li class="coach[^"]*" data-testid="coach-message"/);
		expect(text(partial)).toBe('Coach: Fact Monday is');
		const ending = element(
			html,
			/<li class="coach\b[^"]*\bunder\b[^"]*"[^>]*data-testid="live-ended"/
		);
		expect(text(ending)).toMatch(/^Coach: The answer took too long\. Try again, perhaps/);
		// It happened on this visit: announced at once.
		expect(ending).toMatch(/role="alert"[^>]*data-testid="turn-notice"/);
		expect(text(html)).not.toMatch(/The coach service had a problem|Failed/);
		expect(html.match(/<button[^>]*class="row/g)).toHaveLength(1);
		// The partial, then its ending: one after the other.
		expect(html.indexOf('data-testid="coach-message"')).toBeLessThan(
			html.indexOf('data-testid="live-ended"')
		);
	});

	it('a rate limit: the coach’s reply, the time it ends read once, and no Try again while it waits', () => {
		const html = conversationWith(
			[],
			[turn('c1', 'Again?', { error: 'rate_limited', retryAt: Date.now() + 40_000 })]
		);
		const reply = element(html, /<div class="ending reply[^"]*"/);
		expect(reply).toContain('role="status"');
		expect(text(reply)).toMatch(/^Give me a moment\. That was a lot of questions/);
		expect(text(element(reply, /<p class="visually-hidden[^"]*" data-testid="turn-wait"/))).toMatch(
			/^You can ask again at /
		);
		expect(text(html)).not.toContain('Try again');
	});

	it('a rate limit whose wait has ended: the composer opens, and the reply offers Try again', () => {
		const limited = turn('c1', 'Again?', { error: 'rate_limited', retryAt: Date.now() - 1 });
		const html = conversationWith([], [limited]);
		const reply = element(html, /<div class="ending reply[^"]*"/);
		expect(text(reply)).toMatch(/^Give me a moment\./);
		// Its Try again is a quiet link under the reply, not a row.
		expect(element(reply, /<p class="follow[^"]*"/)).toMatch(
			/<button[^>]*class="text-link again[^"]*"[^>]*>Try again<\/button>/
		);
		expect(html.match(/>Try again</g)).toHaveLength(1);
		// The page's composer reads the same turn (+page.svelte): open, with its usual words.
		const hold = composerHold(limited as unknown as LastTurn, Date.now(), true);
		expect(composerHeld(hold)).toBe(false);
		expect(composerPlaceholder(null, false, hold)).toBe('Ask your coach');
	});

	it('reads the page’s clock: the reply offers Try again on the tick its wait ends, not before', () => {
		// Far from the real clock, so only the clock given can end the wait.
		const retryAt = Date.parse('2099-01-01T14:05:00Z');
		const limited = turn('c1', 'Again?', { error: 'rate_limited', retryAt });
		const at = (now: number) =>
			render(Thread, {
				props: {
					thread: { id: 't4', title: 'Week', archived: false, messages: [] } as never,
					live: { visible: [limited], running: false, retry: vi.fn(), again: vi.fn() } as never,
					now
				}
			}).body;
		expect(text(at(retryAt - 1000))).not.toContain('Try again');
		expect(at(retryAt).match(/>Try again</g)).toHaveLength(1);
		// The composer reads the same clock: it opens on that tick too.
		expect(composerHeld(composerHold(limited as unknown as LastTurn, retryAt - 1000, true))).toBe(
			true
		);
		expect(composerHeld(composerHold(limited as unknown as LastTurn, retryAt, true))).toBe(false);
	});

	it('the daily limit leads to Today’s workout and The week as rows', () => {
		const html = conversationWith([], [turn('c1', 'More?', { error: 'budget' })]);
		const reply = element(html, /<div class="ending reply[^"]*"/);
		expect(text(reply)).toMatch(/^I’ve reached today’s limit/);
		expect(reply).toMatch(/<a [^>]*href="\/today"[\s\S]*Today’s workout/);
		expect(reply).toMatch(/<a [^>]*href="\/train"[\s\S]*The week/);
	});
});
