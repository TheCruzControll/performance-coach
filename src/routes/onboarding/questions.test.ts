import { describe, expect, it } from 'vitest';
import { WEEKDAYS, type Discipline, type Weekday } from '#lib/domain/profile/catalog.ts';
import { ONBOARDING_STEPS, STEP_INFO } from '#lib/domain/profile/onboarding.ts';
import { SCHEMAS, validate } from '#lib/domain/profile/schemas.ts';
import type {
	ExperienceEntry,
	Goal,
	MuayThaiProfile,
	RunningProfile,
	Schedule
} from '#lib/domain/profile/types.ts';
import { bodyDraft } from '#lib/ui/profile/body.ts';
import { daysFromTicks, scheduleDraft, tickedDays } from '#lib/ui/profile/schedule.ts';
import { muayThaiDraft, runningDraft } from '#lib/ui/profile/specifics.ts';
import { baselinesDraft, baselinesPayload, newLift } from '#lib/ui/profile/strength.ts';
import { specificsUntold } from '#lib/ui/profile/summary.ts';
import {
	daysButton,
	DONT_KNOW,
	gapsLede,
	inPlayFor,
	questionOf,
	questionsFor,
	restoreFields,
	RESUME_WHERE,
	resumeLine,
	reviewGaps,
	savedOnLeaving,
	settleDraft,
	storeAfter,
	storedThrough,
	storeOf,
	type InPlay
} from './questions';

const ALL: InPlay = { running: true, muayThai: true };
const NONE: InPlay = { running: false, muayThai: false };

/** The steps that ask several questions, and how many (v2/05d, v2/05e). */
const SEVERAL: Partial<Record<string, number>> = { specifics: 2, equipment: 2, schedule: 4 };

