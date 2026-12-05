/**
 * The fight week's strength (S10; PRD §5 event protection; rules/fight-camp.ts STRENGTH, the rule
 * fight_camp.strength): no strength in the last 4 days before the fight. fightCampWeeks gives the
 * fight week a strength limit (the sessions that fit before those days, a day apart, and the last
 * day one may fall on), the season keeps it on the week's targets, and placement honours it in
 * every plan made from the season: the first build and a priority re-plan, whose next block the
 * next-block generator plans from the season's weeks. A session the limit leaves a day for takes
 * it; one it does not is left out with a decision that says so.
 *
 * The owner is the season story's (e2e/season-story.ts act 1): a Muay Thai fight six weeks out,
 * a marathon in week 20 and a strength goal third, every 1RM blank, five days of Monday to
 * Saturday and a class on Tuesday and Thursday evenings. The fight falls on a Saturday as the
 * story's does, and on a Sunday and a Wednesday so the day arithmetic is proven, the Wednesday's
 * last day for strength falling in the week before the fight's own.
 */
import { describe, expect, it } from 'vitest';
import { addDays, mondayOf, weekdayOf } from '../calendar';
import type { IsoDate } from '../calendar';
import { CATALOGUE } from '../exercises/index';
import type { TrainingProfile } from '../profile/types';
import type { ReplanDirective } from '../training/replan';
import type { ProgramPlan, WeekPlan } from '../training/types';
import { evaluateWeek } from './evaluate/week';
import { generateProgram } from './generate';
import { buildProgrammingInput } from './input';
import { generateReplan, replanSkeleton } from './periodisation/replan';
import { eventKindOf } from './priority/weights';
import { TAPER_LEAD_DAYS } from './rules/blocks';
import { STRENGTH } from './rules/fight-camp';
import { SCENARIO_START, SCENARIOS, scenarioDay } from './scenarios';

const OPTIONS = { startsOn: SCENARIO_START, firstPlannedDay: SCENARIO_START };
const STRENGTH_GOAL = 'Squat and deadlift stronger';

/** The season story's owner, the fight on `day` (0 Monday … 6 Sunday) of week 6. */
function story(day: number): TrainingProfile {
	const p = SCENARIOS.journey();
	const [fight, marathon, strength] = p.goals;
	p.goals = [
		{ ...fight!, eventDate: scenarioDay(6, day) },
		{ ...marathon!, eventDate: scenarioDay(20, 6) },
		{ ...strength!, title: STRENGTH_GOAL, focus: 'Squat and deadlift' }
	];
	return p;
}

/** The same owner with strength moved above the marathon (the story's act 4). */
function strengthSecond(profile: TrainingProfile): TrainingProfile {
	const [fight, marathon, strength] = profile.goals;
	return {
		...profile,
		goals: [fight!, { ...strength!, priority: 2 }, { ...marathon!, priority: 3 }]
	};
}

const inputOf = (profile: TrainingProfile) =>
	buildProgrammingInput(profile, { catalogue: CATALOGUE });
const fightOf = (profile: TrainingProfile) =>
	profile.goals.find((g) => eventKindOf(g) === 'fight')!.eventDate!;
const weeksOf = (plan: ProgramPlan) => plan.blocks.flatMap((b) => b.weeks);
const lifts = (week: WeekPlan) => week.sessions.filter((s) => s.kind === 'strength');
const named = (sessions: readonly { title: string; date: IsoDate }[]) =>
	sessions.map((s) => `${s.title} on ${weekdayOf(s.date)} ${s.date}`);

/**
 * Where the rule falls for a fight on `fightOn`: the last day strength may fall on (the fight's
 * day less noneInLastDays + 1, as fightCampWeeks states it), and the camp's fight week, the
 * Monday-to-Sunday week holding the day TAPER_LEAD_DAYS before the fight.
 */
function ruleOf(fightOn: IsoDate) {
	const lastOn = addDays(fightOn, -(STRENGTH.noneInLastDays + 1));
	const fightWeek = mondayOf(addDays(fightOn, -TAPER_LEAD_DAYS));
	return { lastOn, fightWeek, firstOut: addDays(lastOn, 1) };
}

/**
 * The strength the plan breaks the rule with: any session in the fight's last
 * STRENGTH.noneInLastDays days or on its day, and any in the fight week after its last day.
 */
