/**
 * The composer as the server renders it (v2/19c, section 6): one pill, and one round control in
 * its four states, Send or Stop by a literal aria-label (specs select `button[aria-label="Send"]`),
 * with the reason it cannot send in its placeholder. e2e/design-coach*.e2e.ts cover the browser.
 */
import { render } from 'svelte/server';
import { describe, expect, it } from 'vitest';
import Composer from './Composer.svelte';

const html = (props: Record<string, unknown> = {}) =>
	render(Composer, { props: { chrome: false, ...props } }).body;

/** The round control's opening tag. */
const control = (markup: string) => markup.match(/<button[^>]*>/)?.[0] ?? '';

describe('the composer', () => {
	it('is one pill named Message your coach, with no glass', () => {
		const markup = html();
		expect(markup).toContain('aria-label="Message your coach"');
		expect(markup).toContain('class="pill');
		expect(markup.match(/<button/g)).toHaveLength(1);
		expect(markup).toContain('placeholder="Ask your coach"');
	});

	it('with nothing typed, a quiet Send that cannot be pressed', () => {
		const send = control(html());
		expect(send).toContain('aria-label="Send"');
		expect(send).toContain('type="submit"');
		expect(send).toMatch(/\sdisabled/);
		expect(send).not.toMatch(/class="[^"]*\bready\b/);
	});

	it('with something to send, the amber Send', () => {
		const send = control(html({ value: 'How is my bench?' }));
		expect(send).toContain('aria-label="Send"');
		expect(send).not.toMatch(/\sdisabled/);
		expect(send).toMatch(/class="[^"]*\bready\b/);
	});

	it('while an answer runs, the same button is Stop: a square, never Send', () => {
		const markup = html({ running: true, value: 'Next question' });
		const stop = control(markup);
		expect(stop).toContain('aria-label="Stop"');
		expect(stop).toContain('type="button"');
		expect(stop).not.toMatch(/\sdisabled/);
		expect(markup).toContain('class="square');
		expect(markup).not.toContain('aria-label="Send"');
	});

	it('disabled, it keeps its shape and says why in its placeholder', () => {
		const markup = html({ disabled: true, placeholder: 'Coach is getting ready', value: 'kept' });
		expect(markup).toMatch(/<textarea[^>]*\sdisabled/);
		expect(markup).toContain('placeholder="Coach is getting ready"');
		expect(control(markup)).toMatch(/\sdisabled/);
		expect(control(markup)).toContain('aria-label="Send"');
	});
});
