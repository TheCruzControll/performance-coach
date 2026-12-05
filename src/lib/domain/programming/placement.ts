/**
 * Every session on its day and time of day (PRD §2, §5), by the concurrent-training rules
 * (./interference.ts), the day rule (./demand.ts) and goal priority. Each planned week:
 * - The commitments stay on their weekdays. The other sessions take their days in
 *   PLACEMENT.order: the long run, hard Muay Thai, heavy lower-body days, other strength, the
 *   quality run, easy runs, then other Muay Thai and custom sessions, and mobility last.
 * - The day rule: one session on each free day, on at most the week's free days, and a second
 *   session on a commitment day holding one only for the allocation's doubles.
 * - Each session takes the day that breaks the fewest 'avoid' rules, then for the long run a free
 *   weekend day, then the fewest 'prefer' rules, then a free day before a second place on a
 *   commitment day, for the long run and hard Muay Thai a day after one heavy lower body could not
 *   take anyway, a hard session away from other hard days, and then the day the stage before gave
 *   it. Strength is judged as its hardest week makes it (PLACEMENT.planStrengthAs), so a session
 *   keeps its day all block. In a week with a fight, generated Muay Thai takes a day before it.
 * - A fight's day holds no generated session (the fight camp's FIGHT_DAY, with or without a camp):
 *   no session is offered it, so each takes another day of its week. In a week holding a fight, a
 *   session left with no day it can take (none at all, or each breaking an 'avoid' rule its goal
 *   does not outrank) takes one from a lower-priority goal's session, the lowest first, which is
 *   placed again or left out; and every session left out tries again, the highest-priority first,
 *   once the rest are placed. Why each is still left out is read from the week as it ends, those
 *   ranked below it giving way first: every day left to it breaks an 'avoid' rule its goal does
 *   not outrank (placement.every_day_clashes, naming the best day's); the days left hold no more
 *   sessions (placement.no_room, with what they hold); or it is Muay Thai and no day before the
 *   fight is left (placement.no_room). A clash or a lack of room is fight_camp.fight_day instead
 *   when the fight's day, were it offered, is one the session would take, the highest-priority
 *   such session taking it. Should a day it could take be left once those below it give way,
 *   placement's own miss, the reason is read from the week as it stands, and the plan is still
 *   made. Any other week is placed as before the rule, each reason said as its session leaves.
 *   The owner's own sessions are never placed here: one added or moved there stays.
 * - A week whose targets carry a strength limit (a fight week: the fight camp's STRENGTH, none in
 *   the last days before the fight) holds at most its sessions of generated strength, each on a
 *   day on or before its last day: one that fits moves there, and the rest are left out, with a
 *   session_dropped decision under fight_camp.strength. Every planner that places a week's
 *   sessions runs this stage, so the first build, a re-plan and the next block all honour it.
 * - Times of day from the preferred times: a commitment keeps its own, and a session added beside
 *   it takes the first preferred time left, the other slot. A day's sessions are ordered by their
 *   times; each week's end in date order.
 * - A session every day of which breaks an 'avoid' rule keeps the best day on which its goal
 *   ranks above every session it clashes with; with no such day it is dropped, with a
 *   session_dropped decision. A week with more sessions than its days hold (a part week 1)
 *   drops its lowest-priority sessions, a fight's day counted as the days it would hold. A final
 *   checkWeek, at the sessions' real demands, allows no 'avoid' but one kept by priority, and
 *   gives each a priority_tradeoff decision.
 * - A session ruled off a day it prefers gets an interference_resolved decision, or a
 *   priority_tradeoff when a higher-priority goal's session holds the day it clashes with.
 * Decisions alike across weeks are one decision citing each session, and every decision's refs
 * follow the sessions to their new places.
 *
 * Pure: no clock, no randomness, no I/O.
 */
