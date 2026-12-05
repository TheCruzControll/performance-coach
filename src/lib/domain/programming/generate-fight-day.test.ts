/**
 * The fight's day (PRD §5 event protection; rules/fight-camp.ts FIGHT_DAY, the rule
 * fight_camp.fight_day): the generator plans none of its own sessions on the day of a fight, with
 * or without a camp, in every plan it makes: the first build, a priority re-plan from the
 * program's start (planned again in full) and from week 2 (a next block from the season's weeks),
 * and the next block a cycle review plans.
 *
 * The owner is the season story's (e2e/season-story.ts act 1, as generate-fight-week.test.ts has
 * it): a Muay Thai fight, a marathon in week 20 and a strength goal third, every 1RM blank, five
 * days of Monday to Saturday and a class on Tuesday and Thursday evenings. The fight is swept over
 * every weekday of weeks 1, 2, 3, 4, 6 and 9, from a Monday and a Thursday start: a fight in week 1
 * or 2 is too close for a camp (CAMP_WEEKS.min), one from week 3 on gets one.
 *
 * A fight's day that costs its week a slot leaves out the week's lowest-priority session, as any
 * week short of room does: a session's priority is its goal's place in the owner's order, the
 * first goal whose disciplines train its stream (SESSIONS_WANTED), mobility past every goal.
 */
import { describe, expect, it } from 'vitest';
import { addDays, weekdayOf } from '../calendar';
import type { IsoDate } from '../calendar';
import { CATALOGUE } from '../exercises/index';
import type { Commitment, TrainingProfile } from '../profile/types';
import type { Discipline, TimeOfDay, Weekday } from '../profile/catalog';
import type { ReplanDirective } from '../training/replan';
import type { BlockPlan, ProgramPlan, SessionPlan } from '../training/types';
import { SESSION_INTENSITIES } from '../training/vocabulary';
import { DecisionLog } from './decisions';
import { evaluateWeek } from './evaluate/week';
import { firstDraft, generateProgram, STAGES } from './generate';
import { buildProgrammingInput } from './input';
import { checkWeek } from './interference';
import { nextBlockDates } from './next-block/dates';
import { generateNextBlock } from './next-block/generate';
import { nextBlockInput } from './next-block/input';
import { generateReplan, replanSkeleton } from './periodisation/replan';
import { PLACEMENT, placeSessions } from './placement';
import { eventKindOf } from './priority/weights';
import type { CycleDirectives } from './review/directives';
import { SESSIONS_WANTED } from './rules/days';
import { RULE_BY_ID } from './rules/registry/index';
import { openDates } from './running';
import { SCENARIO_START, SCENARIOS, scenarioDay } from './scenarios';
import type { GenerateOptions } from './stage';
import { prepare } from './stages/prepare';

const MONDAY = { startsOn: SCENARIO_START, firstPlannedDay: SCENARIO_START };
const THURSDAY = { ...MONDAY, firstPlannedDay: scenarioDay(1, 3) };
const WEEKS = [1, 2, 3, 4, 6, 9] as const;
const DAYS = [0, 1, 2, 3, 4, 5, 6] as const;

/** The season story's owner, the fight on `day` (0 Monday … 6 Sunday) of `week`. */
function story(week: number, day: number): TrainingProfile {
	const p = SCENARIOS.journey();
	const [fight, marathon, strength] = p.goals;
	p.goals = [
		{ ...fight!, eventDate: scenarioDay(week, day) },
		{ ...marathon!, eventDate: scenarioDay(20, 6) },
		{ ...strength!, title: 'Squat and deadlift stronger', focus: 'Squat and deadlift' }
	];
	return p;
}

const inputOf = (profile: TrainingProfile) =>
	buildProgrammingInput(profile, { catalogue: CATALOGUE });
const fightOf = (profile: TrainingProfile) =>
	profile.goals.find((g) => eventKindOf(g) === 'fight')!.eventDate!;
const sessionsOf = (blocks: readonly BlockPlan[]) =>
	blocks.flatMap((b) => b.weeks).flatMap((w) => w.sessions);
/** The generated sessions on `date`, by title and source. */
const generatedOn = (sessions: readonly SessionPlan[], date: IsoDate) =>
	sessions.filter((s) => s.date === date && s.source !== 'commitment').map((s) => s.title);
const hasCamp = (plan: ProgramPlan) => plan.blocks.some((b) => b.phase === 'fight_camp');
/** The decisions for sessions left out because the fight's day is kept free. */
const leftOut = (plan: ProgramPlan) =>
	plan.decisions.filter((d) => d.ruleKey === 'fight_camp.fight_day');
const weeksCited = (plan: ProgramPlan, refs: readonly string[]) =>
	refs.map((ref) => {
		const [, b, , w] = ref.split('.').map(Number);
		return plan.blocks[b!]!.weeks[w!]!;
	});

