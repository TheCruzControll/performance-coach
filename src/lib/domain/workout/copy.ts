/**
 * Every word of the in-workout quick actions (PRD §8; the brief's substitution rules): the actions
 * sheet, the alternatives, the dislike confirmation, the slot states and the pain flow. They live
 * in one module so the safety-relevant wording is reviewed in one place, and copy.test.ts scans
 * every string here, written or rendered: none suggests carrying on through pain, none names a
 * diagnosis, and the pain copy points to Profile → Injuries and to a professional.
 *
 * substitution.ts holds the rules these words describe.
 */
import { EQUIPMENT_LABEL } from '../profile/catalog.ts';
import type { BodyArea, Equipment, Severity } from '../profile/catalog.ts';
import type { SlotState } from './types.ts';

/** A choice's label, and the line under it. */
export interface ChoiceWords {
	label: string;
	detail: string;
}

/**
 * A run's and a class's quick actions (SessionActionsSheet, 'What happened?', v2/13b), the
 * sheet's title and its rows' words, with no line under a row. A run's skip words are by the
 * segment (run-screen.ts skipWords).
 */
export const SESSION_ACTION_COPY = {
	title: { run: 'What happened?', other: 'What happened?' },
	differently: 'I ran it differently',
	pain: { label: 'Something hurts' },
	coolDown: 'Skip to the cool-down',
	swap: {
		run: {
			label: 'Swap to a zone 2 bike',
			note: 'The run ends here and a bike session starts. Ride at a pace you could talk at.'
		},
		other: {
			label: 'Swap to a lighter session',
			note: 'Just for today: your plan stays the same.'
		},
		/** The bike option's name; the sheet adds its minutes: 'Zone 2 bike · 25 min'. */
		bike: 'Zone 2 bike',
		back: 'Back'
	}
};

/**
 * The swap step's words, by the action that opened it (v2/11f, C6, C7): the sentence under the
 * title, and for a dislike the title too (a swap's is `Swap {name}`, which names the exercise,
 * so the sheet builds it). `suggest_alternative` is Fix's; no row of the exercise sheet opens it.
 * `empty` is C7, Nothing fits: its title, and its sentence (the filter honours the owner's
 * preferences as well as their equipment and injuries).
 */
export const ALTERNATIVES_COPY = {
	machine_unavailable: { note: 'Just for today. Your plan stays the same.' },
	suggest_alternative: { title: 'Alternatives', note: 'Each one keeps the purpose of this slot.' },
	dislike: { title: 'Pick a replacement', note: 'You confirm before anything changes.' },
	empty: {
		title: 'Nothing fits right now',
		note: 'No alternative suits your equipment, injuries and preferences.'
	}
};

/** Equipment whose label keeps its capital inside a sentence: a name ('SkiErg', 'Thai pads'). */
const NAMED: readonly Equipment[] = ['ski_erg', 'pads'];

/**
 * What an alternative needs, so the owner sees it before choosing. `inSentence` lower-cases the
 * labels for a line that joins others ('Same movement · needs barbell & plates'), which keeps the
 * names ('SkiErg', 'Thai pads').
 */
export function needsLine(equipment: readonly Equipment[], inSentence = false): string {
	if (equipment.length === 0) return 'No equipment needed';
	const words = equipment.map((e) =>
		inSentence && !NAMED.includes(e) ? EQUIPMENT_LABEL[e].toLowerCase() : EQUIPMENT_LABEL[e]
	);
	return `Needs ${words.join(', ')}`;
}

/**
 * C8's sentence, after a pick in the dislike list (v2/11f): what changes today and in the plan.
 * The names come in sentence case ('front squat'; this module cannot import the UI's
 * `inSentence`). `changesProgram` is false for a slot that performs a substitute: the plan has
 * nothing of this exercise to swap, so the sentence says only what today holds.
 */
