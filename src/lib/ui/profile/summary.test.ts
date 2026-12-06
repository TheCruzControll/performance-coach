import { describe, expect, it } from 'vitest';
import { ONBOARDING_STEPS, onboardingSteps, STEP_INFO } from '#lib/domain/profile/onboarding.ts';
import type {
	EquipmentProfile,
	ExercisePreference,
	ExperienceEntry,
	Goal,
	Injury,
	MuayThaiProfile,
	RaceResult,
	RunningProfile,
	StrengthBaseline,
	TrainingProfile
} from '#lib/domain/profile/types.ts';
import {
	baselineValue,
	bodyLines,
	bodyWords,
	equipmentLines,
	exercisesWords,
	experienceLine,
	goalsWords,
	injuriesWords,
	injuryLine,
	liftsWords,
	muayThaiLine,
	muayThaiWords,
	nameWords,
	NOT_TOLD,
	raceLine,
	rankedGoals,
	reviewRows,
	runningLine,
	runningWords,
	trainingWords,
	weekWords,
	whereWords
} from './summary';

const at = new Date('2026-11-01T08:00:00Z');

const running: RunningProfile = {
	unit: 'km',
	weeklyDistance: null,
	runsPerWeek: null,
	longestRun: null,
	easyPaceSeconds: null,
	races: [],
	notes: null,
	updatedAt: at
};

const muayThai: MuayThaiProfile = {
	sessionsPerWeek: null,
	sparringPerWeek: null,
	fights: null,
	notes: null,
	updatedAt: at
};

const equipment: EquipmentProfile = {
	gymType: null,
	equipment: [],
	homeEquipment: [],
	notes: null,
	updatedAt: at
};

const goal = (id: string, priority: number | null) => ({ id, priority }) as Goal;

describe('rankedGoals', () => {
	it('keeps the open goals, top priority first', () => {
		const goals = [goal('b', 2), goal('done', null), goal('a', 1)];
		expect(rankedGoals(goals).map((g) => g.id)).toEqual(['a', 'b']);
	});
});

describe('experienceLine', () => {
	it('says the level, then the years and sessions a week when known', () => {
		expect(experienceLine({ level: 'novice', years: 3, sessionsPerWeek: 2 })).toBe(
			'Novice · 3 years · 2 a week'
		);
		expect(experienceLine({ level: 'advanced', years: 1, sessionsPerWeek: null })).toBe(
			'Advanced · 1 year'
		);
		expect(experienceLine({ level: 'new', years: null, sessionsPerWeek: null })).toBe('New');
	});

	it('keeps a zero: no years yet is something the owner said', () => {
		expect(experienceLine({ level: 'new', years: 0, sessionsPerWeek: 0 })).toBe(
			'New · 0 years · 0 a week'
		);
	});
});

describe('baselineValue', () => {
	it('marks an estimate as approximate, never a lifted max', () => {
		expect(baselineValue({ kind: 'measured', value: 140, unit: 'kg' })).toBe('140\u00a0kg');
		expect(baselineValue({ kind: 'measured', value: 142.25, unit: 'kg' })).toBe('142.25\u00a0kg');
		// An estimate to the nearest 1 lb or 0.5 kg, never '123.33 lb'.
		expect(baselineValue({ kind: 'estimated', value: 123.333, unit: 'lb' })).toBe('≈ 123\u00a0lb');
		expect(baselineValue({ kind: 'estimated', value: 157.21, unit: 'kg' })).toBe('≈ 157\u00a0kg');
		expect(baselineValue({ kind: 'estimated', value: 157.3, unit: 'kg' })).toBe('≈ 157.5\u00a0kg');
	});
});

describe('runningLine', () => {
	it('says what is known about the running, in the profile’s unit', () => {
		expect(
			runningLine({
				...running,
				unit: 'mi',
				weeklyDistance: 25,
				runsPerWeek: 4,
				longestRun: 13.1,
				easyPaceSeconds: 545
			})
		).toBe('25 mi a week · 4 runs · longest 13.1 mi · easy 9:05/mi');
		expect(runningLine({ ...running, runsPerWeek: 1 })).toBe('1 run');
	});

	it('is empty when nothing is known', () => {
		expect(runningLine(running)).toBe('');
	});
});

