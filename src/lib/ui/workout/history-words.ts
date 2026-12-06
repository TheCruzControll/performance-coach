/**
 * The words of the exercise-history sheet (ExerciseHistorySheet.svelte, spec v2/16 section 8): a
 * session as one row (its day, its sets as '4 × 5', its heaviest load), the best e1RM as a lead,
 * always labelled an estimate, its title, and what each state says in one line. Pure, so it is
 * unit-tested without a browser. A minus is U+2212, a range runs least to most with an en dash.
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
import type {
	ExerciseHistory,
	HistoryBest,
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

/** A session's row: its day, its sets ('4 × 5') and its load ('102.5 kg', '' when it has none). */
export interface SessionWords {
	day: string;
	sets: string;
	load: string;
}

const MINUS = '−';

/**
 * A session's working sets (neither a warm-up nor skipped) as a row, the rules of History's
 * exercise row (past-words.ts setsWords and loadWords: a test holds the two together): '4 × 5',
 * '2 × 5–8', '2 × 0:45', '2 × 400 m'; 'Warm-up only' or 'Not done' with no working set; the
 * heaviest load, '102.5 kg', an added '+10 kg', the least help '−20 kg', and '' for bodyweight
 * alone. Without `exercise` (the session this device holds offline) the measure is read off the
 * sets and a load is a weight, or the help when only that was logged.
 */
function rowWords(
	day: string,
	sets: readonly SessionSet[],
	exercise?: HistoryExercise
): SessionWords {
	const done = sets.filter((set) => !set.isWarmup && !set.isSkipped);
	if (done.length === 0) {
		return {
			day,
			sets: sets.some((set) => set.isWarmup && !set.isSkipped) ? 'Warm-up only' : 'Not done',
			load: ''
		};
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
	const say = (amount: number) => (measure === 'time' ? formatDuration(amount) : String(amount));
	const [low, high] = [Math.min(...amounts), Math.max(...amounts)];
	const range = low === high ? say(low) : `${say(low)}–${say(high)}`;
	const counted =
		amounts.length === 0
			? `${done.length} ${done.length === 1 ? 'set' : 'sets'}`
			: `${done.length} × ${range}${measure === 'distance' ? ' m' : ''}`;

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
	const words =
		load === null || !pick || !(pick.value > 0)
			? ''
			: `${load === 'assistance' ? MINUS : load === 'added' ? '+' : ''}${formatWeight(pick.value, pick.unit)}`;
	return { day, sets: counted, load: words };
}

/** A session of the exercise as a row: its day, its working sets and its heaviest load. */
export const sessionWords = (
	session: Pick<HistorySession, 'at' | 'sets'>,
	exercise?: HistoryExercise,
	timeZone?: string
) => rowWords(dayOf(session.at, timeZone), session.sets, exercise);

/**
 * The session this device holds, offline: its day and the sets the workout's kit kept. With the
 * `exercise` its opener knew it is worded as the history's own rows; without, off the sets.
 */
export const deviceSessionWords = (previous: PreviousPerformance, exercise?: HistoryExercise) =>
	rowWords(shortDate(previous.date), previous.sets, exercise);

/**
 * Offline with no session to show, in one line. Opened with a name (History, the workout) it may
 * hold one another time; in the exercise-id-only mode it never does, so the history needs a
 * connection.
 */
export const offlineWords = (request: HistoryRequest | null) =>
	request && request.name === undefined
		? 'Exercise history needs a connection. Connect, then try again.'
		: 'You’re offline. This device holds no earlier sets of this exercise.';
