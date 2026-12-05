/**
 * Every fight week of a wide, seeded set of owners (the rule fight_camp.fight_day, and the
 * session_dropped decisions placement writes for any week): what each decision says of a session
 * left out is true of the week as placement finished it, whatever was decided first, and no session
 * is left out while a lower goal's session holds a day it could take.
 *
 * The owners: the season story's goals (a Muay Thai fight, a marathon, a strength goal) and
 * hybrid's with its Muay Thai made a fight, in every order and with one goal dropped, 2 to 6 days
 * a week on varied days, with the base's classes, classes on other days or none, for a share of
 * them the classes hard and a hard run club or strength class besides, the fight on any weekday
 * of weeks 1, 2, 3 or 6, sometimes a second fight in its week, from a Monday, a Thursday or any
 * day of week 1. The second review's three owners, the third review's two and the fourth
 * review's one are pinned among them.
 *
 * For each week holding a fight:
 * 1. No session of the plan's own is on a fight's day.
 * 2. Every session_dropped decision placement wrote for the week is true of it:
 *    - the session it names is out of the week;
 *    - a count of sessions the days left hold is what the week holds as placement left it (a
 *      later stage that drops one says so in its own decision, schedule.drop);
 *    - a room reason ('… hold N sessions …', 'room for no more', 'no day before the fight is
 *      left') leaves the session no day it may take; and a room reason that counts sessions
 *      keeps none ranked below it ('Lower-priority sessions give way first');
 *    - 'no day before the fight' is said of the fight's Muay Thai only;
 *    - a clash reason has a day left and names a rule broken on one: every day left breaks a
 *      rule ('… such as R'), or R itself ('… breaks a rule: R');
 *    - 'the fight's day is kept free' is said of a session the fight's day could have taken.
 *    The days left to a session are those it may take once every session ranked below it gives
 *    way.
 * 3. Every session the week was planned with and left out has a decision, and no more than one
 *    for each.
 * 4. No strength past the week's strength limit.
 * 5. Whatever any decision says, no session is left out while a lower goal's session holds a day
 *    it could take cleanly: once that session gives way, a day the rules for a day allow it, on
 *    which it breaks no 'avoid' rule against a session ranked at or above it.
 * A session's rank is its goal's place in the generator's order (the owner's, as the season
 * makes it), the first goal whose disciplines train its stream, mobility past every goal. The
 * rules a session breaks are judged by this file's own rules for a day and checkWeek, as
 * placement judges them: strength at its planned intensity, at the time the day leaves it.
 *
 * And the weeks with no fight of every scenario stay byte for byte main's, each decision citing
 * them included. Not every owner's do: a block whose hardest building week holds a fight shares
 * that week's repair moves (docs/known-issues.md).
 */
import { describe, expect, it } from 'vitest';
import { addDays, weekdayOf } from '../calendar';
import type { IsoDate } from '../calendar';
import { CATALOGUE } from '../exercises/index';
import { TIMES_OF_DAY } from '../profile/catalog';
import type { Discipline, TimeOfDay, Weekday } from '../profile/catalog';
import type { TrainingProfile } from '../profile/types';
import type { BlockPlan, ProgramPlan, SessionPlan, WeekPlan } from '../training/types';
import { SESSION_INTENSITIES } from '../training/vocabulary';
import { DecisionLog } from './decisions';
import { firstDraft, generateProgram, STAGES } from './generate';
import { buildProgrammingInput } from './input';
import { checkWeek } from './interference';
import { M7_SCENARIOS } from './periodisation/scenarios';
import { PLACEMENT } from './placement';
import { eventKindOf } from './priority/weights';
import { fnv1a64 } from './random';
import { doubleTime, SESSIONS_WANTED } from './rules/days';
import { openDates } from './running';
import { SCENARIO_START, SCENARIOS, scenarioDay } from './scenarios';
import type { GenerateOptions } from './stage';
import { prepare } from './stages/prepare';

// ---- The owners -------------------------------------------------------------------------------