import { addDays, weekdayOf } from '../calendar.ts';
import type { IsoDate } from '../calendar.ts';
import { TIME_OF_DAY_LABEL, TIMES_OF_DAY, WEEKDAY_INFO } from '../profile/catalog.ts';
import type { TimeOfDay, Weekday } from '../profile/catalog.ts';
import type { BlockPlan, PlanPath, SessionPlan, WeekPlan, WeekTargets } from '../training/types.ts';
import { SESSION_INTENSITIES } from '../training/vocabulary.ts';
import type { DecisionKind, SessionIntensity } from '../training/vocabulary.ts';
import { inWords, sessionPath } from './commitments.ts';
import type { DecisionLog, FactsFor } from './decisions.ts';
import { clip, commitmentStream } from './demand.ts';
import type { WeekDemand } from './demand.ts';
import type { ProgrammingInput } from './input.ts';
import { checkWeek, demandOf } from './interference.ts';
import { doubleTime } from './rules/days.ts';
import { STRENGTH } from './rules/fight-camp.ts';
import type { Violation } from './interference.ts';
import { fightFrom, fightsIn } from './other.ts';
import { compareText } from './random.ts';
import { openDates } from './running.ts';
import type { GenerateOptions } from './stage.ts';

/** Placement's judgement calls, as data (m3-plan: M7 extends the interference engine). */
export const PLACEMENT = {
	/** The order sessions take their days in, once the commitments are on theirs. */
	order: [
		'long_run',
		'hard_combat',
		'heavy_lower',
		'strength',
		'quality_run',
		'easy_run',
		'other',
		'mobility'
	],
	/** The long run's days, best first: the weekend has the time for it. */
	longRunDays: ['sat', 'sun'] as readonly Weekday[],
	/**
	 * Strength is placed as if at least this hard, as its building weeks are, so a lighter week
	 * (the baseline, the deload) keeps the block's days instead of a layout of its own.
	 */
	planStrengthAs: 'hard' as SessionIntensity
} as const;

type Role = (typeof PLACEMENT.order)[number];

/**
 * Why a strength session its week's limit (WeekTargets.strengthLimit) leaves no day for is left
 * out: the fight camp's STRENGTH rule, whose sessions are those that fit before the fight's last
 * days (periodisation/fight-camp.ts), so one that does not fit is never moved past them. The days
 * before them have no room for it, or each breaks an 'avoid' rule its goal does not outrank, the
 * best day's named as an example: another day can break another rule.
 */
const STRENGTH_LEFT_OUT = {
	clear: `strength stays out of the fight’s last ${STRENGTH.noneInLastDays} days`,
	noRoom: 'the days before them have room for no more',
	clashes: (rule: string) => `every day before them breaks a rule, such as ${rule}`
} as const;

/**
 * Why a session is left out for the fight's day, kept free (the fight camp's FIGHT_DAY, the rule
 * fight_camp.fight_day): the day is one it would have taken, and the days left hold no more
 * sessions, those ranked below it giving way first, or each one left to it breaks an 'avoid' rule
 * its goal does not outrank.
 */
const FIGHT_DAY_LEFT_OUT = {
	key: 'fight_camp.fight_day',
	clear: 'the fight’s day is kept free',
	room: (sessions: string) => `so the days left hold ${sessions} besides your commitments`,
	clashes: (rule: string) => `every other day left breaks a rule, such as ${rule}`
} as const;

/** A decision names at most this many plan paths (programPlanSchema). */
const MAX_REFS = 50;

interface Item {
	session: SessionPlan;
	/** Its place in the week as it came: decisions cite it there until refs are retargeted. */
	index: number;
	fixed: boolean;
	/** Its place in PLACEMENT.order; -1 for a commitment. */
	role: number;
	/** Its goal's place in the priority order, 0 the top; past every goal when none trains it. */
	rank: number;
	goal: string | null;
	/** A second session on a commitment day. */
	double: boolean;
	/** Kept on a day that breaks an 'avoid' rule, its goal ranking above each it clashes with. */
	breach: boolean;
}

interface Clash {
	violation: Violation<SessionPlan>;
	/** The sessions it names besides the one being placed. */
	others: Item[];
}

