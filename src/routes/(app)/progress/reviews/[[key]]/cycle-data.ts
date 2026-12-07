/**
 * The cycle review as the screen shows it (CycleReview.svelte, and Parts.svelte for its pages),
 * arranged on the server from the stored snapshot and findings (domain/programming/review/cycle.ts)
 * and the block's progression as logged now (getCycleReviewView), so the screen computes nothing.
 * What the review says (its statement, rows and pages) is review-words.ts's; each section is a page
 * of its own, in this order:
 *
 * - goal progress: a card per goal and area
 * - strength progression: an estimated 1RM line per judged exercise (small multiples, at most
 *   PROGRESSION_MAX), each with its first and last session and the change in data-value (kg);
 *   with no progression (the block left the current version), the stored findings alone
 * - endurance progression: weekly distance over the block
 * - accumulated fatigue: load, ACWR with its caveat (SHOW_ACWR), RPE creep, soreness and sleep
 * - volume and intensity: planned against achieved hard sets per group, against the range
 * - exercise effectiveness: a table in words, each row leading to Keep or Rotate (the next
 *   block's directives, directivesFrom over the same snapshot)
 * - adherence by week and weekday, and the deload need
 */
import { addDays, daysBetween, mondayOf, type IsoDate } from '#lib/domain/calendar.ts';
import { METRICS } from '#lib/domain/analytics/metrics.ts';
import { countedWeeks, type WeekRange } from '#lib/domain/analytics/periods.ts';
import type { Finding, FindingLevel } from '#lib/domain/programming/review/brief.ts';
import type { CycleReviewSnapshot } from '#lib/domain/programming/review/cycle-snapshot.ts';
import { directivesFrom } from '#lib/domain/programming/review/directives.ts';
import { plural } from '#lib/domain/programming/review/weekly.ts';
import { MUSCLE_GROUP_LABEL } from '#lib/domain/training/vocabulary.ts';
import { cleanFloat, convertWeight, fromMetres, NBSP } from '#lib/domain/units.ts';
import type {
	CycleProgression,
	CycleReviewView,
	ReviewListItem
} from '#lib/server/services/reviews/index.ts';
import { rangeTable } from '#lib/ui/charts/bar-model.ts';
import { lineTable, type LineChartData } from '#lib/ui/charts/line-model.ts';
import { SERIES_TOKEN } from '#lib/ui/charts/palette.ts';
import { shortDate } from '#lib/ui/program/words.ts';
import { dayMonth, slotWords } from '../../progress-words.ts';
import type { Narration } from './load.ts';
import type { NextCycleView } from './next-cycle-data.ts';
import { nextBlockFact, type NextBlockFact } from './next-block-facts.ts';
import {
	BLOCK_STALE_WORDS,
	blockDetailLines,
	blockParts,
	blockSpan,
	blockStatement,
	blockTitle,
	exercisesPage,
	goalsPage,
	leadLift,
	sessionsValue,
	type DetailLine,
	type ExercisesPage,
	type GoalsPage,
	type PartWords,
	type SessionCounts
} from './review-words.ts';
import { item, type ItemView, type LineChartView, type SectionView } from './sections.ts';

/**
 * Decision (m6-plan open question 'ACWR'): shown, with its caveat in view, as planned. False
 * leaves it out of the cycle review.
 */
export const SHOW_ACWR = true;

/** The most lifts drawn as small multiples: the most sessions first. */
export const PROGRESSION_MAX = 6;

export const CYCLE_SECTION_TITLE = {
	goals: 'Goal progress',
	strength: 'Strength progression',
	endurance: 'Endurance progression',
	fatigue: 'Accumulated fatigue',
	volume: 'Volume and intensity',
	effectiveness: 'Exercise effectiveness',
	adherence: 'Adherence and deload'
} as const;
export type CycleSectionId = keyof typeof CYCLE_SECTION_TITLE;

export const cycleKey = (id: string) => `c-${id}`;

const tick = (on: IsoDate) => slotWords(on, 'week', false).tick;