describe('raceLine', () => {
	const race: RaceResult = {
		id: 'r',
		distance: 'half_marathon',
		customDistance: null,
		distanceMetres: 21097.5,
		timeSeconds: 6330,
		racedOn: null,
		eventName: null
	};

	it('names the distance and the time', () => {
		expect(raceLine(race, 'km')).toBe('Half marathon in 1:45:30');
	});

	it('gives an “other” race its own distance in the running unit', () => {
		expect(
			raceLine({ ...race, distance: 'other', customDistance: 15, timeSeconds: 4200 }, 'mi')
		).toBe('15 mi in 1:10:00');
	});
});

describe('muayThaiLine', () => {
	it('says sessions, sparring and fights when known', () => {
		expect(muayThaiLine({ ...muayThai, sessionsPerWeek: 3, sparringPerWeek: 1, fights: 2 })).toBe(
			'3 sessions a week · 1 sparring · 2 fights'
		);
		expect(muayThaiLine({ ...muayThai, sessionsPerWeek: 1, fights: 1 })).toBe(
			'1 session a week · 1 fight'
		);
		expect(muayThaiLine({ ...muayThai, fights: 0 })).toBe('0 fights');
		expect(muayThaiLine(muayThai)).toBe('');
	});
});

describe('equipmentLines', () => {
	it('names the place, the kit there and the kit at home', () => {
		expect(
			equipmentLines({
				...equipment,
				gymType: 'home',
				equipment: ['barbell', 'squat_rack'],
				homeEquipment: ['bands']
			})
		).toEqual({ place: 'Home or garage gym', kit: 'Barbell & plates, Squat rack', home: 'Bands' });
		expect(equipmentLines({ ...equipment, equipment: ['dumbbells'] })).toEqual({
			place: 'Gym',
			kit: 'Dumbbells',
			home: ''
		});
	});

	it('is null when nothing was said', () => {
		expect(equipmentLines(null)).toBeNull();
		expect(equipmentLines(equipment)).toBeNull();
	});
});

describe('injuryLine', () => {
	it('says how bad it is and what to avoid, in the owner’s words', () => {
		expect(injuryLine({ severity: 'moderate', avoid: ['Box jumps', 'Jumping lunges'] })).toBe(
			'Moderate · avoid Box jumps, Jumping lunges'
		);
		expect(injuryLine({ severity: 'mild', avoid: [] })).toBe('Mild');
	});
});

describe('bodyLines', () => {
	const profile = {
		nutritionPhase: null,
		targetWeight: null,
		targetDate: null,
		weightUnit: 'kg'
	} as const;

	it('gives the latest weigh-in in its own unit, and the plan', () => {
		expect(
			bodyLines(
				{ ...profile, nutritionPhase: 'cut', targetWeight: 78, targetDate: '2027-03-14' },
				{ value: 182.4, unit: 'lb' }
			)
		).toEqual({ weight: '182.4 lb', plan: 'Cut · target 78 kg by 14 Mar 2027' });
		expect(bodyLines({ ...profile, nutritionPhase: 'maintenance' }, undefined)).toEqual({
			weight: null,
			plan: 'Maintenance'
		});
	});

	it('leaves out a target date with no target weight', () => {
		expect(bodyLines({ ...profile, targetDate: '2027-03-14' }, { value: 80, unit: 'kg' })).toEqual({
			weight: '80 kg',
			plan: ''
		});
	});

	it('is null when nothing was said', () => {
		expect(bodyLines(profile, undefined)).toBeNull();
	});
});

// ---- the review's rows (onboarding, v2/05g) --------------------------------------------------

/** A training profile with nothing told. */
const blank = (): TrainingProfile => ({
	profile: {
		name: '',
		weightUnit: 'kg',
		distanceUnit: 'km',
		timeZone: 'UTC',
		birthYear: null,
		nutritionPhase: null,
		targetWeight: null,
		targetDate: null,
		baselinesUnknown: false,
		onboarding: { current: null, completed: [], skipped: [], completedAt: null },
		updatedAt: at
	},
	bodyWeight: [],
	goals: [],
	experience: [],
	baselines: [],
	running: null,
	muayThai: null,
	equipment: null,
	injuries: [],
	exercises: [],
	schedule: {
		daysPerWeek: null,
		availableDays: [],
		preferredTimes: [],
		sessionMinutes: null,
		constraints: null,
		commitments: [],
		updatedAt: null
	}
});

const titled = (title: string, priority: number | null) => ({ id: title, title, priority }) as Goal;
const trains = (discipline: ExperienceEntry['discipline'], customLabel: string | null = null) =>
	({ id: discipline, discipline, customLabel, level: 'novice' }) as ExperienceEntry;
