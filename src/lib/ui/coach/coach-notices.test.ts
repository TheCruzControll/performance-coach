import { describe, expect, it } from 'vitest';
import {
	COACH_ERROR_KINDS,
	COACH_ERROR_KIND_LABEL,
	COACH_UNAVAILABLE_REASONS,
	COACH_UNAVAILABLE_REASON_LABEL
} from '#lib/domain/coach/index.ts';
import { scanAdvice } from '#lib/domain/coach/safety.ts';
import {
	COACH_NOTICES,
	COMPOSER_PLACEHOLDER,
	composerHeld,
	composerHold,
	composerPlaceholder,
	ELSEWHERE,
	MOCK_BADGE,
	SCREEN_FAILURE_LABEL,
	STOPPED,
	waitUntilOf,
	waitUntilWords,
	waitWords,
	type CoachNoticeKind
} from './coach-notices.ts';

const kinds = Object.keys(COACH_NOTICES) as CoachNoticeKind[];

describe('COACH_NOTICES', () => {
	it('words every reason the coach cannot run and every error a turn can end with', () => {
		for (const kind of [...COACH_UNAVAILABLE_REASONS, ...COACH_ERROR_KINDS]) {
			expect(COACH_NOTICES[kind], kind).toBeDefined();
		}
		expect(kinds).toHaveLength(
			COACH_UNAVAILABLE_REASONS.length +
				COACH_ERROR_KINDS.length +
				Object.keys(SCREEN_FAILURE_LABEL).length +
				1
		);
	});

	it('titles each state with the vocabulary’s own label, so no state is worded twice', () => {
		for (const reason of COACH_UNAVAILABLE_REASONS) {
			expect(COACH_NOTICES[reason].title).toBe(COACH_UNAVAILABLE_REASON_LABEL[reason]);
		}
		for (const kind of COACH_ERROR_KINDS) {
			expect(COACH_NOTICES[kind].title).toBe(COACH_ERROR_KIND_LABEL[kind]);
		}
		expect(COACH_NOTICES.not_launched.title).toBe('Your coach is getting ready');
		expect(COACH_NOTICES.disabled.title).toBe('The coach is off for now');
		expect(COACH_NOTICES.empty.title).toBe('No conversations yet');
	});

	it('offers its action exactly where it can work (v2/19d, section 5.5)', () => {
		const retried = kinds.filter((kind) => COACH_NOTICES[kind].retry).sort();
		expect(retried).toEqual(
			[
				'busy',
				'timeout',
				'provider',
				'cancelled',
				'interrupted',
				'offline',
				'chunk_failed',
				'load_failed',
				'action_failed'
			].sort()
		);
		// Waiting, a switch, a key or a different question fixes these, never the same request.
		for (const kind of [
			'not_launched',
			'disabled',
			'no_key',
			'mock_in_production',
			'unavailable',
			'rate_limited',
			'budget',
			'refused',
			'invalid_request',
			'not_found',
			'empty'
		] as const) {
			expect(COACH_NOTICES[kind].retry, kind).toBe(false);
		}
	});

	it('says what to do next in a sentence', () => {
		for (const kind of kinds) {
			const { title, body } = COACH_NOTICES[kind];
			expect(title.length, kind).toBeGreaterThan(0);
			expect(body, kind).toMatch(/^[A-Z].*\.$/);
			expect(body, kind).not.toBe(title);
		}
		const titles = kinds.map((kind) => COACH_NOTICES[kind].title);
		expect(new Set(titles).size).toBe(titles.length);
	});

	it('announces at once only the failures, drawn as a red line; the rest are replies or a quiet line', () => {
		const shaped = (shape: string) =>
			kinds.filter((kind) => kind !== 'empty' && COACH_NOTICES[kind].shape === shape).sort();
		expect(shaped('failed')).toEqual(
			[
				'interrupted',
				'timeout',
				'provider',
				'invalid_request',
				'chunk_failed',
				'load_failed',
				'action_failed'
			].sort()
		);
		expect(shaped('quiet')).toEqual(['busy', 'cancelled']);
		expect(shaped('reply')).toEqual(
			[
				'no_key',
				'mock_in_production',
				'not_launched',
				'disabled',
				'unavailable',
				'rate_limited',
				'budget',
				'refused',
				'not_found',
				'offline'
			].sort()
		);
	});

	it('draws a failure as its name on a red line, with a full stop, over what to do next', () => {
		for (const kind of kinds.filter((each) => COACH_NOTICES[each].shape === 'failed')) {
			expect(COACH_NOTICES[kind].reply, kind).toBe(`${COACH_NOTICES[kind].title}.`);
		}
		expect(COACH_NOTICES.interrupted.reply).toBe('The answer was interrupted.');
		expect(COACH_NOTICES.interrupted.body).toBe(
			'The connection dropped before I finished. Your question is kept.'
		);
		expect(COACH_NOTICES.timeout.body).toBe('Try again, perhaps with a shorter question.');
	});

	it('says Paper’s words for offline, the daily limit and a rate limit', () => {
		expect(COACH_NOTICES.offline.reply).toBe(
			'You’re offline. I need a connection to answer. Logging your workout still works.'
		);
		expect(COACH_NOTICES.budget.reply).toBe(
			'I’ve reached today’s limit, so I can answer again tomorrow. Your training works as usual.'
		);
		expect(COACH_NOTICES.rate_limited.reply).toBe(
			'Give me a moment. That was a lot of questions in a short time. You can ask this again when the wait ends.'
		);
	});

	it('says the other endings as their name and what to do next, in one reply or quiet line', () => {
		expect(COACH_NOTICES.unavailable.reply).toBe(
			'The coach is unavailable. Try again in a few minutes.'
		);
		expect(COACH_NOTICES.refused.reply).toBe(
			'The coach can’t help with that. Try asking about your own training in a different way.'
		);
		expect(COACH_NOTICES.busy.reply).toBe(
			'Another answer is still running. Wait for it to finish, or stop it, then ask again.'
		);
		expect(COACH_NOTICES.not_found.reply).toBe(
			'Conversation not found. It may have been archived. Find it again in History.'
		);
		expect(COACH_NOTICES.cancelled.reply).toBe(STOPPED.line);
	});

	it('leads to Today’s workout and The week from the daily limit and an unavailable coach', () => {
		expect(ELSEWHERE).toEqual([
			{ label: 'Today’s workout', href: '/today' },
			{ label: 'The week', href: '/train' }
		]);
		const led = kinds.filter((kind) => COACH_NOTICES[kind].elsewhere).sort();
		expect(led).toEqual(['budget', 'unavailable']);
		expect(COACH_NOTICES.unavailable.elsewhere).toEqual(ELSEWHERE);
	});

	it('adds Usage, with Limit reached, as the daily limit’s third row (v2/20, S3)', () => {
		expect(COACH_NOTICES.budget.elsewhere).toEqual([
			{ label: 'Today’s workout', href: '/today' },
			{ label: 'The week', href: '/train' },
			{ label: 'Usage', href: '/coach/usage', value: 'Limit reached' }
		]);
	});

	it('names no provider or model and passes the coach’s own advice scan', () => {
		const words = [
			...kinds.flatMap((kind) => [
				COACH_NOTICES[kind].title,
				COACH_NOTICES[kind].body,
				COACH_NOTICES[kind].reply
			]),
			MOCK_BADGE.label,
			MOCK_BADGE.description
		];
		for (const text of words) {
			expect(text).not.toMatch(/anthropic|claude|openai|gpt|llm|\bmodel\b|\bAI\b/i);
			expect(scanAdvice(text, { painContext: true }), text).toEqual([]);
		}
	});
});