export interface CycleReviewData {
	kind: 'cycle';
	id: string;
	key: string;
	/** The block's name ('Base'); null before M6, which stored none. */
	name: string | null;
	/** 'Base block' (review-words.ts blockTitle): the top line's, the list's and the document's. */
	title: string;
	/** 'Four weeks, 5 October to 1 November', the detail page's subline; null with no dates. */
	span: string | null;
	/** How many weeks the block spans, for the reading's being-written words; null before M6. */
	weeks: number | null;
	summary: string;
	legacy: boolean;
	/**
	 * What the block came to, one sentence (review-words.ts blockStatement): 'Base is done. Build is
	 * ready to start'; a legacy review's is its stored summary.
	 */
	statement: string;
	/** Sessions done against planned, from the snapshot; null for a legacy review. */
	counts: SessionCounts | null;
	/** The Sessions row's value ('23 of 24'); null for a legacy review, which has no row. */
	sessions: string | null;
	/** The lift with the most sessions (spec 4.4), 'Back squat' and 'Up 5 kg'; null with no progression. */
	leadLift: { name: string; value: string } | null;
	adherence: {
		pct: number | null;
		text: string | null;
		level: FindingLevel;
		words: string;
		counts: { label: string; value: number; words: string }[];
	} | null;
	sections: SectionView[];
	/** Training logged in the block since it was computed (no Refresh: it shows the block as it was). */
	stale: string | null;
	writeUp: string | null;
	/** The write-up as the screen first shows it (load.ts loadReviews); absent before M6. */
	narration?: Narration;
	/** The next block to decide, or what was decided (next-cycle-data.ts); null with neither. */
	next: NextCycleView | null;
	/** What the review says of the next block once decided (next-block-facts.ts). */
	nextFact: NextBlockFact | null;
	/** The block in detail's lines (D2), each opening its page; none for a review written before M6. */
	detail: DetailLine[];
	/** Goals, as the block sees them (D3); null for a legacy review. */
	goals: GoalsPage | null;
	/** Exercises to keep or swap (D4); null with none judged. */
	exercises: ExercisesPage | null;
	/**
	 * Every page of the review, the detail first (`?part=`): what +page.ts allows (any other is the
	 * 404 page) and what each says (review-words.ts blockParts).
	 */
	parts: PartWords[];
}

const WATCH: readonly FindingLevel[] = ['low', 'watch'];

function section(
	id: CycleSectionId,
	found: Finding[],
	items: ItemView[],
	more: Partial<SectionView> = {}
): SectionView {
	const f = found.find((x) => WATCH.includes(x.verdict.level)) ?? found[0];
	return {
		id,
		title: CYCLE_SECTION_TITLE[id],
		verdict: f
			? { level: f.verdict.level, words: `${f.label}: ${f.verdict.words}` }
			: { level: 'neutral', words: 'Nothing to judge this block' },
		items,
		chart: null,
		...more
	};
}

const number = (n: number) => cleanFloat(n, 1).toLocaleString('en-US');

/**
 * The block's weeks a figure said "a week" counts (v2/17a, 4.7): Progress's rule (countedWeeks,
 * decisions 2026-12-05), over the block's Mondays and the owner's first activity ever. A week before
 * the Monday of that first activity is before the owner began, not a week off, so it is left out; a
 * week off after it counts as 0. Null when there is none to count (the owner has logged nothing, or
 * began after the block), which leaves every week of the block in: a review of a block always has
 * weeks to say. The stored snapshot is not changed.
 */
export function blockCountedWeeks(
	block: Pick<CycleReviewSnapshot['block'], 'from' | 'to'>,
	firstActivity: IsoDate | null
): WeekRange | null {
	const [from, last] = [mondayOf(block.from), mondayOf(block.to)];
	return countedWeeks(
		{ from, to: addDays(last, 6), count: daysBetween(from, last) / 7 + 1 },
		firstActivity
	);
}

/**
 * What the hard-sets chart's chip says the mean is over: the block, when every one of its weeks is
 * counted (or none could be told apart, `counted` null), else the week the count starts from, which
 * the weeks before it, left out as before the owner began, are not in.
 */
export function meanChip(
	counted: WeekRange | null,
	block: Pick<CycleReviewSnapshot['block'], 'from'>
) {
	return counted === null || counted.from <= mondayOf(block.from)
		? 'Weekly mean over the block'
		: `Weekly mean from the week of ${dayMonth(counted.from)}`;
}

