/**
 * The write-up's views (write-up.ts) and its browser half (write-up-client.ts) on a stubbed
 * endpoint: the request on idle, busy followed by polls at 2, 4 and 8 s then every 8 s up to the
 * coach's duration, a run that ends unstored, every refusal's notice, and a page that leaves.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COACH_MAX_DURATION_S } from '#lib/domain/coach/budgets.ts';
import type { CompletedBlock } from '#lib/domain/coach/events.ts';
import { follow, forgetViews, request, startView } from './write-up-client';
import {
	linesOf,
	noticeOf,
	pollDelaysMs,
	unitOf,
	viewOfPoll,
	viewOfReply,
	type NarrationView
} from './write-up';

const TARGET = { kind: 'weekly', id: '6f1d2c3b-4a5e-4f60-8a7b-9c0d1e2f3a4b' } as const;
const BLOCKS = [{ block: 0, kind: 'fact', grounded: true, ast: [] }] as unknown as CompletedBlock[];
const WRITTEN = { narrative: 'Fact: You completed 5 of 6 sessions.', blocks: BLOCKS };

afterEach(() => {
	vi.unstubAllGlobals();
	forgetViews();
});

describe('pollDelaysMs', () => {
	it('waits 2, 4 and 8 s, then every 8 s, up to the coach’s duration and no further', () => {
		const delays = pollDelaysMs();
		expect(delays.slice(0, 5)).toEqual([2_000, 4_000, 8_000, 8_000, 8_000]);
		expect(delays.reduce((a, b) => a + b, 0)).toBe(COACH_MAX_DURATION_S * 1000);
		expect(pollDelaysMs(20)).toEqual([2_000, 4_000, 8_000, 6_000]);
	});
});

describe('the views', () => {
	it('a reply: written, busy (poll), or each refusal in words', () => {
		expect(viewOfReply({ outcome: 'written', ...WRITTEN })).toEqual({
			state: 'written',
			text: WRITTEN.narrative,
			blocks: BLOCKS
		});
		expect(viewOfReply({ outcome: 'unavailable', reason: 'busy', runId: 'r' })).toEqual({
			state: 'writing',
			ask: false
		});
		expect(viewOfReply({ outcome: 'unavailable', reason: 'not_launched' })).toEqual({
			state: 'notice',
			words:
				'Your coach is getting ready. The numbers are here, and my words come once it’s ready.',
			action: null
		});
		expect(viewOfReply({ outcome: 'unavailable', reason: 'budget' })).toEqual({
			state: 'notice',
			words: 'Today’s coach budget is used up. The numbers are here, and my words come tomorrow.',
			action: null
		});
		expect(viewOfReply({ outcome: 'unavailable', reason: 'rate_limited' })).toEqual({
			state: 'notice',
			words:
				'I couldn’t write this one just now: too many questions in a short time. The numbers are here.',
			action: 'Try again'
		});
		expect(viewOfReply({ outcome: 'failed' })).toEqual({
			state: 'notice',
			words:
				'I couldn’t write this one. Your week is safe and the numbers are here. Only my words are missing.',
			action: 'Try again'
		});
		// Refreshed in another tab since this page loaded: reload, not a Retry that fails again.
		expect(viewOfReply({ outcome: 'superseded' })).toEqual({
			state: 'notice',
			words: 'This review has been refreshed. Reload it for its latest numbers and my words.',
			action: null
		});
		// Any other reason (no key, the mock in production) is the coach being unavailable.
		expect(viewOfReply({ outcome: 'unavailable', reason: 'no_key' })).toEqual(
			noticeOf('unavailable')
		);
		expect(noticeOf('constructor')).toEqual(noticeOf('unavailable'));
	});

	it('every notice says the numbers are there; only a failure, a rate limit or offline can ask again', () => {
		const reasons = Object.fromEntries(
			[
				'failed',
				'rate_limited',
				'offline',
				'budget',
				'not_launched',
				'disabled',
				'unavailable'
			].map((reason) => [reason, noticeOf(reason)])
		);
		for (const [reason, view] of Object.entries(reasons))
			expect(view.state === 'notice' && view.words, reason).toMatch(/numbers are here/);
		expect(noticeOf('offline')).toEqual({
			state: 'notice',
			words: 'You’re offline, so I couldn’t write this one. The numbers are here.',
			action: 'Try again'
		});
		expect(noticeOf('disabled')).toEqual({
			state: 'notice',
			words: 'The coach is off for now. The numbers are here.',
			action: null
		});
		expect(noticeOf('unavailable')).toEqual({
			state: 'notice',
			words: 'The coach is unavailable. The numbers are here.',
			action: null
		});
		expect(noticeOf('ask')).toEqual({
			state: 'notice',
			words: 'I can write this up: what the numbers mean, and what to do next.',
			action: 'Ask your coach'
		});
		const asks = Object.entries(reasons).filter(([, v]) => v.state === 'notice' && v.action);
		expect(asks.map(([reason]) => reason)).toEqual(['failed', 'rate_limited', 'offline']);
	});

	it('a block says block, not week, where the notice names it', () => {
		expect(noticeOf('failed', 'block')).toMatchObject({
			words:
				'I couldn’t write this one. Your block is safe and the numbers are here. Only my words are missing.'
		});
		expect(unitOf('weekly')).toBe('week');
		expect(unitOf('cycle')).toBe('block');
		expect(viewOfReply({ outcome: 'failed' }, 'block')).toEqual(noticeOf('failed', 'block'));
		expect(viewOfPoll({ state: 'none' }, 'block')).toEqual(noticeOf('failed', 'block'));
	});

	it('the server’s words: each paragraph of the write-up, or one line', () => {
		const writing =
			'I’m going through all six sessions. It takes about a minute, and you can leave.';
		expect(
			linesOf({ state: 'written', text: 'Fact: A.\n\nRecommendation: B.', blocks: [] }, writing)
		).toEqual(['Fact: A.', 'Recommendation: B.']);
		expect(linesOf({ state: 'writing', ask: true }, writing)).toEqual([writing]);
		expect(linesOf(noticeOf('disabled'), writing)).toEqual([
			'The coach is off for now. The numbers are here.'
		]);
	});

	it('a poll: written, still running, or ended with nothing stored (a failure)', () => {
		expect(viewOfPoll({ state: 'written', ...WRITTEN })).toMatchObject({ state: 'written' });
		expect(viewOfPoll({ state: 'running' })).toEqual({ state: 'writing', ask: false });
		expect(viewOfPoll({ state: 'none' })).toMatchObject({ action: 'Try again' });
	});
});

/** A stubbed endpoint answering each call from `answers` in turn, recording what was asked. */
function endpoint(answers: { status?: number; body: unknown }[]) {
	const calls: { url: string; method: string; body?: string }[] = [];
	const fetch = vi.fn(async (url: string, init: RequestInit = {}) => {
		calls.push({ url, method: init.method ?? 'GET', body: init.body as string | undefined });
		const next = answers.shift();
		if (!next) throw new TypeError('offline');
		return new Response(JSON.stringify(next.body), { status: next.status ?? 200 });
	});
	return { calls, fetch: fetch as unknown as typeof globalThis.fetch };
}