const lift = (b: Partial<StrengthBaseline>) =>
	({ id: b.lift, customLabel: null, unit: 'kg', ...b }) as StrengthBaseline;
const injury = (i: Partial<Injury>) =>
	({
		id: i.bodyArea,
		side: null,
		notes: null,
		avoid: [],
		active: true,
		since: null,
		...i
	}) as Injury;
const preference = (exercise: string, sentiment: ExercisePreference['sentiment']) =>
	({ id: exercise, exercise, sentiment, reason: null }) as ExercisePreference;

describe('the review’s row words', () => {
	it('says the goals in order: the first two by title, then how many more', () => {
		expect(goalsWords([])).toBeNull();
		expect(goalsWords([titled('Squat 120 kg', 1)])).toBe('Squat 120 kg');
		expect(goalsWords([titled('10 km', 2), titled('Squat 120 kg', 1)])).toBe(
			'Squat 120 kg, then 10 km'
		);
		const many = ['Fight', 'Marathon', 'Squat', 'Pull-ups'].map((t, i) => titled(t, i + 1));
		expect(goalsWords(many.slice(0, 3))).toBe('Fight, then Marathon, then 1 more');
		expect(goalsWords(many)).toBe('Fight, then Marathon, then 2 more');
		// A goal done or dropped has no rank, and is not one to plan around.
		expect(goalsWords([titled('Old PR', null)])).toBeNull();
	});

	it('says what is trained by each discipline’s short label, a discipline of the owner’s own by name', () => {
		expect(trainingWords([trains('distance_running'), trains('muay_thai')])).toBe(
			'Half / marathon, Muay Thai'
		);
		expect(trainingWords([trains('strength'), trains('custom', 'Climbing')])).toBe(
			'Strength, Climbing'
		);
		expect(trainingWords([])).toBeNull();
	});

	it('says the week as the days in words and the session’s length', () => {
		expect(weekWords({ daysPerWeek: 6, sessionMinutes: 60 })).toBe('Six days, about an hour');
		expect(weekWords({ daysPerWeek: 4, sessionMinutes: 60 })).toBe('Four days, about an hour');
		expect(weekWords({ daysPerWeek: 1, sessionMinutes: 90 })).toBe(
			'One day, about an hour and a half'
		);
		expect(weekWords({ daysPerWeek: 5, sessionMinutes: 75 })).toBe('Five days, 75 minutes');
		expect(weekWords({ daysPerWeek: 3, sessionMinutes: null })).toBe('Three days');
		expect(weekWords({ daysPerWeek: null, sessionMinutes: 60 })).toBeNull();
	});

	it('says where by the gym type, and the name with its units', () => {
		expect(whereWords({ gymType: 'commercial' })).toBe('Commercial gym');
		expect(whereWords({ gymType: null })).toBeNull();
		expect(whereWords(null)).toBeNull();
		expect(nameWords({ name: 'Niko', weightUnit: 'kg', distanceUnit: 'km' })).toBe('Niko · kg, km');
		expect(nameWords({ name: '  ', weightUnit: 'lb', distanceUnit: 'mi' })).toBeNull();
	});

	it('says the lifts by name, an estimate marked, or that week one finds them', () => {
		expect(liftsWords({ baselinesUnknown: true }, [])).toBe('Week one finds them');
		expect(
			liftsWords({ baselinesUnknown: false }, [
				lift({ lift: 'weighted_pull_up', kind: 'measured', value: 40 }),
				lift({ lift: 'back_squat', kind: 'estimated', value: 116.7 })
			])
		).toBe('Weighted pull-up 40 kg, Back squat ≈ 116.5 kg');
		expect(liftsWords({ baselinesUnknown: false }, [])).toBeNull();
	});

	it('says the running and its races, and the Muay Thai, each only once something is told', () => {
		expect(runningWords({ ...running, easyPaceSeconds: 345 })).toBe('Easy 5:45/km');
		const race: RaceResult = {
			id: 'r',
			distance: 'half_marathon',
			customDistance: null,
			distanceMetres: 21097.5,
			timeSeconds: 6330,
			racedOn: null,
			eventName: null
		};
		expect(runningWords({ ...running, runsPerWeek: 4, races: [race] })).toBe(
			'4 runs · Half marathon in 1:45:30'
		);
		expect(runningWords(running)).toBeNull();
		expect(runningWords(null)).toBeNull();
		expect(muayThaiWords({ ...muayThai, sessionsPerWeek: 3 })).toBe('3 sessions a week');
		expect(muayThaiWords(muayThai)).toBeNull();
		expect(muayThaiWords(null)).toBeNull();
	});

	it('says the injuries planned around, and none to work around once each is better', () => {
		const knee = injury({ bodyArea: 'knee', side: 'left', severity: 'mild', avoid: ['Box jumps'] });
		const back = injury({ bodyArea: 'lower_back', severity: 'moderate' });
		expect(injuriesWords([knee, back])).toBe(
			'Left knee · Mild · avoid Box jumps; Lower back · Moderate'
		);
		expect(injuriesWords([knee, { ...back, active: false }])).toBe(
			'Left knee · Mild · avoid Box jumps'
		);
		expect(injuriesWords([{ ...knee, active: false }])).toBe('Nothing to work around');
		expect(injuriesWords([])).toBeNull();
	});

	it('counts the exercises to have more and less of', () => {
		const likes = [preference('Front squat', 'like'), preference('Turkish get-up', 'like')];
		expect(exercisesWords([...likes, preference('Burpees', 'dislike')])).toBe('2 more, 1 less');
		expect(exercisesWords(likes)).toBe('2 more');
		expect(exercisesWords([preference('Burpees', 'dislike')])).toBe('1 less');
		expect(exercisesWords([])).toBeNull();
	});

	it('says the latest weigh-in and the plan, the first word up', () => {
		const profile = blank().profile;
		expect(
			bodyWords(
				{ ...profile, targetWeight: 79, targetDate: '2027-03-14' },
				{ value: 82.4, unit: 'kg' }
			)
		).toBe('82.4 kg · target 79 kg by 14 Mar 2027');
		expect(bodyWords({ ...profile, targetWeight: 79 }, undefined)).toBe('Target 79 kg');
		expect(bodyWords({ ...profile, nutritionPhase: 'cut' }, undefined)).toBe('Cut');
		expect(bodyWords(profile, undefined)).toBeNull();
	});
});