const SEASON = sessionsOf(generateProgram(inputOf(story(9, 5)), MONDAY).blocks);

/** The stream a session trains: a run the runs, a lift strength, mobility none. */
const streamOf = (s: SessionPlan) =>
	s.type === 'mobility'
		? null
		: s.kind === 'run'
			? 'runs'
			: s.kind === 'strength'
				? 'strength'
				: SESSIONS_WANTED[s.discipline as Discipline].stream;

/** A session's priority: its goal's place in the owner's order, 0 the top. */
function rankOf(profile: TrainingProfile, s: SessionPlan) {
	const goals = [...profile.goals].sort((a, b) => (a.priority ?? 0) - (b.priority ?? 0));
	const at = goals.findIndex((g) =>
		g.disciplines.some((d) => SESSIONS_WANTED[d].stream === streamOf(s))
	);
	return at < 0 ? goals.length : at;
}

/**
 * The sessions each week holding a fight left out that rank above one it kept: none, as
 * 'Lower-priority sessions give way first' says. `except` names the drops not to count. A session
 * left out is known by its title, from the plan or a season whose fight is in week 9 (a lift a
 * part week 1 leaves out is in no other week of a first block that short).
 */
function outrankedDrops(
	profile: TrainingProfile,
	plan: ProgramPlan,
	except: (reason: string) => boolean = () => false
) {
	const fights = profile.goals.flatMap((g) =>
		eventKindOf(g) === 'fight' && g.eventDate ? [g.eventDate] : []
	);
	const all = [...sessionsOf(plan.blocks), ...SEASON];
	return plan.blocks.flatMap((block, b) =>
		block.weeks.flatMap((week, w) => {
			if (!fights.some((f) => f >= week.startsOn && f <= week.endsOn)) return [];
			const path = `blocks.${b}.weeks.${w}`;
			return plan.decisions
				.filter((d) => d.kind === 'session_dropped' && d.refs.includes(path))
				.filter((d) => !except(String(d.evidence.reason)))
				.flatMap((d) => {
					const like = all.find((s) => s.title === d.evidence.session);
					if (!like) return [`${week.startsOn}: ${String(d.evidence.session)} is in no week`];
					const kept = week.sessions.filter(
						(s) => s.source !== 'commitment' && rankOf(profile, s) > rankOf(profile, like)
					);
					return kept.length
						? [
								`${week.startsOn}: ${like.title} left out, ${kept.map((s) => s.title).join(', ')} kept`
							]
						: [];
				});
		})
	);
}

/**
 * A fight on the first day of its week leaves its Muay Thai no day before it, whatever else the
 * week holds (docs/known-issues.md): that drop is the plan's before this rule, and not counted.
 */
const NO_DAY_BEFORE = (reason: string) => reason === 'no day before the fight is left this week';

/** A priority re-plan from `from`, strength moved above the marathon (the story's act 4). */
function replanned(profile: TrainingProfile, plan: ProgramPlan, from: IsoDate) {
	const [fight, marathon, strength] = profile.goals;
	const moved = {
		...profile,
		goals: [fight!, { ...strength!, priority: 2 }, { ...marathon!, priority: 3 }]
	};
	const input = inputOf(moved);
	const directive: ReplanDirective = { kind: 'priorities', cause: 'reorder' };
	const skeleton = replanSkeleton(input, {
		...{ today: from, from, current: plan, directive },
		baseVersionNumber: 1
	});
	if ('refusal' in skeleton) throw new Error(`Refused: ${skeleton.why}`);
	const { plan: next } = generateReplan(input, skeleton, { results: [], unit: 'kg' });
	return { full: skeleton.full, plan: next };
}

describe.each(WEEKS)('a fight in week %i', (week) => {
	describe.each(DAYS)('on day %i of it', (day) => {
		const profile = story(week, day);
		const fightOn = fightOf(profile);
		const builds = [
			['Monday', generateProgram(inputOf(profile), MONDAY)],
			['Thursday', generateProgram(inputOf(profile), THURSDAY)]
		] as const;

		it('the first build plans no session of its own on the fight’s day, from either start', () => {
			for (const [start, plan] of builds) {
				expect(generatedOn(sessionsOf(plan.blocks), fightOn), `${start} start`).toEqual([]);
				// A camp from week 3, none for a fight closer than that.
				expect(hasCamp(plan), `${start} start`).toBe(week >= 3);
				// Each session it left out for the day is said, citing the week holding the fight.
				for (const d of leftOut(plan)) {
					expect(d.kind).toBe('session_dropped');
					expect(String(d.evidence.reason)).toMatch(/^the fight’s day is kept free, /);
					for (const at of weeksCited(plan, d.refs)) {
						expect(fightOn >= at.startsOn && fightOn <= at.endsOn, at.startsOn).toBe(true);
					}
				}
				// What the week leaves out ranks below everything it keeps.
				expect(outrankedDrops(profile, plan, NO_DAY_BEFORE), `${start} start`).toEqual([]);
			}
		});
	});
});