describe('waitWords', () => {
	it('counts down in the composer’s placeholder in seconds, rounded up', () => {
		expect(waitWords(42_000)).toBe('Ask again in 42 seconds');
		expect(waitWords(41_001)).toBe('Ask again in 42 seconds');
		expect(waitWords(1_000)).toBe('Ask again in 1 second');
		expect(waitWords(1)).toBe('Ask again in 1 second');
		expect(waitWords(0)).toBe('Ask again now');
		expect(waitWords(-5_000)).toBe('Ask again now');
	});

	it('says whole minutes past a minute and a half', () => {
		expect(waitWords(90_000)).toBe('Ask again in 90 seconds');
		expect(waitWords(90_001)).toBe('Ask again in 2 minutes');
		expect(waitWords(600_000)).toBe('Ask again in 10 minutes');
	});
});

describe('waitUntilWords', () => {
	it('names the clock time the wait ends, rounded up to the minute', () => {
		const at = new Date(2026, 10, 10, 15, 41, 30).getTime();
		// ICU versions differ on the space before PM.
		expect(waitUntilWords(at, 'en-US')).toMatch(/^You can ask again at 3:42\sPM\.$/);
		const onTheMinute = new Date(2026, 10, 10, 15, 42).getTime();
		expect(waitUntilWords(onTheMinute, 'en-US')).toMatch(/^You can ask again at 3:42\sPM\.$/);
	});
});