function io(fetch: typeof globalThis.fetch, stop = new AbortController()) {
	const views: NarrationView[] = [];
	const waits: number[] = [];
	return {
		views,
		waits,
		stop,
		io: {
			set: (view: NarrationView) => views.push(view),
			signal: stop.signal,
			fetch,
			wait: async (ms: number) => void waits.push(ms),
			idle: async () => {}
		}
	};
}

describe('write-up-client', () => {
	const ASK = { state: 'writing', ask: true } as const;

	it('requests a review with none once, on idle, and shows what was written', async () => {
		const api = endpoint([{ body: { outcome: 'written', runId: 'r', ...WRITTEN } }]);
		const t = io(api.fetch);
		await follow(TARGET, { state: 'writing', ask: true }, t.io);
		expect(api.calls).toEqual([
			{ url: '/api/reviews/narrate', method: 'POST', body: JSON.stringify(TARGET) }
		]);
		expect(t.views.at(-1)).toEqual({ state: 'written', text: WRITTEN.narrative, blocks: BLOCKS });
	});

	it('asks nothing for a write-up already there, or a notice the server rendered', async () => {
		const api = endpoint([]);
		const t = io(api.fetch);
		await follow(TARGET, { state: 'written', text: 'x', blocks: [] }, t.io);
		await follow(TARGET, noticeOf('not_launched'), t.io);
		expect(api.calls).toEqual([]);
	});

	it('busy: polls at 2, 4 and 8 s, then every 8 s, until the write-up is stored', async () => {
		const running = { body: { state: 'running', runId: 'r' } };
		const api = endpoint([
			{ body: { outcome: 'unavailable', reason: 'busy', runId: 'r' } },
			running,
			running,
			running,
			running,
			{ body: { state: 'written', ...WRITTEN } }
		]);
		const t = io(api.fetch);
		await request(TARGET, t.io);
		expect(t.waits).toEqual([2_000, 4_000, 8_000, 8_000, 8_000]);
		expect(api.calls.slice(1).map((c) => [c.method, c.url])).toEqual(
			Array(5).fill(['GET', `/api/reviews/narrate?kind=weekly&id=${TARGET.id}`])
		);
		expect(t.views.at(-1)).toMatchObject({ state: 'written', text: WRITTEN.narrative });
	});

	it('a second tab follows the run already going without starting one', async () => {
		const api = endpoint([{ body: { state: 'written', ...WRITTEN } }]);
		const t = io(api.fetch);
		await follow(TARGET, { state: 'writing', ask: false }, t.io);
		expect(api.calls.map((c) => c.method)).toEqual(['GET']);
		expect(t.views.at(-1)).toMatchObject({ state: 'written' });
	});

	it('a run that outlasts the coach’s duration, or ends unstored, is a failure with Retry', async () => {
		const forever = pollDelaysMs().map(() => ({ body: { state: 'running' } }));
		const slow = io(endpoint(forever).fetch);
		await follow(TARGET, { state: 'writing', ask: false }, slow.io);
		expect(slow.waits.reduce((a, b) => a + b, 0)).toBe(COACH_MAX_DURATION_S * 1000);
		expect(slow.views.at(-1)).toEqual(noticeOf('failed'));

		const ended = io(endpoint([{ body: { state: 'none' } }]).fetch);
		await follow(TARGET, { state: 'writing', ask: false }, ended.io);
		expect(ended.views.at(-1)).toEqual(noticeOf('failed'));
	});

	it('a refusal is its notice; a failed request is offline or a failure', async () => {
		const budget = io(endpoint([{ body: { outcome: 'unavailable', reason: 'budget' } }]).fetch);
		await request(TARGET, budget.io);
		expect(budget.views).toEqual([{ state: 'writing', ask: false }, noticeOf('budget')]);

		vi.stubGlobal('navigator', { onLine: true });
		const broken = io(endpoint([{ status: 500, body: {} }]).fetch);
		await request(TARGET, broken.io);
		expect(broken.views.at(-1)).toEqual(noticeOf('failed'));

		vi.stubGlobal('navigator', { onLine: false });
		const offline = io(endpoint([]).fetch);
		await request(TARGET, offline.io);
		expect(offline.views.at(-1)).toEqual(noticeOf('offline'));
	});

	it('stops once the review leaves the page', async () => {
		const api = endpoint([{ body: { state: 'running' } }]);
		const t = io(api.fetch);
		t.stop.abort();
		await follow(TARGET, { state: 'writing', ask: false }, t.io);
		await follow(TARGET, { state: 'writing', ask: true }, t.io);
		expect(api.calls).toEqual([]);
		expect(t.views).toEqual([]);
	});

	describe('back from one of the review’s parts, the reading starts where it was', () => {
		it('a review not seen yet starts from the view the server rendered', () => {
			expect(startView(TARGET, ASK)).toEqual(ASK);
		});

		it('a write-up already shown comes back written, and asks nothing', async () => {
			const first = io(endpoint([{ body: { outcome: 'written', runId: 'r', ...WRITTEN } }]).fetch);
			await follow(TARGET, startView(TARGET, ASK), first.io);

			const api = endpoint([]);
			const back = io(api.fetch);
			const view = startView(TARGET, ASK);
			expect(view).toEqual({ state: 'written', text: WRITTEN.narrative, blocks: BLOCKS });
			await follow(TARGET, view, back.io);
			expect(api.calls).toEqual([]);
			expect(back.views).toEqual([]);
		});

		it('one that was leaving while it was written is followed, not asked for again', async () => {
			const away = new AbortController();
			const running = { body: { state: 'running', runId: 'r' } };
			const api = endpoint([
				{ body: { outcome: 'unavailable', reason: 'busy', runId: 'r' } },
				running
			]);
			const left = io(api.fetch, away);
			// The page leaves while the first poll is out: nothing more is asked or shown.
			left.io.wait = async () => {
				away.abort();
			};
			await follow(TARGET, startView(TARGET, ASK), left.io);
			expect(api.calls.map((c) => c.method)).toEqual(['POST']);

			const next = endpoint([{ body: { state: 'written', ...WRITTEN } }]);
			const back = io(next.fetch);
			const view = startView(TARGET, ASK);
			expect(view).toEqual({ state: 'writing', ask: false });
			await follow(TARGET, view, back.io);
			expect(next.calls.map((c) => c.method)).toEqual(['GET']);
			expect(back.views.at(-1)).toMatchObject({ state: 'written' });
		});

		it('a failure comes back as the notice, with no new run until it is asked for', async () => {
			vi.stubGlobal('navigator', { onLine: true });
			startView(TARGET, ASK);
			await request(TARGET, io(endpoint([{ status: 500, body: {} }]).fetch).io);
			const api = endpoint([]);
			const back = io(api.fetch);
			const view = startView(TARGET, ASK);
			expect(view).toEqual(noticeOf('failed'));
			await follow(TARGET, view, back.io);
			expect(api.calls).toEqual([]);
		});

		it('a load that runs again starts from what it serves, not a notice from earlier', async () => {
			vi.stubGlobal('navigator', { onLine: false });
			startView(TARGET, ASK);
			await request(TARGET, io(endpoint([]).fetch).io);
			expect(startView(TARGET, ASK)).toEqual(noticeOf('offline'));
			// Back online, Today and then the review: the load runs again and serves a new view.
			const fresh: NarrationView = { state: 'writing', ask: true };
			expect(startView(TARGET, fresh)).toBe(fresh);
		});

		it('each review keeps its own, and what the server says is written wins', async () => {
			startView(TARGET, ASK);
			await request(TARGET, io(endpoint([{ body: { outcome: 'written', ...WRITTEN } }]).fetch).io);
			const other = { kind: 'weekly', id: 'another-review' } as const;
			expect(startView(other, ASK)).toEqual(ASK);
			// A later load that finds it stored is the newer word, whatever this visit last saw.
			const stored: NarrationView = { state: 'written', text: 'Later.', blocks: [] };
			expect(startView(TARGET, stored)).toEqual(stored);
			expect(startView({ ...TARGET, kind: 'cycle' }, ASK)).toEqual(ASK);
		});
	});
});
