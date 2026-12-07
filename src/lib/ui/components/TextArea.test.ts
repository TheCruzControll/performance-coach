/**
 * TextArea as the server renders it: its label names the field, and `hideLabel` keeps that name
 * for assistive technology while drawing nothing (v2/11k: a note's sheet is titled by its words).
 */
import type { ComponentProps } from 'svelte';
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import TextArea from './TextArea.svelte';

const draw = (props: Partial<ComponentProps<typeof TextArea>>) =>
	render(TextArea, { props: { label: 'Note on Back squat', value: '', ...props } }).body;

describe('TextArea', () => {
	it('draws its label above the field, wired to it', () => {
		const html = draw({});
		expect(html).toMatch(/<label class="label[^"]*" for="([^"]+)">\s*Note on Back squat/);
		expect(html).not.toContain('visually-hidden');
	});

	it('hides the label from the eye, not from assistive technology', () => {
		const html = draw({ hideLabel: true });
		expect(html).toMatch(
			/<label class="label[^"]*visually-hidden[^"]*" for="[^"]+">\s*Note on Back squat/
		);
	});
});
