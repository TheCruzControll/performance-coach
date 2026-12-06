/**
 * A step as the server renders it (svelte/server), which is what paints first; the onboarding
 * e2e specs cover the browser.
 * - `?q=` opens its question from the server's render on (StepQuestions takes it when made), so
 *   hydration does not swap the step's first question for it; a question the step does not ask is
 *   passed over.
 * - Opened from the review at a later question, Back there is the link to the review, which saves
 *   a changed step the one way Back saves (spec §7); elsewhere it is the question before.
 * - On the review with something missing, the lede that counts it describes the button, which a
 *   refused Start coaching focuses (spec §10.1, 05g).
 */
import { render } from 'svelte/server';
import { describe, expect, it, vi } from 'vitest';
import { onboardingSteps } from '#lib/domain/profile/onboarding.ts';
import type { TrainingProfile } from '#lib/domain/profile/types.ts';
import { questionsFor, type InPlay } from '../questions';
import { StepQuestions } from './questions.svelte.ts';
import Step from './Step.svelte';

vi.mock('$app/navigation', () => ({ goto: vi.fn() }));

const BOTH: InPlay = { running: true, muayThai: true };

describe('StepQuestions', () => {
	it('opens at the question it is given, from the start', () => {
		const questions = new StepQuestions(() => questionsFor('specifics', BOTH), 'muay-thai');
		expect(questions.current.id).toBe('muay-thai');
		expect(questions.first).toBe(false);
	});

	it('opens at the first question with none given, or one the step does not ask', () => {
		for (const opening of [null, 'days', 'muay-thai']) {
			const only = { running: true, muayThai: opening !== 'muay-thai' };
			const questions = new StepQuestions(() => questionsFor('specifics', only), opening);
			expect(questions.current.id, String(opening)).toBe('running');
		}
	});
});

/** The specifics step with running and Muay Thai in play and nothing told, as the load gives it. */
const specifics = (question: string | null, fromReview: boolean) =>
	render(Step, {
		props: {
			step: 'specifics',
			steps: onboardingSteps(['muay_thai', 'running']),
			completed: [],
			skipped: [],
			key: 'specifics',
			saved: { running: null, muayThai: null },
			context: { disciplines: ['muay_thai', 'running'], units: { weight: 'kg', distance: 'km' } },
			profile: null,
			fromReview,
			resume: null,
			question
		}
	}).body;

/** The opening tag of the element with this test id. */
const tagOf = (html: string, testId: string) =>
	new RegExp(`<(\\w+)[^>]*data-testid="${testId}"[^>]*>`).exec(html)?.[0] ?? '';

describe('Step, as the server renders it', () => {
	it('renders the question ?q= opens, not the step’s first', () => {
		const html = specifics('muay-thai', true);
		expect(html).toContain('data-question="muay-thai"');
		expect(html).toMatch(/<h1[^>]*>\s*How much Muay Thai\?\s*<\/h1>/);
		expect(html).not.toContain('How much do you run?');
	});

	it('passes over a question the step does not ask: its first question', () => {
		expect(specifics('days', true)).toContain('data-question="running"');
	});

	it('opened from the review at a later question, Back there is the link to the review', () => {
		const html = specifics('muay-thai', true);
		expect(html).toContain('data-question="muay-thai"');
		const back = tagOf(html, 'step-back');
		expect(back).toMatch(/^<a /);
		expect(back).toContain('href="/onboarding/review"');
	});

	it('opened at a later question but not from the review, Back is the question before', () => {
		expect(tagOf(specifics('muay-thai', false), 'step-back')).toMatch(/^<button /);
	});

	it('on the review with something missing, the lede that counts it describes the button', () => {
		const profile = {
			goals: [],
			schedule: { daysPerWeek: null }
		} as unknown as TrainingProfile;
		const html = render(Step, {
			props: {
				step: 'review',
				steps: onboardingSteps([]),
				completed: [],
				skipped: [],
				key: null,
				saved: null,
				context: null,
				profile,
				fromReview: false,
				resume: null,
				question: null
			}
		}).body;
		const button = tagOf(html, 'step-continue');
		expect(button).toMatch(/^<a /);
		const described = /aria-describedby="([^"]+)"/.exec(button)?.[1];
		expect(described).toBeTruthy();
		expect(html).toMatch(
			new RegExp(`<p[^>]*id="${described}"[^>]*>\\s*Two things left before I can plan\\.\\s*</p>`)
		);
	});

	it('describes no button while nothing is missing', () => {
		const html = specifics(null, false);
		expect(tagOf(html, 'step-continue')).not.toContain('aria-describedby');
	});
});
