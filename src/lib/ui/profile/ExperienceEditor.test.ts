/**
 * Experience as the server renders it: a row per discipline with its level. On Profile the way to
 * add one is a link, "Add something else you train"; in onboarding (`setup`) it is the list's last
 * line, "Add something else", in secondary with no chevron.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { SectionContext } from './editors';
import { blankExperience, type ExperienceState } from './experience';
import ExperienceEditor from './ExperienceEditor.svelte';

const context: SectionContext = {
	disciplines: ['running'],
	units: { weight: 'kg', distance: 'km' }
};

/** The page without the sheets, which are closed: what is read, in order. */
const page = (html: string) => html.replace(/<dialog[\s\S]*?<\/dialog>/g, '');

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

const draw = (value: ExperienceState, setup: boolean) =>
	render(ExperienceEditor, { props: { value, context, setup } }).body;

const running = (): ExperienceState => {
	const entry = blankExperience('running', []);
	return { entries: [{ ...entry, level: 'novice' }] };
};

describe('ExperienceEditor', () => {
	it('in onboarding, ends the list with Add something else, a muted line with no chevron', () => {
		const html = page(draw(running(), true));
		expect(text(html)).toBe('Running Novice Add something else');
		const add = /<button([^>]*)data-testid="add-discipline"[^>]*>([\s\S]*?)<\/button>/.exec(html);
		expect(add?.[1]).toContain('data-muted=""');
		expect(add?.[1]).toContain('class="row interactive');
		expect(add?.[2]).not.toContain('chevron-right');
		expect(html).not.toContain('Add something else you train');
	});

	it('in onboarding with nothing listed yet, is the line to add one', () => {
		expect(text(page(draw({ entries: [] }, true)))).toBe('Add something else');
	});

	it('on Profile, keeps the link Add something else you train under the rows', () => {
		const html = page(draw(running(), false));
		expect(text(html)).toBe('Running Novice Add something else you train');
		expect(html).toMatch(/<button[^>]*class="btn[^"]*"[^>]*data-testid="add-discipline"/);
		expect(html).not.toMatch(/data-muted=""[^>]*data-testid="add-discipline"/);
	});
});
