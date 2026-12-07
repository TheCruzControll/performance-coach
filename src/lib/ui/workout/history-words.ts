/**
 * The words of the exercise-history sheet (ExerciseHistorySheet.svelte, spec v2/11 section 9.2,
 * Paper S10): a session as one line (its day, its heaviest load, its sets' amounts), the best e1RM
 * as the sheet's line, always labelled an estimate, a rep PR in the same shape, its title, and what
 * each state says in one line. Pure, so it is unit-tested without a browser. A minus is U+2212, a
 * range runs least to most with an en dash.
 */
import { localDay } from '#lib/domain/dates.ts';
import type { LoadType, Measure } from '#lib/domain/training/vocabulary.ts';
import {
	convertWeight,
	formatDuration,
	formatWeight,
	roundEstimate,
	type WeightUnit
} from '#lib/domain/units.ts';
import type { Instant, LoggedSet, PreviousPerformance } from '#lib/domain/workout/index.ts';
import { setFields } from '#lib/domain/workout/logging.ts';
import type { LoadField } from '#lib/domain/workout/logging.ts';
import type {
	ExerciseHistory,
	HistoryBest,
	HistoryRepMax,
	HistoryRequest,
	HistorySession
} from '#lib/client/workout/exercise-history.ts';
import { shortDate } from '#lib/ui/program/words.ts';

/** The device's own time zone: the sheet shows days as the owner lives them. */
const deviceZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** 'Wed 4 Nov', the day an instant fell on. */
export const dayOf = (at: Instant, timeZone = deviceZone()) =>
	shortDate(localDay(new Date(at), timeZone));

/** 'Best estimated max 116.5 kg': the best e1RM to the half kilo, in the unit its set was logged in. */
export const bestWords = ({ value, set }: HistoryBest) =>
	`Best estimated max ${formatWeight(roundEstimate(convertWeight(value, 'kg', set.unit), set.unit), set.unit, 1)}`;

/** The sheet's title: '{name}, last times'; a plain one until an id-only request has its name. */
export function sheetTitle(request: HistoryRequest | null, history: ExerciseHistory | null) {
	const name = request?.name ?? history?.exercise.name;
	return name === undefined ? 'Exercise history' : `${name}, last times`;
}

/** What a session row reads of a set; a device's session carries no `isSkipped` (none are kept). */
type SessionSet = Pick<
	LoggedSet,
	'reps' | 'seconds' | 'metres' | 'weight' | 'assistance' | 'unit' | 'isWarmup'
> & { isSkipped?: boolean };

/** How an exercise counts its sets and signs its load: its own measure and load type. */
export interface HistoryExercise {
	measure: Measure;
	loadType: LoadType;
}

/**
 * A line of the sheet (S10): a date ('Wed 11 Nov'), the top of it ('97.5 kg', 'Bodyweight', the
 * longest hold '0:45') and the amounts ('5, 5, 5, 5'). A rep PR is the same shape: '5 reps',
 * '100 kg', the day it was lifted.
 */
export interface HistoryRowWords {
	date: string;
	top: string;
	amounts: string;
}

const MINUS = '−';

/** A load as its exercise says it: an added '+10 kg', the help '−20 kg', a weight as it is. */
const signedLoad = (load: LoadField, words: string) =>
	`${load === 'assistance' ? MINUS : load === 'added' ? '+' : ''}${words}`;

/**
 * A session's working sets (neither a warm-up nor skipped) as a line: its top is the heaviest
 * load, '102.5 kg' (an added '+10 kg', the least help '−20 kg'), 'Bodyweight' when no working set
 * has one, or the longest hold ('0:45') for a timed exercise; its amounts are the working sets'
 * reps joined ', ' ('5, 5, 5, 5'), or their times ('0:45, 0:40') or distances ('400 m, 400 m').
 * With no working set the amounts say 'Warm-up only' or 'Not done'. Without `exercise` (the
 * session this device holds offline) the measure is read off the sets and a load is a weight, or
 * the help when only that was logged.
 */