describe('a Tuesday fight in week 3, on a class day', () => {
	const profile = story(3, 1);
	const fightOn = fightOf(profile);

	it('leaves out a lift, the lowest-priority session, for the slot the fight’s day costs, and says why', () => {
		const plan = generateProgram(inputOf(profile), MONDAY);
		const week = plan.blocks.flatMap((b) => b.weeks).find((w) => w.startsOn === scenarioDay(3, 0))!;
		// The class stays on its day: the owner's commitment, never moved by the plan.
		expect(week.sessions.filter((s) => s.date === fightOn).map((s) => s.source)).toEqual([
			'commitment'
		]);
		// The marathon, second in the owner's order, keeps every run; strength, third, gives way.
		expect(
			week.sessions.filter((s) => s.kind === 'run').map((s) => s.title),
			'the marathon’s runs'
		).toEqual(['Easy run', 'Easy run', 'Long run']);
		expect(leftOut(plan).map((d) => [d.kind, d.refs, d.evidence, d.why])).toEqual([
			[
				'session_dropped',
				['blocks.0.weeks.2'],
				{
					session: 'Strength B',
					reason:
						'the fight’s day is kept free, so the days left hold 4 sessions besides your commitments'
				},
				'The week has no room for Strength B: the fight’s day is kept free, so the days left hold 4 sessions besides your commitments. Lower-priority sessions give way first.'
			]
		]);
		// Four sessions besides the class: as many as the decision says the days left hold.
		expect(week.sessions.filter((s) => s.source !== 'commitment')).toHaveLength(4);
		expect(RULE_BY_ID.get('fight_camp.fight_day')?.area).toBe('fight-camp');
	});
});

describe('a fight on a class day, which costs its week a slot', () => {
	it.each([
		['week 1, on a Tuesday, from a Monday start', story(1, 1), MONDAY],
		['week 1, on a Thursday, from a Thursday start', story(1, 3), THURSDAY],
		['week 3, on a Tuesday, from a Monday start', story(3, 1), MONDAY],
		['week 3, on a Tuesday, from a Thursday start', story(3, 1), THURSDAY]
	] as const)('drops no marathon session while a lift stays: %s', (_, owner, start) => {
		const plan = generateProgram(inputOf(owner), start);
		expect(leftOut(plan).length).toBeGreaterThan(0);
		expect(outrankedDrops(owner, plan)).toEqual([]);
	});
});

/**
 * Two fights in one week, a Tuesday and a Saturday (week 6, the story's goals after them): the
 * first fight's goal leads, so its Muay Thai technique, which only the Monday before the first
 * fight can hold, takes the Monday an easy run would have had, and the run takes another day.
 */
describe('two fights in one week, on a Tuesday and a Saturday', () => {
	function twoFights(): TrainingProfile {
		const p = story(6, 1);
		const [fight, marathon, strength] = p.goals;
		p.goals = [
			{ ...fight!, title: 'Fight 1' },
			{
				...fight!,
				id: '00000000-0000-4000-8000-000000000191',
				title: 'Fight 2',
				priority: 2,
				eventDate: scenarioDay(6, 5)
			},
			{ ...marathon!, priority: 3 },
			{ ...strength!, priority: 4 }
		];
		return p;
	}

	it.each([
		['Monday', MONDAY],
		['Thursday', THURSDAY]
	] as const)(
		'keeps the fight’s technique before the first, and drops nothing above what stays (%s start)',
		(_, start) => {
			const profile = twoFights();
			const plan = generateProgram(inputOf(profile), start);
			const week = plan.blocks
				.flatMap((b) => b.weeks)
				.find((w) => w.startsOn === scenarioDay(6, 0))!;
			for (const day of [scenarioDay(6, 1), scenarioDay(6, 5)]) {
				expect(generatedOn(week.sessions, day), day).toEqual([]);
			}
			expect(
				week.sessions.filter((s) => s.discipline === 'muay_thai' && s.source !== 'commitment'),
				'the fight’s technique'
			).toEqual([
				expect.objectContaining({ title: 'Muay Thai technique', date: scenarioDay(6, 0) })
			]);
			expect(week.sessions.filter((s) => s.kind === 'run').map((s) => s.title)).toEqual([
				'Easy run',
				'Easy run'
			]);
			expect(outrankedDrops(profile, plan)).toEqual([]);
		}
	);
});

/** hybrid's owner with its Muay Thai a fight on `day` of `week`, leading the marathon and strength. */
function hybridFight(week: number, day: number): TrainingProfile {
	const p = SCENARIOS.hybrid();
	const [marathon, strength, muayThai] = p.goals;
	p.goals = [
		{
			...muayThai!,
			kind: 'event',
			eventType: 'Muay Thai fight',
			eventDate: scenarioDay(week, day),
			focus: null,
			priority: 1
		},
		{ ...marathon!, priority: 2 },
		{ ...strength!, priority: 3 }
	];
	return p;
}

