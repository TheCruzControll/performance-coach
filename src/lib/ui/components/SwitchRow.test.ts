/**
 * SwitchRow as the server renders it: a button that is a switch, named by its label alone, with
 * the state in aria-checked and On or Off drawn at its end, hidden from assistive tech, so the
 * name is never "Sound On".
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import SwitchRow from './SwitchRow.svelte';

const draw = (props: Partial<ComponentProps<typeof SwitchRow>>) =>
	render(SwitchRow, { props: { label: 'Sound when rest ends', checked: true, ...props } }).body;

describe('SwitchRow', () => {
	it('is a switch button that says On, hidden from assistive tech', () => {
		const html = draw({ 'data-testid': 'setting-sound' });
		expect(html).toMatch(
			/<button[^>]*role="switch"[^>]*aria-checked="true"[^>]*data-testid="setting-sound"/
		);
		expect(html).toMatch(/<span class="words[^"]*">Sound when rest ends<\/span>/);
		expect(html).toMatch(/<span class="value[^"]*" aria-hidden="true">On<\/span>/);
	});

	it('says Off in its quieter tone when off', () => {
		const html = draw({ checked: false });
		expect(html).toContain('aria-checked="false"');
		expect(html).toMatch(/<span class="value[^"]*off[^"]*" aria-hidden="true">Off<\/span>/);
	});

	it('is held when disabled', () => {
		expect(draw({ disabled: true })).toMatch(/<button[^>]*disabled/);
		expect(draw({})).not.toMatch(/<button[^>]*disabled/);
	});
});
