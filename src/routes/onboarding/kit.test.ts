/**
 * Onboarding's Kit question opens with the gym type's usual kit ticked while nothing is ticked yet
 * (spec §4.6, Q10): the kit the generator assumes for that gym type, in the tick list's order. A
 * list the owner has ticked or unticked stays theirs; an untouched usual kit follows the gym type
 * when it is picked again. Its lede says it ticked only where it did. A note reads on its row as
 * its start.
 */
import { describe, expect, it } from 'vitest';
import { EQUIPMENT, GYM_TYPES } from '#lib/domain/profile/catalog.ts';
import { GYM_PRESETS } from '#lib/domain/profile/gym-presets.ts';
import { GYM_PRESETS as GENERATOR_PRESETS } from '#lib/domain/programming/rules/defaults.ts';
import { kitOnOpen, noteWords, usualKit } from './kit';
import { questionsFor, ticksUsualKit } from './questions';

describe('usualKit', () => {
	it('is the kit the generator assumes for the gym type, in the tick list’s order', () => {
		// One list, read by the generator and by onboarding.
		expect(GENERATOR_PRESETS).toBe(GYM_PRESETS);
		for (const gym of GYM_TYPES) {
			const kit = usualKit(gym);
			expect([...kit].sort(), gym).toEqual([...GYM_PRESETS[gym]].sort());
			expect(kit, gym).toEqual(EQUIPMENT.filter((item) => kit.includes(item)));
		}
		expect(usualKit('none')).toEqual([]);
	});
});

describe('kitOnOpen', () => {
	it('ticks the gym type’s usual kit while nothing is ticked and the step has ticked nothing', () => {
		expect(kitOnOpen([], 'home', null)).toEqual(['barbell', 'squat_rack', 'bench']);
		expect(kitOnOpen([], 'commercial', null)).toEqual(usualKit('commercial'));
	});

	it('leaves the list alone with no gym type picked', () => {
		expect(kitOnOpen([], null, null)).toBeNull();
		expect(kitOnOpen(usualKit('home'), null, 'home')).toBeNull();
	});

	it('leaves a list that was saved or ticked as it stands', () => {
		expect(kitOnOpen(['rings'], 'commercial', null)).toBeNull();
		// The usual kit ticked, then one more: the owner's.
		expect(kitOnOpen([...usualKit('home'), 'bands'], 'commercial', 'home')).toBeNull();
		// Everything unticked after the step ticked it: the owner's too.
		expect(kitOnOpen([], 'home', 'home')).toBeNull();
		expect(kitOnOpen([], 'commercial', 'home')).toBeNull();
	});

	it('follows the gym type picked again while the kit it ticked is untouched', () => {
		expect(kitOnOpen(usualKit('home'), 'minimal', 'home')).toEqual(usualKit('minimal'));
		// Picked again as it was: nothing to change.
		expect(kitOnOpen(usualKit('home'), 'home', 'home')).toBeNull();
		// No gym's kit was nothing: still untouched.
		expect(kitOnOpen([], 'strength', 'none')).toEqual(usualKit('strength'));
	});
});

describe('Kit’s lede', () => {
	it('says it ticked the usual kit exactly where Kit opens with some ticked', () => {
		for (const gym of GYM_TYPES) {
			const opens = kitOnOpen([], gym, null) ?? [];
			expect(ticksUsualKit({ gymType: gym }), gym).toBe(opens.length > 0);
		}
		// No gym type picked, or none yet loaded: nothing is ticked.
		expect(kitOnOpen([], null, null)).toBeNull();
		expect(ticksUsualKit({ gymType: null })).toBe(false);
		expect(ticksUsualKit(null)).toBe(false);
		const [, kit] = questionsFor('equipment', { running: false, muayThai: false });
		expect(kit!.lede).toBe('I’ve ticked what most gyms have.');
		expect(kit!.ledeUnticked).toBe('Tick what you can use.');
	});
});

describe('noteWords', () => {
	it('is nothing without a note, so the row says Add', () => {
		expect(noteWords(null)).toBeUndefined();
		expect(noteWords('   ')).toBeUndefined();
	});

	it('is a short note whole, and a long one’s start cut at a word', () => {
		expect(noteWords('No bench')).toBe('No bench');
		expect(noteWords('The rack only goes to 140 kg')).toBe('The rack only…');
		expect(noteWords('Kettlebellsandclubsonly please')).toBe('Kettlebellsandcl…');
		expect(noteWords('  Two  spaces,\nand a line  ')).toBe('Two spaces, and…');
	});
});