describe('questionsFor', () => {
	it('asks every step but specifics, equipment and the week one question, every question of its step', () => {
		for (const step of ONBOARDING_STEPS) {
			const questions = questionsFor(step, ALL);
			expect(questions.length, step).toBe(SEVERAL[step] ?? 1);
			for (const question of questions) expect(question.step, step).toBe(step);
		}
		const ids = ONBOARDING_STEPS.flatMap((step) => questionsFor(step, ALL).map((q) => q.id));
		expect(new Set(ids).size).toBe(ids.length);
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

	it('asks Running and Muay Thai each only while in play, Running first', () => {
		const ids = (inPlay: InPlay) => questionsFor('specifics', inPlay).map((q) => q.id);
		expect(ids({ running: true, muayThai: true })).toEqual(['running', 'muay-thai']);
		expect(ids({ running: true, muayThai: false })).toEqual(['running']);
		expect(ids({ running: false, muayThai: true })).toEqual(['muay-thai']);
		// A step that applies has one in play; Running stands in, so there is a question to show.
		expect(ids(NONE)).toEqual(['running']);
	});

	it('words Running and Muay Thai as Paper does, each skipping only itself', () => {
		const [running, muayThai] = questionsFor('specifics', ALL);
		expect(running).toMatchObject({
			title: 'How much do you run?',
			lede: 'Roughly is fine.',
			layout: 'top',
			skip: { label: 'Skip, your first runs will tell me', does: 'question' },
			fields: ['running']
		});
		expect(muayThai).toMatchObject({
			title: 'How much Muay Thai?',
			lede: 'I plan the lifting and runs around it.',
			layout: 'top',
			skip: { label: 'Skip this one', does: 'question' },
			fields: ['muayThai']
		});
	});

	it('asks Where, then Kit; Where’s skip skips the step, and Kit has none', () => {
		const [where, kit] = questionsFor('equipment', NONE);
		expect(where).toMatchObject({
			id: 'where',
			title: 'Where do you train?',
			layout: 'top',
			skip: { label: 'Skip, I’ll assume a full gym', does: 'step' },
			fields: ['gymType']
		});
		expect(where!.lede).toBeUndefined();
		expect(kit).toMatchObject({
			id: 'kit',
			title: 'What’s there?',
			lede: 'I’ve ticked what most gyms have.',
			layout: 'top',
			fields: ['equipment', 'homeEquipment', 'notes']
		});
		expect(kit!.skip).toBeUndefined();
	});

	it('asks the week as Days, Session length, Time of day and Classes, none with a skip', () => {
		const [days, length, times, classes] = questionsFor('schedule', NONE);
		expect(days).toMatchObject({
			id: 'days',
			title: 'Which days?',
			layout: 'top',
			fields: ['availableDays', 'daysPerWeek']
		});
		expect(days!.lede).toBeUndefined();
		expect(length).toMatchObject({
			id: 'length',
			title: 'How long is a session?',
			lede: 'Warm-up included.',
			layout: 'centre',
			fields: ['sessionMinutes']
		});
		expect(times).toMatchObject({
			id: 'times',
			title: 'When in the day?',
			layout: 'top',
			fields: ['preferredTimes']
		});
		expect(times!.lede).toBeUndefined();
		expect(classes).toMatchObject({
			id: 'classes',
			title: 'Anything fixed already?',
			lede: 'Classes, club runs, team training. I build around them.',
			layout: 'top',
			fields: ['commitments', 'constraints']
		});
		for (const question of questionsFor('schedule', NONE)) {
			expect(question.skip, question.id).toBeUndefined();
		}
		// Only Session length is centred; every other question but Name sits at the top.
		const centred = ONBOARDING_STEPS.flatMap((step) => questionsFor(step, ALL)).filter(
			(q) => q.layout === 'centre'
		);
		expect(centred.map((q) => q.id)).toEqual(['length']);
	});

	it('words exercises’ and body’s skips as what happens instead, each skipping the whole step', () => {
		const [favourites] = questionsFor('exercises', ALL);
		expect(favourites).toMatchObject({
			id: 'favourites',
			title: 'Any favourites?',
			lede: 'More of some, less of others.',
			layout: 'top',
			skip: { label: 'Skip, no strong feelings', does: 'step' }
		});
		const [body] = questionsFor('body', ALL);
		expect(body).toMatchObject({
			id: 'body',
			title: 'Body and food',
			lede: 'Only for fuelling and weight targets. It never overrides your training.',
			layout: 'top',
			skip: { label: 'Skip, plan without it', does: 'step' }
		});
	});

	it('gives injuries no skip, though the step is optional: Continue with none stores none (Q9)', () => {
		expect(STEP_INFO.injuries.optional).toBe(true);
		const [injuries] = questionsFor('injuries', ALL);
		expect(injuries).toMatchObject({
			id: 'injuries',
			title: 'Anything to work around?',
			lede: 'I’ll plan around it, not through it.',
			layout: 'top',
			fields: ['injuries']
		});
		expect(injuries!.skip).toBeUndefined();
	});

	it('gives every step that is required no skip, and no question a plain Skip', () => {
		for (const step of ONBOARDING_STEPS) {
			for (const question of questionsFor(step, ALL)) {
				if (!STEP_INFO[step].optional) expect(question.skip, question.id).toBeUndefined();
				expect(question.skip?.label, question.id).not.toBe('Skip');
			}
		}
	});

	it('opens the exercises’ question at a refused exercise, whose error names the payload’s list', () => {
		const exercises = questionsFor('exercises', ALL);
		expect(questionOf(exercises, ['items.3.exercise'])?.id).toBe('favourites');
		expect(questionOf(exercises, ['items'])?.id).toBe('favourites');
	});

	it('opens Body’s question at every answer its body asks, the body weight among them', () => {
		const body = questionsFor('body', ALL);
		const draft = bodyDraft({
			profile: {
				weightUnit: 'kg',
				birthYear: null,
				nutritionPhase: null,
				targetWeight: null,
				targetDate: null,
				targetWeightUnit: null
			},
			bodyWeight: []
		});
		// The unit is the welcome's answer, and `recorded` is never posted.
		const asked = Object.keys(draft).filter((key) => key !== 'weightUnit' && key !== 'recorded');
		expect(asked).toContain('bodyWeight');
		for (const field of asked) expect(questionOf(body, [field])?.id, field).toBe('body');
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
			for (const question of questionsFor(step, ALL)) {
				expect(question.ledeAnswered, question.id).toBeUndefined();
				expect(question.skip?.does, question.id).not.toBe('answer');
			}
		}
	});

	it('words the review’s button as Start coaching and every other one as Continue', () => {
		expect(questionsFor('review', ALL)[0]!.button).toBe('Start coaching');
		for (const step of ONBOARDING_STEPS.filter((s) => s !== 'review')) {
			for (const question of questionsFor(step, ALL)) {
				expect(question.button, question.id).toBeUndefined();
				// Days alone says more, from the days ticked.
				expect(Boolean(question.buttonFor), question.id).toBe(question.id === 'days');
			}
		}
	});

	it('gives a lede with an open goal to goals only', () => {
		expect(questionsFor('goals', ALL)[0]!.ledeWithGoal).toBe(
			'When two compete, I plan around the first.'
		);
		for (const step of ONBOARDING_STEPS.filter((s) => s !== 'goals')) {
			for (const question of questionsFor(step, ALL)) {
				expect(question.ledeWithGoal, question.id).toBeUndefined();
			}
		}
	});

	it('gives a lede for nothing ticked to Kit only', () => {
		for (const step of ONBOARDING_STEPS) {
			for (const question of questionsFor(step, ALL)) {
				expect(question.ledeUnticked, question.id).toBe(
					question.id === 'kit' ? 'Tick what you can use.' : undefined
				);
			}
		}
	});

	it('names the fields each question holds, no field held by two questions of a step', () => {
		for (const step of ONBOARDING_STEPS) {
			const questions = questionsFor(step, ALL);
			for (const question of questions) {
				expect(question.fields.length, question.id).toBeGreaterThan(0);
			}
			const fields = questions.flatMap((q) => q.fields);
			expect(new Set(fields).size, step).toBe(fields.length);
		}
	});
});

describe('inPlayFor', () => {
	it('asks a part while its discipline is in play', () => {
		expect(inPlayFor(['distance_running'], null)).toEqual({ running: true, muayThai: false });
		expect(inPlayFor(['running', 'muay_thai'], null)).toEqual({ running: true, muayThai: true });
		expect(inPlayFor(['strength'], null)).toEqual({ running: false, muayThai: false });
	});

	it('asks a part that is saved, its discipline in play or not, as Profile’s draft has it', () => {
		const saved = { running: { unit: 'km', races: [] }, muayThai: null };
		expect(inPlayFor(['muay_thai'], saved)).toEqual({ running: true, muayThai: true });
		expect(inPlayFor(['muay_thai'], { running: null, muayThai: null })).toEqual({
			running: false,
			muayThai: true
		});
		// Another step's section has no part of either.
		expect(inPlayFor(['strength'], [{ id: 'goal' }])).toEqual({ running: false, muayThai: false });
	});

	it('is what the review’s Not told names of specifics (summary.ts): the parts the step asks', () => {
		const words: Record<string, string> = { running: 'running', 'muay-thai': 'Muay Thai' };
		const trained = (d: Discipline) => ({ discipline: d }) as ExperienceEntry;
		const stored = { unit: 'km', races: [] } as unknown as RunningProfile;
		const told = { sessionsPerWeek: null } as MuayThaiProfile;
		// The specifics step applies: a running or Muay Thai discipline in play, or one of them stored.
		const cases: [Discipline[], RunningProfile | null, MuayThaiProfile | null][] = [
			[['distance_running'], null, null],
			[['running'], null, null],
			[['muay_thai'], null, null],
			[['running', 'muay_thai'], null, null],
			[['muay_thai'], stored, null],
			[['distance_running'], null, told],
			[['strength'], stored, told]
		];
		for (const [disciplines, running, muayThai] of cases) {
			const asked = questionsFor('specifics', inPlayFor(disciplines, { running, muayThai }));
			const said = specificsUntold({
				goals: [],
				experience: disciplines.map(trained),
				running,
				muayThai
			});
			expect(said, disciplines.join()).toBe(
				asked.length === 2 ? 'running and Muay Thai' : words[asked[0]!.id]
			);
		}
	});
});

describe('questionOf', () => {
	const specifics = questionsFor('specifics', ALL);
	const equipment = questionsFor('equipment', ALL);

	it('finds the question holding a refused field, by its field or under it', () => {
		expect(questionOf(specifics, ['running.heartRate.max'])?.id).toBe('running');
		expect(questionOf(specifics, ['running.races.2.timeSeconds'])?.id).toBe('running');
		expect(questionOf(specifics, ['muayThai.fights'])?.id).toBe('muay-thai');
		expect(questionOf(equipment, ['gymType'])?.id).toBe('where');
		expect(questionOf(equipment, ['equipment.3'])?.id).toBe('kit');
		expect(questionOf(equipment, ['notes'])?.id).toBe('kit');
		const week = questionsFor('schedule', NONE);
		expect(questionOf(week, ['daysPerWeek'])?.id).toBe('days');
		expect(questionOf(week, ['availableDays'])?.id).toBe('days');
		expect(questionOf(week, ['sessionMinutes'])?.id).toBe('length');
		expect(questionOf(week, ['preferredTimes.1'])?.id).toBe('times');
		expect(questionOf(week, ['commitments.0.days'])?.id).toBe('classes');
		expect(questionOf(week, ['constraints'])?.id).toBe('classes');
	});

	it('takes the first refused field a question holds, and nothing for a field none holds', () => {
		expect(questionOf(specifics, ['muayThai.fights', 'running.longestRun'])?.id).toBe('muay-thai');
		expect(questionOf(specifics, ['', 'running.longestRun'])?.id).toBe('running');
		expect(questionOf(specifics, [''])).toBeNull();
		// A prefix of a word is not the field: "runningShoes" is not under "running".
		expect(questionOf(specifics, ['runningShoes'])).toBeNull();
	});
});

describe('restoreFields', () => {
	it('puts a question’s own fields back as they loaded, the rest of the step as it stands', () => {
		const loaded = { running: { weeklyDistance: null }, muayThai: { fights: null } };
		const draft = { running: { weeklyDistance: 24 }, muayThai: { fights: 3 } };
		restoreFields(draft, JSON.parse(JSON.stringify(loaded)), ['running']);
		expect(draft).toEqual({ running: { weeklyDistance: null }, muayThai: { fights: 3 } });
	});

	it('follows a dotted field, and puts back a part that loaded as none', () => {
		const draft = {
			running: { heartRate: { max: 190 } },
			muayThai: { fights: 3 } as object | null
		};
		restoreFields(draft, { running: { heartRate: { max: null } } }, ['running.heartRate.max']);
		expect(draft.running.heartRate.max).toBeNull();
		restoreFields(draft, { muayThai: null }, ['muayThai']);
		expect(draft.muayThai).toBeNull();
	});
});

describe('storedThrough', () => {
	const specifics = questionsFor('specifics', ALL);

	it('moves what is stored on for the questions up to the one shown, not for a later one', () => {
		// Running's second Continue posts the whole section, the fights typed on Muay Thai and left
		// by Back included: stored, but Muay Thai was not answered, so its skip still clears them.
		const loaded = { running: runningDraft(null, 'km'), muayThai: muayThaiDraft(null) };
		const sent = JSON.parse(JSON.stringify(loaded)) as typeof loaded;
		sent.running!.longestRun = 16;
		sent.muayThai!.fights = 3;
		const stored = storedThrough(loaded, sent, specifics.slice(0, 1)) as typeof loaded;
		expect(stored.running!.longestRun).toBe(16);
		expect(stored.muayThai!.fights).toBeNull();
		// Muay Thai's skip, from that: the fights go, Running's answer stays.
		const draft = JSON.parse(JSON.stringify(sent)) as typeof loaded;
		restoreFields(draft, stored, specifics[1]!.fields);
		expect(draft.muayThai!.fights).toBeNull();
		expect(draft.running!.longestRun).toBe(16);
		// Neither what was stored nor what was sent changed.
		expect(loaded.running!.longestRun).toBeNull();
		expect(sent.muayThai!.fights).toBe(3);
	});

	it('takes every question up to the one shown as sent: on the week’s third, the first three', () => {
		const week = questionsFor('schedule', NONE);
		const nothing: Schedule = {
			daysPerWeek: null,
			availableDays: [],
			preferredTimes: [],
			sessionMinutes: null,
			constraints: null,
			commitments: [],
			updatedAt: null
		};
		const loaded = scheduleDraft(nothing);
		const sent = {
			...scheduleDraft(nothing),
			daysPerWeek: 2,
			availableDays: ['tue', 'thu'] as Weekday[],
			sessionMinutes: 75,
			preferredTimes: ['evening' as const],
			constraints: 'Night shifts'
		};
		expect(storedThrough(loaded, sent, week.slice(0, 3))).toEqual({
			...sent,
			constraints: null
		});
		expect(storedThrough(loaded, sent, week)).toEqual(sent);
	});
});

describe('what a step holds as stored, and what Back and Finish later save', () => {
	const week = questionsFor('schedule', NONE);
	const days = week.slice(0, 1);
	/** Three days a week on Monday, Wednesday and Friday, 75 minutes, as Profile stores it. */
	const saved: Schedule = {
		daysPerWeek: 3,
		availableDays: ['mon', 'wed', 'fri'],
		preferredTimes: [],
		sessionMinutes: 75,
		constraints: null,
		commitments: [],
		updatedAt: null
	};
	/** What a Continue posts: a copy of the draft as it stands. */
	const sent = <T>(draft: T) => JSON.parse(JSON.stringify(draft)) as T;

	it('saves an answer an earlier question’s Continue carried to the server, changed back', () => {
		// Days, Continue. On Length, 90, Back: Days' next Continue posts the 90 along.
		const draft = scheduleDraft(saved);
		let store = storeOf(draft);
		store = storeAfter(store, sent(draft), days);
		draft.sessionMinutes = 90;
		store = storeAfter(store, sent(draft), days);
		expect(JSON.parse(store.held)).toMatchObject({ sessionMinutes: 90 });
		// Length was not answered there: its skip would still put back the 75.
		expect(JSON.parse(store.asStored)).toMatchObject({ sessionMinutes: 75 });
		// Stepped back to 75, then Finish later: the server holds 90, so the 75 is saved.
		draft.sessionMinutes = 75;
		expect(savedOnLeaving(draft, week, store)).toEqual(draft);
		// Left at 90, what the server holds: nothing to save.
		draft.sessionMinutes = 90;
		expect(savedOnLeaving(draft, week, store)).toBeNull();
	});

	it('saves Muay Thai’s answer taken back after Running’s Continue carried it along', () => {
		const specifics = questionsFor('specifics', ALL);
		const draft = { running: runningDraft(null, 'km'), muayThai: muayThaiDraft(null) };
		let store = storeOf(draft);
		draft.running!.longestRun = 16;
		store = storeAfter(store, sent(draft), specifics.slice(0, 1));
		// Fights told on Muay Thai, Back, and Running's Continue again: stored with Running's.
		draft.muayThai!.fights = 3;
		store = storeAfter(store, sent(draft), specifics.slice(0, 1));
		// "I don't know" on fights, then Finish later: the fights go.
		draft.muayThai!.fights = null;
		expect(savedOnLeaving(draft, specifics, store)).toEqual(draft);
	});

	it('leaves Days with no day ticked as stored, and saves the rest of the step as it stands', () => {
		const draft = scheduleDraft(saved);
		const store = storeOf(draft);
		draft.availableDays = [];
		expect(savedOnLeaving(draft, week, store)).toBeNull();
		draft.sessionMinutes = 90;
		expect(savedOnLeaving(draft, week, store)).toEqual({
			...scheduleDraft(saved),
			sessionMinutes: 90
		});
		// The draft itself is as the owner left it.
		expect(draft.availableDays).toEqual([]);
		// After a Continue, as that Continue stored them.
		const stayed = scheduleDraft(saved);
		stayed.availableDays = ['tue', 'thu'];
		stayed.daysPerWeek = 2;
		const after = storeAfter(storeOf(scheduleDraft(saved)), sent(stayed), days);
		stayed.availableDays = [];
		expect(savedOnLeaving(stayed, week, after)).toBeNull();
	});

	it('decides on the week as left, before its days a week follow the days ticked', () => {
		// Five of six, as Profile → Schedule stores them: left as it was, nothing is saved, so the
		// five stay. Only a save sets the days a week to the six ticked (daysFromTicks).
		const draft = scheduleDraft({
			...saved,
			daysPerWeek: 5,
			availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat']
		});
		const store = storeOf(draft);
		expect(savedOnLeaving(draft, week, store)).toBeNull();
		// A day unticked: saved, the days a week still as drafted until the save sets them.
		draft.availableDays = ['mon', 'tue', 'wed', 'thu'];
		expect(savedOnLeaving(draft, week, store)).toMatchObject({
			daysPerWeek: 5,
			availableDays: ['mon', 'tue', 'wed', 'thu']
		});
	});
});

describe('settleDraft, what a save sets first', () => {
	const settle = daysFromTicks as (draft: unknown) => void;
	const week = questionsFor('schedule', NONE);
	/** Five of six, as Profile → Schedule stores them. */
	const fiveOfSix: Schedule = {
		daysPerWeek: 5,
		availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'],
		preferredTimes: [],
		sessionMinutes: 60,
		constraints: null,
		commitments: [],
		updatedAt: null
	};

	it('sets the days a week to the days ticked for the save, and takes them back for one that fails', () => {
		// "Six days, continue" with nothing changed, offline: the save sets six, and fails.
		const draft = scheduleDraft(fiveOfSix);
		const store = storeOf(draft);
		const unsettle = settleDraft(draft, settle);
		expect(draft.daysPerWeek).toBe(6);
		unsettle();
		// The draft is as the owner left it: Back, once the connection is back, saves nothing,
		// and Profile's five stay.
		expect(draft).toEqual(scheduleDraft(fiveOfSix));
		expect(savedOnLeaving(draft, week, store)).toBeNull();
	});

	it('takes back only what it set: an answer changed while the save was on its way stays', () => {
		const draft = scheduleDraft(fiveOfSix);
		draft.availableDays = ['mon', 'tue', 'wed', 'thu'];
		const unsettle = settleDraft(draft, settle);
		expect(draft.daysPerWeek).toBe(4);
		draft.sessionMinutes = 90;
		unsettle();
		expect(draft).toMatchObject({
			daysPerWeek: 5,
			availableDays: ['mon', 'tue', 'wed', 'thu'],
			sessionMinutes: 90
		});
	});

	it('changes nothing, and has nothing to take back, for a step whose saves set nothing first', () => {
		const draft = scheduleDraft(fiveOfSix);
		settleDraft(draft)();
		expect(draft).toEqual(scheduleDraft(fiveOfSix));
		// Nothing to set: the days ticked are the days a week already.
		const six = scheduleDraft({ ...fiveOfSix, daysPerWeek: 6 });
		const unsettle = settleDraft(six, settle);
		six.sessionMinutes = 75;
		unsettle();
		expect(six).toMatchObject({ daysPerWeek: 6, sessionMinutes: 75 });
	});
});

describe('Days’ button', () => {
	it('says the days ticked in words, one day or several, and goes on', () => {
		expect(daysButton(1)).toBe('One day, continue');
		expect(daysButton(4)).toBe('Four days, continue');
		expect(daysButton(6)).toBe('Six days, continue');
		expect(daysButton(7)).toBe('Seven days, continue');
	});

	it('waits for a day: with none ticked it is Continue, disabled', () => {
		expect(daysButton(0)).toBeNull();
	});

	it('reads the days ticked from the section, saved or drafted, as the step stores them', () => {
		const [days] = questionsFor('schedule', NONE);
		const saved = { availableDays: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as Weekday[] };
		expect(days!.buttonFor!(saved)).toBe('Six days, continue');
		expect(days!.buttonFor!({ availableDays: [] })).toBeNull();
		// Nothing loaded at all (no schedule): no day ticked.
		expect(days!.buttonFor!(null)).toBeNull();
		// The same count the step's save stores as the days a week (schedule.ts, tickedDays).
		for (let n = 0; n <= WEEKDAYS.length; n++) {
			const section = { availableDays: WEEKDAYS.slice(0, n) as Weekday[] };
			expect(days!.buttonFor!(section), String(n)).toBe(daysButton(tickedDays(section)));
		}
	});
});

describe('the review’s gaps, what Start coaching needs', () => {
	const goal = (priority: number | null) => ({ id: `g${priority}`, priority }) as Goal;
	const week = (daysPerWeek: number | null) => ({ daysPerWeek }) as Schedule;

	it('finds none with an open goal and days a week', () => {
		expect(reviewGaps({ goals: [goal(1)], schedule: week(4) })).toEqual([]);
	});

	it('finds the goal missing while none is open, a done or dropped one not counted', () => {
		expect(reviewGaps({ goals: [goal(null)], schedule: week(4) })).toEqual([
			{ step: 'goals', words: 'Add a goal' }
		]);
	});

	it('finds the days missing with no days a week, and goes to Days', () => {
		expect(reviewGaps({ goals: [goal(1)], schedule: week(null) })).toEqual([
			{ step: 'schedule', words: 'Pick your days', question: 'days' }
		]);
	});

	it('puts the goal first when both are missing, the button’s', () => {
		expect(reviewGaps({ goals: [], schedule: week(null) }).map((gap) => gap.step)).toEqual([
			'goals',
			'schedule'
		]);
	});

	it('finds one Start coaching was refused for, though the review loaded with it', () => {
		const refused = { schedule: 'Tell your coach how many days you can train' };
		expect(reviewGaps({ goals: [goal(1)], schedule: week(3) }, refused)).toEqual([
			{ step: 'schedule', words: 'Pick your days', question: 'days' }
		]);
		expect(reviewGaps({ goals: [goal(1)], schedule: week(3) }, { '': 'Try again' })).toEqual([]);
	});

	it('finds the goal Start coaching was refused for: closed elsewhere since the review loaded', () => {
		// The key and words the services refuse with (completeOnboarding, services/profile/profile.ts).
		const refused = { goals: 'Add at least one goal' };
		expect(reviewGaps({ goals: [goal(1)], schedule: week(3) }, refused)).toEqual([
			{ step: 'goals', words: 'Add a goal' }
		]);
		// Both refused: the goal first, the button's.
		const both = { ...refused, schedule: 'Tell your coach how many days you can train' };
		expect(reviewGaps({ goals: [goal(1)], schedule: week(3) }, both).map((g) => g.step)).toEqual([
			'goals',
			'schedule'
		]);
	});

	it('says how many things are left in the lede', () => {
		expect(gapsLede(1)).toBe('One thing left before I can plan.');
		expect(gapsLede(2)).toBe('Two things left before I can plan.');
	});

	it('opens Days by a question the week asks', () => {
		const ids = questionsFor('schedule', NONE).map((q) => q.id);
		const days = reviewGaps({ goals: [goal(1)], schedule: week(null) })[0]!;
		expect(ids[0]).toBe(days.question);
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

	it('takes the answer back when its save does not go through: the draft is as it was', () => {
		const draft = baselinesDraft({ unknown: false, lifts: [] });
		const undo = DONT_KNOW.give(draft);
		undo();
		expect(draft).toEqual({ unknown: false, lifts: [] });
		expect(DONT_KNOW.given(draft)).toBe(false);
		// Given again over a saved "I don't know", taking it back leaves that answer.
		const known = baselinesDraft({ unknown: true, lifts: [] });
		DONT_KNOW.give(known)();
		expect(known.unknown).toBe(true);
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
