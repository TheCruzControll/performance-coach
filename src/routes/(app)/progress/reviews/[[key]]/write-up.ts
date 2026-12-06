/**
 * The coach's write-up on a review (review-narrative-ui), as Reading draws it: written (the
 * stored released text, then the run's display blocks), being written, or a notice that says why
 * there is none. The server composes the first view (load.ts reviewNarration); the browser's
 * write-up-client.ts moves it on from POST /api/reviews/narrate's outcome and the polls of its
 * GET. Pure and isomorphic, and imported by neither view, so its words cost no initial JS.
 */
import { COACH_MAX_DURATION_S } from '#lib/domain/coach/budgets.ts';
import type { CompletedBlock } from '#lib/domain/coach/events.ts';

/**
 * Owner decision (the M6 plan's open question 'review write-up'): the coach writes a review up
 * once, when it is first opened. false waits for the owner's 'Ask your coach' instead.
 */
export const WRITE_UP_ON_OPEN = true;

/** Polling a write-up another request is running: 2, 4 and 8 s, then every 8 s. */
export const POLL_STEPS_MS: readonly number[] = Object.freeze([2_000, 4_000, 8_000]);

export interface WriteUpTarget {
	kind: 'weekly' | 'cycle';
	id: string;
}

export type NarrationView =
	| { state: 'written'; text: string; blocks: CompletedBlock[] }
	/** ask: this page requests it (POST); otherwise another request runs it and the page polls. */
	| { state: 'writing'; ask: boolean }
	/** words: one paragraph. action: what asks again ('Try again'), or null when asking cannot help. */
	| { state: 'notice'; words: string; action: string | null };

/** POST /api/reviews/narrate's answer (agent/reviews/narrate.ts NarrationOutcome, on the wire). */
export type NarrateReply =
	| { outcome: 'written'; narrative: string; blocks: CompletedBlock[] }
	| { outcome: 'unavailable'; reason: string; runId?: string }
	| { outcome: 'failed' | 'superseded' };

/** GET /api/reviews/narrate's answer (narrationState, with the blocks once written). */
export type NarrationPoll =
	| { state: 'written'; narrative: string; blocks: CompletedBlock[] }
	| { state: 'running' }
	| { state: 'none' };

/** What a write-up is about: 'week' for a weekly review, 'block' for a block's. */
export type WriteUpUnit = 'week' | 'block';

export const unitOf = (kind: WriteUpTarget['kind']): WriteUpUnit =>
	kind === 'cycle' ? 'block' : 'week';

/**
 * The reading's words when there is none (spec v2/17, 6.3): each is one paragraph in the coach's
 * voice, saying the numbers are there. `{unit}` is `week` or `block`. A key the table lacks is the
 * coach being unavailable.
 */
const NOTICES: Record<string, (unit: WriteUpUnit) => [words: string, action: string | null]> = {
	failed: (unit) => [
		`I couldn’t write this one. Your ${unit} is safe and the numbers are here. Only my words are missing.`,
		'Try again'
	],
	rate_limited: () => [
		'I couldn’t write this one just now: too many questions in a short time. The numbers are here.',
		'Try again'
	],
	offline: () => [
		'You’re offline, so I couldn’t write this one. The numbers are here.',
		'Try again'
	],
	budget: () => [
		'Today’s coach budget is used up. The numbers are here, and my words come tomorrow.',
		null
	],
	not_launched: () => [
		'Your coach is getting ready. The numbers are here, and my words come once it’s ready.',
		null
	],
	disabled: () => ['The coach is off for now. The numbers are here.', null],
	unavailable: () => ['The coach is unavailable. The numbers are here.', null],
	/** Refreshed elsewhere since this page loaded: asking again about this revision cannot help. */
	superseded: () => [
		'This review has been refreshed. Reload it for its latest numbers and my words.',
		null
	],
	ask: () => ['I can write this up: what the numbers mean, and what to do next.', 'Ask your coach']
};

/**
 * Why there is no write-up, in words: a coach that is not launched or is switched off, the daily
 * budget, the rate limit, offline, a failure; any other reason is the coach being unavailable.
 */
export function noticeOf(reason: string, unit: WriteUpUnit = 'week'): NarrationView {
	const [words, action] = NOTICES[Object.hasOwn(NOTICES, reason) ? reason : 'unavailable']!(unit);
	return { state: 'notice', words, action };
}

/**
 * The words the server renders for `view`: the write-up's paragraphs, or one line. `writing` is
 * the being-written sentence (load.ts composes it from the review's counts, review-words.ts
 * writingWords).
 */
export function linesOf(view: NarrationView, writing: string): string[] {
	if (view.state === 'written') return view.text.split('\n\n');
	return [view.state === 'writing' ? writing : view.words];
}

/**
 * What the live reading tells its review, which places the control that asks again (the foot's
 * Try again, spec 6.2): the view as it is, and what asks again when asking can help.
 */
export interface ReadingState {
	view: NarrationView;
	retry: (() => void) | null;
}

/** What the page shows after its POST: busy means another request runs it, so poll. */
export function viewOfReply(reply: NarrateReply, unit: WriteUpUnit = 'week'): NarrationView {
	if (reply.outcome === 'written')
		return { state: 'written', text: reply.narrative, blocks: reply.blocks };
	if (reply.outcome === 'unavailable')
		return reply.reason === 'busy'
			? { state: 'writing', ask: false }
			: noticeOf(reply.reason, unit);
	return noticeOf(reply.outcome, unit);
}

/** What a poll shows: the run ended with nothing stored is a failure, with Retry. */
export function viewOfPoll(poll: NarrationPoll, unit: WriteUpUnit = 'week'): NarrationView {
	if (poll.state === 'written')
		return { state: 'written', text: poll.narrative, blocks: poll.blocks };
	return poll.state === 'running' ? { state: 'writing', ask: false } : noticeOf('failed', unit);
}

/** The waits between polls: POLL_STEPS_MS, then the last step until `maxS` has passed. */
export function pollDelaysMs(maxS: number = COACH_MAX_DURATION_S): number[] {
	const delays: number[] = [];
	let total = 0;
	for (let i = 0; total < maxS * 1000; i++) {
		const step = POLL_STEPS_MS[Math.min(i, POLL_STEPS_MS.length - 1)]!;
		delays.push(Math.min(step, maxS * 1000 - total));
		total += step;
	}
	return delays;
}
