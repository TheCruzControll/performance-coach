import { describe, expect, it } from 'vitest';
import { ONBOARDING_STEPS, STEP_INFO } from '#lib/domain/profile/onboarding.ts';
import { questionsFor, RESUME_WHERE, resumeLine, type InPlay } from './questions';

const ALL: InPlay = { running: true, muayThai: true };
const NONE: InPlay = { running: false, muayThai: false };

describe('questionsFor', () => {
	it('asks every step one question, of that step, in v2/05a', () => {
		for (const step of ONBOARDING_STEPS) {
			const questions = questionsFor(step, ALL);
			expect(questions, step).toHaveLength(1);
			expect(questions[0]!.step, step).toBe(step);
		}
	});

	it('gives every question a title and a layout the frame places', () => {
		for (const step of ONBOARDING_STEPS) {
			const [question] = questionsFor(step, ALL);
			expect(question!.title.length, step).toBeGreaterThan(0);
			expect(['top', 'foot', 'centre'], step).toContain(question!.layout);
		}
	});

	it('places only Name at the foot', () => {
		const foot = ONBOARDING_STEPS.filter((step) => questionsFor(step, ALL)[0]!.layout === 'foot');
		expect(foot).toEqual(['welcome']);
	});

	it('asks the running question when running is in play, else the Muay Thai one', () => {
		expect(questionsFor('specifics', { running: true, muayThai: true })[0]!.id).toBe('running');
		expect(questionsFor('specifics', { running: true, muayThai: false })[0]!.id).toBe('running');
		expect(questionsFor('specifics', { running: false, muayThai: true })[0]!.id).toBe('muay-thai');
		expect(questionsFor('specifics', NONE)[0]!.id).toBe('running');
	});

	it('gives the optional steps a skip that is a plain Skip of the whole step', () => {
		for (const step of ONBOARDING_STEPS) {
			const [question] = questionsFor(step, ALL);
			if (STEP_INFO[step].optional) {
				expect(question!.skip, step).toEqual({ label: 'Skip', does: 'step' });
			} else {
				expect(question!.skip, step).toBeUndefined();
			}
		}
	});

	it('words the review’s button as Start coaching and every other one as Continue', () => {
		expect(questionsFor('review', ALL)[0]!.button).toBe('Start coaching');
		for (const step of ONBOARDING_STEPS.filter((s) => s !== 'review')) {
			expect(questionsFor(step, ALL)[0]!.button, step).toBeUndefined();
		}
	});

	it('gives a lede with an open goal to goals only', () => {
		expect(questionsFor('goals', ALL)[0]!.ledeWithGoal).toBe(
			'When two compete, I plan around the first.'
		);
		for (const step of ONBOARDING_STEPS.filter((s) => s !== 'goals')) {
			expect(questionsFor(step, ALL)[0]!.ledeWithGoal, step).toBeUndefined();
		}
	});

	it('names the fields each question holds', () => {
		for (const step of ONBOARDING_STEPS) {
			expect(questionsFor(step, ALL)[0]!.fields.length, step).toBeGreaterThan(0);
		}
	});
});

describe('the resume line', () => {
	it('says where the owner stopped, for every step', () => {
		for (const step of ONBOARDING_STEPS) {
			expect(RESUME_WHERE[step], step).toBeTruthy();
		}
		expect(resumeLine('schedule')).toBe('You stopped at your week. Your answers so far are saved.');
	});
});
