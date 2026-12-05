/**
 * A week's findings as Train shows them (m7/04 train-week-findings): evaluateWeek over the week
 * as the store holds it, in calm words, for the session cards and the week line. Imported by path:
 * services/index.ts does not re-export it, and the folder has no index file.
 *
 * - It reads the week and the Sunday before it (a clash can cross the weekend) through M3's
 *   repository, one query at a time, and maps them as every program read does (toStoredSessions).
 *   The owner's own exercises supply their traits; skipped sessions are left out by the judge.
 *   On the pool, the evaluation context's reads (one transaction, context.ts) run beside these, on
 *   a connection of their own; on a transaction or one client, after them.
 * - Only what the owner can still act on is shown: a finding on days still ahead, on its sessions
 *   dated today or later that are not done yet, at most MAX_SHOWN of them, avoid first.
 * - The scheduler's dry-run fix ('Moving Lower A to Friday clears this.', clearingMoves) is only
 *   ever shown on a heads-up, so it is worked out only when a heads-up is among the findings: a
 *   week whose clashes are all explained trade-offs runs no dry run.
 * - Owner-scoped: the version is read from the owner's active program by number, so another
 *   owner's version is not found and nothing of theirs is read.
 */
import { addDays, weekdayOf, type IsoDate } from '../../../domain/calendar';
import {
	SYSTEMS,
	type Finding,
	type LoadSystem,
	type WeekEvaluation
} from '../../../domain/programming/evaluate/types';
import { evaluateWeek, type PriorityHint } from '../../../domain/programming/evaluate/week';
import { catalogueTraits, type TraitsOf } from '../../../domain/programming/interference';
import type { FatigueDay } from '../../../domain/programming/load/fatigue';
import type { FatigueLevel } from '../../../domain/programming/rules/fatigue';
import { repairWeek, type RepairResult } from '../../../domain/programming/schedule/repair';
import { WEEKDAY_INFO } from '../../../domain/profile/catalog';
import { readsTogether } from '../../db';
import { createProgramsRepository } from '../../db/repositories/programs';
import { measure } from '../../observability/timing';
import { getExercisesByIds } from '../exercises/index';
import { toStoredSessions, type StoredSession } from '../programs/mapping';
import { resolveDeps, TrainingNotFoundError, type TrainingDeps } from '../training/shared';
import {
	createContextCache,
	weekContextOf,
	type ContextCache,
	type ContextDeps,
	type EvaluationContext
} from './context';

/** A finding on one session's card, in words: its kind, what and where, and the rule's reason. */
export interface FindingNote {
	/** caution only for an avoid finding nobody explained, or the owner's own move. */
	tone: 'neutral' | 'caution';
	label: string;
	/** The finding's own words, the same on every card it names: 'Heavy lower body … hard Muay Thai'. */
	headline: string;
	/** The line as the card shows it, label first: 'Heads-up · Heavy lower body … · You moved this here'. */
	text: string;
	/** The rule's reason, then why the week keeps it, when it does. */
	why: string;
}

export interface WeekFindingsView {
	grade: WeekEvaluation['grade'];
	/** The week line, counting the findings shown; null for a week that has ended. */
	summary: string | null;
	/** By session lineage: the note on each card a finding shown names. */
	notes: Record<string, FindingNote>;
	/** Each day of the week in the load model, for the coach and the timeline (Train shows none). */
	days: DayFatigue[];
}

/** A day's fatigue by system, in words, at the end of the day. */
export interface DayFatigue {
	date: IsoDate;
	/** 'Fresh', 'Elevated' or 'Overloaded', by system. */
	levels: Record<LoadSystem, string>;
	source: FatigueDay['source'];
}

/** A fatigue level in words. */
export const LEVEL_WORDS: Record<FatigueLevel, string> = {
	fresh: 'Fresh',
	elevated: 'Elevated',
	overloaded: 'Overloaded'
};

export interface EvaluationDeps extends TrainingDeps, Omit<ContextDeps, 'db'> {
	/** The request's or batch's contexts (createContextCache): one of its own unless given. */
	contexts?: ContextCache;
}

export interface WeekAt {
	/** The version's number in the owner's active program. */
	version: number;
	/** The week's Monday. */
	weekStartsOn: IsoDate;
	/** The owner's today: what came before it is past. */
	today: IsoDate;
	/** The generator's priority trade-offs on the week's sessions (explain.ts), newest first. */
	tradeoffs?: readonly TradeoffDecision[];
}

