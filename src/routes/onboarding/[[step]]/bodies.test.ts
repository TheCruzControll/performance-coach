/**
 * Each onboarding step's body saves what Profile saves for its section: the Name, Running and Muay
 * Thai, and equipment steps are presentations of their own on Profile's basics, specifics and
 * equipment (draft, schema, payload, afterSave), and every other step is Profile's editor for its
 * section.
 */
import { describe, expect, it } from 'vitest';
import { ONBOARDING_STEPS } from '#lib/domain/profile/onboarding.ts';
import { EDITORS } from '#lib/ui/profile/editors.ts';
import type { SectionKey } from '#lib/ui/profile/sections.ts';
import { bodyFor } from './bodies';
import EquipmentStep from './steps/EquipmentStep.svelte';
import NameStep from './steps/NameStep.svelte';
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

	it('asks Running and Muay Thai, and equipment, with steps of their own on Profile’s sections', async () => {
		for (const [step, Own] of [
			['specifics', SpecificsStep],
			['equipment', EquipmentStep]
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

	it('gives every other step Profile’s editor for its section', async () => {
		for (const step of ONBOARDING_STEPS) {
			if (step === 'review' || step === 'welcome') continue;
			if (step === 'specifics' || step === 'equipment') continue;
			const key = sectionOf(step);
			const [own, profile] = await Promise.all([bodyFor(step, key), EDITORS[key]()]);
			expect(own.Editor, step).toBe(profile.Editor);
			expect(own.schema, step).toBe(profile.schema);
			expect(own.payload, step).toBe(profile.payload);
		}
	});
});
