/**
 * Onboarding's questions (docs/design-system.md, Onboarding; the v2/05 spec §3.9 and §3.10): the
 * words, placement, button and skip link of every question a step asks. Pure: no I/O, no Svelte.
 * The frame (`[[step]]/Step.svelte`) shows one question at a time, and a step's body is the
 * editor for the step, until its own sub-row turns the question into its own presentation.
 *
 * v2/05a: each step asks one question, so a step has one segment and one question to show.
 * v2/05c: strength's skip link is an answer of its own, "I don't know my numbers" (§4.4, Q8).
 * v2/05d: the specifics step asks Running and Muay Thai, each only while in play or saved, each with
 * a skip of its own (`does: 'question'`); equipment asks Where, then Kit (§4.5, §4.6). A step with
 * several questions shares one segment.
 * v2/05e: the schedule asks Days, Session length, Time of day and Classes (§4.9); Days' button says
 * how many days are ticked, and waits for one.
 * v2/05f: injuries has no skip link (Q9: Continue with none stores none); exercises' and body's
 * skip links say what happens instead (§3.10).
 * v2/05g: the review says what Start coaching needs and is missing (`reviewGaps`, §4.11): its
 * lede counts the gaps, and its button says the first one's words and goes to it.
 */
import { RUNNING_DISCIPLINES, type Discipline } from '#lib/domain/profile/catalog.ts';
import type { OnboardingStep } from '#lib/domain/profile/onboarding.ts';
import type { TrainingProfile } from '#lib/domain/profile/types.ts';
import { inWords } from '#lib/ui/count-words.ts';

export type QuestionId =
	| 'name'
	| 'goals'
	| 'experience'
	| 'lifts'
	| 'running'
	| 'muay-thai'
	| 'where'
	| 'kit'
	| 'injuries'
	| 'favourites'
	| 'days'
	| 'length'
	| 'times'
	| 'classes'
	| 'body'
	| 'review';

/** Where the question's title sits: under the header, or with the room above it (Name). */
export type QuestionLayout = 'top' | 'foot' | 'centre';

/**
 * A skip link that is an answer of the step's own (`does: 'answer'`), read and set on the step's
 * section as it stands: the body's draft once it has loaded, what was saved until then.
 */
export interface SkipAnswer {
	/** Whether the skip link is offered for the section as it stands. */
	offered(section: unknown): boolean;
	/** Whether the section holds the answer already: the question's `ledeAnswered` then shows. */
	given(section: unknown): boolean;
	/**
	 * Set the answer in the draft; the step's own save then stores it. Returns what takes it back,
	 * for a save that did not go through: the draft is then as it was, so nothing unsaved is shown
	 * as an answer, or saved by a later Back.
	 */
	give(draft: unknown): () => void;
}

/**
 * What the skip link says and does: skip the whole step (`?/skip`, or once a Continue on this visit
 * stored part of it, the step put back as it loaded and `?/save`, so it keeps nothing of the
 * visit); skip this question (its own fields put back as stored, as they loaded or as a Continue on
 * this visit stored them, and on to the next, or, on the step's last, `?/skip` when nothing in the
 * step was changed or stored, else `?/save`); or give an answer of the step's own and save the
 * step.
 */
export type Skip =
	| { label: string; does: 'step' | 'question' }
	| { label: string; does: 'answer'; answer: SkipAnswer };

export interface Question {
	id: QuestionId;
	step: OnboardingStep;
	title: string;
	/** The line under the title. */
	lede?: string;
	/** The lede while the owner has an open goal (goals only): the table's second line. */
	ledeWithGoal?: string;
	/** The lede once the skip link's answer is the step's (strength: derived, §4.4). */
	ledeAnswered?: string;
	/**
	 * The lede while the step has no usual kit to tick (Kit with no gym type picked, or none:
	 * derived), where the lede would say it ticked some (`ticksUsualKit`).
	 */
	ledeUnticked?: string;
	layout: QuestionLayout;
	/** The Continue label, when it is not "Continue". */
	button?: string;
	/**
	 * The Continue label for the step's section as it stands, where it says more than "Continue"
	 * (Days: "Six days, continue"); null while the question cannot go on yet (no day ticked): the
	 * button then reads "Continue" and is disabled.
	 */
	buttonFor?: (section: unknown) => string | null;
	skip?: Skip;
	/** Dotted field-path prefixes this question holds: a save's error there opens it. */
	fields: string[];
}

