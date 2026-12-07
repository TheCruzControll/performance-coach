/**
 * History's list as the server renders it (svelte/server), which is what paints first; the
 * browser's walk is e2e/coach-screen.serial.e2e.ts, e2e/coach-inbox.serial.e2e.ts and
 * e2e/coach-threads.serial.e2e.ts.
 * - A group with nothing is left out (Waiting for you, Past proposals); Conversations and About
 *   your coach always show, the first saying 'No conversations yet' with none.
 * - Each row is a link with its title and its value, and none of the conversations' or proposals'
 *   rows draws a chevron; the About rows do.
 * - A conversation just archived (page state) is one line with Undo, until it is back in the list.
 * - A row being opened is busy, with `Opening…` for its value and one quiet line saying what opens.
 * - Every group label is an h2 under the page's one h1; beside a proposal's page (`heading` 2) the
 *   title is an h2 and the page's h1 is the proposal's, and the picked proposal's row, in either
 *   list, is `aria-current="page"` (and keeps the list's place when it opens).
 */
import { render } from 'svelte/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listDay, proposalStateWords } from '../[[thread]]/words';
import HistoryList from './HistoryList.svelte';
import type { HistoryData, HistoryRow } from './history.server';

const state = vi.hoisted(() => ({
	page: { url: new URL('http://app/coach/history'), state: {} as Record<string, unknown> },
	navigating: { to: null as { url: URL } | null }
}));
vi.mock('$app/state', () => state);
vi.mock('$app/navigation', () => ({
	invalidateAll: vi.fn(),
	preloadData: vi.fn(),
	replaceState: vi.fn()
}));

type Ready = Extract<HistoryData, { failed: false }>;

/** Every value is what the load would write for it, from the same words (words.ts). */
const NOW = new Date('2026-11-10T22:30:00Z');
const ZONE = 'Australia/Sydney';
const day = (at: string) => listDay(new Date(at), NOW, ZONE);
const item = (id: number, title: string, value: string): HistoryRow => ({
	id: ID(id),
	title,
	value
});

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const ready = (more: Partial<Ready> = {}): Ready => ({
	failed: false,
	page: 'all',
	waiting: [],
	threads: [],
	next: null,
	past: [],
	pastNext: null,
	spentToday: '$1.84',
	back: '/coach',
	...more
});

const html = (data: Ready, more: { heading?: 1 | 2; picked?: string | null } = {}) =>
	render(HistoryList, { props: { data, ...more } }).body;

/** The text of an HTML fragment: no tags, no Svelte comments, whitespace collapsed. */
const text = (fragment: string) =>
	fragment
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, '')
		.replace(/\s+/g, ' ')
		.trim();

/** The section carrying `testId`, as markup. */
function section(body: string, testId: string): string {
	const open = body.indexOf(`data-testid="${testId}"`);
	if (open < 0) return '';
	const from = body.lastIndexOf('<section', open);
	return body.slice(from, body.indexOf('</section>', open));
}

beforeEach(() => {
	state.page.state = {};
	state.navigating.to = null;
});

