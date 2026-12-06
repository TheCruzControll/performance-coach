/**
 * 'What the coach knows' (PRD §4, §12; v2/20, section 4.7): the coaching memory (services/coach/
 * memory.ts getCoachingMemory) as one list of the records' own words, each with where it came
 * from and, where there is one, the place to change or open it. Only structured records, never a
 * conversation: the snapshot's thread summaries, workout analyses, recovery notes, reviews and
 * still-pending proposals stay out (KNOWS_SECTIONS lists what shows, in the order it shows).
 * What Profile holds links to the Profile section that changes it; a pain report links to its
 * workout in History, a turned-down proposal to its page, the program to its version.
 *
 * Built on the server, by the page's load (profile/coach/knows.server.ts) and by GET
 * /api/coach/memory; the page and its sheet import only these types, and every word is composed
 * here, so none of it weighs on the page's JavaScript.
 */
import {
	FORGETTABLE_SOURCES,
	type ForgettableRef,
	type MemorySnapshot
} from '#lib/domain/coach/memory.ts';
import { sourceAction, type SourceRef } from '#lib/domain/coach/sources.ts';
import { BODY_AREA_LABEL, SEVERITY_INFO, type Severity } from '#lib/domain/profile/catalog.ts';
import {
	DECIDER_LABEL,
	PHASE_LABEL,
	PREFERENCE_SOURCE_LABEL,
	type Decider
} from '#lib/domain/training/vocabulary.ts';
import { knowsDate } from './knows-dates.ts';

/** The kinds of thing the list holds, in the order it lists them. An owner's choice. */
export const KNOWS_SECTIONS = [
	'goals',
	'program',
	'trends',
	'preferences',
	'equipment',
	'injuries',
	'pain',
	'decisions',
	'rejected'
] as const;
export type KnowsSectionKey = (typeof KNOWS_SECTIONS)[number];

/** Where a thing is opened or changed: the row's first line in its sheet. */
export interface KnowsLink {
	href: string;
	/** `Change it in Profile`, `See the workout`, `See it in your plan`, `See the proposal`, … */
	words: string;
}

/** One thing the coach knows. */
export interface KnowsItem {
	/** The section it was in before the list was one (goals, program, …): the page's data-kind. */
	key: KnowsSectionKey;
	/** The words: the record's own (`Half marathon under 1:50`, `Dislikes Bulgarian split squat`). */
	title: string;
	/** Where it came from (`Goals`, `Workout, Mon 9 Nov`, `You said, Tue 3 Nov`). */
	from: string;
	/** The rest of what is known of it, if anything (`Priority 1 · Target 2027-03-14`). */
	detail: string | null;
	/** The place that opens or changes it, if there is one. A row with none is a plain fact. */
	link: KnowsLink | null;
	/**
	 * The record to forget, when the owner can (v2/20c): what the coach picked up (a pain report,
	 * a decision, a proposal turned down), not what Profile holds, which is changed in Profile.
	 */
	forget: ForgettableRef | null;
}

/** What GET /api/coach/memory answers and the page renders: the items, in KNOWS_SECTIONS' order. */
export interface KnowsView {
	asOf: string;
	items: KnowsItem[];
}

/** The Profile section (/profile/<section>) that changes what Profile holds. */
const PROFILE_SECTION: Partial<Record<KnowsSectionKey, string>> = {
	goals: 'goals',
	preferences: 'exercises',
	equipment: 'equipment',
	injuries: 'injuries'
};

/** Decisions say who made them, and the day. */
const DECIDED_BY: Record<Decider, string> = {
	owner: 'You said',
	coach: 'Coach',
	rules: 'Your plan'
};

/** What the owner chose when they reported pain (M4's PAIN_ACTIONS). */
const PAIN_ACTION_WORDS: Record<string, string> = {
	stopped: 'Stopped the exercise',
	substituted: 'Swapped to a gentler option',
	ended_workout: 'Ended the workout'
};

const DIRECTION_WORDS = { up: 'Going up', down: 'Going down', flat: 'Holding steady' };

const area = (key: string | null) =>
	key === null ? null : (BODY_AREA_LABEL[key as keyof typeof BODY_AREA_LABEL] ?? key);
const severity = (key: Severity | null) => (key === null ? null : SEVERITY_INFO[key].label);
const words = (...parts: (string | null | undefined)[]) =>
	parts.filter((part) => part !== null && part !== undefined && part !== '').join(' · ') || null;