const MON_TO_SAT = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;

/** `profile` with `days` a week on `available`, and no class. */
const withDays = (profile: TrainingProfile, days: number, available: readonly Weekday[]) => ({
	...profile,
	schedule: {
		...profile.schedule,
		daysPerWeek: days,
		availableDays: [...available],
		commitments: []
	}
});

/** The week from `startsOn`, its path, and what it holds and leaves out. */
function weekOf(plan: ProgramPlan, startsOn: IsoDate) {
	const at = plan.blocks
		.flatMap((b, i) => b.weeks.map((week, n) => ({ week, path: `blocks.${i}.weeks.${n}` })))
		.find((w) => w.week.startsOn === startsOn)!;
	return {
		...at,
		held: at.week.sessions.map((s) => `${s.date} ${s.title}`),
		leftOut: plan.decisions
			.filter((d) => d.kind === 'session_dropped' && d.refs.includes(at.path))
			.map((d) => [d.ruleKey, d.evidence.session, d.evidence.reason])
	};
}

/**
 * What a fight week says of a session it leaves out is read from the week as it ends, those ranked
 * below it giving way first (generate-fight-day-sweep.test.ts checks it across a sweep of owners):
 * the second review's owners, and a session the week's second try places.
 */
describe('why a fight week leaves a session out', () => {
	it('a Tuesday fight in week 6, four days with no class: the easy run takes the Thursday, and no decision leaves it out', () => {
		const owner = withDays(story(6, 1), 4, ['mon', 'tue', 'thu', 'sat']);
		const { held, leftOut } = weekOf(generateProgram(inputOf(owner), MONDAY), scenarioDay(6, 0));
		// Only the Monday comes before the fight: one Muay Thai session takes it, two are left out.
		expect(held).toEqual(['2026-12-14 Muay Thai technique', '2026-12-17 Easy run']);
		expect(leftOut).toEqual([
			['placement.no_room', 'Muay Thai pad work', 'no day before the fight is left this week'],
			['placement.no_room', 'Muay Thai technique', 'no day before the fight is left this week']
		]);
	});

	it('hybrid led by a Tuesday fight in week 2, six days: strength cannot take the Friday before the long run, and says so', () => {
		const owner = withDays(hybridFight(2, 1), 6, MON_TO_SAT);
		const { held, leftOut } = weekOf(generateProgram(inputOf(owner), MONDAY), scenarioDay(2, 0));
		// Four sessions, the Friday empty: the decision counts no room the week does not have.
		expect(held).toEqual([
			'2026-11-16 Muay Thai technique',
			'2026-11-18 Easy run',
			'2026-11-19 Easy run',
			'2026-11-21 Long run'
		]);
		expect(leftOut).toEqual([
			[
				'fight_camp.fight_day',
				'Strength',
				'the fight’s day is kept free, and every other day left breaks a rule, such as heavy lower body the day before a long run: Strength on Friday, then Long run on Saturday'
			],
			['placement.no_room', 'Muay Thai technique', 'no day before the fight is left this week']
		]);
	});

	it('a Friday fight from a Friday start, three days: Muay Thai has no day before the fight, and the easy run below it stays', () => {
		const owner = withDays(story(1, 4), 3, MON_TO_SAT);
		const plan = generateProgram(inputOf(owner), { ...MONDAY, firstPlannedDay: scenarioDay(1, 4) });
		const { held, leftOut } = weekOf(plan, SCENARIO_START);
		// The fight's day could never hold Muay Thai, so keeping it free costs it nothing.
		expect(held).toEqual(['2026-11-14 Easy run']);
		expect(leftOut).toEqual([
			['placement.no_room', 'Muay Thai technique', 'no day before the fight is left this week']
		]);
	});

	it('a Thursday fight from a Thursday start, six days: the second try puts an easy run on the Friday the Muay Thai could not use', () => {
		const owner = withDays(story(1, 3), 6, MON_TO_SAT);
		const { held, leftOut } = weekOf(generateProgram(inputOf(owner), THURSDAY), SCENARIO_START);
		// The two easy runs were the lowest-priority past the three days' room; the Muay Thai,
		// with no day before the fight, leaves the Friday to one of them.
		expect(held).toEqual(['2026-11-13 Easy run', '2026-11-14 Long run']);
		expect(leftOut).toEqual([
			[
				'fight_camp.fight_day',
				'Easy run',
				'the fight’s day is kept free, so the days left hold 2 sessions besides your commitments'
			],
			['placement.no_room', 'Muay Thai technique', 'no day before the fight is left this week']
		]);
	});
});

