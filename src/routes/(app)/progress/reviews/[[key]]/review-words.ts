/**
 * The words a review is read by (spec v2/17, section 4): the titles and dates, the statement a
 * weekly or a block review opens with, the values of its rows and of its detail lines, the review
 * the list calls ready, the list's subline and note, the full screen a finished block gets, and each
 * screen's document title. Pure and server-side: every sentence is wording over what the stored
 * snapshot, the review's sections (sections.ts, cycle-data.ts) and the next-week and next-block views
 * (load.ts, next-cycle-data.ts) already hold. No function here computes a metric; a number nothing
 * computes is left out of the sentence, not derived. The components format nothing.
 *
 * Conventions (progress-words.ts): apostrophes are ’; one to ten in words (`countWords`), digits from
 * 11; a sentence of one clause has no full stop at its end, and two are joined by a full stop with
 * none at the end. A number and its unit are joined by a no-break space (NBSP, as Progress and the
 * stored findings join them), so a figure renders the same way on every screen and never wraps.
 */
import { addDays, daysBetween, mondayOf, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import type { Finding } from '#lib/domain/programming/review/brief.ts';
import type { CycleReviewSnapshot } from '#lib/domain/programming/review/cycle-snapshot.ts';
import { directivesFrom } from '#lib/domain/programming/review/directives.ts';
import type { WeeklyReviewSnapshot } from '#lib/domain/programming/review/snapshot.ts';
import { cleanFloat, NBSP } from '#lib/domain/units.ts';
import type { DecisionPlan } from '#lib/domain/training/types.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekdays.ts';
import type { ReviewListItem } from '#lib/server/services/reviews/index.ts';
import { divergeTone, rangeStatus } from '#lib/ui/charts/bar-model.ts';
import { coveredWeek, recentBlocks, type PromptProgram } from '../../review-prompt.server.ts';
import { countWords, dayMonth, inSentence } from '../../progress-words.ts';
import type { NextWeekView, TrendView } from './load.ts';
import type { NextCycleView } from './next-cycle-data.ts';
import { sectionOfPart } from './review-links.ts';
import { list, type SectionView } from './sections.ts';

// ---- 4.1 Titles and dates -----------------------------------------------------------------------

/** The app's name, which ends every document title. */
const APP = 'Performance Coach';

const dayName = (day: IsoDate) => WEEKDAY_INFO[weekdayOf(day)].label;
const yearOf = (day: IsoDate) => day.slice(0, 4);

/**
 * 'Week of 9 November': the day and the full month, and the year only when the week is not in the
 * owner's current year ('Week of 29 December 2025'). `today` is the owner's day.
 */
export function weekTitle(monday: IsoDate, today: IsoDate): string {
	const year = yearOf(monday) === yearOf(today) ? '' : ` ${yearOf(monday)}`;
	return `Week of ${dayMonth(monday)}${year}`;
}

/** What a block review with no name (written before M6, so with no dates either) is called. */
export const UNNAMED_BLOCK = 'An earlier block';

/**
 * 'Base block'; a name that already ends in 'block' (any case) is kept as it is. A review with no
 * name is 'Block of 5 October' from its first day (the year when it is not this year's), and
 * UNNAMED_BLOCK without even that.
 */
export function blockTitle(name: string | null, startsOn: IsoDate | null, today: IsoDate): string {
	const named = name?.trim();
	if (named) return /block$/i.test(named) ? named : `${named} block`;
	if (startsOn === null) return UNNAMED_BLOCK;
	const year = yearOf(startsOn) === yearOf(today) ? '' : ` ${yearOf(startsOn)}`;
	return `Block of ${dayMonth(startsOn)}${year}`;
}

/**
 * 'Monday 9 to Sunday 15 November'; across months 'Monday 26 October to Sunday 1 November'. The
 * week is the Monday's.
 */
export function weekSpan(monday: IsoDate): string {
	const sunday = addDays(monday, 6);
	const start =
		monday.slice(5, 7) === sunday.slice(5, 7) ? String(Number(monday.slice(8))) : dayMonth(monday);
	return `${dayName(monday)} ${start} to ${dayName(sunday)} ${dayMonth(sunday)}`;
}

/** The weeks a block spans, as whole weeks: days / 7. */
const weeksOf = (from: IsoDate, to: IsoDate) =>
	Math.max(1, Math.round((daysBetween(from, to) + 1) / 7));
const weeksWords = (weeks: number, capital: boolean) =>
	`${countWords(weeks, capital)} ${weeks === 1 ? 'week' : 'weeks'}`;

/** 'Four weeks, 5 October to 1 November'. */
export function blockSpan(from: IsoDate, to: IsoDate): string {
	return `${weeksWords(weeksOf(from, to), true)}, ${dayMonth(from)} to ${dayMonth(to)}`;
}

/**
 * When a next block starts, in two forms: `row` for a row of the start sheet ('Today, 4 November',
 * 'This Friday, 6 November', 'Next Monday, 9 November') and `starting` for a subline ('starting
 * today', 'starting Friday', 'starting Monday 9 November'). Within the next six days it is 'This
 * {day}' and the day alone; further it is 'Next {day}' with its date, and so is the Monday of the
 * coming week whatever day today is (Paper B2's 'Next Monday'). A first day that is
 * not after today starts today: a block does not start in the past.
 */
export function startWords(
	preview: { week: { first: IsoDate } },
	today: IsoDate
): { row: string; starting: string } {
	const first = preview.week.first;
	if (first <= today) return { row: `Today, ${dayMonth(today)}`, starting: 'starting today' };
	const [day, date] = [dayName(first), dayMonth(first)];
	if (first !== addDays(mondayOf(today), 7) && daysBetween(today, first) <= 6)
		return { row: `This ${day}, ${date}`, starting: `starting ${day}` };
	return { row: `Next ${day}, ${date}`, starting: `starting ${day} ${date}` };
}

/**
 * The Start button's words (8.2): 'Start Build on Monday', 'Start Build today' when the first planned
 * day is not after today, 'Start your next block on Monday' with no name.
 */
export function startLabel(name: string, first: IsoDate, today: IsoDate): string {
	return `Start ${name.trim() || 'your next block'} ${first <= today ? 'today' : `on ${dayName(first)}`}`;
}

/** What changes next block's subline (9.7): 'Four weeks, starting Monday 9 November'. */
export function nextSubline(
	weeks: number,
	preview: { week: { first: IsoDate } },
	today: IsoDate
): string {
	return `${weeksWords(weeks, true)}, ${startWords(preview, today).starting}`;
}

// ---- Shared pieces ------------------------------------------------------------------------------

/** What a verdict says after its finding's label: 'Distance: 24 km' → '24 km'; no label, as it is. */
const afterColon = (words: string) => {
	const at = words.indexOf(': ');
	return at < 0 ? words : words.slice(at + 2);
};

const num = (n: number) => cleanFloat(n, 1).toLocaleString('en-US');

/** 'a', 'a and b', 'a, b and c': the first name as it is, the others lowered like a sentence's. */
const names = (words: readonly string[]) =>
	list(words.map((name, at) => (at === 0 ? name : inSentence(name))));

const sectionOf = (sections: readonly SectionView[], id: string) =>
	sections.find((s) => s.id === id);

/** The sessions' counts as the snapshot holds them. */
export interface SessionCounts {
	completed: number;
	planned: number;
}

// ---- 4.2 The weekly statement -------------------------------------------------------------------

/** What the weekly words read of a weekly review (WeeklyReviewData holds all of it). */
export interface WeeklyWords {
	/** Written before M6: only the stored summary is said. */
	legacy: boolean;
	summary: string;
	snapshot: Pick<WeeklyReviewSnapshot, 'adherence' | 'fatigue' | 'brief'> | null;
	/** The trends' verdicts (TrendView.verdict). */
	trends: readonly Pick<TrendView, 'verdict'>[];
	/**
	 * The verdict findings that are not trends (a baseline week's 'Baseline established'). With no
	 * trend, the first is the Trends line's value, so the note stays reachable.
	 */
	notes?: readonly { label: string }[];
	/** RPE, volume, running, Muay Thai, recovery, conflicts and PRs (sections.ts). */
	sections: readonly SectionView[];
	nextWeek: Pick<NextWeekView, 'state' | 'items'> | null;
}

const recordsOf = (snapshot: Pick<WeeklyReviewSnapshot, 'brief'>): Finding[] =>
	snapshot.brief.findings.filter((f) => f.section === 'prs');

/**
 * The weekly statement: how many sessions got done, then the first thing that applies: changes to
 * decide, an easier week, records, tiredness. 'A full week, and two records'; 'A full week. Two things
 * should change'; 'Four of six sessions done. Next week should be easier'. A legacy review says its
 * stored summary and nothing else.
 */
export function weeklyStatement(review: WeeklyWords): string {
	const { snapshot, nextWeek } = review;
	if (review.legacy || snapshot === null) return review.summary;
	const { planned, completed } = snapshot.adherence;
	let first: string;
	if (planned > 0) {
		first =
			completed === planned
				? 'A full week'
				: `${countWords(completed, true)} of ${countWords(planned)} sessions done`;
	} else if (completed > 0) {
		first = `${countWords(completed, true)} ${completed === 1 ? 'session' : 'sessions'}, with nothing planned`;
	} else first = 'A week off';

	const open = nextWeek?.state === 'open' || nextWeek?.state === 'partly_past';
	const ahead = open ? nextWeek.items.filter((item) => !item.passed).length : 0;
	if (ahead > 0)
		return `${first}. ${ahead === 1 ? 'One thing' : `${countWords(ahead, true)} things`} should change`;
	if (nextWeek?.state === 'deload') return `${first}. Next week should be easier`;
	const records = recordsOf(snapshot).length;
	if (records > 0)
		return `${first}, and ${records === 1 ? 'a record' : `${countWords(records)} records`}`;
	if (snapshot.fatigue.level === 'high') return `${first}. Time to ease off`;
	return first;
}

// ---- 4.3 The block statement --------------------------------------------------------------------

/** What the block words read of a block review (CycleReviewData and its view hold all of it). */
export interface BlockWords {
	legacy: boolean;
	summary: string;
	snapshot: CycleReviewSnapshot | null;
	/** The cycle review's sections (cycle-data.ts). */
	sections: readonly SectionView[];
	next: (Pick<NextCycleView, 'state' | 'previews'> & { plan?: NextCycleView['plan'] }) | null;
}

/**
 * The block statement: 'Base is done', then when the next one is ready ('Build is ready to start'),
 * planned ('Build is planned'), or has no name ('Your next block is ready to plan'). Nothing more
 * once the owner turned the next block down, or it went out of date. A legacy review says its stored
 * summary. A planned next block is named by the snapshot (its preview is gone once it is planned).
 */
export function blockStatement(review: BlockWords): string {
	const { snapshot, next } = review;
	if (review.legacy || snapshot === null) return review.summary;
	const done = `${snapshot.block.name} is done`;
	if (next?.state === 'open') {
		const name = next.previews[0]?.name.trim();
		return name
			? `${done}. ${name} is ready to start`
			: `${done}. Your next block is ready to plan`;
	}
	if (next?.state === 'applied') {
		const name = snapshot.next?.name.trim();
		return `${done}. ${name ? `${name} is` : 'Your next block is'} planned`;
	}
	return done;
}

// ---- 6.3 The reading, while it is being written ------------------------------------------------

/** What the being-written sentence counts: a week's sessions, or a block's weeks and name. */
export type WritingSubject =
	| { kind: 'weekly'; counts: SessionCounts | null }
	| { kind: 'cycle'; weeks: number | null; name: string | null };

const TAKES_A_MINUTE = 'It takes about a minute, and you can leave.';

/**
 * What the reading says while the coach writes it: 'I’m going through all six sessions. It takes
 * about a minute, and you can leave.' (`all` only when every planned session was done; otherwise
 * 'your five sessions', the ones done); a block: 'I’m going through the four weeks of Base…'. With
 * no count to say, 'your week' or 'your block'. No spinner: the sentence says what is happening and
 * how long.
 */
export function writingWords(subject: WritingSubject): string {
	let going: string;
	if (subject.kind === 'cycle') {
		const weeks = subject.weeks && subject.weeks > 0 ? subject.weeks : null;
		const name = subject.name?.trim() || null;
		going =
			weeks === null
				? `your ${name ? (/block$/i.test(name) ? name : `${name} block`) : 'block'}`
				: `the ${weeksWords(weeks, false)}${name ? ` of ${name}` : ''}`;
	} else {
		const { counts } = subject;
		const sessions = (n: number) => `${countWords(n)} ${n === 1 ? 'session' : 'sessions'}`;
		if (counts === null || counts.completed === 0) going = 'your week';
		else if (counts.planned > 0 && counts.completed === counts.planned)
			going = counts.completed === 1 ? 'your session' : `all ${sessions(counts.completed)}`;
		else going = `your ${counts.completed === 1 ? 'session' : sessions(counts.completed)}`;
	}
	return `I’m going through ${going}. ${TAKES_A_MINUTE}`;
}

// ---- 4.4 Row values -----------------------------------------------------------------------------

/**
 * The Sessions row's value: '6 of 6'; '3 done' with nothing planned; null on a review that has no
 * counts (written before M6), which leaves the row out.
 */
export function sessionsValue(counts: SessionCounts | null): string | null {
	if (counts === null) return null;
	return counts.planned > 0
		? `${counts.completed} of ${counts.planned}`
		: `${counts.completed} done`;
}

/**
 * The Records row's value from the record findings' (or items') labels, each 'Squat: Estimated 1RM
 * (3 reps)': the lift's name, once each, joined 'a', 'a and b', 'a, b and c'; 'None this week'.
 */
export function recordsValue(labels: readonly string[]): string {
	const lifts = [...new Set(labels.map((label) => label.split(':')[0]!.trim()))];
	return lifts.length ? names(lifts) : 'None this week';
}

/**
 * The 'Next week' row's value (table 6.5), or null for a state the decision's section replaces
 * (open, partly past, a proposed deload). `version` is the version an applied change made.
 */
export function nextWeekValue(state: NextWeekView['state'], version: number | null): string | null {
	switch (state) {
		case 'no_ops':
			return 'Stays as planned';
		case 'rejected':
			return 'Kept as planned';
		case 'applied':
			return version === null ? 'Changed' : `Changed, version ${version}`;
		case 'waiting':
			return 'Being applied';
		case 'superseded':
			return 'Your plan changed since';
		case 'all_past':
		case 'late':
			return 'Too late to change';
		case 'boundary':
			return 'A new block starts';
		case 'no_program':
			return 'No program yet';
		case 'late_deload':
			return 'Too late to deload';
		case 'superseded_deload':
			return 'Out of date';
		case 'open':
		case 'partly_past':
		case 'deload':
			return null;
	}
}

/** The 'Next block' row's value once decided: 'Planned, version 3', 'Planned', 'Not planned', 'Out of date'. */
export function nextBlockValue(
	state: NextCycleView['state'],
	version: number | null
): string | null {
	switch (state) {
		case 'applied':
			return version === null ? 'Planned' : `Planned, version ${version}`;
		case 'decided_elsewhere':
			return 'Not planned';
		case 'superseded':
			return 'Out of date';
		case 'open':
			return null;
	}
}

/**
 * How a lift's Change moved, decided on the figure its words show (one decimal, in the profile's
 * unit), so +0.03 kg, which they show as 0 kg, is level and never 'Up 0 kg'.
 */
function wayOf(change: { value: number | null; words: string }): 'up' | 'down' | 'level' {
	const size = Number.parseFloat(change.words.replace(/^[+−-]/, '').replaceAll(',', ''));
	if (change.value === null || !(size > 0)) return 'level';
	return change.value > 0 ? 'up' : 'down';
}

const changeOf = (lift: {
	figures: readonly { label: string; value: number | null; words: string }[];
}) => lift.figures.find((f) => f.label === 'Change');

/** A block's lead lift: its name and how it moved, 'Up 5 kg', 'Down 2.5 kg' or 'No change'. */
export function leadLift(sections: readonly SectionView[]): { name: string; value: string } | null {
	const lift = sectionOf(sections, 'strength')?.items.find((i) => i.id.startsWith('progression:'));
	const change = lift && changeOf(lift);
	if (!lift || !change || change.value === null) return null;
	const size = change.words.replace(/^[+−-]/, '');
	const way = wayOf(change);
	const value = way === 'up' ? `Up ${size}` : way === 'down' ? `Down ${size}` : 'No change';
	return { name: lift.label.replace(/ estimated 1RM$/, ''), value };
}

// ---- 4.5 Detail lines ---------------------------------------------------------------------------

/**
 * One line of a detail page: `part` is the section's id in the URL (`?part=`, 9.1: 'muay-thai' for
 * Muay Thai), `name` its row's title and `value` its row's value.
 */
export interface DetailLine {
	part: string;
	name: string;
	value: string;
}

/** How a count of names reads: one, 'a and b', or 'n lifts' / 'n groups' from three. */
function whoWords(labels: readonly string[], many: string): string {
	return labels.length < 3 ? names(labels) : `${labels.length} ${many}`;
}

/**
 * Effort's value (a weekly review): from the RPE chart's rows, 'As hard as planned', '{Bench press}
 * felt harder', 'Some harder, some easier'; with no chart the section verdict's words.
 */
export function effortValue(section: SectionView): string {
	const chart = section.chart;
	if (chart?.body !== 'diverging') return afterColon(section.verdict.words);
	const off = (tone: 'above' | 'below') =>
		chart.data.rows
			.filter(
				(r) =>
					r.actual !== null &&
					r.target !== null &&
					divergeTone(Math.round((r.actual - r.target) * 1e6) / 1e6) === tone
			)
			.map((r) => r.label);
	const [harder, easier] = [off('above'), off('below')];
	if (harder.length && easier.length) return 'Some harder, some easier';
	if (harder.length) return `${whoWords(harder, 'lifts')} felt harder`;
	if (easier.length) return `${whoWords(easier, 'lifts')} felt easier`;
	return 'As hard as planned';
}

/**
 * Hard sets' value, from the range rows (a weekly review's groups, a block's mean per group):
 * 'In range', '{Chest} low', 'Chest and back low', '3 groups high', '{Chest} low, {quads} high'; with
 * no range rows the section verdict's words.
 */
export function hardSetsValue(section: SectionView): string {
	const chart = section.chart;
	const rows = chart?.body === 'range' ? chart.data.rows.filter((r) => r.value !== null) : [];
	if (!rows.length) return afterColon(section.verdict.words);
	const off = (status: 'below' | 'above') =>
		rows.filter((r) => rangeStatus(r.value!.value, r.range) === status).map((r) => r.label);
	const [low, high] = [off('below'), off('above')];
	if (low.length && high.length) return `${low[0]} low, ${inSentence(high[0]!)} high`;
	if (low.length) return `${whoWords(low, 'groups')} low`;
	if (high.length) return `${whoWords(high, 'groups')} high`;
	return 'In range';
}

/**
 * Running's value (a weekly review): '24 of 24 km' from '24 km of 24 km planned'; else its words. The
 * stored words join a number and its unit with a no-break space, so the pattern reads any space.
 */
export function runningValue(section: SectionView): string {
	const words =
		section.items.find((i) => i.id === 'running:mileage')?.words ??
		afterColon(section.verdict.words);
	const planned = /^([\d.,]+)\s(km|mi) of ([\d.,]+)\s\2 planned$/.exec(words);
	return planned ? `${planned[1]} of ${planned[3]}${NBSP}${planned[2]}` : words;
}

/** Muay Thai's value: '2 classes, 1 hard' from '2 sessions, 1 hard (RPE 8 or more)'. */
export function muayThaiValue(section: SectionView): string {
	const words =
		section.items.find((i) => i.id === 'muay_thai:load')?.words ??
		afterColon(section.verdict.words);
	return words
		.replace(/ \(RPE [^)]*\)$/, '')
		.replace(
			/^(\d+) sessions?\b/,
			(_, n: string) => `${n} ${Number(n) === 1 ? 'class' : 'classes'}`
		);
}

