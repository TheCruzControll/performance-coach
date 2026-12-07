/**
 * What the reviews screen (/progress/reviews/[[key]]) renders on the server (+page.server.ts),
 * kept apart so a test, and analytics-explain's timing, run the real load. The review services
 * give the stored reviews and the week that is due; this module arranges them into the list the
 * screen shows and the selected review's view, every figure from its stored snapshot.
 *
 * - The key is 'w-YYYY-MM-DD' (a weekly review, by its Monday), 'c-<uuid>' (a cycle review, by
 *   any revision's id: its block's live review shows) or absent (the list alone). A malformed key,
 *   a week with no review and an unknown cycle review are the 404 page in the shell.
 * - Reviews write themselves (spec v2/17, section 3): the load first writes the review that is due
 *   (ensureDueReviews), so the list shows it as a review. A review whose write failed, and an older
 *   week never reviewed, are rows that write when tapped; a running block and this week in progress
 *   are the list's note.
 * - Cycle rows (cycleRows) come first: the block to review (only when its write failed), then each
 *   cycle review, newest first. The cycle view is cycle-data.ts's.
 * - The list is newest first: each week back to the oldest review on the page, reviewed or
 *   'Not reviewed'. The review to read (review-words.ts toRead) is the bold row, 'Ready'.
 * - Next week's card (nextWeekView): the changes still open with each one's why, its half step
 *   and whether its session has passed, or what was decided, or why nothing is proposed.
 * - The selected review's write-up (reviewNarration): stored, being written, or why there is none,
 *   with its 'Discuss with your coach' link; none for a review written before M6.
 * - It fails soft: a failed read is recorded as a server error (kind 'load') and the screen shows
 *   its load-failed notice with Retry, inside the shell, instead of the 500 page.
 */