function href(source: SourceRef): string | null {
	const action = sourceAction(source);
	return action?.kind === 'link' ? action.href : null;
}

/** The link a record opens, from the place its source names (null when it has no screen). */
const open = (source: SourceRef, words: string): KnowsLink | null => {
	const to = href(source);
	return to === null ? null : { href: to, words };
};

/** The record behind a source, when the owner may forget it. */
function forgettable(source: SourceRef): ForgettableRef | null {
	const type = FORGETTABLE_SOURCES.find((known) => known === source.type);
	return type === undefined ? null : { type, id: source.id };
}

/** What Profile holds is changed in Profile. */
const changeInProfile = (section: string): KnowsLink => ({
	href: `/profile/${section}`,
	words: 'Change it in Profile'
});

/** The coaching memory as one list of things the coach knows. */
export function knowsView({ asOf, profile, records }: MemorySnapshot): KnowsView {
	const { program } = profile;
	const day = (iso: string) => knowsDate(iso, asOf);
	const make = (
		key: KnowsSectionKey,
		title: string,
		from: string,
		detail: string | null,
		link: KnowsLink | null = null,
		forget: ForgettableRef | null = null
	): KnowsItem => ({ key, title, from, detail, link, forget });
	const held = (key: KnowsSectionKey) => changeInProfile(PROFILE_SECTION[key]!);

	const items: Record<KnowsSectionKey, KnowsItem[]> = {
		goals: profile.goals.map((g) =>
			make(
				'goals',
				g.title,
				'Goals',
				words(`Priority ${g.rank}`, g.targetDate && `Target ${g.targetDate}`),
				held('goals')
			)
		),
		program: program
			? [
					make(
						'program',
						program.name,
						'Your plan',
						words(
							program.week === null
								? null
								: `Week ${program.week}${program.weeks === null ? '' : ` of ${program.weeks}`}`,
							program.phase &&
								(PHASE_LABEL[program.phase as keyof typeof PHASE_LABEL] ?? program.phase),
							`Version ${program.versionNumber}`
						),
						open(program.source, 'See it in your plan')
					)
				]
			: [],
		trends: profile.trends.map((t) =>
			make(
				'trends',
				t.summary,
				'Your log',
				DIRECTION_WORDS[t.direction],
				open(t.source, 'See where it comes from')
			)
		),
		preferences: profile.preferences.map((p) =>
			make(
				'preferences',
				`${p.stance === 'like' ? 'Likes' : 'Dislikes'} ${p.exercise}`,
				'Exercises',
				words(p.reason, `From ${PREFERENCE_SOURCE_LABEL[p.origin] ?? p.origin}`),
				held('preferences')
			)
		),
		equipment: profile.equipment.length
			? [
					make(
						'equipment',
						profile.equipment.map((e) => e.name).join(', '),
						'Equipment',
						null,
						held('equipment')
					)
				]
			: [],
		injuries: [
			...profile.injuries.map((i) =>
				make(
					'injuries',
					area(i.area) ?? i.area,
					'Injuries',
					words(severity(i.severity), i.note),
					held('injuries')
				)
			),
			...profile.avoid.map((a) =>
				make('injuries', `Avoid ${a.movement}`, 'Injuries', a.reason, held('injuries'))
			)
		],
		pain: records.painReports.map((p) =>
			make(
				'pain',
				words(p.exercise, area(p.area)) ?? 'Pain',
				`Workout, ${day(p.date)}`,
				words(severity(p.severity), PAIN_ACTION_WORDS[p.action] ?? p.action),
				open(p.source, 'See the workout'),
				forgettable(p.source)
			)
		),
		decisions: records.decisions.map((d) =>
			make(
				'decisions',
				d.what,
				`${DECIDED_BY[d.decider]}, ${day(d.date)}`,
				words(DECIDER_LABEL[d.decider], d.why),
				null,
				forgettable(d.source)
			)
		),
		rejected: records.proposals
			.filter((p) => p.status === 'rejected')
			.map((p) =>
				make(
					'rejected',
					p.title,
					p.decidedOn === null ? 'Not now' : `Not now, ${day(p.decidedOn)}`,
					p.decisionNote && `Your reason: ${p.decisionNote}`,
					open(p.source, 'See the proposal'),
					forgettable(p.source)
				)
			)
	};
	return { asOf, items: KNOWS_SECTIONS.flatMap((key) => items[key]) };
}