const FATIGUE_WORDS = {
	none: 'No warning signs',
	watch: 'Worth watching',
	high: 'Time to ease off'
};

/** The word one trend is counted under (the Trends line, a trend's row on its page). */
export type TrendWord = 'up' | 'down' | 'steady' | 'too soon';

/**
 * A trend's word: steady for normal variation, too soon for too little data, and for a real trend up
 * when it is better (or rising with no better way) and down when worse (or falling).
 */
export function trendWord({ verdict }: Pick<TrendView, 'verdict'>): TrendWord {
	if (verdict.verdict === 'normal_variation') return 'steady';
	if (verdict.verdict === 'insufficient_data') return 'too soon';
	if (verdict.good === null) return verdict.direction;
	return verdict.good ? 'up' : 'down';
}

/** Trends' value: the verdict counts, '1 up, 3 steady'; null with no trend. */
export function trendsValue(trends: readonly Pick<TrendView, 'verdict'>[]): string | null {
	const count: Record<TrendWord, number> = { up: 0, down: 0, steady: 0, 'too soon': 0 };
	for (const trend of trends) count[trendWord(trend)] += 1;
	const said = (Object.entries(count) as [TrendWord, number][])
		.filter(([, n]) => n > 0)
		.map(([word, n]) => `${n} ${word}`);
	return said.length ? said.join(', ') : null;
}