import { error } from '@sveltejs/kit';
import { addDays, mondayOf, parseIsoDate, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { cardOf, STALE_REPLAN_REASONS, type ProposalCardRow } from '#lib/domain/coach/cards.ts';
import type { ProgramOp } from '#lib/domain/coach/proposals.ts';
import { cleanFloat } from '#lib/domain/units.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekdays.ts';
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import { TREND_MIN_POINTS } from '#lib/domain/analytics/trend.ts';
import type { Finding, FindingLevel } from '#lib/domain/programming/review/brief.ts';
import { coachStatus } from '#lib/server/agent/coach.ts';
import { narrationBlocks, narrationState } from '#lib/server/agent/reviews/narrate.ts';
import { ownerToday } from '#lib/server/local-date.ts';
import { recordServerError, type ServerErrorInput } from '#lib/server/services/errors.ts';
import { isUuid } from '#lib/server/services/ids.ts';
import { getCurrentProgram } from '#lib/server/services/programs/index.ts';
import {
	createCycleReview,
	CycleReviewNotReviewableError,
	getCycleReviewViewById,
	unreviewedBlock,
	type ReviewListItem,
	type UnreviewedBlock,
	createWeeklyReview,
	getWeeklyReviewView,
	listReviews,
	nextWeekOffers,
	REVIEWS_PAGE,
	ReviewInputError,
	ReviewNotFoundError,
	ReviewSupersededError,
	REFRESHABLE,
	refreshWeeklyReview,
	reviewableWeek,
	WeeklyReviewRefreshError,
	WeeklyReviewNotReviewableError,
	type NextWeekOffer,
	type WeeklyReviewView
} from '#lib/server/services/reviews/index.ts';
import type { TrainingDeps } from '#lib/server/services/training/shared.ts';
import type { TileVerdict } from '#lib/ui/analytics/verdict-words.ts';
import { ASK_QUESTIONS, askHref } from '#lib/ui/ask-link.ts';
import { shortDate } from '#lib/ui/program/words.ts';
import { ensureDueReviews } from '../../review-prompt.server.ts';
import { slotWords } from '../../progress-words.ts';
import { cycleKey, cycleReviewData, type CycleReviewData } from './cycle-data.ts';
import { nextCycleView } from './next-cycle-data.ts';
import { nextWeekFact, type NextWeekFact } from './next-week-facts.ts';
import {
	blockTitle,
	EMPTY_LEAD,
	EMPTY_STATEMENT,
	listNote,
	listSubline,
	sessionsValue,
	recordsValue,
	toRead,
	trendWord,
	weekSpan,
	weekTitle,
	weeklyDetailLines,
	weeklyParts,
	weeklyStatement,
	writingWords,
	type DetailLine,
	type PartWords,
	type SessionCounts,
	type TrendWord,
	type WritingSubject
} from './review-words.ts';
import { reviewSections, type SectionView } from './sections.ts';
import {
	linesOf,
	noticeOf,
	unitOf,
	WRITE_UP_ON_OPEN,
	type NarrationView,
	type WriteUpTarget
} from './write-up.ts';

/** The reviews one list shows: a page of the store's largest, about a year of weeks. */
export const LIST_LIMIT = REVIEWS_PAGE.max;

/** At most this many older weeks with no review are listed, each a row that writes it when tapped. */
export const NOT_REVIEWED_MAX = 8;

export type ReviewKey = { kind: 'weekly'; weekStartsOn: IsoDate } | { kind: 'cycle'; id: string };

/** A key from the URL: null when absent, undefined when malformed. */
export function parseReviewKey(key: string | undefined): ReviewKey | null | undefined {
	if (key === undefined) return null;
	const [prefix, rest] = [key.slice(0, 2), key.slice(2)];
	if (prefix === 'w-' && parseIsoDate(rest) !== null && mondayOf(rest) === rest)
		return { kind: 'weekly', weekStartsOn: rest };
	if (prefix === 'c-' && isUuid(rest)) return { kind: 'cycle', id: rest };
	return undefined;
}

/** A trend's change in plain words: 'Up 9.5 kg so far', 'Down 12 s/km so far', 'No change so far'. */
export function changeWords(value: number, size: string): string {
	if (value === 0) return 'No change so far';
	return `${value > 0 ? 'Up' : 'Down'} ${size} so far`;
}

export const weeklyKey = (weekStartsOn: IsoDate) => `w-${weekStartsOn}`;

export interface ReviewRow {
	/**
	 * reviewed: written; due: reviewable now and its write failed ('Not written yet'); not_reviewed:
	 * a week never reviewed ('Not reviewed'). The two that are not written are rows that write when
	 * tapped (ReviewList.svelte). This week in progress and a running block are not rows: the note
	 * says them.
	 */
	state: 'reviewed' | 'due' | 'not_reviewed';
	key: string;
	/** The week's Monday, or the block's first day. */
	weekStartsOn: IsoDate;
	/** 'Week of 9 November', 'Base block' (review-words.ts). */
	title: string;
	/**
	 * What the row says at its end: 'Ready' for the review to read, else its sessions ('5 of 6'),
	 * or 'Not written yet' / 'Not reviewed'; null for a review written before M6, which has none.
	 */
	value: string | null;
	/** The review to read: its row is the bold one. */
	ready: boolean;
	/** A block row's block: what writing it posts. */
	cycle?: { programId: string; blockLineage: string };
}

export interface TrendView {
	id: string;
	label: string;
	verdict: TileVerdict;
	/** The word its row on the Trends page carries (review-words.ts trendWord). */
	word: TrendWord;
	/** The stored verdict's words ('Trending up, improving'). */
	words: string;
	/** The change over the weeks read, in plain words ('Up 5 kg so far'); null when none was measured. */
	change: string | null;
	context: { period: string; good: string; method: string; caveat: string | null };
}

export interface WeeklyReviewData {
	kind: 'weekly';
	/** The live revision's id, which Refresh posts. */
	id: string;
	key: string;
	weekStartsOn: IsoDate;
	/** 'Week of 9 November' (review-words.ts weekTitle). */
	title: string;
	/** 'Mon 2 Nov – Sun 8 Nov'. */
	dates: string;
	/** 'Monday 9 to Sunday 15 November' (review-words.ts weekSpan): the detail page's subline. */
	span: string;
	summary: string;
	/** Written before M6: only the summary is shown. */
	legacy: boolean;
	/**
	 * What the week came to, one sentence (review-words.ts weeklyStatement): 'A full week, and two
	 * records'; a legacy review's is its stored summary.
	 */
	statement: string;
	/** Sessions done against planned, from the snapshot; null for a legacy review. */
	counts: SessionCounts | null;
	/** The Sessions row's value ('6 of 6'); null for a legacy review, which has no row. */
	sessions: string | null;
	/** The Records row's value ('Squat and bench', 'None this week'); null for a legacy review. */
	records: string | null;
	/** Planned against completed, from the snapshot; null for a legacy review. */
	adherence: {
		/** Completed of due, in percentage points; null with nothing due. */
		pct: number | null;
		/** '83%', or null with nothing due. */
		text: string | null;
		level: FindingLevel;
		words: string;
		counts: { label: string; value: number; words: string }[];
	} | null;
	trends: TrendView[];
	/** Verdict findings that are not trends (a baseline week). */
	notes: { id: string; label: string; words: string }[];
	/** RPE, volume, running, Muay Thai, recovery and fatigue, conflicts and PRs (sections.ts). */
	sections: SectionView[];
	/**
	 * Facts changed since it was computed: how many, in words, and whether Refresh may write its
	 * next revision (only while the decision is open; a decided review never changes). Null when
	 * it is up to date.
	 */
	stale: { words: string; detail: string | null; refreshable: boolean } | null;
	/** The coach's stored write-up; null until written. */
	writeUp: string | null;
	/** The write-up as the screen first shows it (loadReviews); absent before M6. */
	narration?: Narration;
	/** Next week's decision, or what was decided; null for a review written before M6. */
	nextWeek: NextWeekView | null;
	/** What the facts say about next week, and the Keep sheet's words (next-week-facts.ts). */
	nextFact: NextWeekFact | null;
	/** The week in detail's lines (D1), each opening its part; none for a review written before M6. */
	detail: DetailLine[];
	/**
	 * Every page of the review, the detail first (`?part=`): what +page.ts allows (any other is the
	 * 404 page) and what each says (review-words.ts weeklyParts).
	 */
	parts: PartWords[];
}

/** One change the owner can take, change or leave out. */
export interface NextWeekItemView {
	id: string;
	label: string;
	/** What changes, from the row's words ('85 kg'): the whole prescription only when no narrower. */
	before: string | null;
	after: string | null;
	why: string;
	/** Its half step in words ('86.25 kg'); null when it has none. */
	half: string | null;
	/** Why it can no longer change ('Monday has passed'); null while its session is ahead. */
	passed: string | null;
}

/**
 * A proposed deload's card beside its headline (the card's title): the signals that led to it and
 * what it changes. All of it is stored.
 */
export interface DeloadView {
	/** The signals that led to it, as stored (snapshot.deload.reasons), at most five. */
	evidence: string[];
	/** What changes: the proposal's rows as the inbox shows them. */
	rows: ProposalCardRow[];
	/** The line for the rows that were capped, 'N more changes not listed'; null when none were. */
	more: string | null;
	/** The proposal's summary lines, shown in place of rows when it has none. */
	lines: string[];
}

/**
 * What next week's card shows, from the review's decision (its proposal chain's head):
 * - open: undecided; partly_past: decided late or superseded from M5's inbox, with what is left;
 *   all_past: every change's session has passed
 * - deload: a proposed deload (a replan head) undecided, taken whole with Accept or kept;
 *   late_deload: its week has passed, and superseded_deload: it is out of date (the plan, the
 *   profile or the program changed): both offer Propose again
 * - no_ops, no_program, boundary, late: nothing was proposed, and why
 * - applied (from here or M5's inbox), rejected, superseded (the plan changed), waiting
 * A deload's card (a replan head) carries `deload`, and its title is the headline (deloadHeadline).
 */
export interface NextWeekView {
	state:
		| 'open'
		| 'partly_past'
		| 'all_past'
		| 'deload'
		| 'late_deload'
		| 'superseded_deload'
		| 'no_ops'
		| 'no_program'
		| 'boundary'
		| 'late'
		| 'applied'
		| 'rejected'
		| 'superseded'
		| 'waiting';
	title: string;
	words: string | null;
	/** The changes to decide on (open and partly_past; all_past lists them struck through). */
	items: NextWeekItemView[];
	/** The changes the rules found but could not propose, each with why. */
	notProposed: { id: string; label: string; words: string }[];
	link: { href: string; label: string } | null;
	/** A deload's evidence and changes; absent on every other card. */
	deload?: DeloadView;
	/** The version an applied decision made; null when it has none (applied, only). */
	version?: number | null;
	/** The reason the owner gave when keeping next week as planned; null when they gave none. */
	note?: string | null;
}

export type ReviewsData =
	| { failed: true; key: string | null }
	| {
			failed: false;
			key: string | null;
			/** The block whose write failed, each cycle review, then the weeks, newest first. */
			rows: ReviewRow[];
			/** Nothing written, nothing to write: what the screen says instead of a list; null otherwise. */
			empty: { statement: string; lead: string } | null;
			/** Under the list's title: the review to read, or what the list holds (listSubline). */
			subline: string;
			/** Under the list: when this week's and a running block's review come; null with none. */
			note: string | null;
			selected: WeeklyReviewData | CycleReviewData | null;
	  };

/** The write-up's first view, its words as the server renders them, and Discuss's link. */
export interface Narration {
	/** The review it is about, as the write-up endpoint takes it. */
	target: WriteUpTarget;
	view: NarrationView;
	/** The frame's paragraphs (Reading), before and without JavaScript. */
	lines: string[];
	/** What the reading says while it is written (review-words.ts writingWords), on the server and live. */
	writing: string;
	discuss: string;
}

export interface ReviewsRequest {
	key: string | undefined;
	origin: Pick<ServerErrorInput, 'requestId' | 'method' | 'path' | 'routeId' | 'appVersion'>;
}

export interface ReviewsDeps extends Pick<TrainingDeps, 'db'> {
	/** Where a failure is recorded (app_errors): the app's database unless given. */
	errorsDb?: TrainingDeps['db'];
	list?: typeof listReviews;
	view?: typeof getWeeklyReviewView;
	offers?: typeof nextWeekOffers;
	reviewable?: typeof reviewableWeek;
	block?: typeof unreviewedBlock;
	cycleView?: typeof getCycleReviewViewById;
	current?: typeof getCurrentProgram;
	record?: typeof recordServerError;
	today?: typeof ownerToday;
	narration?: typeof reviewNarration;
	/** Writes the due reviews before the list is read: ensureDueReviews. */
	ensure?: typeof ensureDueReviews;
	/**
	 * Called with a block's lineage id when the newest block's review is shown (an older block's is
	 * not what the home offers): the page sets `pc-review-seen`, so Progress's home stops offering
	 * it as the whole screen (v2/17h).
	 */
	seen?: (lineage: string) => void;
}

const titleOf = (weekStartsOn: IsoDate) => slotWords(weekStartsOn, 'week', false).label;

/** What a row of a review not written says at its end. */
export const NOT_WRITTEN = 'Not written yet';
export const NOT_REVIEWED = 'Not reviewed';
/** What the review to read says. */
export const READY = 'Ready';

/**
 * The weekly rows, newest first, from this week back to the oldest review given (last week with
 * none). `reviews` are the written ones with their sessions; `due` is the week the services say is
 * reviewable now, which has a row only while its review is not there (`writeFailed`: the load
 * tried and could not write it, 'Not written yet'; otherwise it is a week nobody reviewed, 'Not
 * reviewed'). This week with no review and not due has no row: the note says when it comes. `ready`
 * is the key of the review to read (toRead).
 */
export function reviewRows(
	reviews: readonly { weekStartsOn: IsoDate; counts: SessionCounts | null }[],
	due: IsoDate | null,
	today: IsoDate,
	{ ready = null, writeFailed = false }: { ready?: string | null; writeFailed?: boolean } = {}
): ReviewRow[] {
	const byWeek = new Map(reviews.map((r) => [r.weekStartsOn, r]));
	const thisWeek = mondayOf(today);
	const oldest = [addDays(thisWeek, -7), ...byWeek.keys()].sort()[0]!;
	const rows: ReviewRow[] = [];
	let unreviewed = 0;
	for (let week = thisWeek; week >= oldest; week = addDays(week, -7)) {
		const review = byWeek.get(week);
		const key = weeklyKey(week);
		const base = { key, weekStartsOn: week, title: weekTitle(week, today) };
		if (review) {
			const isReady = key === ready;
			const value = isReady ? READY : sessionsValue(review.counts);
			rows.push({ ...base, state: 'reviewed', value, ready: isReady });
		} else if (week === due && writeFailed) {
			rows.push({ ...base, state: 'due', value: NOT_WRITTEN, ready: false });
		} else if (week === thisWeek && week !== due) {
			continue;
		} else if (week !== due && ++unreviewed > NOT_REVIEWED_MAX) {
			continue;
		} else {
			rows.push({ ...base, state: 'not_reviewed', value: NOT_REVIEWED, ready: false });
		}
	}
	return rows;
}

/**
 * The cycle rows: the block to review when its write failed ('Not written yet'), then each cycle
 * review, newest first. A block still running is not a row: the note says when its review comes.
 */
export function cycleRows(
	items: readonly ReviewListItem[],
	block: UnreviewedBlock | null,
	today: IsoDate,
	ready: string | null = null
): ReviewRow[] {
	const rows: ReviewRow[] = items.flatMap((i) => {
		if (i.kind !== 'cycle' || !i.startsOn || !i.endsOn) return [];
		const key = cycleKey(i.id);
		const isReady = key === ready;
		return [
			{
				...{ state: 'reviewed' as const, key, weekStartsOn: i.startsOn },
				...{ title: blockTitle(i.name, i.startsOn, today), ready: isReady },
				value: isReady ? READY : sessionsValue(i.counts)
			}
		];
	});
	if (!block?.reviewable) return rows;
	const { programId, blockLineage, startsOn, name } = block;
	return [
		{
			...{ state: 'due', key: `b-${blockLineage}`, weekStartsOn: startsOn, ready: false },
			...{ title: blockTitle(name, startsOn, today), value: NOT_WRITTEN },
			cycle: { programId, blockLineage }
		},
		...rows
	];
}

/** 'Trending up, improving' as a VerdictBadge says it; the words are trendCall's (review/weekly.ts). */
export function findingVerdict(finding: Finding): TileVerdict {
	const { level, words } = finding.verdict;
	if (level === 'not_enough_data') {
		const more = Number(/(\d+) more week/.exec(words)?.[1] ?? TREND_MIN_POINTS);
		// '0 more weeks' (enough weeks, too short a span) still lacks one: never 'have of have'.
		const have = Math.min(TREND_MIN_POINTS - 1, Math.max(0, TREND_MIN_POINTS - more));
		return { verdict: 'insufficient_data', have, need: TREND_MIN_POINTS, unit: 'weeks' };
	}
	const way = /Trending (up|down)/.exec(words)?.[1];
	const change = finding.figures[0]?.value ?? 0;
	const direction = way === 'up' || (way === undefined && change > 0) ? 'up' : 'down';
	if (level === 'good') return { verdict: 'real_trend', direction, good: true };
	if (level === 'watch' || level === 'low')
		return { verdict: 'real_trend', direction, good: false };
	if (way) return { verdict: 'real_trend', direction, good: null };
	return { verdict: 'normal_variation' };
}

/**
 * An out-of-date review's line (spec v2/17, 6.4): what was logged since it was written, and, once
 * its decision is made, that it stays as it was. Refresh only while the decision is open, so a
 * refreshable line has nothing after the count.
 */
export function staleNotice(changes: number, refreshable: boolean) {
	return {
		words: `You’ve logged ${changes} ${changes === 1 ? 'change' : 'changes'} since this was written.`,
		detail: refreshable ? null : 'You’ve decided on its changes, so it stays as it was.',
		refreshable
	};
}

/** Where next week's card links: the build is on Today. */
export const BUILD_LINK = { href: '/today', label: 'Build my program' };
/** Decision: the reviews list, until cycle-review-screen gives each cycle review its key. */
export const CYCLE_REVIEW_LINK = { href: '/progress/reviews', label: 'Open your cycle review' };

export const NEXT_WEEK_TITLES: Record<NextWeekView['state'], string> = {
	open: 'Next week’s changes',
	partly_past: 'Some sessions have passed — apply the rest?',
	all_past: 'Too late to change next week',
	deload: 'A deload is proposed',
	late_deload: 'Too late to deload that week',
	superseded_deload: 'A deload is out of date',
	no_ops: 'Next week stays as planned',
	no_program: 'Build a program to get adjustments',
	boundary: 'Next week starts a new block',
	late: 'This review came after next week ended',
	applied: 'Next week updated',
	rejected: 'Kept as planned',
	superseded: 'Your plan changed since this review',
	waiting: 'Accepted · being applied'
};

const NO_PROPOSAL_STATE = { no_changes: 'no_ops', boundary: 'boundary', late: 'late' } as const;

/** A late deload: its week passed before it was accepted, so no session is left to take. */
const DELOAD_PASSED_WORDS = 'No session is left in that week';
/** A deload superseded by a change to the profile, the plan or the program, or a start that passed: Propose again asks for it. */
const DELOAD_STALE_WORDS = 'This deload is out of date';
/** The signals a deload card lists, at most. */
const EVIDENCE_MAX = 5;
/** A deload's own summary line, which its headline already says. */
const DELOAD_LINE = / becomes a deload week$/;

/** A deload's headline by its week alone: 'Week of 16 Nov becomes a deload week'. */
function deloadTitleOf(week: IsoDate): string {
	return `${titleOf(week)} becomes a deload week`;
}

/**
 * A deload's headline, from its week and the owner's day at read time, so it never goes stale:
 * 'This week becomes a deload week from today' when today falls inside that week (Monday to
 * Sunday); 'Next week becomes a deload week' when it starts the Monday after today's week; else the
 * week by date, 'Week of 16 Nov becomes a deload week'.
 */
export function deloadHeadline(week: IsoDate, today: IsoDate): string {
	const thisWeek = mondayOf(today);
	if (week === thisWeek) return 'This week becomes a deload week from today';
	if (week === addDays(thisWeek, 7)) return 'Next week becomes a deload week';
	return deloadTitleOf(week);
}

/** A deload's evidence and what it changes, from the review's stored snapshot and proposal. */
export function deloadDetail(view: WeeklyReviewView): DeloadView {
	const { snapshot, proposal } = view;
	// The stored reasons carry the fatigue and the trend signals both (deloadReasons).
	const reasons = snapshot?.deload?.reasons.length
		? snapshot.deload.reasons
		: (snapshot?.fatigue.reasons ?? []);
	const card = proposal && cardOf(proposal);
	return {
		evidence: reasons.slice(0, EVIDENCE_MAX),
		rows: card ? card.rows : [],
		more: card?.moreRows ?? null,
		lines: (proposal?.summaryLines ?? []).filter((line) => !DELOAD_LINE.test(line))
	};
}

/** The card's own words with no program: the stored ones can name the cycle review instead. */
const NO_PROGRAM_WORDS =
	'No program plans next week. Once one does, each review proposes its changes here.';

/** Why a change can no longer apply: its day has passed, or its session has begun. */
function passedWords(date: IsoDate | null, today: IsoDate): string {
	if (date === null) return 'Its session has passed';
	const day = WEEKDAY_INFO[weekdayOf(date)].label;
	return date < today ? `${day} has passed` : `${day}’s session has started`;
}

/**
 * A change's row cut to what it changes: a set's words read '3 × 5 @ RPE 8, 85 kg, rest 2:30' and
 * '3 × 5 @ RPE 8, 87.5 kg, rest 2:30', and the change is '85 kg' to '87.5 kg'. The parts (split at
 * the commas) both sides share are dropped; each side keeps its own, in order. Both words as
 * stored when nothing narrower can be told: a side with nothing of its own (a part only added or
 * only removed), or a side missing (a session added or removed).
 */
export function changedWords(
	before: string | null,
	after: string | null
): { before: string | null; after: string | null } {
	if (before === null || after === null) return { before, after };
	/** The parts of `own` that `other` does not also have, each shared part counted once. */
	const only = (own: string, other: string) => {
		const spare = new Map<string, number>();
		for (const part of other.split(', ')) spare.set(part, (spare.get(part) ?? 0) + 1);
		return own.split(', ').filter((part) => {
			const n = spare.get(part) ?? 0;
			if (n > 0) spare.set(part, n - 1);
			return n === 0;
		});
	};
	const [left, right] = [only(before, after), only(after, before)];
	return left.length && right.length
		? { before: left.join(', '), after: right.join(', ') }
		: { before, after };
}

/** A half step's values in words, in the units its row's 'after' uses ('86.25 kg · RPE 7.5'). */
export function halfWords(op: ProgramOp, after: string | null): string {
	const v = op as unknown as Partial<Record<string, number>>;
	const load = /\b(kg|lb)\b/.exec(after ?? '')?.[1] ?? 'kg';
	const miles = /\bmi\b/.test(after ?? '');
	const reps =
		v.repsMin !== undefined && v.repsMax !== undefined && v.repsMin !== v.repsMax
			? `${v.repsMin}–${v.repsMax}`
			: (v.repsMax ?? v.repsMin);
	const metres = v.distanceMetres;
	return [
		v.sets !== undefined && `${v.sets} sets`,
		reps !== undefined && `${reps} reps`,
		v.loadValue !== undefined && `${v.loadValue} ${load}`,
		v.targetRpe !== undefined && `RPE ${v.targetRpe}`,
		metres !== undefined &&
			(miles ? `${cleanFloat(metres / 1609.344, 2)} mi` : `${cleanFloat(metres / 1000, 2)} km`),
		v.durationSeconds !== undefined && `${Math.round(v.durationSeconds / 60)} min`
	]
		.filter(Boolean)
		.join(' · ');
}

/**
 * Next week's card from the review's decision: the head's changes (`offers`, split on the owner's
 * `today`) while it is open, what was decided, or why nothing was proposed.
 */
export function nextWeekView(
	view: WeeklyReviewView,
	offers: readonly NextWeekOffer[],
	today: IsoDate
): NextWeekView | null {
	if (view.legacy) return null;
	const { decision, proposal } = view;
	// A deload (a replan head) is taken or kept whole: its rows would only restate that it replaces them.
	const replan = proposal?.kind === 'replan';
	const card = (state: NextWeekView['state'], words: string | null, more = {}): NextWeekView => ({
		...{ state, title: NEXT_WEEK_TITLES[state], words, items: [] },
		notProposed: replan
			? []
			: view.notProposed.map((f) => ({
					id: f.id,
					label: f.label,
					words: f.verdict.words
				})),
		link: null,
		...more
	});
	// A deload's card: its headline as the title (the week it makes a deload, from today), with its
	// detail. A late deload's headline is by its date alone: its week has passed, so 'this week' or
	// 'next week' would contradict the status line.
	const deloaded = (state: NextWeekView['state'], words: string | null, byDate = false) => {
		const week = view.snapshot?.deload?.week;
		return card(state, words, {
			deload: deloadDetail(view),
			...(week && { title: byDate ? deloadTitleOf(week) : deloadHeadline(week, today) })
		});
	};
	switch (decision.state) {
		case 'none': {
			if (!view.noProposal) return null;
			const { reason, words } = view.noProposal;
			if (reason === 'no_program')
				return card('no_program', NO_PROGRAM_WORDS, { link: BUILD_LINK });
			const link = reason === 'boundary' ? CYCLE_REVIEW_LINK : null;
			return card(NO_PROPOSAL_STATE[reason], words, { link });
		}
		case 'applied': {
			const n = decision.versionNumber;
			return card('applied', null, {
				title: n === null ? NEXT_WEEK_TITLES.applied : `Next week updated · version ${n}`,
				link:
					n === null ? null : { href: `/train/history/${n}`, label: `See version ${n} in History` },
				version: n,
				...(replan && { deload: deloadDetail(view) })
			});
		}
		case 'rejected':
			return card('rejected', proposal?.decisionNote ?? 'Next week stays as planned.', {
				note: proposal?.decisionNote || null,
				...(replan && { deload: deloadDetail(view) })
			});
		case 'superseded':
			// A deload the plan, the profile or the program moved past: Propose again asks for it again.
			if (replan && (STALE_REPLAN_REASONS as readonly string[]).includes(decision.reason))
				return deloaded('superseded_deload', DELOAD_STALE_WORDS);
			return card(
				'superseded',
				'Its changes were for your plan as it was, so none were applied. Next week stays as it is now.'
			);
		case 'accepted_waiting':
			return card('waiting', 'Your plan is being updated.');
		default: {
			// Undecided or late (its week passed before accept): the deload's own card, no list.
			if (replan) {
				if (decision.state === 'late') return deloaded('late_deload', DELOAD_PASSED_WORDS, true);
				return deloaded('deload', null);
			}
			const rows = proposal?.rows ?? [];
			const items = offers.map((o, i): NextWeekItemView => {
				const row = rows[i];
				return {
					id: o.id,
					label: row?.label ?? 'Change',
					...changedWords(row?.before ?? null, row?.after ?? null),
					why: o.why ?? '',
					half: o.halfStep && halfWords(o.halfStep, row?.after ?? null),
					passed: o.ahead ? null : passedWords(o.sessionDate, today)
				};
			});
			const passed = items.filter((item) => item.passed).length;
			if (passed === items.length)
				return card(
					'all_past',
					'Every change was for a session that has passed, so next week stays as planned.',
					{ items }
				);
			if (passed === 0 && decision.state === 'undecided') return card('open', null, { items });
			const left = items.length - passed;
			const words = `${left} of ${items.length} ${items.length === 1 ? 'change is' : 'changes are'} still ahead.`;
			return card('partly_past', words, { items });
		}
	}
}

/** A weekly review as the screen shows it, every figure from its stored snapshot. */
export function weeklyReviewData(
	view: WeeklyReviewView,
	offers: readonly NextWeekOffer[] = [],
	today: IsoDate = view.review.weekStartsOn
): WeeklyReviewData {
	const { weekStartsOn } = view.review;
	const findings = view.snapshot?.brief.findings ?? [];
	const adherence = findings.find((f) => f.id === 'adherence');
	const verdicts = findings.filter((f) => f.section === 'verdicts');
	const pct = view.snapshot?.adherence.pct ?? null;
	const changes = view.laterChanges;
	const sections = view.snapshot ? reviewSections(view.snapshot) : [];
	const trends = verdicts.flatMap((f): TrendView[] => {
		if (f.metricId === null) return [];
		const metric = METRICS[f.metricId];
		const change = f.figures[0];
		const verdict = findingVerdict(f);
		return [
			{
				id: f.id,
				label: f.label,
				verdict,
				word: trendWord({ verdict }),
				words: f.verdict.words,
				change: change && change.value !== null ? changeWords(change.value, change.words) : null,
				context: {
					period: f.window?.label ?? 'This week',
					good: metric.good.words,
					method: metric.method,
					caveat: metric.caveat
				}
			}
		];
	});
	const nextWeek = nextWeekView(view, offers, today);
	const counts = view.snapshot?.adherence ?? null;
	const notes = verdicts
		.filter((f) => f.metricId === null)
		.map((f) => ({ id: f.id, label: f.label, words: f.verdict.words }));
	const words = {
		legacy: view.legacy,
		summary: view.review.summary,
		snapshot: view.snapshot,
		trends,
		notes,
		sections,
		nextWeek
	};
	return {
		kind: 'weekly',
		id: view.review.id,
		key: weeklyKey(weekStartsOn),
		weekStartsOn,
		title: weekTitle(weekStartsOn, today),
		dates: `${shortDate(weekStartsOn)} – ${shortDate(addDays(weekStartsOn, 6))}`,
		span: weekSpan(weekStartsOn),
		summary: view.review.summary,
		legacy: view.legacy,
		statement: weeklyStatement(words),
		counts: counts && { completed: counts.completed, planned: counts.planned },
		sessions: sessionsValue(counts),
		records: view.snapshot
			? recordsValue(sections.find((s) => s.id === 'prs')?.items.map((item) => item.label) ?? [])
			: null,
		adherence:
			view.snapshot && adherence
				? {
						pct,
						text:
							pct === null
								? null
								: (adherence.figures.find((f) => f.label === 'Adherence')?.words ?? null),
						level: adherence.verdict.level,
						words: adherence.verdict.words,
						counts: adherence.figures
							.filter((f) => f.unit === 'sessions')
							.map((f) => ({ label: f.label, value: f.value ?? 0, words: f.words }))
					}
				: null,
		trends,
		notes,
		sections,
		stale: view.stale ? staleNotice(changes, REFRESHABLE.includes(view.decision.state)) : null,
		writeUp: view.writeUp.state === 'written' ? view.writeUp.text : null,
		nextWeek,
		nextFact: nextWeekFact(nextWeek),
		detail: weeklyDetailLines(words),
		parts: weeklyParts(words)
	};
}

/**
 * The selected review's write-up as the screen first shows it: the stored text with the run's
 * display blocks, a run still writing it (the page polls), a coach that cannot answer (not
 * launched or switched off: the page asks nothing), or a request to make on idle (or, with
 * WRITE_UP_ON_OPEN off, an offer). Discuss opens Coach from weekly_review or cycle_review, about
 * the review by its page key (sources.ts reviewKey, the id a review ref carries).
 */
export async function reviewNarration(
	ownerId: string,
	review: Pick<WeeklyReviewData | CycleReviewData, 'kind' | 'id' | 'key'> & {
		/** What the reading counts while it is written (review-words.ts writingWords). */
		subject: WritingSubject;
	},
	deps: Pick<TrainingDeps, 'db'> = {}
): Promise<Narration> {
	const discuss = askHref(ASK_QUESTIONS.review(review.kind), `${review.kind}_review`, {
		type: 'review',
		id: review.key
	});
	const state = await narrationState(ownerId, review, deps);
	const coach = coachStatus();
	let view: NarrationView;
	if (state.state === 'written') {
		const blocks = await narrationBlocks(ownerId, state, deps);
		view = { state: 'written', text: state.narrative, blocks };
	} else if (state.state === 'running') view = { state: 'writing', ask: false };
	else if (coach.status === 'unavailable') view = noticeOf(coach.reason, unitOf(review.kind));
	else view = WRITE_UP_ON_OPEN ? { state: 'writing', ask: true } : noticeOf('ask');
	const writing = writingWords(review.subject);
	return {
		target: { kind: review.kind, id: review.id },
		view,
		lines: linesOf(view, writing),
		writing,
		discuss
	};
}

/** What a review's being-written sentence counts: a week's sessions, a block's weeks and name. */
export const writingSubject = (review: WeeklyReviewData | CycleReviewData): WritingSubject =>
	review.kind === 'weekly'
		? { kind: 'weekly', counts: review.counts }
		: { kind: 'cycle', weeks: review.weeks, name: review.name };

/** The decisions whose changes the card lists for deciding. */
const OPEN: readonly string[] = ['undecided', 'partly_past'];

/**
 * The reviews screen on the owner's day at `now`: 404 for a bad key, failing soft otherwise. Reviews
 * write themselves: the due week and block are written first (ensureDueReviews, which never fails
 * the load: a write that failed is a row that writes when tapped), so the list that follows reads
 * them as reviews. Two tabs loading at once write once (the services lock the owner's reviews).
 */
export async function loadReviews(
	ownerId: string,
	{ key, origin }: ReviewsRequest,
	now: Date,
	{
		db,
		errorsDb,
		list = listReviews,
		view = getWeeklyReviewView,
		offers = nextWeekOffers,
		reviewable = reviewableWeek,
		block = unreviewedBlock,
		cycleView = getCycleReviewViewById,
		current = getCurrentProgram,
		record = recordServerError,
		today: dayOf = ownerToday,
		narration = reviewNarration,
		ensure = ensureDueReviews,
		seen
	}: ReviewsDeps = {}
): Promise<ReviewsData> {
	const parsed = parseReviewKey(key);
	if (parsed === undefined) error(404, 'Not found');
	try {
		const today = await dayOf(ownerId, now, { db });
		// One query at a time: each read finishes before the next starts. The due reviews are
		// written first, so the reads that follow find them.
		const { failed } = await ensure(ownerId, today, { db, errorsDb, origin });
		const page = await list(ownerId, { limit: LIST_LIMIT }, { db });
		const due = await reviewable(ownerId, today, { db });
		const unreviewed = await block(ownerId, today, { db });
		const program = await current(ownerId, today, { db });
		const ready = toRead(page.items, today, program);
		const weekly = page.items.flatMap((item) =>
			item.kind === 'weekly' && item.startsOn
				? [{ weekStartsOn: item.startsOn, counts: item.counts }]
				: []
		);
		const dueWeek = due?.weekStartsOn ?? null;
		const writeFailed = dueWeek !== null && failed.some((f) => f.key === weeklyKey(dueWeek));
		const cycles = cycleRows(page.items, unreviewed, today, ready);
		const rows = [...cycles, ...reviewRows(weekly, dueWeek, today, { ready, writeFailed })];
		// Nothing written and nothing the owner could write: the list says when the first comes.
		const idle = page.items.length === 0 && !writeFailed && !unreviewed?.reviewable;
		const running = unreviewed && !unreviewed.reviewable ? unreviewed : null;
		let selected: WeeklyReviewData | CycleReviewData | null = null;
		if (parsed?.kind === 'cycle') {
			const shown = await cycleView(ownerId, parsed.id, today, { db });
			// A late start's bridge is numbered in the program's weeks, from its start.
			const next = nextCycleView(shown, { today, programStartsOn: program?.startsOn ?? null });
			selected = cycleReviewData(shown, page.items, { next, today });
			// The mark is set once the review is built, so a build that fails sets none. Only the newest
			// block's review is what the home's full screen would show: opening an older one must not
			// move the mark off it (the cookie holds one lineage).
			const newest = page.items.find((i) => i.kind === 'cycle');
			if (!newest || newest.id === parsed.id) seen?.(shown.review.blockLineageId);
		}
		if (parsed?.kind === 'weekly') {
			const shown = await view(ownerId, parsed.weekStartsOn, { db });
			const open = OPEN.includes(shown.decision.state) && shown.proposal;
			const offered = open ? await offers(ownerId, open.id, today, { db }) : [];
			selected = weeklyReviewData(shown, offered, today);
		}
		// The write-up never fails the review: a failed read is recorded and leaves it out.
		if (selected && !selected.legacy)
			selected.narration = await narration(
				ownerId,
				{ ...selected, subject: writingSubject(selected) },
				{ db }
			).catch(async (err) => {
				await record(
					{
						error: err,
						kind: 'load',
						status: 500,
						...origin,
						context: { load: 'review-write-up' }
					},
					{ db: errorsDb }
				);
				return undefined;
			});
		const thisWeek = mondayOf(today);
		return {
			failed: false,
			key: key ?? null,
			rows: idle ? [] : rows,
			empty: idle ? { statement: EMPTY_STATEMENT, lead: EMPTY_LEAD } : null,
			subline: listSubline(page.items, today, program),
			note: idle
				? null
				: listNote({
						weekInProgress:
							!weekly.some((w) => w.weekStartsOn === thisWeek) && dueWeek !== thisWeek,
						block: running && { name: running.name, endsOn: running.endsOn }
					}),
			selected
		};
	} catch (err) {
		if (err instanceof ReviewNotFoundError) error(404, 'Not found');
		await record(
			{
				...{ error: err, kind: 'load', status: 500, ...origin },
				context: { load: 'progress-reviews', key: key ?? null }
			},
			{ db: errorsDb }
		);
		return { failed: true, key: key ?? null };
	}
}

export type CreateResult =
	| { ok: true; key: string }
	| {
			ok: false;
			status: 400 | 409;
			data: {
				reason: 'invalid' | 'not_reviewable';
				weekStartsOn: string;
				availableOn?: IsoDate;
				ready?: string;
			};
	  };

export interface CreateDeps extends Pick<TrainingDeps, 'db'> {
	/**
	 * Where the context's failures are recorded (app_errors), with `origin` below: the review's own
	 * transaction unless given. Passed to the review service only when `origin` is.
	 */
	errorsDb?: TrainingDeps['db'];
	/** The route's origin, under which a failed context read is recorded (the request's id). */
	origin?: ReviewsRequest['origin'];
	create?: typeof createWeeklyReview;
	today?: typeof ownerToday;
}

/**
 * Create the review of the week from `weekStartsOn`, or find the one already there: the service
 * is idempotent under the owner's review lock, so a second tap opens the same review. A week that
 * is not reviewable yet is a 409 with the day it will be; any other failure throws (a 500).
 */
export async function createReview(
	ownerId: string,
	weekStartsOn: string,
	now: Date,
	{ db, errorsDb, origin, create = createWeeklyReview, today: dayOf = ownerToday }: CreateDeps = {}
): Promise<CreateResult> {
	const today = await dayOf(ownerId, now, { db });
	try {
		const { review } = await create(
			ownerId,
			{ weekStartsOn, today },
			{ db, ...(origin && { context: { origin, errorsDb } }) }
		);
		return { ok: true, key: weeklyKey(review.weekStartsOn) };
	} catch (err) {
		if (err instanceof WeeklyReviewNotReviewableError) {
			const { availableOn } = err;
			const ready = `Ready ${shortDate(availableOn)}`;
			return {
				ok: false,
				status: 409,
				data: { reason: 'not_reviewable', weekStartsOn, availableOn, ready }
			};
		}
		if (err instanceof ReviewInputError)
			return { ok: false, status: 400, data: { reason: 'invalid', weekStartsOn } };
		throw err;
	}
}

export type RefreshResult =
	| { ok: true }
	| { ok: false; status: 400 | 409; data: { reason: 'invalid' | 'decided' | 'not_ready' } };

export interface RefreshDeps extends Pick<TrainingDeps, 'db'> {
	/**
	 * Where the context's failures are recorded (app_errors), with `origin` below: the review's own
	 * transaction unless given. Passed to the review service only when `origin` is.
	 */
	errorsDb?: TrainingDeps['db'];
	/** The route's origin, under which a failed context read is recorded (the request's id). */
	origin?: ReviewsRequest['origin'];
	refresh?: typeof refreshWeeklyReview;
	today?: typeof ownerToday;
}

/**
 * Refresh the review `id`: its next revision, recomputed from today's facts, with both rows kept.
 * Already up to date, or refreshed by another tap first (superseded), is done all the same: the
 * page then shows the live revision. A decided review is a 409, since it never changes, and so is
 * an early review whose week is no longer done before it ends (not reviewable until Monday); an
 * unknown id a 400; any other failure throws (a 500).
 */
export async function refreshReview(
	ownerId: string,
	id: string,
	now: Date,
	{
		db,
		errorsDb,
		origin,
		refresh = refreshWeeklyReview,
		today: dayOf = ownerToday
	}: RefreshDeps = {}
): Promise<RefreshResult> {
	const today = await dayOf(ownerId, now, { db });
	try {
		await refresh(ownerId, id, { today }, { db, ...(origin && { context: { origin, errorsDb } }) });
		return { ok: true };
	} catch (err) {
		if (err instanceof WeeklyReviewRefreshError && err.reason === 'decided')
			return { ok: false, status: 409, data: { reason: 'decided' } };
		if (err instanceof WeeklyReviewNotReviewableError)
			return { ok: false, status: 409, data: { reason: 'not_ready' } };
		if (err instanceof WeeklyReviewRefreshError || err instanceof ReviewSupersededError)
			return { ok: true };
		if (err instanceof ReviewNotFoundError || err instanceof ReviewInputError)
			return { ok: false, status: 400, data: { reason: 'invalid' } };
		throw err;
	}
}

export type CycleCreateResult =
	| { ok: true; key: string }
	| {
			ok: false;
			status: 400 | 409;
			data: { reason: 'invalid' | 'not_reviewable'; blockLineage: string; ready?: string };
	  };

export interface CycleCreateDeps extends Pick<TrainingDeps, 'db'> {
	create?: typeof createCycleReview;
	today?: typeof ownerToday;
}

/**
 * Create the review of a program's block, or find the one already there (idempotent under the
 * owner's review lock). A block not reviewable yet is a 409 with the day it will be; an unknown
 * block a 400; any other failure throws (a 500).
 */
export async function createCycle(
	ownerId: string,
	{ programId, blockLineage }: { programId: string; blockLineage: string },
	now: Date,
	{ db, create = createCycleReview, today: dayOf = ownerToday }: CycleCreateDeps = {}
): Promise<CycleCreateResult> {
	const today = await dayOf(ownerId, now, { db });
	try {
		const { review } = await create(ownerId, { programId, blockLineage, today }, { db });
		return { ok: true, key: cycleKey(review.id) };
	} catch (err) {
		if (err instanceof CycleReviewNotReviewableError) {
			const ready = `Ready ${shortDate(err.availableOn)}`;
			return { ok: false, status: 409, data: { reason: 'not_reviewable', blockLineage, ready } };
		}
		if (err instanceof ReviewNotFoundError || err instanceof ReviewInputError)
			return { ok: false, status: 400, data: { reason: 'invalid', blockLineage } };
		throw err;
	}
}