interface Candidate {
	date: IsoDate;
	/** The week with the session on this day, every day's times and order set. */
	week: Item[];
	clashes: Clash[];
	avoid: number;
	/**
	 * The long run's place in PLACEMENT.longRunDays on a free day, past them on any other; 0 for
	 * any other session. It outranks the 'prefer' rules: the weekend has the time a long run needs.
	 */
	weekend: number;
	prefer: number;
	/** The session's own preferences, the first deciding: lower is better. */
	prefers: number[];
}

interface Week {
	input: ProgrammingInput;
	demand: WeekDemand;
	/** The dates a generated session may go on. */
	open: IsoDate[];
	/** The week's first fight: its generated Muay Thai goes on a day before it. */
	fight: IsoDate | null;
	/** The days of the week's fights: no generated session goes on one (FIGHT_DAY). */
	fights: readonly IsoDate[];
	/** The week's strength limit (WeekTargets.strengthLimit); null when nothing limits it. */
	strength: NonNullable<WeekTargets['strengthLimit']> | null;
	path: (index: number) => PlanPath;
	weekPath: PlanPath;
	note: Note;
}

type Note = <K extends DecisionKind>(
	kind: K,
	key: string,
	ref: PlanPath,
	facts: FactsFor<K>
) => void;

// ---- Sessions as placement sees them --------------------------------------------------------

const PLAN_AS = SESSION_INTENSITIES.indexOf(PLACEMENT.planStrengthAs);

/** A generated strength session at its block's hardest, for judging days; the rest as they are. */
const planned = (s: SessionPlan): SessionPlan =>
	s.kind === 'strength' &&
	s.source === 'generator' &&
	SESSION_INTENSITIES.indexOf(s.intensity) < PLAN_AS
		? { ...s, intensity: PLACEMENT.planStrengthAs }
		: s;

/** A generated conditioning session is a zone 2 bike in an easy run's place (cross-training.ts). */
export const zone2 = (s: Pick<SessionPlan, 'source' | 'type'>) =>
	s.source === 'generator' && s.type === 'conditioning';

function roleOf(s: SessionPlan): Role {
	if (zone2(s)) return 'easy_run';
	const demand = demandOf(planned(s));
	if (s.kind === 'run')
		return demand.longRun ? 'long_run' : demand.hard ? 'quality_run' : 'easy_run';
	if (s.kind === 'strength') return demand.heavyLower ? 'heavy_lower' : 'strength';
	return demand.hardCombat ? 'hard_combat' : s.type === 'mobility' ? 'mobility' : 'other';
}

/** The stream a session serves: a commitment's by its discipline, mobility none. */
function streamOf(s: SessionPlan, input: ProgrammingInput): string | null {
	if (s.source === 'commitment') {
		const c = input.commitments[input.refs.commitments.indexOf(s.commitmentRef ?? '')];
		return c ? commitmentStream(c) : null;
	}
	if (s.kind !== 'other') return s.kind === 'run' ? 'runs' : 'strength';
	if (zone2(s)) return 'runs';
	return s.type === 'mobility' ? null : s.discipline;
}

function itemOf(session: SessionPlan, index: number, { input, demand }: Week): Item {
	const goals = input.maintenance ? input.paused : input.goals;
	const share = demand.allocation.streams.find((s) => s.stream === streamOf(session, input));
	const fixed = session.source === 'commitment';
	return {
		session,
		index,
		fixed,
		role: fixed ? -1 : PLACEMENT.order.indexOf(roleOf(session)),
		rank: share ? goals.indexOf(share.goal) : goals.length,
		goal: share ? clip(share.goal.title, 40) : null,
		double: false,
		breach: false
	};
}

const timeRank = (time: TimeOfDay | null) =>
	time === null || time === 'varies' ? TIMES_OF_DAY.length : TIMES_OF_DAY.indexOf(time);

/**
 * Each day's times and order: commitments keep their times, the others take those left; a second
 * session beside one commitment takes the time DOUBLES gives it (doubleTime).
 */