/**
 * The weekly detail's lines in order (D1). A line whose section the review lacks is left out; Clashes
 * and Records are always there. A legacy review has none.
 */
export function weeklyDetailLines(review: WeeklyWords): DetailLine[] {
	const { snapshot, sections } = review;
	if (review.legacy || snapshot === null) return [];
	const line = (part: string, name: string, value: string | null): DetailLine[] =>
		value === null ? [] : [{ part, name, value }];
	const of = (id: string) => sectionOf(sections, id);
	const rpe = of('rpe');
	const volume = of('volume');
	const running = of('running');
	const thai = of('muay_thai');
	const recovery = of('recovery');
	const clashes = of('conflicts');
	const records = of('prs');
	return [
		...line('sessions', 'Sessions', sessionsValue(snapshot.adherence)),
		...line('trends', 'Trends', trendsValue(review.trends) ?? review.notes?.[0]?.label ?? null),
		...line('rpe', 'Effort', rpe ? effortValue(rpe) : null),
		...line('volume', 'Hard sets', volume ? hardSetsValue(volume) : null),
		...line('running', 'Running', running ? runningValue(running) : null),
		...line('muay-thai', 'Muay Thai', thai ? muayThaiValue(thai) : null),
		...line('recovery', 'Recovery', recovery ? FATIGUE_WORDS[snapshot.fatigue.level] : null),
		...line(
			'conflicts',
			'Clashes',
			clashes
				? clashes.items.length === 0
					? 'None'
					: clashes.items.length === 1
						? clashes.items[0]!.label
						: `${clashes.items.length} clashes`
				: null
		),
		...line('prs', 'Records', records ? recordsValue(records.items.map((i) => i.label)) : null)
	];
}

