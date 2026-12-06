/**
 * The editors the edit screen (/profile/[section]) loads on demand, by section key. Each entry
 * imports a section's editor and the helper that builds its editing state from what the route
 * loaded. Two routes import this file: Profile's edit screen (SectionScreen.svelte) and onboarding
 * (bodies.ts, whose steps fall back to these editors, and Step.svelte, for the review's summary).
 * Each calls into it only in the browser (behind `import.meta.env.SSR`), so the server build drops
 * the editors, no other screen carries one, and no editor is part of a route's initial JavaScript
 * (docs/performance.md; `pnpm budgets` checks that no page links an editor's CSS).
 */
import type { Component } from 'svelte';
import type { Discipline } from '#lib/domain/profile/catalog.ts';
import type { FieldErrors, SchemaName } from '#lib/domain/profile/schemas.ts';
import type { AthleteProfile, Goal } from '#lib/domain/profile/types.ts';
import type { SectionKey } from './sections';

/** What every editor is told about the athlete (from the edit route's load). */
export interface SectionContext {
	disciplines: Discipline[];
	units: { weight: AthleteProfile['weightUnit']; distance: AthleteProfile['distanceUnit'] };
}

/** Every editor's props: the state it edits (bound), field errors by dotted path, context. */
export interface EditorProps<T> {
	value: T;
	errors?: FieldErrors;
	context: SectionContext;
	/** Profile: the section's whole story, such as a goal's status and past goals. */
	manage?: boolean;
	/** The heading the editor is shown under (an onboarding step's title): not repeated inside. */
	heading?: string;
	/**
	 * Onboarding: the section asked as a step's question (the v2/05 spec §4.12), laid out as Paper's
	 * first run draws it: Experience's, Strength's and Injuries' add rows, Strength's four main
	 * lifts. Off on Profile; an editor without a setup layout ignores it.
	 */
	setup?: boolean;
	/**
	 * Onboarding: the question of the step shown (`src/routes/onboarding/questions.ts`), for a step
	 * that asks several, whose body shows that question's part (Running or Muay Thai, Where or Kit).
	 */
	question?: string;
}

/** One section, ready to edit. */
export interface SectionEditor {
	Editor: Component<EditorProps<unknown>>;
	/** The editing state, built from what the section's load returned and the context. */
	draft(saved: unknown, context: SectionContext): unknown;
	/** The schema the browser checks before posting (the services check it again). */
	schema: SchemaName;
	/** What is posted, when that is not the editing state as it stands (SectionForm). */
	payload?: (value: unknown) => unknown;
	/** What else follows a save that went through, given what it saved (this device's units). */
	afterSave?: (saved: unknown) => void;
	/**
	 * Onboarding: the draft once `sent`, a copy of it, is stored and editing goes on (Continue on a
	 * question that is not the step's last). What the draft holds about what is stored comes up to
	 * date (specifics: whether a heart rate is), as in a draft built from what is stored now.
	 */
	stored?: (draft: unknown, sent: unknown) => void;
	/**
	 * Onboarding: what a save of the step sets in the draft first, from the answers given (the
	 * week's days a week, which are the days ticked: the v2/05 spec Q2). Run on every save the step
	 * makes, Continue's and the one Back or Finish later make on the way out.
	 */
	settle?: (draft: unknown) => void;
}

/**
 * An editor and its draft, checked against each other here and stored without their type: the
 * screen only ever hands a draft back to the editor it was built for.
 */
function section<T>(
	Editor: Component<EditorProps<T>>,
	draft: (saved: never, context: SectionContext) => T,
	schema: SchemaName,
	payload?: (value: T) => unknown
): SectionEditor {
	return {
		Editor: Editor as unknown as SectionEditor['Editor'],
		draft,
		schema,
		payload: payload as SectionEditor['payload']
	};
}

/** Onboarding's review: the whole profile at a glance, loaded on demand like the editors. */
export const loadSummary = () => import('./ProfileSummary.svelte');

export const EDITORS: Record<SectionKey, () => Promise<SectionEditor>> = {
	// The goals as loaded: each goal is drafted in its own sheet, and saves on its own.
	goals: () =>
		import('./GoalsEditor.svelte').then((editor) =>
			section(editor.default, (goals: Goal[]) => goals, 'goal')
		),
	experience: () =>
		Promise.all([import('./ExperienceEditor.svelte'), import('./experience')]).then(
			([editor, { experienceDraft, experiencePayload }]) =>
				section(editor.default, experienceDraft, 'experience', experiencePayload)
		),
	equipment: () =>
		Promise.all([import('./EquipmentEditor.svelte'), import('./equipment')]).then(
			([editor, { equipmentDraft }]) => section(editor.default, equipmentDraft, 'equipment')
		),
	strength: () =>
		Promise.all([import('./BaselinesEditor.svelte'), import('./strength')]).then(
			([editor, { baselinesDraft, baselinesPayload }]) =>
				section(editor.default, baselinesDraft, 'baselines', baselinesPayload)
		),
	basics: () =>
		Promise.all([import('./BasicsEditor.svelte'), import('./basics')]).then(
			([editor, { basicsDraft, deviceFollows }]) => ({
				...section(editor.default, basicsDraft, 'basics'),
				afterSave: deviceFollows as (saved: unknown) => void
			})
		),
	specifics: () =>
		Promise.all([import('./SpecificsEditor.svelte'), import('./specifics')]).then(
			([editor, { specificsDraft, specificsPayload }]) =>
				section(editor.default, specificsDraft, 'specifics', specificsPayload)
		),
	body: () =>
		Promise.all([import('./BodyEditor.svelte'), import('./body')]).then(
			([editor, { bodyDraft, bodyPayload }]) =>
				section(editor.default, bodyDraft, 'body', bodyPayload)
		),
	injuries: () =>
		Promise.all([import('./InjuriesEditor.svelte'), import('./injuries')]).then(
			([editor, { injuriesDraft, injuriesPayload }]) =>
				section(editor.default, injuriesDraft, 'injuries', injuriesPayload)
		),
	exercises: () =>
		Promise.all([import('./ExercisesEditor.svelte'), import('./exercise-preferences')]).then(
			([editor, { exercisesDraft, exercisesPayload }]) =>
				section(editor.default, exercisesDraft, 'exercises', exercisesPayload)
		),
	schedule: () =>
		Promise.all([import('./ScheduleEditor.svelte'), import('./schedule')]).then(
			([editor, { scheduleDraft, schedulePayload }]) =>
				section(editor.default, scheduleDraft, 'schedule', schedulePayload)
		)
};