function arrange(items: readonly Item[], preferred: readonly TimeOfDay[]): Item[] {
	return [...Map.groupBy(items, (item) => item.session.date).values()].flatMap((day) => {
		const fixed = day.filter((i) => i.fixed);
		const taken = fixed.map((i) => i.session.timeOfDay);
		const beside = fixed.length === 1 ? doubleTime(taken[0]!, preferred) : null;
		const left = beside ? [beside] : preferred.filter((time) => !taken.includes(time));
		return day
			.map((i) =>
				i.fixed ? i : { ...i, session: { ...i.session, timeOfDay: left.shift() ?? null } }
			)
			.sort(
				(a, b) => timeRank(a.session.timeOfDay) - timeRank(b.session.timeOfDay) || a.role - b.role
			)
			.map((i, n) => ({ ...i, session: { ...i.session, orderInDay: n + 1 } }));
	});
}

/** The rules `items` break, judged at their planned demands, each traced back to its items. */
function judge(items: readonly Item[], open: readonly IsoDate[]) {
	const of = new Map(items.map((item) => [planned(item.session), item]));
	return { violations: checkWeek([...of.keys()], { openDates: open }), of };
}

// ---- Choosing a day ---------------------------------------------------------------------------

const LONG_RUN = PLACEMENT.order.indexOf('long_run');
/** The roles heavy lower body must not come the day before (heavy_lower_before_hard). */
const AFTER_LOWER = [LONG_RUN, PLACEMENT.order.indexOf('hard_combat')];
const isHard = (s: SessionPlan) => demandOf(planned(s)).hard;

/** `x` on `date`: the rules it would break there, and how much it would like the day. */
function score(
	x: Item,
	date: IsoDate,
	double: boolean,
	placed: readonly Item[],
	w: Week
): Candidate {
	const week = arrange(
		[...placed, { ...x, double, session: { ...x.session, date } }],
		w.input.preferredTimes
	);
	const { violations, of } = judge(week, w.open);
	const clashes = violations
		.filter((violation) => violation.sessions.some((s) => of.get(s)!.index === x.index))
		.map((violation) => ({
			violation,
			others: violation.sessions.map((s) => of.get(s)!).filter((i) => i.index !== x.index)
		}));
	const count = (severity: string) =>
		clashes.filter((c) => c.violation.severity === severity).length;
	const near = [-1, 1].filter((d) =>
		week.some((i) => i.session.date === addDays(date, d) && isHard(i.session))
	).length;
	const weekend = double ? -1 : PLACEMENT.longRunDays.indexOf(weekdayOf(date));
	// The day before, still empty, is a day heavy lower body could no longer take.
	const before = addDays(date, -1);
	const blocks =
		AFTER_LOWER.includes(x.role) &&
		w.open.includes(before) &&
		!week.some((i) => i.session.date === before);
	return {
		date,
		week,
		clashes,
		avoid: count('avoid'),
		weekend: x.role !== LONG_RUN ? 0 : weekend < 0 ? PLACEMENT.longRunDays.length : weekend,
		prefer: count('prefer'),
		prefers: [
			Number(double),
			Number(blocks),
			isHard(x.session) ? near : 0,
			Number(date !== x.session.date)
		]
	};
}

const byPreference = (a: Candidate, b: Candidate) =>
	a.weekend - b.weekend ||
	a.prefers.reduce((d, n, i) => d || n - b.prefers[i]!, 0) ||
	compareText(a.date, b.date);
const byRules = (a: Candidate, b: Candidate) =>
	a.avoid - b.avoid || a.weekend - b.weekend || a.prefer - b.prefer || byPreference(a, b);

/** The strength limit `x` is under in `w`: its generated strength's, else none. */
const limitOf = (x: Item, w: Week) => (x.session.kind === 'strength' ? w.strength : null);

/**
 * The days `x` may take: a free day while the week has free days left, or a double, never a
 * fight's day. A strength session under its week's limit takes a day on or before its last day,
 * while the week holds fewer generated strength sessions than the limit's. `fightDays` offers the
 * fight's days too, only to tell whether keeping them free is what leaves `x` without a day.
 */