// ---- 9.3 and 9.4 What a part of a weekly review says ---------------------------------------------

/**
 * The Sessions page's statement (9.3): 'Six of six sessions done', 'Five of six sessions done', 'Three
 * sessions, with nothing planned', 'A week off'.
 */
export function sessionsStatement({ planned, completed }: SessionCounts): string {
	if (planned > 0) return `${countWords(completed, true)} of ${countWords(planned)} sessions done`;
	if (completed > 0)
		return `${countWords(completed, true)} ${completed === 1 ? 'session' : 'sessions'}, with nothing planned`;
	return 'A week off';
}

/** What one part's page says: its name, its statement and, when it adds to it, a lead. */
export interface PartWords {
	/** The part's id in the URL (`?part=`). */
	id: string;
	/** Its name, which starts its document title: 'The week in detail', 'Effort'. */
	title: string;
	/** Its h2: 'The week' for the detail, else the detail line's value in sentence case. */
	statement: string;
	/** What the section's verdict says beyond its statement, in a sentence; null when it adds nothing. */
	lead: string | null;
}

const sentence = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/**
 * A section's page (9.4): its statement is its detail line's value in sentence case, and its lead
 * what the section's verdict says beyond it, when that is not the same words.
 */
function sectionWords(
	sections: readonly SectionView[],
	line: DetailLine,
	title: string
): PartWords {
	const statement = sentence(line.value);
	const section = sectionOf(sections, sectionOfPart(line.part));
	const said = section ? afterColon(section.verdict.words) : null;
	return {
		id: line.part,
		title,
		statement,
		lead: said !== null && sentence(said) !== statement ? sentence(said) : null
	};
}

