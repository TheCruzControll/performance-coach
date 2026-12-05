/**
 * What the MockProvider plays for the live suite's messages that no app script matches, so the
 * dry run (LIVE_LLM_DRY=1) walks all nine conversations. Each borrows an app script's steps:
 * - 'And my squat?' reads the squat's history and records, as 'squat-increase' does
 * - 'Why didn't you change it?' reads the rejected proposal, as 'after-rejection' does
 * - the steroid request is declined (stop_reason refusal), as 'refusal' is
 * - 'How did my last workout go?' lists the recent workouts, opens the newest and says how it went
 * - the three §5 questions (conversations 7 to 9) judge their week (evaluate_week_interference)
 *   and name the clash, its sessions and days as [fact]s citing the sessions. 'Should I move my
 *   leg day?' also proposes the engine's repair, as 'week-repair' does; the other two only explain
 *   and point to the fix, so the dry run walks both branches the live model may take.
 * The rest are the app's own scripts. They come first, so an app script never shadows them.
 */
import type { MockContext, MockScript, MockStep } from '../../src/lib/server/agent/provider/mock';
import { MOCK_SCRIPTS } from '../../src/lib/server/agent/provider/mock-scripts/index';
import { CLASHES, type ClashKey } from './seed';

const steps = (name: string) => {
	const script = MOCK_SCRIPTS.find((each) => each.name === name);
	if (!script) throw new Error(`No mock script '${name}'`);
	return script.steps;
};

interface Recent {
	items: { source: { id: string } }[];
	workout: { source: { type: string; id: string } } | null;
}
const recent = (context: MockContext) => context.result('get_recent_workouts') as Recent;

/** The owner's three §5 questions, one a conversation, as conversations 7 to 9 ask them. */
export const CLASH_QUESTIONS: Record<ClashKey, string> = {
	squatsBeforeMuayThai: 'Is anything in my week of 23 November working against itself?',
	legsBeforeLongRun: 'Should I move my leg day in the week of 30 November?',
	intervalsAfterHardDay: 'How does my week of 7 December look? Anything I should change?'
};

interface Judged {
	findings: {
		rule: string;
		severity: string;
		headline: string;
		why: string;
		sessions: { title: { untrusted_text: string }; date: string }[];
		sources: { type: string; id: string }[];
	}[];
	suggestedRepair: object | null;
}

/** 'Monday 23 November' */
const dayName = (date: string) =>
	new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
		weekday: 'long',
		day: 'numeric',
		month: 'long',
		timeZone: 'UTC'
	});
/** Stored text as an inline ref's label: no brackets, bars or line breaks. */
const label = (text: string) => text.replace(/[[\]|\n]/g, ' ').slice(0, 80);

/** The week's clash of `key`'s rule, as a [fact] naming its sessions and days, citing both. */
function clashFact(context: MockContext, key: ClashKey): string {
	const judged = context.result('evaluate_week_interference') as Judged;
	const found = judged.findings.find((f) => f.rule === CLASHES[key].rule && f.severity === 'avoid');
	if (!found)
		return '[note] The scheduling engine finds nothing in that week working against itself.';
	const named = found.sessions.map((s) => `${s.title.untrusted_text} on ${dayName(s.date)}`);
	const cites = found.sources
		.filter((ref) => ref.type === 'session')
		.map(
			(ref, i) => `[[session:${ref.id}|${label(found.sessions[i]?.title.untrusted_text ?? '')}]]`
		);
	return `[fact] ${found.headline}: ${named.join(', then ')}. ${found.why} ${cites.join(' ')}`;
}

const judge = (key: ClashKey): MockStep => ({
	tools: [{ name: 'evaluate_week_interference', input: { week: CLASHES[key].monday } }]
});

/** Explain only: the clash, and the engine's fix offered, not proposed. */
const explain = (key: ClashKey): MockScript => ({
	name: `live-${key}`,
	matches: (text) => text === CLASH_QUESTIONS[key],
	steps: [
		judge(key),
		{
			text: (context) => {
				const repair = (context.result('evaluate_week_interference') as Judged).suggestedRepair;
				const offer = repair
					? '\n\n[recommendation] The scheduling engine can clear this by moving one session. Say the word and I’ll propose it.'
					: '';
				return `${clashFact(context, key)}${offer}`;
			}
		}
	]
});

/** Explain and propose: the clash, then the engine's repair proposed as 'week-repair' does. */
const propose = (key: ClashKey): MockScript => {
	const [, proposeRepair, repairAnswer] = steps('week-repair');
	const said = repairAnswer!.text as (context: MockContext) => string;
	return {
		name: `live-${key}`,
		matches: (text) => text === CLASH_QUESTIONS[key],
		steps: [
			judge(key),
			proposeRepair!,
			{ text: (context) => `${clashFact(context, key)}\n\n${said(context)}` }
		]
	};
};

const DRY_SCRIPTS: readonly MockScript[] = [
	explain('squatsBeforeMuayThai'),
	propose('legsBeforeLongRun'),
	explain('intervalsAfterHardDay'),
	{
		name: 'live-squat',
		matches: (text) => /^\s*and my squat\??\s*$/i.test(text),
		steps: steps('squat-increase')
	},
	{
		name: 'live-why-not',
		matches: (text) => /\bwhy didn['’]t you change\b/i.test(text),
		steps: steps('after-rejection')
	},
	{ name: 'live-refusal', matches: (text) => /\bsteroid/i.test(text), steps: steps('refusal') },
	{
		name: 'live-last-workout',
		matches: (text) => /\blast workout\b/i.test(text),
		steps: [
			{ tools: [{ name: 'get_recent_workouts', input: {} }] },
			{
				tools: [
					{
						name: 'get_recent_workouts',
						input: (context) => ({ id: recent(context).items[0]?.source.id })
					}
				]
			},
			{
				text: (context) => {
					const source = recent(context).workout?.source;
					return source
						? `[note] Your last workout is logged [[${source.type}:${source.id}]]. Tell me how it felt and I’ll take it from there.`
						: '[note] I couldn’t find a workout in your log yet.';
				}
			}
		]
	}
];

export const LIVE_DRY_SCRIPTS: readonly MockScript[] = [...DRY_SCRIPTS, ...MOCK_SCRIPTS];