function candidates(x: Item, placed: readonly Item[], w: Week, fightDays = false): Candidate[] {
	const { budget, allocation } = w.demand;
	const generated = placed.filter((i) => !i.fixed);
	const freeUsed = generated.filter((i) => !i.double).length;
	const doubles = generated.length - freeUsed;
	const limit = limitOf(x, w);
	const strength = generated.filter((i) => i.session.kind === 'strength').length;
	if (limit && (limit.lastOn === null || strength >= limit.sessions)) return [];
	return w.open.flatMap((date) => {
		if (w.fight !== null && date >= w.fight && x.session.discipline === 'muay_thai') return [];
		if (!fightDays && w.fights.includes(date)) return [];
		if (limit && date > limit.lastOn!) return [];
		const here = placed.filter((i) => i.session.date === date);
		const fixed = here.filter((i) => i.fixed).length;
		if (here.length > fixed) return [];
		if (fixed === 0) return freeUsed < budget.freeDays ? [score(x, date, false, placed, w)] : [];
		const double =
			fixed === 1 && budget.doubleDays.includes(weekdayOf(date)) && doubles < allocation.doubles;
		return double ? [score(x, date, true, placed, w)] : [];
	});
}

// ---- Words ----------------------------------------------------------------------------------

const dayOf = ({ date, timeOfDay }: Pick<SessionPlan, 'date' | 'timeOfDay'>) =>
	WEEKDAY_INFO[weekdayOf(date)].label +
	(timeOfDay && timeOfDay !== 'varies' ? ` ${TIME_OF_DAY_LABEL[timeOfDay].toLowerCase()}` : '');
const sentence = (v: Violation<SessionPlan>) => v.message.replace(/\.$/, '');
const lowered = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const headline = (v: Violation<SessionPlan>) =>
	lowered(v.message.slice(0, v.message.indexOf(': ')));
const unique = <T>(items: readonly T[]) => [...new Set(items)];

/** Why `x` is not on the days it prefers to the one it takes: the 'avoid' rules that ruled them out. */
function noteMoves(x: Item, chosen: Candidate, all: readonly Candidate[], w: Week) {
	const at = chosen.week.find((i) => i.index === x.index)!;
	const explained = new Set<string>();
	const better = all.filter((c) => c.avoid > 0 && byPreference(c, chosen) < 0);
	for (const { violation, others } of better.flatMap((c) => c.clashes)) {
		if (violation.severity !== 'avoid') continue;
		for (const o of others) {
			// One reason for each rule and the session it clashes with, which repeats each week.
			const id = `${violation.rule} ${o.session.title}`;
			if (explained.has(id)) continue;
			explained.add(id);
			if (!o.fixed && o.rank < x.rank && o.goal && x.goal) {
				w.note('priority_tradeoff', 'placement.priority', w.path(x.index), {
					kept: o.goal,
					given: x.goal,
					reason: clip(
						`${o.goal} ranks above ${x.goal}, so its ${o.session.title} keeps ${dayOf(o.session)}, and ${x.goal} is planned around it: ${headline(violation)} is avoided.`,
						200
					)
				});
			} else {
				w.note('interference_resolved', `placement.${violation.rule}`, w.path(x.index), {
					session: x.session.title,
					other: o.session.title,
					conflict: clip(sentence(violation), 200),
					day: dayOf(at.session)
				});
			}
		}
	}
}

// ---- A week ---------------------------------------------------------------------------------

/** Why a session is left out: the rule its decision cites, and the reason in words. */
interface Reason {
	ruleKey: string;
	reason: string;
}

/** The lowest-priority session first: its goal's rank, then the last to take its day. */
const lowestFirst = (a: Item, b: Item) => b.rank - a.rank || b.role - a.role || b.index - a.index;

/**
 * `week`'s sessions on their days and times, in date order, and where each one went. `around` is
 * the days either side as they stand, the Sunday before and the commitments the Monday after, so
 * the rules hold across weeks too.
 */
