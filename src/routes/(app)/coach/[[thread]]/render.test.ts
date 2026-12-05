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
import { outcomeTitle } from './proposal-thread.ts';
import Thread from './Thread.svelte';
import TopLine from './TopLine.svelte';

vi.mock('$app/state', () => ({
	page: { url: new URL('http://app/coach/t1'), state: {} },
	navigating: { to: null }
}));
vi.mock('$app/navigation', () => ({ pushState: vi.fn(), replaceState: vi.fn() }));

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
		expect(text(element(proposal, /<div class="footnote/))).toMatch(
			/^Coach’s note: ?Noted that you dislike Bulgarian split squats\.$/
		);
		expect(text(html).match(/Noted that you dislike/g)).toHaveLength(1);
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

	it('leaves an interrupted answer as it was until v2/19d', () => {
		const html = stopped({ onaskagain: () => {}, ended: 'Interrupted' });
		expect(html).not.toContain('You stopped this answer');
		expect(text(html)).toContain('Interrupted');
	});
});
