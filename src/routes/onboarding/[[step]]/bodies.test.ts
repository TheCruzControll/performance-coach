/**
 * Each onboarding step's body saves what Profile saves for its section: the Name, Running and Muay
 * Thai, equipment, exercises and week steps are presentations of their own on Profile's basics,
 * specifics, equipment, exercises and schedule (draft, schema, payload, afterSave), and every other
 * step is Profile's editor for its section. Running's Continue stays on its draft, which then
 * knows what it stored; the week's saves store the days ticked as its days a week.
 */
import { describe, expect, it } from 'vitest';
import { ONBOARDING_STEPS } from '#lib/domain/profile/onboarding.ts';
import { EDITORS, type SectionContext } from '#lib/ui/profile/editors.ts';
import type { ScheduleDraft } from '#lib/ui/profile/schedule.ts';
import type { SectionKey } from '#lib/ui/profile/sections.ts';
import type { SpecificsDraft, specificsPayload } from '#lib/ui/profile/specifics.ts';
import { bodyFor } from './bodies';
import EquipmentStep from './steps/EquipmentStep.svelte';
import FavouritesStep from './steps/FavouritesStep.svelte';
import NameStep from './steps/NameStep.svelte';
import ScheduleStep from './steps/ScheduleStep.svelte';
import SpecificsStep from './steps/SpecificsStep.svelte';

/** The section each step edits, as the route's load says (`sectionOf`). */
const sectionOf = (step: Exclude<(typeof ONBOARDING_STEPS)[number], 'review'>): SectionKey =>
	step === 'welcome' ? 'basics' : step;

describe('bodyFor', () => {
	it('asks the welcome’s name with a step of its own, on Profile’s basics as they are', async () => {
		const [own, profile] = await Promise.all([bodyFor('welcome', 'basics'), EDITORS.basics()]);
		expect(own.Editor).toBe(NameStep);
		expect(own.Editor).not.toBe(profile.Editor);
		// The same draft, the same check before posting, the same payload and the same follow-up:
		// the welcome stores exactly what Profile → Name and units stores.
		expect(own.draft).toBe(profile.draft);
		expect(own.schema).toBe(profile.schema);
		expect(own.payload).toBe(profile.payload);
		expect(own.afterSave).toBe(profile.afterSave);
	});

	it('asks Running and Muay Thai, equipment, the exercises and the week with steps of their own on Profile’s sections', async () => {
		for (const [step, Own] of [
			['specifics', SpecificsStep],
			['equipment', EquipmentStep],
			['exercises', FavouritesStep],
			['schedule', ScheduleStep]
		] as const) {
			const [own, profile] = await Promise.all([bodyFor(step, step), EDITORS[step]()]);
			expect(own.Editor, step).toBe(Own);
			expect(own.Editor, step).not.toBe(profile.Editor);
			expect(own.draft, step).toBe(profile.draft);
			expect(own.schema, step).toBe(profile.schema);
			expect(own.payload, step).toBe(profile.payload);
			expect(own.afterSave, step).toBe(profile.afterSave);
		}
	});

	it('lets Running’s draft know a heart rate its Continue stored, so “I don’t know” clears it', async () => {
		const [own, profile] = await Promise.all([
			bodyFor('specifics', 'specifics'),
			EDITORS.specifics()
		]);
		// Profile builds its draft again from what a save stored; onboarding stays on its own.
		expect(profile.stored).toBeUndefined();
		const context: SectionContext = {
			disciplines: ['distance_running', 'muay_thai'],
			units: { weight: 'kg', distance: 'km' }
		};
		const draft = own.draft({ running: null, muayThai: null }, context) as SpecificsDraft;
		draft.running!.heartRate.max = 188;
		const sent = JSON.parse(JSON.stringify(draft)) as unknown;
		// Running's Continue stored the max; back on Running, "I don't know" blanks it.
		own.stored!(draft, sent);
		draft.running!.heartRate.max = null;
		const payload = own.payload!(draft) as ReturnType<typeof specificsPayload>;
		expect(payload.running!.heartRate).toBeNull();
	});

	it('stores the days ticked as the week’s days a week before each save, where Profile asks both', async () => {
		const [own, profile] = await Promise.all([bodyFor('schedule', 'schedule'), EDITORS.schedule()]);
		// Profile keeps its own number field for the days a week (spec Q2).
		expect(profile.settle).toBeUndefined();
		const context: SectionContext = {
			disciplines: ['strength'],
			units: { weight: 'kg', distance: 'km' }
		};
		const draft = own.draft(
			{
				daysPerWeek: 5,
				availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
				preferredTimes: [],
				sessionMinutes: 60,
				constraints: null,
				commitments: [],
				updatedAt: null
			},
			context
		) as ScheduleDraft;
		own.settle!(draft);
		expect(own.payload!(draft)).toMatchObject({ daysPerWeek: 6 });
	});

	it('gives every other step Profile’s editor for its section', async () => {
		for (const step of ONBOARDING_STEPS) {
			if (step === 'review' || step === 'welcome') continue;
			if (['specifics', 'equipment', 'exercises', 'schedule'].includes(step)) continue;
			const key = sectionOf(step);
			const [own, profile] = await Promise.all([bodyFor(step, key), EDITORS[key]()]);
			expect(own.Editor, step).toBe(profile.Editor);
			expect(own.schema, step).toBe(profile.schema);
			expect(own.payload, step).toBe(profile.payload);
		}
	});
});