function placeWeek(
	week: WeekPlan,
	around: readonly SessionPlan[],
	w: Week
): { sessions: SessionPlan[]; to: (number | null)[] } {
	const items = week.sessions.map((session, index) => itemOf(session, index, w));
	const beside = around.map((s, k) => ({ ...itemOf(s, -1 - k, w), fixed: true, role: -1 }));
	let placed = [...beside, ...items.filter((i) => i.fixed)];
	const queue = items.filter((i) => !i.fixed).sort((a, b) => a.role - b.role || a.index - b.index);
	// A week holding a fight (FIGHT_DAY) places its sessions as any week does, then lets a session
	// left with no day take a lower-priority one's, gives each session left out a second try once
	// the rest are placed, and reads why each is left out from the week as it ends. Any other week
	// is placed as it was before the rule, with the reason each session left for.
	const fightWeek = w.fights.length > 0;
	/** Each session left out, in the order it left, with the reason it left for. */
	const dropped = new Map<Item, Reason>();
	/** What each placed session's day says, once the week is final. */
	const moves = new Map<number, () => void>();

	// A week with more sessions than its days hold drops the lowest-priority ones first. A fight's
	// day counts here as the days it would hold; the slot it costs is found as the week is placed.
	const { budget, allocation } = w.demand;
	const fixedOn = (date: IsoDate) => placed.filter((i) => i.session.date === date).length;
	const roomOn = (days: readonly IsoDate[]) =>
		Math.min(budget.freeDays, days.filter((d) => fixedOn(d) === 0).length) +
		Math.min(
			allocation.doubles,
			days.filter((d) => fixedOn(d) === 1 && budget.doubleDays.includes(weekdayOf(d))).length
		);
	const room = roomOn(w.open.filter((d) => !w.fights.includes(d)));
	const sessionsIn = (n: number) => `${n} session${n === 1 ? '' : 's'}`;
	const roomed = (n: number): Reason => ({
		ruleKey: 'placement.no_room',
		reason: `the days left this week hold ${sessionsIn(n)} besides your commitments`
	});
	const capacity = roomOn(w.open);
	for (const x of [...queue].sort(lowestFirst).slice(0, Math.max(0, queue.length - capacity)))
		dropped.set(x, roomed(capacity));

	const rivalsOf = (c: Candidate) =>
		unique(c.clashes.filter((k) => k.violation.severity === 'avoid').flatMap((k) => k.others));
	/** Whether `x` takes `c`: its goal ranks above every session it would clash with there. */
	const takes = (x: Item) => (c: Candidate) => rivalsOf(c).every((r) => r.rank > x.rank);

	/**
	 * Why `x` has none of `all`, the days left to it on the week `on`: a rule each breaks, named by
	 * the best; with none, the room `on` leaves it. `fightDay` is whether the fight's day, were it
	 * offered, is one `x` would take.
	 */
	const reasonFor = (
		x: Item,
		all: readonly Candidate[],
		on: readonly Item[],
		fightDay: boolean
	): Reason => {
		const S = STRENGTH_LEFT_OUT;
		const F = FIGHT_DAY_LEFT_OUT;
		const limited = limitOf(x, w) !== null;
		if (all.length) {
			const avoid = all[0]!.clashes.find((c) => c.violation.severity === 'avoid')!;
			const rule = lowered(sentence(avoid.violation));
			if (limited)
				return {
					ruleKey: 'fight_camp.strength',
					reason: clip(`${S.clear}, and ${S.clashes(rule)}`, 200)
				};
			if (fightDay)
				return { ruleKey: F.key, reason: clip(`${F.clear}, and ${F.clashes(rule)}`, 200) };
			const reason = clip(`every day left breaks a rule, such as ${rule}`, 200);
			return { ruleKey: 'placement.every_day_clashes', reason };
		}
		if (limited) return { ruleKey: 'fight_camp.strength', reason: `${S.clear}, and ${S.noRoom}` };
		const held = on.filter((i) => !i.fixed).length;
		// Room left that `x` cannot use: Muay Thai after the fight.
		if (held < room)
			return { ruleKey: 'placement.no_room', reason: 'no day before the fight is left this week' };
		if (fightDay) return { ruleKey: F.key, reason: `${F.clear}, ${F.room(sessionsIn(held))}` };
		return roomed(held);
	};

	const todo = queue.filter((i) => !dropped.has(i));
	const place = (x: Item) => {
		let all = candidates(x, placed, w).sort(byRules);
		if (!all.some(takes(x)) && fightWeek) {
			// With no day left it can take, none at all or each breaking an 'avoid' rule against a
			// session ranked at or above it, a session of a lower-priority goal gives way, the lowest
			// first: `x` takes a day its leaving frees, and it is placed again next, or left out.
			const yields = placed.filter((i) => i.index >= 0 && !i.fixed && i.rank > x.rank);
			for (const y of yields.sort(lowestFirst)) {
				const without = placed.filter((i) => i.index !== y.index);
				const freed = candidates(x, without, w).sort(byRules);
				if (!freed.some(takes(x))) continue;
				placed = without;
				all = freed;
				moves.delete(y.index);
				todo.unshift(queue.find((i) => i.index === y.index)!);
				break;
			}
		}
		const best = all.find(takes(x));
		if (!best) {
			dropped.set(x, reasonFor(x, all, placed, false));
			return;
		}
		dropped.delete(x);
		// Its goal outranks every session it clashes with: it keeps the day, and the final check
		// below records why for each week the rule is really broken.
		best.week.find((i) => i.index === x.index)!.breach = rivalsOf(best).length > 0;
		moves.set(x.index, () => noteMoves(x, best, all, w));
		placed = best.week;
	};
	while (todo.length) place(todo.shift()!);
	// In a fight week each session left out tries again, the highest-priority first, once every
	// other is placed: a day the room was counted for, or one a session placed before it could not
	// use, may be free.
	for (const x of fightWeek ? [...dropped.keys()].sort((a, b) => lowestFirst(b, a)) : []) {
		todo.push(x);
		while (todo.length) place(todo.shift()!);
	}
	for (const say of moves.values()) say();

	// In a fight week why each is left out is read again from the week as it ends, the
	// highest-priority first, on the week without the sessions ranked below it, as those give way
	// first. None of them should hold a day it could take there: it would have taken that day. One
	// that does anyway is placement's own miss, such as a day two sessions below it keep from it
	// together, one by a rule and one by the room, where neither alone does. It fails no plan, as
	// the generator would fail that plan on every try: its reason is read from the week as it
	// stands instead, from the days left to it there that it cannot take. The fight's day, were it
	// offered, goes to the first it would take, never to a lift under the week's strength limit,
	// whose reason is the limit's: an earlier fight in the week can fall on or before the limit's
	// last day, and that day is kept for a session whose reason can name it.
	const claimed = new Set<IsoDate>();
	const explain = (x: Item): Reason => {
		const on = placed.filter((i) => i.fixed || i.rank <= x.rank);
		const all = candidates(x, on, w).sort(byRules);
		if (all.some(takes(x))) {
			const left = candidates(x, placed, w).filter((c) => !takes(x)(c));
			return reasonFor(x, left.sort(byRules), placed, false);
		}
		const fightDay =
			limitOf(x, w) === null &&
			candidates(x, on, w, true).find(
				(c) => w.fights.includes(c.date) && !claimed.has(c.date) && takes(x)(c)
			);
		if (fightDay) claimed.add(fightDay.date);
		return reasonFor(x, all, on, Boolean(fightDay));
	};
	const why = new Map(
		[...dropped.keys()]
			.sort((a, b) => lowestFirst(b, a))
			.map((x) => [x, fightWeek ? explain(x) : dropped.get(x)!])
	);
	for (const x of dropped.keys()) {
		const { ruleKey, reason } = why.get(x)!;
		w.note('session_dropped', ruleKey, w.weekPath, { session: x.session.title, reason });
	}

	// Each 'avoid' rule a generated session breaks is kept by its goal's priority, with a decision.
	const all = arrange(placed, w.input.preferredTimes);
	const of = new Map(all.map((item) => [item.session, item]));
	for (const v of checkWeek([...of.keys()], { openDates: w.open })) {
		const named = v.sessions.map((s) => of.get(s)!);
		if (v.severity !== 'avoid' || !named.some((i) => i.index >= 0 && !i.fixed)) continue;
		const kept = named.find((i) => i.breach && named.every((o) => o === i || o.rank > i.rank));
		if (!kept) throw new Error(`Placement broke a rule: ${v.message}`);
		const goal = kept.goal ?? kept.session.title;
		const others = named.filter((i) => i !== kept).map((i) => i.goal ?? i.session.title);
		const given = clip(inWords(unique(others)), 80);
		w.note('priority_tradeoff', 'placement.priority_kept', w.path(kept.index), {
			kept: goal,
			given,
			reason: clip(
				`${goal} ranks above ${given}, so ${kept.session.title} keeps ${dayOf(kept.session)}, the best day left. ${v.message}`,
				200
			)
		});
	}
	const final = all
		.filter((i) => i.index >= 0)
		.sort(
			(a, b) =>
				compareText(a.session.date, b.session.date) || a.session.orderInDay - b.session.orderInDay
		);
	const to = items.map((item) => {
		const n = final.findIndex((i) => i.index === item.index);
		return n < 0 ? null : n;
	});
	return { sessions: final.map((i) => i.session), to };
}

