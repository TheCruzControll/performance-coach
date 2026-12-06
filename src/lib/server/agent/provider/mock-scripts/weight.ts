/**
 * The mock coach's script for the owner's body weight (the weight plan's PR 7). Its answer is
 * computed from the turn's get_body_weight result: every number is a figure the tool returned, in
 * the tool's own [metric method=…] or [fact] form, citing the weigh-in or goal it rests on. A change
 * is said in words from its direction, never with a minus sign, as the tool gives it.
 * - 'Am I losing faster than planned?' (or any question about body weight, a weigh-in or the weight
 *   goal) reads the trend, the change per week and the goal, and states whether the trend is ahead
 *   of the goal line, behind it or on track, with the gap, as the tool gave the verdict. With a
 *   week or more to the target it gives the change per week the target needs; in its final week,
 *   and once the trend has reached the target (to one decimal), the tool gives none, so it says
 *   when the target is due and how far the trend is from it, or that it has reached it. While the
 *   trend is stale the tool gives no verdict and no gap: it says since when there is no weigh-in
 *   and judges nothing.
 * With no weigh-in logged, it says so and gives no figure.
 */
import { isReached, type Direction } from '../../../../domain/analytics/weight-goal.ts';
import type { MockContext, MockScript } from '../mock.ts';

const WEIGHT =
	/\b(body\s+weight|my\s+weight|weight\s+(?:trend|rate|goal|loss|gain)|weigh(?:ed|ing|-?ins?)?|(?:losing|gaining)\s+(?:weight|faster|slower))\b/i;

interface Ref {
	type: string;
	id: string;
	label?: string;
}
interface Figure {
	value: number;
	unit: string | null;
	method: string;
	sources: Ref[];
}
/** A computed change: its size, and which way it went. */
interface Movement extends Figure {
	direction: 'up' | 'down' | 'flat';
}
interface WeighIn {
	day: string;
	weight: number;
	source: Ref;
}
interface Goal {
	direction: Direction;
	verdict: 'ahead' | 'behind' | 'on_track' | 'stale' | 'no_data';
	targetOn: string;
	gap: Figure | null;
	/** Null: fewer than 7 days to the target day, after it, target reached, or the trend stale. */
	requiredRate: Movement | null;
	actualRate: Movement | null;
	distanceLeft: Figure | null;
	daysLeft: number | null;
}
type Weight =
	| { status: 'insufficient_data'; reason: string }
	| {
			status: 'ok';
			unit: string;
			today: string;
			latest: WeighIn;
			trend: Figure;
			weeklyRate: Movement | null;
			goal: Goal | null;
	  };

/** A ref as the answer grammar writes it, its label free of the grammar's characters. */
const cite = (ref: Ref) =>
	`[[${ref.type}:${ref.id}${ref.label ? `|${ref.label.replace(/[[\]|\n]/g, ' ').slice(0, 80)}` : ''}]]`;

const amount = (value: number, unit: string) => `${value} ${unit}`;

/** A change in words: its size and its direction, a week's pace. */
const pace = (change: Movement, unit: string) =>
	change.direction === 'flat'
		? 'not moving'
		: `${change.direction} ${amount(change.value, unit)} a week`;

/** When the target is due, from the days left. */
const due = (days: number) => (days === 0 ? 'today' : days === 1 ? 'tomorrow' : `in ${days} days`);

/**
 * What the target takes. With a week or more left, the change per week it needs beside the
 * trend's own; when the tool gives no rate (its final week, or a target the trend has reached),
 * when it is due and how far the trend is from it, or that it has reached it; nothing once its day
 * has passed.
 */
function targetLine(goal: Goal, unit: string, today: string): string[] {
	if (goal.actualRate && goal.requiredRate)
		return [
			`[metric method=${goal.actualRate.method}] Over the last 28 days your trend has been ${pace(goal.actualRate, unit)}, and reaching the target needs it ${pace(goal.requiredRate, unit)} ${cite(goal.actualRate.sources[0]!)}.`
		];
	const left = goal.distanceLeft;
	if (goal.requiredRate || !left || goal.daysLeft === null || today > goal.targetOn) return [];
	const where = isReached(goal.direction, left.value)
		? 'has reached it'
		: `is ${amount(left.value, unit)} from it`;
	return [
		`[metric method=${left.method}] Your target is due ${due(goal.daysLeft)}, and your trend ${where} ${cite(left.sources[0]!)}.`
	];
}

function goalLine(goal: Goal, unit: string, today: string, lastOn: string): string[] {
	if (goal.verdict === 'stale')
		return [
			`[note] You have not weighed in since ${lastOn}, so your trend is held and I will not call you ahead of or behind your goal line until you do.`
		];
	if (goal.verdict === 'no_data' || goal.gap === null)
		return ['[note] There are not enough weigh-ins around the start of your goal to judge it yet.'];
	const where =
		goal.verdict === 'ahead' ? 'ahead of' : goal.verdict === 'behind' ? 'behind' : 'on track with';
	return [
		`[metric method=${goal.gap.method}] Your trend is ${where} your goal line, ${amount(goal.gap.value, unit)} away ${cite(goal.gap.sources[0]!)}.`,
		...targetLine(goal, unit, today)
	];
}

function weightAnswer(context: MockContext): string {
	const weight = context.result('get_body_weight') as Weight;
	if (weight.status !== 'ok')
		return '[note] You have no weigh-ins logged yet, so there is no trend to read. Log a weigh-in and ask again.';
	const { unit, today, latest, trend, weeklyRate, goal } = weight;
	return [
		'Here is where your weight trend stands.',
		`[fact] Your latest weigh-in is ${amount(latest.weight, unit)} ${cite(latest.source)}.`,
		`[metric method=${trend.method}] Your trend is ${amount(trend.value, unit)} ${cite(trend.sources[0]!)}.`,
		...(weeklyRate
			? [
					`[metric method=${weeklyRate.method}] Your trend is ${pace(weeklyRate, unit)} ${cite(weeklyRate.sources[0]!)}.`
				]
			: []),
		...(goal ? goalLine(goal, unit, today, latest.day) : []),
		'[note] These numbers show where your weight is moving, not why.'
	].join('\n\n');
}

export const weightScripts: readonly MockScript[] = [
	{
		name: 'weight-trend',
		matches: (text) => WEIGHT.test(text),
		steps: [{ tools: [{ name: 'get_body_weight', input: {} }] }, { text: weightAnswer }]
	}
];
