/**
 * What the coach's notices say (PRD §12, §15, §16): one entry for every reason the coach cannot
 * run (COACH_UNAVAILABLE_REASONS), every error a turn can end with (COACH_ERROR_KINDS), and the
 * screen's own failures and empty state. A title is the vocabulary's label, so the stream, the
 * pages and the notice never word a state twice; the body says what to do next, and `retry`
 * marks the states a Retry can fix. In the conversation (v2/19d, section 5.5) each is drawn in
 * one of three shapes, with `reply` as the words drawn: a failure as a red line and its body, a
 * reply in the coach's voice, or a quiet line with a link. CoachNotice.svelte renders them.
 */
import {
	COACH_ERROR_KIND_LABEL,
	COACH_UNAVAILABLE_REASON_LABEL,
	type CoachErrorKind,
	type CoachUnavailableReason
} from '#lib/domain/coach/vocabulary.ts';

/** Failures of the screen itself, rather than of a turn. */
export const SCREEN_FAILURE_LABEL = {
	/** A lazily loaded piece of the coach (the stream client, a card, a sheet) failed to load. */
	chunk_failed: 'Couldn’t load this part of the coach',
	/** A server load (the conversations, a conversation, a proposal) failed. */
	load_failed: 'Couldn’t load your conversations',
	/** A write (accept, reject, rename, archive) failed. */
	action_failed: 'That didn’t go through'
};
export type ScreenFailure = keyof typeof SCREEN_FAILURE_LABEL;

export type CoachNoticeKind = CoachUnavailableReason | CoachErrorKind | ScreenFailure | 'empty';

/**
 * How a notice is drawn in the conversation (v2/19d, section 5.5): `failed`, a red line and what
 * to do next, announced at once (role="alert"); `reply`, a paragraph in the coach's voice, with
 * rows under it; `quiet`, one tertiary line with its link. Both of those are read politely
 * (role="status"). The empty state is the list's own (EmptyState).
 */
export type NoticeShape = 'failed' | 'reply' | 'quiet';

/** A row under a reply: somewhere in the app that keeps working, with its value. */
export interface Elsewhere {
	label: string;
	href: string;
	value?: string;
}

export interface NoticeCopy {
	/** The vocabulary's label: the state's name wherever the app names it. */
	title: string;
	/** What to do next. */
	body: string;
	shape: NoticeShape;
	/**
	 * The words the conversation draws: a failure's red line (its title, with a full stop) over
	 * its body; a reply's or a quiet line's sentences, whole.
	 */
	reply: string;
	/** Rows under a reply: where the rest of the app still works. */
	elsewhere?: readonly Elsewhere[];
	/**
	 * Its action can work, so it is offered: Try again (the same question or load again), or, for
	 * an answer the owner stopped, Ask again (the question back in the composer).
	 */
	retry: boolean;
}

/**
 * The quiet line under an answer the owner stopped, and its link, which puts the question back in
 * the composer and sends nothing (v2/19c, section 5.4).
 */
export const STOPPED = { line: 'You stopped this answer', again: 'Ask again' };

/** Every other notice's action: the same question, load or write again. */
export const TRY_AGAIN = 'Try again';

/** Today's workout and the week keep working when the coach cannot answer (section 5.5, S3). */
export const ELSEWHERE: readonly Elsewhere[] = [
	{ label: 'Today’s workout', href: '/today' },
	{ label: 'The week', href: '/train' }
];

/**
 * The daily limit's reply adds a third row, Usage, whose value says why it is shown (v2/20, S3,
 * Q6): the figure itself is on the Usage page, since the stream's ending carries no spend and one
 * answer can pass the cap.
 */
const USAGE_ELSEWHERE: Elsewhere = { label: 'Usage', href: '/coach/usage', value: 'Limit reached' };

type Copy = Omit<NoticeCopy, 'title' | 'reply'> & { reply?: string };