/** A weekly figure's week is counted: on or after the first counted Monday, or all of them. */
const isCounted = (counted: WeekRange | null, weekStartsOn: IsoDate) =>
	counted === null || weekStartsOn >= counted.from;

/** One lift's estimated 1RM per session, in the profile's unit. */
function liftChart(
	name: string,
	points: CycleProgression['lifts'][number]['points'],
	units: CycleProgression['units']
): LineChartView {
	const unit = units.weight;
	const shown = (kg: number) => cleanFloat(convertWeight(kg, 'kg', unit), 1);
	const data: LineChartData = {
		title: `${name} estimated 1RM`,
		unit,
		slots: points.map((p) => ({ tick: tick(p.on), label: `Session on ${shortDate(p.on)}` })),
		series: [
			{
				key: 'e1rm',
				label: name,
				token: SERIES_TOKEN.strength,
				points: points.map((p) => ({
					value: shown(p.kg),
					text: number(shown(p.kg)),
					kind: 'estimated'
				}))
			}
		]
	};
	const [a, b] = [shown(points[0]!.kg), shown(points.at(-1)!.kg)];
	// Decided on the figure the words show, as review-words.ts wayOf does: a change too small to show
	// is not 'Up 0 kg'.
	const size = number(Math.abs(b - a));
	const level = !(Number.parseFloat(size.replaceAll(',', '')) > 0);
	const way = level ? 'Unchanged,' : b > a ? 'Up' : 'Down';
	const by = level ? '' : ` ${size}${NBSP}${unit}`;
	return {
		body: 'line',
		data,
		title: data.title,
		context: ['The block', 'Estimated', 'Per session'],
		summary: `${way}${by} from the first session to the last: ${number(a)} to ${number(b)}${NBSP}${unit}.`,
		table: lineTable(data, 'Session')
	};
}

/**
 * Weekly distance over the block, in the profile's unit. It draws every week of the block, as the
 * stored First week, Last week and Weekly mean beside it count them; `counted` only marks where a
 * figure said "a week" starts (countedFrom, read by review-words.ts).
 */
function distanceChart(
	weeks: NonNullable<CycleProgression['distance']>,
	units: CycleProgression['units'],
	counted: WeekRange | null
): LineChartView {
	const unit = units.distance;
	const shown = (m: number) => cleanFloat(fromMetres(m, unit), 1);
	const data: LineChartData = {
		title: 'Weekly distance',
		unit,
		slots: weeks.map((w) => slotWords(w.weekStartsOn, 'week', false)),
		series: [
			{
				key: 'distance',
				label: 'Distance',
				token: SERIES_TOKEN.running,
				points: weeks.map((w) => ({ value: shown(w.metres), text: number(shown(w.metres)) }))
			}
		]
	};
	const total = shown(weeks.reduce((sum, w) => sum + w.metres, 0));
	const [first, last] = [shown(weeks[0]!.metres), shown(weeks.at(-1)!.metres)];
	const countedFrom = Math.max(
		0,
		weeks.findIndex((w) => isCounted(counted, w.weekStartsOn))
	);
	return {
		body: 'line',
		data,
		title: data.title,
		context: ['The block', 'Calculated', 'Per week'],
		summary: `${number(total)}${NBSP}${unit} over the block: ${number(first)}${NBSP}${unit} in its first week, ${number(last)}${NBSP}${unit} in its last.`,
		table: lineTable(data),
		countedFrom
	};
}