/** A priority_tradeoff decision: its sentence and the lineages it names. */
export interface TradeoffDecision {
	why: string;
	affected: readonly string[];
}

/**
 * Each trade-off as the judge's hint (m7/14): it becomes the resolution of the finding that
 * names a session it affected, so the card says why the week keeps the clash. A session keeps
 * only its newest trade-off: the judge reads its hints in its own order.
 */
export function tradeoffHints(tradeoffs: readonly TradeoffDecision[]): PriorityHint[] {
	const hints = new Map<string, PriorityHint>();
	for (const { why, affected } of tradeoffs) {
		for (const lineage of affected) {
			if (!hints.has(lineage))
				hints.set(lineage, { kind: 'priority_tradeoff', lineage, text: why });
		}
	}
	return [...hints.values()];
}

/**
 * Decision (m7-plan, train-week-findings; owner open question on Train's findings): the most
 * findings a week shows, avoid first. The week line counts the same ones, so it never names a
 * finding the cards do not show.
 */
export const MAX_SHOWN = 3;

/**
 * The words a note opens with (m7-plan: words carry the meaning, never a colour alone):
 * - headsUp: an avoid rule broken on a day ahead with no reason given, or the owner's own move
 * - yourMove: advice (a prefer rule) the owner may act on
 * - tradeOff: kept for a stated reason: a commitment, a goal's priority, or no free day
 */
export const NOTE_LABEL = {
	headsUp: 'Heads-up',
	yourMove: 'Your move',
	tradeOff: 'Trade-off, explained'
} as const;

/** 'Lower A', 'Lower A and Easy run', 'A, B and C'; '' for none. */
const andList = (names: readonly string[]) =>
	names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names.join('');

function labelOf({ severity, resolution }: Finding): Pick<FindingNote, 'label' | 'tone'> {
	if (resolution && resolution.kind !== 'owner_moved') {
		return { label: NOTE_LABEL.tradeOff, tone: 'neutral' };
	}
	if (resolution || severity === 'avoid') return { label: NOTE_LABEL.headsUp, tone: 'caution' };
	return { label: NOTE_LABEL.yourMove, tone: 'neutral' };
}

/** Where the finding's other sessions sit from this one: 'After Lower A the day before'. */
function whereOf(finding: Finding, lineage: string, moved: boolean): string {
	if (moved) return 'You moved this here';
	const at = finding.sessions.findIndex((s) => s.lineage === lineage);
	const self = finding.sessions[at]!;
	const names = (pick: (s: Finding['sessions'][number], i: number) => boolean) =>
		andList(finding.sessions.filter((s, i) => i !== at && pick(s, i)).map((s) => s.title));
	const before = names((s, i) => s.date < self.date || (s.date === self.date && i < at));
	if (before) {
		const day = finding.sessions.some((s) => s.date < self.date)
			? 'the day before'
			: 'the same day';
		return `After ${before} ${day}`;
	}
	const after = names((s) => s.date > self.date);
	return after ? `The day before ${after}` : `Before ${names(() => true)} the same day`;
}

/** The line for the findings on the cards: '1 heads-up this week', 'No clashes ahead this week'. */
function summaryOf(shown: readonly Finding[], current: boolean): string {
	const tradeOffs = shown.filter((f) => labelOf(f).label === NOTE_LABEL.tradeOff).length;
	const headsUps = shown.length - tradeOffs;
	const parts = [
		...(headsUps ? [`${headsUps} heads-up${headsUps > 1 ? 's' : ''} this week`] : []),
		...(tradeOffs ? [`${tradeOffs} trade-off${tradeOffs > 1 ? 's' : ''}, explained`] : [])
	];
	if (parts.length) return parts.join(' and ');
	return current ? 'No clashes ahead this week' : 'No clashes this week';
}

/** The week's days in the load model, each system's level in words. */
const daysOf = (days: readonly FatigueDay[], monday: IsoDate): DayFatigue[] =>
	days
		.filter((d) => d.date >= monday && d.date <= addDays(monday, 6))
		.map((d) => ({
			date: d.date,
			levels: Object.fromEntries(
				SYSTEMS.map((s) => [s, LEVEL_WORDS[d.systems[s].level]])
			) as Record<LoadSystem, string>,
			source: d.source
		}));