describe('reviewRows', () => {
	const keys = (rows: ReturnType<typeof reviewRows>) => rows.map((r) => r.key);

	it('reads a fight and a marathon as the onboarding journey leaves them, Not told last', () => {
		const p = blank();
		p.profile.name = 'Niko';
		p.profile.baselinesUnknown = true;
		p.goals = [titled('First Muay Thai fight', 1), titled('Valencia marathon', 2)];
		p.experience = [trains('distance_running'), trains('muay_thai')];
		p.running = { ...running, easyPaceSeconds: 345 };
		p.muayThai = { ...muayThai, sessionsPerWeek: 3 };
		p.schedule = { ...p.schedule, daysPerWeek: 4, sessionMinutes: 60 };
		const rows = reviewRows(p, onboardingSteps(['muay_thai', 'distance_running']));
		expect(rows.map(({ key, label, value }) => [key, label, value])).toEqual([
			['goals', 'Goals', 'First Muay Thai fight, then Valencia marathon'],
			['experience', 'Training', 'Half / marathon, Muay Thai'],
			['schedule', 'Week', 'Four days, about an hour'],
			['welcome', 'Name', 'Niko · kg, km'],
			['strength', 'Lifts', 'Week one finds them'],
			['running', 'Running', 'Easy 5:45/km'],
			['muay-thai', 'Muay Thai', '3 sessions a week'],
			['not-told', 'Not told', 'Where you train, injuries, favourites, body weight']
		]);
		// Each opens its step, Running and Muay Thai their own question; Not told the first untold.
		expect(rows.map(({ step, question }) => [step, question])).toEqual([
			['goals', undefined],
			['experience', undefined],
			['schedule', undefined],
			['welcome', undefined],
			['strength', undefined],
			['specifics', 'running'],
			['specifics', 'muay-thai'],
			['equipment', undefined]
		]);
		expect(rows.filter((r) => r.untold).map((r) => r.key)).toEqual(['not-told']);
	});

	it('keeps Goals and Week while Start coaching needs them, with no words', () => {
		const rows = reviewRows(blank(), onboardingSteps([]));
		expect(rows.map(({ key, value }) => [key, value])).toEqual([
			['goals', null],
			['schedule', null],
			['not-told', 'Best lifts, where you train, injuries, favourites, body weight']
		]);
		expect(rows.at(-1)!.step).toBe('strength');
	});

	it('puts the four drawn rows first, then the rest in step order, each once', () => {
		const p = blank();
		p.profile.name = 'Niko';
		p.goals = [titled('Squat 120 kg', 1)];
		p.experience = [trains('strength'), trains('running')];
		p.baselines = [lift({ lift: 'deadlift', kind: 'measured', value: 180 })];
		p.running = { ...running, runsPerWeek: 3 };
		p.muayThai = { ...muayThai, fights: 0 };
		p.equipment = { ...equipment, gymType: 'home' };
		p.injuries = [injury({ bodyArea: 'neck', severity: 'mild' })];
		p.exercises = [preference('Front squat', 'like')];
		p.bodyWeight = [{ id: 1, value: 80, unit: 'kg', measuredOn: '2026-11-01', source: 'manual' }];
		p.schedule = { ...p.schedule, daysPerWeek: 3, sessionMinutes: 120 };
		const rows = reviewRows(p, ONBOARDING_STEPS);
		expect(keys(rows)).toEqual([
			'goals',
			'experience',
			'schedule',
			'equipment',
			'welcome',
			'strength',
			'running',
			'muay-thai',
			'injuries',
			'exercises',
			'body'
		]);
		expect(new Set(keys(rows)).size).toBe(rows.length);
		expect(rows.find((r) => r.key === 'equipment')).toMatchObject({
			value: 'Home or garage gym',
			step: 'equipment',
			question: 'where'
		});
		expect(rows.find((r) => r.key === 'schedule')!.value).toBe('Three days, about two hours');
	});

	it('leaves out a step that does not apply: no specifics, nothing of it said', () => {
		const p = blank();
		p.running = { ...running, runsPerWeek: 3 };
		const steps = onboardingSteps(['strength']);
		expect(steps).not.toContain('specifics');
		const rows = reviewRows(p, steps);
		expect(keys(rows)).not.toContain('running');
		expect(rows.at(-1)!.value).not.toMatch(/running/i);
	});

	it('names in Not told what is not stored, not what was skipped: injuries has no skip', () => {
		const p = blank();
		p.injuries = [];
		p.profile.onboarding.completed = ['injuries'];
		expect(reviewRows(p, ['injuries', 'review']).at(-1)).toMatchObject({
			key: 'not-told',
			step: 'injuries',
			value: 'Injuries',
			untold: true
		});
		// Exercises skipped, with what Profile stored: told.
		p.profile.onboarding.skipped = ['exercises'];
		p.exercises = [preference('Burpees', 'dislike')];
		expect(keys(reviewRows(p, ['exercises', 'review']))).toEqual(['exercises']);
	});

	it('names in Not told only the specifics parts in play: running, Muay Thai, or both', () => {
		const notTold = (p: TrainingProfile) => reviewRows(p, ['specifics', 'review']).at(-1)!.value;
		const aiming = (discipline: Goal['disciplines'][number], priority: number | null = 1) =>
			({ ...titled(discipline, priority), disciplines: [discipline] }) as Goal;
		// The deployed journey's: a half marathon and no Muay Thai.
		expect(notTold({ ...blank(), goals: [aiming('distance_running')] })).toBe('Running');
		expect(notTold({ ...blank(), experience: [trains('muay_thai')] })).toBe('Muay Thai');
		expect(
			notTold({ ...blank(), goals: [aiming('muay_thai')], experience: [trains('running')] })
		).toBe('Running and Muay Thai');
		// A goal achieved or dropped is not in play; a part stored with nothing told in it is asked.
		expect(
			notTold({ ...blank(), goals: [aiming('muay_thai', null)], experience: [trains('running')] })
		).toBe('Running');
		expect(notTold({ ...blank(), experience: [trains('running')], muayThai })).toBe(
			'Running and Muay Thai'
		);
		// Among the others, in step order: "running" is not the first word there.
		const p = { ...blank(), goals: [aiming('distance_running')] };
		expect(reviewRows(p, onboardingSteps(['distance_running'])).at(-1)!.value).toBe(
			'Best lifts, running, where you train, injuries, favourites, body weight'
		);
	});

	it('has a Not told word for every optional step, and only for those', () => {
		const optional = ONBOARDING_STEPS.filter((step) => STEP_INFO[step].optional);
		expect(Object.keys(NOT_TOLD)).toEqual(optional);
	});
});