/** Every planned week's sessions placed, with the decisions saying why. */
export function placeSessions(
	blocks: readonly BlockPlan[],
	demand: WeekDemand,
	input: ProgrammingInput,
	{ firstPlannedDay }: GenerateOptions,
	log: DecisionLog
): BlockPlan[] {
	const notes = new Map<string, { refs: PlanPath[]; write: (refs: PlanPath[]) => void }>();
	const note: Note = (kind, key, ref, facts) => {
		const id = JSON.stringify([kind, key, facts]);
		const found = notes.get(id) ?? { refs: [], write: (refs) => log.add(kind, key, refs, facts) };
		if (!found.refs.includes(ref)) found.refs.push(ref);
		notes.set(id, found);
	};
	const moves = new Map<PlanPath, PlanPath | null>();
	const weeks = blocks.flatMap((block, b) => block.weeks.map((week, n) => ({ b, n, week })));
	let before: readonly SessionPlan[] = [];
	const done = weeks.map(({ b, n, week }, k) => {
		const path = (index: number) => sessionPath(b, n, index);
		const open = openDates(week, demand.budget.days, firstPlannedDay);
		const fight = fightFrom(input, week.startsOn);
		const inWeek = fight !== null && fight <= week.endsOn ? fight : null;
		const w = {
			input,
			demand,
			open,
			fight: inWeek,
			fights: fightsIn(input, week.startsOn, week.endsOn),
			strength: week.targets.strengthLimit ?? null,
			path,
			weekPath: `blocks.${b}.weeks.${n}`,
			note
		};
		// After the last planned week, the commitments go on as they are.
		const after =
			weeks[k + 1]?.week.sessions ?? week.sessions.map((s) => ({ ...s, date: addDays(s.date, 7) }));
		const around = [
			...before.filter((s) => s.date === addDays(week.startsOn, -1)),
			...after.filter((s) => s.source === 'commitment' && s.date === addDays(week.endsOn, 1))
		];
		const { sessions, to } = placeWeek(week, around, w);
		to.forEach((index, from) => moves.set(path(from), index === null ? null : path(index)));
		before = sessions;
		return { ...week, sessions };
	});
	const placed = blocks.map((block, b) => ({
		...block,
		weeks: done.filter((_, k) => weeks[k]!.b === b)
	}));
	for (const { refs, write } of notes.values()) {
		for (let i = 0; i < refs.length; i += MAX_REFS) write(refs.slice(i, i + MAX_REFS));
	}
	log.retarget((ref) => {
		const [, session, rest] = /^(blocks\.\d+\.weeks\.\d+\.sessions\.\d+)(.*)$/.exec(ref) ?? [];
		const to = session === undefined ? undefined : moves.get(session);
		return to === undefined ? ref : to === null ? null : to + rest;
	});
	return placed;
}