function late(plan: ProgramPlan, fightOn: IsoDate) {
	const { lastOn, fightWeek, firstOut } = ruleOf(fightOn);
	const sessions = weeksOf(plan).flatMap(lifts);
	return named(
		sessions.filter(
			(s) =>
				(s.date >= firstOut && s.date <= fightOn) ||
				(s.date > lastOn && s.date <= addDays(fightWeek, 6))
		)
	);
}

/** Every week of the plan judged with its events: the event_protection findings it keeps. */
function protectionFindings(plan: ProgramPlan, profile: TrainingProfile) {
	const input = inputOf(profile);
	const events = input.goals.flatMap((goal, i) => {
		const kind = eventKindOf(goal);
		return kind && goal.eventDate
			? [{ date: goal.eventDate, kind, title: goal.title, goalId: input.refs.goals[i]! }]
			: [];
	});
	return weeksOf(plan).flatMap((week) =>
		evaluateWeek(week.sessions, { context: { events, week: { kind: week.kind } } })
			.findings.filter((f) => f.rule === 'concurrent.event_protection')
			.map((f) => f.message)
	);
}

/** The fight_camp.strength decisions, each with the weeks it cites by Monday. */
const leftOut = (plan: ProgramPlan) =>
	plan.decisions
		.filter((d) => d.ruleKey === 'fight_camp.strength')
		.map((d) => ({
			kind: d.kind,
			session: d.evidence.session,
			weeks: d.refs.map((ref) => {
				const [, b, , w] = ref.split('.').map(Number);
				return plan.blocks[b!]!.weeks[w!]!.startsOn;
			}),
			why: d.why
		}));

const NO_ROOM = (session: string) =>
	`The week has no room for ${session}: strength stays out of the fight’s last ${STRENGTH.noneInLastDays} days, and the days before them have room for no more. Lower-priority sessions give way first.`;

describe('a Saturday fight six weeks out, as the season story’s', () => {
	const profile = story(5);
	const fightOn = fightOf(profile);
	const { lastOn, fightWeek } = ruleOf(fightOn);
	const plan = generateProgram(inputOf(profile), OPTIONS);
	const week = weeksOf(plan).find((w) => w.startsOn === fightWeek)!;

	it('is the camp’s fight week, its last day for strength the Monday', () => {
		expect(weekdayOf(fightOn)).toBe('sat');
		expect(week).toMatchObject({ kind: 'event', startsOn: mondayOf(fightOn) });
		expect(lastOn).toBe(fightWeek);
		expect(week.targets.strengthLimit).toEqual({ sessions: 1, lastOn });
	});

	it('plans no strength after the Monday, keeping the one session that fits on it', () => {
		expect(late(plan, fightOn)).toEqual([]);
		expect(named(lifts(week))).toEqual([`Strength A on mon ${lastOn}`]);
		expect(protectionFindings(plan, profile)).toEqual([]);
	});

	it('leaves the other out with a decision that says why, citing the fight week', () => {
		expect(leftOut(plan)).toEqual([
			{
				kind: 'session_dropped',
				session: 'Strength B',
				weeks: [fightWeek],
				why: NO_ROOM('Strength B')
			}
		]);
	});

	it('keeps every week before it as it was: two lifts, none limited', () => {
		for (const w of weeksOf(plan).filter((x) => x.startsOn < fightWeek)) {
			expect(w.targets.strengthLimit, w.startsOn).toBeUndefined();
			expect(lifts(w), w.startsOn).toHaveLength(2);
		}
	});

	describe('after a priority re-plan from week 2, strength now above the marathon', () => {
		const moved = strengthSecond(profile);
		const from = scenarioDay(2, 0);
		const directive: ReplanDirective = { kind: 'priorities', cause: 'reorder' };
		const input = inputOf(moved);
		const skeleton = replanSkeleton(input, {
			...{ today: from, from, current: plan, directive },
			baseVersionNumber: 1
		});
		if ('refusal' in skeleton) throw new Error(`Refused: ${skeleton.why}`);
		const replan = generateReplan(input, skeleton, { results: [], unit: 'kg' });
		const after = weeksOf(replan.plan).find((w) => w.startsOn === fightWeek)!;

		it('is a new block planned by the next-block generator from the season’s weeks', () => {
			expect(skeleton.full).toBe(false);
			expect(skeleton.directives?.weekPlan?.at(-1)?.targets.strengthLimit).toEqual({
				sessions: 1,
				lastOn
			});
			expect(after.targets.strengthLimit).toEqual({ sessions: 1, lastOn });
		});

		it('still plans no strength after the Monday, and says why it left the rest out', () => {
			expect(late(replan.plan, fightOn)).toEqual([]);
			expect(lifts(after).every((s) => s.date <= lastOn)).toBe(true);
			expect(lifts(after).length).toBeLessThanOrEqual(1);
			expect(protectionFindings(replan.plan, moved)).toEqual([]);
			const notes = leftOut(replan.plan);
			expect(notes.map((n) => n.weeks)).toEqual(notes.map(() => [fightWeek]));
			expect(notes.length + lifts(after).length).toBe(2);
			for (const note of notes) expect(note.why).toBe(NO_ROOM(String(note.session)));
		});
	});
});