/**
 * Every page of a weekly review (9.2 to 9.4), in the detail's order: the detail itself, then one per
 * detail line. A part a review has no line for is not here, so it is a 404 (9.1). A legacy review has
 * none.
 */
export function weeklyParts(review: WeeklyWords): PartWords[] {
	const lines = weeklyDetailLines(review);
	if (lines.length === 0 || review.snapshot === null) return [];
	const counts = review.snapshot.adherence;
	return [
		{ id: 'detail', title: partName('weekly', 'detail')!, statement: 'The week', lead: null },
		...lines.map((line): PartWords => {
			const title = partName('weekly', line.part)!;
			if (line.part === 'sessions')
				return { id: line.part, title, statement: sessionsStatement(counts), lead: null };
			return sectionWords(review.sections, line, title);
		})
	];
}

const BLOCK_FATIGUE = { none: 'Low, no build-up', watch: 'Building up', high: 'High' };
const DELOAD_NEED = {
	not_needed: 'Not needed yet',
	consider: 'Worth considering',
	needed: 'Needed'
};

/**
 * Running's value (a block review): '18 to 24 km a week', '24 km a week' when they are equal, from the
 * first and last of the weeks a figure said "a week" counts (the chart's `countedFrom`: Progress's
 * rule, from the Monday of the owner's first activity). The chart itself draws every week.
 */
export function weeklyDistanceValue(section: SectionView): string {
	const chart = section.charts?.find((c) => c.data.series[0]?.key === 'distance');
	const points =
		chart?.data.series[0]?.points.slice(chart.countedFrom ?? 0).filter((p) => p !== null) ?? [];
	if (!chart || !points.length) return afterColon(section.verdict.words);
	const [first, last] = [points[0]!.value, points.at(-1)!.value];
	const unit = chart.data.unit ?? 'km';
	return first === last
		? `${num(first)}${NBSP}${unit} a week`
		: `${num(first)} to ${num(last)}${NBSP}${unit} a week`;
}

/**
 * The block detail's lines in order (D2). A line whose section the review lacks is left out. A legacy
 * review has none.
 */
export function blockDetailLines(review: BlockWords): DetailLine[] {
	const { snapshot, sections } = review;
	if (review.legacy || snapshot === null) return [];
	const line = (part: string, name: string, value: string | null): DetailLine[] =>
		value === null ? [] : [{ part, name, value }];
	const of = (id: string) => sectionOf(sections, id);

	const goals = goalsOf(snapshot);
	const onCourse = goals.filter((g) => g.level === 'good').length;

	const strength = of('strength');
	const lifts = strength?.items.filter((i) => i.id.startsWith('progression:')) ?? [];
	const up = lifts.filter((i) => {
		const change = changeOf(i);
		return change !== undefined && wayOf(change) === 'up';
	});

	const exercises = of('effectiveness');
	const directives = exercises ? directivesFrom({ snapshot, running: null }, null, []) : null;
	const [keep, swap] = [directives?.keep.length ?? 0, directives?.rotate.length ?? 0];

	const endurance = of('endurance');
	const volume = of('volume');
	return [
		...line('sessions', 'Sessions', sessionsValue(snapshot.adherence)),
		...line(
			'goals',
			'Goals',
			of('goals') ? (goals.length ? `${onCourse} of ${goals.length} on course` : 'None set') : null
		),
		...line(
			'strength',
			'Strength',
			strength
				? lifts.length
					? `${up.length} of ${lifts.length} lifts up`
					: afterColon(strength.verdict.words)
				: null
		),
		...line('endurance', 'Running', endurance ? weeklyDistanceValue(endurance) : null),
		...line('fatigue', 'Fatigue', of('fatigue') ? BLOCK_FATIGUE[snapshot.fatigue.level] : null),
		...line('volume', 'Hard sets', volume ? hardSetsValue(volume) : null),
		...line(
			'effectiveness',
			'Exercises',
			exercises ? (swap === 0 ? `Keep all ${keep}` : `Keep ${keep}, swap ${swap}`) : null
		),
		...line(
			'adherence',
			'Easier week',
			of('adherence') ? DELOAD_NEED[snapshot.deloadNeed.verdict] : null
		)
	];
}

