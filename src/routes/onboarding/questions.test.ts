import { describe, expect, it } from 'vitest';
import { ONBOARDING_STEPS, STEP_INFO } from '#lib/domain/profile/onboarding.ts';
import { SCHEMAS, validate } from '#lib/domain/profile/schemas.ts';
import { baselinesDraft, baselinesPayload, newLift } from '#lib/ui/profile/strength.ts';
import { DONT_KNOW, questionsFor, RESUME_WHERE, resumeLine, type InPlay } from './questions';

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

	it('gives the optional steps but strength a skip that is a plain Skip of the whole step', () => {
		for (const step of ONBOARDING_STEPS) {
			const [question] = questionsFor(step, ALL);
			if (step === 'strength') continue;
			if (STEP_INFO[step].optional) {
				expect(question!.skip, step).toEqual({ label: 'Skip', does: 'step' });
			} else {
				expect(question!.skip, step).toBeUndefined();
			}
		}
	});

	it('words strength’s skip as week one finding the lifts: the answer “I don’t know my numbers”', () => {
		const [lifts] = questionsFor('strength', ALL);
		expect(lifts!.skip).toEqual({
			label: 'Skip, week one will find them',
			does: 'answer',
			answer: DONT_KNOW
		});
		expect(lifts!.lede).toBe('A recent heavy set is enough.');
		expect(lifts!.ledeAnswered).toBe('Week one finds your numbers.');
		for (const step of ONBOARDING_STEPS.filter((s) => s !== 'strength')) {
			expect(questionsFor(step, ALL)[0]!.ledeAnswered, step).toBeUndefined();
			expect(questionsFor(step, ALL)[0]!.skip?.does, step).not.toBe('answer');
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

describe('DONT_KNOW, strength’s skip', () => {
	/** A lift as the services return it: what was saved, before the body loads. */
	const saved = { id: '3f0c2b1e', lift: 'back_squat', source: 'tested', value: 140, unit: 'kg' };

	it('is offered only with no lift, whether saved or drafted', () => {
		expect(DONT_KNOW.offered({ unknown: false, lifts: [] })).toBe(true);
		expect(DONT_KNOW.offered({ unknown: true, lifts: [] })).toBe(true);
		expect(DONT_KNOW.offered({ unknown: false, lifts: [saved] })).toBe(false);
		// A lift in the draft, even one still without its numbers, holds it back.
		expect(DONT_KNOW.offered(baselinesDraft({ unknown: false, lifts: [] }))).toBe(true);
		const draft = baselinesDraft({ unknown: false, lifts: [] });
		draft.lifts.push(newLift('deadlift', 'kg'));
		expect(DONT_KNOW.offered(draft)).toBe(false);
	});

	it('is given once “I don’t know” is the answer', () => {
		expect(DONT_KNOW.given({ unknown: true, lifts: [] })).toBe(true);
		expect(DONT_KNOW.given({ unknown: false, lifts: [] })).toBe(false);
	});

	it('sets “I don’t know” in the draft, which then posts no lifts and passes the schema', () => {
		const draft = baselinesDraft({ unknown: false, lifts: [] });
		DONT_KNOW.give(draft);
		expect(draft).toEqual({ unknown: true, lifts: [] });
		expect(DONT_KNOW.given(draft)).toBe(true);
		expect(validate(SCHEMAS.baselines, baselinesPayload(draft))).toEqual({
			ok: true,
			data: { unknown: true, lifts: [] }
		});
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