const DAYS: readonly Weekday[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const SECOND_FIGHT = '00000000-0000-4000-8000-000000000199';
const CLUB = '00000000-0000-4000-8000-000000000201';

interface Owner {
	base: 'story' | 'hybrid';
	/** The goals in the owner's order: F the fight, M the marathon, S strength. */
	order: string;
	days: number;
	available: readonly Weekday[];
	/** The base's classes, classes on these days, or none. */
	classes: 'base' | readonly Weekday[] | null;
	/**
	 * The classes hard (hybrid's already are), and a hard run club or strength class once a week;
	 * null for the classes as the base has them and no club.
	 */
	hard: {
		club: 'running' | 'strength' | null;
		day: Weekday;
		timeOfDay: 'morning' | 'evening';
	} | null;
	fights: readonly IsoDate[];
	start: IsoDate;
}

const nameOf = (o: Owner) =>
	`${o.base} ${o.order} ${o.days}d ${o.available.join('')} classes ${
		o.classes === 'base' ? 'base' : (o.classes?.join('') ?? 'none')
	}${o.hard ? ` hard${o.hard.club ? ` ${o.hard.club} ${o.hard.day} ${o.hard.timeOfDay}` : ''}` : ''} fight ${o.fights.join('+')} from ${o.start}`;

function profileOf(o: Owner): TrainingProfile {
	const p = o.base === 'story' ? SCENARIOS.journey() : SCENARIOS.hybrid();
	const [first] = o.fights;
	let goals: Record<string, TrainingProfile['goals'][number]>;
	if (o.base === 'story') {
		const [fight, marathon, strength] = p.goals;
		goals = {
			F: { ...fight!, eventDate: first! },
			M: { ...marathon!, eventDate: scenarioDay(20, 6) },
			S: { ...strength!, title: 'Squat and deadlift stronger', focus: 'Squat and deadlift' }
		};
	} else {
		const [marathon, strength, muayThai] = p.goals;
		goals = {
			F: {
				...muayThai!,
				kind: 'event',
				eventType: 'Muay Thai fight',
				eventDate: first!,
				focus: null
			},
			M: marathon!,
			S: strength!
		};
	}
	const ordered = [...o.order].map((k) => goals[k]!);
	if (o.fights[1])
		ordered.splice(1, 0, {
			...goals.F!,
			id: SECOND_FIGHT,
			title: 'Fight 2',
			eventDate: o.fights[1]
		});
	p.goals = ordered.map((g, i) => ({ ...g, priority: i + 1 }));
	const [own] = p.schedule.commitments.length
		? p.schedule.commitments
		: SCENARIOS.journey().schedule.commitments;
	const classes =
		o.classes === 'base'
			? p.schedule.commitments
			: o.classes
				? [{ ...own!, days: [...o.classes] }]
				: [];
	const club = o.hard?.club
		? [
				{
					...own!,
					id: CLUB,
					discipline: o.hard.club,
					label: o.hard.club === 'running' ? 'Run club' : 'Strength class',
					days: [o.hard.day],
					timeOfDay: o.hard.timeOfDay,
					intensity: 'hard' as const
				}
			]
		: [];
	p.schedule = {
		...p.schedule,
		daysPerWeek: o.days,
		availableDays: [...o.available],
		commitments: [
			...classes.map((c) => (o.hard ? { ...c, intensity: 'hard' as const } : c)),
			...club
		]
	};
	return p;
}

/** The share of owners whose classes are hard, with a hard club besides most of them. */
const HARD_SHARE = 0.6;

/** `count` owners from `seed`, the same every run. */
function owners(count: number, seed: number): Owner[] {
	let s = seed;
	const next = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
	const pick = <T>(from: readonly T[]) => from[Math.floor(next() * from.length)]!;
	const out: Owner[] = [];
	while (out.length < count) {
		const base = pick(['story', 'hybrid'] as const);
		const order = pick(['FMS', 'FSM', 'MFS', 'MSF', 'SFM', 'SMF']);
		const kept = [...order].filter((k) => k === 'F' || next() < 0.85).join('');
		const available = DAYS.filter(() => next() < 0.75);
		if (available.length < 2) continue;
		const days = Math.min(available.length, 2 + Math.floor(next() * 5));
		const classes = pick([
			'base',
			'base',
			null,
			null,
			['mon', 'wed'],
			['sat'],
			['fri'],
			['tue', 'thu', 'sat']
		] as const);
		const hard =
			next() < HARD_SHARE
				? {
						club: pick([null, 'running', 'strength'] as const),
						day: pick(DAYS),
						timeOfDay: pick(['morning', 'evening'] as const)
					}
				: null;
		const week = pick([1, 1, 2, 3, 6]);
		const fight = scenarioDay(week, Math.floor(next() * 7));
		const second = next() < 0.15 ? scenarioDay(week, Math.floor(next() * 7)) : null;
		const start = scenarioDay(1, week === 1 ? Math.floor(next() * 7) : pick([0, 0, 3]));
		out.push({
			base,
			order: kept,
			days,
			available,
			classes,
			hard,
			fights: second && second !== fight ? [fight, second] : [fight],
			start
		});
	}
	return out;
}

const MON_TO_SAT = DAYS.slice(0, 6);

/**
 * The third review's owners: the story's goals as SCENARIOS.journey() has them, in `order`, its
 * class hard on `classes` and a hard run club, from a Monday start.
 */
function thirdReview(
	order: readonly ('fight' | 'marathon' | 'strength' | 'second fight')[],
	fight: IsoDate,
	days: number,
	available: readonly Weekday[],
	classes: { days: readonly Weekday[]; timeOfDay: 'morning' | 'evening' },
	club: { day: Weekday; timeOfDay: 'morning' | 'evening' }
): TrainingProfile {
	const p = SCENARIOS.journey();
	const [f, marathon, strength] = p.goals;
	const [own] = p.schedule.commitments;
	const goals = {
		fight: { ...f!, eventDate: fight },
		marathon: marathon!,
		strength: strength!,
		'second fight': { ...f!, id: SECOND_FIGHT, title: 'Second fight', eventDate: addDays(fight, 1) }
	};
	p.goals = order.map((k, i) => ({ ...goals[k], priority: i + 1 }));
	p.schedule = {
		...p.schedule,
		daysPerWeek: days,
		availableDays: [...available],
		commitments: [
			{ ...own!, days: [...classes.days], timeOfDay: classes.timeOfDay, intensity: 'hard' },
			{
				...own!,
				id: CLUB,
				discipline: 'running',
				label: 'Run club',
				days: [club.day],
				timeOfDay: club.timeOfDay,
				intensity: 'hard'
			}
		]
	};
	return p;
}

/** The reviews' owners, each with its start: each fails the checks below on the head it reviewed. */
const REVIEWED: readonly [string, TrainingProfile, IsoDate][] = [
	...(
		[
			[
				'R1, a Tuesday fight in week 6, four days: the easy run takes the Thursday',
				{
					base: 'story',
					order: 'FMS',
					days: 4,
					available: ['mon', 'tue', 'thu', 'sat'],
					classes: null,
					hard: null,
					fights: [scenarioDay(6, 1)],
					start: SCENARIO_START
				}
			],
			[
				'R2, hybrid led by its fight on the Tuesday of week 2, six days: strength cannot take Friday',
				{
					base: 'hybrid',
					order: 'FMS',
					days: 6,
					available: MON_TO_SAT,
					classes: null,
					hard: null,
					fights: [scenarioDay(2, 1)],
					start: SCENARIO_START
				}
			],
			[
				'R2, a Friday fight from a Friday start, three days: Muay Thai has no day before it',
				{
					base: 'story',
					order: 'FMS',
					days: 3,
					available: MON_TO_SAT,
					classes: null,
					hard: null,
					fights: [scenarioDay(1, 4)],
					start: scenarioDay(1, 4)
				}
			]
		] as const satisfies readonly [string, Owner][]
	).map(([name, o]): [string, TrainingProfile, IsoDate] => [name, profileOf(o), o.start]),
	[
		'third review A, strength first, fights on the Thursday and Friday of week 3, four days: Strength A takes the long run’s Saturday',
		thirdReview(
			['strength', 'fight', 'marathon', 'second fight'],
			scenarioDay(3, 3),
			4,
			['tue', 'wed', 'thu', 'fri', 'sat', 'sun'],
			{ days: ['tue', 'thu'], timeOfDay: 'evening' },
			{ day: 'wed', timeOfDay: 'morning' }
		),
		SCENARIO_START
	],
	[
		'third review B, strength, the marathon, then a Monday fight in week 3, six days: Full body B keeps the Tuesday',
		thirdReview(
			['strength', 'marathon', 'fight'],
			scenarioDay(3, 0),
			6,
			MON_TO_SAT,
			{ days: ['thu', 'sun'], timeOfDay: 'morning' },
			{ day: 'sun', timeOfDay: 'morning' }
		),
		SCENARIO_START
	],
	...(
		[
			[
				'fourth review, hybrid with strength first and a Sunday fight in week 3, four days: the lifts’ reason names one rule of several',
				{
					base: 'hybrid',
					order: 'SMF',
					days: 4,
					available: ['mon', 'tue', 'thu', 'fri', 'sun'],
					classes: ['mon', 'tue'],
					hard: { club: 'running', day: 'wed', timeOfDay: 'morning' },
					fights: [scenarioDay(3, 6)],
					start: SCENARIO_START
				}
			]
		] as const satisfies readonly [string, Owner][]
	).map(([name, o]): [string, TrainingProfile, IsoDate] => [name, profileOf(o), o.start])
];

// ---- The oracle -------------------------------------------------------------------------------

/** The rules whose session_dropped decisions placement writes. */
const PLACEMENT_DROPS = [
	'placement.no_room',
	'placement.every_day_clashes',
	'fight_camp.fight_day',
	'fight_camp.strength'
];

/** The plan, and the weeks as placement was given them and as it left them. */
function build(profile: TrainingProfile, options: GenerateOptions) {
	const input = buildProgrammingInput(profile, { catalogue: CATALOGUE });
	const plan = generateProgram(input, options);
	const log = new DecisionLog();
	const prepared = prepare(input, options, log);
	const context = { input: prepared.input, options, log };
	let draft = firstDraft(prepared);
	let wanted: BlockPlan[] = [];
	for (const stage of STAGES) {
		if (stage.name === 'placement') wanted = draft.blocks;
		draft = stage.run(draft, context);
		if (stage.name === 'placement') break;
	}
	return { input: prepared.input, plan, wanted, placed: draft.blocks, demand: draft.demand! };
}

const PLAN_AS = SESSION_INTENSITIES.indexOf(PLACEMENT.planStrengthAs);
/** A session as placement judges it: a generated lift at least as hard as its block's hardest. */
const judged = (s: SessionPlan): SessionPlan =>
	s.kind === 'strength' &&
	s.source === 'generator' &&
	SESSION_INTENSITIES.indexOf(s.intensity) < PLAN_AS
		? { ...s, intensity: PLACEMENT.planStrengthAs }
		: s;
const lowered = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
/** A time of day's place in the day: a session with none, or one that varies, last. */
const timeRank = (time: TimeOfDay | null) =>
	time === null || time === 'varies' ? TIMES_OF_DAY.length : TIMES_OF_DAY.indexOf(time);
const ownOf = (w: WeekPlan) => w.sessions.filter((s) => s.source !== 'commitment');

/** What is untrue in `profile`'s plan from `start`, one line each. */
function untrue(profile: TrainingProfile, start: IsoDate): string[] {
	const options = { startsOn: SCENARIO_START, firstPlannedDay: start };
	const { input, plan, wanted, placed, demand } = build(profile, options);
	const goals = input.maintenance ? input.paused : input.goals;
	const fights = profile.goals.flatMap((g) =>
		eventKindOf(g) === 'fight' && g.eventDate ? [g.eventDate] : []
	);
	const streamOf = (s: SessionPlan) =>
		s.type === 'mobility'
			? null
			: s.kind === 'run' || (s.source === 'generator' && s.type === 'conditioning')
				? 'runs'
				: s.kind === 'strength'
					? 'strength'
					: SESSIONS_WANTED[s.discipline as Discipline].stream;
	const rankOf = (s: SessionPlan) => {
		const at = goals.findIndex((g) =>
			g.disciplines.some((d) => SESSIONS_WANTED[d].stream === streamOf(s))
		);
		return at < 0 ? goals.length : at;
	};
	const everyWeek = plan.blocks.flatMap((b) => b.weeks);
	const out: string[] = [];
	plan.blocks.forEach((block, b) =>
		block.weeks.forEach((week, n) => {
			const inWeek = fights.filter((f) => f >= week.startsOn && f <= week.endsOn).sort();
			if (!inWeek.length) return;
			const path = `blocks.${b}.weeks.${n}`;
			const at = `${week.startsOn}`;
			const before = wanted[b]?.weeks[n];
			const after = placed[b]?.weeks[n];
			if (before?.startsOn !== week.startsOn || after?.startsOn !== week.startsOn) {
				out.push(`${at}: placement planned other weeks`);
				return;
			}
			// 1. The fight's day holds none of the plan's own sessions.
			for (const s of ownOf(week))
				if (inWeek.includes(s.date)) out.push(`${at}: ${s.title} on the fight’s day ${s.date}`);
			// 4. No strength past the week's limit.
			const limit = week.targets.strengthLimit ?? null;
			if (limit) {
				const lifts = ownOf(week).filter((s) => s.kind === 'strength');
				if (lifts.length > limit.sessions)
					out.push(`${at}: ${lifts.length} lifts past the limit’s ${limit.sessions}`);
				for (const s of lifts)
					if (limit.lastOn === null || s.date > limit.lastOn)
						out.push(`${at}: ${s.title} on ${s.date}, past ${limit.lastOn}`);
			}
			const dropped = plan.decisions.filter(
				(d) =>
					d.kind === 'session_dropped' &&
					!d.ruleKey.startsWith('generator.') &&
					d.refs.includes(path)
			);
			const count = (w: WeekPlan, title: string) =>
				ownOf(w).filter((s) => s.title === title).length;
			// 3. Each session left out has a decision, and only one says each.
			for (const title of new Set(ownOf(before).map((s) => s.title))) {
				const out_ = count(before, title) - count(week, title);
				const said = dropped.filter((d) => d.evidence.session === title).length;
				if (out_ > 0 && said === 0) out.push(`${at}: ${title} left out with no decision`);
				if (said > Math.max(0, out_)) out.push(`${at}: ${said} decisions for ${title}`);
			}

			const open = openDates(week, demand.budget.days, start);
			const firstFight = inWeek[0]!;
			// The Sunday before as placed, and the commitments of the Monday after: after the last
			// week, its own commitments a week on.
			const k = everyWeek.indexOf(week);
			const next =
				everyWeek[k + 1]?.sessions ??
				week.sessions.map((s) => ({ ...s, date: addDays(s.date, 7) }));
			const around = [
				...(everyWeek[k - 1]?.sessions ?? []).filter((s) => s.date === addDays(week.startsOn, -1)),
				...next.filter((s) => s.source === 'commitment' && s.date === addDays(week.endsOn, 1))
			];
			const fixedOn = (sessions: readonly SessionPlan[], date: IsoDate) =>
				sessions.filter((s) => s.date === date && s.source === 'commitment');
			/** The days `x` may take in `sessions`, by placement's rules for a day. */
			const daysFor = (x: SessionPlan, sessions: readonly SessionPlan[], fightDays = false) => {
				const own = sessions.filter((s) => s.source !== 'commitment');
				const freeUsed = own.filter((s) => fixedOn(sessions, s.date).length === 0).length;
				const doubles = own.length - freeUsed;
				const cap = x.kind === 'strength' ? limit : null;
				const lifts = own.filter((s) => s.kind === 'strength').length;
				if (cap && (cap.lastOn === null || lifts >= cap.sessions)) return [];
				return open.filter((d) => {
					if (x.discipline === 'muay_thai' && d >= firstFight) return false;
					if (!fightDays && inWeek.includes(d)) return false;
					if (cap && d > cap.lastOn!) return false;
					if (own.some((s) => s.date === d)) return false;
					const fixed = fixedOn(sessions, d);
					if (!fixed.length) return freeUsed < demand.budget.freeDays;
					return (
						fixed.length === 1 &&
						demand.budget.doubleDays.includes(weekdayOf(d)) &&
						doubles < demand.allocation.doubles
					);
				});
			};
			/**
			 * The 'avoid' rules `x` breaks on `date` with a session it does not outrank: at the time
			 * the day leaves it, the day's sessions in order of their times, a commitment first at
			 * its own.
			 */
			const clashes = (x: SessionPlan, date: IsoDate, sessions: readonly SessionPlan[]) => {
				const fixed = fixedOn(sessions, date);
				const timeOfDay = fixed.length
					? doubleTime(fixed[0]!.timeOfDay, input.preferredTimes)
					: (input.preferredTimes[0] ?? null);
				const day = [...fixed, { ...x, date, timeOfDay }].sort(
					(a, b) =>
						timeRank(a.timeOfDay) - timeRank(b.timeOfDay) ||
						Number(a.source !== 'commitment') - Number(b.source !== 'commitment')
				);
				const ordered = new Map(day.map((s, n) => [s, { ...s, orderInDay: n + 1 }]));
				const there = ordered.get(day.find((s) => !fixed.includes(s))!)!;
				const of = new Map(
					[...around, ...sessions.map((s) => ordered.get(s) ?? s), there].map((s) => [judged(s), s])
				);
				return checkWeek([...of.keys()], { openDates: open }).filter(
					(v) =>
						v.severity === 'avoid' &&
						v.sessions.some((s) => of.get(s) === there) &&
						v.sessions.some((s) => of.get(s) !== there && rankOf(of.get(s)!) <= rankOf(x))
				);
			};
			// 5. Whatever any decision says, no session is left out while a lower goal's session holds
			// a day it could take cleanly: once that session gives way, a day the rules for a day
			// allow it, on which it breaks no 'avoid' rule against a session ranked at or above it.
			for (const title of new Set(ownOf(before).map((s) => s.title))) {
				if (count(before, title) <= count(after, title)) continue;
				const x = ownOf(before).find((s) => s.title === title)!;
				for (const y of ownOf(after).filter((s) => rankOf(s) > rankOf(x))) {
					const without = after.sessions.filter((s) => s !== y);
					const clean = daysFor(x, without).filter((day) => !clashes(x, day, without).length);
					if (clean.length)
						out.push(
							`${at}: ${title} left out while ${y.title}, ranked below it, holds ${y.date}; ${clean.join(', ')} free to it once that gives way`
						);
				}
			}
			// 2. Each decision placement wrote is true of the week.
			for (const d of dropped.filter((d) => PLACEMENT_DROPS.includes(d.ruleKey))) {
				const title = String(d.evidence.session);
				const reason = String(d.evidence.reason);
				const say = `${at}: ${title}, ‘${reason}’ (${d.ruleKey})`;
				const x = ownOf(before).find((s) => s.title === title);
				if (!x) {
					out.push(`${say}: the week never had it`);
					continue;
				}
				if (count(before, title) <= count(week, title)) out.push(`${say}: it is in the week`);
				const held = /hold (\d+) sessions?/.exec(reason);
				// The week as placement left it: a later stage that drops a session says so itself
				// (schedule.drop).
				if (held && Number(held[1]) !== ownOf(after).length)
					out.push(`${say}: the week holds ${ownOf(after).length}`);
				const lower = ownOf(after).filter((s) => rankOf(s) > rankOf(x));
				if (held && lower.length)
					out.push(`${say}: ${lower.map((s) => s.title).join(', ')} ranked below it stay`);
				const higher = after.sessions.filter(
					(s) => s.source === 'commitment' || rankOf(s) <= rankOf(x)
				);
				const left = daysFor(x, higher);
				const clash = /breaks a rule/.test(reason);
				if (!clash && left.length) out.push(`${say}: ${left.join(', ')} left to it`);
				if (/no day before the fight/.test(reason) && x.discipline !== 'muay_thai')
					out.push(`${say}: not a session held before the fight`);
				if (clash) {
					const claim = reason.replace(/^.*?(such as |breaks a rule: )/, '');
					const says = (text: string) =>
						claim.endsWith('…') ? text.startsWith(claim.slice(0, -1)) : text === claim;
					const named = left
						.flatMap((day) => clashes(x, day, higher))
						.find((v) => says(lowered(v.message.replace(/\.$/, ''))));
					if (!left.length) out.push(`${say}: no day is left to it`);
					else if (!named) out.push(`${say}: no day left to it breaks that rule`);
					// '… such as R' gives the best day's rule as an example, each other day breaking a
					// rule of its own; '… breaks a rule: R' says each day breaks R.
					const example = /such as /.test(reason);
					for (const day of named ? left : []) {
						const broken = clashes(x, day, higher);
						if (example ? !broken.length : !broken.some((v) => v.rule === named!.rule))
							out.push(`${say}: ${day} does not break ${example ? 'a rule' : named!.rule}`);
					}
				}
				if (d.ruleKey === 'fight_camp.fight_day') {
					const fightDays = daysFor(x, higher, true).filter((f) => inWeek.includes(f));
					if (!fightDays.some((f) => !clashes(x, f, higher).length))
						out.push(`${say}: the fight’s day is not one it could take`);
				}
			}
		})
	);
	return out;
}

// ---- The tests --------------------------------------------------------------------------------

const OWNERS = owners(360, 689);
const CHUNK = 30;

describe('every fight week of a seeded sweep of owners', () => {
	it.each(REVIEWED)('%s', (_, profile, start) => {
		expect(untrue(profile, start)).toEqual([]);
	});

	it.each(Array.from({ length: OWNERS.length / CHUNK }, (_, k) => k))(
		'owners %i of 12: each decision for a session left out is true of its week',
		(k) => {
			const found = OWNERS.slice(k * CHUNK, (k + 1) * CHUNK).flatMap((owner) =>
				untrue(profileOf(owner), owner.start).map((line) => `${nameOf(owner)}: ${line}`)
			);
			expect(found).toEqual([]);
		}
	);
});

/**
 * The weeks with no fight and each decision citing one of them or its sessions, with only those
 * refs, hashed. A decision about a block or the plan is not one of a week's, and may follow what a
 * fight week holds (the load basis of a lift only a fight week had). A plan's decisions are in the
 * order they were first made, so one a fight week no longer shares moves in it: the decisions are
 * hashed as a set. Pinned from origin/main at 2d49093b, before the fight's day was kept free:
 * fnv1a64 of each key's noFight(plan) from a Monday and a Thursday start.
 */
function noFight(profile: TrainingProfile, plan: ProgramPlan) {
	const fights = profile.goals.flatMap((g) =>
		eventKindOf(g) === 'fight' && g.eventDate ? [g.eventDate] : []
	);
	const fightWeeks = new Set(
		plan.blocks.flatMap((block, b) =>
			block.weeks.flatMap((w, n) =>
				fights.some((f) => f >= w.startsOn && f <= w.endsOn) ? [`blocks.${b}.weeks.${n}`] : []
			)
		)
	);
	const decisions = plan.decisions.flatMap((d) => {
		const refs = d.refs.filter(
			(r) =>
				/^blocks\.\d+\.weeks\.\d+/.test(r) && !fightWeeks.has(r.split('.').slice(0, 4).join('.'))
		);
		return refs.length ? [JSON.stringify({ ...d, refs })] : [];
	});
	return fnv1a64(
		JSON.stringify([
			plan.title,
			plan.startsOn,
			plan.firstPlannedDay,
			plan.blocks.map((block, b) => ({
				...block,
				weeks: block.weeks.map((w, n) => (fightWeeks.has(`blocks.${b}.weeks.${n}`) ? null : w))
			})),
			decisions.sort()
		])
	);
}

const NO_FIGHT: Record<string, readonly [monday: string, thursday: string]> = {
	beginner: ['682e45899d7875d6', '6d438eb7329aa6ba'],
	powerlifter: ['df9e0bb834c88144', '51ce3cba39942067'],
	hybrid: ['3391fc958d8ff0b8', '9a8e8d4491bc70f5'],
	injuredShoulder: ['146f40907f62da64', 'b1f423d7428d9c8c'],
	dumbbellsOnly: ['23b779135fc23028', 'cda7df0de145eb3d'],
	journey: ['ee1fa7b688ef7a52', 'ad60babc5618b444'],
	minimal: ['c29001ea9bab103c', '16fc6c7bcbd668a4'],
	multiGoal: ['fe37c60758ddfa6e', 'ed01cfaa8ed5dd3c'],
	hybridSwap: ['ea166f0e11a85fb0', '49fd6cbdf066bcba'],
	marathonTaper: ['a78b0feef06f9ca7', '77b66904d18331a3'],
	hypertrophyBlock: ['71a7988480f6006b', 'ebddb4e8a4db2097'],
	meetPrep: ['0096fdedc3e8e4d7', 'deedbc50dbaf24b5'],
	runnerLifter: ['34c73517631157bf', '5ec7ff22d767d554'],
	longSeason: ['54de848ac430a40a', 'b5d3d6202b9f5f8e'],
	offSeason: ['1b8a74a0b3a488bb', '7f0692e17a2c9a43'],
	allPaused: ['14c0bdda612c68ed', '9786d3b98f596ec8'],
	journeyHybrid: ['1fcbc6581effae19', '4c5022629fad7f7c']
};

describe('the weeks with no fight', () => {
	const all = { ...SCENARIOS, ...M7_SCENARIOS } as Record<string, () => TrainingProfile>;
	it.each(Object.keys(all))('%s: byte for byte main’s, from a Monday and a Thursday', (key) => {
		const profile = all[key]!();
		const input = buildProgrammingInput(profile, { catalogue: CATALOGUE });
		const hashes = [SCENARIO_START, scenarioDay(1, 3)].map((firstPlannedDay) =>
			noFight(profile, generateProgram(input, { startsOn: SCENARIO_START, firstPlannedDay }))
		);
		expect(hashes).toEqual(NO_FIGHT[key]);
	});
});
