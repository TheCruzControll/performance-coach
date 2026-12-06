/**
 * The words of a set row (PRD §7): what a set asks for, what was done, and each row's state, for
 * Sets so far (v2/10d) and the set editor. The set screen's own words are set-screen-words.ts's.
 * Pure and Intl-free.
 */
import { formatDuration, formatWeight } from '#lib/domain/units.ts';
import type { KitSet, LoggedSet, PrescribedWeight } from '#lib/domain/workout/index.ts';
import type { PlannedSet } from '#lib/domain/workout/selectors.ts';

/** A set row's state, each shown in words, never by colour alone. */
export type SetRowState =
	'todo' | 'current' | 'done' | 'skipped' | 'extra' | 'missed' | 'not-saved';

/** Each state in words; a set with missed reps says how many: '2 missed'. */
export const SET_STATE_WORDS: Readonly<Record<Exclude<SetRowState, 'missed'>, string>> = {
	todo: 'To do',
	current: 'Now',
	done: 'Done',
	skipped: 'Skipped',
	extra: 'Extra set',
	'not-saved': 'Not saved on this device'
};

const amount = (reps: number | null, seconds: number | null, metres: number | null) =>
	reps !== null
		? `${reps} reps`
		: seconds !== null
			? formatDuration(seconds)
			: metres !== null
				? `${metres} m`
				: null;

/** A prescribed weight: '100 kg', or '≈ 100 kg' when it rests on an estimated 1RM. */
export const weightText = ({ value, unit, basis }: PrescribedWeight): string =>
	`${basis === 'estimated' ? '≈ ' : ''}${formatWeight(value, unit)}`;

/** What a planned set asks for: '5 reps · ≈ 100 kg', '6–10 reps · RPE 8', '0:45'. */
export function targetText(set: KitSet): string {
	const { repsMin: min, repsMax: max, prescribedWeight: weight, targetRpe } = set;
	const reps = min !== null && max !== null && min !== max ? `${min}–${max} reps` : null;
	const parts = [
		reps ?? amount(min ?? max, set.seconds, set.metres),
		weight && weightText(weight),
		targetRpe !== null ? `RPE ${targetRpe}` : null
	];
	return parts.filter(Boolean).join(' · ');
}

/** What was done: '100 kg × 5 reps · RPE 8', '8 reps', '0:45', '5 reps · 20 kg assist'. */
export function doneText(set: LoggedSet): string {
	const done = amount(set.reps, set.seconds, set.metres) ?? SET_STATE_WORDS.done;
	const load =
		set.weight !== null
			? `${formatWeight(set.weight, set.unit)} × ${done}`
			: set.assistance !== null
				? `${done} · ${formatWeight(set.assistance, set.unit)} assist`
				: done;
	return set.rpe !== null ? `${load} · RPE ${set.rpe}` : load;
}

export interface SetRowWords {
	setIndex: number;
	state: SetRowState;
	/** What was done once logged; what the plan asks for until then. */
	text: string;
	/** Its state in words: SET_STATE_WORDS, or '2 missed' for a set with missed reps. */
	word: string;
}

/**
 * A slot's set rows (selectors.ts's plannedVsLogged) in words. The current row is the first
 * planned set with nothing logged, unless the exercise has ended (skipped, or stopped for pain).
 * 'not-saved' is SetRow's from the start; log-set marks the sets this device could not save.
 */
export function setRows(rows: readonly PlannedSet[], ended = false): SetRowWords[] {
	const current = ended ? -1 : rows.findIndex((row) => row.planned && !row.logged);
	return rows.map(({ setIndex, planned, logged }, i) => {
		const state: SetRowState = !logged
			? i === current
				? 'current'
				: 'todo'
			: logged.isSkipped
				? 'skipped'
				: !planned || logged.isExtra
					? 'extra'
					: logged.missedReps > 0
						? 'missed'
						: 'done';
		return {
			setIndex,
			state,
			// A skipped set keeps what it asked for; its state says it was skipped.
			text: logged && !logged.isSkipped ? doneText(logged) : planned ? targetText(planned) : '',
			word: state === 'missed' ? `${logged!.missedReps} missed` : SET_STATE_WORDS[state]
		};
	});
}