describe.each([
	// The fight's day of week 6 (0 Monday … 6 Sunday), and its weekday.
	[6, 'sun'],
	[2, 'wed']
] as const)('a fight on day %i (%s) of week 6', (day, weekday) => {
	const profile = story(day);
	const fightOn = fightOf(profile);
	const { lastOn, fightWeek } = ruleOf(fightOn);
	const plan = generateProgram(inputOf(profile), OPTIONS);
	const week = weeksOf(plan).find((w) => w.startsOn === fightWeek)!;

	it('plans no strength in the fight’s last 4 days, or after the fight week’s last day', () => {
		expect(weekdayOf(fightOn)).toBe(weekday);
		expect(late(plan, fightOn)).toEqual([]);
		expect(protectionFindings(plan, profile)).toEqual([]);
		expect(week.kind).toBe('event');
		expect(week.targets.strengthLimit?.lastOn).toBe(lastOn);
		expect(lifts(week).every((s) => s.date <= lastOn)).toBe(true);
	});

	it('keeps the strength that fits before the last day, and says why for the rest', () => {
		const limited = weeksOf(plan).filter((w) => w.targets.strengthLimit);
		expect(limited.map((w) => w.startsOn)).toContain(fightWeek);
		const notes = leftOut(plan);
		expect(notes.length).toBeGreaterThan(0);
		for (const note of notes) expect(note.why).toBe(NO_ROOM(String(note.session)));
		// Each of a limited week's two lifts is kept within its limit, or left out with a decision
		// citing the week.
		for (const w of limited) {
			const kept = lifts(w).length;
			const out = notes.filter((n) => n.weeks.includes(w.startsOn)).length;
			expect(kept + out, w.startsOn).toBe(2);
			expect(kept, w.startsOn).toBeLessThanOrEqual(w.targets.strengthLimit!.sessions);
		}
	});
});

describe('a Wednesday fight: its last day for strength falls in the week before its own', () => {
	const profile = story(2);
	const fightOn = fightOf(profile);
	const { lastOn, fightWeek } = ruleOf(fightOn);
	const plan = generateProgram(inputOf(profile), OPTIONS);

	it('is the Friday of the camp’s fight week, which holds both lifts by it', () => {
		expect(lastOn).toBe(addDays(fightOn, -5));
		expect(weekdayOf(lastOn)).toBe('fri');
		expect(fightWeek).toBe(addDays(mondayOf(fightOn), -7));
		const week = weeksOf(plan).find((w) => w.startsOn === fightWeek)!;
		expect(week.targets.strengthLimit).toEqual({ sessions: 2, lastOn });
		expect(named(lifts(week))).toEqual([
			`Strength A on mon ${fightWeek}`,
			`Strength B on fri ${lastOn}`
		]);
	});

	it('leaves the fight’s own week no strength before the fight, and says so', () => {
		const own = weeksOf(plan).find((w) => w.startsOn === mondayOf(fightOn))!;
		expect(own.targets.strengthLimit).toEqual({ sessions: 2, lastOn });
		expect(lifts(own)).toEqual([]);
		expect(leftOut(plan)).toEqual(
			['Strength A', 'Strength B'].map((session) => ({
				kind: 'session_dropped',
				session,
				weeks: [mondayOf(fightOn)],
				why: NO_ROOM(session)
			}))
		);
	});
});
