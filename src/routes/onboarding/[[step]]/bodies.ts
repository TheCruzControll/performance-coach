/**
 * Each onboarding step's body, loaded on demand (the v2/05 spec §2.1): the step's own presentation
 * where its sub-row has built one, else the Profile editor for its section (editors.ts). Either way
 * the draft, schema, payload and afterSave are Profile's own, from the same `src/lib/ui/profile`
 * helpers, so a step saves exactly what Profile saves. Only Step.svelte imports this, and only
 * behind `import.meta.env.SSR`: the server build drops it, so the server never reaches a body (it
 * would link the body's CSS into the page). `pnpm budgets` reads the components imported here
 * (scripts/lib/body-registries.ts) and fails the page if it links one's CSS. Goals' body is
 * Profile's GoalsEditor, whose onboarding branch is onboarding's own (v2/05b). Experience's and
 * strength's are Profile's ExperienceEditor and BaselinesEditor in their setup layout (v2/05c),
 * which the frame asks every body for (`setup`): the same editors, drafts and saves as Profile's.
 * Running and Muay Thai, and equipment, are presentations of their own (v2/05d), a part per
 * question, on Profile's specifics and equipment drafts. The week is one too (v2/05e), on
 * Profile's schedule draft, whose days a week every save of the step sets to the days ticked.
 * Injuries is Profile's InjuriesEditor in its setup layout, the exercises a presentation of their
 * own on Profile's draft, and body Profile's BodyEditor as it is (v2/05f). The review's body is its
 * list of answers (v2/05g, `loadReview`), which edits no section.
 */
import type { OnboardingStep } from '#lib/domain/profile/onboarding.ts';
import { EDITORS, type SectionEditor } from '#lib/ui/profile/editors.ts';
import type { SectionKey } from '#lib/ui/profile/sections.ts';

/** The steps with a presentation of their own. */
const OWN: Partial<Record<OnboardingStep, () => Promise<SectionEditor>>> = {
	// Profile's basics, asked as a name and a line of units: the same draft and schema, and the
	// device follows the units saved.
	welcome: () =>
		Promise.all([import('./steps/NameStep.svelte'), import('#lib/ui/profile/basics.ts')]).then(
			([step, { basicsDraft, deviceFollows }]) => ({
				Editor: step.default as unknown as SectionEditor['Editor'],
				draft: basicsDraft,
				schema: 'basics',
				afterSave: deviceFollows as (saved: unknown) => void
			})
		),
	// Profile's specifics, asked as Running's and Muay Thai's numbers: the same draft, schema and
	// payload. Running's Continue stores the step and stays on its draft, which then knows whether
	// a heart rate is stored, so "I don't know" on all three afterwards clears them.
	specifics: () =>
		Promise.all([
			import('./steps/SpecificsStep.svelte'),
			import('#lib/ui/profile/specifics.ts')
		]).then(([step, { specificsDraft, specificsPayload, specificsStored }]) => ({
			Editor: step.default as unknown as SectionEditor['Editor'],
			draft: specificsDraft as SectionEditor['draft'],
			schema: 'specifics',
			payload: specificsPayload as SectionEditor['payload'],
			stored: specificsStored as SectionEditor['stored']
		})),
	// Profile's exercises, asked as one list of More and Less lines: the same draft, schema and
	// payload, and the same search to add one.
	exercises: () =>
		Promise.all([
			import('./steps/FavouritesStep.svelte'),
			import('#lib/ui/profile/exercise-preferences.ts')
		]).then(([step, { exercisesDraft, exercisesPayload }]) => ({
			Editor: step.default as unknown as SectionEditor['Editor'],
			draft: exercisesDraft as SectionEditor['draft'],
			schema: 'exercises',
			payload: exercisesPayload as SectionEditor['payload']
		})),
	// Profile's equipment, asked as Where and Kit: the same draft and schema.
	equipment: () =>
		Promise.all([
			import('./steps/EquipmentStep.svelte'),
			import('#lib/ui/profile/equipment.ts')
		]).then(([step, { equipmentDraft }]) => ({
			Editor: step.default as unknown as SectionEditor['Editor'],
			draft: equipmentDraft as SectionEditor['draft'],
			schema: 'equipment'
		})),
	// Profile's schedule, asked as Days, Session length, Time of day and Classes: the same draft,
	// schema and payload. The days a week are the days ticked (spec Q2), set before each save.
	schedule: () =>
		Promise.all([
			import('./steps/ScheduleStep.svelte'),
			import('#lib/ui/profile/schedule.ts')
		]).then(([step, { scheduleDraft, schedulePayload, daysFromTicks }]) => ({
			Editor: step.default as unknown as SectionEditor['Editor'],
			draft: scheduleDraft as SectionEditor['draft'],
			schema: 'schedule',
			payload: schedulePayload as SectionEditor['payload'],
			settle: daysFromTicks as SectionEditor['settle']
		}))
};

/** The body of `step`, which edits Profile's section `key`. */
export const bodyFor = (step: OnboardingStep, key: SectionKey): Promise<SectionEditor> =>
	(OWN[step] ?? EDITORS[key])();

/** The review's body: a line per answer, each a link to its step (steps/ReviewList.svelte). */
export const loadReview = () => import('./steps/ReviewList.svelte');
