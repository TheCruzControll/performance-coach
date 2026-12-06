/**
 * Onboarding's equipment step as the server renders it: the question shown decides the part.
 * Where is one pick-one list of the five gym types, each hint at its row's end. Kit is the whole
 * tick list, then "What you have at home" with how much, and "Anything else?" with the note's
 * start or "Add". Every field the schema can refuse shows its refusal in a line of the question
 * that asks it.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import { EQUIPMENT, GYM_TYPES } from '#lib/domain/profile/catalog.ts';
import {
	SCHEMAS,
	validate,
	type EquipmentInput,
	type FieldErrors
} from '#lib/domain/profile/schemas.ts';
import type { SectionContext } from '#lib/ui/profile/editors.ts';
import { questionOf, questionsFor } from '../../questions';
import EquipmentStep from './EquipmentStep.svelte';

const context: SectionContext = {
	disciplines: ['strength'],
	units: { weight: 'kg', distance: 'km' }
};

const blank = (): EquipmentInput => ({
	gymType: null,
	equipment: [],
	homeEquipment: [],
	notes: null
});

const draw = (value: EquipmentInput, question: string, errors: FieldErrors = {}) =>
	render(EquipmentStep, { props: { value, errors, context, question, setup: true } }).body;

/** The page without the sheets, which are closed: what is read, in order. */
const page = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, '');

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

const inputs = (html: string, type: 'radio' | 'checkbox') =>
	[...page(html).matchAll(new RegExp(`<input[^>]*type="${type}"[^>]*>`, 'g'))].map(([tag]) => tag);

describe('Where', () => {
	it('is the five gym types as one pick-one list, each hint at its row’s end', () => {
		const html = draw({ ...blank(), gymType: 'commercial' }, 'where');
		const radios = inputs(html, 'radio');
		expect(radios.map((r) => /value="([^"]+)"/.exec(r)?.[1])).toEqual([...GYM_TYPES]);
		expect(radios.filter((r) => /\bchecked\b/.test(r))).toHaveLength(1);
		expect(page(html)).toMatch(/<fieldset[^>]*data-testid="gym-type"/);
		expect(page(html)).toMatch(
			/<legend class="visually-hidden[^"]*">Where do you train\?<\/legend>/
		);
		expect(page(html)).toMatch(
			/<span class="sub end[^"]*">Racks, machines, cables, dumbbells<\/span>/
		);
		expect(inputs(html, 'checkbox')).toEqual([]);
	});
});

describe('Kit', () => {
	it('is the whole tick list, then the home kit and Anything else as rows', () => {
		const value: EquipmentInput = {
			gymType: 'home',
			equipment: ['barbell', 'squat_rack', 'bench'],
			homeEquipment: ['dumbbells'],
			notes: 'The rack only goes to 140 kg'
		};
		const html = draw(value, 'kit');
		const boxes = inputs(html, 'checkbox');
		expect(boxes).toHaveLength(EQUIPMENT.length);
		expect(boxes.filter((b) => /\bchecked\b/.test(b))).toHaveLength(3);
		expect(page(html)).toMatch(/<fieldset[^>]*data-testid="kit"/);
		expect(page(html)).toMatch(/<legend class="visually-hidden[^"]*">What’s there\?<\/legend>/);
		const after = text(page(html).split('</fieldset>')[1]!);
		expect(after).toBe('What you have at home 1 thing Anything else? The rack only…');
		expect(page(html)).toMatch(/data-opens="home-kit"[^>]*data-testid="home-kit-row"/);
		expect(text(page(draw(blank(), 'kit')).split('</fieldset>')[1]!)).toBe(
			'What you have at home Nothing Anything else? Add'
		);
		expect(inputs(html, 'radio')).toEqual([]);
	});
});

describe('a refused save', () => {
	/** Every field the schema can refuse, each refused: the schema's own keys and words. */
	const refused = (() => {
		const result = validate(SCHEMAS.equipment, {
			gymType: 'castle',
			equipment: ['laser'],
			homeEquipment: ['bench', 'bench'],
			notes: 'x'.repeat(301)
		});
		if (result.ok) throw new Error('every field was meant to be refused');
		return result.errors;
	})();
	const questions = questionsFor('equipment', { running: false, muayThai: false });

	it('names every field of the schema', () => {
		expect(Object.keys(refused).sort()).toEqual(
			['gymType', 'equipment.0', 'homeEquipment', 'notes'].sort()
		);
	});

	it('shows each refusal in a line of the question that asks it', () => {
		for (const [key, message] of Object.entries(refused)) {
			const holder = questionOf(questions, [key]);
			expect(holder?.id, key).toBe(key === 'gymType' ? 'where' : 'kit');
			const html = page(draw(blank(), holder!.id, { [key]: message }));
			expect(text(html), key).toContain(message);
			expect(html, key).toContain('aria-invalid="true"');
		}
	});
});