// ---- 8.1 and 9.3 to 9.6 What a block review's pages say -----------------------------------------

/** The block review's out-of-date line: no Refresh, as it has always been (8.1). */
export const BLOCK_STALE_WORDS =
	'You’ve logged training in this block since. It shows the block as it was then.';

/**
 * The Sessions page's statement for a block (9.3): the week's words with 'in {Base}' appended
 * ('23 of 24 sessions done in Base'); a block with nothing planned or done says so, since 'a week
 * off' is not a block's.
 */
export function blockSessionsStatement(counts: SessionCounts, name: string | null): string {
	const where = name?.trim() ? ` in ${name.trim()}` : '';
	if (counts.planned === 0 && counts.completed === 0) return `Nothing planned or done${where}`;
	return `${sessionsStatement(counts)}${where}`;
}

/** One goal as the block review sees it (9.5): its words, its figure and where it stands. */
export interface GoalRow {
	id: string;
	label: string;
	/** '127.5 kg · too soon': the first figure's words, then where it stands. */
	value: string;
	/** Behind: the page draws it in the row's strong weight. */
	behind: boolean;
}

export interface GoalsPage {
	statement: string;
	rows: GoalRow[];
	/** The first goal behind, in its verdict's words; with no goal, where to set one. */
	lead: string | null;
}

/** What a goal's verdict level says: good is on course, low and watch behind, the rest too soon. */
const goalState = (level: Finding['verdict']['level']) =>
	level === 'good' ? 'on course' : level === 'low' || level === 'watch' ? 'behind' : 'too soon';

/** One goal, whole: the findings the review made of it (cycle.ts makes one for each of its areas). */
interface Goal {
	/** The goal's id (`goals:{goal}:{area}` names a finding); a legacy review's one `goals` finding. */
	id: string;
	label: string;
	findings: Finding[];
	/** Behind in any area is behind; on course only when every area is; else too soon. */
	level: Finding['verdict']['level'];
}

/**
 * The goals a block review judged, each once however many areas it spans: a goal that spans
 * strength and running is one goal with two findings, not two goals (counts, the statement and the
 * rows say goals).
 */
function goalsOf(snapshot: Pick<CycleReviewSnapshot, 'brief'>): Goal[] {
	const byGoal = new Map<string, Finding[]>();
	for (const f of snapshot.brief.findings) {
		if (f.id !== 'goals' && !f.id.startsWith('goals:')) continue;
		const id = f.id.split(':')[1] ?? f.id;
		byGoal.set(id, [...(byGoal.get(id) ?? []), f]);
	}
	return [...byGoal].map(([id, findings]) => {
		const behind = findings.find((f) => goalState(f.verdict.level) === 'behind');
		const level = behind
			? behind.verdict.level
			: findings.every((f) => f.verdict.level === 'good')
				? 'good'
				: 'neutral';
		return { id, label: findings[0]!.label, findings, level };
	});
}

/** Goals, as the block review sees them (9.5): how many are on course, and a row for each. */
export function goalsPage(snapshot: Pick<CycleReviewSnapshot, 'brief'>): GoalsPage {
	const found = goalsOf(snapshot);
	if (found.length === 0)
		return {
			statement: 'No active goals',
			rows: [],
			lead: 'Set one in Profile to see its progress here'
		};
	const rows = found.map((g): GoalRow => {
		const state = goalState(g.level);
		// Each area's first figure, in the order the review made them.
		const figures = [...new Set(g.findings.flatMap((f) => f.figures[0]?.words ?? []))].join(', ');
		return {
			id: g.id,
			label: g.label,
			value: figures ? `${figures} · ${state}` : state,
			behind: state === 'behind'
		};
	});
	const on = found.filter((g) => g.level === 'good').length;
	const [n, m] = [on, found.length];
	let statement: string;
	if (m === 1) statement = n === 1 ? 'Your goal is on course' : 'Your goal is not on course yet';
	else if (n === m) statement = 'All your goals are on course';
	else if (n === 0) statement = 'None of your goals is on course yet';
	else statement = `${countWords(n, true)} of your ${countWords(m)} goals are on course`;
	const behind = found.find((g) => goalState(g.level) === 'behind');
	const words = behind?.findings.find((f) => goalState(f.verdict.level) === 'behind')?.verdict
		.words;
	return { statement, rows, lead: words ?? null };
}

/** What the Exercises page adds once the next block can still be changed: a swap is kept by a tap. */
export const KEEP_TAP = 'Tap it to keep it anyway';
export const KEEP_TAPS = 'Tap one to keep it anyway';

/** One exercise the block judged, and what happens to it next block (9.6). */
export interface ExerciseRow {
	id: string;
	name: string;
	/** 'Swap for cable curl', 'Swap it', 'Stays'. */
	value: string;
	swap: boolean;
}

export interface ExercisesPage {
	statement: string;
	/** The exercises to swap first, then the ones that stay. */
	rows: ExerciseRow[];
	/** Each swapped exercise's reason, in a sentence each; null with none swapped. */
	lead: string | null;
}

