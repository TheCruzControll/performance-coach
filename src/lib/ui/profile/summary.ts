/**
 * The training profile in words, built from what the services return: the lines of each part, and
 * the rows of onboarding's review (`reviewRows`, steps/ReviewList.svelte; the v2/05 spec §4.11),
 * one line per answer. Each says only what is known: a part with nothing known gives '' (or null),
 * and the review's Not told row names it instead.
 */
import {
	DISCIPLINE_INFO,
	EQUIPMENT_LABEL,
	EXPERIENCE_LEVEL_INFO,
	GYM_TYPE_INFO,
	NUTRITION_PHASE_INFO,
	RACE_DISTANCE_INFO,
	RUNNING_DISCIPLINES,
	SEVERITY_INFO,
	type Discipline
} from '#lib/domain/profile/catalog.ts';
import type { OnboardingStep } from '#lib/domain/profile/onboarding.ts';
import type {
	AthleteProfile,
	BodyWeightEntry,
	EquipmentProfile,
	ExercisePreference,
	ExperienceEntry,
	Goal,
	Injury,
	MuayThaiProfile,
	RaceResult,
	RunningProfile,
	Schedule,
	StrengthBaseline,
	TrainingProfile
} from '#lib/domain/profile/types.ts';
import { formatDuration } from '#lib/domain/units.ts';
import { inWords } from '#lib/ui/count-words.ts';
import { shortIsoDate } from './goals';
import { injuryTitle } from './injuries';
import { lengthWords } from './schedule';
import { liftName, oneRepMax, trim } from './strength';