/** A failure: the red line is its title; Try again where it can work. */
const failed = (body: string, retry: boolean): Copy => ({ shape: 'failed', body, retry });
/** A reply in the coach's voice: its title and body as one paragraph, unless Paper words it. */
const reply = (body: string, retry: boolean, more: Partial<Copy> = {}): Copy => ({
	shape: 'reply',
	body,
	retry,
	...more
});

const BODY: Record<CoachNoticeKind, Copy> = {
	// Why the coach cannot run. Training, logging and history keep working in every case.
	no_key: reply('Set its key and redeploy. Direct answers about your data still work.', false),
	mock_in_production: reply(
		'Choose the real coach and redeploy. Direct answers about your data still work.',
		false
	),
	not_launched: reply(
		'Answers grounded in your own training data are on their way. Everything else works as usual.',
		false
	),
	disabled: reply(
		'Your training, logging and history work as usual. Past conversations are in History.',
		false
	),
	// How a turn ended. Paper's own words for offline, the daily limit and a rate limit.
	unavailable: reply('Try again in a few minutes.', false, { elsewhere: ELSEWHERE }),
	rate_limited: reply('Wait a few minutes, then ask again.', false, {
		reply:
			'Give me a moment. That was a lot of questions in a short time. You can ask this again when the wait ends.'
	}),
	budget: reply('The coach can answer again tomorrow. Your training works as usual.', false, {
		reply:
			'I’ve reached today’s limit, so I can answer again tomorrow. Your training works as usual.',
		elsewhere: [...ELSEWHERE, USAGE_ELSEWHERE]
	}),
	refused: reply('Try asking about your own training in a different way.', false),
	busy: {
		shape: 'quiet',
		body: 'Wait for it to finish, or stop it, then ask again.',
		retry: true
	},
	timeout: failed('Try again, perhaps with a shorter question.', true),
	provider: failed('Something went wrong on the coach’s side. Try again in a moment.', true),
	cancelled: {
		shape: 'quiet',
		body: 'You stopped this answer before it finished.',
		reply: STOPPED.line,
		retry: true
	},
	interrupted: failed('The connection dropped before I finished. Your question is kept.', true),
	invalid_request: failed('Check the message, then send it again.', false),
	not_found: reply('It may have been archived. Find it again in History.', false),
	offline: reply('I need a connection to answer. Logging your workout still works.', true),
	// The screen’s own failures: Retry loads or sends the same thing again.
	chunk_failed: failed('Check your connection, then try again. Nothing was lost.', true),
	load_failed: failed('Check your connection, then try again. Nothing was lost.', true),
	action_failed: failed('Nothing has changed. Try again.', true),
	empty: reply('Ask about your training below, and your conversations will be kept here.', false)
};

const TITLE: Record<CoachNoticeKind, string> = {
	...COACH_UNAVAILABLE_REASON_LABEL,
	...COACH_ERROR_KIND_LABEL,
	...SCREEN_FAILURE_LABEL,
	empty: 'No conversations yet'
};

/** The words drawn: a failure's red line, else the title and body as one paragraph. */
const replyOf = (title: string, copy: Copy): string =>
	copy.reply ?? (copy.shape === 'failed' ? `${title}.` : `${title}. ${copy.body}`);

/** Every notice's words, keyed by its kind. */
export const COACH_NOTICES: Readonly<Record<CoachNoticeKind, NoticeCopy>> = Object.freeze(
	Object.fromEntries(
		(Object.keys(BODY) as CoachNoticeKind[]).map((kind) => [
			kind,
			{ ...BODY[kind], title: TITLE[kind], reply: replyOf(TITLE[kind], BODY[kind]) }
		])
	) as Record<CoachNoticeKind, NoticeCopy>
);

/**
 * How long until a rate-limited turn may be asked again, counted down in the composer's
 * placeholder (v2/19d, D14): seconds up to a minute and a half, then whole minutes, rounded up so
 * it never says 'now' early.
 */
export function waitWords(ms: number): string {
	const seconds = Math.ceil(ms / 1000);
	if (seconds <= 0) return 'Ask again now';
	if (seconds <= 90) return `Ask again in ${seconds} second${seconds === 1 ? '' : 's'}`;
	return `Ask again in ${Math.ceil(seconds / 60)} minutes`;
}