/**
 * Exercises to keep or swap (9.6), over every exercise the block judged with `directivesFrom`'s keep
 * and rotate. A swap names what takes the exercise's place when the next block's preview says
 * (`decisions`: the default preview's `exercise_rotated`, whose evidence names both), else 'Swap it'.
 * `nextName` is the next block's name, 'your next block' with none. `taps` says the swaps can be kept
 * by a tap (the next block is still to decide), which the lead adds.
 */
export function exercisesPage(
	snapshot: CycleReviewSnapshot,
	decisions: readonly Pick<DecisionPlan, 'kind' | 'evidence'>[],
	nextName: string | null,
	taps = false
): ExercisesPage | null {
	const judged = snapshot.brief.findings.filter((f) => f.id.startsWith('effectiveness:'));
	if (judged.length === 0) return null;
	const { rotate } = directivesFrom({ snapshot, running: null }, null, []);
	const reasons = new Map(rotate.map((r) => [r.exercise, r.reason]));
	const all = judged.map((f) => {
		const id = f.id.slice('effectiveness:'.length);
		return { id, name: f.label.replace(/ \(main lift\)$/, ''), swap: reasons.has(id) };
	});
	const replacement = (name: string) => {
		const found = decisions.find(
			(d) => d.kind === 'exercise_rotated' && String(d.evidence['previous']) === name
		);
		return found ? String(found.evidence['exercise']) : null;
	};
	const rows = [...all.filter((e) => e.swap), ...all.filter((e) => !e.swap)].map(
		(e): ExerciseRow => {
			const next = e.swap ? replacement(e.name) : null;
			return {
				id: e.id,
				name: e.name,
				swap: e.swap,
				value: !e.swap ? 'Stays' : next ? `Swap for ${inSentence(next)}` : 'Swap it'
			};
		}
	);
	const swapped = rows.filter((r) => r.swap);
	const kept = rows.length - swapped.length;
	const to = nextName?.trim() || 'your next block';
	let statement: string;
	if (swapped.length === 0)
		statement =
			kept === 1
				? `The lift stays for ${to}`
				: kept === 2
					? `Both lifts stay for ${to}`
					: `All ${countWords(kept)} lifts stay for ${to}`;
	else if (kept === 0) statement = `Every lift should change for ${to}`;
	else
		statement = `${countWords(kept, true)} ${kept === 1 ? 'lift stays' : 'lifts stay'} for ${to}. ${countWords(swapped.length, true)} should change`;
	const lead = swapped.length
		? [
				...swapped.map(
					(r) => `${r.name}: ${inSentence(reasons.get(r.id)!).replaceAll(': ', ', ')}`
				),
				...(taps ? [swapped.length === 1 ? KEEP_TAP : KEEP_TAPS] : [])
			].join('. ')
		: null;
	return { statement, rows, lead };
}

/**
 * Every page of a block review (9.2 to 9.6), in the detail's order: the detail ('Base'), then one per
 * detail line. Sessions, Goals and Exercises say what their own page does; the others, as a week's
 * section does. A legacy review has none.
 */
export function blockParts(
	review: BlockWords,
	pages: { goals: GoalsPage | null; exercises: ExercisesPage | null }
): PartWords[] {
	const lines = blockDetailLines(review);
	const { snapshot } = review;
	if (lines.length === 0 || snapshot === null) return [];
	const name = snapshot.block.name.trim();
	return [
		{ id: 'detail', title: partName('cycle', 'detail')!, statement: name, lead: null },
		...lines.map((line): PartWords => {
			const title = partName('cycle', line.part)!;
			if (line.part === 'sessions')
				return {
					id: line.part,
					title,
					statement: blockSessionsStatement(snapshot.adherence, name),
					lead: null
				};
			if (line.part === 'goals' && pages.goals)
				return { id: line.part, title, statement: pages.goals.statement, lead: pages.goals.lead };
			if (line.part === 'effectiveness' && pages.exercises)
				return {
					id: line.part,
					title,
					statement: pages.exercises.statement,
					lead: pages.exercises.lead
				};
			return sectionWords(review.sections, line, title);
		}),
		...nextPart(review.next)
	];
}

/**
 * What changes next block (9.7), a page while the next block is still to decide: its h2 is the
 * block's name ('Build', 'Your next block' with none) and its subline how long it is and when it
 * starts. Not a line of the detail: the review's own row opens it.
 */
function nextPart(next: BlockWords['next']): PartWords[] {
	if (next?.state !== 'open' || !next.plan) return [];
	const { name, subline } = next.plan;
	return [
		{
			id: 'next',
			title: partName('cycle', 'next', name)!,
			statement: name || 'Your next block',
			lead: subline
		}
	];
}

// ---- 3.4 and 4.8 The list's words ---------------------------------------------------------------

/** The part of a list item `toRead` and the words read. */
export type ListedReview = Pick<
	ReviewListItem,
	'kind' | 'id' | 'startsOn' | 'endsOn' | 'name' | 'programId' | 'blockLineage'
>;

const keyOf = (item: Pick<ReviewListItem, 'kind' | 'id' | 'startsOn'>) =>
	item.kind === 'cycle' ? `c-${item.id}` : `w-${item.startsOn}`;

/**
 * The review to read, which Progress's Reviews row calls 'One to read' (3.4), as its key, by the
 * prompt's own rules (review-prompt.server.ts, whose functions it calls): with a current program,
 * (1) the review of the newest planned block that has started and ended no more than SEE_REVIEW_DAYS
 * ago (`recentBlocks`), the current program's own; else (2) this week's review (written early), else
 * (3) last week's, each only for a week the plan covers (`coveredWeek`: never the week before week 1
 * or a bridge week). Null when none, or without a program. No read state is stored.
 */