const join = (parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ');
const by = (date: string | null) => (date ? ` by ${shortIsoDate(date)}` : '');
const times = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The open goals, top priority first (achieved and dropped goals have no rank). */
export function rankedGoals(goals: readonly Goal[]): Goal[] {
	return goals.filter((g) => g.priority !== null).sort((a, b) => a.priority! - b.priority!);
}

/** "Novice · 3 years · 2 a week". */
export function experienceLine(e: Pick<ExperienceEntry, 'level' | 'years' | 'sessionsPerWeek'>) {
	return join([
		EXPERIENCE_LEVEL_INFO[e.level].label,
		e.years != null && times(e.years, 'year', 'years'),
		e.sessionsPerWeek != null && `${e.sessionsPerWeek} a week`
	]);
}

/** A 1RM as a number: "140 kg" when lifted, "≈ 123.5 kg" when estimated (strength.ts). */
export const baselineValue = oneRepMax;

/** "40 km a week · 4 runs · longest 21 km · easy 5:45/km". */
export function runningLine(r: RunningProfile): string {
	return join([
		r.weeklyDistance != null && `${trim(r.weeklyDistance)} ${r.unit} a week`,
		r.runsPerWeek != null && times(r.runsPerWeek, 'run', 'runs'),
		r.longestRun != null && `longest ${trim(r.longestRun)} ${r.unit}`,
		r.easyPaceSeconds != null && `easy ${formatDuration(r.easyPaceSeconds)}/${r.unit}`
	]);
}

/** "Half marathon in 1:45:30", or "15 km in 1:10:00" for a distance of the owner's own. */
export function raceLine(race: RaceResult, unit: RunningProfile['unit']): string {
	const name =
		race.distance === 'other'
			? `${trim(race.customDistance ?? 0)} ${unit}`
			: RACE_DISTANCE_INFO[race.distance].label;
	return `${name} in ${formatDuration(race.timeSeconds)}`;
}

/** "3 sessions a week · 1 sparring · 2 fights". */
export function muayThaiLine(m: MuayThaiProfile): string {
	return join([
		m.sessionsPerWeek != null && `${times(m.sessionsPerWeek, 'session', 'sessions')} a week`,
		m.sparringPerWeek != null && `${m.sparringPerWeek} sparring`,
		m.fights != null && times(m.fights, 'fight', 'fights')
	]);
}

/** Where the owner trains, what is there, and what they have at home; null when untold. */
export function equipmentLines(e: EquipmentProfile | null) {
	if (!e || (!e.gymType && !e.equipment.length && !e.homeEquipment.length)) return null;
	const kit = (list: EquipmentProfile['equipment']) =>
		list.map((k) => EQUIPMENT_LABEL[k]).join(', ');
	return {
		place: e.gymType ? GYM_TYPE_INFO[e.gymType].label : 'Gym',
		kit: kit(e.equipment),
		home: kit(e.homeEquipment)
	};
}

/** "Moderate · avoid Box jumps, Jumping lunges": the movements in the owner's own words. */
export function injuryLine(i: Pick<Injury, 'severity' | 'avoid'>): string {
	return join([
		SEVERITY_INFO[i.severity].label,
		i.avoid.length > 0 && `avoid ${i.avoid.join(', ')}`
	]);
}

/** The latest weigh-in and the nutrition plan: "Cut · target 78 kg by 14 Mar 2027"; null when untold. */
export function bodyLines(
	profile: Pick<AthleteProfile, 'nutritionPhase' | 'targetWeight' | 'targetDate' | 'weightUnit'>,
	latest: Pick<BodyWeightEntry, 'value' | 'unit'> | undefined
) {
	const plan = join([
		profile.nutritionPhase && NUTRITION_PHASE_INFO[profile.nutritionPhase].label,
		profile.targetWeight != null &&
			`target ${trim(profile.targetWeight)} ${profile.weightUnit}${by(profile.targetDate)}`
	]);
	if (!latest && !plan) return null;
	return { weight: latest ? `${trim(latest.value)} ${latest.unit}` : null, plan };
}

// ---- the review's rows (onboarding, v2/05g) --------------------------------------------------

/** The first letter up: "Easy 5:45/km", "Target 78 kg". */
const capitalised = (words: string) => `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
/** Words for a row, or null for none: a row with no words is not shown. */
const orNull = (words: string) => words || null;

/**
 * The goals in order: "Squat 120 kg, then 10 km", the first two by title, "…, then 3 more" for the
 * rest (derived). Null with no open goal: Start coaching needs one.
 */
export function goalsWords(goals: readonly Goal[]): string | null {
	const [first, second, ...rest] = rankedGoals(goals);
	if (!first) return null;
	return [first.title, second?.title, rest.length && `${rest.length} more`]
		.filter(Boolean)
		.join(', then ');
}

/**
 * What the owner trains: each discipline's short label ("Strength, Half / marathon"), in the order
 * given: the services list experience in the catalogue's order (toExperienceList).
 */
export function trainingWords(experience: readonly ExperienceEntry[]): string | null {
	return orNull(
		experience
			.map((e) =>
				e.discipline === 'custom' && e.customLabel
					? e.customLabel
					: DISCIPLINE_INFO[e.discipline].short
			)
			.join(', ')
	);
}

/**
 * The week: the days a week in words, then the session's length ("Six days, about an hour"). Null
 * with no days a week: Start coaching needs them.
 */
export function weekWords(
	schedule: Pick<Schedule, 'daysPerWeek' | 'sessionMinutes'>
): string | null {
	const days = schedule.daysPerWeek;
	if (!days) return null;
	const count = `${capitalised(inWords(days))} ${days === 1 ? 'day' : 'days'}`;
	return schedule.sessionMinutes ? `${count}, ${lengthWords(schedule.sessionMinutes)}` : count;
}

/** Where the owner trains most: the gym type ("Commercial gym"); null until one is picked. */
export function whereWords(equipment: Pick<EquipmentProfile, 'gymType'> | null): string | null {
	return equipment?.gymType ? GYM_TYPE_INFO[equipment.gymType].label : null;
}

/** The name and the units: "Niko · kg, km". */
export function nameWords(
	profile: Pick<AthleteProfile, 'name' | 'weightUnit' | 'distanceUnit'>
): string | null {
	const name = profile.name.trim();
	return name ? `${name} · ${profile.weightUnit}, ${profile.distanceUnit}` : null;
}

/**
 * The lifts: "Week one finds them" for "I don't know my numbers", else each lift's 1RM by name,
 * an estimate marked ≈ ("Back squat ≈ 117 kg, Weighted pull-up 40 kg"), in the order given: the
 * order stored (listCurrentBaselines: when recorded, then the lift's key). Null with neither.
 */
export function liftsWords(
	profile: Pick<AthleteProfile, 'baselinesUnknown'>,
	baselines: readonly StrengthBaseline[]
): string | null {
	if (profile.baselinesUnknown) return 'Week one finds them';
	return orNull(baselines.map((b) => `${liftName(b)} ${oneRepMax(b)}`).join(', '));
}

/** The running told, then each recent race: "40 km a week · 4 runs · Half marathon in 1:45:30". */
export function runningWords(running: RunningProfile | null): string | null {
	if (!running) return null;
	const words = [runningLine(running), ...running.races.map((r) => raceLine(r, running.unit))]
		.filter(Boolean)
		.join(' · ');
	return orNull(capitalised(words));
}

/** The Muay Thai told: "3 sessions a week · 1 sparring". */
export function muayThaiWords(muayThai: MuayThaiProfile | null): string | null {
	return muayThai ? orNull(muayThaiLine(muayThai)) : null;
}

/**
 * The injuries planned around, each "Left knee · Mild · avoid Box jumps", joined by semicolons;
 * "Nothing to work around" when every one told is better now (derived: Profile's words for none).
 * Null when none is stored.
 */
export function injuriesWords(injuries: readonly Injury[]): string | null {
	if (!injuries.length) return null;
	const active = injuries.filter((i) => i.active);
	if (!active.length) return 'Nothing to work around';
	return active.map((i) => `${injuryTitle(i)} · ${injuryLine(i)}`).join('; ');
}

/** How many exercises the owner wants more of and less of: "2 more, 1 less". */
export function exercisesWords(exercises: readonly ExercisePreference[]): string | null {
	const count = (sentiment: ExercisePreference['sentiment']) =>
		exercises.filter((e) => e.sentiment === sentiment).length;
	const [more, less] = [count('like'), count('dislike')];
	return orNull([more && `${more} more`, less && `${less} less`].filter(Boolean).join(', '));
}

/** The latest weigh-in and the plan: "82.4 kg · target 79 kg by 14 Mar 2027". */
export function bodyWords(
	profile: Parameters<typeof bodyLines>[0],
	latest: Pick<BodyWeightEntry, 'value' | 'unit'> | undefined
): string | null {
	const body = bodyLines(profile, latest);
	return body ? orNull(capitalised([body.weight, body.plan].filter(Boolean).join(' · '))) : null;
}

/**
 * What the Not told row names for each optional step with nothing stored, in step order. Read
 * from what is stored, not from which steps were skipped: injuries has no skip (Continue with none
 * stores none), and a skipped step may hold what Profile stored. Specifics' word is for both of
 * its parts; with one in play, Not told names that one (`specificsUntold`).
 */
export const NOT_TOLD: Partial<Record<OnboardingStep, string>> = {
	strength: 'best lifts',
	specifics: 'running and Muay Thai',
	equipment: 'where you train',
	injuries: 'injuries',
	exercises: 'favourites',
	body: 'body weight'
};

/**
 * Specifics in Not told: the parts the step asks, "running", "Muay Thai" or both (derived: the
 * spec's word is "running and Muay Thai" whatever is in play). A part is asked while its
 * discipline is in play, an open goal's or one trained, or something of it is stored, as the
 * step's questions have it (routes/onboarding/questions.ts, inPlayFor).
 */
export function specificsUntold(
	p: Pick<TrainingProfile, 'goals' | 'experience' | 'running' | 'muayThai'>
): string {
	const disciplines = new Set<Discipline>([
		...rankedGoals(p.goals).flatMap((g) => g.disciplines),
		...p.experience.map((e) => e.discipline)
	]);
	const running = p.running !== null || RUNNING_DISCIPLINES.some((d) => disciplines.has(d));
	const muayThai = p.muayThai !== null || disciplines.has('muay_thai');
	if (running && !muayThai) return 'running';
	if (muayThai && !running) return 'Muay Thai';
	return NOT_TOLD.specifics!;
}

/** A row's key: the row's test id is `review-{key}`, so each is the review's once. */
export type ReviewKey =
	| 'goals'
	| 'experience'
	| 'schedule'
	| 'equipment'
	| 'welcome'
	| 'strength'
	| 'running'
	| 'muay-thai'
	| 'injuries'
	| 'exercises'
	| 'body'
	| 'not-told';

/** One line of onboarding's review: a step's answer, and the step (and question) it opens. */
export interface ReviewRow {
	key: ReviewKey;
	/** The step the row's link opens, which returns to the review. */
	step: OnboardingStep;
	/** The question of the step it opens (`?q=`), where the row is one question's answer. */
	question?: string;
	/** The word in the lead column. */
	label: string;
	/** The answer in words; null on Goals and Week while Start coaching needs one. */
	value: string | null;
	/** Not told: what the owner has not said, in secondary. */
	untold?: boolean;
}

/**
 * The review's rows (the v2/05 spec §4.11), for the steps that apply: Goals, Training, Week and
 * Where first, as Paper draws them; then Name, Lifts, Running, Muay Thai, Injuries, Exercises and
 * Body, in step order; then Not told, the optional steps with nothing stored, which opens the
 * first of them. Goals and Week always have their row (null while missing: the review's gap); every
 * other row shows only once answered.
 */
export function reviewRows(p: TrainingProfile, steps: readonly OnboardingStep[]): ReviewRow[] {
	const all: ReviewRow[] = [
		{ key: 'goals', step: 'goals', label: 'Goals', value: goalsWords(p.goals) },
		{
			key: 'experience',
			step: 'experience',
			label: 'Training',
			value: trainingWords(p.experience)
		},
		{ key: 'schedule', step: 'schedule', label: 'Week', value: weekWords(p.schedule) },
		{
			key: 'equipment',
			step: 'equipment',
			question: 'where',
			label: 'Where',
			value: whereWords(p.equipment)
		},
		{ key: 'welcome', step: 'welcome', label: 'Name', value: nameWords(p.profile) },
		{
			key: 'strength',
			step: 'strength',
			label: 'Lifts',
			value: liftsWords(p.profile, p.baselines)
		},
		{
			key: 'running',
			step: 'specifics',
			question: 'running',
			label: 'Running',
			value: runningWords(p.running)
		},
		{
			key: 'muay-thai',
			step: 'specifics',
			question: 'muay-thai',
			label: 'Muay Thai',
			value: muayThaiWords(p.muayThai)
		},
		{ key: 'injuries', step: 'injuries', label: 'Injuries', value: injuriesWords(p.injuries) },
		{ key: 'exercises', step: 'exercises', label: 'Exercises', value: exercisesWords(p.exercises) },
		{ key: 'body', step: 'body', label: 'Body', value: bodyWords(p.profile, p.bodyWeight[0]) }
	];
	const rows = all.filter(
		(row) =>
			steps.includes(row.step) &&
			(row.value !== null || row.step === 'goals' || row.step === 'schedule')
	);
	const told = (step: OnboardingStep) => rows.some((row) => row.step === step);
	const untold = steps.filter((step) => NOT_TOLD[step] && !told(step));
	if (untold.length) {
		rows.push({
			key: 'not-told',
			step: untold[0]!,
			label: 'Not told',
			value: capitalised(
				untold
					.map((step) => (step === 'specifics' ? specificsUntold(p) : NOT_TOLD[step]))
					.join(', ')
			),
			untold: true
		});
	}
	return rows;
}