describe('History’s list', () => {
	it('leaves out Waiting for you and Past proposals when they have nothing, and says Conversations has none', () => {
		const body = html(ready());
		expect(body).not.toContain('Waiting for you');
		expect(body).not.toContain('Past proposals');
		expect(body).not.toContain('data-testid="inbox-waiting"');
		expect(body).not.toContain('data-testid="inbox-decided"');
		expect(text(section(body, 'history-conversations'))).toBe('Conversations No conversations yet');
		expect(body).toContain('data-testid="coach-empty"');
		expect(text(section(body, 'history-about'))).toContain('About your coach');
	});

	it('shows the groups in order, each row a link with its value, and a waiting proposal in semibold', () => {
		const body = html(
			ready({
				waiting: [item(1, 'Reverse lunges', day('2026-11-10T08:00:00Z'))],
				threads: [item(2, 'How is my bench?', day('2026-11-10T20:05:00Z'))],
				past: [
					item(3, 'Deload week', proposalStateWords('applied')),
					item(4, 'Swap deadlift', proposalStateWords('rejected')),
					item(5, 'Old plan', proposalStateWords('superseded'))
				]
			})
		);
		const labels = [...body.matchAll(/<h2[^>]*>\s*([^<]+?)\s*<\/h2>/g)].map((m) => m[1]);
		expect(labels).toEqual([
			'Waiting for you',
			'Conversations',
			'Past proposals',
			'About your coach'
		]);
		expect((body.match(/<h1/g) ?? []).length).toBe(1);

		const waiting = section(body, 'inbox-waiting');
		expect(waiting).toContain(`href="/coach/proposals/${ID(1)}"`);
		expect(waiting).toMatch(/data-strong/);
		expect(text(waiting)).toBe('Waiting for you Reverse lunges Yesterday');

		const conversations = section(body, 'history-conversations');
		expect(conversations).toContain(`href="/coach/${ID(2)}"`);
		expect(conversations).not.toMatch(/data-strong/);
		expect(text(conversations)).toBe('Conversations How is my bench? Today');

		const decided = section(body, 'inbox-decided');
		expect(text(decided)).toBe(
			'Past proposals Deload week Accepted Swap deadlift Not now Old plan Out of date'
		);
		expect(decided).toContain(`href="/coach/proposals/${ID(5)}"`);
	});

	it('draws no chevron on a conversation or a proposal, and one on each About row', () => {
		const body = html(
			ready({
				waiting: [item(1, 'Reverse lunges', day('2026-11-10T20:00:00Z'))],
				threads: [item(2, 'How is my bench?', day('2026-11-10T20:05:00Z'))],
				past: [item(3, 'Deload week', proposalStateWords('applied'))]
			})
		);
		for (const testId of ['inbox-waiting', 'history-conversations', 'inbox-decided']) {
			expect(section(body, testId), testId).not.toContain('class="chevron');
		}
		const about = section(body, 'history-about');
		expect((about.match(/class="chevron/g) ?? []).length).toBe(3);
	});

	it('ends in the three About rows, Usage with today’s spend', () => {
		const about = section(html(ready({ spentToday: '$0.00' })), 'history-about');
		expect(text(about)).toBe(
			'About your coach What it knows about you Usage $0.00 today Archived conversations'
		);
		expect(about).toContain('href="/profile/coach?from=history"');
		expect(about).toContain('href="/coach/usage"');
		expect(about).toContain('href="/coach/history/archived"');
	});

	it('leads back to where History was opened from', () => {
		const body = html(ready({ back: `/coach/${ID(9)}` }));
		expect(body).toMatch(new RegExp(`<a[^>]*href="/coach/${ID(9)}"[^>]*data-testid="coach-back"`));
		expect(body).toContain('href="/coach"');
	});

	it('offers Show older only where there is another page', () => {
		const body = html(
			ready({
				threads: [item(2, 'How is my bench?', day('2026-11-10T20:05:00Z'))],
				next: ID(2),
				past: [item(3, 'Deload week', proposalStateWords('applied'))],
				pastNext: null
			})
		);
		expect(body).toContain('data-testid="show-older"');
		expect(body).not.toContain('data-testid="past-older"');
	});

	it('says a conversation just archived in one line with Undo, until it is back in the list', () => {
		state.page.state = { justArchived: { id: ID(2), title: 'How is my bench?' } };
		const gone = html(ready());
		expect(text(section(gone, 'history-conversations'))).toContain(
			'How is my bench?, archived Undo'
		);
		expect(gone).toContain('data-testid="archived-undo"');
		expect(gone).toContain('data-testid="coach-empty"');

		const back = html(
			ready({ threads: [item(2, 'How is my bench?', day('2026-11-10T20:05:00Z'))] })
		);
		expect(back).not.toContain('data-testid="just-archived"');
	});

	it('is busy on the row being opened, with one quiet line saying what opens', () => {
		state.navigating.to = { url: new URL(`http://app/coach/${ID(2)}`) };
		const body = html(
			ready({ threads: [item(2, 'How is my bench?', day('2026-11-10T20:05:00Z'))] })
		);
		const row = section(body, 'history-conversations');
		expect(row).toContain('aria-busy="true"');
		expect(text(row)).toContain('Opening…');
		expect(text(row)).not.toContain('Today');
		expect(body).toMatch(/role="status"[^>]*data-testid="coach-loading"/);
		expect(text(body)).toContain('Opening How is my bench?');
	});

	it('names Usage as opening, in place of the spend', () => {
		state.navigating.to = { url: new URL('http://app/coach/usage') };
		const about = section(html(ready()), 'history-about');
		expect(text(about)).toContain('Usage Opening…');
		expect(text(about)).not.toContain('$1.84');
	});

	it('is the page’s one h1, or an h2 beside a proposal’s page', () => {
		const alone = html(ready());
		expect(alone).toMatch(/<h1[^>]*id="history-title"[^>]*>History(?:<!---->)?<\/h1>/);
		const beside = html(ready(), { heading: 2 });
		expect(beside).toMatch(/<h2[^>]*id="history-title"[^>]*>History(?:<!---->)?<\/h2>/);
		expect(beside).not.toContain('<h1');
	});

	it('marks the picked proposal’s row, in either group, and no other', () => {
		const data = ready({
			waiting: [item(1, 'Reverse lunges', day('2026-11-10T20:00:00Z'))],
			threads: [item(2, 'How is my bench?', day('2026-11-10T20:05:00Z'))],
			past: [item(3, 'Deload week', proposalStateWords('applied'))]
		});
		for (const [picked, rows] of [
			[ID(1), 1],
			[ID(3), 1],
			[ID(2), 0],
			[null, 0]
		] as const) {
			const body = html(data, { heading: 2, picked });
			expect((body.match(/aria-current="page"/g) ?? []).length, String(picked)).toBe(rows);
			if (rows) {
				expect(body).toMatch(
					new RegExp(
						`href="/coach/proposals/${picked}"[^>]*aria-current="page"|aria-current="page"[^>]*href="/coach/proposals/${picked}"`
					)
				);
			}
		}
		expect(html(data)).not.toContain('aria-current');
	});

	it('keeps the list in place when a proposal opens beside it, and only then', () => {
		const data = ready({
			waiting: [item(1, 'Reverse lunges', day('2026-11-10T20:00:00Z'))],
			threads: [item(2, 'How is my bench?', day('2026-11-10T20:05:00Z'))]
		});
		const beside = html(data, { heading: 2, picked: ID(1) });
		expect(section(beside, 'inbox-waiting')).toContain('data-sveltekit-reset="false"');
		expect(section(beside, 'history-conversations')).not.toContain('data-sveltekit-reset');
		expect(html(data)).not.toContain('data-sveltekit-reset');
	});
});