/** The cycle review's sections, in screen order; one with nothing to show is left out. */
export function cycleSections(view: CycleReviewView): SectionView[] {
	const snapshot = view.snapshot;
	if (!snapshot) return [];
	const findings = snapshot.brief.findings;
	const byId = new Map(findings.map((f) => [f.id, f]));
	const starts = (...prefixes: string[]) =>
		findings.filter((f) => prefixes.some((p) => f.id === p || f.id.startsWith(`${p}:`)));
	const nameOf = (exercise: string) =>
		byId.get(`effectiveness:${exercise}`)?.label.replace(/ \(main lift\)$/, '') ?? 'Exercise';
	const sections: SectionView[] = [];

	const goals = starts('goals');
	sections.push(
		section(
			'goals',
			goals,
			goals.map((f) => item(f)),
			goals.length
				? {}
				: {
						verdict: {
							level: 'neutral',
							words: 'No active goals: set one in your profile to see its progress here'
						}
					}
		)
	);

	const progression = view.progression;
	const lifts = (progression?.lifts ?? [])
		.toSorted((a, b) => b.points.length - a.points.length)
		.slice(0, PROGRESSION_MAX);
	const strength = starts('verdicts:strength', 'verdicts:e1rm');
	// A block that left the current version has no progression to draw: its findings stay.
	if (!progression || !lifts.length) {
		if (strength.length)
			sections.push(
				section(
					'strength',
					strength,
					strength.map((f) => item(f))
				)
			);
	} else {
		const unit = progression.units.weight;
		const words = (kg: number) => `${number(convertWeight(kg, 'kg', unit))}${NBSP}${unit}`;
		const liftItems = lifts.map(({ exercise, points }): ItemView => {
			const [first, last] = [points[0]!.kg, points.at(-1)!.kg];
			return {
				id: `progression:${exercise}`,
				label: `${nameOf(exercise)} estimated 1RM`,
				words: byId.get(`effectiveness:${exercise}`)?.verdict.words ?? '',
				figures: [
					{ label: 'First session', words: words(first), value: first },
					{ label: 'Last session', words: words(last), value: last },
					{
						label: 'Change',
						words: `${last < first ? '−' : '+'}${words(Math.abs(last - first))}`,
						value: cleanFloat(last - first, 2)
					}
				],
				reasons: []
			};
		});
		sections.push(
			section(
				'strength',
				strength,
				[...strength.filter((f) => f.id === 'verdicts:strength').map((f) => item(f)), ...liftItems],
				{
					charts: lifts.map((l) => liftChart(nameOf(l.exercise), l.points, progression.units))
				}
			)
		);
	}

	const counted = blockCountedWeeks(snapshot.block, view.firstActivity);
	const mileage = starts('verdicts:mileage');
	if (mileage.length || progression?.distance)
		sections.push(
			section(
				'endurance',
				mileage,
				mileage.map((f) => item(f)),
				{
					charts: progression?.distance
						? [distanceChart(progression.distance, progression.units, counted)]
						: []
				}
			)
		);

	const fatigue = starts('fatigue', 'recovery').filter(
		(f) => f.id !== 'fatigue:deload' && (SHOW_ACWR || f.id !== 'fatigue:acwr')
	);
	sections.push(
		section(
			'fatigue',
			fatigue,
			fatigue.map((f) => {
				const shown = item(f, f.id === 'fatigue' ? snapshot.fatigue.reasons : []);
				return f.id === 'fatigue:acwr' && METRICS.acwr.caveat
					? { ...shown, reasons: [METRICS.acwr.caveat] }
					: shown;
			})
		)
	);

	const volume = starts('volume');
	const groups = Map.groupBy(
		snapshot.volume.filter((r) => r.target && isCounted(counted, r.weekStartsOn)),
		(r) => r.group
	);
	const mean = (values: number[]) =>
		cleanFloat(values.reduce((a, b) => a + b, 0) / values.length, 1);
	const bar = (value: number) => ({ value, text: number(value) });
	const rows = [...groups].map(([group, weeks]) => {
		const planned = weeks.filter((w) => w.planned !== null).map((w) => w.planned!);
		return {
			key: group,
			label: MUSCLE_GROUP_LABEL[group],
			value: bar(mean(weeks.map((w) => w.achieved))),
			range: [mean(weeks.map((w) => w.target![0])), mean(weeks.map((w) => w.target![1]))] as const,
			planned: planned.length ? bar(mean(planned)) : null
		};
	});
	const within = rows.filter(
		(r) => r.value.value >= r.range[0] && r.value.value <= r.range[1]
	).length;
	const setsData = {
		title: 'Hard sets a week by muscle group',
		unit: 'sets',
		token: SERIES_TOKEN.hypertrophy,
		rows
	};
	sections.push(
		section(
			'volume',
			volume,
			volume.map((f) => item(f)),
			{
				chart: rows.length
					? {
							body: 'range',
							data: setsData,
							title: setsData.title,
							context: [
								meanChip(counted, snapshot.block),
								'Against your target ranges',
								'Calculated'
							],
							summary: `${within} of ${plural(rows.length, 'group')} within range on average.`,
							table: rangeTable(setsData)
						}
					: null
			}
		)
	);

	if (snapshot.effectiveness.length) {
		const { keep, rotate } = directivesFrom({ snapshot, running: null }, null, []);
		const action = new Map([
			...keep.map((k) => [k.exercise, `Keep · ${k.reason}`] as const),
			...rotate.map((r) => [r.exercise, `Rotate · ${r.reason}`] as const)
		]);
		sections.push(
			section('effectiveness', [], [], {
				verdict: {
					level: rotate.length ? 'watch' : 'good',
					words: `${plural(keep.length, 'exercise')} to keep, ${rotate.length} to rotate`
				},
				table: {
					rowHeader: 'Exercise',
					columns: [{ label: 'How it did' }, { label: 'Next block' }],
					rows: starts('effectiveness').map((f) => ({
						label: f.label,
						values: [f.verdict.words, action.get(f.id.slice('effectiveness:'.length)) ?? 'Keep']
					}))
				}
			})
		);
	}

	const deload = byId.get('fatigue:deload');
	const adherence = [...(deload ? [deload] : []), ...starts('adherence:week', 'adherence:weekday')];
	sections.push(
		section(
			'adherence',
			adherence,
			adherence.map((f) => item(f))
		)
	);
	return sections;
}