/**
 * The same wait for screen readers, which would read a ticking countdown out every second: the
 * clock time it ends, rounded up to the minute so it never names a time too early.
 */
export function waitUntilWords(at: number, locale?: string): string {
	const time = new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' });
	return `You can ask again at ${time.format(Math.ceil(at / 60_000) * 60_000)}.`;
}

/**
 * The statement a conversation shows in place of its words when it did not load (section 3.6 of
 * the v2 Coach spec): a title and one body, with Try again under them.
 */
export const CONVERSATION_FAILED = {
	title: 'This conversation didn’t load',
	body: 'Check your connection, then try again. Nothing was lost.'
};

/** The quiet line while a conversation opens: its title when it is known. */
export const openingWords = (title?: string): string =>
	title ? `Opening ${title}` : 'Opening the conversation';

/** The words of the badge on every answer the practice (mock) provider wrote. */
export const MOCK_BADGE = {
	label: 'Practice coach',
	description: 'Scripted answers for testing, not from the real coach'
};

/** The line under each answer the practice (mock) provider wrote (v2/19b, section 3.7). */
export const MOCK_ANSWER = 'A scripted answer for testing, not from the real coach';

/** Why the composer cannot send, or what asking now would meet, in its placeholder (section 6). */
export const COMPOSER_PLACEHOLDER = {
	ready: 'Ask your coach',
	disabled: 'Coach is off',
	not_launched: 'Coach is getting ready',
	archived: 'Archived',
	/** The last answer ended on the daily limit (D13). */
	budget: 'Back tomorrow',
	/** No connection: the field stays open, and a question asked ends on the offline reply (D12). */
	offline: 'Offline'
};

/** How the conversation's last turn left the composer, and the connection (v2/19d). */
export interface ComposerHold {
	/** The last turn ended on the daily limit. */
	budget?: boolean;
	/** How long a rate limit still waits, in milliseconds (D14). */
	waitMs?: number;
	offline?: boolean;
}

/** What the composer reads of the conversation's last turn on this visit (CoachTurn). */
export interface LastTurn {
	readonly error: CoachErrorKind | null;
	/** When a rate-limited turn may be asked again, in epoch milliseconds. */
	readonly retryAt: number | null;
}

/** When a rate limit on the last turn ends (epoch milliseconds), or 0 when nothing waits. */
export const waitUntilOf = (last: LastTurn | undefined): number =>
	last?.error === 'rate_limited' ? (last.retryAt ?? 0) : 0;

/** How the last turn and the connection hold the composer at `now` (epoch milliseconds). */
export const composerHold = (
	last: LastTurn | undefined,
	now: number,
	online: boolean
): ComposerHold => ({
	budget: last?.error === 'budget',
	waitMs: Math.max(0, waitUntilOf(last) - now),
	offline: !online
});

/** The last turn holds the composer shut: the daily limit, or a rate limit still counting down. */
export const composerHeld = (hold: ComposerHold): boolean =>
	Boolean(hold.budget) || (hold.waitMs ?? 0) > 0;

/**
 * The composer's placeholder: why it cannot send (switched off, not launched, an archived
 * conversation, the daily limit, a rate limit's wait, counted down), that it is offline, else its
 * usual words. The coach's own state comes first. A misconfigured coach still answers
 * (`askable`), so its composer reads as usual.
 */
export function composerPlaceholder(
	reason: CoachUnavailableReason | null,
	archived: boolean,
	hold: ComposerHold = {}
): string {
	if (reason === 'disabled' || reason === 'not_launched') return COMPOSER_PLACEHOLDER[reason];
	if (archived) return COMPOSER_PLACEHOLDER.archived;
	if (hold.budget) return COMPOSER_PLACEHOLDER.budget;
	if ((hold.waitMs ?? 0) > 0) return waitWords(hold.waitMs!);
	if (hold.offline) return COMPOSER_PLACEHOLDER.offline;
	return COMPOSER_PLACEHOLDER.ready;
}