/** The plan, and its weeks as placement left them: the stages run as generateProgram runs them. */
function placedOf(profile: TrainingProfile, options: GenerateOptions) {
	const input = inputOf(profile);
	const log = new DecisionLog();
	const prepared = prepare(input, options, log);
	let draft = firstDraft(prepared);
	let wanted: BlockPlan[] = [];
	for (const stage of STAGES) {
		if (stage.name === 'placement') wanted = draft.blocks;
		draft = stage.run(draft, { input: prepared.input, options, log });
		if (stage.name === 'placement') break;
	}
	const plan = generateProgram(input, options);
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

/**
 * Each session the week from `startsOn` leaves out, beside a lower goal's session holding a day it
 * could take cleanly as placement left the week: in that session's place, its day and time (so the
 * week holds as many free days and doubles as before), breaking no 'avoid' rule against a session
 * ranked at or above it, the Sunday before and the Monday after's commitments judged with it. A
 * session's rank is its goal's place in the generator's order, the leader first.
 */
function cleanDaysHeldBelow(
	profile: TrainingProfile,
	options: GenerateOptions,
	{ input, plan, wanted, placed, demand }: ReturnType<typeof placedOf>,
	startsOn: IsoDate
) {
	const rank = (s: SessionPlan) => {
		const at = input.goals.findIndex((g) =>
			g.disciplines.some((d) => SESSIONS_WANTED[d].stream === streamOf(s))
		);
		return at < 0 ? input.goals.length : at;
	};
	const fights = profile.goals.flatMap((g) =>
		eventKindOf(g) === 'fight' && g.eventDate ? [g.eventDate] : []
	);
	const weeks = placed.flatMap((b, i) => b.weeks.map((week, n) => ({ week, b: i, n })));
	const k = weeks.findIndex((w) => w.week.startsOn === startsOn);
	const { week, b, n } = weeks[k]!;
	const path = `blocks.${b}.weeks.${n}`;
	const around = [
		...(weeks[k - 1]?.week.sessions ?? []).filter((s) => s.date === addDays(startsOn, -1)),
		...(weeks[k + 1]?.week.sessions ?? []).filter(
			(s) => s.source === 'commitment' && s.date === addDays(week.endsOn, 1)
		)
	];
	const open = openDates(week, demand.budget.days, options.firstPlannedDay);
	const firstFight = fights.filter((f) => f >= startsOn && f <= week.endsOn).sort()[0]!;
	const limit = week.targets.strengthLimit ?? null;
	const lifts = week.sessions.filter((s) => s.source !== 'commitment' && s.kind === 'strength');
	const left = plan.decisions
		.filter((d) => d.kind === 'session_dropped' && d.refs.includes(path))
		.flatMap(
			(d) => wanted[b]!.weeks[n]!.sessions.find((s) => s.title === d.evidence.session) ?? []
		);
	return left.flatMap((x) =>
		week.sessions
			.filter((y) => y.source !== 'commitment' && rank(y) > rank(x))
			.filter((y) => {
				if (x.discipline === 'muay_thai' && y.date >= firstFight) return false;
				if (x.kind === 'strength' && limit)
					if (limit.lastOn === null || y.date > limit.lastOn || lifts.length >= limit.sessions)
						return false;
				const there = { ...x, date: y.date, timeOfDay: y.timeOfDay, orderInDay: y.orderInDay };
				const of = new Map(
					[...around, ...week.sessions.filter((s) => s !== y), there].map((s) => [judged(s), s])
				);
				return !checkWeek([...of.keys()], { openDates: open }).some(
					(v) =>
						v.severity === 'avoid' &&
						v.sessions.some((s) => of.get(s) === there) &&
						v.sessions.some((s) => of.get(s) !== there && rank(of.get(s)!) <= rank(x))
				);
			})
			.map((y) => `${x.title} left out, ${y.title} below it holds ${y.date}, which it could take`)
	);
}

/** The story's owner as SCENARIOS.journey() has it, its class hard and a hard run club too. */
function hardClasses(
	order: readonly ('fight' | 'marathon' | 'strength' | 'second fight')[],
	fight: IsoDate,
	schedule: { days: number; available: readonly Weekday[]; classes: readonly Weekday[] },
	club: { day: Weekday; timeOfDay: 'morning' | 'evening' },
	classTime: 'morning' | 'evening'
): TrainingProfile {
	const p = SCENARIOS.journey();
	const [f, marathon, strength] = p.goals;
	const [own] = p.schedule.commitments;
	const goals = {
		fight: { ...f!, eventDate: fight },
		marathon: marathon!,
		strength: strength!,
		'second fight': {
			...f!,
			id: '00000000-0000-4000-8000-000000000199',
			title: 'Second fight',
			eventDate: addDays(fight, 1)
		}
	};
	p.goals = order.map((k, i) => ({ ...goals[k], priority: i + 1 }));
	p.schedule = {
		...p.schedule,
		daysPerWeek: schedule.days,
		availableDays: [...schedule.available],
		commitments: [
			{ ...own!, days: [...schedule.classes], timeOfDay: classTime, intensity: 'hard' },
			{
				...own!,
				id: '00000000-0000-4000-8000-000000000201',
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

/**
 * A session whose every day left breaks a rule against a session ranked at or above it takes a
 * lower goal's day, in a week holding a fight, when that day is one it can take cleanly (the third
 * review's owners, hard classes and a hard run club; generate-fight-day-sweep.test.ts pins them
 * too). The fight, three weeks out, leads the generator's order, so a class outranks every lift.
 */
describe('a fight week whose every day left to a lift breaks a rule', () => {
	it('strength first, fights on the Thursday and Friday of week 3, four days: Strength A takes the Saturday the long run had', () => {
		const owner = hardClasses(
			['strength', 'fight', 'marathon', 'second fight'],
			scenarioDay(3, 3),
			{ days: 4, available: ['tue', 'wed', 'thu', 'fri', 'sat', 'sun'], classes: ['tue', 'thu'] },
			{ day: 'wed', timeOfDay: 'morning' },
			'evening'
		);
		const built = placedOf(owner, MONDAY);
		const { held } = weekOf(built.plan, scenarioDay(3, 0));
		expect(held, 'the higher-ranked lift').toContain('2026-11-28 Strength A');
		expect(cleanDaysHeldBelow(owner, MONDAY, built, scenarioDay(3, 0))).toEqual([]);
	});

	it('strength, the marathon, then a Monday fight in week 3, six days: Full body B keeps the Tuesday', () => {
		const owner = hardClasses(
			['strength', 'marathon', 'fight'],
			scenarioDay(3, 0),
			{ days: 6, available: MON_TO_SAT, classes: ['thu', 'sun'] },
			{ day: 'sun', timeOfDay: 'morning' },
			'morning'
		);
		const built = placedOf(owner, MONDAY);
		const { held } = weekOf(built.plan, scenarioDay(3, 0));
		expect(held, 'the higher-ranked lift').toContain('2026-11-24 Full body B');
		expect(cleanDaysHeldBelow(owner, MONDAY, built, scenarioDay(3, 0))).toEqual([]);
	});
});

/**
 * A session left out while a day it could take is free once the sessions below it give way is
 * placement's own miss, and no owner's plan is known to reach it. Here two lifts below the run
 * keep that day from it together, and neither gives way alone: one on the Tuesday beside the hard
 * run club, so the Wednesday after two hard sessions breaks a rule, and one on the week's only free
 * day. The week is set at placement's boundary: a Sunday fight, hard classes on Monday and
 * Thursday, and a demand of one free day and two doubles, on Monday and Tuesday.
 */
describe('a fight week whose session is left out beside a day it could take', () => {
	it('still plans the week, and says why from the week as it stands', () => {
		const owner = hardClasses(
			['fight', 'marathon', 'strength'],
			scenarioDay(6, 6),
			{ days: 4, available: ['mon', 'tue', 'wed', 'thu', 'fri'], classes: ['mon', 'thu'] },
			{ day: 'tue', timeOfDay: 'evening' },
			'evening'
		);
		const { input, wanted, demand } = placedOf(owner, MONDAY);
		const block = wanted.find((b) => b.weeks.some((w) => w.startsOn === scenarioDay(6, 0)))!;
		const given = block.weeks.find((w) => w.startsOn === scenarioDay(6, 0))!;
		const { strengthLimit: _limit, ...targets } = given.targets;
		const easy = sessionsOf(wanted).find((s) => s.source === 'generator' && s.type === 'easy_run')!;
		const week = {
			...given,
			kind: 'build' as const,
			targets,
			sessions: [
				...given.sessions.filter((s) => s.source === 'commitment'),
				given.sessions.find((s) => s.title === 'Strength B')!,
				given.sessions.find((s) => s.title === 'Strength A')!,
				{ ...easy, title: 'Intervals', type: 'interval_run' as const, intensity: 'hard' as const }
			]
		};
		const log = new DecisionLog();
		const [placed] = placeSessions(
			[{ ...block, weeks: [week] }],
			{
				budget: { ...demand.budget, freeDays: 1, doubleDays: ['mon', 'tue'] },
				allocation: { ...demand.allocation, doubles: 2 }
			},
			input,
			MONDAY,
			log
		);
		expect(placed!.weeks[0]!.sessions.map((s) => `${weekdayOf(s.date)} ${s.title}`)).toEqual([
			'mon Muay Thai class',
			'tue Strength A',
			'tue Run club',
			'thu Muay Thai class',
			'fri Strength B'
		]);
		expect(
			log
				.list()
				.filter((d) => d.kind === 'session_dropped')
				.map((d) => [d.ruleKey, d.refs, d.evidence])
		).toEqual([
			[
				'placement.every_day_clashes',
				['blocks.0.weeks.0'],
				{
					session: 'Intervals',
					reason:
						'every day left breaks a rule, such as intervals the day after a very demanding day: Intervals and Muay Thai class on Monday, then Run club on Tuesday'
				}
			]
		]);
	});
});

/** SCENARIOS.journey()'s goals in `order` with a second fight, on these days and commitments. */
function fightsApart(
	order: readonly ('fight' | 'second fight' | 'marathon' | 'strength')[],
	fights: readonly [IsoDate, IsoDate],
	schedule: { days: number; available: readonly Weekday[]; preferred: TimeOfDay },
	commitments: readonly Pick<
		Commitment,
		'discipline' | 'label' | 'days' | 'timeOfDay' | 'intensity'
	>[]
): TrainingProfile {
	const p = SCENARIOS.journey();
	const [f, marathon, strength] = p.goals;
	const [own] = p.schedule.commitments;
	const goals = {
		fight: { ...f!, eventDate: fights[0] },
		'second fight': {
			...f!,
			id: '00000000-0000-4000-8000-000000000199',
			title: 'Second fight',
			eventDate: fights[1]
		},
		marathon: marathon!,
		strength: strength!
	};
	p.goals = order.map((k, i) => ({ ...goals[k], priority: i + 1 }));
	p.schedule = {
		...p.schedule,
		daysPerWeek: schedule.days,
		availableDays: [...schedule.available],
		preferredTimes: [schedule.preferred],
		commitments: commitments.map((c, i) => ({
			...own!,
			...c,
			id: `00000000-0000-4000-8000-00000000020${i}`
		}))
	};
	return p;
}

/**
 * A block's building weeks share the day changes repair makes in its hardest one
 * (stages/schedule.ts), and a shared change never puts a session on a fight's day of another
 * week: the hardest week's repair keeps only its own fights' days free. The fourth review's
 * owners: strength first, then two fights 5 or 7 days apart, the earlier ranked lower and on the
 * Sunday of the camp's peak week, from a Monday start. Each moved a lift onto that Sunday from
 * the hardest week.
 */
describe('the days a block shares from its hardest week', () => {
	it.each([
		[
			'four days, a hard Saturday and Sunday run club: Strength A',
			fightsApart(
				['strength', 'second fight', 'marathon', 'fight'],
				[scenarioDay(3, 6), scenarioDay(4, 6)],
				{ days: 4, available: ['mon', 'wed', 'thu', 'fri', 'sat', 'sun'], preferred: 'evening' },
				[
					{
						discipline: 'muay_thai',
						label: 'Muay Thai class',
						days: ['mon'],
						timeOfDay: 'morning',
						intensity: null
					},
					{
						discipline: 'running',
						label: 'Run club',
						days: ['sat', 'sun'],
						timeOfDay: 'morning',
						intensity: 'hard'
					},
					{
						discipline: 'running',
						label: 'Run club',
						days: ['thu', 'sat'],
						timeOfDay: 'morning',
						intensity: null
					}
				]
			)
		],
		[
			'six days, a class and a run club on Tuesday: Strength B',
			fightsApart(
				['strength', 'marathon', 'second fight', 'fight'],
				[scenarioDay(3, 6), scenarioDay(4, 4)],
				{ days: 6, available: ['mon', 'tue', 'wed', 'thu', 'fri', 'sun'], preferred: 'morning' },
				[
					{
						discipline: 'muay_thai',
						label: 'Muay Thai class',
						days: ['tue', 'thu'],
						timeOfDay: 'morning',
						intensity: null
					},
					{
						discipline: 'running',
						label: 'Run club',
						days: ['tue', 'sun'],
						timeOfDay: 'evening',
						intensity: null
					}
				]
			)
		]
	] as const)('put none of them on a fight’s day: %s', (_, owner) => {
		const plan = generateProgram(inputOf(owner), MONDAY);
		const fights = owner.goals.flatMap((g) => (eventKindOf(g) === 'fight' ? [g.eventDate!] : []));
		for (const day of fights)
			expect(generatedOn(sessionsOf(plan.blocks), day), `on ${day}`).toEqual([]);
		// The week holding the first fight keeps both lifts, on other days.
		const { held } = weekOf(plan, scenarioDay(3, 0));
		expect(held.filter((s) => / Strength [AB]$/.test(s))).toHaveLength(2);
	});
});

describe.each([2, 4, 9] as const)('a priority re-plan, the fight in week %i', (week) => {
	it.each(DAYS)(
		'plans no session of its own on the fight’s day (day %i), in full or as a next block',
		(day) => {
			const profile = story(week, day);
			const fightOn = fightOf(profile);
			const plan = generateProgram(inputOf(profile), MONDAY);
			const full = replanned(profile, plan, SCENARIO_START);
			expect(full.full).toBe(true);
			expect(generatedOn(sessionsOf(full.plan.blocks), fightOn), 'in full').toEqual([]);
			const next = replanned(profile, plan, scenarioDay(2, 0));
			expect(next.full).toBe(false);
			expect(generatedOn(sessionsOf(next.plan.blocks), fightOn), 'from week 2').toEqual([]);
		}
	);
});

/**
 * The next block a cycle review plans: the owner's first block (a fight in week 14 leaves it
 * strength's 5-week accumulation), then a fight booked inside the next one, on each weekday of its
 * second week, which today's profile carries into it.
 */
describe('the next block, a fight booked into it', () => {
	const reviewed = scenarioDay(6, 0);
	const first = generateProgram(inputOf(story(14, 5)), MONDAY);

	it.each(DAYS)('plans no session of its own on the fight’s day (day %i)', (day) => {
		const fightOn = scenarioDay(7, day);
		const profile = story(14, 5);
		profile.goals[0] = { ...profile.goals[0]!, eventDate: fightOn };
		const previous = first.blocks[0]!;
		const outline = first.blocks[1] ?? null;
		expect(addDays(previous.endsOn, 1)).toBe(reviewed);
		const directives: CycleDirectives = {
			fromBlockLineage: '5b3c3d0e-8f5a-4a43-9a9c-2f0f6a1c0b01',
			phase: outline?.phase ?? previous.phase,
			weeks: 4,
			fromOutline: outline !== null,
			keep: [],
			rotate: [],
			volume: [],
			rpe: [7, 8.5],
			deload: 'none',
			running: null,
			avoidDays: [],
			progression: 'progress'
		};
		const dates = nextBlockDates({
			blocks: first.blocks,
			reviewedBlock: 0,
			today: reviewed,
			start: 'this_week',
			events: profile.goals.flatMap((g) => (g.eventDate ? [g.eventDate] : [])),
			weeks: directives.weeks
		});
		const snapshot = { timeZone: 'UTC', e1rms: [], maxes: [], running: null };
		const next = nextBlockInput(inputOf(profile), snapshot, directives);
		const { block } = generateNextBlock(next, {
			dates,
			outline,
			previous: { block: previous, results: [], unit: 'kg' },
			directives
		});
		expect(fightOn >= block.startsOn && fightOn <= block.endsOn).toBe(true);
		expect(generatedOn(sessionsOf([block]), fightOn), weekdayOf(fightOn)).toEqual([]);
	});
});

describe('the evaluator on a plan from before the rule', () => {
	it('flags a generated easy run on the fight’s day as event protection, with the rule’s why', () => {
		const profile = story(6, 5);
		const fightOn = fightOf(profile);
		const plan = generateProgram(inputOf(profile), MONDAY);
		const week = plan.blocks
			.flatMap((b) => b.weeks)
			.find((w) => w.startsOn <= fightOn && w.endsOn >= fightOn)!;
		// The week as the generator planned it before this rule: an easy run on the Saturday.
		const run = week.sessions.find((s) => s.kind === 'run')!;
		const sessions = [...week.sessions.filter((s) => s !== run), { ...run, date: fightOn }];
		const events = [{ date: fightOn, kind: 'fight' as const, title: 'Fight' }];
		const found = evaluateWeek(sessions, {
			context: { events, week: { kind: week.kind } }
		}).findings.filter((f) => f.rule === 'concurrent.event_protection');
		expect(found.map((f) => f.message)).toEqual([
			`Too close to your event: ${run.title} on Saturday, the day of Fight; keep the fight’s day free.`
		]);
		expect(found[0]!.why).toBe(RULE_BY_ID.get('fight_camp.fight_day')!.rationale);
	});

	it('judges no logged workout by it: the week as performed may hold the fight itself', () => {
		const profile = story(6, 5);
		const fightOn = fightOf(profile);
		// A Muay Thai session on the fight's day, as the review reads the fight once it is logged.
		const technique = sessionsOf(generateProgram(inputOf(profile), MONDAY).blocks).find(
			(s) => s.title === 'Muay Thai technique'
		)!;
		const fight = { ...technique, title: 'Fight night', date: fightOn };
		const events = [{ date: fightOn, kind: 'fight' as const, title: 'Fight night' }];
		const judge = (performed: boolean) =>
			evaluateWeek([fight], { context: { events, performed } })
				.findings.filter((f) => f.rule === 'concurrent.event_protection')
				.map((f) => f.message);
		// As a plan, the session is on the fight's day; as performed, it is the fight.
		expect(judge(false)).toEqual([
			'Too close to your event: Fight night on Saturday, the day of Fight night; keep the fight’s day free.'
		]);
		expect(judge(true)).toEqual([]);
	});
});