/** A move the scheduler would make to clear a finding: the session, and the day it goes to. */
export interface ClearingMove {
	lineage: string;
	title: string;
	to: IsoDate;
}

/**
 * The scheduler's dry-run fix for each actionable avoid finding (repairWeek), by the finding it
 * clears. It may move the owner's own moves (keepOwnerMoves false), only sessions still ahead and
 * not done, and only as an M3 move. Train's 'clears this' and the Move sheet's day both read it.
 */
export function clearingMoves(
	sessions: readonly StoredSession[],
	context: EvaluationContext,
	options: { open: IsoDate[]; today: IsoDate; done: ReadonlySet<string>; traitsOf: TraitsOf },
	monday: IsoDate
): Map<Finding, ClearingMove> {
	let repaired: RepairResult<StoredSession>;
	try {
		repaired = repairWeek(sessions, {
			open: options.open,
			priorities: context.priorities,
			load: {
				from: context.load.from,
				// Planned before the Sunday before `monday` (the week's Monday): that Sunday's sessions
				// are in `sessions`, and repairWeek adds those to the load itself.
				planned: context.load.planned.filter((s) => s.date < addDays(monday, -1)),
				logged: context.load.logged
			},
			...(context.weekKind && { week: { kind: context.weekKind } }),
			events: context.events,
			preferredTimes: context.preferredTimes,
			...(context.level && { level: context.level }),
			today: options.today,
			keepOwnerMoves: false,
			completed: [...options.done],
			traitsOf: options.traitsOf
		});
	} catch {
		// The fix is a suggestion: a week the scheduler cannot repair keeps its findings, without one.
		return new Map<Finding, ClearingMove>();
	}
	const moved = new Set(repaired.ops.map((op) => op.sessionLineage));
	const out = new Map<Finding, ClearingMove>();
	for (const finding of repaired.before.evaluation.findings) {
		if (finding.severity !== 'avoid' || !finding.actionable) continue;
		const named = new Set(finding.sessions.map((s) => s.lineage));
		const action = repaired.actions.find(
			(a) =>
				a.rule === finding.rule &&
				a.to !== null &&
				a.session.lineage !== undefined &&
				named.has(a.session.lineage) &&
				moved.has(a.session.lineage)
		);
		if (action) {
			const { lineage, title } = action.session;
			out.set(finding, { lineage: lineage!, title, to: action.to!.date });
		}
	}
	return out;
}

/** clearingMoves as a sentence by each finding: 'Moving Lower A to Monday clears this.' */
function suggestionsOf(...args: Parameters<typeof clearingMoves>): Map<Finding, string> {
	const out = new Map<Finding, string>();
	for (const [finding, { title, to }] of clearingMoves(...args)) {
		out.set(finding, `Moving ${title} to ${WEEKDAY_INFO[weekdayOf(to)].label} clears this.`);
	}
	return out;
}

/** The owner's own exercises in `sessions` by id, after the catalogue's. */
async function traitsFor(ownerId: string, sessions: readonly StoredSession[], deps: TrainingDeps) {
	const ids = sessions.flatMap((s) =>
		s.kind === 'strength'
			? s.exercises.flatMap(({ exercise }) => ('customId' in exercise ? [exercise.customId] : []))
			: []
	);
	const custom = ids.length ? await getExercisesByIds(ownerId, ids, deps) : new Map();
	const traitsOf: TraitsOf = (ref) =>
		'key' in ref ? catalogueTraits(ref) : custom.get(ref.customId);
	return traitsOf;
}

/** The week `at` names judged, in Train's words. TrainingNotFoundError: no such version. */
export async function getWeekEvaluation(
	ownerId: string,
	at: WeekAt,
	deps: EvaluationDeps = {}
): Promise<WeekFindingsView> {
	return (await getWeekFindings(ownerId, at, deps)).view;
}

/**
 * getWeekEvaluation's view, and the headlines of the findings its notes place (avoid first, at
 * most MAX_SHOWN): what the coach's week block says (turn-facts.ts).
 */
