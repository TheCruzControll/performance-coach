/**
 * Injuries as the server renders it: a row per injury with how much it limits you at its end. On
 * Profile the way to add one is a link, "Add an injury", and with none the list says "Nothing to
 * work around."; in onboarding (`setup`) it is the list's last line, in secondary with no chevron:
 * "Add an injury" with none listed, "Add another" under one or more, and with none it is just that
 * line.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import type { Injury } from '#lib/domain/profile/types.ts';
import type { SectionContext } from './editors';
import { injuriesDraft, type InjuriesDraft } from './injuries';
import InjuriesEditor from './InjuriesEditor.svelte';

const context: SectionContext = {
	disciplines: ['strength'],
	units: { weight: 'kg', distance: 'km' }
};

const text = (markup: string) =>
	markup
		.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/<[^>]+>/g, ' ')
		.replace(/&nbsp;|\s+/g, ' ')
		.trim();

const draw = (value: InjuriesDraft, setup: boolean) =>
	render(InjuriesEditor, { props: { value, context, setup } }).body;

/** The add control's tag, attributes and inner markup. */
const addOf = (html: string) => {
	const [, tag, attrs, inner] =
		/<(button|a) ([^>]*data-testid="add-injury"[^>]*)>([\s\S]*?)<\/\1>/.exec(html) ?? [];
	return { tag, attrs: attrs ?? '', inner: inner ?? '' };
};

const knee: Injury = {
	id: '0b9d6c1e-2f3a-4b5c-8d7e-9f0a1b2c3d4e',
	bodyArea: 'knee',
	side: 'left',
	severity: 'mild',
	notes: null,
	avoid: [],
	active: true,
	since: null,
	updatedAt: new Date('2026-12-01T00:00:00Z')
};

describe('InjuriesEditor', () => {
	it('in onboarding with none, is just the line Add an injury: muted, no chevron', () => {
		const html = draw({ injuries: [] }, true);
		expect(text(html)).toBe('Add an injury');
		const add = addOf(html);
		expect(add.tag).toBe('button');
		expect(add.attrs).toContain('class="row interactive');
		expect(add.attrs).toContain('data-muted=""');
		expect(add.inner).not.toContain('chevron-right');
		expect(html).not.toContain('injuries-empty');
	});

	it('in onboarding, ends the list of injuries with Add another', () => {
		const html = draw(injuriesDraft([knee]), true);
		expect(text(html)).toBe('Left knee Mild Add another');
		expect(addOf(html).attrs).toContain('data-muted=""');
		expect(html).toMatch(/data-testid="injury"/);
	});

	it('in onboarding with only injuries that are better now, adds one under none listed', () => {
		const html = draw(injuriesDraft([{ ...knee, active: false }]), true);
		expect(text(html)).toBe('Add an injury Better now Left knee');
	});

	it('on Profile, keeps the link Add an injury and says when there is nothing to work around', () => {
		const none = draw({ injuries: [] }, false);
		expect(text(none)).toBe('Nothing to work around. Add an injury');
		expect(addOf(none).attrs).toMatch(/class="btn/);
		expect(addOf(none).attrs).not.toContain('data-muted');
		const one = draw(injuriesDraft([knee]), false);
		expect(text(one)).toBe('Left knee Mild Add an injury');
		expect(one).not.toContain('Add another');
	});
});
