/**
 * The lines of onboarding's goal form (GoalSetupSheet), built from the draft it edits, and where
 * the shared schema's refusals show on them. Its own module, imported only by GoalSetupSheet,
 * which GoalsEditor loads on first intent: the discipline names and the day in words it reads
 * stay out of the initial JS of every page that imports goals.ts (Past goals among them).
 */
import { DISCIPLINE_INFO } from '#lib/domain/profile/catalog.ts';
import type { FieldErrors } from '#lib/domain/profile/schemas.ts';
import { longDate } from '#lib/ui/program/words.ts';
import type { GoalDraft } from './goals.ts';

/** A line of onboarding's goal form, and the sheet it opens. */
export type SetupGoalLineId =
	'when' | 'training' | 'type' | 'target' | 'rules' | 'improve' | 'measure' | 'by';

/** One line of onboarding's goal form (GoalSetupSheet): its word, its answer, what it holds. */
export interface SetupGoalLine {
	id: SetupGoalLineId;
	/** The word in the lead column, and the title of the sheet the line opens. */
	label: string;
	/** The answer in words, or null while there is none. */
	answer: string | null;
	/** What the line says while it has no answer. */
	placeholder: string;
	/** The goal cannot be saved without an answer here (the shared schema's rule). */
	required: boolean;
	/** The draft's fields this line holds: an error on one of them shows on the line. */
	fields: (keyof GoalDraft)[];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** The words typed, or null when there are none. */
const typed = (...parts: string[]) =>
	parts
		.map((part) => part.trim())
		.filter(Boolean)
		.join(', ') || null;

/** A date as a day in words ('Sunday 12 April'), or null while it is not a whole date. */
const dayWords = (iso: string) => (ISO_DATE.test(iso) ? longDate(iso) : null);

/**
 * The lines of onboarding's goal form under its name (Paper, 2 · First run, "New goal sheet": a
 * name and four lines), each a word in the lead column and the answer after it. An event asks
 * When, Training, Type, Target and Rules; a general goal Training, Improve, Measured by and By
 * when. Type, Improve and Measured by are not drawn (spec Q3): the shared schema needs them. The
 * disciplines read as their short names, your own one by the name it was given.
 */
export function setupGoalWords(draft: GoalDraft): SetupGoalLine[] {
	const training: SetupGoalLine = {
		id: 'training',
		label: 'Training',
		answer: typed(
			...draft.disciplines.map((d) =>
				d === 'custom' && draft.customDiscipline.trim()
					? draft.customDiscipline
					: DISCIPLINE_INFO[d].short
			)
		),
		placeholder: 'Add',
		required: true,
		fields: ['disciplines', 'customDiscipline']
	};
	if (draft.kind === 'general') {
		return [
			training,
			{
				id: 'improve',
				label: 'Improve',
				answer: typed(draft.focus),
				placeholder: 'Add',
				required: true,
				fields: ['focus']
			},
			{
				id: 'measure',
				label: 'Measured by',
				answer: typed(draft.measure),
				placeholder: 'Add',
				required: true,
				fields: ['measure']
			},
			{
				id: 'by',
				label: 'By when',
				answer: dayWords(draft.targetDate),
				placeholder: 'Add',
				required: false,
				fields: ['targetDate']
			}
		];
	}
	return [
		{
			id: 'when',
			label: 'When',
			answer: dayWords(draft.eventDate),
			placeholder: 'Add',
			required: true,
			fields: ['eventDate']
		},
		training,
		{
			id: 'type',
			label: 'Type',
			answer: typed(draft.eventType),
			placeholder: 'Add',
			required: true,
			fields: ['eventType']
		},
		{
			id: 'target',
			label: 'Target',
			answer: typed(draft.targetPerformance),
			placeholder: 'Add',
			required: false,
			fields: ['targetPerformance']
		},
		{
			id: 'rules',
			label: 'Rules',
			answer: typed(draft.weightClass, draft.requirements),
			placeholder: 'Weight class, notes',
			required: false,
			fields: ['weightClass', 'requirements']
		}
	];
}

/** An error at `path` belongs to the field: the field itself, or a part of it (`disciplines.0`). */
const isOf = (path: string, field: string) => path === field || path.startsWith(`${field}.`);

/** The messages for the line's fields, in the line's order. The form shows the first. */
export const lineErrors = (line: SetupGoalLine, errors: FieldErrors): string[] =>
	line.fields.flatMap((field) =>
		Object.entries(errors)
			.filter(([path]) => isOf(path, field))
			.map(([, message]) => message)
	);

/**
 * What no line and no field shows: a rule about the goal as a whole is the save's own failure
 * (`''`), the name has its field, and anything else no line holds (a field this form does not
 * show, posted back as stored) is said in the red line above Save, so nothing is refused silently.
 */
export const unplacedErrors = (lines: SetupGoalLine[], errors: FieldErrors): string[] =>
	Object.entries(errors)
		.filter(
			([path]) =>
				path !== '' &&
				path !== 'title' &&
				!lines.some((line) => line.fields.some((field) => isOf(path, field)))
		)
		.map(([, message]) => message);
