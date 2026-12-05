/**
 * Onboarding's questions (docs/design-system.md, Onboarding; the v2/05 spec §3.9 and §3.10): the
 * words, placement, button and skip link of every question a step asks. Pure: no I/O, no Svelte.
 * The frame (`[[step]]/Step.svelte`) shows one question at a time, and a step's body is the
 * editor for the step, until its own sub-row turns the question into its own presentation.
 *
 * v2/05a: each step asks one question, so a step has one segment and one question to show. The
 * specifics step asks its running question when running is in play, else its Muay Thai one.
 * v2/05c: strength's skip link is an answer of its own, "I don't know my numbers" (§4.4, Q8).
 */
import type { OnboardingStep } from '#lib/domain/profile/onboarding.ts';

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
	/** Set the answer in the draft; the step's own save then stores it. */
	give(draft: unknown): void;
}

/**
 * What the skip link says and does: skip the whole step (`?/skip`), skip this question, or give an
 * answer of the step's own and save the step.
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
	layout: QuestionLayout;
	/** The Continue label, when it is not "Continue". */
	button?: string;
	skip?: Skip;
	/** Dotted field-path prefixes this question holds: a save's error there opens it. */
	fields: string[];
}

/** The disciplines in play, which decide the specifics step's questions. */
export interface InPlay {
	running: boolean;
	muayThai: boolean;
}

/** Optional steps' skip link, until the step's own sub-row words it (v2/05d to v2/05f). */
const SKIP = { label: 'Skip', does: 'step' } as const;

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
		(draft as Baselines).unknown = true;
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
	skip: SKIP,
	fields: ['running']
};

const MUAY_THAI: Question = {
	id: 'muay-thai',
	step: 'specifics',
	title: 'How much Muay Thai?',
	lede: 'I plan the lifting and runs around it.',
	layout: 'top',
	skip: SKIP,
	fields: ['muayThai']
};

const WHERE: Question = {
	id: 'where',
	step: 'equipment',
	title: 'Where do you train?',
	layout: 'top',
	skip: SKIP,
	fields: ['gymType']
};

const INJURIES: Question = {
	id: 'injuries',
	step: 'injuries',
	title: 'Anything to work around?',
	lede: 'I’ll plan around it, not through it.',
	layout: 'top',
	skip: SKIP,
	fields: ['injuries']
};

const FAVOURITES: Question = {
	id: 'favourites',
	step: 'exercises',
	title: 'Any favourites?',
	lede: 'More of some, less of others.',
	layout: 'top',
	skip: SKIP,
	fields: ['likes', 'dislikes']
};

const DAYS: Question = {
	id: 'days',
	step: 'schedule',
	title: 'Which days?',
	layout: 'top',
	fields: ['availableDays', 'daysPerWeek']
};

const BODY: Question = {
	id: 'body',
	step: 'body',
	title: 'Body and food',
	lede: 'Only for fuelling and weight targets. It never overrides your training.',
	layout: 'top',
	skip: SKIP,
	fields: ['birthYear', 'nutritionPhase', 'targetWeight', 'targetDate']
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

/** The questions a step asks, in order (v2/05a: one each, the specifics step's by what is in play). */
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
		case 'specifics':
			return [inPlay.running || !inPlay.muayThai ? RUNNING : MUAY_THAI];
		case 'equipment':
			return [WHERE];
		case 'injuries':
			return [INJURIES];
		case 'exercises':
			return [FAVOURITES];
		case 'schedule':
			return [DAYS];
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