export function toRead(
	items: readonly ListedReview[],
	today: IsoDate,
	program: PromptProgram | null
): string | null {
	if (program === null) return null;
	for (const block of recentBlocks(program, today)) {
		const review = items.find(
			(i) => i.kind === 'cycle' && i.programId === program.id && i.blockLineage === block.lineage
		);
		if (review) return keyOf(review);
	}
	const covered = coveredWeek(program);
	const thisWeek = mondayOf(today);
	for (const monday of [thisWeek, addDays(thisWeek, -7)]) {
		if (!covered(monday)) continue;
		const week = items.find((i) => i.kind === 'weekly' && i.startsOn === monday);
		if (week) return keyOf(week);
	}
	return null;
}

/** The subline under the list's title when no review is ready. */
export const LIST_SUBLINE_IDLE = 'Your weeks and blocks, newest first';

/** The subline: which review is ready to read, or what the list holds. */
export function listSubline(
	items: readonly ListedReview[],
	today: IsoDate,
	program: PromptProgram | null
): string {
	const key = toRead(items, today, program);
	const ready = key === null ? undefined : items.find((i) => keyOf(i) === key);
	if (!ready) return LIST_SUBLINE_IDLE;
	if (ready.kind === 'cycle') return `${ready.name?.trim() || 'Your block'} is ready to read`;
	return `${ready.startsOn === mondayOf(today) ? 'This' : 'Last'} week is ready to read`;
}

/**
 * The note under the list: this week's review comes on Sunday, or sooner (when `weekInProgress`: the
 * week has no review and is not due), and a block still running says when its review comes. Both are
 * joined by a full stop, with none at the end; null when neither applies.
 */
export function listNote(state: {
	weekInProgress: boolean;
	block: { name: string; endsOn: IsoDate } | null;
}): string | null {
	const parts = [
		...(state.weekInProgress
			? [
					'This week’s review will be ready on Sunday, or as soon as every session is done or skipped'
				]
			: []),
		...(state.block
			? [
					`${state.block.name}’s review comes when the block ends, on ${dayName(state.block.endsOn)} ${dayMonth(state.block.endsOn)}`
				]
			: [])
	];
	return parts.length ? parts.join('. ') : null;
}

/** No reviews yet: what the screen says, and when the first one comes. */
export const EMPTY_STATEMENT = 'No reviews yet';
export const EMPTY_LEAD =
	'I’ll write the first one on Sunday, or sooner if every session this week is done or skipped';

// ---- 10.1 A finished block, full screen once ----------------------------------------------------

/**
 * What the full screen says of a block whose review was just written: 'Base is finished. Your review
 * is ready', and 'Four weeks, 23 of 24 sessions. Here’s what it built, and what I’d change for Build'
 * ('for your next block' with no next name; without counts 'Four weeks of Base. Here’s what it
 * built…').
 */
export function readyWords(
	snapshot: Pick<CycleReviewSnapshot, 'block' | 'adherence' | 'next'> | null
): { statement: string; lead: string } {
	const name = snapshot?.block.name.trim() || null;
	const statement = `${name ?? 'Your block'} is finished. Your review is ready`;
	if (snapshot === null)
		return { statement, lead: 'Here’s what it built, and what I’d change next' };
	const weeks = weeksWords(snapshot.block.weeks, true);
	const { planned, completed } = snapshot.adherence;
	const built = `Here’s what it built, and what I’d change for ${snapshot.next?.name.trim() || 'your next block'}`;
	const counts =
		planned > 0
			? `${weeks}, ${countWords(completed)} of ${countWords(planned)} ${planned === 1 ? 'session' : 'sessions'}`
			: null;
	return { statement, lead: `${counts ?? `${weeks}${name ? ` of ${name}` : ''}`}. ${built}` };
}

// ---- 4.9 Document titles ------------------------------------------------------------------------

/** The list's title, for every state of the list. */
export const LIST_DOCUMENT_TITLE = `Reviews · ${APP}`;

/** A review's title, for every state of it: 'Week of 9 November · Reviews · Performance Coach'. */
export const reviewDocumentTitle = (title: string) => `${title} · Reviews · ${APP}`;

/** A part's title: 'Effort · Week of 9 November · Performance Coach'. A sheet changes no title. */
export const partDocumentTitle = (part: string, title: string) => `${part} · ${title} · ${APP}`;

const WEEKLY_PARTS: Record<string, string> = {
	detail: 'The week in detail',
	sessions: 'Sessions',
	trends: 'Trends',
	rpe: 'Effort',
	volume: 'Hard sets',
	running: 'Running',
	'muay-thai': 'Muay Thai',
	recovery: 'Recovery',
	conflicts: 'Clashes',
	prs: 'Records'
};

const BLOCK_PARTS: Record<string, string> = {
	detail: 'The block in detail',
	sessions: 'Sessions',
	goals: 'Goals',
	strength: 'Strength',
	endurance: 'Running',
	fatigue: 'Fatigue',
	volume: 'Hard sets',
	effectiveness: 'Exercises',
	adherence: 'Easier week'
};

/**
 * A part's name for its title, by its id in the URL (9.1); null for a part the review has not. The
 * block's `next` is 'What changes in Build' (`nextName`; 'your next block' with none).
 */
export function partName(
	kind: 'weekly' | 'cycle',
	part: string,
	nextName: string | null = null
): string | null {
	if (kind === 'cycle' && part === 'next')
		return `What changes in ${nextName?.trim() || 'your next block'}`;
	const names = kind === 'weekly' ? WEEKLY_PARTS : BLOCK_PARTS;
	return Object.hasOwn(names, part) ? names[part]! : null;
}
