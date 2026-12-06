/**
 * The next block as a cycle review says it (spec v2/17, section 8 and 9.7), arranged on the server
 * from getCycleReviewView's previews (one per start on offer, the default first) and the review's
 * decision, so NextBlock, the start sheet and the What changes page compute nothing:
 *
 * - open (undecided, with a preview): per start the words of its button and of its row in the start
 *   sheet, its fingerprint and what a late start costs ('Weeks 12–14 stay unplanned', 'Your build is
 *   3 weeks shorter before the race'); and, of the default start alone, the page of what changes: how
 *   long the block is and when it starts, every significant change with its why, the head's
 *   targets, the starting loads (labelled estimated when they come from an e1RM), week 1 as the
 *   week's lines and the easier week's three places
 * - the overrides: the exercises the rules rotate, each of which the owner may keep instead, and the
 *   places the easier week can go
 * - folded: the head is a revision of the review's own proposal, which only a coach's next_cycle
 *   folded in makes while it is undecided ('Includes your coach’s suggestion')
 * - applied, decided elsewhere (rejected from M5's inbox), superseded: what happened, and where
 *   to go
 */
import { addDays, daysBetween, weekdayOf, type IsoDate } from '#lib/domain/calendar.ts';
import type { NextBlockStart } from '#lib/domain/programming/next-block/dates.ts';
import type { DeloadPlacement } from '#lib/domain/programming/review/directives.ts';
import { directivesFrom } from '#lib/domain/programming/review/directives.ts';
import { PLAN_OVERVIEW_HREF } from '#lib/server/forms/reviews.ts';
import type { CycleReviewView, NextBlockPreview } from '#lib/server/services/reviews/index.ts';
import { weekLines, type WeekLine } from '#lib/ui/program/week-lines.ts';
import { nextSubline, startLabel, startWords } from './review-words.ts';

/** Where the review links once the block is planned: the whole plan. */
export const PLAN_LINK = { href: PLAN_OVERVIEW_HREF, label: 'Open your plan' };

/** The deload choice that leaves it where the rules put it. */
export const DELOAD_AS_PLANNED = 'planned';

/** What a late start costs, one line each: the bridge, then the weeks lost before an event. */
export interface NextCycleNote {
	id: 'bridge' | 'lost';
	words: string;
}

/** One start on offer: its button, its row in the start sheet and what it costs. */
export interface NextCyclePreviewView {
	start: NextBlockStart;
	/** The next block's name ('Build'), as its plan gives it; empty when it has none. */
	name: string;
	fingerprint: string;
	/** The amber's words: 'Start Build on Monday', 'Start Build today'. */
	button: string;
	/** Its row in the start sheet: 'This Monday, 2 November', 'Next Monday, 9 November'. */
	row: string;
	notes: NextCycleNote[];
}

/** A significant change, as a row that opens its why. */
export interface NextCycleChange {
	/** 'Back squat'; the whole summary when it has no colon ('Floor press instead of Bench press'). */
	title: string;
	/** '+2.5 kg': what follows the summary's first colon. */
	value: string | null;
	why: string;
}

/** The easier week's places: the rules' first, then moved to the other end, then skipped. */
export interface NextCycleDeload {
	value: string;
	/** The row's value: 'Week 4', 'Week 1', 'Skipped'. */
	row: string;
	/** The sheet's words: 'Week 4, as planned', 'Move it to week 1', 'Skip it'. */
	label: string;
}

/** What the default start changes: the What changes page (D5). */
export interface NextBlockPlan {
	/** 'Build'; empty with none. */
	name: string;
	/** 'Four weeks, starting Monday'. */
	subline: string;
	notes: NextCycleNote[];
	changes: NextCycleChange[];
	/** What the page says when no change is significant: 'Nothing changes much' and why. */
	quiet: { title: string; why: string } | null;
	/** The head's brief: its targets, running, ending and constraints. */
	targets: { label: string; value: string }[];
	loads: { title: string; why: string; estimated: boolean }[];
	/** Week 1, as the week's lines. */
	week: WeekLine[];
	/** The easier week's places; null when the block has none. */
	deload: NextCycleDeload[] | null;
}