export async function getWeekFindings(
	ownerId: string,
	{ version, weekStartsOn, today, tradeoffs = [] }: WeekAt,
	deps: EvaluationDeps = {}
): Promise<{ view: WeekFindingsView; headlines: string[] }> {
	const { db } = resolveDeps(deps);
	const contexts = deps.contexts ?? createContextCache(ownerId, { ...deps, db });
	return measure('periodisation', async () => {
		const repo = createProgramsRepository(db);
		const found = await repo.currentProgram(ownerId, version);
		if (!found) throw new TrainingNotFoundError('program version');
		const at = { versionId: found.version.id, weekStartsOn, today };
		// On the pool the context's reads start now, beside the week's, on their own connection;
		// on a transaction or one client they wait for them. The default cache never rejects; a
		// caller's own may, so a week read that throws first must not leave this one unhandled.
		const reading = readsTogether(db) ? contexts.get(at) : null;
		void reading?.catch(() => {});
		const sunday = addDays(weekStartsOn, -1);
		const weekEnd = addDays(weekStartsOn, 6);
		const weeks = (await repo.versionWeeks(found.version.id)).filter(
			(w) => w.startsOn <= weekEnd && w.endsOn >= sunday
		);
		const rows = weeks.length ? await repo.weekSessions(weeks.map((w) => w.id)) : null;
		const sessions = rows
			? [...toStoredSessions(rows).values()].filter((s) => s.date >= sunday && s.date <= weekEnd)
			: [];
		const ahead = sessions.filter((s) => s.date >= today && s.date >= weekStartsOn);
		const done = await repo.completedLineages(
			ownerId,
			ahead.map((s) => s.lineage)
		);
		const openDates = Array.from({ length: 7 }, (_, i) => addDays(weekStartsOn, i)).filter(
			(date) => date >= today
		);
		// Without a context (its reads failed, recorded), the week is judged by checkWeek alone.
		const context = await (reading ?? contexts.get(at));
		const traitsOf = await traitsFor(ownerId, sessions, { db });
		const evaluation = evaluateWeek(sessions, {
			traitsOf,
			openDates,
			hints: tradeoffHints(tradeoffs),
			today,
			...(context && { context: weekContextOf(context) })
		});

		// What the owner can still act on: its sessions ahead that are not done, avoid first.
		const byLineage = new Map(ahead.filter((s) => !done.has(s.lineage)).map((s) => [s.lineage, s]));
		const actable = (f: Finding) => f.sessions.filter((s) => s.lineage && byLineage.has(s.lineage));
		// Ranked, avoid first. At most MAX_SHOWN of them place a note: a finding whose cards already
		// carry one places nothing and takes no slot.
		const shown = evaluation.findings
			.filter((f) => actable(f).length > 0)
			.sort((a, b) => Number(a.severity !== 'avoid') - Number(b.severity !== 'avoid'));
		// Only a heads-up reads the fix (suggestionOf), so a week with none runs no dry run.
		const suggestions =
			context &&
			shown.some((f) => f.severity === 'avoid') &&
			shown.some((f) => labelOf(f).label === NOTE_LABEL.headsUp)
				? suggestionsOf(sessions, context, { open: openDates, today, done, traitsOf }, weekStartsOn)
				: new Map<Finding, string>();
		// The scheduler judges the same week: its findings match ours by rule and message. A
		// trade-off the plan explains is kept on purpose: only a heads-up gets the fix.
		const suggestionOf = (f: Finding) =>
			labelOf(f).label === NOTE_LABEL.headsUp
				? [...suggestions].find(([s]) => s.rule === f.rule && s.message === f.message)?.[1]
				: undefined;
		const notes: Record<string, FindingNote> = {};
		// The week line counts only the findings that put a note on a card (a card keeps one).
		const placed: Finding[] = [];
		for (const finding of shown) {
			if (placed.length === MAX_SHOWN) break;
			for (const { lineage } of actable(finding)) {
				if (notes[lineage!]) continue;
				if (placed.at(-1) !== finding) placed.push(finding);
				const moved =
					finding.resolution?.kind === 'owner_moved' && byLineage.get(lineage!)!.status === 'moved';
				const { label, tone } = labelOf(finding);
				notes[lineage!] = {
					tone,
					label,
					headline: finding.headline,
					text: `${label} · ${finding.headline} · ${whereOf(finding, lineage!, moved)}`,
					why: [finding.why, finding.resolution?.text, suggestionOf(finding)]
						.filter(Boolean)
						.join(' ')
				};
			}
		}
		return {
			view: {
				grade: evaluation.grade,
				summary: weekEnd < today ? null : summaryOf(placed, weekStartsOn <= today),
				notes,
				days: context ? daysOf(context.load.days, weekStartsOn) : []
			},
			headlines: placed.map((finding) => finding.headline)
		};
	});
}