export function dislikeConfirmation(from: string, to: string, changesProgram = true): string {
	return changesProgram
		? `Today you’ll do ${to}, and your plan uses it from today. You can undo this in Profile.`
		: `Today you’ll do ${to} in place of ${from}. You can undo this in Profile.`;
}

/** What an exercise card says about its slot; nothing for one as planned. */
export const SLOT_STATE_COPY: Record<SlotState, string | null> = {
	planned: null,
	added: 'Added',
	swapped: 'Swapped for this session',
	wont_prescribe: "Won't be prescribed again",
	skipped: 'Skipped',
	stopped: 'Stopped'
};

// ---- This hurts -----------------------------------------------------------------------------

export const PAIN_COPY = {
	title: 'This hurts',
	intro: 'Stopping is always OK.',
	area: { label: 'Where does it hurt?' },
	severity: { label: 'How bad is it?' },
	/** The explicit 'none' of the area and the severity (radios cannot be cleared). */
	unsure: 'Not sure',
	choices: 'What would you like to do?',
	stop: { label: 'Stop this exercise', detail: 'Its remaining sets are marked as skipped' },
	end: { label: 'End the workout here', detail: 'Save what you did and finish' },
	note: { label: 'Note', placeholder: 'What happened?' },
	injuries: {
		text: 'If it keeps coming back, add it to your injuries so your plan works around it.',
		link: 'Add it to Profile → Injuries'
	},
	professional: 'If the pain is sharp or persists, see a doctor or physiotherapist.',
	save: 'Save',
	fixTitle: 'Fix the pain report'
};

/**
 * Something hurts in the strength workout (v2/11h, Paper S7): one choice, Stop. The title says
 * stopping is always fine; `sentence` says what Stop does, in names in sentence case ('leg press',
 * which this module cannot lower itself: the UI's `inSentence` does), naming the exercise it goes
 * to or that it was the last (with `left` false, every set is done and there is nothing to skip);
 * `footnote` points a lasting problem to Profile → Injuries (the link's words are `link`) and
 * sharp or lasting pain to a doctor or physio. The details (where, how bad, a note) are Profile's;
 * the run, the class and Fix keep PAIN_COPY.
 */
export const PAIN_STOP = {
	title: 'Stopping is always fine',
	stop: (name: string) => `Stop ${name}`,
	sentence: (name: string, next: string | null, left = true) =>
		left
			? next === null
				? `I’ll mark the rest of ${name} as skipped. That was the last exercise.`
				: `I’ll mark the rest of ${name} as skipped and take you to ${next}.`
			: next === null
				? `Nothing is left to skip in ${name}. That was the last exercise.`
				: `Nothing is left to skip in ${name}. I’ll take you to ${next}.`,
	footnote: {
		before: 'If it keeps coming back, ',
		link: 'add it to your injuries in Profile',
		after: ' later and I’ll plan around it. If it is sharp or it lasts, see a doctor or physio.'
	}
};

export const SEVERITY_COPY: Record<Severity, ChoiceWords> = {
	mild: { label: 'Mild', detail: 'You notice it' },
	moderate: { label: 'Moderate', detail: 'It changes how you move' },
	severe: { label: 'Severe', detail: 'Sharp, or hard to move' }
};

const AREA_WORDS: Record<BodyArea, string> = {
	neck: 'your neck',
	shoulder: 'your shoulder',
	elbow: 'your elbow',
	wrist_hand: 'your wrist and hand',
	upper_back: 'your upper back',
	lower_back: 'your lower back',
	hip: 'your hip',
	groin: 'your groin',
	hamstring: 'your hamstring',
	knee: 'your knee',
	shin_calf: 'your shin and calf',
	ankle_foot: 'your ankle and foot',
	other: 'that area'
};

/** The heading over the gentler options for an area. */
export function gentlerHeading(area: BodyArea): string {
	return `Gentler on ${AREA_WORDS[area]}`;
}
