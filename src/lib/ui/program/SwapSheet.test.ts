/**
 * Swap's body as the server renders it (Instrument v2, v2/08b2; Paper, 4 · Train "Swap one lift",
 * "Nothing fits"): one line while the alternatives stream, one red line and Try again if they
 * could not be read, Nothing fits with its why and Update your equipment, and otherwise a plain
 * choice with the switch, whose words say what it does only once it is on.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { SwapChoices } from './session-words';
import SwapSheet from './SwapSheet.svelte';

/** The body's text, its tags and Svelte's comments gone, its spaces collapsed. */
const text = (html: string) =>
	html
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();

const body = (choices: SwapChoices | null | undefined, name = 'Back squat') =>
	render(SwapSheet, {
		props: {
			sessionLineage: '00000000-0000-4000-8000-000000000081',
			version: 1,
			exercise: { lineage: '00000000-0000-4000-8000-000000000082', name, choices }
		}
	}).body;

const ALTERNATIVES: SwapChoices = {
	alternatives: [
		{ id: 'a', name: 'Front squat', reason: 'Does the same job as back squat.' },
		{ id: 'b', name: 'Goblet squat', reason: 'A lighter squat.' }
	],
	blocked: null
};

describe('SwapSheet', () => {
	it('says it is finding the alternatives while they stream, in one line', () => {
		const html = body(undefined);
		expect(html).toMatch(/role="status"[^>]*aria-busy="true"[^>]*data-testid="swap-loading"/);
		expect(text(html)).toBe('Finding lifts that do the same job…');
	});

	it('says the alternatives could not be read in one red line, with Try again', () => {
		const html = body(null);
		expect(html).toContain('data-testid="swap-error"');
		expect(html).toMatch(/role="alert"/);
		expect(text(html)).toBe('Couldn’t find the alternatives. Try again');
		expect(html).toMatch(/<button type="button" class="text-link again[^"]*" data-strong/);
	});

	it('says nothing fits and why, then offers Update your equipment', () => {
		const html = body({ alternatives: [], blocked: 'Needs a barbell and a rack' });
		expect(text(html)).toBe(
			'No other lift does the job of back squat with the equipment you have. Needs a barbell and a rack. Update your equipment Profile'
		);
		expect(html).toMatch(/<a [^>]*href="\/profile\/equipment"[^>]*data-testid="swap-equipment"/);
		// Its why after a space of its own, so the two sentences never run together.
		expect(html).toMatch(
			/have\.(<!--[^>]*-->)*<span data-testid="swap-blocked"> Needs a barbell and a rack\.<\/span>/
		);
		expect(html).not.toContain('type="radio"');
		// Without a why, the sentence alone.
		expect(text(body({ alternatives: [], blocked: null }))).toBe(
			'No other lift does the job of back squat with the equipment you have. Update your equipment Profile'
		);
	});

	it('offers the alternatives as one plain choice, and the switch with no words while off', () => {
		const html = body(ALTERNATIVES);
		expect(text(html)).toBe(
			'Each does the same job. Best fit first. Swap back squat for Front squat Does the same job as back squat. Goblet squat A lighter squat. Never give me back squat again'
		);
		expect(html.match(/type="radio"/g)).toHaveLength(2);
		expect(html).toMatch(/<legend class="visually-hidden[^"]*">Swap back squat for<\/legend>/);
		expect(html).toMatch(/role="switch"[^>]*data-testid="swap-never"/);
		// Its own reason field is gone: the host's Add a reason takes it.
		expect(html).not.toContain('<textarea');
		expect(html).not.toContain('Off: this session only');
	});

	it('keeps a word in capitals in a name it puts in lower case', () => {
		const html = body(ALTERNATIVES, 'RDL');
		expect(html).toMatch(/<legend class="visually-hidden[^"]*">Swap RDL for<\/legend>/);
		expect(text(html)).toContain('Never give me RDL again');
		expect(text(body({ alternatives: [], blocked: null }, 'T-bar row'))).toContain(
			'No other lift does the job of T-bar row with the equipment you have.'
		);
	});
});
