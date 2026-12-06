/**
 * The words Progress is said in (spec v2/14: 3.7, 4.1, 7 and 8.3). Pure and server-only: every
 * sentence is wording over a verdict or a figure a service already returns. No function here
 * computes a metric; a number that nothing computes is left out of the sentence, not derived.
 *
 * Conventions: apostrophes are ’; a number and its unit are joined by a non-breaking space; a
 * sentence has no full stop at its end when it is one clause (the home statement).
 */
import {
	goodness,
	VERDICT_WORDS,
	type DisciplineVerdict,
	type EvidenceCall,
	type Verdict
} from '#lib/domain/analytics/overview.ts';
import { PERIODS, type Period } from '#lib/domain/analytics/period-names.ts';
import type { MetricArea, MetricId } from '#lib/domain/analytics/metrics.ts';
import type { TrendResult } from '#lib/domain/analytics/trend.ts';
import type { LoadGroup } from '#lib/domain/analytics/workload.ts';
import { weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { NBSP } from '#lib/domain/units.ts';
import { WEEKDAY_INFO } from '#lib/domain/weekdays.ts';
import {
	overWindow,
	verdictWords,
	type TileVerdict,
	type VerdictWindow
} from '#lib/ui/analytics/verdict-words.ts';
import { PERIOD_WORDS } from './params.ts';

export const MINUS = '−';

const MONTHS = [
	'January',
	'February',
	'March',
	'April',
	'May',
	'June',
	'July',
	'August',
	'September',
	'October',
	'November',
	'December'
];
const MONTHS_SHORT = [
	'Jan',
	'Feb',
	'Mar',
	'Apr',
	'May',
	'Jun',
	'Jul',
	'Aug',
	'Sep',
	'Oct',
	'Nov',
	'Dec'
];
const WORDS = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

const capitalise = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
const lowerFirst = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
const isCapital = (letter: string) =>
	letter !== '' && letter === letter.toUpperCase() && letter !== letter.toLowerCase();

// ---- Shared helpers (3.7) -----------------------------------------------------------------------

/** A lift or measure name mid-sentence: its first letter lowered unless its second is a capital. */
export function inSentence(name: string): string {
	return isCapital(name.charAt(1)) ? name : lowerFirst(name);
}

/** One to ten in words ('Four of your five'), digits from 11; capitalised at the start when asked. */
export function countWords(n: number, capital = false): string {
	const word = Number.isInteger(n) && n >= 1 && n <= WORDS.length ? WORDS[n - 1]! : String(n);
	return capital ? capitalise(word) : word;
}

/**
 * A delta as the change column shows it, without the unit the value column already carries:
 * '+6 km' → '+6', '−0.6 kg' → '−0.6'. Durations keep their hours: '+1 h 10 min' → '+1 h 10', '+45 min'
 * stays.
 */
export function bare(text: string): string {
	const unitless = text.replace(/[\s\u00a0]+(kg|lb|km|mi|m|AU|sets|runs|sessions|points|RPE)$/, '');
	return /(^|\s)h(\s|$)/.test(unitless) ? unitless.replace(/[\s\u00a0]+min$/, '') : unitless;
}

/** Hours and minutes in Paper's form: '45 min', '1 h', '8 h 20'. */
export function hoursWords(seconds: number): string {
	const minutes = Math.round(seconds / 60);
	const hours = Math.floor(minutes / 60);
	const rest = minutes % 60;
	if (hours === 0) return `${rest}${NBSP}min`;
	return rest === 0 ? `${hours}${NBSP}h` : `${hours}${NBSP}h ${rest}`;
}

/** A month's name: 'September', with the year ('September 2025') when the period spans two years. */
export function monthOf(day: IsoDate, withYear: boolean): string {
	const [year, month] = day.split('-');
	const name = MONTHS[Number(month) - 1]!;
	return withYear ? `${name} ${year}` : name;
}

/** A day's date in words: '16 November', or '12 Nov' when short. */
export function dayMonth(day: IsoDate, short = false): string {
	const [, month, date] = day.split('-');
	return `${Number(date)} ${(short ? MONTHS_SHORT : MONTHS)[Number(month) - 1]!}`;
}

/** A day with its weekday, as the timeline says it: 'Wed 4 Nov'. */
export function shortDay(day: IsoDate): string {
	return `${WEEKDAY_INFO[weekdayOf(day)].short} ${dayMonth(day, true)}`;
}

/** A weight with one decimal and its unit: '78.4 kg'. */
export function weightText(value: number, unit: string): string {
	return `${Number(value.toFixed(1)).toLocaleString('en-US', { maximumFractionDigits: 1 })}${NBSP}${unit}`;
}

/** A class count a week: '2', '1.5' (one decimal, '.0' dropped). */
export function perWeekText(n: number): string {
	return String(Math.round(n * 10) / 10);
}

/** Capitalised verdict words for a discipline: 'Improving', 'Holding steady', 'Not enough data yet'. */
export function verdictTitle(verdict: Verdict): string {
	return capitalise(VERDICT_WORDS[verdict]);
}

/** A trend as a tile says it (the same reduction load.ts makes, for the verdict words). */
export function tileVerdictOf(result: TrendResult, unit = 'weeks'): TileVerdict {
	switch (result.verdict) {
		case 'real_trend':
			return { verdict: 'real_trend', direction: result.direction, good: result.good };
		case 'normal_variation':
			return { verdict: 'normal_variation' };
		case 'insufficient_data':
			// required is the total a verdict needs; needs is only what is still missing (trend.ts).
			return {
				verdict: 'insufficient_data',
				have: result.n,
				need: result.required.points,
				unit
			};
	}
}

/** A measure's verdict words in a How row: 'Real improvement', 'Not enough data yet · 2 of 6 weeks'. */
export const measureWords = (result: TrendResult, window?: VerdictWindow): string =>
	verdictWords(tileVerdictOf(result), window);

/** A discipline's name on a card and a row: Training is the general area. */
export const AREA_TITLE: Readonly<Record<MetricArea, string>> = {
	strength: 'Strength',
	running: 'Running',
	general: 'Training',
	recovery: 'Recovery'
};

/** A discipline group's name in a legend and a table twin (Paper's "Lifting" is not a group). */
export const LOAD_LABEL: Readonly<Record<LoadGroup, string>> = {
	strength: 'Strength',
	hypertrophy: 'Hypertrophy',
	conditioning: 'Conditioning',
	combat: 'Muay Thai',
	running: 'Running'
};

/** The measures whose names are training jargon, each in a few plain words under its name. */
export const MEASURE_HINT: Partial<Record<MetricId, string>> = {
	srpe_load: 'Minutes × how hard each session felt, added up',
	muay_thai_load: 'Minutes × how hard each class felt, added up',
	monotony: 'How alike your days are; lower means more varied',
	strain: 'Load × monotony; high when a big week has no easy days'
};

/**
 * A chart slot's tick and label, as the charts name them: '5 Oct' and 'Week of 5 Oct', or 'Oct'
 * and 'Oct 2026' by month. `inProgress` marks the week in progress ('so far').
 */
export function slotWords(
	at: IsoDate,
	bucket: 'week' | 'month',
	inProgress: boolean
): { tick: string; label: string; inProgress?: true } {
	const [year, month, day] = at.split('-');
	const name = MONTHS_SHORT[Number(month) - 1]!;
	const [tick, label] =
		bucket === 'month'
			? [name, `${name} ${year}`]
			: [`${Number(day)} ${name}`, `Week of ${Number(day)} ${name}`];
	return { tick, label, ...(inProgress ? { inProgress: true as const } : {}) };
}

// ---- The change column (3.7) --------------------------------------------------------------------

/** A figure's change as a number and as its formatted text, unsigned: 6 and '6 km'. */
export interface Delta {
	value: number;
	text: string;
}

/**
 * The verdict as one word for the change column: 'up' or 'down' for a real trend that is better or
 * worse, 'rising' or 'falling' for a metric with no better way, `flat` for normal variation
 * ('level' for a lift or a pace, 'steady' otherwise), 'too soon' for not enough data.
 */
export function trendWord(trend: TrendResult, flat: 'level' | 'steady'): string {
	switch (trend.verdict) {
		case 'real_trend':
			if (trend.good === null) return trend.direction === 'up' ? 'rising' : 'falling';
			return trend.good ? 'up' : 'down';
		case 'normal_variation':
			return flat;
		case 'insufficient_data':
			return 'too soon';
	}
}

/** Whether a delta shows as something: it is not zero, and its text does not round to nothing. */
const shows = (delta: Delta) => delta.value !== 0 && /[1-9]/.test(delta.text);

/**
 * The change column: the signed delta (bare) when there is a comparison that shows, else the
 * verdict as one word (trendWord), else null when there is no verdict either.
 */
export function changeWords(input: {
	delta: Delta | null;
	trend: TrendResult | null;
	flat: 'level' | 'steady';
}): string | null {
	const { delta, trend, flat } = input;
	if (delta && shows(delta)) return `${delta.value > 0 ? '+' : MINUS}${bare(delta.text)}`;
	return trend ? trendWord(trend, flat) : null;
}

/** The change as an accessible name says it: 'up 6 km', 'down 0.6 kg', else the verdict word. */
export function spokenChange(input: {
	delta: Delta | null;
	trend: TrendResult | null;
	flat: 'level' | 'steady';
}): string | null {
	const { delta, trend, flat } = input;
	if (delta && shows(delta)) return `${delta.value > 0 ? 'up' : 'down'} ${delta.text}`;
	return trend ? trendWord(trend, flat) : null;
}

/** The change column of a discipline's verdict: 'up', 'steady', 'mixed', 'down', 'too soon'. */
export function verdictChange(verdict: Verdict): string {
	const words: Record<Verdict, string> = {
		improving: 'up',
		holding: 'steady',
		mixed: 'mixed',
		declining: 'down',
		not_enough_data: 'too soon'
	};
	return words[verdict];
}

// ---- The home statement (4.1) -------------------------------------------------------------------

/**
 * The lead clause for a lift: its trend's finding, with the change or the level from the chart.
 * `delta` is the change the chart's ends show (the displayed last less first, signed, formatted
 * unsigned: '7.5 kg'), or null when the sentence must not give a number. It is said only when it
 * shows and its sign is the trend's direction: a rise is said as 'up' with no number when the
 * displayed ends fall. `last` is the last complete point, formatted ('102.5 kg'). `window` is the
 * weeks the verdict reads when they are not the period's: then it is said ('is up over the last 12
 * weeks') and no change is, since the change is the period's and the verdict is not.
 */
export function liftLead(
	name: string,
	trend: TrendResult,
	figures: { delta: Delta | null; last: string },
	window?: VerdictWindow
): string {
	const lift = `your ${inSentence(name)}`;
	switch (trend.verdict) {
		case 'real_trend': {
			const { delta } = figures;
			const over = overWindow(window);
			const said =
				!over &&
				delta !== null &&
				shows(delta) &&
				Math.sign(delta.value) === (trend.direction === 'up' ? 1 : -1)
					? ` ${delta.text}`
					: '';
			if (trend.good === null)
				return `Your ${inSentence(name)} is ${trend.direction === 'up' ? 'rising' : 'falling'}${over}${said}`;
			return `Your ${inSentence(name)} is ${trend.good ? 'up' : 'down'}${over}${said}`;
		}
		case 'normal_variation':
			return `Your ${inSentence(name)} is holding at ${figures.last}${overWindow(window)}`;
		case 'insufficient_data': {
			const more = trend.needs.points;
			return more > 0
				? `${countWords(more, true)} more ${more === 1 ? 'week' : 'weeks'} and ${lift} has a trend`
				: `Not enough data yet for ${lift}`;
		}
	}
}

/**
 * The lead clause for a weekly figure read as a week's amount ('run', 'train'): 'You run 24 km a
 * week now, more than before', 'You run a steady 24 km a week', 'You run 24 km a week so far'. A
 * `window` the trend reads other weeks than the period's is said after 'before': 'more than
 * before, over the last 12 weeks'.
 */
export function weeklyLead(
	verb: 'run' | 'train',
	trend: TrendResult,
	shown: string,
	window?: VerdictWindow
): string {
	switch (trend.verdict) {
		case 'real_trend': {
			const more = trend.good === false || (trend.good === null && trend.direction === 'down');
			const over = overWindow(window);
			return `You ${verb} ${shown} a week now, ${more ? 'less' : 'more'} than before${over ? `,${over}` : ''}`;
		}
		case 'normal_variation':
			return `You ${verb} a steady ${shown} a week${overWindow(window)}`;
		case 'insufficient_data':
			return `You ${verb} ${shown} a week so far`;
	}
}

/**
 * The consistency clause: 'and you haven’t missed a session' (a skip is on purpose, not missed),
 * 'and you’re on plan', 'and a few sessions were missed', or 'but 6 sessions were missed'. Empty
 * when nothing was due in the period.
 */
export function consistencyClause(total: {
	completed: number;
	skipped: number;
	missed: number;
	pct: number | null;
}): string {
	const due = total.completed + total.skipped + total.missed;
	if (due === 0) return '';
	if (total.missed === 0) return ', and you haven’t missed a session';
	const level = goodness('adherence', total.pct)?.level ?? 'low';
	if (level === 'good') return ', and you’re on plan';
	if (level === 'watch') return ', and a few sessions were missed';
	return `, but ${total.missed} ${total.missed === 1 ? 'session was' : 'sessions were'} missed`;
}

/**
 * The home sentence: the lead clause, then the consistency clause. Without a lead it is the
 * consistency clause on its own, capitalised; without either, '' (the caller shows a state).
 */
export function joinStatement(lead: string | null, consistency: string): string {
	if (lead !== null) return `${lead}${consistency}`;
	return capitalise(consistency.replace(/^, (and|but) /, ''));
}

// ---- Chart ends (4.2) ---------------------------------------------------------------------------

/** A lift's ends: '95 kg in September' and '102.5 kg now'. */
export function liftEnds(
	first: { text: string; at: IsoDate },
	last: string,
	withYear: boolean
): { from: string; to: string } {
	return { from: `${first.text} in ${monthOf(first.at, withYear)}`, to: `${last} now` };
}

/**
 * A weekly figure's ends: '18 km a week in September' and '24 km last week' by week; '18 km in
 * September' and '24 km last month' by month.
 */
export function weeklyEnds(
	bucket: 'week' | 'month',
	first: { text: string; at: IsoDate },
	last: string,
	withYear: boolean
): { from: string; to: string } {
	const month = monthOf(first.at, withYear);
	return bucket === 'week'
		? { from: `${first.text} a week in ${month}`, to: `${last} last week` }
		: { from: `${first.text} in ${month}`, to: `${last} last month` };
}

/** A recent row's name: 'Week of 16 November', 'Month of November'. */
export function recentName(bucket: 'week' | 'month', at: IsoDate): string {
	return bucket === 'week' ? `Week of ${dayMonth(at)}` : `Month of ${monthOf(at, false)}`;
}

// ---- The home's rows (4.3) ----------------------------------------------------------------------

/**
 * The Strength row's value, change and accessible name, from the strength verdict. With no lift
 * to judge in the window (`lifts` 0) it says so, and gives no change word: there is no verdict
 * coming for the row to promise. The change word is the verdict's, so the name says the verdict's
 * `window` when it is not the period's, as the change word's verdict reads those weeks. `lifted` is
 * whether the period had lifting (its tonnage above 0).
 */
export function strengthWords(
	verdict: DisciplineVerdict,
	lifts: number,
	window?: VerdictWindow,
	lifted = false
): { value: string; change: string | null; label: string } {
	if (lifts === 0)
		// Lifting in the period with no lift that has an estimated max yet: the value says there is no
		// max yet, not that nothing was lifted. With no lifting in the period it says just that, since
		// an owner with maxes from before the period has them still.
		return lifted
			? {
					value: 'No max yet',
					change: null,
					label: 'Strength, no estimated max yet in these weeks'
				}
			: { value: 'None in these weeks', change: null, label: 'Strength, none in these weeks' };
	const { better, worse, judged } = verdict.counts;
	const plural = (n: number) => (n === 1 ? 'main lift' : 'main lifts');
	const change = verdictChange(verdict.verdict);
	const over = overWindow(window);
	switch (verdict.verdict) {
		case 'improving':
			return {
				value: `${better} of ${judged}`,
				change,
				label: `Strength, ${better} of ${judged} ${plural(judged)} up${over}`
			};
		case 'mixed':
			return {
				value: `${better} of ${judged}`,
				change,
				label: `Strength, ${better} of ${judged} ${plural(judged)} up, ${worse} down${over}`
			};
		case 'holding':
			return {
				value: `${judged} ${judged === 1 ? 'lift' : 'lifts'}`,
				change,
				label: `Strength, ${judged} ${plural(judged)} steady${over}`
			};
		case 'declining':
			return {
				value: `${worse} of ${judged}`,
				change,
				label: `Strength, ${worse} of ${judged} ${plural(judged)} down${over}`
			};
		case 'not_enough_data':
			return {
				value: `${lifts} ${lifts === 1 ? 'lift' : 'lifts'}`,
				change,
				label: `Strength, ${lifts} ${lifts === 1 ? 'lift' : 'lifts'}, too soon${over && ' for a trend'}${over}`
			};
	}
}

// ---- Strength (6.1) -----------------------------------------------------------------------------

/**
 * A key lift as the Strength sentence reads it, in the service's key-lift order: its name, its call
 * in the strength verdict (disciplineVerdict's), its trend, and for the one-lift forms its chart's
 * change and last estimate (liftLead's figures).
 */
export interface LiftCall {
	name: string;
	call: EvidenceCall;
	trend: TrendResult;
	figures: { delta: Delta | null; last: string };
}

const JUDGED: readonly EvidenceCall[] = ['better', 'worse', 'steady'];

/** 'One of your five main lifts is up', 'Four of your five main lifts are up'. */
const someOf = (k: number, n: number) =>
	`${countWords(k, true)} of your ${countWords(n)} main lifts ${k === 1 ? 'is' : 'are'} up`;

/** 'and the rest are holding', or with one other 'and the other is holding'. */
const restHolding = (rest: number) =>
	rest === 1 ? 'and the other is holding' : 'and the rest are holding';

/**
 * The Strength view's sentence from the strength verdict over the key lifts (6.1): 'Your back squat
 * is up 7.5 kg' (one lift judged), 'All five of your main lifts are up', 'Four of your five main
 * lifts are up. The overhead press has stalled', 'Your main lifts are holding steady', 'Three of
 * your five main lifts are up, but the deadlift is down', 'All four of your main lifts are down',
 * or for not enough data the lift nearest its trend: 'Two more weeks and your split squat has a
 * trend'. `lifts` is in the service's order, so 'the first' steady or worse lift is the first key
 * lift. Without a key lift it says there is no estimated max yet.
 */
export function strengthStatement(
	verdict: Verdict,
	lifts: readonly LiftCall[],
	window?: VerdictWindow
): string {
	const judged = lifts.filter((lift) => JUDGED.includes(lift.call));
	const better = judged.filter((lift) => lift.call === 'better');
	const worse = judged.filter((lift) => lift.call === 'worse');
	const steady = judged.filter((lift) => lift.call === 'steady');
	const n = judged.length;
	const one = judged.length === 1 ? judged[0]! : null;
	const lead = (lift: LiftCall) => liftLead(lift.name, lift.trend, lift.figures, window);
	const all = (way: 'up' | 'down') =>
		n === 2
			? `Both your main lifts are ${way}`
			: `All ${countWords(n)} of your main lifts are ${way}`;
	switch (verdict) {
		case 'improving':
			if (one) return lead(one);
			if (better.length === n) return all('up');
			return `${someOf(better.length, n)}. The ${inSentence(steady[0]!.name)} has stalled`;
		case 'holding':
			if (one) return lead(one);
			if (better.length > 0)
				return `${someOf(better.length, n)}, ${restHolding(n - better.length)}`;
			return 'Your main lifts are holding steady';
		case 'mixed': {
			// The first lift that is down by name; more than one, by their count.
			const down = worse.length === 1 ? `the ${inSentence(worse[0]!.name)} is down` : null;
			if (better.length > 0)
				return `${someOf(better.length, n)}, but ${down ?? `${countWords(worse.length)} are down`}`;
			return down
				? `${capitalise(down)}, ${restHolding(steady.length)}`
				: `${countWords(worse.length, true)} of your ${countWords(n)} main lifts are down, ${restHolding(steady.length)}`;
		}
		case 'declining':
			if (one) return lead(one);
			return all('down');
		case 'not_enough_data': {
			// The lift nearest its trend: the fewest points still missing, the first on a tie.
			const waiting = lifts.flatMap((lift) =>
				lift.trend.verdict === 'insufficient_data'
					? [{ lift, missing: lift.trend.needs.points }]
					: []
			);
			const nearest = waiting.reduce<(typeof waiting)[number] | null>(
				(best, item) => (best === null || item.missing < best.missing ? item : best),
				null
			);
			if (nearest) return lead(nearest.lift);
			return lifts.length === 0
				? 'Your lifts have no estimated max yet'
				: 'Your main lifts have no trend yet';
		}
	}
}

/**
 * Muscle groups' answer (6.1): 'Chest is low' (one group below its range), '3 groups are low',
 * 'Glutes is high' (none low, one above), '2 groups are high', 'On target', or 'No ranges yet'
 * when no group of the week has a range.
 */
export function groupsAnswer(
	groups: readonly { name: string; status: 'below' | 'within' | 'above' | 'no_target' }[]
): string {
	const judged = groups.filter((g) => g.status !== 'no_target');
	if (judged.length === 0) return 'No ranges yet';
	const low = judged.filter((g) => g.status === 'below');
	const high = judged.filter((g) => g.status === 'above');
	if (low.length === 1) return `${low[0]!.name} is low`;
	if (low.length > 1) return `${low.length} groups are low`;
	if (high.length === 1) return `${high[0]!.name} is high`;
	if (high.length > 1) return `${high.length} groups are high`;
	return 'On target';
}

/** Weekly volume's answer (6.1): the hard-sets figure as 'hard sets', '58 hard sets'; null without one. */
export function hardSetsAnswer(value: string | null): string | null {
	return value === null ? null : `${bare(value)} hard sets`;
}

/**
 * New records' answer (6.1): '9 in 12 weeks' over the period's weeks, '9 in all' for All, and
 * 'None in 12 weeks' or 'None yet' when there are none.
 */
export function recordsAnswer(total: number, period: Period, weeks: number | null): string {
	const count = total === 0 ? 'None' : String(total);
	if (period === 'all') return total === 0 ? 'None yet' : `${count} in all`;
	return weeks === null ? `${count} this week` : `${count} in ${weeks} weeks`;
}

// ---- Running (6.2) ------------------------------------------------------------------------------

/**
 * The Running view's sentence (6.2): the distance clause (weeklyLead's: 'You run 24 km a week now,
 * more than before'), then the first pace with a real trend, 'and your easy pace is quicker' or
 * 'but your easy pace is slower'; no pace clause when none has one.
 */
export function runningStatement(
	distance: { trend: TrendResult; shown: string },
	pace: { name: string; better: boolean } | null,
	window?: VerdictWindow
): string {
	const lead = weeklyLead('run', distance.trend, distance.shown, window);
	if (!pace) return lead;
	const name = inSentence(pace.name);
	return pace.better
		? `${lead}, and your ${name} is quicker`
		: `${lead}, but your ${name} is slower`;
}

/**
 * A pace with its unit written out (D22): '5:58 /km' → '5:58 per km', '/mi' → 'per mile'. The time
 * keeps its non-breaking space to 'per'; 'per mile' may wrap in the 110 px value column.
 */
export function paceWords(text: string): string {
	return text.replace(/\/km$/, 'per km').replace(/\/mi$/, 'per mile');
}

/** Seconds in words: '1 second', '12 seconds', '1 minute 5 seconds'. */
function secondsWords(seconds: number): string {
	const m = Math.floor(seconds / 60);
	const s = seconds % 60;
	const sec = `${s} ${s === 1 ? 'second' : 'seconds'}`;
	if (m === 0) return sec;
	const min = `${m} ${m === 1 ? 'minute' : 'minutes'}`;
	return s === 0 ? min : `${min} ${sec}`;
}

/**
 * A pace row's change (6.2): the signed difference as m:ss, '−0:12' (quicker) or '+0:08' (slower),
 * when there is a comparison and it is a second or more, spoken '12 seconds quicker'; otherwise
 * the verdict's word, 'level' or 'too soon' ('up' or 'down' for a real trend); null with neither.
 * `seconds` is the change per km or mile, in the owner's unit, positive when slower.
 */
export function paceChange(
	seconds: number | null,
	trend: TrendResult | null
): { change: string | null; spoken: string | null } {
	const whole = seconds === null ? 0 : Math.round(Math.abs(seconds));
	if (seconds !== null && whole >= 1) {
		const slower = seconds > 0;
		const mss = `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
		return {
			change: `${slower ? '+' : MINUS}${mss}`,
			spoken: `${secondsWords(whole)} ${slower ? 'slower' : 'quicker'}`
		};
	}
	const word = trend ? trendWord(trend, 'level') : null;
	return { change: word, spoken: word };
}

/** Best efforts and races' answer (6.2): the newest, '10K in 48:12', or 'None in these weeks'. */
export function effortAnswer(newest: { label: string; time: string } | null): string {
	return newest ? `${newest.label} in ${newest.time}` : 'None in these weeks';
}

/**
 * Heart rate's answer (6.2): the easy runs' average, '146 bpm'; without one, the first run type's
 * that has one, named ('146 bpm, long run'); 'Not tracked' when no run carries a heart rate, and
 * null while the runs that do are too few for an average.
 */
export function heartRateAnswer(
	tracked: boolean,
	averages: readonly { type: string; easy: boolean; bpm: string | null }[]
): string | null {
	if (!tracked) return 'Not tracked';
	const easy = averages.find((a) => a.easy && a.bpm !== null);
	if (easy) return easy.bpm;
	const first = averages.find((a) => a.bpm !== null);
	return first ? `${first.bpm}, ${inSentence(first.type)}` : null;
}

/** The Recovery row's value: 'Better', 'Steady', 'Mixed', 'Worse' or 'Too soon'. */
export function recoveryWord(verdict: Verdict): string {
	const words: Record<Verdict, string> = {
		improving: 'Better',
		holding: 'Steady',
		mixed: 'Mixed',
		declining: 'Worse',
		not_enough_data: 'Too soon'
	};
	return words[verdict];
}

/** The subline on desktop (8.3): 'Strength has slipped', 'Strength and running have slipped'. */
export function homeSubline(verdicts: readonly { area: MetricArea; verdict: Verdict }[]): string {
	const NAME: Record<MetricArea, string> = {
		strength: 'Strength',
		running: 'Running',
		general: 'Training',
		recovery: 'Recovery'
	};
	const declining = verdicts.filter((v) => v.verdict === 'declining').map((v) => NAME[v.area]);
	if (declining.length > 0) {
		const [first = '', ...rest] = declining;
		const names = [first, ...rest.map(lowerFirst)];
		const list =
			names.length === 1 ? first : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
		return `${list} ${declining.length === 1 ? 'has' : 'have'} slipped`;
	}
	if (verdicts.every((v) => v.verdict === 'not_enough_data')) return 'Too soon to tell';
	return 'Nothing has slipped';
}

// ---- States (7) and the period's words (10.4) ---------------------------------------------------

/** The home's states S1, S2 and S5 (S3 names the period; see emptyPeriodStatement). */
export const HOME_STATE = {
	new: {
		statement: 'Nothing to read yet',
		lead: 'Finish your first week and I’ll tell you here what is moving and what is not.'
	},
	firstWeek: {
		statement: 'Your first week is under way',
		lead: 'Trends count full weeks, so they start after Sunday. Here is the week so far.'
	},
	failed: {
		statement: 'Your progress didn’t load',
		lead: 'Your training is safe. Try again in a moment.'
	}
} as const;

/**
 * A view's own states (7, 10.4): nothing ever ('No lifting yet' with what to log), and its first
 * week, whose lead is the home's.
 */
export const VIEW_STATE = {
	strength: {
		new: {
			statement: 'No lifting yet',
			lead: 'Log a strength session and your lifts show here.'
		},
		firstWeek: 'Your first week of lifting is under way',
		/** S3: 'No lifting in the last 4 weeks'. */
		none: 'No lifting'
	},
	running: {
		new: { statement: 'No runs yet', lead: 'Log a run and your distance and pace show here.' },
		firstWeek: 'Your first week of running is under way',
		none: 'No runs'
	}
} as const;

/** S3 on a view, said of itself: 'No runs in the last 12 weeks'. */
export const viewEmptyPeriod = (none: string, period: Period) =>
	`${none} in ${periodInSentence(period)}`;

/** The period's line in a sentence: 'the last 4 weeks', 'everything'. */
function periodInSentence(period: Period): string {
	return period === 'all' ? 'everything' : `the ${lowerFirst(PERIOD_WORDS[period].line)}`;
}

/** S3's statement: 'Nothing logged in the last 4 weeks'. */
export const emptyPeriodStatement = (period: Period) =>
	period === 'all' ? 'Nothing logged yet' : `Nothing logged in ${periodInSentence(period)}`;

/** The offline period line: 'Offline. Showing the last 12 weeks as loaded'. */
export const offlineLine = (period: Period) =>
	`Offline. Showing ${periodInSentence(period)} as loaded`;

/** The next longer period, or null at 'all'. */
export function longerPeriod(period: Period): Period | null {
	const next = PERIODS[PERIODS.indexOf(period) + 1];
	return next ?? null;
}

/** S3's link to the next longer period: 'Look back over 12 weeks', 'Look back over everything'. */
export function lookBackLabel(next: Period): string {
	return next === 'all'
		? 'Look back over everything'
		: `Look back over ${inSentence(PERIOD_WORDS[next].sheet)}`;
}