/** The disciplines in play, which decide the specifics step's questions. */
export interface InPlay {
	running: boolean;
	muayThai: boolean;
}

/**
 * Which of the specifics step's parts it asks: each while its discipline is in play or something
 * about it is saved (`saved`, the section as it loaded), as Profile's draft has it (specificsDraft).
 */
export function inPlayFor(disciplines: readonly Discipline[], saved: unknown): InPlay {
	const has = (part: 'running' | 'muayThai') =>
		typeof saved === 'object' && saved !== null && (saved as Record<string, unknown>)[part] != null;
	return {
		running: disciplines.some((d) => RUNNING_DISCIPLINES.includes(d)) || has('running'),
		muayThai: disciplines.includes('muay_thai') || has('muayThai')
	};
}

/** Whether a dotted field path (a save's error key) is `prefix` or under it. */
const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}.`);

/**
 * The question that holds the first of `paths` (a save's error keys, in order) any question holds:
 * a refused save opens it, with its field's error (§3.8). Null when none does.
 */
export function questionOf(
	questions: readonly Question[],
	paths: readonly string[]
): Question | null {
	for (const path of paths) {
		const found = questions.find((q) => q.fields.some((field) => under(path, field)));
		if (found) return found;
	}
	return null;
}

type Fields = Record<string, unknown>;

/**
 * A skipped question's own fields put back as they were (`was`: a copy of the draft as stored, or
 * as it loaded, which the draft may keep parts of), leaving the rest of the step as it stands.
 */
export function restoreFields(draft: unknown, was: unknown, fields: readonly string[]): void {
	for (const field of fields) {
		const path = field.split('.');
		const last = path.pop()!;
		const at = (root: unknown) =>
			path.reduce<Fields | undefined>(
				(into, key) => into?.[key] as Fields | undefined,
				root as Fields
			);
		const into = at(draft);
		if (into) into[last] = at(was)?.[last];
	}
}

/**
 * What a step holds as stored once a Continue that stays has stored `sent` (the whole section, as
 * a save posts it): the answers of `asked`, the questions up to and including the one shown, as
 * sent; every later question's as `stored` held them before. A later question's answers went
 * along in the post, but nothing was answered there yet, so its skip still puts back what it held
 * (Muay Thai's fights, typed and left by Back, then carried by Running's next Continue). A copy:
 * neither argument changes.
 */
export function storedThrough(stored: unknown, sent: unknown, asked: readonly Question[]): unknown {
	const next = JSON.parse(JSON.stringify(stored)) as unknown;
	restoreFields(
		next,
		JSON.parse(JSON.stringify(sent)),
		asked.flatMap((q) => q.fields)
	);
	return next;
}

/**
 * What a step holds about what is stored, each as JSON (Step.svelte). The two part once a Continue
 * carried a later question's answer along: stored, but not answered there yet.
 */
export interface StepStore {
	/**
	 * What a question's skip puts back: the section as it loaded, then, as each Continue that stays
	 * stores it, the answers of the questions up to that one (storedThrough).
	 */
	asStored: string;
	/**
	 * What the server holds: the section as it loaded, then the whole of it as each Continue that
	 * stays posted it. Back and Finish later save only a step that differs from it (savedOnLeaving).
	 */
	held: string;
}

/** A step as it loaded: what a skip puts back and what the server holds are what loaded. */
export function storeOf(loaded: unknown): StepStore {
	const json = JSON.stringify(loaded);
	return { asStored: json, held: json };
}

/**
 * What a step holds once a Continue that stays has stored `sent` (the whole section, as a save
 * posts it) on the last of `asked`: the server holds all of it, and a skip puts back `asked`'s
 * answers as sent and a later question's as before (storedThrough). Neither argument changes.
 */
export function storeAfter(store: StepStore, sent: unknown, asked: readonly Question[]): StepStore {
	return {
		asStored: JSON.stringify(storedThrough(JSON.parse(store.asStored), sent, asked)),
		held: JSON.stringify(sent)
	};
}

/**
 * What Back and Finish later save of a step (spec §3.9: a changed step saves first, as an edit), or
 * null when they save nothing. The draft as the owner left it, but a question that cannot go on as
 * it stands (Days with no day ticked, whose Continue waits for one) keeps what is stored: its own
 * fields go back, as its skip would put them. Saved only when that differs from what the server
 * holds, decided before the step settles what a save sends (the week's days a week, the days
 * ticked), so a step left as it was saves nothing. A copy: no argument changes.
 */
export function savedOnLeaving(
	draft: unknown,
	questions: readonly Question[],
	store: StepStore
): unknown {
	const leaving = JSON.parse(JSON.stringify(draft)) as unknown;
	for (const question of questions) {
		if (question.buttonFor?.(leaving) === null) {
			restoreFields(leaving, JSON.parse(store.asStored), question.fields);
		}
	}
	return JSON.stringify(leaving) === store.held ? null : leaving;
}

/**
 * Set in the draft what a save of the step sets first (`settle`, bodies.ts: the week's days a week,
 * the days ticked), and return what takes it back: the fields it changed, as they were before. For
 * a save that does not go through, so the draft is again as the owner left it: a later Back or
 * Finish later then compares that with what the server holds (savedOnLeaving), and a week left as
 * it was after a failed "Six days, continue" keeps the days a week stored. Nothing else in the
 * draft is touched, so an answer changed while the save was on its way stays.
 */
export function settleDraft(draft: unknown, settle?: (draft: unknown) => void): () => void {
	if (!settle) return () => {};
	const was = JSON.parse(JSON.stringify(draft)) as Fields;
	settle(draft);
	const now = draft as Fields;
	const changed = [...new Set([...Object.keys(was), ...Object.keys(now)])].filter(
		(key) => JSON.stringify(was[key]) !== JSON.stringify(now[key])
	);
	return () => restoreFields(draft, was, changed);
}

/**
 * Whether Kit opens with a gym type's usual kit ticked (kit.ts, `kitOnOpen`), which its lede says:
 * a gym type is picked, and it is not "No gym", whose usual kit is nothing. Read here, not from
 * GYM_PRESETS, which reaches a browser only with the step that ticks it; kit.test.ts holds the
 * two to each other.
 */
export function ticksUsualKit(section: unknown): boolean {
	const gym = (section as { gymType?: unknown } | null)?.gymType;
	return typeof gym === 'string' && gym !== 'none';
}

/** Strength's section, as saved and as drafted: "I don't know my numbers", and the lifts. */
interface Baselines {
	unknown: boolean;
	lifts: readonly unknown[];
}

/**
 * Strength's skip link is the answer "I don't know my numbers" (§4.4, Q8): offered only with no
 * lift (§3.10), it sets `unknown` in the draft, which then posts no lifts, and the step's save
 * stores `baselines_unknown` and completes the step, as Profile's row of that name does.
 */
export const DONT_KNOW: SkipAnswer = {
	offered: (section) => (section as Baselines).lifts.length === 0,
	given: (section) => (section as Baselines).unknown,
	give: (draft) => {
		const baselines = draft as Baselines;
		const was = baselines.unknown;
		baselines.unknown = true;
		return () => {
			baselines.unknown = was;
		};
	}
};

const NAME: Question = {
	id: 'name',
	step: 'welcome',
	title: 'What’s your name?',
	layout: 'foot',
	fields: ['name', 'weightUnit', 'distanceUnit']
};

const GOALS: Question = {
	id: 'goals',
	step: 'goals',
	title: 'What are you training for?',
	lede: 'Start with the one that matters most.',
	ledeWithGoal: 'When two compete, I plan around the first.',
	layout: 'top',
	fields: ['goals']
};

const EXPERIENCE: Question = {
	id: 'experience',
	step: 'experience',
	title: 'Where are you starting from?',
	lede: 'Your level sets how hard week one starts.',
	layout: 'top',
	fields: ['entries']
};

const LIFTS: Question = {
	id: 'lifts',
	step: 'strength',
	title: 'Do you know your best lifts?',
	lede: 'A recent heavy set is enough.',
	ledeAnswered: 'Week one finds your numbers.',
	layout: 'top',
	skip: { label: 'Skip, week one will find them', does: 'answer', answer: DONT_KNOW },
	fields: ['unknown', 'lifts']
};

const RUNNING: Question = {
	id: 'running',
	step: 'specifics',
	title: 'How much do you run?',
	lede: 'Roughly is fine.',
	layout: 'top',
	skip: { label: 'Skip, your first runs will tell me', does: 'question' },
	fields: ['running']
};

const MUAY_THAI: Question = {
	id: 'muay-thai',
	step: 'specifics',
	title: 'How much Muay Thai?',
	lede: 'I plan the lifting and runs around it.',
	layout: 'top',
	skip: { label: 'Skip this one', does: 'question' },
	fields: ['muayThai']
};

const WHERE: Question = {
	id: 'where',
	step: 'equipment',
	title: 'Where do you train?',
	layout: 'top',
	// The generator assumes a full gym for an equipment profile with nothing in it.
	skip: { label: 'Skip, I’ll assume a full gym', does: 'step' },
	fields: ['gymType']
};

const KIT: Question = {
	id: 'kit',
	step: 'equipment',
	title: 'What’s there?',
	lede: 'I’ve ticked what most gyms have.',
	ledeUnticked: 'Tick what you can use.',
	layout: 'top',
	fields: ['equipment', 'homeEquipment', 'notes']
};

/**
 * No skip link (Paper, "Injuries"; spec Q9): with none, Continue stores none, and the step is done.
 * The step stays optional on the server.
 */
const INJURIES: Question = {
	id: 'injuries',
	step: 'injuries',
	title: 'Anything to work around?',
	lede: 'I’ll plan around it, not through it.',
	layout: 'top',
	fields: ['injuries']
};

const FAVOURITES: Question = {
	id: 'favourites',
	step: 'exercises',
	title: 'Any favourites?',
	lede: 'More of some, less of others.',
	layout: 'top',
	skip: { label: 'Skip, no strong feelings', does: 'step' },
	// The draft's two lists, and the payload's one (`items`), which a save's errors name: a refused
	// save closes the search over the list, so its red line shows.
	fields: ['likes', 'dislikes', 'items']
};

/**
 * The days the week's section has ticked, each weekday once: what it was saved with until the body
 * loads, its draft after. Counted here, not with schedule.ts's `tickedDays` (the same count, held
 * to it by questions.test.ts), which reaches a browser only with the step's body.
 */
function daysTicked(section: unknown): number {
	const days = (section as { availableDays?: unknown } | null)?.availableDays;
	return Array.isArray(days) ? new Set(days).size : 0;
}

/** A count in words with its first letter capitalised: "Six", "One". */
function countWords(n: number): string {
	const words = inWords(n);
	return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

/**
 * Days' button (§3.10): the days ticked in words, "Six days, continue", "One day, continue"; null
 * with none ticked, when it reads "Continue" and is disabled (Paper, "Goals empty"'s rule).
 */
export function daysButton(ticked: number): string | null {
	if (ticked === 0) return null;
	return `${countWords(ticked)} ${ticked === 1 ? 'day' : 'days'}, continue`;
}

const DAYS: Question = {
	id: 'days',
	step: 'schedule',
	title: 'Which days?',
	layout: 'top',
	buttonFor: (section) => daysButton(daysTicked(section)),
	fields: ['availableDays', 'daysPerWeek']
};

const LENGTH: Question = {
	id: 'length',
	step: 'schedule',
	title: 'How long is a session?',
	lede: 'Warm-up included.',
	layout: 'centre',
	fields: ['sessionMinutes']
};

const TIMES: Question = {
	id: 'times',
	step: 'schedule',
	title: 'When in the day?',
	layout: 'top',
	fields: ['preferredTimes']
};

const CLASSES: Question = {
	id: 'classes',
	step: 'schedule',
	title: 'Anything fixed already?',
	lede: 'Classes, club runs, team training. I build around them.',
	layout: 'top',
	fields: ['commitments', 'constraints']
};

const BODY: Question = {
	id: 'body',
	step: 'body',
	title: 'Body and food',
	lede: 'Only for fuelling and weight targets. It never overrides your training.',
	layout: 'top',
	skip: { label: 'Skip, plan without it', does: 'step' },
	fields: ['bodyWeight', 'birthYear', 'nutritionPhase', 'targetWeight', 'targetDate']
};

const REVIEW: Question = {
	id: 'review',
	step: 'review',
	title: 'Is this right?',
	lede: 'I’ll plan week one from this.',
	layout: 'top',
	button: 'Start coaching',
	fields: ['goals', 'schedule']
};

/**
 * Something Start coaching needs that the review is missing (§4.11; Paper, "Review", "Something
 * missing"): its row's one red line, and while it is the first, the button's words and where the
 * button goes (the step, and its question), returning to the review.
 */
export interface Gap {
	step: 'goals' | 'schedule';
	/** What to do, in the owner's terms: the red line, and the button's words. */
	words: string;
	/** The question of the step the button opens (`?q=`), when it says which. */
	question?: QuestionId;
}

/** Every gap the review can show, in the order the button goes to them. */
const GAPS: readonly Gap[] = [
	{ step: 'goals', words: 'Add a goal' },
	{ step: 'schedule', words: 'Pick your days', question: 'days' }
];

/**
 * What Start coaching needs and the review is missing, first one first: no open goal, or no days
 * a week, in the profile as it loaded; or either named by Start coaching's refusal (`errors`, the
 * services' check, which still runs), for a change made elsewhere since the review loaded.
 */
export function reviewGaps(
	profile: Pick<TrainingProfile, 'goals' | 'schedule'>,
	errors: Readonly<Record<string, string>> = {}
): Gap[] {
	const missing: Record<Gap['step'], boolean> = {
		goals: !profile.goals.some((goal) => goal.priority !== null),
		schedule: !profile.schedule.daysPerWeek
	};
	return GAPS.filter((gap) => missing[gap.step] || errors[gap.step] !== undefined);
}

/** The review's lede while something is missing (§3.10): "One thing left before I can plan." */
export const gapsLede = (gaps: number): string =>
	`${countWords(gaps)} ${gaps === 1 ? 'thing' : 'things'} left before I can plan.`;

/**
 * The questions a step asks, in order. The specifics step asks Running and Muay Thai, each only
 * while in play or saved (Paper: "shown only if you train it"); a step that applies has one of
 * them at least, and Running stands in otherwise, so every step has a question to show.
 */
export function questionsFor(step: OnboardingStep, inPlay: InPlay): Question[] {
	switch (step) {
		case 'welcome':
			return [NAME];
		case 'goals':
			return [GOALS];
		case 'experience':
			return [EXPERIENCE];
		case 'strength':
			return [LIFTS];
		case 'specifics': {
			const asked = [inPlay.running && RUNNING, inPlay.muayThai && MUAY_THAI].filter(
				(q): q is Question => Boolean(q)
			);
			return asked.length ? asked : [RUNNING];
		}
		case 'equipment':
			return [WHERE, KIT];
		case 'injuries':
			return [INJURIES];
		case 'exercises':
			return [FAVOURITES];
		case 'schedule':
			return [DAYS, LENGTH, TIMES, CLASSES];
		case 'body':
			return [BODY];
		case 'review':
			return [REVIEW];
	}
}

/** Where a return visit says the owner stopped: "You stopped at {where}." */
export const RESUME_WHERE: Record<OnboardingStep, string> = {
	welcome: 'your name',
	goals: 'your goals',
	experience: 'where you’re starting from',
	strength: 'your best lifts',
	specifics: 'running and Muay Thai',
	equipment: 'where you train',
	injuries: 'what to work around',
	exercises: 'your favourites',
	schedule: 'your week',
	body: 'body and food',
	review: 'the last check'
};

/** The lede on a return visit to the welcome (§6.2). */
export const resumeLine = (step: OnboardingStep): string =>
	`You stopped at ${RESUME_WHERE[step]}. Your answers so far are saved.`;