/**
 * The next block's name, for the exercises page: the default preview's while it is to decide, the
 * snapshot's once it is planned; null when neither names one.
 */
function nextBlockName(view: CycleReviewView): string | null {
	return (
		view.previews[0]?.block.name.trim() ||
		(view.decision.state === 'applied' ? view.snapshot?.next?.name.trim() : null) ||
		null
	);
}

/**
 * A cycle review as the screen shows it: `items` is the list page (a legacy review's dates and name),
 * `next` its next-block card (nextCycleView) and `today` the owner's day, for the title's year.
 */
export function cycleReviewData(
	view: CycleReviewView,
	items: readonly ReviewListItem[],
	{ next = null, today }: { next?: NextCycleView | null; today?: IsoDate } = {}
): CycleReviewData {
	const { snapshot, review, decision } = view;
	const self = items.find((i) => i.id === review.id);
	const from = snapshot?.block.from ?? self?.startsOn ?? null;
	const to = snapshot?.block.to ?? self?.endsOn ?? null;
	const found = snapshot?.brief.findings.find((f) => f.id === 'adherence');
	const counts = snapshot?.adherence ?? null;
	const sections = cycleSections(view);
	const words = { legacy: view.legacy, summary: review.summary, snapshot, sections, next };
	const goals = snapshot && !view.legacy ? goalsPage(snapshot) : null;
	const exercises =
		snapshot && !view.legacy
			? exercisesPage(
					snapshot,
					view.previews[0]?.decisions ?? [],
					nextBlockName(view),
					next?.state === 'open'
				)
			: null;
	return {
		kind: 'cycle',
		id: review.id,
		key: cycleKey(review.id),
		name: snapshot?.block.name ?? null,
		title: blockTitle(
			snapshot?.block.name ?? self?.name ?? null,
			from,
			today ?? to ?? from ?? '1970-01-01'
		),
		span: from && to ? blockSpan(from, to) : null,
		weeks: snapshot?.block.weeks ?? null,
		summary: review.summary,
		legacy: view.legacy,
		statement: blockStatement(words),
		counts: counts && { completed: counts.completed, planned: counts.planned },
		sessions: sessionsValue(counts),
		leadLift: leadLift(sections),
		adherence:
			found && counts
				? {
						pct: counts.pct,
						text: counts.pct === null ? null : (found.figures[0]?.words ?? null),
						level: found.verdict.level,
						words: found.verdict.words,
						counts: (['planned', 'completed', 'skipped', 'missed'] as const).map((k) => ({
							label: k[0]!.toUpperCase() + k.slice(1),
							value: counts[k],
							words: plural(counts[k], 'session')
						}))
					}
				: null,
		sections,
		stale: view.stale ? BLOCK_STALE_WORDS : null,
		writeUp: view.writeUp.state === 'written' ? view.writeUp.text : null,
		next,
		nextFact: nextBlockFact(next, decision.state === 'applied' ? decision.versionNumber : null),
		detail: blockDetailLines(words),
		goals,
		exercises,
		parts: blockParts(words, { goals, exercises })
	};
}