describe('composerPlaceholder', () => {
	it('says why the composer cannot send: off, getting ready or archived', () => {
		expect(composerPlaceholder('disabled', false)).toBe('Coach is off');
		expect(composerPlaceholder('not_launched', false)).toBe('Coach is getting ready');
		expect(composerPlaceholder(null, true)).toBe('Archived');
		// The coach's own state comes first: an archived conversation of a coach that is off.
		expect(composerPlaceholder('disabled', true)).toBe('Coach is off');
	});

	it('reads as usual while the coach can answer, a misconfigured one included', () => {
		expect(composerPlaceholder(null, false)).toBe('Ask your coach');
		expect(composerPlaceholder('no_key', false)).toBe('Ask your coach');
		expect(composerPlaceholder('mock_in_production', false)).toBe('Ask your coach');
		expect(COMPOSER_PLACEHOLDER.ready).toBe('Ask your coach');
	});

	it('after the daily limit says Back tomorrow, and is held shut (D13)', () => {
		expect(composerPlaceholder(null, false, { budget: true })).toBe('Back tomorrow');
		expect(composerHeld({ budget: true })).toBe(true);
	});

	it('counts a rate limit’s wait down, held shut until it ends (D14)', () => {
		expect(composerPlaceholder(null, false, { waitMs: 40_000 })).toBe('Ask again in 40 seconds');
		expect(composerHeld({ waitMs: 40_000 })).toBe(true);
		// The wait over, it reads as usual and opens.
		expect(composerPlaceholder(null, false, { waitMs: 0 })).toBe('Ask your coach');
		expect(composerHeld({ waitMs: 0 })).toBe(false);
	});

	it('says Offline with no connection, and stays open: a question asked ends on the offline reply (D12)', () => {
		expect(composerPlaceholder(null, false, { offline: true })).toBe('Offline');
		expect(composerHeld({ offline: true })).toBe(false);
	});

	it('puts the coach’s own state first, then an archived conversation, then the last answer', () => {
		const all = { budget: true, waitMs: 40_000, offline: true };
		expect(composerPlaceholder('disabled', true, all)).toBe('Coach is off');
		expect(composerPlaceholder(null, true, all)).toBe('Archived');
		expect(composerPlaceholder(null, false, all)).toBe('Back tomorrow');
		expect(composerPlaceholder(null, false, { waitMs: 40_000, offline: true })).toBe(
			'Ask again in 40 seconds'
		);
	});
});

describe('composerHold', () => {
	const now = Date.UTC(2026, 11, 5, 9, 0);

	it('holds the composer after the daily limit, and while a rate limit waits', () => {
		expect(composerHeld(composerHold({ error: 'budget', retryAt: null }, now, true))).toBe(true);
		const limited = { error: 'rate_limited', retryAt: now + 40_000 } as const;
		expect(waitUntilOf(limited)).toBe(now + 40_000);
		expect(composerHold(limited, now, true)).toEqual({
			budget: false,
			waitMs: 40_000,
			offline: false
		});
	});

	it('opens once a rate limit’s wait has ended, or when the last turn ended otherwise', () => {
		const ended = composerHold({ error: 'rate_limited', retryAt: now - 1 }, now, true);
		expect(ended.waitMs).toBe(0);
		expect(composerHeld(ended)).toBe(false);
		expect(waitUntilOf({ error: 'timeout', retryAt: now + 40_000 })).toBe(0);
		expect(composerHeld(composerHold(undefined, now, true))).toBe(false);
	});

	it('says offline with no connection, and stays open', () => {
		const hold = composerHold(undefined, now, false);
		expect(hold.offline).toBe(true);
		expect(composerHeld(hold)).toBe(false);
	});
});

describe('STOPPED', () => {
	it('words a stopped answer in the owner’s terms, and its link, with no provider named', () => {
		expect(STOPPED).toEqual({ line: 'You stopped this answer', again: 'Ask again' });
		for (const text of [STOPPED.line, STOPPED.again, ...Object.values(COMPOSER_PLACEHOLDER)]) {
			expect(text).not.toMatch(/anthropic|claude|openai|gpt|llm|\bmodel\b|\bAI\b/i);
		}
	});
});