export interface NextCycleView {
	state: 'open' | 'applied' | 'decided_elsewhere' | 'superseded';
	title: string;
	words: string | null;
	/** A coach's next_cycle was folded into the head. */
	folded: boolean;
	previews: NextCyclePreviewView[];
	/** The default start's page of what changes; null once decided. */
	plan: NextBlockPlan | null;
	/** The exercises the rules rotate, each of which the owner may keep instead (by library id). */
	rotated: string[];
	link: { href: string; label: string } | null;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Where the block's deload falls: its first week, its last, or none. */
export function deloadPlacement(preview: NextBlockPreview): DeloadPlacement {
	const kinds = preview.block.weeks.map((w) => w.kind);
	if (kinds[0] === 'deload') return 'first';
	return kinds.length > 1 && kinds.at(-1) === 'deload' ? 'last' : 'none';
}

/** The easier week's places: as planned, moved to the other end, or skipped. */
function deloadChoices(placement: DeloadPlacement, weeks: number): NextCycleDeload[] | null {
	if (placement === 'none') return null;
	const [planned, other] = placement === 'first' ? [1, weeks] : [weeks, 1];
	return [
		{ value: DELOAD_AS_PLANNED, row: `Week ${planned}`, label: `Week ${planned}, as planned` },
		{
			value: placement === 'first' ? 'last' : 'first',
			row: `Week ${other}`,
			label: `Move it to week ${other}`
		},
		{ value: 'none', row: 'Skipped', label: 'Skip it' }
	];
}

/** A late start's bridge and lost weeks, counted in the program's weeks when its start is known. */
function notesOf(p: NextBlockPreview, programStartsOn: IsoDate | null): NextCycleNote[] {
	const notes: NextCycleNote[] = [];
	const bridge = p.dates.bridge;
	if (bridge) {
		const from = programStartsOn && daysBetween(programStartsOn, bridge.startsOn) / 7 + 1;
		const words = !from
			? `${plural(bridge.weeks, 'week')} between blocks stay unplanned`
			: bridge.weeks === 1
				? `Week ${from} stays unplanned`
				: `Weeks ${from}–${from + bridge.weeks - 1} stay unplanned`;
		notes.push({ id: 'bridge', words });
	}
	if (p.dates.lostWeeks > 0)
		notes.push({
			id: 'lost',
			words: `Your build is ${plural(p.dates.lostWeeks, 'week')} shorter before the race`
		});
	return notes;
}

/** Week 1 as the week's lines lay it out: every day from Monday, a session a line, a rest day one. */
function weekOf(p: NextBlockPreview, today: IsoDate): WeekLine[] {
	const week = p.block.weeks[0]!;
	return weekLines(
		Array.from({ length: 7 }, (_, i) => {
			const date = addDays(week.startsOn, i);
			return {
				date,
				weekday: weekdayOf(date),
				sessions: week.sessions
					.filter((s) => s.date === date)
					.map((s, n) => ({
						lineage: `${date}:${n}`,
						title: s.title,
						status: 'planned' as const,
						estMinutes: s.estMinutes
					}))
			};
		}),
		today
	);
}

/** The first colon splits a decision's summary into a row's title and value ('Back squat: +2.5 kg'). */
function changeOf(d: { summary: string; why: string }): NextCycleChange {
	const at = d.summary.indexOf(': ');
	return at < 0
		? { title: d.summary, value: null, why: d.why }
		: { title: d.summary.slice(0, at), value: d.summary.slice(at + 2), why: d.why };
}

const NOTHING_CHANGES = {
	title: 'Nothing changes much',
	why: 'The block carries on from this one, with its loads moved by your results.'
};

/** The default start's page of what changes (9.7), from its decisions and the head's brief. */
function planOf(
	p: NextBlockPreview,
	{
		today,
		notes,
		targets
	}: { today: IsoDate; notes: NextCycleNote[]; targets: NextBlockPlan['targets'] }
): NextBlockPlan {
	const significant = [...new Set(p.significantChanges.map((c) => c.decision))];
	const changes = significant.flatMap((i) => (p.decisions[i] ? [changeOf(p.decisions[i])] : []));
	return {
		name: p.block.name.trim(),
		subline: nextSubline(p.block.weeks.length, { week: { first: p.dates.firstPlannedDay } }, today),
		notes,
		changes,
		quiet: changes.length ? null : NOTHING_CHANGES,
		targets,
		loads: p.decisions
			.filter((d) => d.kind === 'load_basis')
			.map((d) => ({ title: d.summary, why: d.why, estimated: d.ruleKey === 'loads.estimated' })),
		week: weekOf(p, today),
		deload: deloadChoices(deloadPlacement(p), p.block.weeks.length)
	};
}

/** The review's words for a decided next block. */
const DECIDED = {
	applied: {
		title: 'Next block planned',
		words: 'It’s in your plan as a new version. Earlier versions stay in History.'
	},
	decided_elsewhere: {
		title: 'Next block not planned',
		words: 'You turned it down from your coach inbox, so your plan stays as it is.'
	},
	superseded: {
		title: 'Your plan changed since this review',
		words: 'A newer plan replaced this next block, so nothing from it was applied.'
	}
} as const;

/**
 * The cycle review's next block on the owner's `today`; `programStartsOn` numbers a bridge's weeks.
 * Null for a review written before M6, or with no next block to decide.
 */
export function nextCycleView(
	view: CycleReviewView,
	{ today, programStartsOn }: { today: IsoDate; programStartsOn: IsoDate | null }
): NextCycleView | null {
	const { snapshot, decision, proposal } = view;
	if (view.legacy || !snapshot) return null;
	const card = (
		state: NextCycleView['state'],
		more: Partial<NextCycleView> = {}
	): NextCycleView => ({
		state,
		...(state === 'open' ? { title: 'Your next block', words: null } : DECIDED[state]),
		folded: false,
		previews: [],
		plan: null,
		rotated: [],
		link: null,
		...more
	});
	switch (decision.state) {
		case 'applied': {
			const n = decision.versionNumber;
			return card('applied', {
				title: n === null ? DECIDED.applied.title : `Next block planned · version ${n}`,
				link: PLAN_LINK
			});
		}
		case 'rejected':
			return card('decided_elsewhere', {
				words: proposal?.decisionNote ?? DECIDED.decided_elsewhere.words
			});
		case 'superseded':
			return card('superseded');
		case 'undecided':
			break;
		default:
			return null;
	}
	if (!view.previews.length) return null;
	// The head's brief (M5's rows): its emphasis, targets, running, ending and constraints.
	const targets = (proposal?.rows ?? [])
		.filter((r) => r.after && !['Next block', 'Focus'].includes(r.label))
		.map((r) => ({ label: r.label, value: r.after! }));
	const { rotate } = directivesFrom({ snapshot, running: null }, null, []);
	const previews = view.previews.map((p): NextCyclePreviewView => ({
		start: p.start,
		name: p.block.name.trim(),
		fingerprint: p.fingerprint,
		button: startLabel(p.block.name, p.dates.firstPlannedDay, today),
		row: startWords({ week: { first: p.dates.firstPlannedDay } }, today).row,
		notes: notesOf(p, programStartsOn)
	}));
	return card('open', {
		folded: proposal?.revisionOf != null,
		previews,
		plan: planOf(view.previews[0]!, { today, notes: previews[0]!.notes, targets }),
		rotated: rotate.map((r) => r.exercise)
	});
}
