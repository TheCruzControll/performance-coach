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
 */
import { describe, expect, it } from 'vitest';
import { addDays, weekdayOf } from '../calendar';
import type { IsoDate } from '../calendar';
import { CATALOGUE } from '../exercises/index';
import type { TrainingProfile } from '../profile/types';
import type { ReplanDirective } from '../training/replan';
import type { BlockPlan, ProgramPlan, SessionPlan } from '../training/types';
import { evaluateWeek } from './evaluate/week';
import { generateProgram } from './generate';
import { buildProgrammingInput } from './input';
import { nextBlockDates } from './next-block/dates';
import { generateNextBlock } from './next-block/generate';
import { nextBlockInput } from './next-block/input';
import { generateReplan, replanSkeleton } from './periodisation/replan';
import { eventKindOf } from './priority/weights';
import type { CycleDirectives } from './review/directives';
import { RULE_BY_ID } from './rules/registry/index';
import { SCENARIO_START, SCENARIOS, scenarioDay } from './scenarios';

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
					expect(String(d.evidence.reason)).toMatch(/^the fight’s day is kept free, and /);
					for (const at of weeksCited(plan, d.refs)) {
						expect(fightOn >= at.startsOn && fightOn <= at.endsOn, at.startsOn).toBe(true);
					}
				}
			}
		});
	});
});

describe('a Tuesday fight in week 3, on a class day', () => {
	const profile = story(3, 1);
	const fightOn = fightOf(profile);

	it('leaves out the easy run the fight’s day held beside the class, and says why', () => {
		const plan = generateProgram(inputOf(profile), MONDAY);
		const week = plan.blocks.flatMap((b) => b.weeks).find((w) => w.startsOn === scenarioDay(3, 0))!;
		// The class stays on its day: the owner's commitment, never moved by the plan.
		expect(week.sessions.filter((s) => s.date === fightOn).map((s) => s.source)).toEqual([
			'commitment'
		]);
		expect(leftOut(plan).map((d) => [d.kind, d.refs, d.evidence, d.why])).toEqual([
			[
				'session_dropped',
				['blocks.0.weeks.2'],
				{
					session: 'Easy run',
					reason: 'the fight’s day is kept free, and no other day is left this week'
				},
				'The week has no room for Easy run: the fight’s day is kept free, and no other day is left this week. Lower-priority sessions give way first.'
			]
		]);
		expect(RULE_BY_ID.get('fight_camp.fight_day')?.area).toBe('fight-camp');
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
});