function rowWords(
	date: string,
	sets: readonly SessionSet[],
	exercise?: HistoryExercise
): HistoryRowWords {
	const done = sets.filter((set) => !set.isWarmup && !set.isSkipped);
	if (done.length === 0) {
		const warmUp = sets.some((set) => set.isWarmup && !set.isSkipped);
		return { date, top: '', amounts: warmUp ? 'Warm-up only' : 'Not done' };
	}
	const measure: Measure =
		exercise?.measure ??
		(done.some((set) => set.reps !== null)
			? 'reps'
			: done.some((set) => set.seconds !== null)
				? 'time'
				: 'distance');
	const amounts = done
		.map((set) => (measure === 'reps' ? set.reps : measure === 'time' ? set.seconds : set.metres))
		.filter((amount): amount is number => amount !== null);
	const say = (amount: number) =>
		measure === 'time'
			? formatDuration(amount)
			: measure === 'distance'
				? `${amount} m`
				: String(amount);
	const counted =
		amounts.length === 0
			? `${done.length} ${done.length === 1 ? 'set' : 'sets'}`
			: amounts.map(say).join(', ');
	if (measure === 'time' && amounts.length > 0) {
		return { date, top: formatDuration(Math.max(...amounts)), amounts: counted };
	}

	const load = exercise
		? setFields(exercise.measure, exercise.loadType).load
		: done.some((set) => set.weight !== null) || done.every((set) => set.assistance === null)
			? 'weight'
			: 'assistance';
	const kg = (value: number, unit: WeightUnit) => convertWeight(value, unit, 'kg');
	const loads = done.flatMap((set) => {
		const value = load === 'assistance' ? (set.assistance ?? 0) : set.weight;
		return value === null ? [] : [{ value, unit: set.unit, kg: kg(value, set.unit) }];
	});
	// The heaviest weight, or the least help (the one that asks the most).
	const pick = loads.toSorted((a, b) => (load === 'assistance' ? a.kg - b.kg : b.kg - a.kg))[0];
	const top =
		load === null || !pick || !(pick.value > 0)
			? 'Bodyweight'
			: signedLoad(load, formatWeight(pick.value, pick.unit));
	return { date, top, amounts: counted };
}

/** A session of the exercise as a line: the day it began, its heaviest load and its sets' amounts. */
export const historyRowWords = (
	session: Pick<HistorySession, 'at' | 'sets'>,
	exercise?: HistoryExercise,
	timeZone?: string
) => rowWords(dayOf(session.sets[0]?.performedAt ?? session.at, timeZone), session.sets, exercise);

/**
 * The session this device holds, offline: its day and the sets the workout's kit kept. With the
 * `exercise` its opener knew it is worded as the history's own lines; without, off the sets.
 */
export const deviceRowWords = (previous: PreviousPerformance, exercise?: HistoryExercise) =>
	rowWords(shortDate(previous.date), previous.sets, exercise);

/**
 * A rep PR as a line in the sessions' shape: '5 reps', the weight lifted (an added load '+10 kg',
 * as the sessions' lines sign it, given the `exercise`), the day it was.
 */
export function repMaxWords(
	{ reps, weightKg, set }: HistoryRepMax,
	exercise?: HistoryExercise,
	timeZone?: string
) {
	const weight = set.weight ?? convertWeight(weightKg, 'kg', set.unit);
	const load = exercise ? setFields(exercise.measure, exercise.loadType).load : null;
	const words = formatWeight(weight, set.unit);
	return {
		date: `${reps} ${reps === 1 ? 'rep' : 'reps'}`,
		top: load === null ? words : signedLoad(load, words),
		amounts: dayOf(set.performedAt, timeZone)
	} satisfies HistoryRowWords;
}

/**
 * Offline with no session to show, in one line. Opened with a name (History, the workout) it may
 * hold one another time; in the exercise-id-only mode it never does, so the history needs a
 * connection.
 */
export const offlineWords = (request: HistoryRequest | null) =>
	request && request.name === undefined
		? 'Exercise history needs a connection. Connect, then try again.'
		: 'You’re offline. This device holds no earlier sets of this exercise.';
